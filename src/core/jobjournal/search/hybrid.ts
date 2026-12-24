import { sql } from 'drizzle-orm';
import { getDrizzleDb } from '../storage/database';
import { buildFtsQuery, buildTrigramQuery, calculateQueryScore } from './core';
import { IS_BETA_BUILD, recordSearchMetric } from '@/core/metrics/localMetrics';

export interface SearchResult {
  jobId: string;
  uri: string;
  ocrText: string;
  keywords: string[];
  score: number;
  searchMethod: 'fts' | 'hybrid';
  width: number;
  height: number;
  aspectRatio: number;
  isLandscape: boolean;
}

export async function hybridSearch(
  query: string,
  limit: number = 10,
): Promise<SearchResult[]> {
  const db = await getDrizzleDb();
  const candidates = new Map<string, SearchResult>();

  const sanitizedQuery = query.trim();
  if (!sanitizedQuery) return [];

  const queryTokens = sanitizedQuery.split(/\s+/).filter(Boolean);

  const totalStart = IS_BETA_BUILD ? Date.now() : 0;
  let ftsMs = 0;
  let trigramMs = 0;
  let rerankMs = 0;
  let ftsCandidates = 0;
  let triCandidates = 0;
  let errorCount = 0;

  // 1. Keyword/Text Search (FTS5) - BROAD RETRIEVAL + DYNAMIC RERANKING
  if (queryTokens.length > 0) {
    const ftsQuery = buildFtsQuery(sanitizedQuery);
    const trigramQuery = buildTrigramQuery(sanitizedQuery);

    try {
      console.log(`[hybridSearch] Broad retrieval — FTS: "${ftsQuery}" | Trigram: "${trigramQuery}"`);

      const processRows = (rows: any[]) => {
        const rStart = IS_BETA_BUILD ? Date.now() : 0;
        for (let i = 0; i < rows.length; i++) {
          const row = rows[i];
          // Skip duplicates before splitting keywords or running reranking math.
          if (candidates.has(row.job_id)) continue;
          const docKeywords = row.keywords ? row.keywords.split(' ') : [];
          const relevanceScore = calculateQueryScore(
            queryTokens,
            row.cleaned_ocr_text || '',
            docKeywords,
            row.canonical_ocr_text ?? undefined,
          );
          if (relevanceScore > 0) {
            const w = row.width || 1;
            const h = row.height || 1;
            const aspect = w / h;
            candidates.set(row.job_id, {
              jobId: row.job_id,
              uri: row.uri,
              ocrText: row.cleaned_ocr_text || '',
              keywords: docKeywords,
              score: relevanceScore,
              searchMethod: 'fts',
              width: w,
              height: h,
              aspectRatio: aspect,
              isLandscape: aspect > 1,
            });
          }
        }
        if (IS_BETA_BUILD) rerankMs += Date.now() - rStart;
      };

      // FTS5 leg — only runs when there are safe tokens to match against
      if (ftsQuery.length > 0) {
        const fStart = IS_BETA_BUILD ? Date.now() : 0;
        const ftsMatches = await db.all(sql`
          SELECT
            idx.job_id,
            o.text  as cleaned_ocr_text,
            o.canonical_text as canonical_ocr_text,
            idx.keywords,
            j.image_uri as uri,
            m.width,
            m.height
          FROM screenshot_search_index idx
          JOIN job_journal_jobs j ON j.id = idx.job_id
          LEFT JOIN metadata_stage_results m ON m.job_id = idx.job_id
          LEFT JOIN ocr_postprocess_stage_results o ON o.job_id = idx.job_id
          WHERE screenshot_search_index MATCH ${ftsQuery}
          ORDER BY bm25(screenshot_search_index)
          LIMIT 100
        `);
        if (IS_BETA_BUILD) {
          ftsMs = Date.now() - fStart;
          ftsCandidates = ftsMatches.length;
        }
        processRows(ftsMatches);
      }

      // Trigram leg — always runs as long as trigramQuery has content
      if (trigramQuery.length > 0) {
        const tStart = IS_BETA_BUILD ? Date.now() : 0;
        const triMatches = await db.all(sql`
          SELECT
            tri.job_id,
            o.text  as cleaned_ocr_text,
            o.canonical_text as canonical_ocr_text,
            tri.keywords,
            j.image_uri as uri,
            m.width,
            m.height
          FROM screenshot_search_trigram tri
          JOIN job_journal_jobs j ON j.id = tri.job_id
          LEFT JOIN metadata_stage_results m ON m.job_id = tri.job_id
          LEFT JOIN ocr_postprocess_stage_results o ON o.job_id = tri.job_id
          WHERE screenshot_search_trigram MATCH ${trigramQuery}
          ORDER BY bm25(screenshot_search_trigram)
          LIMIT 100
        `);
        if (IS_BETA_BUILD) {
          trigramMs = Date.now() - tStart;
          triCandidates = triMatches.length;
        }
        processRows(triMatches);
      }

      console.log(`[hybridSearch] ${candidates.size} candidates after broad retrieval. Reranking...`);
    } catch (err) {
      if (IS_BETA_BUILD) errorCount += 1;
      console.warn('[hybridSearch] FTS broad retrieval/reranking failed:', err);
    }
  }

  const finalResults = Array.from(candidates.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  if (IS_BETA_BUILD) {
    void recordSearchMetric({
      wordCount: queryTokens.length,
      ftsMs,
      trigramMs,
      rerankMs,
      totalMs: Date.now() - totalStart,
      ftsCandidates,
      triCandidates,
      resultCount: finalResults.length,
      errorCount,
    });
  }
    
  if (finalResults.length === 0) {
    const countResult = await db.all(sql`SELECT count(*) as count FROM screenshot_search_index`) as { count: number }[];
    console.log(`[hybridSearch] No results found for query: "${sanitizedQuery}". Index contains ${countResult[0]?.count ?? 0} total documents.`);
  }

  return finalResults;
}

export async function getRecentItems(limit: number = 12): Promise<SearchResult[]> {
  const db = await getDrizzleDb();
  
  const rawMatches = await db.all(sql`
    SELECT 
      j.id as job_id,
      j.image_uri as uri,
      m.width,
      m.height
    FROM job_journal_jobs j
    LEFT JOIN metadata_stage_results m ON m.job_id = j.id
    WHERE j.status = 'completed'
    ORDER BY j.created_at DESC
    LIMIT ${limit}
  `);

  return rawMatches.map((row: any) => {
    const w = row.width || 1;
    const h = row.height || 1;
    const aspect = w / h;
    return {
      jobId: row.job_id,
      uri: row.uri,
      ocrText: '',
      keywords: [],
      score: 1.0,
      searchMethod: 'fts',
      width: w,
      height: h,
      aspectRatio: aspect,
      isLandscape: aspect > 1,
    } as SearchResult;
  });
}
