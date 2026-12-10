// AI 寫的中文在送出前的修正（2026-12-10，v32 小助手 20 題比較後新增；五條 AI 路徑共用，見 aiStream.js）。
// 提示詞已經要求台灣繁體，但 DeepSeek 偶爾還是混進簡體字（「过热」）或夾一個英文字（「走勢usually 被視為」），
// Haiku 也出現過「牵動」。這裡用程式修掉，不靠模型自覺。
//
// 1. 簡體字 → 繁體：只收「台灣正式文字不會用到」的簡體字形（一對一、不會改錯的）。
//    不收：繁體也在用的字（里、后、台、干、只、才、面、系、斗、余、云、几、范、准、着、杰、采、谷、郁），
//          一個簡體對多個繁體、看上下文才知道的（复、历、钟、签、冲、尽、坛、筑、并、赞）。
//    「据」另外處理：繁體的「拮据」也用這個字（抽查學習手冊與牌對時發現），其他的「据」才換成「據」。
//    收了但偶爾會對應另一個字的：发→發（頭髮）、汇→匯（詞彙）、获→獲（收穫）、须→須（鬍鬚）；這個網站講的是財經與占卜，取常用的那一個。
//    真實資料抽查（heuristic-check）：網站功能說明、學習手冊、名詞、新聞標題與摘要轉換前後完全相同。
// 2. 夾在中文中間的英文虛詞 → 中文：只改小寫的常見虛詞（usually、however…），而且兩邊都緊貼中文；
//    公司名、代號、術語（Nvidia、AI、ETF、KD、PE）是大寫或不在清單，英文標題裡的字兩邊是英文，都不會動。

// 簡體 → 繁體（每兩個字一組：簡、繁）
const PAIRS =
  '这這们們说說时時来來对對会會过過还還个個没沒么麼样樣种種应應该該问問题題关關现現实實际際点點开開长長让讓给給东東车車门門间間页頁网網买買卖賣钱錢价價涨漲观觀览覽记記录錄读讀设設计計运運动動态態学學习習书書写寫结結从從数數将將头頭经經验驗证證线線义義杂雜选選择擇简簡体體资資讯訊户戶账帳号號码碼图圖终終输輸阅閱当當两兩边邊进進远遠别別变變发發无無产產业業听聽见見视視觉覺认認识識议議论論谁誰热熱牵牽积積极極导導亿億万萬与與专專严嚴举舉乐樂乱亂争爭亏虧亲親仅僅众眾优優传傳伤傷债債储儲兴興军軍农農决決况況减減击擊创創剧劇务務势勢区區医醫华華协協单單压壓县縣参參双雙叶葉吗嗎员員响響团團园園围圍圆圓场場坏壞块塊坚堅声聲处處备備够夠夺奪奖獎妈媽娱娛孙孫宁寧宝寶审審宽寬寻尋层層岁歲岛島币幣师師带帶帮幫库庫废廢张張弹彈强強归歸忆憶忧憂怀懷总總恋戀恶惡惊驚惯慣战戰扩擴扫掃扬揚护護报報担擔拟擬拥擁挡擋挤擠挥揮损損换換摆擺摇搖敌敵断斷旧舊显顯晓曉暂暫术術机機杀殺权權条條杨楊构構枪槍标標栏欄树樹档檔桥橋检檢楼樓欢歡欧歐残殘毕畢气氣汇匯汉漢沟溝沪滬泽澤洁潔浅淺测測济濟浓濃涛濤润潤渐漸湾灣满滿灭滅灯燈灵靈灾災炼煉烂爛烦煩烧燒爱愛爷爺犹猶独獨狮獅献獻获獲环環电電画畫畅暢疗療盖蓋监監盘盤确確础礎礼禮离離称稱税稅稳穩穷窮竞競笔筆类類粮糧紧緊红紅约約级級纪紀纯純纳納纵縱纷紛纸紙练練组組细細织織络絡绝絕统統继繼绩績续續维維综綜绿綠缓緩编編缩縮罗羅罚罰职職联聯肃肅肤膚胁脅脑腦脸臉艺藝节節药藥营營萧蕭蓝藍虑慮虽雖补補装裝规規订訂讨討训訓讲講许許访訪评評诉訴词詞译譯试試诗詩诚誠话話询詢详詳语語误誤请請诺諾课課调調谈談谢謝谱譜负負财財责責败敗货貨质質购購贵貴贷貸贸貿费費赚賺赛賽赢贏赶趕趋趨跃躍践踐轨軌转轉轮輪软軟轻輕较較辆輛辑輯达達迁遷违違连連适適递遞遗遺邮郵释釋针針钢鋼铁鐵银銀销銷锁鎖错錯键鍵镇鎮闭閉闲閒闻聞队隊阳陽阴陰阵陣阶階陆陸险險随隨隐隱难難韩韓项項顺順须須顾顧预預领領频頻额額风風飞飛饭飯馆館驱驅鱼魚鲜鮮鸡雞黄黃齐齊龄齡龙龍'

const TO_TRADITIONAL = new Map()
for (let i = 0; i < PAIRS.length; i += 2) TO_TRADITIONAL.set(PAIRS[i], PAIRS[i + 1])
const SIMPLIFIED_CHARS = [...TO_TRADITIONAL.keys()].join('')
const SIMPLIFIED_RE = new RegExp(`[${SIMPLIFIED_CHARS}]`, 'g')

/**
 * 簡體字換成繁體（只換清單裡的字）。逐字換，串流的每一段可以分開換；
 * 只有「据」要看前一個字（拮据），所以 previous 傳上一段的最後一個字
 */
function toTraditional(text, previous = '') {
  const value = String(text ?? '').replace(SIMPLIFIED_RE, (char) => TO_TRADITIONAL.get(char))
  return value.replace(/据/g, (char, offset) => ((offset > 0 ? value[offset - 1] : previous) === '拮' ? char : '據'))
}

// 單字表不收的字（系、里、后、着）在這些詞裡一定是簡體：換完單字後再換整個詞（只在寫完時換，見 cleanAiText）
const PHRASES = [
  ['關系', '關係'], ['聯系', '聯繫'], ['維系', '維繫'],
  ['這里', '這裡'], ['那里', '那裡'], ['哪里', '哪裡'], ['心里', '心裡'], ['家里', '家裡'],
  ['之后', '之後'], ['以后', '以後'], ['然后', '然後'], ['最后', '最後'], ['后來', '後來'], ['前后', '前後'], ['背后', '背後'], ['后續', '後續'], ['后面', '後面'],
  // 「胜」不收進單字表：台灣的「胜肽」也用這個字（2026-12-10 審查）
  ['胜利', '勝利'], ['胜出', '勝出'], ['胜率', '勝率'], ['胜算', '勝算'], ['取胜', '取勝'], ['獲胜', '獲勝'], ['戰胜', '戰勝'], ['優胜', '優勝'],
  ['隨着', '隨著'], ['接着', '接著'], ['跟着', '跟著'], ['意味着', '意味著'], ['着重', '著重'], ['顯着', '顯著'], ['看着', '看著'],
]
const PHRASE_RE = new RegExp(PHRASES.map(([from]) => from).join('|'), 'g')
const PHRASE_MAP = new Map(PHRASES)

// 夾在中文中間的英文虛詞（小寫、常見的副詞與連接詞）
const ENGLISH_FILLERS = {
  usually: '通常',
  typically: '通常',
  generally: '一般來說',
  often: '常常',
  sometimes: '有時',
  always: '總是',
  however: '不過',
  but: '但',
  and: '和',
  or: '或',
  also: '也',
  maybe: '可能',
  probably: '大概',
  very: '很',
  because: '因為',
  so: '所以',
  actually: '其實',
  basically: '基本上',
  especially: '尤其',
  still: '仍然',
  already: '已經',
  just: '只是',
  only: '只',
  even: '甚至',
  then: '然後',
  therefore: '因此',
  although: '雖然',
  instead: '反而',
}
const CJK = '\\u3400-\\u9fff'
// 前面是中文（可以隔一個空白），後面是中文或中文標點（可以隔一個空白）
const FILLER_RE = new RegExp(`([${CJK}])\\s?(${Object.keys(ENGLISH_FILLERS).join('|')})\\s?(?=[${CJK}，。、；：！？])`, 'g')

/** 夾在中文中間的英文虛詞換成中文 */
function fixEnglishFillers(text) {
  return String(text ?? '').replace(FILLER_RE, (_match, before, word) => `${before}${ENGLISH_FILLERS[word]}`)
}

// AI 自己在簡體字後面用括號補了繁體（「过热（過熱）」）：換完會變成「過熱（過熱）」，拿掉括號。
// 只拿掉換字造成的重複；原本就一樣的（學習手冊的「太陽（太陽）」：太陽牌對應太陽）不動
const GLOSS = new RegExp(`([${CJK}]{1,8})（([${CJK}]{1,8})）`, 'g')
function dropSimplifiedGloss(text) {
  return text.replace(GLOSS, (match, word, gloss) => {
    // 括號前面那幾個字（和括號裡一樣長）有簡體字、換成繁體後正好是括號裡的字
    const tail = word.slice(-gloss.length)
    return tail !== gloss && toTraditional(tail) === gloss ? word : match
  })
}

/** AI 寫的中文送出、存檔前的修正：簡體字、夾在中文裡的英文虛詞、換完後重複的括號 */
function cleanAiText(text) {
  return fixEnglishFillers(toTraditional(dropSimplifiedGloss(String(text ?? ''))).replace(PHRASE_RE, (phrase) => PHRASE_MAP.get(phrase)))
}

module.exports = { toTraditional, fixEnglishFillers, cleanAiText, SIMPLIFIED_CHARS, TO_TRADITIONAL, ENGLISH_FILLERS }
