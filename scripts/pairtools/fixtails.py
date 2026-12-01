# 修 tails.json 裡的字串（句尾重講、鏡像）：每組 [舊, 新] 必須剛好出現一次。改完重跑 seg.sh。
#   python scripts/pairtools/fixtails.py tails.json '[["舊句尾","新句尾"]]'
import io, json, sys
path = sys.argv[1]
src = io.open(path, encoding='utf-8').read()
for old, new in json.loads(sys.argv[2]):
    assert src.count(old) == 1, '找不到或不唯一：' + old
    src = src.replace(old, new)
io.open(path, 'w', encoding='utf-8').write(src)
print('fixed', len(json.loads(sys.argv[2])))
