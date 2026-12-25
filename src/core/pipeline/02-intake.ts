import * as MediaLibrary from 'expo-media-library/legacy';
import { Platform } from 'react-native';
import { eq, and, inArray } from 'drizzle-orm';

import {
  loadJobJournalScreenshotSource,
  watchJobJournalScreenshotSource,
} from './01-source';
import { getDrizzleDb } from '../db/database';
import { jobJournalJobs, stageExecutions, metadataStageResults } from '../db/drizzle-schema';
import type { JobJournalStage } from './types';

const INITIAL_STAGE: JobJournalStage = 'ocr';

export type JobJournalIntakeResult = {
  totalAssets: number;
  createdJobs: number;
  existingJobs: number;
  createdExecutions: number;
};

/** Stable primary key derived from the MediaStore asset ID. */
function getJobId(asset: MediaLibrary.Asset) {
  return `job_${asset.id}`;
}

/** Deterministic metadata hash avoiding expensive file-byte reads at intake. */
function getImageHash(asset: MediaLibrary.Asset) {
  // To avoid expensive I/O when processing thousands of screenshots, we generate a unique hash
  // using asset metadata. Since asset.id is guaranteed to be unique and stable, this is 100% reliable.
  const fallbackHash = [
    asset.id,
    asset.filename ?? '',
    asset.creationTime ?? 0,
    asset.width ?? 0,
    asset.height ?? 0,
  ].join('|');
  return { hash: `meta:${fallbackHash}`, isReliable: true };
}

/** Deterministic execution ID ensuring idempotent queueing per job and stage. */
function getStageExecutionId(jobId: string, stage: JobJournalStage) {
  return `${jobId}_${stage}`;
}

/** Diffs discovered assets against SQLite and batch-inserts new jobs, metadata, and OCR tasks. */
export async function ingestJobJournalScreenshots(assets: MediaLibrary.Asset[] = []) {
  const nextAssets = assets.length > 0 ? assets : await loadJobJournalScreenshotSource();
  const db = await getDrizzleDb();
  const now = new Date();

  let createdJobs = 0;
  let existingJobs = 0;
  let createdExecutions = 0;

  if (nextAssets.length === 0) {
    return {
      totalAssets: 0,
      createdJobs: 0,
      existingJobs: 0,
      createdExecutions: 0,
    };
  }

  // 1. Map all jobIds to query
  const assetJobIds = nextAssets.map(asset => getJobId(asset));

  // 2. Fetch existing jobs and metadata stage executions in chunks to avoid SQLite parameter limit (999)
  const existingJobRows: { id: string; imageHash: string }[] = [];
  const existingExecutionRows: { jobId: string }[] = [];
  
  const QUERY_BATCH_SIZE = 500;
  for (let i = 0; i < assetJobIds.length; i += QUERY_BATCH_SIZE) {
    const chunk = assetJobIds.slice(i, i + QUERY_BATCH_SIZE);
    
    // Fetch jobs chunk
    const jobs = await db.select({
      id: jobJournalJobs.id,
      imageHash: jobJournalJobs.imageHash,
    })
    .from(jobJournalJobs)
    .where(inArray(jobJournalJobs.id, chunk));
    existingJobRows.push(...jobs);

    // Fetch executions chunk
    const execs = await db.select({
      jobId: stageExecutions.jobId,
    })
    .from(stageExecutions)
    .where(and(
      eq(stageExecutions.stage, INITIAL_STAGE),
      inArray(stageExecutions.jobId, chunk)
    ));
    existingExecutionRows.push(...execs);
  }

  // O(1) membership checks against already-ingested jobs, hashes, and executions.
  const existingJobIds = new Set(existingJobRows.map(r => r.id));
  const existingHashes = new Set(existingJobRows.map(r => r.imageHash));
  const existingExecutions = new Set(existingExecutionRows.map(r => r.jobId));

  const hashToJobIdMap = new Map<string, string>();
  for (const r of existingJobRows) {
    hashToJobIdMap.set(r.imageHash, r.id);
  }

  const jobsToInsert: typeof jobJournalJobs.$inferInsert[] = [];
  const executionsToInsert: typeof stageExecutions.$inferInsert[] = [];
  const metadataToInsert: typeof metadataStageResults.$inferInsert[] = [];

  for (const asset of nextAssets) {
    const jobId = getJobId(asset);
    const hashResult = getImageHash(asset);
    const imageHash = hashResult.hash;

    // Check if job exists
    if (existingJobIds.has(jobId) || existingHashes.has(imageHash)) {
      existingJobs += 1;

      const matchedJobId = existingJobIds.has(jobId) 
        ? jobId 
        : hashToJobIdMap.get(imageHash);

      if (matchedJobId && !existingExecutions.has(matchedJobId)) {
        const stageExecutionId = getStageExecutionId(matchedJobId, INITIAL_STAGE);
        executionsToInsert.push({
          id: stageExecutionId,
          jobId: matchedJobId,
          stage: INITIAL_STAGE,
          status: 'pending',
          createdAt: now,
          updatedAt: now,
        });
        createdExecutions += 1;
        existingExecutions.add(matchedJobId);
      }
      continue;
    }

    // New Job
    jobsToInsert.push({
      id: jobId,
      imageUri: Platform.OS === 'android' 
        ? `content://media/external/images/media/${asset.id}` 
        : asset.uri,
      imageHash,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    });
    createdJobs += 1;
    existingJobIds.add(jobId);
    existingHashes.add(imageHash);

    const stageExecutionId = getStageExecutionId(jobId, INITIAL_STAGE);
    executionsToInsert.push({
      id: stageExecutionId,
      jobId,
      stage: INITIAL_STAGE,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    });
    
    metadataToInsert.push({
      jobId,
      width: asset.width,
      height: asset.height,
      fileSize: null,
      fileExists: true,
      createdAt: now,
      updatedAt: now,
    });
    
    createdExecutions += 1;
    existingExecutions.add(jobId);
  }

  // 3. Batch insert jobs and executions in chunks
  const INSERT_BATCH_SIZE = 100;
  if (jobsToInsert.length > 0 || executionsToInsert.length > 0) {
    await db.transaction(async (tx) => {
      // Insert jobs
      for (let i = 0; i < jobsToInsert.length; i += INSERT_BATCH_SIZE) {
        const chunk = jobsToInsert.slice(i, i + INSERT_BATCH_SIZE);
        await tx.insert(jobJournalJobs).values(chunk);
      }

      // Insert executions
      for (let i = 0; i < executionsToInsert.length; i += INSERT_BATCH_SIZE) {
        const chunk = executionsToInsert.slice(i, i + INSERT_BATCH_SIZE);
        await tx.insert(stageExecutions).values(chunk);
      }

      // Insert metadata
      for (let i = 0; i < metadataToInsert.length; i += INSERT_BATCH_SIZE) {
        const chunk = metadataToInsert.slice(i, i + INSERT_BATCH_SIZE);
        await tx.insert(metadataStageResults).values(chunk);
      }
    });
  }

  return {
    totalAssets: nextAssets.length,
    createdJobs,
    existingJobs,
    createdExecutions,
  };
}

/** Convenience wrapper that discovers screenshots and ingests them in one call. */
export async function syncJobJournalScreenshots() {
  return ingestJobJournalScreenshots();
}

/** Watches MediaStore for new screenshots and runs intake on each change. */
export async function watchJobJournalIntake(
  onChange: (result: JobJournalIntakeResult) => void | Promise<void>,
  onError: (cause: unknown) => void,
) {
  return watchJobJournalScreenshotSource(
    async (assets) => {
      const result = await ingestJobJournalScreenshots(assets);
      await onChange(result);
    },
    onError,
  );
}
