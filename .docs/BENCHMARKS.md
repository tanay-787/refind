# Refind On-Device Benchmarks

All numbers below were measured directly on physical hardware using the beta-gated local metrics collector (`EXPO_PUBLIC_APP_VARIANT=beta`, zero network egress) and Android `dumpsys`.

## Test Environment

- **Device:** Realme RMX3867 (`RMX3867IN`), Android 14 (API 34), ~8 GB RAM (`7.9 GB` reported)
- **Build:** Release APK (Hermes AOT, R8 minification & resource shrinking enabled)
- **Library:** Real personal screenshot collection (`4,097` screenshots: `1,827` portrait, `2,270` landscape tiled)
- **Note:** Search latency sample is `N = 10` on the full `4,097`-shot index (`N = 7` baseline). Treat `p50` as the reliable steady-state metric.

## Before → After Scorecard

| Metric | Baseline (`N = 3,386`) | Final (`N = 4,097`, 100% complete) | Delta |
|---|---:|---:|---:|
| Release APK size | `68.47 MB` | `58.12 MB` | `-10.35 MB` (`-15.1%`) |
| DEX size (compressed) | `16.54 MB` (5 files) | `6.74 MB` (3 files) | `-9.80 MB` (`-59.2%`) |
| Manifest permissions | `19` (incl. `INTERNET`) | `14` (zero network) | `-5` permissions |
| DataTransport `JobScheduler` | Active queued job | None | Removed |
| `TOTAL PSS` memory | `1,089 MB` *(active)* | `401.6 MB` *(post-run)* | `-687 MB` (`-63.1%`) |
| `Native Heap` PSS | `529–782 MB` | `308.5 MB` | Bounded |
| `keyword_stage_results` rows | `452,248` (`~134/shot`) | `0` | `-100%` |
| SQLite DB size per screenshot | `49.87 KB` (`168.87 MB`) | `29.43 KB` (`120.59 MB`) | `-41.0%` |
| Portrait OCR (`p50 / p95 / p99`) | `459 / 725 / 1,045 ms` | `429 / 684 / 928 ms` | `-6.5%` p50, `-11.2%` p99 |
| Landscape tiled OCR (`p50 / p95 / p99`) | `1,342 / 1,800 / 8,412 ms` | `574 / 786 / 926 ms` | `2.34×` p50, `9.1×` p99 |
| Combined OCR mean | `1,146.7 ms` | `524.3 ms` | `2.19×` faster |
| `ocr_postprocess` (`p50 / p95`) | `27 / 49 ms` | `23 / 39 ms` | `-14.8%` p50 |
| Post-OCR indexing (`p50`) | `160 ms` (`keywords` + `index_fts`) | `66 ms` (`index_fts` alone) | `2.42×` faster |
| End-to-end mean per screenshot | `1,427.3 ms` (`0.70/s`) | `617.2 ms` (`1.62/s`) | `2.31×` faster |
| Total serial compute (`4,097` shots) | `~97.4 min` *(projected)* | `42.1 min` *(measured)* | `-55.3 min` |
| Stage failures | `2 / 13,551` (2 timeouts) | `0 / 12,291` (`0.00%`) | Zero failures |
| Empty OCR rate | `27 / 3,386` (`0.80%`) | `32 / 4,097` (`0.78%`) | Recall preserved |
| Search `totalMs` (`p50 / p95`) | `181 / 405 ms` | `10 / 93 ms` (`mean 28 ms`) | `18.1×` p50, `4.4×` p95 |
| Search `rerankMs` (`p50 / p95`) | `143 / 345 ms` | `1 / 26 ms` | `143×` p50, `13.3×` p95 |
| Search zero-result rate | `0%` (`N = 7`) | `0%` (`N = 10`) | Clean |
| FTS5 syntax errors | `0` | `0` | Clean |

## What Drove the Gains

1. **In-memory native Kotlin tiling + singleton `TextRecognizer` + `bitmap.recycle()`** (`modules/expo-mlkit-ocr`): eliminated `ImageManipulator` temp JPEG encode/decode round-trips, capped upscaled tile width at `1600px` (down from `2500×2160` 5.4 MP tiles), and stopped leaking native ML Kit clients.
2. **Removed redundant `keywords` stage** (`src/core/jobjournal/stages/06-index_fts.stage.ts`): computed expanded tokens in memory during `index_fts` inside a single `BEGIN`/`COMMIT` transaction, eliminating `452,248` redundant rows.
3. **FTS5 query + reranking overhaul** (`src/core/jobjournal/search/core.ts`, `hybrid.ts`): safe quoted prefix queries, uncorrupted trigram queries, `ORDER BY bm25(...)` before `LIMIT 100`, ASCII fast-path in `canonicalize()`, `Set` lookup over pre-canonicalized keywords, and reusing SQLite `canonical_text`.
4. **R8 minification + resource shrinking + privacy hardening** (`app.json`, `plugins/withHardenedPrivacy.js`): dropped `9.8 MB` of compressed DEX, stripped `INTERNET`, `ACCESS_NETWORK_STATE`, `SYSTEM_ALERT_WINDOW`, biometric permissions, DataTransport uploaders, and the Google-encrypted Dependency Info block.
5. **Single-store state refactor** (`engine-control.ts`, `useJobJournalStore.ts`): removed duplicate `useLiveQuery` and 2-second SQLite polling intervals and decoupled notifications from core engine state.

## Offline Retrieval Regression Gate

`scripts/eval-search.mjs` runs on Node 24's built-in `node:sqlite` (FTS5 + trigram) over 30 synthetic documents (`33` positive / `3` negative queries):

- Before FTS5 fixes: `Hit@1 78.8% (26/33)`, `Hit@3 81.8% (27/33)`, `MRR 0.803`, `6` syntax errors, `18.2%` zero-result rate.
- After FTS5 fixes: `Hit@1 97.0% (32/33)`, `Hit@3 100.0% (33/33)`, `MRR 0.985`, `0` syntax errors, `0.0%` zero-result rate.
