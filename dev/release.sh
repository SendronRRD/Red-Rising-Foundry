#!/bin/bash
# Build, test, and copy a release into the GitHub clone. Run from /home/claude/build.
set -e
REPO=${1:-/home/claude/red-rising-foundry}
node src/build.mjs
node --test test/run.test.mjs test/classes.test.mjs > /tmp/test.log 2>&1 || { grep -E "^not ok|error" /tmp/test.log; exit 1; }
V=$(node -p 'JSON.parse(require("fs").readFileSync("red-rising-5e/module.json")).version')
rm -f red-rising-5e/packs/*/LOCK red-rising-5e.zip
zip -qr red-rising-5e.zip red-rising-5e
mkdir -p "$REPO/releases" "$REPO/dev"
rm -rf "$REPO/red-rising-5e"; cp -r red-rising-5e "$REPO/"
cp red-rising-5e/module.json red-rising-5e/README.md "$REPO/"
cp red-rising-5e.zip "$REPO/releases/red-rising-5e-$V.zip"
cp src/build.mjs src/classes.mjs src/colors.mjs src/release.sh test/env.mjs test/run.test.mjs test/classes.test.mjs test/icons.txt package.json "$REPO/dev/"
echo "ready: $V"; grep -E "^# pass" /tmp/test.log
