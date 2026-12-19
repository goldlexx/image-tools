#!/usr/bin/env bash
# Production-like local builds only. No publish, secrets, or uploads.
set -euo pipefail
# Git Bash must pass the web base to Node unchanged, including a bare slash.
if [[ "${MSYS2_ENV_CONV_EXCL:-}" != '*' ]]; then
  export MSYS2_ENV_CONV_EXCL="${MSYS2_ENV_CONV_EXCL:+${MSYS2_ENV_CONV_EXCL};}IMAGE_TOOLS_BASE"
fi
export IMAGE_TOOLS_BASE=/ IMAGE_TOOLS_READY_DIRECTIONS=photo,documents,audio,video
unset IMAGE_TOOLS_DIRECTION IMAGE_TOOLS_PREVIEW IMAGE_TOOLS_PORTAL_STATIC_ORIGIN SITE_ORIGIN VITE_YM_ID
unset AUDIO_PRODUCTION VIDEO_PRODUCTION

build() {
  export IMAGE_TOOLS_DIRECTION="$1"
  vite build
  node scripts/static.mjs
}

if (($# == 0)); then set -- builds routes accessibility fixtures avif audio lufs video formats; fi
for group in "$@"; do
  echo ">>> qa:release-tools $group"
  case "$group" in
    builds)
      # Same steps as npm run build; stage the locked engines and typecheck once.
      node scripts/stage-release-pdf-engines.mjs
      npm run check
      (
        export IMAGE_TOOLS_PREVIEW=true
        for site in audio video documents photo; do build "$site"; done
        node qa/format-preview.mjs
      )
      (
        export AUDIO_PRODUCTION=true VIDEO_PRODUCTION=true
        for site in audio video documents photo portal combined; do build "$site"; done
      )
      ;;
    routes)
      node qa/d7-directions.mjs --artifacts
      python3 qa/production-seo.py
      node qa/platform-sw-privacy.mjs dist-photo dist-documents dist-audio dist-video dist-portal dist
      node qa/stage3-order.mjs
      ;;
    accessibility)
      node qa/search-accessibility.mjs
      node qa/catalog-tab-focus.mjs
      ;;
    fixtures)
      node qa/release-fixtures.mjs
      node qa/document-feedback.mjs
      ;;
    avif) node qa/avif-offline.mjs ;;
    audio)
      (
        export IMAGE_TOOLS_DIRECTION=audio AUDIO_PRODUCTION=true
        # Always run all AAC engines, even with a caller-provided AUDIO_BROWSER.
        unset AUDIO_BROWSER
        node qa/audio/a20-aac-browser.mjs
        AUDIO_BROWSER=chromium node qa/audio/stage1-browser.mjs
      )
      ;;
    lufs)
      node qa/audio/lufs.mjs
      node qa/audio/lufs-browser.mjs
      ;;
    video)
      node qa/video/target-size-unit.mjs
      node qa/video/overlay-release.mjs
      node qa/video/target-size.mjs
      ;;
    formats)
      test -s qa/fixtures/d3/mixed.pdf
      node qa/format-shell.mjs
      node qa/format-landings.mjs
      ;;
    *) echo "Unknown release QA group: $group" >&2; exit 2 ;;
  esac
done
