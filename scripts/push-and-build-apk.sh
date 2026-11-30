#!/usr/bin/env bash
set -euo pipefail

# Push 7K Music + native Android wrapper to GitHub and trigger automatic APK build
# Usage: bash scripts/push-and-build-apk.sh <github-repo-url>

REPO_URL="${1:-}"

if [ -z "$REPO_URL" ]; then
  echo "Usage: bash scripts/push-and-build-apk.sh https://github.com/<username>/<repo>.git"
  exit 1
fi

if [ ! -d ".git" ]; then
  git init
  git branch -M main
fi

if git remote get-url origin >/dev/null 2>&1; then
  git remote set-url origin "$REPO_URL"
else
  git remote add origin "$REPO_URL"
fi

git add android/ .github/workflows/build-android-apk.yml scripts/push-and-build-apk.sh .
git commit -m "feat(android): add 7K Music background audio wrapper & APK auto-builder" || true
git push -u origin main

echo ""
echo "Pushed! GitHub Actions is now compiling your signed 7K Music APK."
echo "Once complete (~2 min), the installable APK is committed to public/apk/7k-music-android.apk"
echo "and published under Releases on GitHub."
