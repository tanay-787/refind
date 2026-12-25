import { getJobJournalDatabase } from '../../db/database';
import { extractKeywords } from '../../search/core';
import type { JobJournalJob } from '../types';

/**
 * Stage 03: computes expanded keywords in memory and updates both FTS5 indexes
 * plus search_readiness inside a single SQLite transaction.
 */
export async function runIndexFtsStage(job: JobJournalJob): Promise<{ status: 'completed' | 'failed'; error?: string }> {
  try {
    const db = await getJobJournalDatabase();
    const now = Date.now();

    // Fetch cleaned & raw OCR text in a single round trip
    const textRow = await db.getFirstAsync<{ cleaned_text: string | null; raw_text: string | null }>(
      `SELECT p.text as cleaned_text, o.text as raw_text
       FROM ocr_postprocess_stage_results p
       LEFT JOIN ocr_stage_results o ON o.job_id = p.job_id
       WHERE p.job_id = ?`,
      [job.id],
    );
    const cleanedText = textRow?.cleaned_text || '';
    const rawText = textRow?.raw_text || '';

    // Compute searchable keywords in memory — no redundant keyword_stage_results rows.
    const keywordsText = extractKeywords(cleanedText).join(' ');

    const ftsReady = cleanedText.trim().length > 0 || keywordsText.trim().length > 0;
    const keywordsReady = keywordsText.trim().length > 0;

    // Wrap all index writes in a single transaction to avoid per-statement auto-commit fsyncs.
    await db.execAsync('BEGIN');
    try {
      await db.runAsync(`DELETE FROM screenshot_search_index WHERE job_id = ?`, [job.id]);
      await db.runAsync(`DELETE FROM screenshot_search_trigram WHERE job_id = ?`, [job.id]);

      // Standard Index: Cleaned Text + All Keywords (for high precision)
      await db.runAsync(
        `INSERT INTO screenshot_search_index (job_id, ocr_text, keywords)
         VALUES (?, ?, ?)`,
        [job.id, cleanedText, keywordsText],
      );

      // Trigram Index: Raw Text Only (as a fuzzy fallback for noise/artifacts)
      // Redundant keywords omitted since trigram covers all substrings.
      await db.runAsync(
        `INSERT INTO screenshot_search_trigram (job_id, ocr_text, keywords)
         VALUES (?, ?, ?)`,
        [job.id, rawText, ''],
      );

      // Update Search Readiness (UPSERT to avoid SELECT+conditional branch)
      await db.runAsync(
        `INSERT INTO search_readiness (job_id, fts_ready, keywords_ready, indexed_at, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(job_id) DO UPDATE SET
           fts_ready = excluded.fts_ready,
           keywords_ready = excluded.keywords_ready,
           indexed_at = excluded.indexed_at,
           updated_at = excluded.updated_at`,
        [job.id, ftsReady ? 1 : 0, keywordsReady ? 1 : 0, now, now]
      );
      await db.execAsync('COMMIT');
    } catch (err) {
      await db.execAsync('ROLLBACK');
      throw err;
    }

    return { status: 'completed' };
  } catch (error) {
    return {
      status: 'failed',
      error: error instanceof Error ? error.message : 'Index FTS error',
    };
  }
}
