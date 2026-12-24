#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

# Auto-detect JAVA_HOME if unset
if [[ -z "${JAVA_HOME:-}" ]]; then
  if [[ -d "/opt/homebrew/opt/openjdk@17" ]]; then
    export JAVA_HOME="/opt/homebrew/opt/openjdk@17"
  elif command -v /usr/libexec/java_home >/dev/null 2>&1; then
    export JAVA_HOME="$(/usr/libexec/java_home -v 17 2>/dev/null || true)"
  fi
fi
if [[ -n "${JAVA_HOME:-}" ]]; then
  export PATH="$JAVA_HOME/bin:$PATH"
fi

# Auto-detect ANDROID_HOME if unset
if [[ -z "${ANDROID_HOME:-}" ]]; then
  if [[ -d "$HOME/Library/Android/sdk" ]]; then
    export ANDROID_HOME="$HOME/Library/Android/sdk"
  fi
fi
if [[ -n "${ANDROID_HOME:-}" ]]; then
  export ANDROID_SDK_ROOT="$ANDROID_HOME"
  export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
fi

# Limit C++ parallel compilation jobs (Ninja/CMake) to prevent NDK clang++ exit code 134 (OOM / SIGABRT)
export MAKEFLAGS="${MAKEFLAGS:--j2}"
export CMAKE_BUILD_PARALLEL_LEVEL="${CMAKE_BUILD_PARALLEL_LEVEL:-2}"

TARGET_BUILD=""

# Parse flags
for arg in "${@:-}"; do
  case "$arg" in
    --release|-r)
      TARGET_BUILD="release"
      ;;
    --debug|-d)
      TARGET_BUILD="debug"
      ;;
    --demo)
      export EXPO_PUBLIC_TARGET_DEMO="true"
      echo "🎯 Target set to demo screenshots (EXPO_PUBLIC_TARGET_DEMO=true)"
      ;;
    --beta)
      export EXPO_PUBLIC_APP_VARIANT="beta"
      echo "📊 Beta metrics enabled (EXPO_PUBLIC_APP_VARIANT=beta)"
      ;;
  esac
done

# Interactive prompt if no flag passed
if [[ -z "$TARGET_BUILD" ]]; then
  if [[ -t 0 ]]; then
    echo ""
    echo "🔨 Select APK build type to compile:"
    echo "  [1] Debug   (./gradlew assembleDebug)"
    echo "  [2] Release (./gradlew assembleRelease)"
    read -rp "Enter choice [1/2] (default: 1): " choice
    if [[ "$choice" == "2" ]] || [[ "$choice" == "r" ]] || [[ "$choice" == "release" ]]; then
      TARGET_BUILD="release"
    else
      TARGET_BUILD="debug"
    fi
  else
    # Default to debug if non-interactive
    TARGET_BUILD="debug"
  fi
fi

cd "$PROJECT_ROOT/android"

if [[ "$TARGET_BUILD" == "release" ]]; then
  echo "🚀 Compiling Release APK (assembleRelease)..."
  ./gradlew assembleRelease
else
  echo "🛠️ Compiling Debug APK (assembleDebug)..."
  ./gradlew assembleDebug
fi
