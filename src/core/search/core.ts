/**
 * Pure search & text normalization helpers shared by the on-device pipeline
 * and the offline Node retrieval evaluation harness (zero RN/Expo imports).
 */

/**
 * Normalizes visually similar characters to a canonical base for OCR stability.
 * Bridges errors like I/l/1, 0/O, etc.
 */
const NON_ASCII_RE = /[^\x00-\x7F]/;

export function canonicalize(text: string): string {
  if (!text) return '';
  const base = NON_ASCII_RE.test(text)
    ? text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    : text;
  return base
    .toLowerCase()
    .replace(/[0oO]/g, 'o')
    .replace(/[1lLiI|]/g, 'i')
    .replace(/[sS5]/g, 's')
    .replace(/[zZ2]/g, 'z')
    .trim();
}

/**
 * Splits a token into sub-tokens based on case changes and symbols.
 * Example: "ARGxInfyy" -> ["ARGx", "Infyy", "Infy", "ARG"]
 */
export function expandToken(token: string): string[] {
  if (token.length <= 3) return [];

  const results = new Set<string>();

  const parts = token.split(/([A-Z][a-z]+|(?=[A-Z][A-Z])|[^a-zA-Z0-9]+)/).filter(Boolean);

  if (parts.length > 1) {
    parts.forEach((p) => {
      const clean = p.replace(/[^a-zA-Z0-9]/g, '');
      if (clean.length >= 3) results.add(clean);
    });
  }

  if (token.length > 6) {
    results.add(token.slice(0, Math.floor(token.length / 2)));
    results.add(token.slice(Math.floor(token.length / 2)));
  }

  return Array.from(results);
}

export function extractKeywords(text: string): string[] {
  if (!text) return [];
  const rawTokens = text.split(/[\s,!;?|()\[\]{}]+/).filter((t) => t.length >= 2);
  const units = new Set<string>();

  for (const token of rawTokens) {
    units.add(token);
    const canon = canonicalize(token);
    if (canon.length >= 2) units.add(canon);

    const expansions = expandToken(token);
    expansions.forEach((e) => {
      units.add(e);
      const canonE = canonicalize(e);
      if (canonE.length >= 2) units.add(canonE);
    });
  }

  return Array.from(units);
}

export function buildFtsQuery(query: string): string {
  const FTS5_OPERATORS = /^(AND|OR|NOT)$/i;
  // Split on any non-alphanumeric separator so hyphens, dots, and slashes
  // never trigger FTS5 syntax errors or unintended NOT operators.
  const rawParts = query
    .trim()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 0 && !FTS5_OPERATORS.test(t));

  const safeTokens = Array.from(new Set(rawParts));
  return safeTokens.map((t) => `"${t}"*`).join(' OR ');
}

export function buildTrigramQuery(query: string): string {
  // Do NOT canonicalize here: screenshot_search_trigram indexes raw OCR text,
  // so mapping l/1/i, 0/o, s/5, z/2 broke exact substring lookups (e.g. "alladium" -> "aiiadium").
  // FTS5 trigram requires tokens of at least 3 characters.
  const parts = query
    .trim()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length >= 3);

  const unique = Array.from(new Set(parts));
  return unique.map((t) => `"${t}"`).join(' OR ');
}

export function calculateQueryScore(
  queryTokens: string[],
  docText: string,
  docKeywords: string[],
  canonicalDocText?: string,
): number {
  if (queryTokens.length === 0) return 0;

  let matches = 0;
  // Prefer precomputed canonical_text from SQLite when available.
  const canonDoc = canonicalDocText !== undefined ? canonicalDocText : canonicalize(docText);
  // keywords already includes canonical forms produced by extractKeywords().
  const keywordSet = new Set<string>(docKeywords);

  for (let i = 0; i < queryTokens.length; i++) {
    const canonToken = canonicalize(queryTokens[i]);
    if (keywordSet.has(canonToken)) {
      matches += 1.0;
    } else if (canonDoc.includes(canonToken)) {
      matches += 0.5;
    }
  }

  return matches / queryTokens.length;
}
