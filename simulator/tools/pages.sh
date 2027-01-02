#!/bin/bash
# tools/pages.sh out.png WxH url...   renders at most 4 pages at a time (software GL is heavy)
out=$1; size=$2; shift 2; cd "$(dirname "$0")/.."
node tools/shot.mjs "$out" "$size" "$@" 2>&1 | grep -v 404
