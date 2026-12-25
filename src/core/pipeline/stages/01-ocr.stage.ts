/* OCR stage
 * - Extracts text from screenshot image using expo-mlkit-ocr
 * - Optimized for Maximalist/Game UIs:
 *   If the image is Landscape, runs an in-memory "Tiled Deep Scan" inside the
 *   Kotlin native module (single bitmap decode, zero temp JPEG disk I/O).
 */
import { getJobJournalDatabase, getMetadata } from '../../db/database';
import type { JobJournalJob } from '../types';

import type { OcrBlock, OcrResult } from 'expo-mlkit-ocr';

// Re-export types so callers can still import them from here without
// pulling in the native module at their own parse time.
export type { OcrBlock, OcrResult };

// Lazily resolved — populated on first runOcrStage() call, then reused.
let ocrModule: typeof import('expo-mlkit-ocr') | null = null;
let isPrewarming = false;

/** Lazily imports the native ML Kit OCR module once and caches it. */
async function getOcrModule() {
  if (!ocrModule) {
    ocrModule = await import('expo-mlkit-ocr');
  }
  return ocrModule;
}

/** Pre-warms native OCR bindings in the background off the startup path. */
export async function prewarmOcrEngine(): Promise<void> {
  if (ocrModule || isPrewarming) return;
  isPrewarming = true;
  try {
    await getOcrModule();
    console.log('[ocr.stage] ML Kit OCR engine pre-warmed successfully.');
  } catch (err) {
    console.warn('[ocr.stage] Failed to prewarm OCR engine:', err);
  } finally {
    isPrewarming = false;
  }
}

/**
 * Stage 01: extracts text via expo-mlkit-ocr (single pass for portrait,
 * in-memory tiled scan for landscape) and persists raw results to SQLite.
 */
export async function runOcrStage(job: JobJournalJob): Promise<{
  status: 'completed' | 'failed';
  error?: string;
}> {
  const MAX_SCALE_FACTOR = 2.0;
  const MAX_TILE_WIDTH = 1600;
  const TILE_OVERLAP_PX = 50;

  try {
    // Lazily load ML Kit — deferred to avoid blocking the JS thread at module evaluation time.
    const mlkit = await getOcrModule();

    const metadata = await getMetadata(job.id);
    const isLandscape = metadata && metadata.width && metadata.height && metadata.width > metadata.height;

    console.log(`[ocr.stage] Processing ${job.id} (Landscape: ${!!isLandscape})`);

    let finalResult: OcrResult;

    if (isLandscape && metadata?.width && metadata?.height) {
      // Single native bitmap decode + in-memory tiling + immediate recycle().
      console.log(`[ocr.stage] Landscape detected. Running native tiled scan (max width ${MAX_TILE_WIDTH}px)...`);
      finalResult = await mlkit.recognizeTiled(
        job.imageUri,
        MAX_TILE_WIDTH,
        TILE_OVERLAP_PX,
        MAX_SCALE_FACTOR,
      );
    } else {
      // PORTRAIT / SQUARE: Single global pass
      console.log(`[ocr.stage] Processing ${job.id} (Portrait/Square)`);
      finalResult = await mlkit.recognizeText(job.imageUri, 'latin');
    }

    if (!finalResult) {
      return { status: 'failed', error: 'OCR returned no result' };
    }

    const db = await getJobJournalDatabase();
    const now = Date.now();

    const text = finalResult.text ?? '';
    const blocks = finalResult.blocks ?? [];

    await db.runAsync(
      `INSERT OR REPLACE INTO ocr_stage_results
       (job_id, text, blocks_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)`,
      [job.id, text, JSON.stringify(blocks), now, now],
    );

    return { status: 'completed' };
  } catch (error) {
    return {
      status: 'failed',
      error: error instanceof Error ? error.message : 'Unknown OCR error',
    };
  }
}


/** Reads persisted raw OCR text and parsed blocks for a job. */
export async function getOcrResult(jobId: string): Promise<OcrResult | null> {
  const db = await getJobJournalDatabase();

  const row = await db.getFirstAsync<{
    text: string;
    blocks_json: string;
  }>(`SELECT text, blocks_json FROM ocr_stage_results WHERE job_id = ?`, [jobId]);

  if (!row) return null;

  return {
    text: row.text || '',
    blocks: row.blocks_json ? JSON.parse(row.blocks_json) : [],
  };
}
