#!/bin/sh
# 一段寫入＋檢查：組句 → rows.py 寫進花色檔 → checkScope／checkMirror／checkTail／checkRestate／同組子句重複 → 字數。
#   sh scripts/pairtools/seg.sh <組句工具.js> <tails.json> <domain> <suit> <來源牌>
TOOL=$1; TAILS=$2; D=$3; SU=$4; SRC=$5
SPEC="${TAILS%.json}.spec.json"
node scripts/pairtools/$TOOL --build "$TAILS" "$SPEC" || exit 1
python scripts/pairtools/rows.py "$SPEC" || exit 1
echo "--- scope"; node scripts/pairtools/checkScope.js $D $SU $SRC | tail -4
echo "--- mirror"; node scripts/pairtools/checkMirror.js $D $SU $SRC | tail -6
echo "--- tail"; node scripts/pairtools/checkTail.js $D $SU $SRC | tail -6
echo "--- restate"; node scripts/pairtools/checkRestate.js $D $SU $SRC | tail -12
echo "--- clauses"; node -e "
const {rowClauseRepeats}=require('./scripts/pairs/_phrases/clauses');const {COMBOS}=require('./scripts/pairs/$D/$SU.js');
const hits=COMBOS.filter(r=>r[0]==='$SRC'||r[1]==='$SRC').map(r=>[r[0]+'→'+r[1],rowClauseRepeats(r[2])]).filter(x=>x[1].length);
hits.forEach(([k,c])=>console.log(k,c.join('|')));console.log('同組子句重複',hits.length,'組')"
node -e "
const {COMBOS}=require('./scripts/pairs/$D/$SU.js');const t=COMBOS.filter(r=>r[0]==='$SRC').flatMap(r=>r[2]);
const L=t.map(s=>[...s].length);console.log('--- 字數 n',t.length,'avg',(L.reduce((a,b)=>a+b)/L.length).toFixed(1),'min',Math.min(...L),'<42',L.filter(x=>x<42).length);
t.filter(s=>[...s].length<42).forEach(s=>console.log('  短',s))"
