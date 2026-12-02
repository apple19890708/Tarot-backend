#!/bin/sh
# 一段的檢查（seg.sh、reseg.sh 共用）：checkScope／checkMirror／checkTail／checkRestate／checkHomework／同組子句重複 → 字數。
#   sh scripts/pairtools/segcheck.sh <domain> <suit> <來源牌> [最短字數]
D=$1; SU=$2; SRC=$3; MIN=${4:-42}
echo "--- scope"; node scripts/pairtools/checkScope.js $D $SU $SRC | tail -4
echo "--- mirror"; node scripts/pairtools/checkMirror.js $D $SU $SRC | tail -6
echo "--- tail"; node scripts/pairtools/checkTail.js $D $SU $SRC | tail -6
echo "--- restate"; node scripts/pairtools/checkRestate.js $D $SU $SRC | tail -12
echo "--- homework"; node scripts/pairtools/checkHomework.js $D $SU $SRC | tail -30
echo "--- clauses"; node -e "
const {rowClauseRepeats}=require('./scripts/pairs/_phrases/clauses');const {COMBOS}=require('./scripts/pairs/$D/$SU.js');
const hits=COMBOS.filter(r=>r[0]==='$SRC'||r[1]==='$SRC').map(r=>[r[0]+'→'+r[1],rowClauseRepeats(r[2])]).filter(x=>x[1].length);
hits.forEach(([k,c])=>console.log(k,c.join('|')));console.log('同組子句重複',hits.length,'組')"
node -e "
const {COMBOS}=require('./scripts/pairs/$D/$SU.js');const t=COMBOS.filter(r=>r[0]==='$SRC').flatMap(r=>r[2]);
const L=t.map(s=>[...s].length);console.log('--- 字數 n',t.length,'avg',(L.reduce((a,b)=>a+b)/L.length).toFixed(1),'min',Math.min(...L),'<$MIN',L.filter(x=>x<$MIN).length);
t.filter(s=>[...s].length<$MIN).forEach(s=>console.log('  短',s))"
