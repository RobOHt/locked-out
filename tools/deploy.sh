#!/bin/sh
# Build, deploy, then wait until the new version is served ten times in a row.
set -e
export CLOUDFLARE_API_TOKEN="${CLOUDFLARE_API_TOKEN:-$(head -1 ~/.config/cloudflare/token)}"
npm run build > /tmp/locked-out-build.txt 2>&1 || { tail -20 /tmp/locked-out-build.txt; exit 1; }
want=$(date +%s)
npx wrangler deploy --var "VERSION:$want" > /tmp/locked-out-deploy.txt 2>&1 || { tail -20 /tmp/locked-out-deploy.txt; exit 1; }
good=0; tries=0
while [ $good -lt 10 ]; do
  tries=$((tries + 1)); [ $tries -gt 60 ] && { echo 'the new version is not served yet'; exit 1; }
  if [ "$(curl -s "https://locked-out.robinzhongsh2.workers.dev/api/version?$good")" = "$want" ]; then good=$((good + 1)); else good=0; sleep 1; fi
done; echo "live: $want"
