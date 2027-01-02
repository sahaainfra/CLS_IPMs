#!/bin/bash
# results.sh RUN : state of the jobs, then every failed browser case and design/word fault. Files land in /tmp/art/RUN
T=$(cd "$(dirname "$0")" && pwd); R=repos/sahaainfra/CLS_IPMs; D=/tmp/art/$1; mkdir -p $D; cd $D || exit 1
gh api "$R/actions/runs/$1/jobs?per_page=100" --jq '.jobs[]|[.name,.status,.conclusion]|@tsv'
gh api "$R/actions/runs/$1/jobs?per_page=100" --jq '.jobs[]|select(.status=="completed")|.id' | while read j; do gh api "$R/check-runs/$j/annotations" --jq '.[]|select(.title=="results")|.message'; done | while read sha name; do
  [ -d "$name" ] && continue; gh api "$R/git/blobs/$sha" -H "Accept: application/vnd.github.raw" > "$name.tgz" && mkdir -p "$name" && tar xzf "$name.tgz" -C "$name" && rm "$name.tgz"; done
node $T/rep.mjs $D ${2:-500}; [ -z "$(ls $D)" ] || node $T/fit.mjs $D | cut -c1-400
# the unit tests of Checks that failed: read the log of the job
gh api "$R/actions/runs/$1/jobs?per_page=100" --jq '.jobs[]|select(.conclusion=="failure" and (.name|startswith("units")))|.id' | while read j; do gh api "$R/actions/jobs/$j/logs" | grep -aE "✖|ℹ (tests|pass|fail)" | cut -c30-260 | sort -u | head -20; done
