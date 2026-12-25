# Job Journal Module Structure

## Execution Flow (Outer Numbering)

```
01-source.ts          → Discover screenshots from MediaStore
02-intake.ts          → Ingest & dedupe (with metadata extraction) → initialize jobs
03-executor.ts        → Manage execution state (claim/complete/fail/recover)
04-stages.ts          → Stage exports (DAG registry)
05-runner.ts          → Orchestrate stage execution and timeouts
scheduler.ts          → Foreground service & background sync scheduling
engine-control.ts     → Pause / resume / stop engine controller
```

## Stage DAG Flow (Inner Numbering within `stages/`)

```
01-ocr.stage.ts             → Extract text & bounds via native expo-mlkit-ocr
02-ocr_postprocess.stage.ts → Clean text, normalize whitespace, canonicalize
03-index_fts.stage.ts       → Extract keywords in-memory & index SQLite FTS5 + Trigram tables
```

## Key Concepts

- **Dependency DAG**: `ocr` → `ocr_postprocess` → `index_fts`.
- **Instant Search Path**: intake (metadata) → ocr → ocr_postprocess → index_fts.
- **Resumable**: Stages can fail and be retried independently; leases prevent concurrent worker collisions.
- **Durable**: All state persists in SQLite `job_journal_*` tables; app process kills or crashes don't lose progress.
