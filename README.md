<p align="center">
  <img src="assets/images/feature-graphic.svg" alt="Refind Banner" width="100%" />
</p>

# Refind

> **Every word inside your screenshots. Fully searchable, entirely on-device.**  
> 100% on-device, private recall search for screenshots powered by local ML Kit OCR and SQLite FTS5.

[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/Platform-Android%208.0%2B%20(API%2026%2B)-green.svg)](https://developer.android.com)
[![GitHub Release](https://img.shields.io/github/v/release/tanay-787/refind?color=orange)](https://github.com/tanay-787/refind/releases)
[![Build](https://github.com/tanay-787/refind/actions/workflows/release-please.yml/badge.svg)](https://github.com/tanay-787/refind/actions)
[![Add to Obtainium](https://img.shields.io/badge/Obtainium-Add%20to%20App-3DDC84?logo=android&logoColor=white)](https://apps.obtainium.imranr.dev/redirect?r=obtainium://add/https://github.com/tanay-787/refind)

---

Not a gallery. Not a photo manager.  
A memory, made searchable.

Every screenshot you take is an act of intention. You paused, you noticed something worth keeping, and you captured it. That moment deserves to be honored, not buried in an infinite grid of thumbnails.

Refind starts from a simple belief: **you should be able to find anything you once chose to remember.**

Type what you remember. Not a date. Not a folder. Just the words, the way you actually think about it. Refind searches the content *inside* your screenshots. And it surfaces exactly what you were looking for.


**No cloud. No server. No account.**  
The cloud does not deserve to see your life. Your flight bookings, medical receipts, order confirmations, and private notes belong on your silicon, inside your pocket, protected by your lock screen.

---

## ✨ Features

- 🔍 **Private Recall Search**: Search screenshots using natural words you remember. A dual-leg SQLite FTS5 prefix and trigram tokenization engine with dynamic query-conditioned reranking surfaces results instantly as you type.
- 🔎 **On-Demand Text Extraction**: Tap into any screenshot in the viewer to crop and scan text on demand. Surfaces extracted text cleanly in a bottom sheet with 1-tap copy and share. *(Interactive bounding box overlay on the roadmap).*
- ⚡ **In-Tree Kotlin OCR Module (`expo-mlkit-ocr`)**: Built using Kotlin coroutines and modern Expo Modules JSI bindings. Bundles the offline Google ML Kit **Latin** script model directly at the native Gradle level with in-memory landscape tiling (`1.62 screenshots/sec` end-to-end, `429 ms` portrait / `574 ms` landscape p50 OCR, zero network egress).
- 🛡️ **Durable Background DAG Pipeline (`JobJournal`)**: Resumable, crash-resilient 3-stage pipeline with SQLite-backed state tracking, lease-based locking, in-app **Pause / Resume / Retry** controls, and an optional foreground notification mirror.
- 📱 **Native Material You UX**: Edge-to-edge design, fluid gesture interactions (pinch-to-zoom, pan, swipe-to-dismiss), and adaptive dark/light Material You theming built with HeroUI Native.

---

## 🔒 Permissions & Privacy

Refind requests only the minimal permissions required to index and search screenshots locally:

| Permission | Why Refind Needs It |
|---|---|
| `READ_MEDIA_IMAGES` / Storage | Detects newly taken screenshots and displays them in the viewer. |
| `FOREGROUND_SERVICE` & `FOREGROUND_SERVICE_DATA_SYNC` | Ensures Android does not terminate OCR and SQLite indexing workers while processing screenshots. |
| `POST_NOTIFICATIONS` | Displays indexing progress and provides notification action buttons to pause or resume background jobs. |
| `ACCESS_MEDIA_LOCATION` | Preserves screenshot metadata for chronological ordering. |

> **Zero-Network Release Guarantee**: Refind contains no tracking SDKs, no ad networks, and no app analytics. Release builds physically strip `INTERNET`, `ACCESS_NETWORK_STATE`, and Google DataTransport upload components via [`plugins/withHardenedPrivacy.js`](plugins/withHardenedPrivacy.js). See [`PRIVACY.md`](PRIVACY.md) for details.

---

## 📦 Installation & Distribution

- **Direct APK**: Download the standalone signed APK from [GitHub Releases](https://github.com/tanay-787/refind/releases/latest).
- **Auto-Updates via Obtainium**: Refind supports 1-click install and automated background update notifications directly from GitHub Releases using [Obtainium](https://github.com/ImranR98/Obtainium):  

  [![Add to Obtainium](https://img.shields.io/badge/Obtainium-Add%20to%20App-3DDC84?logo=android&logoColor=white)](https://apps.obtainium.imranr.dev/redirect?r=obtainium://add/https://github.com/tanay-787/refind)

---

## 🏗️ Architecture

```
Android MediaStore (Screenshots)
               │
               ▼
   [01 Source Discovery] ──> [02 Intake & Metadata Batching]
                                        │
                                        ▼
                              DURABLE STAGE DAG
                              ┌──────────────────────────────────┐
                              │  [Stage 01: Native OCR]          │ (expo-mlkit-ocr Kotlin/JSI)
                              │             │                    │
                              │             ▼                    │
                              │  [Stage 02: Postprocess]         │ (Cleaning, Script Detection)
                              │             │                    │
                              │             ▼                    │
                              │  [Stage 03: Index FTS5]          │ (In-memory tokens + FTS5/Trigram)
                              └──────────────────────────────────┘
                                        │
                                        ▼
                           [Query-Conditioned Recall Search]
```

### Measured Performance (`4,097` screenshots, Realme RMX3867, Android 14)

- **Search latency:** `10 ms` p50 / `93 ms` p95 (down from `181 ms` / `405 ms`)
- **End-to-end indexing:** `617 ms` mean / `1.62 screenshots/sec` (down from `1,427 ms` / `0.70/sec`), `0 / 12,291` stage failures
- **Landscape tiled OCR:** `574 ms` p50 / `926 ms` p99 (down from `1,342 ms` / `8,412 ms`)
- **Footprint:** `58.1 MB` release APK (`-15.1%`), `120.6 MB` SQLite DB (`29.4 KB/shot`, `-41.0%`), `401.6 MB` post-run PSS memory

Full methodology and before → after scorecard: [`.docs/BENCHMARKS.md`](.docs/BENCHMARKS.md).

For in-depth details on the pipeline DAG, see [`MODULE_STRUCTURE.md`](src/core/pipeline/MODULE_STRUCTURE.md) and the [`.docs/`](.docs/) directory.

---

## 🛠️ Development & Building from Source

### Prerequisites

- **Node.js**: `22.x` or later
- **Package Manager**: `pnpm` (v9 or v10)
- **Java Development Kit**: JDK 17
- **Android SDK**: Android SDK Platform 34+ and NDK

### Setup

```bash
# Clone the repository
git clone https://github.com/tanay-787/refind.git
cd refind

# Install dependencies
pnpm install

# Start development bundler
pnpm start

# Or start with tunnel (subdomain: refind)
pnpm dev:tunnel

# Run type check & linter
pnpm type-check
pnpm lint
```

### Local APK Compilation

```bash
# Compile a local Android Debug APK
pnpm compile:apk --debug

# Compile a local Android Release APK
pnpm compile:apk --release
```

---

## 🤝 For Contributors

Please see [CONTRIBUTING.md](CONTRIBUTING.md) for full guidelines on setup, branch workflows, and privacy principles.

### Commit Convention

This project follows the [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) specification, enforced locally via `husky` and `commitlint`.

| Type | Description | Version Impact |
|------|-------------|----------------|
| `feat` | A new feature | Minor bump |
| `fix` | A bug fix | Patch bump |
| `docs` | Documentation changes |, |
| `style` | Formatting, whitespace |, |
| `refactor` | Code restructure, no feature change |, |
| `perf` | Performance improvements |, |
| `test` | Test additions or corrections |, |
| `chore` | Build process or tooling changes |, |

**Format:**
```
<type>(<scope>): <description>

[optional body]

[optional footer(s)]
```

### Releases

Releases are managed automatically by [Release Please](https://github.com/googleapis/release-please).

1. Push `feat` or `fix` commits to `master`, a Release PR is created or updated automatically.
2. The PR bumps the version in `package.json` and `app.json`, and updates `CHANGELOG.md`.
3. Merging the Release PR creates a GitHub Release and tags the commit, triggering the automated APK build workflow.

---

## 📜 License

Licensed under the [Apache License, Version 2.0](LICENSE).
