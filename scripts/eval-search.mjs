import { DatabaseSync } from 'node:sqlite';
import { performance } from 'node:perf_hooks';
import {
  buildFtsQuery,
  buildTrigramQuery,
  calculateQueryScore,
  extractKeywords,
} from '../src/core/jobjournal/search/core.ts';

/**
 * Offline retrieval evaluation harness for Refind's real SQLite FTS5 + trigram search.
 * Run with: node scripts/eval-search.mjs
 * Requires Node 22.13+/24+ (uses built-in node:sqlite + native TS stripping).
 */

const DOCS = [
  { id: 'flight-indigo', text: 'IndiGo Boarding Pass PNR XY7K9M Mumbai BOM to Delhi DEL Gate 14 Seat 12A Departure 06:45' },
  { id: 'upi-rent', text: 'PhonePe Paid Rs 18,500 to Rajesh Mehta UPI/412398765432 Monthly Rent October 2026' },
  { id: 'amazon-headphones', text: 'Amazon.in Order Confirmed Sony WH-1000XM5 Wireless Headphones Total 26,990 Delivered Tuesday' },
  { id: 'invoice-design', text: 'Tax Invoice INV-2026-0419 Studio North Design Services Amount Due INR 42,000 GST included' },
  { id: 'wifi-cafe', text: 'Blue Tokai Roasters Guest WiFi Network: Tokai_Guests Password: ColdBrew2026!' },
  { id: 'release-notes', text: 'Refind v1.10.0 Release Notes Bundled offline ML Kit OCR fix and home route mount crash resolved' },
  { id: 'github-pr', text: 'PR #47177 expo-media-library Add accessPrivileges to PermissionResponse type merged by Wenszel' },
  { id: 'recipe-pasta', text: 'Garlic Butter Pasta 200g spaghetti 4 cloves garlic parmesan chili flakes olive oil cook 9 minutes' },
  { id: 'doctor-rx', text: 'Dr. Kavita Nair Prescription Vitamin D3 60000 IU once weekly after dinner for 8 weeks' },
  { id: 'razorpay-receipt', text: 'Razorpay Payment Successful Order #RZP991820 Amount Rs 1,499 Cloud Hosting Annual Plan' },
  { id: 'whatsapp-chat', text: 'Priya: Hey did you check the ARGxInfyy benchmark screenshot from yesterday? Meeting moved to Friday 4pm' },
  { id: 'code-sqlite', text: 'CREATE VIRTUAL TABLE search_idx USING fts5(job_id, ocr_text, keywords, tokenize=trigram);' },
  { id: 'quote-minimal', text: 'Simplicity beats sophistication. Every dependency must justify its existence. Working solutions beat perfection.' },
  { id: 'movie-tickets', text: 'BookMyShow Interstellar IMAX 70mm Phoenix Palladium Screen 2 Row F Seat 11 12 Sunday 7:30 PM' },
  { id: 'metro-pass', text: 'Mumbai Metro Line 3 QR Ticket Dadar to BKC Valid until 23:59 Fare Rs 40' },
  { id: 'ocr-noisy-invoice', text: '1nvoice #AB092 Total 0wed Rs 5,200 Due Date 15 Nov He11o Support Team' },
  { id: 'expo-rn-bug', text: 'Error 560227702 AVAudioSessionCategoryRecord contention with AVPlayer teardown cooldown 150ms' },
  { id: 'hotel-goa', text: 'Airbnb Reservation Confirmed Villa Solis Anjuna Goa Check-in Dec 28 Check-out Jan 2 Host: Vikram' },
  { id: 'gym-plan', text: 'Push Day Bench Press 4x8 Overhead Press 3x10 Lateral Raises 4x15 Tricep Rope Pushdown 3x12' },
  { id: 'book-rec', text: 'Reading List Designing Data-Intensive Applications Martin Kleppmann Chapter 3 Storage and Retrieval' },
  { id: 'bank-ifsc', text: 'HDFC Bank Account Details Account Holder Tanay IFSC HDFC0001234 Branch Dombivli East' },
  { id: 'zomato-order', text: 'Zomato Order Delivered Truffles Koramangala All American Cheese Burger Peri Peri Fries Total Rs 615' },
  { id: 'git-cheat', text: 'git rebase -i HEAD~3 git cherry-pick --no-commit react-native upgrade checklist' },
  { id: 'concert-ticket', text: 'Coldplay Music of the Spheres DY Patil Stadium Navi Mumbai Standing Zone Gate 7' },
  { id: 'email-followup', text: 'From: hr@acme.dev Subject: Interview Follow Up not working link please resend calendar invite' },
  { id: 'electricity-bill', text: 'MSEDCL Electricity Bill Consumer 091234567890 Payable Rs 2,340 Before 12 Nov 2026' },
  { id: 'spotify-playlist', text: 'Late Night Coding Lo-Fi Beats Instrumental Focus Playlist 4h 12m' },
  { id: 'flutter-vs-rn', text: 'Thread: Should we pick react-native or flutter for offline first SQLite apps on Android?' },
  { id: 'packing-list', text: 'Travel Packing List passport charger powerbank earbuds rain jacket sunscreen medicines' },
  { id: 'domain-renewal', text: 'Cloudflare Domain Renewal tanaygupte.dev Auto-renew enabled Next billing Oct 2027 USD 12.00' },
];

// expected: docId, or null for negative queries that should return 0 results
const CASES = [
  // Exact & natural queries
  { query: 'boarding pass delhi', expected: 'flight-indigo', tag: 'exact' },
  { query: 'PNR XY7K9M', expected: 'flight-indigo', tag: 'exact' },
  { query: 'coldbrew wifi password', expected: 'wifi-cafe', tag: 'exact' },
  { query: 'vitamin D3 weekly', expected: 'doctor-rx', tag: 'exact' },
  { query: 'kleppmann storage', expected: 'book-rec', tag: 'exact' },
  { query: 'interstellar imax', expected: 'movie-tickets', tag: 'exact' },
  { query: 'domain renewal', expected: 'domain-renewal', tag: 'exact' },
  { query: 'hdfc ifsc', expected: 'bank-ifsc', tag: 'exact' },
  { query: 'truffles burger', expected: 'zomato-order', tag: 'exact' },
  { query: 'bench press lateral', expected: 'gym-plan', tag: 'exact' },

  // Expanded camelCase / compound tokens
  { query: 'Infy', expected: 'whatsapp-chat', tag: 'expansion' },
  { query: 'accessPrivileges', expected: 'github-pr', tag: 'expansion' },

  // Partial / substring recall (trigram strength)
  { query: 'headphones', expected: 'amazon-headphones', tag: 'substring' },
  { query: 'phon', expected: 'upi-rent', tag: 'prefix' },
  { query: 'zoma', expected: 'zomato-order', tag: 'prefix' },
  { query: 'koramang', expected: 'zomato-order', tag: 'substring' },
  { query: 'alladium', expected: 'movie-tickets', tag: 'substring' },
  { query: 'azorpay', expected: 'razorpay-receipt', tag: 'substring' },
  { query: 'nvoice', expected: 'invoice-design', tag: 'substring' },
  { query: 'datt', expected: null, tag: 'negative' },

  // Punctuation / hyphens / dots / slashes (FTS5 syntax hazards!)
  { query: 'INV-2026-0419', expected: 'invoice-design', tag: 'punctuation' },
  { query: 'v1.10.0', expected: 'release-notes', tag: 'punctuation' },
  { query: 'UPI/412398765432', expected: 'upi-rent', tag: 'punctuation' },
  { query: 'WH-1000XM5', expected: 'amazon-headphones', tag: 'punctuation' },
  { query: 'react-native sqlite', expected: 'flutter-vs-rn', tag: 'punctuation' },
  { query: 'tanaygupte.dev', expected: 'domain-renewal', tag: 'punctuation' },

  // OCR noise & homoglyph canonicalization
  { query: 'invoice owed hello', expected: 'ocr-noisy-invoice', tag: 'ocr-noise' },
  { query: '2026', expected: 'invoice-design', tag: 'numeric-trigram' },
  { query: '560227702', expected: 'expo-rn-bug', tag: 'numeric-trigram' },

  // Multi-word with stopwords / boolean words
  { query: 'flight to delhi', expected: 'flight-indigo', tag: 'stopword' },
  { query: 'order from razorpay', expected: 'razorpay-receipt', tag: 'stopword' },
  { query: 'not working link', expected: 'email-followup', tag: 'boolean-word' },

  // Typos (partial fuzzy check)
  { query: 'amazn headphones', expected: 'amazon-headphones', tag: 'typo' },
  { query: 'goa villa anjuna', expected: 'hotel-goa', tag: 'exact' },

  // Negative queries (should return zero results)
  { query: 'pineapple spaceship', expected: null, tag: 'negative' },
  { query: 'quantum toaster', expected: null, tag: 'negative' },
];

function setupDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE job_journal_jobs (id TEXT PRIMARY KEY, image_uri TEXT NOT NULL);
    CREATE TABLE ocr_postprocess_stage_results (job_id TEXT PRIMARY KEY, text TEXT);
    CREATE VIRTUAL TABLE screenshot_search_index USING fts5(job_id, ocr_text, keywords);
    CREATE VIRTUAL TABLE screenshot_search_trigram USING fts5(job_id, ocr_text, keywords, tokenize='trigram');
  `);

  const insJob = db.prepare('INSERT INTO job_journal_jobs (id, image_uri) VALUES (?, ?)');
  const insPost = db.prepare('INSERT INTO ocr_postprocess_stage_results (job_id, text) VALUES (?, ?)');
  const insFts = db.prepare('INSERT INTO screenshot_search_index (job_id, ocr_text, keywords) VALUES (?, ?, ?)');
  const insTri = db.prepare('INSERT INTO screenshot_search_trigram (job_id, ocr_text, keywords) VALUES (?, ?, ?)');

  for (const doc of DOCS) {
    const keywords = extractKeywords(doc.text).join(' ');
    insJob.run(doc.id, `file:///screenshots/${doc.id}.png`);
    insPost.run(doc.id, doc.text);
    insFts.run(doc.id, doc.text, keywords);
    insTri.run(doc.id, doc.text, '');
  }
  return db;
}

function runSearch(db, query, limit = 10) {
  const candidates = new Map();
  const sanitized = query.trim();
  const queryTokens = sanitized.split(/\s+/).filter(Boolean);
  const ftsQuery = buildFtsQuery(sanitized);
  const trigramQuery = buildTrigramQuery(sanitized);
  let errorCount = 0;

  const processRows = (rows) => {
    for (const row of rows) {
      const docKeywords = row.keywords ? row.keywords.split(' ') : [];
      const score = calculateQueryScore(queryTokens, row.cleaned_ocr_text || '', docKeywords);
      if (score > 0 && !candidates.has(row.job_id)) {
        candidates.set(row.job_id, { jobId: row.job_id, score });
      }
    }
  };

  if (ftsQuery.length > 0) {
    try {
      const stmt = db.prepare(`
        SELECT idx.job_id, o.text as cleaned_ocr_text, idx.keywords
        FROM screenshot_search_index idx
        JOIN job_journal_jobs j ON j.id = idx.job_id
        LEFT JOIN ocr_postprocess_stage_results o ON o.job_id = idx.job_id
        WHERE screenshot_search_index MATCH ?
        ORDER BY bm25(screenshot_search_index)
        LIMIT 100
      `);
      processRows(stmt.all(ftsQuery));
    } catch {
      errorCount += 1;
    }
  }

  if (trigramQuery.length > 0) {
    try {
      const stmt = db.prepare(`
        SELECT tri.job_id, o.text as cleaned_ocr_text, tri.keywords
        FROM screenshot_search_trigram tri
        JOIN job_journal_jobs j ON j.id = tri.job_id
        LEFT JOIN ocr_postprocess_stage_results o ON o.job_id = tri.job_id
        WHERE screenshot_search_trigram MATCH ?
        ORDER BY bm25(screenshot_search_trigram)
        LIMIT 100
      `);
      processRows(stmt.all(trigramQuery));
    } catch {
      errorCount += 1;
    }
  }

  const results = Array.from(candidates.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return { results, errorCount, ftsQuery, trigramQuery };
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)];
}

const db = setupDb();
const positives = CASES.filter((c) => c.expected !== null);
const negatives = CASES.filter((c) => c.expected === null);

let hit1 = 0;
let hit3 = 0;
let rrSum = 0;
let posZeroResults = 0;
let totalFtsErrors = 0;
let negFalsePositives = 0;
const latencies = [];
const failures = [];

for (const tc of CASES) {
  const t0 = performance.now();
  const { results, errorCount, ftsQuery, trigramQuery } = runSearch(db, tc.query);
  latencies.push(performance.now() - t0);
  totalFtsErrors += errorCount;

  if (tc.expected === null) {
    if (results.length > 0) {
      negFalsePositives += 1;
      failures.push({ ...tc, got: results.slice(0, 3).map((r) => r.jobId), errorCount, ftsQuery, trigramQuery });
    }
    continue;
  }

  if (results.length === 0) posZeroResults += 1;
  const rank = results.findIndex((r) => r.jobId === tc.expected) + 1;
  if (rank === 1) hit1 += 1;
  if (rank >= 1 && rank <= 3) hit3 += 1;
  if (rank >= 1) rrSum += 1 / rank;

  if (rank !== 1) {
    failures.push({
      ...tc,
      rank: rank || 'MISS',
      got: results.slice(0, 3).map((r) => `${r.jobId}(${r.score.toFixed(2)})`),
      errorCount,
      ftsQuery,
      trigramQuery,
    });
  }
}

latencies.sort((a, b) => a - b);

console.log(`\n=== Refind Offline Retrieval Eval (${DOCS.length} docs, ${positives.length} pos / ${negatives.length} neg queries) ===`);
console.log(`Hit@1:            ${hit1}/${positives.length} (${((hit1 / positives.length) * 100).toFixed(1)}%)`);
console.log(`Hit@3:            ${hit3}/${positives.length} (${((hit3 / positives.length) * 100).toFixed(1)}%)`);
console.log(`MRR:              ${(rrSum / positives.length).toFixed(3)}`);
console.log(`Zero-result rate: ${posZeroResults}/${positives.length} (${((posZeroResults / positives.length) * 100).toFixed(1)}%)`);
console.log(`FTS syntax errs:  ${totalFtsErrors}`);
console.log(`Neg false pos:    ${negFalsePositives}/${negatives.length}`);
console.log(`Latency p50/p95:  ${percentile(latencies, 50).toFixed(2)} ms / ${percentile(latencies, 95).toFixed(2)} ms`);

if (failures.length > 0) {
  console.log('\n--- Non-Hit@1 / Issues ---');
  for (const f of failures) {
    console.log(`[${f.tag}] "${f.query}" -> expected=${f.expected} rank=${f.rank ?? 'FP'} err=${f.errorCount} got=[${f.got.join(', ')}] (fts="${f.ftsQuery}" tri="${f.trigramQuery}")`);
  }
}
console.log('');
