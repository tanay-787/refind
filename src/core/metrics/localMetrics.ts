import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

import { getJobJournalDatabase } from '@/core/jobjournal/storage/database';

/**
 * Build-time flag for the recruited-tester / dogfood beta build.
 * When EXPO_PUBLIC_APP_VARIANT !== 'beta', Metro dead-code-eliminates
 * metric writes and the export UI from stable release bundles.
 */
export const IS_BETA_BUILD = process.env.EXPO_PUBLIC_APP_VARIANT === 'beta';

export const LOCAL_METRICS_SCHEMA = `
CREATE TABLE IF NOT EXISTS local_stage_metrics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stage TEXT NOT NULL,
  duration_ms REAL NOT NULL,
  is_landscape INTEGER,
  text_len INTEGER,
  status TEXT NOT NULL,
  error_code TEXT,
  ts INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS local_search_metrics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  word_count INTEGER NOT NULL,
  fts_ms REAL NOT NULL,
  trigram_ms REAL NOT NULL,
  rerank_ms REAL NOT NULL,
  total_ms REAL NOT NULL,
  fts_candidates INTEGER NOT NULL,
  tri_candidates INTEGER NOT NULL,
  result_count INTEGER NOT NULL,
  hit_limit_100 INTEGER NOT NULL,
  error_count INTEGER NOT NULL,
  ts INTEGER NOT NULL
);
`;

export function classifyErrorCode(error?: string | null, explicitCode?: string | null): string | null {
  if (explicitCode && explicitCode.trim()) return explicitCode.trim().slice(0, 40);
  if (!error) return null;
  const msg = error.toLowerCase();
  if (msg.includes('timed out') || msg.includes('timeout')) return 'timeout';
  if (msg.includes('does not exist') || msg.includes('not found') || msg.includes('enoent')) return 'file_missing';
  if (msg.includes('no result') || msg.includes('empty')) return 'ocr_empty';
  if (msg.includes('database is locked') || msg.includes('busy')) return 'sqlite_busy';
  if (msg.includes('fts5') || msg.includes('syntax error')) return 'fts_syntax';
  if (msg.includes('out of memory') || msg.includes('oom')) return 'oom';
  if (msg.includes('metadata')) return 'metadata_missing';
  return 'unknown';
}

export interface StageMetricInput {
  stage: string;
  durationMs: number;
  isLandscape?: boolean | null;
  textLen?: number | null;
  status: 'completed' | 'failed';
  errorCode?: string | null;
}

export async function recordStageMetric(input: StageMetricInput): Promise<void> {
  if (!IS_BETA_BUILD) return;
  try {
    const db = await getJobJournalDatabase();
    await db.runAsync(
      `INSERT INTO local_stage_metrics
       (stage, duration_ms, is_landscape, text_len, status, error_code, ts)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        input.stage,
        Math.round(input.durationMs * 100) / 100,
        input.isLandscape == null ? null : input.isLandscape ? 1 : 0,
        input.textLen ?? null,
        input.status,
        input.errorCode ?? null,
        Date.now(),
      ],
    );
  } catch {
    // Metrics must never interrupt the indexing pipeline.
  }
}

export interface SearchMetricInput {
  wordCount: number;
  ftsMs: number;
  trigramMs: number;
  rerankMs: number;
  totalMs: number;
  ftsCandidates: number;
  triCandidates: number;
  resultCount: number;
  errorCount: number;
}

export async function recordSearchMetric(input: SearchMetricInput): Promise<void> {
  if (!IS_BETA_BUILD) return;
  try {
    const db = await getJobJournalDatabase();
    const hitLimit = input.ftsCandidates >= 100 || input.triCandidates >= 100 ? 1 : 0;
    await db.runAsync(
      `INSERT INTO local_search_metrics
       (word_count, fts_ms, trigram_ms, rerank_ms, total_ms, fts_candidates, tri_candidates, result_count, hit_limit_100, error_count, ts)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.wordCount,
        Math.round(input.ftsMs * 100) / 100,
        Math.round(input.trigramMs * 100) / 100,
        Math.round(input.rerankMs * 100) / 100,
        Math.round(input.totalMs * 100) / 100,
        input.ftsCandidates,
        input.triCandidates,
        input.resultCount,
        hitLimit,
        input.errorCount,
        Date.now(),
      ],
    );
  } catch {
    // Metrics must never interrupt search.
  }
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Math.round(sorted[Math.max(0, idx)] * 100) / 100;
}

function summarizeDurations(values: number[]) {
  if (values.length === 0) {
    return { count: 0, meanMs: 0, p50Ms: 0, p95Ms: 0, p99Ms: 0, totalMs: 0 };
  }
  const sorted = [...values].sort((a, b) => a - b);
  const total = sorted.reduce((acc, v) => acc + v, 0);
  return {
    count: sorted.length,
    meanMs: Math.round((total / sorted.length) * 100) / 100,
    p50Ms: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    p99Ms: percentile(sorted, 99),
    totalMs: Math.round(total * 100) / 100,
  };
}

async function safeFileSize(uri: string): Promise<number> {
  try {
    const info = await FileSystem.getInfoAsync(uri);
    return info.exists && 'size' in info && typeof info.size === 'number' ? info.size : 0;
  } catch {
    return 0;
  }
}

async function safeRowCount(table: string): Promise<number> {
  try {
    const db = await getJobJournalDatabase();
    const row = await db.getFirstAsync<{ c: number }>(`SELECT count(*) as c FROM ${table}`);
    return row?.c ?? 0;
  } catch {
    return -1;
  }
}

export async function exportLocalMetricsReport(): Promise<string> {
  const db = await getJobJournalDatabase();
  const baseUri = `${FileSystem.documentDirectory ?? ''}SQLite/refind.db`;

  const [dbBytes, walBytes, shmBytes] = await Promise.all([
    safeFileSize(baseUri),
    safeFileSize(`${baseUri}-wal`),
    safeFileSize(`${baseUri}-shm`),
  ]);

  const tables = [
    'job_journal_jobs',
    'stage_executions',
    'ocr_stage_results',
    'ocr_postprocess_stage_results',
    'keyword_stage_results',
    'screenshot_search_index',
    'screenshot_search_trigram',
    'local_stage_metrics',
    'local_search_metrics',
  ];

  const tableCounts: Record<string, number> = {};
  for (const t of tables) {
    tableCounts[t] = await safeRowCount(t);
  }

  const jobStatusRows = await db.getAllAsync<{ status: string; c: number }>(
    `SELECT status, count(*) as c FROM job_journal_jobs GROUP BY status`,
  );
  const jobsByStatus: Record<string, number> = {};
  for (const r of jobStatusRows) {
    jobsByStatus[r.status] = r.c;
  }

  const stageRows = await db.getAllAsync<{
    stage: string;
    duration_ms: number;
    is_landscape: number | null;
    text_len: number | null;
    status: string;
    error_code: string | null;
  }>(`SELECT stage, duration_ms, is_landscape, text_len, status, error_code FROM local_stage_metrics`);

  const stageGroups: Record<string, number[]> = {};
  const stageOutcomes: Record<string, { completed: number; failed: number }> = {};
  const ocrPortraitMs: number[] = [];
  const ocrLandscapeMs: number[] = [];
  const errorCodes: Record<string, number> = {};
  let ocrEmptyCount = 0;

  for (const r of stageRows) {
    if (!stageGroups[r.stage]) stageGroups[r.stage] = [];
    if (!stageOutcomes[r.stage]) stageOutcomes[r.stage] = { completed: 0, failed: 0 };
    stageGroups[r.stage].push(r.duration_ms);
    if (r.status === 'completed') stageOutcomes[r.stage].completed += 1;
    else stageOutcomes[r.stage].failed += 1;

    if (r.stage === 'ocr' && r.status === 'completed') {
      if (r.is_landscape === 1) ocrLandscapeMs.push(r.duration_ms);
      else if (r.is_landscape === 0) ocrPortraitMs.push(r.duration_ms);
      if ((r.text_len ?? 0) === 0) ocrEmptyCount += 1;
    }

    if (r.error_code) {
      const key = `${r.stage}:${r.error_code}`;
      errorCodes[key] = (errorCodes[key] ?? 0) + 1;
    }
  }

  const stageSummary: Record<string, unknown> = {};
  for (const [stage, values] of Object.entries(stageGroups)) {
    stageSummary[stage] = {
      ...stageOutcomes[stage],
      ...summarizeDurations(values),
    };
  }

  const searchRows = await db.getAllAsync<{
    word_count: number;
    fts_ms: number;
    trigram_ms: number;
    rerank_ms: number;
    total_ms: number;
    fts_candidates: number;
    tri_candidates: number;
    result_count: number;
    hit_limit_100: number;
    error_count: number;
    ts: number;
  }>(
    `SELECT word_count, fts_ms, trigram_ms, rerank_ms, total_ms, fts_candidates, tri_candidates, result_count, hit_limit_100, error_count, ts
     FROM local_search_metrics ORDER BY ts ASC`,
  );

  const zeroResults = searchRows.filter((r) => r.result_count === 0).length;
  const hitLimit100 = searchRows.filter((r) => r.hit_limit_100 === 1).length;
  const ftsErrors = searchRows.reduce((acc, r) => acc + r.error_count, 0);

  const report = {
    schemaVersion: 1,
    privacyGuarantee: 'Aggregate timings, counts, and error codes only. Zero OCR text, filenames, URIs, or queries.',
    meta: {
      exportedAt: new Date().toISOString(),
      appVersion: Constants.expoConfig?.version ?? 'unknown',
      variant: 'beta',
      platform: Platform.OS,
      androidApi: Platform.Version,
      brand: Device.brand ?? null,
      modelName: Device.modelName ?? null,
      totalMemoryBytes: Device.totalMemory ?? null,
    },
    db: {
      dbBytes,
      walBytes,
      shmBytes,
      totalBytes: dbBytes + walBytes + shmBytes,
      tableCounts,
    },
    jobsByStatus,
    ocrBreakdown: {
      portrait: summarizeDurations(ocrPortraitMs),
      landscapeTiled: summarizeDurations(ocrLandscapeMs),
      emptyTextCount: ocrEmptyCount,
    },
    stageSummary,
    errorCodes,
    searchSummary: {
      count: searchRows.length,
      zeroResultCount: zeroResults,
      zeroResultRate: searchRows.length > 0 ? Math.round((zeroResults / searchRows.length) * 1000) / 10 : 0,
      hitLimit100Count: hitLimit100,
      ftsErrorCount: ftsErrors,
      total: summarizeDurations(searchRows.map((r) => r.total_ms)),
      fts: summarizeDurations(searchRows.map((r) => r.fts_ms)),
      trigram: summarizeDurations(searchRows.map((r) => r.trigram_ms)),
      rerank: summarizeDurations(searchRows.map((r) => r.rerank_ms)),
    },
    searchRuns: searchRows,
  };

  const outUri = `${FileSystem.cacheDirectory ?? FileSystem.documentDirectory}refind-metrics-${Date.now()}.json`;
  await FileSystem.writeAsStringAsync(outUri, JSON.stringify(report, null, 2));

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(outUri, {
      mimeType: 'application/json',
      dialogTitle: 'Export Refind Metrics JSON',
    });
  }

  return outUri;
}
