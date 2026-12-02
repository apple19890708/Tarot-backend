#!/bin/sh
# 一段寫入＋檢查：組句 → rows.py 寫進花色檔 → segcheck.sh（checkScope／checkMirror／checkTail／checkRestate／checkHomework／同組子句重複 → 字數）。
#   sh scripts/pairtools/seg.sh <組句工具.js> <tails.json> <domain> <suit> <來源牌>
TOOL=$1; TAILS=$2; D=$3; SU=$4; SRC=$5
SPEC="${TAILS%.json}.spec.json"
node scripts/pairtools/$TOOL --build "$TAILS" "$SPEC" || exit 1
python scripts/pairtools/rows.py "$SPEC" || exit 1
sh scripts/pairtools/segcheck.sh $D $SU "$SRC"
