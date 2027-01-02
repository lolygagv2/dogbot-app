#!/bin/bash
# tools/build.sh <apartment|mansion|robot> [lightmap px] [quality]   Blender scene -> packed assets
cd "$(dirname "$0")/.."; . tools/env.sh; n=$1
$BL -b -P tools/build_$n.py -- "$PWD/.cache/$n$([ $n = robot ] && echo .glb)" $2 $3 > .cache/$n.log 2>&1
grep -E "^(Traceback|  File|[A-Za-z]*Error|static tris|group|exported|tris)" .cache/$n.log
node tools/pack.mjs $n 2>&1 | grep -vE "^(prune|quantize|weld|dedup|unpartition)"
