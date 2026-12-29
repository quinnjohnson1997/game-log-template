#!/usr/bin/env bash
# Run by the "Update Game Log" workflow in someone's own copy, after it has fetched the latest version as FETCH_HEAD.
# Replaces the app's files, checks the result, and saves it. Never touches wrangler.jsonc (your database ID and settings).
set -euo pipefail
new=$(git rev-parse FETCH_HEAD)
parts=(public src scripts migrations test package.json package-lock.json version.json README.md)
git rm -rq --ignore-unmatch -- "${parts[@]}"
git checkout "$new" -- "${parts[@]}"
git checkout -q HEAD -- public/models/mine 2>/dev/null || true # 3D models you added yourself stay
if git diff --cached --quiet; then echo "Already up to date."; exit 0; fi
git diff --cached --stat
npm ci --silent --no-audit --no-fund </dev/null
npm test </dev/null # a version that fails its own checks is never saved
git -c user.name="Game Log updates" -c user.email="41898282+github-actions[bot]@users.noreply.github.com" commit -qm "Update Game Log to ${new:0:7}"
git push -q origin "HEAD:$(git rev-parse --abbrev-ref HEAD)"
echo "Updated to ${new:0:7}."
