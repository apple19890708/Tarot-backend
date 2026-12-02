#!/bin/sh
# 只換後半的一段（計畫書 §19）：retail.js 寫回 → segcheck.sh（最短 60 字）。
#   sh scripts/pairtools/reseg.sh <tails.json> <domain> <suit>
TAILS=$1; D=$2; SU=$3
SRC=$(node -e "console.log(JSON.parse(require('fs').readFileSync(process.argv[1],'utf8')).src)" "$TAILS")
node scripts/pairtools/retail.js $D $SU "$TAILS" || exit 1
sh scripts/pairtools/segcheck.sh $D $SU "$SRC" 60
