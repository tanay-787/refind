# Product Documentation: Refind

> **"A memory, made searchable."**  
> 100% On-Device, Private Screenshot Recall Search Engine & Text Extraction Utility for Android.

---

## 1. Executive Summary & Product Vision

### 1.1 The Problem: The Screenshot Graveyard
Every day, mobile users take screenshots as an act of intentional capture: a flight confirmation, an online receipt, a WhatsApp chat snippet, a witty tweet, a medical prescription, a line of code, or an article quote. In that moment, the user recognizes value and preserves it.

Days or months later, when that information is needed, the experience degrades into frustration. Native gallery apps organize media chronologically or by generic computer-vision photo tags (e.g., "Food", "Outdoors", "Documents"). They treat a screenshot containing a critical order number the same way they treat a blurry vacation snapshot. The user is forced to endlessly scroll through thousands of thumbnails, hoping their eye catches a recognizable visual silhouette.

**The core thesis of Refind is simple:** *The problem was never taking the screenshot. The problem was finding it again.*

### 1.2 Product Definition & Mission
Refind is **not a photo gallery**, **not a media organizer**, and **not a cloud vault**. 

Refind is a **high-throughput, local indexing engine paired with a recall search interface**. It transforms an Android device's unorganized screenshot directory into a queryable knowledge base. Users search using the words, phrases, and natural language concepts they remember seeing inside their screenshots. Refind executes full-text retrieval on-device and instantly surfaces the exact screenshot.

### 1.3 The Core Guarantees
* **100% On-Device Computation**: OCR extraction, text tokenization, keyword generation, and database indexing occur entirely on the local device hardware.
* **Zero Cloud & Zero Telemetry**: The application communicates with no external API servers, includes no crash telemetry SDKs (no Firebase, no Sentry), no ad trackers, and no analytics beacons.
* **Zero Account Footprint**: No authentication, registration, phone number, or email is required.
* **Offline Independence**: Refind requires no internet access to function. Bundled offline machine learning models guarantee text extraction anywhere, anytime.

### 1.4 Design Philosophy: Instrument-Grade Software & Mechanical Honesty
Refind rejects the false dichotomy of modern software design:
* **The Paternalistic Extreme (Apple-style Over-Simplification)**: Stripping away metrics, hiding numbers, and treating users like children who cannot handle the truth of their device.
* **The Spaghetti Extreme (Android-style Chaos)**: Dumping raw, unstyled toggles and cognitive clutter everywhere.

Refind pioneers **Instrument-Grade Software**:
* **Invisible Surface Polish**: Starts with the human experience and works backward to the technology. The interface is silent, fluid (120Hz spring physics), edge-to-edge, and delivers search results in three keystrokes.
* **Mechanical Honesty ("The Sapphire Caseback")**: Like a luxury skeleton watch, the front is disciplined and understated, but the hood is unlatched. The 180° radial arc gauge in the header gives power users a precision tachometer of their library's indexing state (`Ready • Pending • Failed`), rendered in crisp **JetBrains Mono**.
* **Data Sovereignty as a Moral Center**: Screenshots contain intimate financial records, tickets, notes, and conversations. The cloud does not deserve to see your life. Refind builds the search engine into the silicon itself.

---

## 2. Product Metadata & Current Release State

| Property | Value / Specification |
|---|---|
| **App Name** | Refind |
| **Package Identifier** | `com.tanay22.refind` |
| **Current Version** | `1.11.0` |
| **Platform Target** | Android 8.0+ (API Level 26+) |
| **Target Architecture** | ARM64 (`arm64-v8a`) single-ABI release APK (`~58 MB`) |
| **Core Framework** | React Native `0.85.3` / Expo SDK `56.0.11` (New Architecture ready) |
| **Primary Languages** | TypeScript (App & Pipeline), Kotlin (Native OCR Module), SQL (FTS5 Engine) |
| **Styling & Design** | HeroUI Native `1.0.11` + Uniwind (Tailwind CSS v4) + Material You Dynamic Color Engine |
| **Local Storage** | SQLite (`expo-sqlite` with WAL mode & FTS5) + Drizzle ORM `0.45.2` |
| **License** | Apache License, Version 2.0 |
| **Distribution** | GitHub Releases (`arm64-v8a` APK), Obtainium, IzzyOnDroid (hardening complete) |

---

## 3. Historical Evolution & Major Strategic Pivots

Refind’s current architecture is the result of deliberate engineering decisions, empirical mobile benchmarking, and rigorous simplification based on real-world constraints.

```
May 2026                     June 2026                 July - Sept 2026           Oct - Nov 2026            Nov 2026
┌──────────────────────┐    ┌────────────────────┐    ┌─────────────────────┐    ┌────────────────────┐    ┌────────────────────┐
│ Pivot 1: The ML Trap │    │ Pivot 2: IA & UX   │    │ Pivot 3: Pipeline   │    │ Pivot 4: UI Engine │    │ Pivot 5: Native    │
│ ExecuTorch + SigLIP  │───>│ Single-Screen      │───>│ Depth-First Fused   │───>│ Jetpack Compose    │───>│ Custom in-tree     │
│ vector search purged │    │ Canvas replaces    │    │ Job Execution &     │    │ Host replaced with │    │ expo-mlkit-ocr     │
│ for lean OCR + FTS5  │    │ multi-tab Library  │    │ Foreground Service  │    │ Pure RN + HeroUI   │    │ module (Kotlin)    │
└──────────────────────┘    └────────────────────┘    └─────────────────────┘    └────────────────────┘    └────────────────────┘
```

### 3.1 Pivot 1: Stripping On-Device Multimodal Embeddings (SigLIP2 / Gemma 3)
* **Initial Direction (May 2026)**: The project initially set out to implement multimodal semantic search. It integrated Meta’s ExecuTorch runtime to execute on-device SigLIP2 vision-language models and Gemma 3 LLM checkpoints (`feba577`, `917e170`). The plan was to generate 768- or 1152-dimensional dense vector embeddings for every screenshot and store them in an on-device vector index (`04-embedding.stage.ts`, `07-index_vec.stage.ts`).
* **The Reality & Failure Mode**:
  1. *Model Weight & APK Bloat*: The quantized model weights ballooned the application download size by several hundred megabytes.
  2. *Inference Latency & Thermal Throttling*: Generating a single dense image embedding took 1.5 to 4 seconds on mobile NPUs/CPUs. For users with 5,000+ screenshots, full library indexing would take hours, severely draining the battery and triggering OS thermal throttling.
  3. *Toolchain Fragility*: PyTorch ExecuTorch bindings introduced complex native compilation requirements (NDK, CMake, Gradle 9.0 pinning) that routinely broke across Android targets.
* **The Strategic Shift (June 12, 2026 - Commit `6fd1094`)**:
  - ExecuTorch, SigLIP2 binaries, and vector database stages were **surgically stripped**.
  - The pipeline was refocused into a lean, deterministic, low-resource DAG: **High-precision OCR + Script Detection + Exhaustive Keyword Token Expansion + SQLite FTS5 (Trigram & Standard Prefix Search)**.
  - *Result*: Indexing throughput increased by over 1,000%, binary size dropped drastically, battery consumption became negligible, and search precision for actual text queries increased.

### 3.2 Pivot 2: Information Architecture & Navigation Consolidation
* **Initial Direction (Early June 2026)**: The app used a multi-tab structure (`src/app/(tabs)/_layout.tsx`): a "Search" tab and a dedicated "Library" tab (`library.tsx`). The Library tab exposed granular engineering metrics: multi-segment progress bars ("Power Search Ready" vs "Simple Search Ready" vs "In Process") and queue counters.
* **The Problem**: Violating fundamental UX principles: users were forced to manage an ingestion pipeline rather than experience the immediate value of search. Segmenting search readiness into multiple tiers created cognitive friction.
* **The Strategic Shift (June 21, 2026 - Commit `c83797c`, `7fa68fd`)**:
  - The project was officially renamed to **Refind**.
  - The multi-tab system was deleted in favor of a **unified, single-screen home route** (`src/app/home.tsx`).
  - The UI adopted modern local-AI patterns: **Progressive Ingestion** and **Search Before Complete**. Technical metrics were encapsulated into an interactive `AboutCommunitySheet` featuring an aesthetic `RadialChart` discovery breakdown.

### 3.3 Pivot 3: Pipeline Execution Flow (Breadth-First to Depth-First 3-Stage DAG)
* **Initial Direction (June 2026)**: The pipeline runner executed stage-by-stage across the entire library queue (e.g., executing OCR across 2,000 items, then post-processing all 2,000, then indexing all 2,000).
* **The Problem**: Unacceptable **Time-to-First-Value (TTFV)**. If a user had 3,000 screenshots, zero screenshots became searchable until the entire batch completed the final indexing stage.
* **The Strategic Shift (July 2026 → December 2026 - Commits `33b74a5`, `ff691e6`, `7adc51b`, `7f5646d`)**:
  - Shifted image metadata extraction directly into the initial `intake` stage.
  - Replaced FIFO breadth-first scheduling with **Depth-First Fused Job Execution** (`runNextJobToCompletion`).
  - In December 2026 (`7f5646d`), deleted the redundant `05-keywords.stage.ts` stage (`452,248` redundant rows removed across `3,386` shots). Each screenshot now runs through a **3-stage DAG**: `ocr` → `ocr_postprocess` → `index_fts` (in-memory token expansion inside a single `BEGIN`/`COMMIT` transaction).
  - *Outcome*: Screenshot #1 is searchable within ~600ms of launch, SQLite DB size per screenshot dropped `-41.0%` (`49.87 → 29.43 KB/shot`), and post-OCR indexing sped up `2.42×`.

### 3.4 Pivot 4: UI Engine Architecture (Jetpack Compose Host to Pure React Native + HeroUI Native)
* **Initial Direction (Late June 2026 - Commit `b2967f0`)**: Refind migrated its screen hierarchy to Android Jetpack Compose via `@expo/ui` (`Host` and `Surface` components) to achieve native Material 3 theming.
* **The Problem**:
  - Nesting pure React Native components (Reanimated gesture handlers, FlashList, and image viewports) inside `@expo/ui` Compose `Host` caused severe native layout deadlocks.
  - The image viewer suffered navigation freezes, gesture hit-slop dropping on app resume, and modal dialog crashes.
* **The Strategic Shift (October - November 2026 - Commits `58bb87d`, `8ae1095`, `4d124fe`, `cf2f1b0`, `fd9a95d`)**:
  - The entire UI layer was rewritten in **100% pure React Native** combined with `react-native-reanimated` and `react-native-gesture-handler`.
  - Jetpack Compose was retained exclusively as an off-screen native color bridge (`getMaterialColors`) to extract dynamic Android system palette tokens.
  - Integrated **HeroUI Native** compound components (`BottomSheet`, `Card`, `Button`, `Chip`, `Separator`, `PressableFeedback`) styled with Uniwind (Tailwind CSS v4).

### 3.5 Pivot 5: OCR Engine: Community Library to Custom In-Tree Kotlin Module
* **Initial Direction (July - October 2026)**: Relied on the third-party `rn-mlkit-ocr` package.
* **The Problem**:
  - Models were downloaded on-demand by Google Play Services, causing OCR to fail completely if the user launched Refind while offline or on ungoogled Android ROMs (GrapheneOS, CalyxOS, LineageOS).
  - Required brittle Gradle build patches (`withMlKitBundled.js`, `modify-gradle-props.js`).
  - Bridge serialization throttled throughput to ~1 screenshot/sec.
* **The Strategic Shift (November – December 2026 - Commits `6e64816`, `4c1863d`, `5e5e085`)**:
  - Developed a custom, in-tree Expo module: **`expo-mlkit-ocr`** (`modules/expo-mlkit-ocr/`).
  - Implemented in Kotlin using structured coroutines (`Dispatchers.Default`), modern Expo JSI bindings, a singleton `TextRecognizer`, in-memory landscape tiling (capped at `1600px` tile width), and explicit `bitmap.recycle()`.
  - Bundled offline Google ML Kit **Latin** model directly in Gradle (dropped Devanagari in `5e5e085` to reduce binary size and memory footprint).
  - *Outcome*: Full offline capability with zero temp JPEG round-trips; measured on RMX3867 (`4,097` screenshots) at **`429 ms` p50 portrait OCR**, **`574 ms` p50 landscape tiled OCR** (`2.34×` faster p50, `9.1×` faster p99), and **`617.2 ms` mean end-to-end (`1.62` screenshots/sec)** with `0` failures.

### 3.6 Pivot 6: Zero-Network Hardening & Single-ABI Release Pipeline
* **Privacy Hardening (December 2026 - Commit `9e2dbee`)**: Custom Expo config plugin `plugins/withHardenedPrivacy.js` strips `INTERNET`, `ACCESS_NETWORK_STATE`, `SYSTEM_ALERT_WINDOW`, and biometric permissions in release builds (`19 → 14` manifest permissions), removes Google DataTransport uploaders, and disables the encrypted Google Dependency Info block (`0x504B4453`). Verified `0 bytes` network traffic on device.
* **APK Footprint & Release CI (`f7f29c3`, `d9af6b2`)**: Enabled R8 minification & resource shrinking (`68.47 → 58.12 MB`, compressed DEX `16.54 → 6.74 MB`), dropped `sqlite-vec`, and moved release builds off EAS's 4-ABI universal APK (`~155 MB`) onto GitHub Actions via `tanay-787/android-toolchain@main` producing a single signed **`arm64-v8a` APK (`~58 MB`)**.

---

## 4. System Architecture & Core Subsystems

```
┌────────────────────────────────────────────────────────────────────────┐
│                        ANDROID MEDIASTORE                              │
│              Detects Screenshots via Filename & Smart Albums           │
└──────────────────────────────────┬─────────────────────────────────────┘
                                   │
                                   ▼
┌────────────────────────────────────────────────────────────────────────┐
│                   01: INTAKE & DEDUPLICATION ENGINE                    │
│   • Generates Content Hash: SHA256 / Stable Metadata Hash              │
│   • Extracts Image Dimensions (W x H) into metadata_stage_results      │
│   • Chunks SQLite Inserts (Batch: 500 query / 100 insert)              │
└──────────────────────────────────┬─────────────────────────────────────┘
                                   │
                                   ▼
┌────────────────────────────────────────────────────────────────────────┐
│            JOBJOURNAL: DURABLE 3-STAGE ACYCLIC GRAPH (DAG)             │
│  ┌──────────────────────────────────────────────────────────────────┐  │
│  │ STAGE 01: NATIVE OCR (expo-mlkit-ocr Kotlin / JSI)               │  │
│  │  • Portrait: Fast global pass                                    │  │
│  │  • Landscape: In-memory tiled deep scan (capped 1600px width)    │  │
│  │  • Singleton TextRecognizer + bitmap.recycle()                   │  │
│  │  • Inverse coordinate projection back to global image space      │  │
│  └───────────────────────────────┬──────────────────────────────────┘  │
│                                  ▼                                     │
│  ┌──────────────────────────────────────────────────────────────────┐  │
│  │ STAGE 02: POSTPROCESS & NORMALIZATION                            │  │
│  │  • Spatial deduplication (intersection/union ratio > 0.7)        │  │
│  │  • Gibberish & OCR noise removal (symbol/digit ratio heuristics) │  │
│  │  • Unicode NFKD canonicalization (I/l/1, 0/O, 5/S mapping)       │  │
│  └───────────────────────────────┬──────────────────────────────────┘  │
│                                  ▼                                     │
│  ┌──────────────────────────────────────────────────────────────────┐  │
│  │ STAGE 03: IN-MEMORY TOKENIZATION & DUAL-LEG FTS5 INDEXING        │  │
│  │  • In-memory token expansion (no separate keywords table)        │  │
│  │  • Standard FTS5: Cleaned text + expanded keywords (BM25)        │  │
│  │  • Trigram FTS5: Raw text for typo & substring fallback          │  │
│  │  • Single BEGIN/COMMIT transaction per screenshot                │  │
│  └──────────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────┬─────────────────────────────────────┘
                                   │
                                   ▼
┌────────────────────────────────────────────────────────────────────────┐
│             QUERY-CONDITIONED RECALL SEARCH & VIEWER                   │
│   • Broad Candidate Retrieval: Standard Prefix Wildcard OR Trigram     │
│   • Query-Conditioned Scorer: Dynamic token-explanation ratio          │
│   • Lens Viewer: Interactive cropping, on-demand re-scan & copy        │
└────────────────────────────────────────────────────────────────────────┘
```

### 4.1 Ingestion & Idempotency Layer (`01-source.ts`, `02-intake.ts`)
* **Discovery Filter**: Media Library smart albums and photo assets are filtered via regular expression:
  ```ts
  const SCREENSHOT_NAME_RE = /screenshot|screen shot|capture/i;
  ```
* **Deduplication Identity**: Each asset receives a stable hash based on metadata keys (`asset.id`, `filename`, `creationTime`, `width`, `height`). This prevents duplicate processing without incurring heavy file hashing I/O across thousands of unindexed images.
* **Batch Ingestion**: Intake processes assets in chunks of 500 to remain safely under SQLite's parameter limits (999), batch-inserting records across `job_journal_jobs`, `stage_executions`, and `metadata_stage_results`.

### 4.2 Durable Workflow Engine (`JobJournal`)
Every screenshot constitutes an isolated, durable workflow governed by strict execution guarantees:
1. **Crash Resilience**: App kills, low-memory conditions, and background terminations do not corrupt state. Stages commit results atomically inside SQLite.
2. **Lease Management (`03-executor.ts`)**: Workers acquire time-bound leases (`leaseUntil`). If a worker dies mid-execution, the lease expires and the stage is safely reclaimed on the next startup via `recoveryExpiredLeases()`.
3. **Hardware "Breathing" Pauses**: During continuous bulk processing, the execution runner introduces a 200ms throttle every 25 completed jobs. This gives the Android garbage collector and the JavaScript event loop time to clear native bitmaps, avoiding Out-Of-Memory (OOM) faults.

### 4.3 Native OCR & The "Tiled Deep Scan" Strategy (`02-ocr.stage.ts`, `modules/expo-mlkit-ocr`)
Standard mobile OCR engines routinely miss small text inside high-density UI screenshots (such as landscape dashboards, dense order forms, or games). Refind solves this with an adaptive scanning architecture implemented natively in Kotlin:
* **Portrait / Square Images**: Executes a single, fast global OCR pass using a reused singleton `TextRecognizer`.
* **Landscape Images (In-Memory Tiled Deep Scan)**:
  1. Splits the decoded `Bitmap` directly in memory into overlapping vertical tiles (avoiding temp JPEG encode/decode round-trips).
  2. Caps upscaled tile width at `1600px` (down from earlier `2500×2160` 5.4 MP tiles) and calls `bitmap.recycle()` explicitly in `finally` to bound native heap usage (`308.5 MB` PSS post-run).
  3. **Inverse Coordinate Projection**: Bounding box frames returned from each tile are mathematically projected back to original global pixel space:
     $$X_{global} = \frac{X_{local}}{Scale} + Offset_X$$
     $$Y_{global} = \frac{Y_{local}}{Scale} + Offset_Y$$
     $$Width_{global} = \frac{Width_{local}}{Scale}, \quad Height_{global} = \frac{Height_{local}}{Scale}$$
* **Engine Prewarming**: When the app initializes, `prewarmOcrEngine()` asynchronously loads the native OCR library off the main UI thread so that the first user interaction experiences zero latency.

### 4.4 Text Post-Processing & Canonicalization (`03-ocr_postprocess.stage.ts`)
Raw OCR outputs contain visual noise, duplicate blocks from tiling, and character substitutions. The post-processing stage applies four filters:
1. **Spatial Deduplication**: If two detected bounding boxes overlap by more than 70% ($\frac{\text{Intersection Area}}{\min(\text{Area}_A, \text{Area}_B)} > 0.7$), the system retains the higher-resolution tile block and discards the duplicate.
2. **Gibberish Filtering**: Blocks with extreme symbol ratios (>40% non-alphanumeric) or coordinate/serial strings (>70% digits with length > 6) are discarded.
3. **Reading-Order Sorting**: Cleaned blocks are topologically sorted vertically and horizontally to preserve logical sentence flow.
4. **OCR Noise Canonicalization (`canonicalize`)**: Bridges common optical recognition errors by normalizing characters to an invariant representation:
   - Decomposes accents via Unicode `NFKD`.
   - Maps visually ambiguous glyphs: `0/O` $\rightarrow$ `o`, `1/l/L/i/I/\|` $\rightarrow$ `i`, `s/S/5` $\rightarrow$ `s`, `z/Z/2` $\rightarrow$ `z`.

### 4.5 In-Memory Token Expansion & FTS5 Writes (`06-index_fts.stage.ts`)
Previously a standalone stage (`05-keywords.stage.ts`), token expansion now runs entirely in memory during `index_fts` to eliminate redundant SQLite writes (`452,248` rows removed):
* Splits tokens on casing transitions and non-alphanumeric boundaries (e.g., `"ARGxInfyy"` generates `"ARGx"`, `"Infyy"`, `"Infy"`, and `"ARG"`).
* Generates prefixes and suffixes for long tokens ($>6$ characters).
* Writes `screenshot_search_index`, `screenshot_search_trigram`, and readiness state inside a single `BEGIN`/`COMMIT` transaction.

### 4.6 Dual-Leg Search & Query-Conditioned Reranking (`core.ts`, `hybrid.ts`)
Searching does not rely on a basic `LIKE '%query%'` query. Refind implements a dual-leg FTS5 architecture:
1. **Leg 1: Standard FTS5 (`screenshot_search_index`)**:
   - Safe quoted prefix queries joined with `OR`, ranked with `ORDER BY bm25(...)` before `LIMIT 100`.
2. **Leg 2: Trigram FTS5 (`screenshot_search_trigram`)**:
   - Matches arbitrary 3-character sequences against raw OCR text for typo-tolerant retrieval and substring matching without requiring exact word boundaries.
3. **Query-Conditioned Scorer (`calculateQueryScore`)**:
   - Uses an ASCII fast-path in `canonicalize()`, `Set` lookup over pre-canonicalized keywords, and reuses SQLite `canonical_text`.
   - Exact or expanded keyword match = **1.0 weight**; substring match in raw text = **0.5 weight**.
   - Measured on RMX3867 (`4,097` screenshots): **`10 ms` p50 / `93 ms` p95** total search latency (`18.1×` faster p50 vs `181 ms`), **`1 ms` p50** rerank.
   - Offline regression gate (`scripts/eval-search.mjs`, Node 24 `node:sqlite`): `Hit@1 78.8% → 97.0%`, `Hit@3 81.8% → 100.0%`, `MRR 0.803 → 0.985`, `0` syntax errors.

---

## 5. User Interface & Interaction Architecture

### 5.1 Design Philosophy: "Monochrome Utility" meets Material You
Refind's interface follows an **"organized calm"** brutalist-lite aesthetic designed for functional clarity:
* **Structural Borders over Shadows**: Content cards and surfaces are delineated by clean 1px borders rather than heavy blur shadows.
* **Typographic Hierarchy**:
  - `Newsreader`: Editorial serif headlines for titles and literary touchpoints.
  - `Inter`: Crisp, neutral sans-serif for UI labels, search input, and body content.
  - `JetBrains Mono`: High-density monospace for status tags, indexing counters, and metadata dividers.
* **Adaptive Color Engine**: Dynamically derives Material You light and dark palettes from Android’s wallpaper seed color (defaulting to `#208AEF`), while maintaining high contrast.

### 5.2 Application Route Structure
Refind operates on a streamlined, 4-route stack powered by `expo-router`:

```
src/app/
├── _layout.tsx      # Root layout, theme provider, system bars & font loading
├── index.tsx        # Initialization, database check & splash routing
├── onboarding.tsx   # Welcome screen, product value proposition & permission priming
├── home.tsx         # Unified primary interface (Search + Live Dashboard + RAF)
└── viewer.tsx       # Immersive, transparent-modal gesture viewer & Lens extractor
```

### 5.3 Home Screen State Machine (`home.tsx`)
The home screen transitions smoothly across distinct operational states:

```
                               ┌────────────────────────┐
                               │     Has Permission?    │
                               └───────────┬────────────┘
                                           │
                        ┌──────────────────┴──────────────────┐
                        │ No                                  │ Yes
                        ▼                                     ▼
             ┌─────────────────────┐              ┌───────────────────────┐
             │ GrantPermissionView │              │   Sync on Mount       │
             └─────────────────────┘              └───────────┬───────────┘
                                                              │
                                   ┌──────────────────────────┴──────────────────────────┐
                                   │ Active Search Query?                                │ Empty Query (Idle)
                                   ▼                                                     ▼
                       ┌───────────────────────┐                             ┌────────────────────────┐
                       │ Delayed Spinner       │                             │ Has Indexed Items?     │
                       │ (if search > 300ms)   │                             └───────────┬────────────┘
                       └───────────┬───────────┘                                         │
                                   │                                  ┌──────────────────┴──────────────────┐
                       ┌───────────┴───────────┐                      │ No                                  │ Yes
                       │ Results Found?        │                      ▼                                     ▼
                       └─────┬───────────┬─────┘            ┌───────────────────┐                 ┌────────────────────┐
                        Yes  │           │ No               │ WelcomeState      │                 │ Recent Activity    │
                             ▼           ▼                  │ (Empty discovery) │                 │ Feed (RAF Grid)    │
                    ┌─────────────┐ ┌──────────────────┐    └───────────────────┘                 └────────────────────┘
                    │ ResultsList │ │  NoResultsState  │
                    │ FlashList   │ │  w/ dynamic chips│
                    └─────────────┘ └──────────────────┘
```

1. **Permission Gate (`GrantPermissionScreen`)**: If storage access has not been granted, renders an educational screen explaining *why* Refind requires photos access before prompting the system dialog.
2. **Discovery & Intake (`DiscoveryView`)**: During initial bulk sync, renders a zero-query progress state to eliminate database lock contention and reactive thrashing.
3. **Live Dashboard (`LiveDashboard`)**: As items complete processing, renders progress counters and preview thumbnails. When finished, displays an "All done" confirmation.
4. **Recent Activity Feed (RAF)**: When idle, displays the most recently indexed screenshots in a dynamic, aspect-ratio-chunked FlashList grid.
5. **Active Search**: Real-time 300ms debounced queries. Features a 300ms delayed loading spinner to avoid visual flickering on fast sub-millisecond local queries.
6. **No-Results State (`NoResultsState`)**: When a query yields no matches, the system extracts high-signal keywords (stripping common English stopwords) and presents them as interactive suggestion chips. If background indexing is active, it contextually displays a `"STILL INDEXING"` banner.
7. **Discovery Engine Bottom Sheet (`AboutCommunitySheet`)**: Triggered via the radial chart in the top header. Displays live engine state (`Active` / `Idle` / `Paused`), a 180° semicircle `RadialChart` visualizing Ready, Pending, and Failed counts, a single unified controls row (`Pause`/`Resume` · `Rescan` · `Alerts`, plus conditional `Retry N failed`), and version/community links.
8. **Decoupled Prompts & Toasts**: Onboarding (`OnboardingScreen`) and media permission (`GrantPermissionScreen`) are decoupled from notification permission (`NotificationPromptDialog` triggers only on `HomeScreen`). Milestone feedback uses top-placed **HeroUI Native** `useToast()` respecting safe-area insets.

### 5.4 On-Demand Text Extraction & Crop Scanner (`viewer.tsx`)
Opening any screenshot launches a full-screen, hardware-accelerated viewer with gesture physics:
* **Physics & Gestures**: Smooth pinch-to-zoom (up to 5x), continuous panning, and interactive swipe-to-dismiss mapped to backdrop opacity.
* **OCR Mode & Crop Selection**:
  - Tapping the visual scan icon triggers a smooth spring animation that shrinks the image into a safe viewport bounded between the top and bottom chrome.
  - An interactive **`CropOverlay`** appears with custom hit-slop corner handles. Users drag and resize the crop box around any paragraph, table column, or receipt line item.
  - Tapping **Scan Selection** crops the high-resolution source bitmap, upscales it 2x, and passes it to `expo-mlkit-ocr`.
* **Result Bottom Sheet (`ViewerOcrResultPanel`)**: Extracted text slides up in a HeroUI `BottomSheet` with a 1-tap **Copy to Clipboard** button and native Android system sharing via `expo-sharing`. *(Direct on-canvas interactive word bounding box overlays are on the roadmap).*

---

## 6. Background Processing & Android Service Lifecycle

Android aggressively kills background processes to conserve battery. Refind implements an enterprise-grade background synchronization lifecycle:

```
┌────────────────────────────────────────────────────────────────────────┐
│                   ANDROID SYSTEM LIFECYCLE                             │
├────────────────────────────────────────────────────────────────────────┤
│ 1. INITIATION:                                                         │
│    App foreground launch or periodic background check triggers intake  │
│                                                                        │
│ 2. FOREGROUND SERVICE ELEVATION:                                       │
│    • Elevated to Android Foreground Service (type: dataSync)           │
│    • Persistent, low-priority notification posted via react-native-   │
│      notify-kit (prevents Android Doze / LMK kills)                    │
│                                                                        │
│ 3. LIVE MORPHING NOTIFICATION:                                         │
│    • Discovery: "Scanning your library..." (Indeterminate)             │
│    • Processing: "Indexing screenshots... (142 / 850)" + Progress Bar  │
│    • Interactive Action Buttons: [ PAUSE ] and [ RESUME ]              │
│                                                                        │
│ 4. ENGINE CONTROLLER & AUTO-RESUME:                                    │
│    • Pausing suspends the stage loop at the next checkpoint            │
│    • Re-entering app automatically triggers engine auto-resume         │
│    • User dismissal cleans up notifications and gracefully shuts down  │
│                                                                        │
│ 5. PERIODIC RECOVERY:                                                  │
│    • expo-task-manager registers JOB_JOURNAL_RUNNER_TASK (15 min min)  │
│    • Runs bounded 24-second execution budgets while device is idle     │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 7. Security, Privacy & Permissions

Refind operates under a **Zero-Trust Privacy Architecture**. It adheres to the principle that a user's screenshots contain their most sensitive personal, financial, and private data.

### 7.1 Data Protection Boundary
* **Zero Network Permissions in Release**: `plugins/withHardenedPrivacy.js` strips `INTERNET`, `ACCESS_NETWORK_STATE`, `SYSTEM_ALERT_WINDOW`, and biometric permissions in release builds (`19 → 14` manifest permissions), removes Google DataTransport services/receivers, and disables the encrypted Google Dependency Info block (`0x504B4453`). Verified `0 bytes` network traffic via Android `netstats`. External links strictly open in the user’s default browser via `expo-web-browser`.
* **Isolated Database Sandbox**: Extracted OCR text, bounding boxes, and search tokens are stored strictly inside the application-private SQLite database path:
  `/data/user/0/com.tanay22.refind/databases/`
* **Zero Telemetry**: No analytics SDKs, advertising IDs, or crash reporting services are compiled into the production binary. Local benchmark collection (`localMetrics.ts`) is strictly beta-flagged and writes only on-device.

### 7.2 Permission Audit Matrix

| Android Permission | API Tier | Technical Necessity |
|---|---|---|
| `READ_MEDIA_IMAGES` | API 33+ | Read screenshot files from Android MediaStore. |
| `READ_MEDIA_VISUAL_USER_SELECTED` | API 34+ | Handle Android 14+ partial photo selection gracefully and prompt for full access. |
| `READ_EXTERNAL_STORAGE` | API 26-32 | Legacy access to read screenshot files on older Android versions. |
| `ACCESS_MEDIA_LOCATION` | API 29+ | Read chronological creation timestamps for accurate result ordering. |
| `FOREGROUND_SERVICE` | API 28+ | Prevent the OS from terminating OCR workers during indexing. |
| `FOREGROUND_SERVICE_DATA_SYNC` | API 34+ | Android 14+ mandatory classification for background sync services. |
| `POST_NOTIFICATIONS` | API 33+ | Display persistent indexing progress and Pause/Resume action buttons. |

---

## 8. Distribution, Tooling & Automation

### 8.1 Automated Release Flow
Refind utilizes Google's **Release Please** combined with **Conventional Commits** and `tanay-787/android-toolchain@main`:
1. Merges to `master` analyze conventional commit prefixes (`feat:`, `fix:`, `perf:`).
2. Release Please maintains a release PR updating `CHANGELOG.md`, `package.json`, and `app.json`.
3. Merging the release PR generates a git tag (e.g., `refind-v1.11.0`) and runs [release-please.yml](.github/workflows/release-please.yml):
   - Clean prebuild (`expo prebuild --platform android --clean --no-install`) applies `withHardenedPrivacy.js` and `withReleaseSigning.js`.
   - Decodes the release keystore from `ANDROID_KEYSTORE_*` GitHub Secrets (deleted in `if: always()`).
   - Compiles a single signed **`arm64-v8a` release APK (`~58 MB`)** with R8 minification & resource shrinking and uploads it to the GitHub Release.

### 8.2 Distribution Channels
* **GitHub Releases**: Direct download of the signed `arm64-v8a` release APK (`refind-vX.Y.Z.apk`).
* **Obtainium**: Native integration with Obtainium via deep-link schema for automated background update checks via the GitHub Releases API.
* **Side-by-Side Debugging**: The CI build workflow features an on-demand debug configuration (`build-debug.yml`) that appends a `.debug` package suffix, allowing developer builds to be installed alongside production releases on the same physical device.

### 8.3 Verified On-Device Benchmarks
Full before/after scorecard measured on a Realme RMX3867 (Android 14, ~8 GB RAM, `4,097` real screenshots) is maintained in [`.docs/BENCHMARKS.md`](.docs/BENCHMARKS.md). Highlights:
* **APK**: `68.47 → 58.12 MB` (`-15.1%`); compressed DEX `16.54 → 6.74 MB` (`-59.2%`).
* **Memory (`TOTAL PSS`)**: `1,089 → 401.6 MB` (`-63.1%`).
* **Throughput**: `617.2 ms` mean end-to-end (`1.62` screenshots/sec), `0 / 12,291` stage failures.
* **Search**: `10 ms` p50 / `93 ms` p95 (`18.1×` faster p50 vs `181 ms`), `1 ms` p50 rerank.

---

## 9. Product Boundaries & Future Roadmap

### 9.1 Non-Goals (What Refind Deliberately Does NOT Do)
* **Not a Cloud Sync Service**: Refind will never sync screenshots to Google Drive, Dropbox, or proprietary servers.
* **Not a General Photo Gallery**: Refind does not organize family photos, selfies, or camera rolls. It strictly scopes itself to screenshot media.
* **Not a Generative AI Playground**: Refind will not add cloud LLM wrappers, chat bots, or generative image filters that compromise speed, battery, or privacy.

### 9.2 Prospective Roadmap
* **Extended Multi-Language OCR Packs**: Expanding offline ML Kit bundles to support additional scripts (e.g., Japanese, Chinese, Cyrillic) via modular on-demand downloads.
* **Duplicate & Low-Quality Pruning**: Optional utility to surface duplicate or expired screenshots (e.g., one-time OTP codes or temporary delivery maps) for one-tap deletion.
* **F-Droid Inclusion**: Submitting official recipe configurations to the official F-Droid repository.
