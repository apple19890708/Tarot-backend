# v30　托特塔羅占卜系統

建立日期：2026-12-04
狀態：後端階段 1～4、6～8 完成，2026-12-04 推上 main（前端各階段的進度以前端為準）。AI 解讀只用測試驗證，尚未實際呼叫

## 一、目標

在偉特塔羅、雷諾曼之外，加入第三套牌：**托特塔羅**（Thoth Tarot，克勞利設計、哈里斯繪製的體系，78 張）。頂欄的「占卜」選單多一項「托特」，和首頁塔羅一樣能完整占卜：問題 → 抽牌 → 結果，包括牌義、組合分析、AI 解讀和保存紀錄。

**和另外兩套的區別在解讀主軸。**托特的每一張牌都掛著一組固定的對應：占星的行星、星座和旬，卡巴拉生命之樹的質點和路徑，希伯來字母，以及元素。這一版把這些對應當成分析的主角，用一般人看得懂的話說出「哪些力量在影響這件事」：

1. **占星**：每張牌落在黃道的哪裡、由哪顆行星主導。牌和牌之間有沒有同一顆行星、守護關係或星座相位。**今日星空**：抽牌當下太陽、月亮與水金火木土五顆行星各在哪個星座、哪一旬，哪些行星在逆行，和抽到的牌連在一起解讀。另外可以選填出生日期，標出求問者出生那一旬的牌（本命旬）。
2. **生命之樹**：牌落在哪些質點、哪一根柱子、哪一層。大牌是連接兩個質點的路徑，看抽到的牌在樹上有沒有連成一條線。
3. **元素尊貴**：托特傳統不分正逆位，改看相鄰的牌元素是互助還是相剋，決定一張牌發揮得好或受阻。
4. **兩個專屬牌陣**：生命之樹牌陣（10 張）和黃道十二宮牌陣（12 張），只有托特有。

資料依據是前端 `doc/托特塔羅/` 的 78 張學習筆記，是使用者整理 jasiyu.com 的文章而成，另外有一篇凱爾特十字牌陣說明。標準對應照黃金黎明和克勞利的體系整理在附錄 A～D。

### 不做的事

- **不使用哈里斯的原畫**，掃描、翻拍、描圖都不做。哈里斯 1962 年過世，原畫在多數地區仍受著作權保護。網站公開部署，圖片網址本身也是公開的。牌面改用**原創 SVG**，見 3-5。
- **產品上的文字不照抄筆記或原站。**筆記本身是原站文章的改寫，直接放上產品等於轉貼。照 v27 的作法：
  - 關鍵詞、對應（星座、質點、字母）照筆記和附錄採用。對應是傳統體系的事實，不是某一篇文章的表達。
  - 牌義、受阻時的說法、各面向解讀，由 Claude Code 依筆記的重點重新撰寫。不呼叫 AI API 產生。
- **不做牌對字典**，也就是 v11 那種 12 萬句的牌對文字。托特的組合靠對應系統的規則（3-7）加上 AI 解讀。
- **不做完整的本命盤**，例如上升星座、宮位、各行星位置；這些需要出生時間與地點。只用出生日期換算太陽在哪一旬（3-4）。
- **今日星空只算托特體系用到的七顆**：太陽、月亮、水星、金星、火星、木星、土星。天王星、海王星、冥王星不在托特的對應裡，不算。
- **本命只算太陽。**月亮一天走約 13°，沒有出生時間就無法確定落在哪個星座或哪一旬。
- **不做克勞利的「開鑰匙法」**（Opening of the Key）：分五個階段、反覆攤牌數十次，不適合網頁占卜。
- **不做易經對應。**部分筆記有卦名，但不是每張都有，第一版不採用。
- 托特的**追問**、**每日一牌**、**股市**類型、**匯出**，這一版都不做，之後有需要另開版本。
- **不放進塔羅的 `Card` collection。**原因和雷諾曼相同：塔羅抽牌用 `$sample` 抽整個 collection，混放會抽到托特的牌。
- 未登入的人不能用。

## 二、三套牌的差異

| 項目 | 偉特塔羅（首頁） | 雷諾曼（v27） | 托特（本版） |
|---|---|---|---|
| 張數 | 78 | 52 | 78 |
| 正逆位 | 有 | 沒有，改看人物與物件的朝向 | **沒有**，改看**元素尊貴**（3-3-6） |
| 解讀主軸 | 單張牌在位置上的意義，加上牌對字典與組合規則 | 牌與牌連成句子、宮位、和代表牌的距離 | **對應系統**：占星、生命之樹、元素尊貴 |
| 牌與牌的關係 | 元素、花色、數字進程、牌對字典 | 成對讀成「主詞＋形容詞」、騎士跳、鏡射 | 同一顆行星、守護關係、星座相位、樹上的路徑連通、元素互助或相剋 |
| 宮廷牌 | 侍者、騎士、皇后、國王 | 不適用 | **公主、王子、女王、騎士**，各帶子元素與一段黃道範圍 |
| 和時間的連結 | 無 | 無 | **今日星空**（七顆星的星座、旬、逆行、月相）、**本命旬** |
| 專屬牌陣 | 時間之流、凱爾特十字等 | 九宮格、三十六宮大藍圖 | **生命之樹**（10 張）、**黃道十二宮**（12 張）、四元素十字 |
| 結果頁專屬區塊 | 量化分析、牌對 | 九宮格結構、大藍圖、撲克花色 | **生命之樹圖**、**黃道輪**、**元素尊貴**、每張牌的對應卡片 |

**容易搞混的地方**：托特與偉特的牌名、宮廷牌階級不同，見 3-12。托特結果頁和 AI 解讀一律用托特的名稱。

## 三、規格

### 3-1 權限

2026-12-04 使用者決定（D2）：**開放給所有登入會員**，不另設開通權限。

**後端**

- 不新增 `User` 欄位、不新增管理端開關。
- 托特的路由全部放在 `src/routes/thoth.js`，**在 router 層整個套 `requireAuth`**。停用的帳號照 `requireAuth` 既有的規則擋下。
- AI 解讀另外要 AI 權限，用 `req.user.canUseAi()`，比照雷諾曼。

**前端**

- 新路由 `/thoth`，meta 加 `auth: true`，沒登入時導去登入頁，和其他要登入的頁面相同。
- `DivinationMenu` 的選項加一個「托特」，登入後就看得到。
  - 登入的人至少有「塔羅」「托特」兩項，所以頂欄的「占卜」一律是選單。
  - 有雷諾曼權限的人再多一項「雷諾曼」。
  - 未登入時維持原本的單一「占卜」連結。
- 會員選單的紀錄一組加托特紀錄。

### 3-2 牌庫資料

用靜態資料檔，放在 `src/data/thoth/`：

| 檔案 | 內容 |
|---|---|
| `cards.js` | 78 張牌 |
| `astrology.js` | 12 星座、7 顆行星、36 旬、守護關係、相位角度 |
| `treeOfLife.js` | 10 質點、22 路徑、三柱、四層、四界 |
| `spreads.js` | 牌陣定義，沿用塔羅 `spreads.js` 的資料形狀 |
| `ruleConfig.js` | 元素尊貴表、相位容許、各種門檻 |

每張牌的欄位：

- **識別**
  - `id`：0～77。大牌 0～21，小牌依權杖、聖杯、寶劍、圓盤排序，每組依王牌、2～10、公主、王子、女王、騎士。
  - `slug`：例如 `lust`、`wands-09`、`cups-prince`。
  - `nameZh`、`nameEn`：用托特名稱，例如慾望 Lust、圓盤公主 Princess of Disks。
  - `title`：數字牌的標題，例如權杖九 `{ zh: '力量', en: 'Strength' }`。
  - `rwsName`：對應的偉特名稱，只給對照表與 AI 檢查用，結果頁不顯示。
- **分類**
  - `arcana`：`major`／`minor`。
  - `suit`：`wands`／`cups`／`swords`／`disks`。
  - `rank`：`ace`、`2`～`10`、`princess`／`prince`／`queen`／`knight`。
- **對應**（附錄 A～C）
  - `element`：尊貴用的元素。
  - `astrology`：`{ kind, sign?, planet?, from?, to?, quadrant? }`。`kind` 是下列其中一種：
    - `element`：元素大牌。
    - `planet`：行星大牌。
    - `sign`：星座大牌。
    - `decan`：數字牌，例如「月亮在射手座」，`from`／`to` 是黃經度數。
    - `span`：宮廷牌的黃道範圍，例如 230°～260°。
    - `quadrant`：王牌與公主共管的象限，`quadrant` 填中心星座，`from`／`to` 是換算後的黃經範圍（D7，見 3-3-4）。
  - `hebrew`：`{ letter, name, meaning }`，只有大牌有。例如 `{ letter: 'צ', name: 'Tzaddi', meaning: '釣鉤' }`。
  - `path`：11～32，只有大牌有。
  - `sephirah`：1～10，只有小牌有。王牌是 1，數字牌照數字，宮廷牌是騎士 2、女王 3、王子 6、公主 10。
  - `subElement`：宮廷牌的子元素，寫法是「花色元素中之階級元素」。例如聖杯騎士是「水中之火」（Fire of Water）。
- **文字**（Claude Code 撰寫）
  - `keywords`：照筆記轉錄。
  - `meaning`：分成「核心」、「感情」、「事業」、「財務」、「人際」、「身心靈」。
  - `blocked`：元素尊貴不佳時的說法，同樣分面向，見 D3。
  - `celticHints`：凱爾特十字 10 個位置各一句提示，例如「現況」「阻礙」「根基」（D9）。依筆記每張牌的「牌陣位置提示」改寫，78 張共 780 句。
  - `correspondenceNote`：一兩句白話，說明這張牌的占星與生命之樹位置代表什麼。例如權杖九：「月亮在射手座：遠大的火落進潛意識的基礎，力量來自內在整合。」
- **圖片**
  - `image`：例如 `/thoth/wands-09.svg`。

資料完整性用測試檢查：

- 78 張編號連續、slug 唯一。
- 22 張大牌剛好佔滿路徑 11～32，各用一次。
- 36 張數字牌（2～10）剛好佔滿 36 旬，連起來是完整的 0°～360°，不重疊、不留空。
- 12 張宮廷牌（騎士、女王、王子）的範圍連起來也是完整的 360°。
- 4 張王牌和 4 張公主各管一個象限，兩兩對應同一個象限；4 個象限連起來是完整的 360°。
- 每張牌都有凱爾特十字 10 個位置的提示（D9）。
- 每張牌都有關鍵詞、核心牌義、受阻說法。

### 3-3 對應系統（這一版的核心）

#### 3-3-1 大牌：希伯來字母、路徑、占星

- 22 張大牌各對應一個希伯來字母，也就是生命之樹上的一條路徑（11～32），連接兩個質點，見附錄 A。
- 占星分三類：
  - **元素牌 3 張**：愚者（風）、倒吊人（水）、新時代（火）。
  - **行星牌 7 張**：魔法師、女祭司、皇后、命運、高塔、太陽、宇宙。
  - **星座牌 12 張**：其餘 12 張大牌，各對應一個星座。
- **托特和黃金黎明不同的地方**（克勞利「Tzaddi 不是星星」）：
  - 皇帝改配 Tzaddi，走第 28 路徑。
  - 星星改配 He，走第 15 路徑。
  - 兩張牌的星座不變：皇帝是牡羊、星星是水瓶。
  - 調整（8）與慾望（11）的編號和偉特互換，但字母與路徑照舊：調整是 Lamed、第 22 路徑；慾望是 Teth、第 19 路徑。
- 筆記裡的對應和附錄 A 一致，例如皇帝 Tzaddi 牡羊、星星 He 水瓶。

#### 3-3-2 數字牌：旬與質點

- **36 旬**：黃道每個星座分成三段，每段 10°，共 36 段，每段由一顆行星主導。數字牌 2～10 剛好 36 張，一張對應一旬，見附錄 B。例如權杖九是「月亮在射手座」，射手座 10°～20°，約 12 月 2 日至 11 日。
- **規律**：每個花色的牌都落在同元素的星座。
  - 2～4 是開創星座，代表事情起頭。
  - 5～7 是固定星座，代表維持或卡住。
  - 8～10 是變動星座，代表轉換與收尾。
  - 這個規律拿來看「事情在哪個階段」（規則 T4）。
- **質點**：數字對應同號的質點，例如 9 對應 Yesod「基礎」。四個花色的 9 都在 Yesod，所以同一個數字在不同花色有共同的底色。
- 筆記裡權杖三、權杖七的占星和標準對應不同，筆記已經加註。一律採標準對應：權杖三是太陽在牡羊座，權杖七是火星在獅子座。

#### 3-3-3 宮廷牌：子元素、黃道範圍、質點

| 階級 | 階級元素 | 質點 | 黃道 |
|---|---|---|---|
| 騎士 | 火 | Chokmah（2） | 一段約 30° 的範圍，從前一個星座的 20° 到本星座的 20° |
| 女王 | 水 | Binah（3） | 同上 |
| 王子 | 風 | Tiphareth（6） | 同上 |
| 公主 | 土 | Malkuth（10） | 不配星座，和同花色王牌共管一個象限 |

- 例如權杖騎士是「火中之火」，範圍從天蠍座 20° 到射手座 20°，約 11 月 13 日至 12 月 11 日。12 張的範圍見附錄 C。
- 宮廷牌可以讀成「某一種人」或「自己的某一面」。黃道範圍只用來標出「生日落在這段期間的人」做參考（規則 T6），**不斷言這張牌就是某人**。

#### 3-3-4 王牌與公主

- 王牌在 Kether（1），是那個元素的根源。
- 王牌和同花色公主共管一個象限：
  - 權杖：以獅子為中心。
  - 聖杯：以天蠍為中心。
  - 寶劍：以水瓶為中心。
  - 圓盤：以金牛為中心。
- 筆記的寫法和這裡一致。
- **象限參與今日星空與本命旬的比對**（D7，2026-12-04 使用者決定）。象限換算成黃經範圍：
  - 圓盤：0°～90°（牡羊 0° 到雙子 30°）。
  - 權杖：90°～180°（巨蟹到處女）。
  - 聖杯：180°～270°（天秤到射手）。
  - 寶劍：270°～360°（摩羯到雙魚）。
- 一個象限有 90°，任何時間太陽都落在某一組王牌與公主的象限裡。所以在 T7、T8 排在最後：標在黃道輪與對應卡片上，結論只在沒有其他連結時才提。

#### 3-3-5 生命之樹

- **10 個質點**：附錄 D 有傳統名稱、白話主題、對應行星。
- **三柱**：
  - 慈悲柱（右，2、4、7）：擴張。
  - 嚴厲柱（左，3、5、8）：收斂。
  - 平衡柱（中，1、6、9、10）。
- **四層**：
  - 上三角（1～3）：理念。
  - 倫理三角（4～6）：價值與意志。
  - 星光三角（7～9）：情感與想像。
  - 物質（10）：現實。
- **四界**：
  - 權杖：原型界 Atziluth。
  - 聖杯：創造界 Briah。
  - 寶劍：形成界 Yetzirah。
  - 圓盤：行動界 Assiah。
- **22 條路徑**：每張大牌是一條路徑，連接兩個質點，見附錄 A。
- 前端畫一張固定的樹圖（3-11），把抽到的牌點亮在質點或路徑上。

#### 3-3-6 元素尊貴

傳統上托特不分正逆位，一張牌「發揮得好不好」看它旁邊的牌。這一版用黃金黎明的元素尊貴：

| 組合 | 關係 | 效果 |
|---|---|---|
| 同元素 | 同類 | 加強 |
| 火＋風、水＋土 | 互助 | 加強 |
| 火＋土、風＋水 | 中性 | 不加強也不削弱 |
| 火＋水、風＋土 | 相剋 | 削弱 |

- 三張排成一列時看中間那張：
  - 兩邊都互助或同類：**發揮得好**。
  - 兩邊都相剋：**受阻**。
  - 一邊互助、一邊相剋：**拉扯**。
  - 兩邊的牌彼此相剋，但都和中間互助：中間是**調停者**。
    依上表，沒有一個元素能同時和一對相剋的元素互助，所以實作上放寬成：兩邊彼此相剋，中間和兩邊都不相剋，且至少和一邊互助（例如火在風與土之間）。見決議紀錄（階段 4）。
  - 中性的鄰居不加強也不削弱，判斷時略過：相剋＋中性算受阻，互助＋中性算發揮得好。
  - 至少有兩個鄰居的牌才判斷。凱爾特十字只判現況、根基、意識、結果四個位置，其他位置只列出那一組的關係。單張牌陣例外，和今日旬牌比。
- 牌陣不是一列時，依牌陣的 `relations` 決定誰和誰相鄰（3-6）。
- 大牌的元素：
  - 星座牌取星座的元素。
  - 元素牌取它自己的元素。
  - **行星牌在尊貴裡當中性**，改由規則 T3 的守護關係表現（D4）。
- 宮廷牌取花色元素。子元素只用在描述性格。
- 「受阻」時讀牌的 `blocked` 說法。筆記裡的「逆位」內容正好是這種能量受阻的樣子，改寫後就放在這裡（D3）。

### 3-4 今日星空與本命旬

**計算套件：astronomy-engine**（2026-12-04 使用者同意安裝，D8）

- npm 套件 `astronomy-engine`，MIT 授權，沒有其他相依套件，純 JavaScript，不用編譯原生程式碼。
  - 查詢當時的版本是 2.1.19，解開約 1.8MB，最後發布在 2023-12。天文演算法不需要常更新，所以發布時間久沒有關係。
  - 位置誤差約 1 角分（1/60 度），判斷星座、旬綽綽有餘。
- 階段 3 才安裝，用 `npm install --save-exact astronomy-engine@2.1.19` 鎖定版本。線上執行時要用到，所以放 `dependencies`，不是 devDependency。
- 不選 Swiss Ephemeris（npm 的 `sweph`）：要編譯原生程式碼、授權是 AGPL 或付費商用，放到 Cloud Run 和授權上都麻煩。
- 照 CLAUDE.md 的記憶體規範，安裝後用 `process.memoryUsage().rss` 量一次載入前後與連續計算的高峰。
- 所有天文計算包在 `src/lib/astro/sky.js`，其他程式不直接 import 套件，以後要換套件只改這一檔。

**計算內容**（`sky.js`，輸入時間點，輸出結構化結果）

| 項目 | 內容 |
|---|---|
| 七顆星的位置 | 太陽、月亮、水星、金星、火星、木星、土星，從地球看的黃經 0°～360°（回歸黃道），換算成星座、旬與該旬的數字牌 |
| 逆行 | 水星到土星五顆：比較前後各 12 小時的黃經，往回走就是逆行；也標出「停滯」（一天移動不到門檻，門檻在 `ruleConfig.js`） |
| 月相 | 月亮和太陽的角度換算成新月、上弦、滿月、下弦與中間的四個階段 |
| 宮廷牌範圍 | 太陽落在哪一張騎士、女王或王子的範圍 |

- 時間一律用台北時間顯示，計算用 UTC。
- 測試用天文台公布的資料寫固定案例，在階段 3 查資料時填入：
  - 中央氣象署天文日曆的節氣時刻（太陽進入星座）。
  - 月相時刻。
  - 水星逆行的起訖日。
  - 誤差要求：太陽、行星的星座判斷在交界前後 1 小時內可以不同，其他時間要一致。

**今日旬牌**：抽牌當下（台北時間）太陽所在的那一旬的數字牌。例如 12 月 4 日太陽在射手座約 12°，是第二旬「月亮在射手座」，也就是權杖九。
  - 宮廷牌的範圍也算進來，例如 12 月 4 日也在權杖騎士的範圍內。
- **其他六顆星**：每顆星所在的旬也對應一張數字牌。例如月亮走到射手座第三旬，就經過權杖十；火星逆行中，就標出「火星逆行」。
- 結果頁頂端顯示「今日星空」：
  - 太陽的星座、旬與今日旬牌。
  - 月亮的星座與月相。
  - 正在逆行的行星。
  - 七顆星完整的位置收在黃道輪（3-11）。
- **本命旬**（可不填）：問題步驟可以輸入出生日期，換算出生那天太陽所在的旬和宮廷牌範圍。
  - 不需要出生時間：以當天台北中午計算。只算太陽（見「不做的事」）。
  - 剛好落在兩旬交界（±0.5° 內）時，兩張都列出，標明「交界日」。
    - 交界日的定義：台北中午的太陽黃經，離某一旬的邊界不到 0.5°。
    - 換算由前端做（`Tfontend` 的 `src/lib/thoth/zodiac.ts` 的 `birthDecanPayload()`）。交界日多送一個 `birthDecanAlt`，是邊界另一側相鄰的那一旬。
    - 例：2026-03-20 的 `birthDecan` 是 35，`birthDecanAlt` 是 0。
    - T8 兩旬都比對，標「交界日」。2026-12-04 由前端 session 轉達使用者的決定。
  - **隱私**：見 D6。建議只存換算後的旬編號（0～35），不存出生日期本身。前端可以讓使用者勾選「記住」，存在瀏覽器裡。
- 今日星空和本命旬都是**加註**：抽到相關的牌時特別標出（規則 T7、T8），不改變牌義本身。

### 3-5 牌面圖片與牌背

- 用 Claude Code 手寫的原創 SVG，產生方式比照 `scripts/tarot/`、`scripts/lenormand/`：
  - `scripts/thoth/buildCardArt.js` 組出 78 張 `public/thoth/<slug>.svg`。
  - 共用牌框寫一次，每張牌的主圖一個模組。
- **風格方向**是幾何、符號化，強調對應系統，和偉特水彩、雷諾曼花園明顯不同：
  - 深色底、寶石色調。四個花色各一組主色：權杖紅橙、聖杯藍綠、寶劍淡黃灰、圓盤綠褐。
  - 大牌：中央一個原創主圖，角落放希伯來字母、路徑編號和占星符號。
  - 數字牌：中央是排列成幾何圖形的權杖、杯、劍、圓盤，上方標題（例如「力量」），角落是「行星在星座」的兩個符號和質點編號。
  - 宮廷牌：子元素的兩個元素符號加階級徽記，不畫人像。
- **占星符號一律畫成 SVG 路徑，不用 Unicode 字元**（♈、♂ 等）。手機上這些字元常被畫成彩色 emoji，風格會跑掉。希伯來字母用文字加字型備援清單，階段 2 在手機上確認；畫不出來就改成路徑。
- 單張大小目標 30KB 以內。沿用 `gzipStatic` 預先壓縮，路由 `/thoth` 設 7 天快取。
- 牌背：前端 `pixelArt.ts` 新增 `drawThothCardBack()`，主題是生命之樹的線條。牌背不用克勞利的玫瑰十字或單筆六芒星，那是原牌背和特定教派的標誌。
- 放大檢視（v29 新增）翻到背面時，顯示這張牌的對應卡片：字母、路徑、占星、質點和白話說明。前端實作時確認放大元件能放自訂背面。

### 3-6 牌陣

`src/data/thoth/spreads.js`，沿用塔羅的資料形狀：`key`、`name`、`cardCount`、`grid`、`positions[].layout`、`relations`。

| key | 名稱 | 張數 | 排法 | 說明 |
|---|---|---|---|---|
| `single` | 單張與今日星空 | 1 | 1 張 | 抽一張，旁邊並列今日旬牌（不是抽的），看兩張的關係 |
| `dignity-3` | 三張元素尊貴 | 3 | 1 列 3 張 | 中間是主牌，兩邊決定它發揮得好或受阻。托特最常見的讀法 |
| `elements-5` | 四元素十字 | 5 | 3×3 十字 | 中心是核心；上風（想法）、右火（行動）、下土（現實）、左水（感受） |
| `celtic-cross` | 凱爾特十字 | 10 | 同塔羅 | 位置與 7 組關係沿用 `v06`（塔羅的版本就是依前端的托特牌陣說明改寫的）。每張牌在每個位置顯示自己的提示（`celticHints`，D9），不用通用的位置說明 |
| `tree-of-life` | 生命之樹 | 10 | 3 欄 × 7 列 | 一個質點一張牌，見下方 |
| `zodiac-12` | 黃道十二宮 | 12 | 4×4 外圈 12 格 | 一宮一張牌；中間 2×2 留給今日星空與本命旬標示 |

- **生命之樹牌陣**的位置：
  - 第 1 列中：Kether「源頭」。
  - 第 2 列：右 Chokmah「動力」、左 Binah「成形」。
  - 第 3 列：右 Chesed「擴張」、左 Geburah「削減」。
  - 第 4 列中：Tiphareth「核心」。
  - 第 5 列：右 Netzach「渴望」、左 Hod「思考」。
  - 第 6 列中：Yesod「潛意識」。
  - 第 7 列中：Malkuth「結果」。
  - `relations` 用樹上真正有路徑相連的質點對（22 條，`kind: 'path'`、帶 `path` 編號）。
  - 位置帶 `sephirah`。權重：核心 0.19、結果 0.13，其他各 0.085；主牌是核心。
- **黃道十二宮牌陣**：第 1 宮在左側中間，逆時針排列，和星盤的方向一致。
  - 每宮有生活主題，例如第 2 宮財物、第 7 宮伴侶。
  - 每宮也對應一個星座，第 1 宮牡羊、依序到第 12 宮雙魚。這是「自然宮位」，不是個人星盤的宮位。
  - `relations`：相鄰的宮（`kind: 'dignity'`），以及對宮（`kind: 'opposition'`，對分相）。
  - 格子（階段 6 定案）：第 1 宮在第 1 欄第 3 列（地平線下方），往下逆時針走，第 4 宮在下方、第 7 宮在右側、第 10 宮在上方。
    對宮的格子以中心點對稱。
  - 位置帶 `house`、`sign`；中間 2×2 是 `centerPanel`（`{ col: 2, row: 2, colSpan: 2, rowSpan: 2 }`）。權重：第 1 宮 0.12、其他各 0.08，主牌是第 1 宮。
- `elements-5`、`tree-of-life`、`zodiac-12` 的格子要在牌背時顯示位置名稱，`SpreadLayout` 已經支援。
- 抽牌模式：
  - 自動、扇形、輸入實體牌三種都提供。
  - `zodiac-12` 扇形要挑 12 張，太長，只提供自動與輸入。
  - 每個牌陣的 `drawModes` 列出可用的方式（`auto`、`fan`、`input`，同雷諾曼）。

### 3-7 解讀規則（托特規則引擎）

照「判斷與文字分離」：規則放 `src/services/thoth/rules/`，一條一檔，只產生結構化結果；整合在 `engine.js`，文字在 `formatter.js`，門檻和字典在 `src/data/thoth/ruleConfig.js`。

| 規則 | 名稱 | 內容 | 適用 |
|---|---|---|---|
| T1 | 元素尊貴 | 每張牌依 `relations` 算出發揮得好、受阻、拉扯、調停、中性（3-3-6）。受阻的牌在牌義區改顯示受阻說法 | 全部（單張只和今日旬牌比） |
| T2 | 元素分布 | 四元素各幾張、缺哪一個、哪一個過多；`elements-5` 另看每個位置的牌元素是否和位置相同（「得位」） | 全部 |
| T3 | 行星與星座 | 同一顆行星出現兩次以上（例如高塔是火星，聖杯五是「火星在天蠍座」）；守護關係（例如皇帝是牡羊，高塔的火星守護牡羊，**只看行星大牌守護星座大牌**）；同星座重複。張數門檻隨牌數放大（階段 4 決議）。字典由 Claude Code 撰寫「這顆行星／星座在這件事裡代表的力量」 | 全部 |
| T4 | 星座相位與階段 | 有星座的牌兩兩比對相位：同星座、六合 60°、四分 90°、三分 120°、對分 180°，用星座整數計算。統計開創、固定、變動的張數，判斷事情在起頭、卡住，還是轉換 | 兩張以上 |
| T5 | 生命之樹 | 質點的分布：落在哪一柱、哪一層；大牌路徑兩端的質點有沒有出現（**連通**）；抽到的牌在樹上有沒有連成一條線（例如 Tiphareth 到 Malkuth）；四界分布；**走向**：小牌偏在上半部（質點 1～6）或下半部（7～10）；**中柱空著**：兩側柱都有牌、平衡柱幾乎沒有（2026-12-04 新增） | 全部 |
| T6 | 宮廷牌 | 列出宮廷牌的子元素性格、黃道範圍。和本命旬重疊時，標出「可能是你自己」；否則讀成「某一種人或態度」 | 有宮廷牌時 |
| T7 | 今日星空 | 把抽到的牌和天上的實際狀態連起來，四種連結：<br>① **行星大牌 × 那顆星現況**：例如抽到高塔（火星），說出火星今天在哪個星座、有沒有逆行；女祭司（月亮）配今天的月亮星座與月相。<br>② **星座大牌 × 有星停在該星座**：例如抽到皇帝（牡羊），而火星正在牡羊座。<br>③ **數字牌 × 有星正經過該旬**：例如月亮正走在權杖九的旬。太陽所在的就是今日旬牌。<br>④ **逆行**：抽到的牌和逆行中的行星有關（行星牌、該行星主導的旬，或守護的星座），讀成「這股力量偏向回頭、重新檢視」，不讀成壞事。<br>另外標出今日落在範圍內的宮廷牌，以及太陽所在象限的王牌與公主（D7，優先順序最低） | 全部 |
| T8 | 本命旬 | 抽到本命旬牌、本命星座的大牌、本命範圍的宮廷牌、本命象限的王牌與公主時標出（象限優先順序最低，D7） | 有填出生日期時 |
| T9 | 牌陣專屬 | 生命之樹牌陣：牌的質點和位置相同時是「回到本位」，大牌的路徑一端碰到所在位置時是「路過」。黃道牌陣：牌的星座和宮位的自然星座相同時是「入廟」，行星大牌守護那一宮的星座時標「守護」，牌在對宮時另外標出。凱爾特十字：沿用 v06 的 7 組關係，每組加上元素尊貴 | 各自牌陣 |

- 問題類型沿用塔羅的 `analyzeQuestionType`，不開放股市。類型只決定牌義顯示哪一個面向：
  - 感情→感情。
  - 工作、學業→事業。
  - 財務→財務。
  - 人際→人際。
  - 其他→核心。
- 抽牌用 `crypto.randomInt` 做 Fisher–Yates 洗牌，`rng` 和「現在時間」都以參數注入，讓測試可以固定今日星空。
- 交付前照 `heuristic-check` 模擬大量抽牌，確認各規則的觸發率合理。雷諾曼的經驗是「每次都觸發的結論沒有資訊量」，例如：
  - 三張牌受阻的比例。
  - T3 同一顆行星重複的比例。
  - T5 路徑連通的比例。
  - T7 星空連結的比例。七顆星加上旬、星座、守護，幾乎每次都會連到某張牌。要排優先順序：行星大牌 × 那顆星、太陽的今日旬牌、逆行優先，其餘只在黃道輪上顯示，不寫進結論。
  - 模擬要用一整年的不同時間點，不能只用今天。
  - 觸發率太高的規則，要調門檻或改成只標最強的一項。

### 3-8 API

全部掛在 `/api/thoth`，router 層套 `requireAuth`（D2）。

| 方法 | 路徑 | 內容 |
|---|---|---|
| GET | `/cards` | 78 張牌，含對應與牌義 |
| GET | `/spreads` | 牌陣定義 |
| GET | `/sky?at=` | 今日星空：七顆星的黃經、星座、旬、旬牌、逆行與停滯、月相，以及太陽落在範圍內的宮廷牌；`at` 省略時是現在。結果以 10 分鐘為單位快取，同一段時間的請求只算一次 |
| POST | `/readings/draw` | `{ question, spreadKey, domain?, birthDecan?, birthDecanAlt? }` → 後端洗牌，回傳牌、位置、分析、今日星空 |
| POST | `/readings/manual` | `{ question, spreadKey, cards: [id…], birthDecan?, birthDecanAlt? }`：扇形或輸入實體牌，後端依牌號重算 |
| POST | `/readings/narrate` | 另外要 AI 權限；NDJSON 串流，走 `streamAiResponse` |
| POST／GET／DELETE | `/readings`、`/readings/:id` | 保存、列表、詳情、刪除（連同日記） |

- `birthDecan`：0～35 的整數。前端換算出生日期後只送這個數字，出生日期不送到後端（D6）。前端勾選「記住」時，日期存在瀏覽器的 localStorage，不存帳號。
- `birthDecanAlt`：可選，只在交界日出現（3-4），0～35 的整數。
  - 只有同時帶 `birthDecan` 時才收。
  - 必須和 `birthDecan` 相鄰：差 1，或 35 與 0 繞回。
  - 不合法一律回 400。
- 驗證：牌號必須是 0～77、不重複、張數和牌陣一致；問題沿用 `validateQuestion`。
- 分析一律由後端依牌號重算。回應走 `res.json()`，牌義全文由 `/cards` 提供、前端快取，抽牌回應只帶 id 與分析。

### 3-9 資料模型（紀錄）

- 新 model `ThothReading`，不擴充 `Reading` 或 `LenormandReading`。欄位：
  - `user`、`question`、`domain`、`spreadKey`、`spreadName`、`mode`
  - `cards: [Number]`
  - `skyAt: Date`：抽牌時間，重算今日星空用
  - `birthDecan`：可空
  - `birthDecanAlt`：可空，只有交界日才有；重看紀錄時才標得出交界日
  - `narration`、`createdAt`
- 分析不存，讀取時重算，沿用 v13 的決定。重算今日星空要用 `skyAt`，不能用讀取的時間。
- 每人上限 100 筆，用 `trimHistory`。
- 刪除帳號的清單加入 `ThothReading`。
- 月曆每筆的 `deck` 多一個值 `thoth`；`JournalEntry.TARGET_KINDS` 加 `thoth`。
- 保存時另外收抽牌時間 `at`（7 天內），API 形狀見 3-16。

### 3-10 AI 解讀

- `src/services/thoth/narration.js`：托特專用的 `SYSTEM_PROMPT` 與 `buildUserMessage`。
- 提示詞重點：
  - 沒有正逆位。受阻的牌照元素尊貴解讀。
  - 用托特的名稱（3-12），不寫偉特的牌名或階級。
  - **把對應說成白話**：先講占星或生命之樹「代表什麼力量」，再講它對問題的影響。不堆術語，術語第一次出現要附一句解釋。
  - 今日星空、本命旬只當加註，不說成命定。逆行不寫成「倒楣」「一定出錯」，照 T7 讀成回頭檢視。
  - 只寫資料列出的連結，不把七顆星逐一唸一遍。
  - **「天時與結構」段**（2026-12-04 新增）：放在牌面主線之後、建議之前，約 500～900 字，**用條列**：分今日星空、生命之樹、黃道輪三個粗體小項，每項 3～5 點，每點講「看到什麼 → 對問題代表什麼 → 可以怎麼做」；沒有資料的跳過，三樣都沒有就不寫。
  - **用詞和結果頁的圖一致**：質點、路徑、連通；互助的相位、緊張的相位、同星座；今日旬牌、逆行。可以寫「黃道輪上……」，讓提問者對照圖。
  - 問題包在 `<question>` 裡，防偽造段落，比照 v27。
- 每日次數：`tarotAiQuota` 新增 kind `thoth`，每天 30 次，admin 不限。
- 寫完的檢查（`checks`）第一版抓三件事：
  - 寫出正逆位。
  - 用了偉特名稱：正義、力量、節制、審判、世界、侍者、國王，以及宮廷牌「錢幣」。
  - 結果頁有今日旬牌，但解讀完全沒提到。
- 費用估算在階段 8 前依提示長度換算，比照 v27。**開發與測試不呼叫 OpenRouter**，實際呼叫前每次都先取得使用者同意。
- 實作（階段 8）：
  - 交給 AI 的資料：每個位置的牌、英文名、關鍵詞、對應（占星、希伯來字母與路徑、質點、子元素）、元素尊貴、核心牌義、問題類型那一面的牌義。
  - 受阻、拉扯的牌才附「受阻時」；凱爾特十字附這張牌在這個位置的提示。
  - 另附抽牌時間、問題形式（是非題、問時間、選擇題）、今日星空摘要、本命旬，以及規則結果（formatter 的全部段落）。
  - 2026-12-04 加上：
    - 七顆星的位置（黃道輪外圈）。
    - 黃道輪上另外標出、但不寫進結論的內容（formatter 的 `chartNotes`）：T7 優先順序 2、3 的星空連結最多 4 條、牌與牌的相位最多 4 組。和主牌有關的排前面、緊張的優先，超過時附總數。
    - 寫得詳細（使用者要求多說一點）：每一張牌都要講到（位置的意思、對應怎麼表現、元素尊貴），牌和牌串成一條故事線，建議三到五點並說明牌面依據。
    - 長度：單張約 1000～1500 字；三到五張約 1800～2800 字；十張以上約 3000～4500 字（原本 800～1400、十張以上 2000）。輸出上限 `max_tokens` 32000 含推理，放得下。
  - 托特沒有是非分數，系統提示要 AI 不硬給是或否：用元素尊貴與走向說傾向和條件。
  - 推理強度比照塔羅 v25：6 張以上用 `OPENROUTER_REASONING_EFFORT_LARGE`。
  - 偉特牌名的檢查：力量、正義、節制、審判、世界是一般用語，只有加引號或接「牌」才算；騎士不算（托特本來就有）。
  - API 形狀見 3-17。

### 3-11 前端

- **頁面**：`ThothView.vue`，用 `useReadingFlow`，和雷諾曼同一套三步驟。
  - 正逆位已經參數化，托特不帶 `orientation`。
  - 問題步驟多一個「出生日期（可不填）」欄位。
- **型別**：另定 `ThothCard`，不放寬塔羅型別。
- **結果頁的專屬區塊**（和另外兩套牌區隔的主要畫面）：
  - `SkyBanner`：頂端一行，顯示：
    - 太陽在哪個星座、第幾旬，以及今日旬牌，點開看那張牌。
    - 月亮的星座與月相。
    - 正在逆行的行星。
  - `ThothCorrespondence`：每張牌下方的對應卡片，列出字母、路徑、占星、質點，加一句白話。
  - `TreeOfLifeDiagram.vue`：
    - 固定的 SVG 樹圖，10 個質點、22 條路徑。
    - 小牌點亮質點，大牌點亮路徑；T5 的連通路徑用較粗的線。
    - 點一個質點或路徑，就列出落在那裡的牌。
  - `ZodiacWheel.vue`：
    - 黃道一圈 12 個星座、36 旬，標出每張牌的位置。
    - 數字牌標旬，星座大牌標整個星座，宮廷牌標範圍弧，行星大牌標在行星符號列。
    - 外圈標今日七顆星的位置，逆行的加標記；另外標本命旬。
    - 牌和牌之間的相位畫連線。
  - `DignityStrip`：在牌與牌之間畫互助或相剋的記號，受阻的牌加框。
  - `ThothAnalysisPanel.vue`：T2～T9 的結構化結果。
- **手機寬度**：樹圖和黃道輪都要能縮放，或改成可展開的區塊，畫面交付前照 `ui-check` 決定。
- **入口與紀錄**：
  - `DivinationMenu` 加「托特」。
  - 我的紀錄加分頁，月曆、日記依 `deck` 和 `kind` 決定連結。

### 3-12 名稱對照（托特 vs 偉特）

| 托特 | 偉特 | 說明 |
|---|---|---|
| 1 魔法師 The Magus | 1 魔術師 The Magician | |
| 8 調整 Adjustment | 11 正義 Justice | 編號互換 |
| 11 慾望 Lust | 8 力量 Strength | 編號互換 |
| 14 藝術 Art | 14 節制 Temperance | |
| 20 新時代 The Aeon | 20 審判 Judgement | 筆記也寫「新紀元」，統一用「新時代」 |
| 21 宇宙 The Universe | 21 世界 The World | |
| 圓盤 Disks | 錢幣 Pentacles | 花色名稱 |
| 騎士 Knight | 國王 King | 托特的騎士是最高階，騎在馬上 |
| 女王 Queen | 皇后 Queen | 結果頁用「女王」，避免和大牌「皇后」撞名 |
| 王子 Prince | 騎士 Knight | 坐在戰車上 |
| 公主 Princess | 侍者 Page | |

- 筆記的用名不統一，例如調整／調節、隱士／隱者、高塔／塔。資料檔統一用：調整、隱士、高塔、新時代。
- 宮廷牌對應的是功能，不是一模一樣。AI 檢查擋「國王、侍者」這類字，避免 AI 混用。

### 3-13 牌庫 API 形狀（階段 1 定稿，前端照這一節）

`GET /api/thoth/cards`、`GET /api/thoth/spreads`。router 層套 `requireAuth`：未登入、停用帳號 401（D2，不需另外開通）。形狀之後若有改，以這一節為準並同步更新。

**`GET /cards`** → `{ cards, suits, astrology, tree }`（約 231KB，gzip 後約 88KB；內容是靜態的，前端載入一次後快取）。
`/cards`、`/spreads` 都回 `Cache-Control: private, max-age=86400`：瀏覽器自己快取一天，部署後最多一天才看到新文字。

```jsonc
{
  "cards": [                              // 78 張，依 id 0～77 排序
    {
      "id": 11, "slug": "lust", "nameZh": "慾望", "nameEn": "Lust",
      "title": null,                      // 數字牌才有：{ "zh": "力量", "en": "Strength" }
      "rwsName": "力量",                  // 對應的偉特名稱，結果頁不顯示
      "arcana": "major",                  // major | minor
      "suit": null,                       // wands | cups | swords | disks
      "rank": null,                       // ace | "2"～"10" | princess | prince | queen | knight
      "element": "fire",                  // 元素尊貴用：fire | water | air | earth；行星大牌是 null（中性，D4）
      "astrology": { "kind": "sign", "sign": "leo", "from": 120, "to": 150 },
      //   kind：element { element } | planet { planet } | sign { sign, from, to }
      //         decan { sign, planet, decan: 0～35, from, to }（數字牌）
      //         span { sign, from, to }（騎士、女王、王子；sign 是佔三分之二的星座；to 可能小於 from，例如權杖女王 350→20）
      //         quadrant { quadrant: 中心星座, from, to }（王牌與公主，D7）
      "hebrew": { "letter": "ט", "name": "Teth", "meaning": "蛇" },   // 只有大牌
      "path": 19,                         // 11～32，只有大牌
      "sephirah": null,                   // 1～10，只有小牌（王牌 1、數字照數字、騎士 2、女王 3、王子 6、公主 10）
      "subElement": null,                 // 宮廷牌：{ "zh": "火中之水", "en": "Water of Fire", "suitElement": "fire", "rankElement": "water" }
      "keywords": ["熱情", "勇氣", "…"],
      "meaning": { "core": "…", "love": "…", "career": "…", "money": "…", "social": "…", "spirit": "…" },
      "blocked": { "core": "…", "love": "…", "career": "…", "money": "…", "social": "…", "spirit": "…" },  // 元素尊貴受阻時
      "celticHints": { "present": "…", "challenge": "…", "foundation": "…", "past": "…", "conscious": "…",
                       "near-future": "…", "self": "…", "environment": "…", "hopes-fears": "…", "outcome": "…" },  // D9，key 和凱爾特十字的 position.key 相同
      "correspondenceNote": "…",          // 一兩句白話：占星與生命之樹位置代表什麼
      "image": "/thoth/lust.svg"          // 後端根目錄的相對路徑（同雷諾曼 /lenormand/…），公開、不需登入、快取 7 天
    }
  ],
  "suits": [{ "key": "wands", "zh": "權杖", "en": "Wands", "rws": "權杖", "element": "fire" }, "…"],
  "astrology": {
    "elements":   { "fire": { "key": "fire", "zh": "火", "suit": "wands" }, "…" },
    "modalities": { "cardinal": { "key": "cardinal", "zh": "開創", "stage": "起頭", "firstNumber": 2 }, "…" },
    "planets":    { "sun": { "key": "sun", "zh": "太陽", "en": "Sun" }, "…" },          // 七顆
    "signs":      [{ "key": "aries", "zh": "牡羊座", "en": "Aries", "element": "fire", "modality": "cardinal", "ruler": "mars", "index": 0, "from": 0, "to": 30 }, "…"],
    "decans":     [{ "index": 0, "sign": "aries", "part": 1, "planet": "mars", "from": 0, "to": 10, "cardSlug": "wands-02" }, "…"],  // 36 旬
    "quadrants":  { "disks": { "center": "taurus", "from": 0, "to": 90 }, "…" },
    "aspects":    [{ "key": "sextile", "zh": "六合", "distance": 2, "angle": 60, "tone": "support" }, "…"]   // tone：merge | support | tension
  },
  "tree": {
    "sephiroth": [{ "number": 6, "key": "tiphareth", "name": "Tiphareth", "zh": "美", "theme": "核心、平衡、自我", "planet": "sun", "body": "太陽",
                    "pillar": "balance", "tier": "ethical", "layout": { "x": 1, "y": 3 } }, "…"],   // layout：x 0～2、y 0～6
    "paths":     [{ "number": 28, "from": 7, "to": 9, "cardSlug": "emperor" }, "…"],                 // 22 條
    "pillars":   { "mercy": { "key": "mercy", "zh": "慈悲柱", "side": "right", "theme": "擴張" }, "…" },
    "tiers":     { "supernal": { "key": "supernal", "zh": "上三角", "theme": "理念" }, "…" },
    "worlds":    { "wands": { "key": "atziluth", "name": "Atziluth", "zh": "原型界", "theme": "意志與原始動力" }, "…" }
  }
}
```

**`GET /spreads`** → `{ spreads }`，形狀同塔羅 `src/data/spreads.js`：

```jsonc
{
  "spreads": [
    {
      "key": "single", "name": "單張與今日星空", "cardCount": 1, "description": "…",
      "grid": { "cols": 2, "rows": 1 },
      "positions": [{ "key": "card", "label": "抽到的牌", "prompt": "…", "weight": 1, "layout": { "col": 1, "row": 1 } }],
      "companion": { "key": "decan", "label": "今日旬牌", "prompt": "…", "layout": { "col": 2, "row": 1 } },  // 只有 single：不是抽的，抽牌回應帶今日旬牌
      "relations": []
    }
    // dignity-3（1 列 3 張，中間是主牌）、elements-5（3×3 十字，四臂的 position 帶 element）、celtic-cross（位置與關係同塔羅）
  ]
}
```

- `relations[].kind`：`dignity`（單純相鄰比元素尊貴），凱爾特十字沿用塔羅的 `crossing`、`depth`、`contrast`、`projection`、`arc`。
- 這一版只有 `single`、`dignity-3`、`elements-5`、`celtic-cross`。`tree-of-life`、`zodiac-12` 在階段 6 加入。

### 3-14 今日星空 API 形狀（階段 3 定稿，前端照這一節）

`GET /api/thoth/sky?at=`：要登入（router 層的 `requireAuth`）。

- `at` 可以省略，省略時是現在，回 `Cache-Control: private, max-age=300`。
- `at` 只收含時區的 ISO 時間，例如 `2026-12-04T12:00:00+08:00` 或 `…Z`，年份限 1900～2100，其他回 400 `{ message }`。指定 `at` 時回 `max-age=86400`。
- `at` 每個欄位都要真的存在：2026-02-30、`T24:00`、`+24:00` 這類都回 400（格式錯誤），不會被默默推到別天。
- 以 10 分鐘為一段計算：回應的 `at` 是該段的開始時間，同一段的請求結果完全相同。
  - 前端要查「現在」時直接省略 `at`。
  - 一定要帶 `at` 時，先把時間對齊到 10 分鐘，不然每次網址都不同，瀏覽器快取用不上。
- 抽牌回應（階段 4）會帶同一個形狀的 `sky`。

```jsonc
{
  "at": "2026-12-04T04:00:00.000Z",     // 計算用的時間（10 分鐘段的開始，UTC）
  "taipeiDate": "2026-12-04",           // 台北日期；時刻由前端自己換成台北時間顯示
  "bodies": [                            // 固定 7 筆，順序 sun, moon, mercury, venus, mars, jupiter, saturn
    { "key": "sun", "longitude": 252.002, "sign": "sagittarius", "degree": 12,   // degree：在該星座的第幾度（0～30）
      "decan": 25, "decanCard": "wands-09",
      "speed": null, "retrograde": false, "stationary": false },               // 太陽、月亮的 speed 是 null，不會逆行
    { "key": "saturn", "longitude": 7.971, "sign": "aries", "degree": 7.97, "decan": 0, "decanCard": "wands-02",
      "speed": -0.0124, "retrograde": true, "stationary": false }              // speed：每天幾度，負的是逆行
  ],
  "sun": {                                // 太陽所在的旬（今日旬牌）與關聯的牌
    "decan": 25, "sign": "sagittarius", "planet": "moon", "decanCard": "wands-09",
    "court": "wands-knight",              // 太陽落在哪張騎士／女王／王子的範圍（一定剛好一張）
    "quadrantSuit": "cups", "quadrantCards": ["cups-ace", "cups-princess"]       // 象限（D7，優先順序最低）
  },
  "moonPhase": { "key": "waning-crescent", "zh": "殘月", "angle": 305.09 },
  //   key：new 新月、waxing-crescent 眉月、first-quarter 上弦月、waxing-gibbous 盈凸月、
  //        full 滿月、waning-gibbous 虧凸月、last-quarter 下弦月、waning-crescent 殘月（各 45°）
  "retrograde": ["saturn"],               // 正在逆行的行星
  "stationary": []                        // 正在停滯的行星（一天移動不到門檻，停滯時也可能同時在 retrograde 裡）
}
```

### 3-15 抽牌 API 形狀（階段 4 定稿，前端照這一節）

`POST /api/thoth/readings/draw`、`POST /api/thoth/readings/manual`：要登入。回應不存檔，保存是階段 7。

- 請求：`{ question?, spreadKey, domain?, birthDecan?, birthDecanAlt? }`；manual 另加 `cards: [id…]`。
  - `spreadKey`：六種全部開放：`single`、`dignity-3`、`elements-5`、`celtic-cross`、`tree-of-life`、`zodiac-12`（階段 6）。不存在的回 400。
  - `domain`：`work`、`money`、`love`、`social`、`study`、`decision`，不收 `stock`。省略或空字串時由後端看問題關鍵詞判斷，判斷不出來是 `null`。
  - `birthDecan`、`birthDecanAlt`：照 3-8 的規則驗證。
  - `cards`：照 3-8 的規則驗證。
  - 錯誤一律回 400 `{ message }`。
- 今日星空用抽牌當下的時間，以 10 分鐘為一段（同 3-14）。
- 牌義全文（`meaning`、`blocked`、`celticHints`…）不在這裡，前端從 `/cards` 取。
  - 牌陣是 `celtic-cross` 時，每張牌顯示 `celticHints[position.key]`。
  - `dignity` 是 `blocked` 的牌，牌義區改顯示 `blocked[aspect]`。
- 大小：gzip 後單張約 1.8KB，凱爾特十字約 4.7KB。

```jsonc
{
  "deck": "thoth",
  "mode": "draw",                         // draw 或 manual
  "question": "這份工作還要繼續嗎",
  "domain": "work",                       // 使用者選的或關鍵詞判斷的；判斷不出來是 null
  "aspect": "career",                     // 牌義看哪一面：core、love、career、money、social（3-7）
  "spread": { "key": "dignity-3", "name": "三張元素尊貴", "description": "…", "cardCount": 3, "grid": { "cols": 3, "rows": 1 } },
  "at": "2026-12-04T04:00:00.000Z",       // 今日星空的時間（10 分鐘段的開始），存紀錄時用這個
  "birth": { "decan": 24, "alt": 25 },    // 沒送本命旬是 null；alt 只在交界日才有，否則 null
  "overview": "左側影響：高塔、主牌：皇帝、右側影響：圓盤九",
  "guidance": "…",                        // 一段話：主牌的尊貴、元素重心、階段、第一個星空連結
  "cards": [
    {
      "index": 0,
      "position": { "key": "left", "label": "左側影響", "prompt": "…", "weight": 0.25, "layout": { "col": 1, "row": 1 } },
      "card": { "id": 16, "slug": "tower", "nameZh": "高塔", "nameEn": "The Tower", "image": "/thoth/tower.svg", "element": null },
      "dignity": null                     // T1：well 發揮得好、blocked 受阻、mixed 拉扯、mediator 調停、neutral 中性；
    }                                     //     null＝這個位置不判斷（三張的兩側、凱爾特十字只有一個鄰居的位置）
  ],
  "companion": null,                      // single 才有：{ position: { key: "decan", label: "今日旬牌", … }, card: {…} }，就是 sky.sun.decanCard
  "analysis": {
    "question": { "domain": "work", "label": "工作", "source": "keywords", "aspect": "career", "kinds": ["yesNo"] },
    "dignity": {                          // T1
      "cards": [{ "index": 1, "judged": true, "state": "neutral", "neighbors": [{ "index": 0, "relation": "neutral" }] }],
      //   relation：same 同類、friendly 互助、neutral 中性、contrary 相剋；single 的鄰居是 { companion: true, relation }
      "pairs": [{ "from": 0, "to": 1, "kind": "dignity", "relation": "neutral" }],   // 牌陣的每一組 relations（凱爾特十字 7 組）
      "counts": { "well": 0, "blocked": 0, "mixed": 0, "mediator": 0, "neutral": 1 },
      "blocked": [],                      // 受阻的牌 index
      "companion": null                   // single：{ slug, id }
    },
    "elements": {                         // T2
      "counts": { "fire": 1, "water": 0, "air": 0, "earth": 1 }, "planets": 1,      // planets：行星大牌（沒有元素）
      "dominant": [], "missing": [],      // missing 只在 10 張以上才判斷
      "placements": [], "inPlace": [], "against": []   // elements-5：每個位置的牌元素和位置元素的關係；得位、相剋的 index
    },
    "astrology": {                        // T3
      "planets": [{ "planet": "mars", "indexes": [0, 3], "majorIndexes": [0] }],    // 同一顆行星重複
      "rulerships": [{ "planet": "mars", "planetIndex": 0, "sign": "aries", "signIndex": 1 }],   // 行星大牌守護星座大牌
      "signs": [{ "sign": "aries", "indexes": [1, 2] }],                            // 同星座重複
      "present": { "planets": ["mars", "venus"], "signs": ["aries", "virgo"] }      // 這次出現的（不論是否重複）
    },
    "aspects": {                          // T4；有星座的牌不到 2 張時整個是 null
      "signedCount": 2,
      "pairs": [{ "a": 1, "b": 2, "aspect": "trine", "tone": "support" }],         // aspect：conjunction、sextile、square、trine、opposition
      "tones": { "merge": 0, "support": 1, "tension": 0 },
      "lean": null,                       // support、tension 或 null（沒有明顯偏哪邊）
      "modalities": { "cardinal": 1, "fixed": 0, "mutable": 1 },
      "stage": null                       // cardinal 起頭、fixed 維持或卡住、mutable 轉換與收尾，或 null
    },
    "tree": {                             // T5
      "minorCount": 1,
      "sephiroth": [{ "number": 9, "indexes": [2] }],                               // 小牌落在哪些質點
      "pillars": { "mercy": 0, "severity": 0, "balance": 1 },
      "tiers": { "supernal": 0, "ethical": 0, "astral": 1, "material": 0 },
      "worlds": { "wands": 0, "cups": 0, "swords": 0, "disks": 1 },                 // key 是花色，名稱看 /cards 的 tree.worlds
      "dominantPillar": null, "dominantTier": null, "dominantWorld": null,
      "paths": [{ "index": 1, "number": 28, "from": 7, "to": 9, "litEnds": [9], "connected": false }],   // 大牌的路徑
      "connected": [],                    // 路徑兩端都有小牌的大牌 index
      "chains": [{ "indexes": [0, 1], "sephiroth": [7, 8, 9] }]                    // 首尾相接的大牌
    },
    "courts": {                           // T6；沒有宮廷牌時整個是 null
      "courts": [{ "index": 2, "rank": "knight", "suit": "wands", "suitElement": "fire", "rankElement": "fire",
                   "sign": "sagittarius", "quadrant": null, "from": 230, "to": 260,
                   "birthMatch": "span", "viaAlt": false }],   // birthMatch：span 可能是你自己、quadrant 公主的象限（最低）、null
      "youIndexes": [2]
    },
    "sky": {                              // T7
      "at": "2026-12-04T04:00:00.000Z", "todayDecanCard": "wands-09", "retrograde": ["saturn"],
      "links": [                          // 全部連結，前端在黃道輪上標示
        { "type": "planet", "priority": 1, "index": 0, "body": "mars", "sign": "virgo", "decan": 15,
          "retrograde": false, "stationary": false, "moonPhase": null },           // moonPhase 只有女祭司（月亮）才有
        { "type": "sign", "priority": 2, "index": 1, "sign": "aries", "bodies": ["saturn"] }
        //   todayDecan（1）：抽到今日旬牌 { decan }
        //   retrograde（via decan 是 1、via ruler 是 2）：{ planet, via, sign? }
        //   decanTransit（2）：有星正經過這張數字牌的旬 { decan, bodies }
        //   court（2）：今日太陽在這張宮廷牌的範圍；quadrant（3）：太陽所在象限的王牌、公主
      ],
      "primary": [ /* priority 1 的連結，依 planet → todayDecan → retrograde 排序，最多 3 項，寫進結論 */ ],
      "primaryOmitted": 0                 // priority 1 但超過 3 項沒寫進結論的數量
    },
    "birth": {                            // T8；沒送本命旬時是 null
      "main": { /* 同 3-14 的 sun：decan、sign、planet、decanCard、court、quadrantSuit、quadrantCards */ },
      "alt": null,                        // 交界日的相鄰旬，形狀同 main
      "matches": [{ "kind": "decan", "index": 0, "decan": 24, "viaAlt": false, "priority": 1 }]
      //   kind：decan 本命旬牌、sign 本命星座的大牌、court 本命範圍的宮廷牌（1）、quadrant 本命象限的王牌與公主（3）
    },
    "spread": null                        // T9（階段 6）；single、dignity-3、elements-5 是 null
    //   tree-of-life：{ kind, home: [{ index, sephirah, via: "sephirah"|"planet" }], passing: [{ index, sephirah, path, otherEnd }] }
    //     home 回到本位（小牌的質點就是這個位置，或行星大牌落在自己天體的質點）；passing 路過（大牌路徑的一端接在這個位置）
    //   zodiac-12：{ kind, home: [{ index, house, sign }], ruler: [{ index, house, planet, sign }], opposite: [{ index, house, sign }] }
    //     home 入廟、ruler 行星大牌守護這一宮的星座、opposite 牌的星座是對宮的星座
    //   celtic-cross：{ kind, pairs }（同 dignity.pairs，7 組關係各附元素尊貴）
  },
  "sky": { /* 同 3-14 */ },
  "text": { "sections": [{ "key": "dignity", "title": "元素尊貴", "lines": ["…"] }] }
  //   sections 的 key 依序：dignity、spread（T9）、elements、astrology、aspects、tree、courts、sky、birth；沒有內容的段落不出現
}
```

### 3-16 紀錄 API 形狀（階段 7 定稿，前端照這一節）

四支端點都在 `/api/thoth` 底下，要登入（D2，不另設權限）。紀錄只看得到、刪得到自己的；別人的、不存在的、格式不對的 id（不是 24 碼 hex）一律 404。資料庫沒連上時回 503（抽牌、星空不受影響）。

| 方法 | 路徑 | 送出 | 回應 |
|---|---|---|---|
| POST | `/readings` | 和 `manual` 相同的欄位（`question`、`spreadKey`、`cards`、`domain?`、`birthDecan?`、`birthDecanAlt?`）＋ `mode?`、`at?` | 201 `{ id, createdAt }` |
| GET | `/readings?page=&pageSize=` | — | `{ page, pageSize, total, readings: [摘要] }` |
| GET | `/readings/:id` | — | 3-15 的回應 ＋ `id`、`createdAt`、`narration` |
| DELETE | `/readings/:id` | — | `{ deleted: true }`，連同 `thoth:<id>` 的日記 |

- 保存只收輸入，驗證和 `manual` 完全相同（同一個 `validateCommon`、`validateCardIds`）。分析、文字、星空都不收，送了也忽略。
- `mode`：`draw` 或 `manual`，沒送或 null 存成 `manual`；其他值 400。前端扇形、輸入實體牌都送 `manual`，後端洗牌的送 `draw`。
- `at`：**請送回抽牌回應裡的 `at`**（已經是 10 分鐘一段的 ISO 時間）。
  - 要含時區的 ISO 時間，格式同 `/sky?at=`。
  - 不能比現在晚 5 分鐘以上，也不能早於 7 天前，否則 400。星空依它重算，任意填會讓紀錄顯示沒抽過的星空。
  - 沒送或 null：當成現在。
- `domain`：存使用者自己選的類型；沒選存 null，讀取時再看問題關鍵詞（和抽牌時一樣）。
- 本命旬只存旬編號（D6），詳情的 `birth` 由它重算，交界日也看得出來。
- `narration`（階段 8）：先解讀、後保存時，把手上的 AI 解讀一起送 `{ text, model? }`；文字照存（最多 20000 字），`checks` 由後端算，不收前端的。沒有解讀時詳情的 `narration` 是 null，有的話是 `{ text, model, createdAt, checks }`。
- 詳情用存下的 `skyAt` 重算今日星空：隔天、隔月打開，今日旬牌、逆行、單張牌陣的旁邊那張都還是抽牌那一刻的。存下的資料重算不了（牌陣改版後張數不符、時間超出 1900～2100）時回 409。
- 分頁：`pageSize` 預設 20、最多 50；`page` 不合法當第 1 頁。依建立時間新到舊。
- 每人最多 100 筆，超過從最舊的刪，連同那幾筆的日記。

列表的摘要：

```jsonc
{
  "id": "…",                   // 24 碼 hex
  "question": "工作要不要換",
  "domain": null,              // 使用者選的類型；沒選是 null
  "spreadKey": "dignity-3",
  "spreadName": "…",
  "cardCount": 3,
  "cards": [{ "id": 16, "nameZh": "…" }],   // 只列前 5 張
  "hasNarration": false,
  "skyAt": "2026-12-04T04:00:00.000Z",     // 抽牌時間
  "createdAt": "…"
}
```

其他地方：

- 月曆 `GET /api/calendar`：每筆的 `deck` 多一個值 `thoth`；`cards` 是前 5 張的中文牌名（托特沒有正逆位，不加「正」「逆」）。所有登入會員都列，不看雷諾曼權限。
- 日記：`target` 接受 `thoth:<紀錄 id>`，要是本人的托特紀錄；不另外檢查權限。月曆的日記也列 `thoth:` 開頭的。
- 刪除帳號會一併刪掉 `ThothReading`。

### 3-17 AI 解讀 API 形狀（階段 8 定稿，前端照這一節）

`POST /api/thoth/readings/narrate`：要登入，另外要 AI 權限（admin，或 `aiAccess` 被開通的會員；和塔羅、雷諾曼同一個開關）。回應是 NDJSON 串流，和雷諾曼的 `/api/lenormand/readings/narrate` 同一套。

送出：

```jsonc
{
  "question": "工作要不要換", "spreadKey": "dignity-3", "cards": [16, 40, 75],
  "domain": null, "birthDecan": 24, "birthDecanAlt": null,   // 和 manual 相同
  "at": "2026-12-04T04:00:00.000Z",   // 畫面上那次的抽牌時間：抽牌回應或紀錄詳情的 at，請原樣送回
  "readingId": "…"                    // 選填：已經保存的紀錄，寫完自動存回
}
```

- `at` 決定 AI 讀到的星空。紀錄可能是很久以前抽的，所以這裡不限 7 天，只要是含時區的 ISO 時間、1900～2100 年；沒送就用現在。
- 分析由後端依牌號與 `at` 重算，前端送的分析、文字一概不用。
- 帶 `readingId` 時：
  - `at` 必送，`readingId` 要是 24 碼 hex，否則在呼叫 AI 前就回 400（不花次數）。
  - 問題文字、牌陣、牌號與順序、問題類型、本命旬、星空那一段（10 分鐘）都要和紀錄一致才存回；對不上就不存（`saved: false`），不會配到別次的解讀。

回應：

| 狀況 | 回應 |
|---|---|
| 沒登入 | 401 |
| 沒有 AI 權限 | 403 `{ message: "AI 解讀需要管理者開通，請聯絡管理者。" }` |
| 輸入不合法 | 400 |
| 伺服器沒設定 AI、資料庫沒連上 | 503 |
| 同一人另一個托特解讀正在跑，且取代不了 | 409 |
| 今天的次數用完（每天 30 次，admin 不限） | 429 `{ message: "今天的托特 AI 解讀已用完（每天 30 次），明天再試。" }` |
| 開始產生 | 200，NDJSON 逐行：`{ "type": "delta", "text": "…" }`；寫完 `{ "type": "done", "model": "…", "saved": null｜true｜false, "checks": [...] }`；中途出錯 `{ "type": "error", "message": "…" }` |

- 每 15 秒有心跳，前端靠它判斷斷線；使用者自己停止的算一次，伺服器或 AI 出錯的退還次數。
- 同一人再送一次會取代進行中的那次（重新產生時前端先中斷舊的）。
- `checks`：寫完的檢查，只給前端參考，不擋顯示。
  - `orientation`：寫出正位、逆位。
  - `waiteNames`：用了偉特的牌名或階級。
  - `noDecanCard`：結果頁有今日旬牌，解讀卻完全沒提到。
- 先解讀、後保存：保存時把文字放在 `narration: { text, model }` 一起送（3-16）。
- 管理頁的會員用量多 `thothToday`、`thothLimit`。

## 四、階段與進度

| 階段 | 內容 | 狀態 |
|---|---|---|
| 0 | 使用者確認決定事項 D1～D13 | 完成（2026-12-04） |
| 1 | 後端資料與權限：`cards.js`（78 張對應＋Claude 撰寫的牌義與受阻說法）、`astrology.js`、`treeOfLife.js`、`spreads.js`、凱爾特十字的逐張位置提示（780 句）、`routes/thoth.js`（`requireAuth`）、`/cards`、`/spreads`；資料完整性測試；api-reviewer | **完成（2026-12-04）**：形狀見 3-13 |
| 1F | 前端入口：`/thoth` 路由（要登入）、`DivinationMenu` 加「托特」、會員選單紀錄；`/thoth` 頁先放骨架 | 未開始 |
| 2 | 原創 SVG：共用牌框、78 張主圖、`buildCardArt.js`、預覽頁、`/thoth` 靜態路由、牌背 | **後端完成（2026-12-04）**：牌背是前端 `pixelArt.ts`（3-5），留給前端 |
| 3 | 星空計算：安裝 `astronomy-engine@2.1.19`；`src/lib/astro/sky.js`（七顆星、旬、逆行、月相、宮廷範圍）、`/sky`、本命旬換算；用天文台公布的節氣、月相、逆行時刻測試；量記憶體 | **完成（2026-12-04）**：形狀見 3-14 |
| 4 | 規則引擎 T1～T8＋formatter＋`draw`／`manual`（`single`、`dignity-3`、`elements-5`、`celtic-cross`）；邊界測試、模擬觸發率 | **完成（2026-12-04）**：形狀見 3-15 |
| 5 | 前端占卜流程與專屬區塊：`ThothView`、`SkyBanner`、`ThothCorrespondence`、`DignityStrip`、`TreeOfLifeDiagram`、`ZodiacWheel`、`ThothAnalysisPanel`、放大背面的對應卡片 | 未開始 |
| 6 | 專屬牌陣：`tree-of-life`、`zodiac-12` 與 T9；前端格子排法與輸入 | **後端完成（2026-12-04）**：形狀見 3-6、3-15；前端格子與輸入待做 |
| 7 | 紀錄：`ThothReading`、保存、我的紀錄、月曆、日記、刪帳號清單 | **後端完成（2026-12-04）**：形狀見 3-16；前端的保存按鈕、我的紀錄頁待做 |
| 8 | AI 解讀：托特提示詞、每日次數、`checks`；實際呼叫前取得使用者同意 | **後端完成（2026-12-04，只用測試驗證）**：形狀見 3-17；開發與測試沒有呼叫 AI，真實費用與解讀品質待使用者決定何時實測 |

每個階段交付前跑兩邊的驗證：後端 `npm test`；前端 `npm run check:rules && npm run build && npm test`。改到路由、權限、Model 的階段請 api-reviewer 審查；改到畫面的階段照 `ui-check`；改到規則與門檻的階段照 `heuristic-check`。

## 五、決定事項（2026-12-04 使用者確認）

| # | 問題 | 決定 |
|---|---|---|
| D1 | 選單與網址名稱 | 選單顯示「托特」，網址 `/thoth`，頁面標題「托特塔羅」 |
| D2 | 權限 | **開放給所有登入會員**，不另設開通權限（使用者決定，原建議是比照雷諾曼另設 `thothAccess`）。AI 解讀仍要 AI 權限 |
| D3 | 正逆位 | **不分正逆位**，改用元素尊貴（3-3-6）。筆記的「逆位」內容改寫成「受阻」說法，元素尊貴判成受阻時顯示 |
| D4 | 行星大牌在元素尊貴裡怎麼算 | **當中性**，影響改由 T3 的行星與守護關係表現 |
| D5 | 牌陣 | **六種全做**：單張、三張尊貴、四元素十字、凱爾特十字、生命之樹、黃道十二宮。專屬的生命之樹、黃道十二宮排在階段 6 |
| D6 | 出生日期 | 前端可以勾選「記住」，存在瀏覽器；後端只收換算後的旬編號，不收日期 |
| D7 | 王牌與公主的象限 | **參與今日星空和本命旬的比對**（使用者決定，原建議是只在對應卡片上說明）。象限換算成 90° 的黃經範圍，優先順序最低（3-3-4） |
| D8 | 今日星空的範圍 | 用 `astronomy-engine` 算七顆星（太陽、月亮、水金火木土）的位置、逆行與月相。原建議是只算太陽、不裝套件，使用者改選安裝 |
| D9 | 凱爾特十字的逐張位置提示 | **要做**（使用者決定，原建議是第一版不做）：依筆記每張牌的「牌陣位置提示」改寫，78 張 × 10 個位置共 780 句，放在 `celticHints`，排在階段 1 |
| D10 | 牌面風格 | **幾何、符號化**、深色寶石色調，強調占星符號與字母，不畫人像（3-5） |
| D11 | AI 每日次數 | 新 kind `thoth`，每天 30 次，和塔羅、雷諾曼分開計 |
| D12 | 紀錄 | 獨立 `ThothReading` |
| D13 | 數字牌標題撞名 | 聖杯六「愉悅」、寶劍五「挫敗」、圓盤四「權力」，其他照筆記 |

## 六、決議紀錄

- 2026-12-04：使用者要求規劃新的占卜分類「托特塔羅」，**特別解析占星星座、生命之樹等等的影響**，和偉特塔羅、雷諾曼做出區別。本計畫書據此把對應系統當成解讀主軸（3-3、3-7），結果頁加上生命之樹圖、黃道輪與今日星空（3-11）。
- 2026-12-04：資料依據是前端 `doc/托特塔羅/`（使用者整理 jasiyu.com 的學習筆記，commit `ed81329`）。筆記已經標出原站的兩處占星錯誤（權杖三、權杖七）和權杖二～十誤植的「相似關係」段落。這一版一律採標準對應，不採用誤植段落。
- 2026-12-04：牌庫、紀錄沿用 v27 雷諾曼的作法：靜態資料檔、獨立 model、router 層統一擋權限。理由和 v27 相同。
- 2026-12-04：使用者同意安裝 `astronomy-engine`（D8）。今日星空從「只算太陽」擴大成七顆星的位置、逆行與月相，T7 改成四種連結並排優先順序。選它的理由：
  - MIT 授權、沒有其他相依套件、純 JavaScript。
  - 精度足夠。
  - Swiss Ephemeris 要編譯原生程式碼，授權是 AGPL 或付費商用，放到 Cloud Run 和授權上都麻煩。
  - 自己寫月亮與行星的公式，程式長，還要自己驗證精度。
  本命仍只算太陽，因為沒有出生時間就無法確定月亮落在哪裡。
- 2026-12-04：使用者確認決定事項。和原建議不同的有三項：
  - 開放給所有登入會員（D2）。所以不新增 `thothAccess`、管理端開關，也不需要給被收回權限的人用的 `/my-data`。
  - 王牌與公主的象限參與今日星空與本命旬的比對（D7）。
  - 凱爾特十字的逐張位置提示要做（D9），排進階段 1。
  - 其餘照建議。使用者指示照計畫開發。

- 2026-12-04（階段 1 完成）：
  - 牌卡文字由 Claude Code 依筆記重新撰寫（五個子代理分大牌與四個花色），放在 `src/data/thoth/text/`；`cards.js` 合併對應與文字。
    共 78 張 × 23 段＝1794 段，其中凱爾特十字提示 780 句（D9）。全部不重複，沒有「正位／逆位」與偉特名稱。
  - 不照抄的檢查：`scripts/thoth/checkText.js <群組>`，和該張筆記共用的連續片段不超過 8 字（質點名與括號裡的譯名不算）。
  - 牌義面向的 key：`core`、`love`、`career`（事業，工作與學業共用）、`money`、`social`、`spirit`（身心靈）。小牌筆記多半只有感情、事業、財務，人際與身心靈依核心牌義補寫。
  - 凱爾特十字提示的 key 用塔羅牌陣的 position key（`present`、`challenge`、`foundation`、`past`、`conscious`、`near-future`、`self`、`environment`、`hopes-fears`、`outcome`），筆記的「目標」對到 `conscious`（意識）。
  - **受阻說法一律寫「能量卡住、走偏」的樣子**。筆記裡有些本身就沉重的牌（寶劍八、九、十，聖杯七，圓盤五、七），「逆位」寫的是好轉或解脫，不採用成受阻說法；好轉的部分有的併進牌義。圓盤五、七先寫成好轉，主 session 改寫成和其他牌一致。
  - 宮廷牌的 `astrology.sign` 取範圍裡佔三分之二的星座（例如權杖騎士 230°～260° 是射手），T4 比相位用。
  - 牌陣先做四種；`/cards` 附上黃道、旬、象限、相位、質點、路徑等對照資料，前端畫黃道輪與樹圖不必自己維護一份。
  - api-reviewer 審查（權限、掛載順序、機密、壓縮都沒問題），修正：
    - 凱爾特十字原本淺複製塔羅的 grid、layout，凍結時連帶凍住塔羅的牌陣 → 改深拷貝，補測試。
    - `/cards` gzip 後約 90KB、每次重抓 → `/cards`、`/spreads` 加 `Cache-Control: private, max-age=86400`（要登入，所以 private）。
      更完整的做法是讓 `jsonCompression` 支援 ETag／304，所有 `res.json` 都受惠，但影響全站，不在這一版做。
    - 補「requireAuth 是 router 第一層」的結構測試，避免之後新端點寫到它前面。
    - 查表的 Map 沿用雷諾曼，凍結擋不住 set／delete，註解寫明只讀。
  - 測試：`test/thoth.test.js` 14 項（資料完整性 3-2 全部條目、權限、權限結構、回應形狀），`npm test` 712 項通過。

- 2026-12-04：前端 session 轉達使用者的決定：交界日前端多送 `birthDecanAlt`。
  - 後端在 draw、manual 接收並驗證，規則是必須和 `birthDecan` 相鄰。
  - `ThothReading` 也存這個欄位。
  - 寫進 3-4、3-8、3-9，階段 4 實作，存檔部分在階段 7。
- 2026-12-04（階段 2 完成）：
  - 牌面 350×600，深色底、雙層金框；四個花色各一組主色，大牌用金紫（3-5）。
  - 版面：
    - 上方左角是大牌的希伯來字母，或小牌的質點編號；中間是大牌的羅馬數字、數字牌的標題，或宮廷牌的子元素。
    - 上方右角是占星或元素符號：數字牌放「行星在星座」兩個，宮廷牌與公主放子元素的兩個元素，王牌放花色元素。
    - 下方是中文名、英文名，再一行對應說明：大牌寫「第 N 路徑・字母名」，小牌寫「質點・四界」。
  - 數字牌的主圖由版型產生，不各寫一個模組：把 n 個花色物件放在生命之樹的第 1～n 個質點上，其餘質點與路徑淡淡畫出，這張牌自己的質點加光暈。一眼看得出牌在樹上的位置。
  - 王牌與宮廷牌也由版型產生：
    - 王牌：大的花色物件，加上它管的象限三個星座。
    - 宮廷牌：階級徽記加兩個元素，不畫人像。騎士是長矛與翼，女王是王座與新月，王子是戰車輪，公主是祭壇。
  - 大牌 22 個主圖模組（`scripts/thoth/motifs/<slug>.js`），都是幾何、符號化的原創圖。
    - 刻意避開宗教或教派標誌：隱士的燈裡用八芒星，不用六芒星；藝術的火、水三角錯開，不排成六芒星。
  - 占星符號：12 星座、7 行星、4 元素都畫成路徑（`scripts/thoth/lib/glyphs.js`），測試會擋 Unicode 占星字元與 emoji。
  - 希伯來字母用文字加字型備援清單：Windows 的 Chromium 顯示正常；iOS、Android 實機還沒確認。
  - 大小：每張 3.1～7.8KB，78 張合計 383KB，gzip 後 107KB。`gzipStatic` 啟動時常駐記憶體，量級和雷諾曼相同。
  - `/thoth` 靜態路由照 `/lenormand`：公開、7 天快取、ETag。牌面只有名稱與對應符號，牌義仍在要登入的 `/api/thoth`。
  - 牌背依 3-5 由前端 `pixelArt.ts` 畫，不在後端。
  - api-reviewer 審查：掛載順序、路徑穿越、跳脫、公開內容、記憶體都沒問題。改了兩項，三套牌一起改：
    - 測試原本用黑名單擋危險內容，擋不到這幾種寫法：`<set attributeName="href">`、`onload ="…"`（等號前有空白）、`<!DOCTYPE>`、`<style>`。
      改成白名單 `scripts/lib/svgSafety.js`，只允許產生器用到的元素與屬性，`url()` 只能指向自己的定義。塔羅、雷諾曼、托特的牌面測試共用。
    - 測試補上「靜態路由掛在 `securityHeaders()` 後面」的檢查（`/cards`、`/lenormand`、`/thoth`），否則牌面不會帶 CSP 與 nosniff。
  - 測試：`test/thothArt.test.js` 6 項，涵蓋檔案齊全、SVG 合法與大小、和來源一致、沒有 Unicode 符號與偉特名稱、牌面標示和資料一致、靜態路由。`npm test` 718 項通過。

- 2026-12-04（階段 3 完成）：
  - 安裝 `astronomy-engine` 2.1.19（`--save-exact`、放 dependencies，D8），只在 `src/lib/astro/sky.js` 裡 require。
  - 黃經一律用「回歸黃道、當日真春分點」：
    - 太陽用 `SunPosition`，月亮用 `EclipticGeoMoon`，行星用 `GeoVector` 轉到當日真黃道。
    - 用 J2000 黃道算的話，2026 年會差約 0.36°。測試時刻意換成 J2000，節氣與本命旬的 3 項測試就失敗，證明測試擋得住。
  - 測試的標準答案：
    - 香港天文台 2026 年 24 個節氣、50 個月相時刻（香港時間＝台北時間）。中央氣象署的天文日曆頁面當天 404。
    - 外行星停滯時刻：in-the-sky.org，以 NASA DE440 計算。
    - 結果：節氣時刻的太陽黃經誤差 < 0.02°，中氣前後 1 小時的星座正確；月相角誤差 < 0.1°；木星、土星停滯前後一天的逆行狀態和公布的一致。
  - 停滯門檻（`src/data/thoth/ruleConfig.js` 的 `SKY.stationaryDegPerDay`）：一天移動不到 2026 年日行中位數的約 5%。
    - 門檻：水星 0.07°、金星 0.06°、火星 0.03°、木星 0.007°、土星 0.0037°。
    - 2020～2030 模擬：每次停滯水星約 1.2 天、金星 3.1 天、火星 4.6 天、木星 4.3 天、土星 4.3 天。
    - 同一段模擬的逆行時間比例：水星 19%、金星 7%、火星 9.5%、木星 30%、土星 37%，和一般天文資料相符。
  - 月相分 8 段，各 45°，四個主要月相各佔前後 22.5°。
  - 本命旬：前端 `zodiac.ts` 用 Meeus 低精度公式。1900～2100 每天台北中午和 astronomy-engine 比對：
    - 最大差 0.0094°。
    - 旬不同的 14 天都在邊界 0.005° 內，本來就是交界日，兩旬都會列出，只是主旬和相鄰旬對調。
    - 結論：前端不必改。後端的 `birthDecanOnDate` 只給測試核對用，後端不收出生日期（D6）。
  - 記憶體：
    - 載入套件和資料約 +4MB。每次計算約 0.2ms；快取命中時 1 萬次合計 4ms。
    - 連續 2 萬次不同時間：heapUsed 穩定約 7MB，沒有洩漏；rss 因 V8 擴大新生代到約 115MB，正常使用（每 10 分鐘算一次「現在」，加上抽牌）遠低於此。
  - 快取：最多 256 段（每段約 1.4KB），滿了丟最舊的。
  - api-reviewer 審查：權限、欄位、壓縮、新套件都沒問題。
    - 修了一項：`new Date()` 會把不存在的日期默默推到別天（2026-02-30 → 3 月 2 日）。`at` 改成逐欄檢查，並分開「格式錯誤」與「年份超出範圍」兩種訊息，補測試。
    - 限速暫不加：每次計算 0.2ms，比 `requireAuth` 查資料庫還便宜；`guestLimiter` 對登入者本來就略過。之後真要擋單一帳號狂打，`/cards` 的流量比 `/sky` 大，應該先處理 `/cards`。

- 2026-12-04（階段 4 完成）：
  - 規則一條一檔，放在 `src/services/thoth/rules/`：`dignity`（T1）、`elements`（T2）、`astrology`（T3）、`aspects`（T4）、`tree`（T5）、`courts`（T6）、`sky`（T7）、`birth`（T8）。
    - `engine.js` 負責整合，`formatter.js` 產生中性文字，`reading.js` 負責驗證與組回應。
    - 洗牌共用雷諾曼的 `shuffle`。
    - 門檻與字典在 `src/data/thoth/ruleConfig.js` 的 `ELEMENT_RELATIONS`、`RULES`、`PLANET_FORCES`、`SIGN_FORCES`、`DOMAIN_ASPECTS`。7 顆行星與 12 星座的「代表什麼力量」由 Claude Code 撰寫。
  - 問題類型用塔羅的 `matchDomains`，命中多個時取第一個；是非、時機、選擇沿用 `analyzeQuestionType`。
  - 元素尊貴與 3-3-6 字面不同的兩處：
    - **調停**：照 3-3-6 的表，沒有一個元素能和一對相剋的元素（火水、風土）同時互助，字面定義永遠不會成立。放寬成「兩邊彼此相剋，中間和兩邊都不相剋，且至少和一邊互助」，例如火在風與土之間。
    - **中性的鄰居略過**：例如相剋＋中性算受阻。
  - 「至少兩個鄰居才判斷」：三張只判中間（3-3-6）。凱爾特十字只判現況、根基、意識、結果；其他位置只有一個鄰居，判成受阻太武斷，只列那一組關係。
  - 觸發率模擬：2026 全年隨機 1500 個時間點，每個牌陣 2 萬次，並隨機產生本命旬。
    - 第一版門檻太鬆，凱爾特十字有幾項幾乎每次都出現：
      - 同星座重複 87%。
      - 守護 49%：當時數字牌、宮廷牌的星座也算進去。
      - 大牌連成線 60%。
      - 「支持相位比較多」74%：十二星座裡支持的組合本來就比緊張多，比例是 4:3。
      - 柱、層、四界集中在三張牌陣是 32%～43%：平衡柱本來就佔小牌的四成多。
    - 調整：
      - 同行星、同星座、連成線的張數門檻改成隨牌數放大：要 max(最少張數, 牌數 × 0.3) 張。
      - 守護只看行星大牌守護星座大牌。
      - 相位要佔支持＋緊張合計的 75% 以上，且至少 2 組，才說偏哪一邊。
      - 柱、層、四界要至少 3 張，且超過小牌的六成。
    - 調整後的比例：
      | 項目 | 三張 | 五張 | 凱爾特十字 |
      |---|---|---|---|
      | 主牌受阻（每張被判斷的牌） | 18% | 7% | 18% |
      | 同行星 | 4% | 12% | 18% |
      | 守護 | 1% | 4% | 17% |
      | 同星座 | 12% | 35% | 16% |
      | 階段（開創／固定／變動） | 48% | 49% | 34% |
      | 相位偏一邊 | 10% | 27% | 7% |
      | 柱集中 | 4% | 19% | 21% |
      | 連成一條線 | 8% | 22% | 27% |
      | 路徑連通 | 1% | 8% | 53% |
      | 元素過多 | 4% | 30% | 17% |
      | 缺元素（只有 10 張才判斷） | — | — | 24% |
      | 宮廷牌「可能是你自己」 | 4% | 7% | 14% |
    - 單張：受阻 23%、發揮得好 46%、中性 32%（行星牌一律中性）。
    - 凱爾特十字的路徑連通是 53%，保留：
      - 只有在大牌兩端的質點剛好都有小牌時才成立，是樹上的實際狀態，不是湊數的結論。
      - 三張、五張只有 1% 和 8%。
    - 四元素十字的「得位／位置相剋」各約 64%，保留：
      - 這是每個位置本身的描述，算位置解讀，不算結論。
      - 每個位置的機率約 23%，四個位置合計就會這麼高。
  - T7 優先順序：
    - 優先順序 1，寫進結論，最多 3 項：
      - 行星大牌 × 那顆星的現況。
      - 抽到今日旬牌。
      - 數字牌的旬主星正在逆行。
    - 優先順序 2，只在黃道輪上標：
      - 星座大牌的星座裡有星。
      - 有星經過數字牌的旬。
      - 牌的星座由逆行中的行星守護。
      - 今日太陽在宮廷牌的範圍。
    - 優先順序 3：太陽所在象限的王牌與公主（D7）。
    - 全年模擬，「至少有一項寫進結論」的比例：單張 16%、三張 41%、五張 58%、凱爾特十字 82%。
      任何一種連結（含只在黃道輪上的）：三張 78%、凱爾特十字 99%，和 3-7 預期的「幾乎每次都會連到」一致，所以要排優先順序。
    - 逆行的比例偏高（凱爾特十字 42%），因為木星、土星一年有三成多的時間在逆行。計畫書明訂逆行優先，所以保留；文字一律讀成「回頭檢視」，不讀成壞事。
  - 文字：
    - 不寫正逆位、不寫偉特名稱，測試隨機抽 400 次檢查。
    - 受阻的牌一定會被提到。
    - 一兩張牌不列元素分布。
  - 回應形狀見 3-15。
    - gzip 後：單張約 1.8KB、三張 2.5KB、五張 3.2KB、凱爾特十字 4.7KB。
    - 計算約 1ms，第一次算星空約 12ms，之後走快取。
  - 測試：`test/thothRules.test.js` 18 項，涵蓋 T1～T8 的邊界、問題類型、輸入驗證、文字、API 形狀與 400。
    - 每個門檻都故意改壞過一次，確認會有測試失敗；有兩個一開始擋不到（相位比例、柱集中比例），已補案例。
    - `npm test` 746 項通過。
  - api-reviewer 審查：沒有必修的問題。權限、輸入驗證、回應內容、壓縮、記憶體都檢查過，另外隨機丟了 8000 次以上的畸形輸入，沒有出現例外。
    - 已採納：API 層的 400 測試補上型別錯誤的案例（陣列、`__proto__`、字串數字等）。
    - 不在這一版處理：`question` 送非字串時會被當成空字串，而不是回 400。這是塔羅共用的 `validateQuestion` 原本就有的行為，要改應該連塔羅、雷諾曼一起改。
    - 不處理：`analysis.sky` 的 `at`、`todayDecanCard`、`retrograde` 和頂層的 `sky` 重複，每份回應只多幾十 bytes。

- 2026-12-04（階段 6 後端完成）：
  - 牌陣資料：
    - `tree-of-life` 的位置照質點順序，格子取 `treeOfLife.js` 的 layout，和樹圖一致。
    - `zodiac-12` 第 1 宮放在第 1 欄第 3 列（地平線下方），往下逆時針走。4 欄的格子沒有正中間，選第 3 列，讓第 4 宮落在下方、第 10 宮落在上方，對宮以中心點對稱。
    - 宮位與生命之樹位置的提示由 Claude Code 撰寫。
  - 每個牌陣加上 `drawModes`（沿用雷諾曼的欄位名稱）。`zodiac-12` 只有 `auto`、`input`。這是新增欄位，既有四個牌陣的其他欄位不變。
  - T9 放在 `src/services/thoth/rules/spreadRules.js`：
    - 生命之樹的「回到本位」包含行星大牌落在自己天體的質點，例如高塔（火星）在 Geburah。這是照 `treeOfLife.js` 註解原本的設計。數字牌的旬主星不算，避免太常出現。
    - 黃道十二宮多了「守護」：行星大牌守護那一宮的自然星座。占星的「入廟」原意就是行星落在自己守護的星座，牌的星座和宮相同也稱入廟（3-7），兩種都標，分開列。
    - 凱爾特十字的 7 組關係用塔羅 v06 的框架句（`relationKinds.js`），每組加上元素尊貴，寫在「牌陣關係」段落；元素尊貴段落不再重複列這 7 組。
  - 文字：生命之樹、黃道十二宮每張牌都有兩個以上鄰居，10～12 張都會被判斷。尊貴段落只逐張寫主牌、受阻、調停，其餘只列張數（`DIGNITY_LIST_MAX` 4）。路徑連通最多寫 2 條，其餘標在樹圖上。
  - 觸發率模擬（2026 全年 1500 個時間點，各 2 萬次）：
    | 項目 | 生命之樹 | 黃道十二宮 |
    |---|---|---|
    | 回到本位／入廟 | 57%（平均 0.8 張） | 55% |
    | 路過／對宮 | 44%（平均 0.6 張） | 54% |
    | 守護 | — | 15% |
    | 每張牌受阻 | 7% | 12% |
    | 每張牌拉扯 | 55% | 38% |
    | 至少一張受阻 | 50% | 71% |
    | 路徑連通 | 53% | 71% |
    - 本位、入廟、對宮是每個位置自己的描述：每個位置機率約 6%～10%，乘上 10～12 個位置就有一半左右。保留，不調門檻。
    - 生命之樹的核心 Tiphareth 有 8 條路徑，幾乎一定判成拉扯，這是樹本身的結構。
    - 黃道十二宮的同星座、同行星門檻放大到 4 張後，只剩 2%、3%。十二張牌本來就容易撞到，維持門檻。
  - 回應大小（gzip，300 次取最大）：生命之樹 4.7KB、黃道十二宮 5.2KB。
  - 不需要 api-reviewer：路由、權限、Model 都沒改。抽牌端點的驗證是同一套，只是開放的牌陣多兩個，也沒有新增端點。
  - 測試：
    - `test/thoth.test.js` 新增兩項：牌陣的格子、路徑、對宮對稱。
    - `test/thothRules.test.js` 新增四項：T9 三種牌陣，以及大牌陣尊貴段落的縮寫；隨機文字測試擴大到六種牌陣、600 次。
    - 故意改壞 5 處（對宮、行星本位、路過、尊貴縮寫、宮位格子），都會被擋住。其中「路過」一開始只測到路徑起點那一端，已補上終點端的案例。
    - `npm test` 752 項通過。
- 2026-12-04（階段 7 後端完成）：
  - 紀錄照雷諾曼的做法（v13：只存輸入，讀取時重算）。API 形狀寫在 3-16。
  - 保存多收抽牌時間 `at`，限 7 天內、最多比現在晚 5 分鐘。
    - 理由：詳情的星空依它重算，不限制的話可以存出一個沒抽過的星空。
    - 7 天是給「抽完放著、隔幾天才按保存」留的空間。前端照規定會在抽牌後當場保存。
  - `domain` 存使用者自己選的，沒選存 null，讀取時再看關鍵詞（和雷諾曼一樣）。
  - AI 解讀在階段 8 才接，目前保存時送了也不存，不回 400，前端先送也不會壞。
  - 托特整個 router 只要登入（D2），沒有權限被收回的情況。所以刪除端點不必放在權限前面，也不做雷諾曼的 `/my-data`。
  - api-reviewer：沒有必須修的。建議都先不改，理由如下：
    - 月曆依保存時間 `createdAt` 歸日，不是抽牌時間 `skyAt`。和塔羅、雷諾曼一致；照前端流程，兩者最多差幾分鐘。要改用 `skyAt` 再請使用者決定。
    - 保存沒有寫入限速。塔羅、雷諾曼也沒有，每人 100 筆由 `trimHistory` 封頂。要加的話三套一起加（照 `journal.js` 的 `defaultWriteLimiter`）。
    - 刪紀錄時日記刪除失敗只寫 log，同雷諾曼的取捨；刪帳號時會清掉。
    - 前端月曆（`CalendarDayDetail.vue`）與日記頁（`JournalView.vue`）還不認得 `thoth`，要和前端的保存功能一起上線。已轉告前端。
  - 測試：
    - 新增 `test/thothRecords.test.js` 13 項。
    - 詳情和當時 manual 的回應逐欄相同；換了讀取時間，星空仍是抽牌那一刻的。
    - 月曆的兩個舊測試補上假的 `ThothReading`。
    - `npm test` 765 項通過。
- 2026-12-04（階段 8 後端完成，只用測試驗證）：
  - 照雷諾曼的做法：權限、先上鎖再檢查次數、出錯退還、中斷停止計費、帶 `readingId` 存回、先解讀後保存，都走同一套。API 形狀寫在 3-17。
  - 和雷諾曼不同的地方：解讀要送 `at`，AI 才讀到畫面上那片星空。
    - 不限 7 天：重看很久以前的紀錄也要能解讀。
    - 存回紀錄時，紀錄的 `skyAt` 要和這次的星空落在同一個 10 分鐘段，對不上就不存。
  - 偉特牌名的檢查怎麼定：
    - 用現有的托特文字抽查：牌義、受阻說法、位置提示、對應說明，加上 6 種牌陣各 300 次的規則文字，共 13086 段。
    - 結果：「力量」當一般用語出現 2676 次，「世界」3 次、「正義」1 次。
    - 所以這五個詞只有加引號或接「牌」才算；魔術師、命運之輪、侍者、國王、錢幣直接算。
    - 改完後同一批文字 0 段誤判。真實 AI 文字要等實測後再抽查一次。
  - 提示長度（每個牌陣 500 次的平均／最長）：
    - 系統提示約 1230 字。
    - 使用者訊息：單張約 900／1100 字、三張約 1700／1900、五張約 2500／2800、凱爾特十字約 5000／5600、生命之樹約 4800／5300、黃道十二宮約 5700／6500。
  - 費用估算（沒有實際呼叫，用字數換算，比照 v27）：
    - 單張、三張、五張的輸入比塔羅少，約 US$0.02～0.04。
    - 凱爾特十字、生命之樹的輸入和塔羅差不多，約 US$0.04～0.06。
    - 黃道十二宮輸入最長，約 US$0.05～0.07。
    - 推理 token 是最不確定的一項。6 張以上用 `OPENROUTER_REASONING_EFFORT_LARGE`，有設定時會再高一些。
    - 要知道準確數字，需要使用者同意後實際呼叫一次。
  - 測試：
    - 新增 `test/thothNarration.test.js` 16 項：提示內容、六種牌陣各 50 次隨機組訊息、檢查的正反例、權限、次數、串流、退還、存回、中斷、取代。
    - `test/thothRecords.test.js` 的保存驗證改成「narration 會存、checks 由後端算」。
    - `npm test` 781 項通過。
  - api-reviewer：沒有必須修的，5 項建議都採用：
    - 存回條件加上問題文字：沒選類型時，看哪一面、是不是是非題都由問題決定。
    - `readingId` 格式不對、帶 `readingId` 卻沒送 `at`：呼叫 AI 前就回 400，不會寫完才發現存不回去、白花次數。
    - 前兩項雷諾曼也有同樣的缺口，一起補（v27 決議紀錄）。塔羅的 narrate 不存回紀錄，不受影響。
    - 「沒提今日旬牌」：原本只要出現「旬牌」就算，「本命旬牌」也會騙過去。改成要寫出牌名，或「今日／今天…旬牌」（中間不能夾「本」）。
    - 星空分段改用 `ruleConfig` 的 `SKY.bucketMinutes`，不另寫一份 10 分鐘。
    - 補測試：資料庫沒連上不呼叫 AI、等待期間斷線不呼叫 AI。
    - 沒做：管理頁 `thothToday` 沒有測試（既有的 `lenormandToday` 也沒有）；前端管理頁要加這兩個欄位才看得到。
  - 修完 `npm test` 783 項通過。
- 2026-12-04：使用者要求 AI 解讀多講今日星空、生命之樹、黃道輪的影響。原本三樣都有交給 AI，但提示要它「只當加註」，黃道輪上的次要連結和相位線 AI 也看不到，所以解讀裡幾乎沒提。改成：
  - 系統提示固定一段「天時與結構」，用詞和結果頁的圖一致（3-10）。
  - 交給 AI 七顆星的位置，以及黃道輪上的次要星空連結與相位（formatter 的 `chartNotes`，只給 AI，不寫進結論）。
  - T5 新增走向與中柱空著（3-7）。門檻依 2 萬次隨機抽牌決定，小牌本來就有六成在上半部，所以兩邊門檻不同：
    - 上半部超過 80%：觸發率 13～17%。
    - 下半部超過 60%：觸發率 5～7%。
    - 上下兩種都至少 3 張。
    - 中柱空著：兩側柱各 2 張以上、平衡柱不超過小牌的 15%，觸發率 2～5%。
  - 驗證只用測試檢查交給 AI 的文字，沒有呼叫 OpenRouter；實際解讀品質待使用者實測。
- 2026-12-04：使用者要求 AI 解讀再詳細、多說一點。系統提示改成每一張牌都要講到、牌與牌串成故事、建議三到五點；長度約加倍（十張以上 3000～4500 字），「天時與結構」放寬到 300～600 字（3-10）。輸出約加倍，每次解讀的費用跟著增加。
- 2026-12-04：使用者實測後，要「天時與結構」多說一點、條列出來：
  - 改成三個粗體小項各 3～5 點，約 500～900 字。
  - 同時修一個矛盾：沒有優先順序 1 的星空連結時，今日星空段寫「這次的牌和今日星空沒有直接的連結」，但黃道輪補充段又列出較弱的連結。AI 照抄前一句，又寫出慾望對上木星，前後矛盾。
  - 現在只有完全沒有連結時才這樣寫；有較弱的連結時，改寫「這次沒有最強的星空連結」，提示也要 AI 照樣寫較弱的連結。

## 附錄 A　大牌對應（克勞利托特體系）

質點編號：1 Kether、2 Chokmah、3 Binah、4 Chesed、5 Geburah、6 Tiphareth、7 Netzach、8 Hod、9 Yesod、10 Malkuth。

| # | 托特 | 偉特 | 字母 | 路徑 | 連接 | 占星 | 尊貴用元素 |
|---|---|---|---|---|---|---|---|
| 0 | 愚者 | 愚者 | Aleph 牛 | 11 | 1–2 | 風（元素） | 風 |
| 1 | 魔法師 | 魔術師 | Beth 房屋 | 12 | 1–3 | 水星 | 中性 |
| 2 | 女祭司 | 女祭司 | Gimel 駱駝 | 13 | 1–6 | 月亮 | 中性 |
| 3 | 皇后 | 皇后 | Daleth 門 | 14 | 2–3 | 金星 | 中性 |
| 4 | 皇帝 | 皇帝 | **Tzaddi 釣鉤** | **28** | 7–9 | 牡羊座 | 火 |
| 5 | 教皇 | 教皇 | Vav 釘子 | 16 | 2–4 | 金牛座 | 土 |
| 6 | 戀人 | 戀人 | Zayin 劍 | 17 | 3–6 | 雙子座 | 風 |
| 7 | 戰車 | 戰車 | Cheth 圍籬 | 18 | 3–5 | 巨蟹座 | 水 |
| 8 | 調整 | 正義（11） | Lamed 趕牛棒 | 22 | 5–6 | 天秤座 | 風 |
| 9 | 隱士 | 隱士 | Yod 手 | 20 | 4–6 | 處女座 | 土 |
| 10 | 命運 | 命運之輪 | Kaph 手掌 | 21 | 4–7 | 木星 | 中性 |
| 11 | 慾望 | 力量（8） | Teth 蛇 | 19 | 4–5 | 獅子座 | 火 |
| 12 | 倒吊人 | 倒吊人 | Mem 水 | 23 | 5–8 | 水（元素） | 水 |
| 13 | 死亡 | 死神 | Nun 魚 | 24 | 6–7 | 天蠍座 | 水 |
| 14 | 藝術 | 節制 | Samekh 支柱 | 25 | 6–9 | 射手座 | 火 |
| 15 | 惡魔 | 惡魔 | Ayin 眼睛 | 26 | 6–8 | 摩羯座 | 土 |
| 16 | 高塔 | 塔 | Pe 嘴 | 27 | 7–8 | 火星 | 中性 |
| 17 | 星星 | 星星 | **He 窗戶** | **15** | 2–6 | 水瓶座 | 風 |
| 18 | 月亮 | 月亮 | Qoph 後腦 | 29 | 7–10 | 雙魚座 | 水 |
| 19 | 太陽 | 太陽 | Resh 頭 | 30 | 8–9 | 太陽 | 中性 |
| 20 | 新時代 | 審判 | Shin 牙齒（火） | 31 | 8–10 | 火（元素） | 火 |
| 21 | 宇宙 | 世界 | Tav 印記 | 32 | 9–10 | 土星 | 中性 |

粗體是托特和黃金黎明不同的地方（3-3-1）。

## 附錄 B　數字牌與 36 旬

日期是約略值，每年可能差一天，程式依太陽黃經計算。行星主導照黃金黎明的旬（迦勒底序）。

| 星座（模式） | 第一旬 0°～10° | 第二旬 10°～20° | 第三旬 20°～30° |
|---|---|---|---|
| 牡羊（開創·火） | 權杖二 統轄：火星（3/21–3/30） | 權杖三 德行：太陽（3/31–4/10） | 權杖四 完成：金星（4/11–4/19） |
| 金牛（固定·土） | 圓盤五 憂慮：水星（4/20–4/29） | 圓盤六 成功：月亮（4/30–5/10） | 圓盤七 失敗：土星（5/11–5/20） |
| 雙子（變動·風） | 寶劍八 干擾：木星（5/21–5/31） | 寶劍九 殘忍：火星（6/1–6/10） | 寶劍十 毀滅：太陽（6/11–6/20） |
| 巨蟹（開創·水） | 聖杯二 愛：金星（6/21–7/1） | 聖杯三 豐饒：水星（7/2–7/11） | 聖杯四 奢華：月亮（7/12–7/22） |
| 獅子（固定·火） | 權杖五 衝突：土星（7/23–8/1） | 權杖六 勝利：木星（8/2–8/11） | 權杖七 勇氣：火星（8/12–8/22） |
| 處女（變動·土） | 圓盤八 謹慎：太陽（8/23–9/1） | 圓盤九 獲益：金星（9/2–9/11） | 圓盤十 財富：水星（9/12–9/22） |
| 天秤（開創·風） | 寶劍二 和平：月亮（9/23–10/2） | 寶劍三 憂傷：土星（10/3–10/12） | 寶劍四 休戰：木星（10/13–10/22） |
| 天蠍（固定·水） | 聖杯五 失望：火星（10/23–11/1） | 聖杯六 快樂：太陽（11/2–11/12） | 聖杯七 墮落：金星（11/13–11/21） |
| 射手（變動·火） | 權杖八 迅速：水星（11/22–12/1） | 權杖九 力量：月亮（12/2–12/11） | 權杖十 壓抑：土星（12/12–12/21） |
| 摩羯（開創·土） | 圓盤二 變化：木星（12/22–12/31） | 圓盤三 作工：火星（1/1–1/10） | 圓盤四 力量：太陽（1/11–1/19） |
| 水瓶（固定·風） | 寶劍五 失敗：金星（1/20–1/29） | 寶劍六 科學：水星（1/30–2/8） | 寶劍七 徒勞：月亮（2/9–2/18） |
| 雙魚（變動·水） | 聖杯八 枯竭：土星（2/19–2/28） | 聖杯九 快樂：木星（3/1–3/10） | 聖杯十 飽和：火星（3/11–3/20） |

- 數字牌的標題照筆記的中文。筆記有三組撞名，同一頁會分不清，資料檔要分開（D13）：
  - 「快樂」：聖杯六 Pleasure、聖杯九 Happiness。建議聖杯六改「愉悅」。
  - 「失敗」：寶劍五 Defeat、圓盤七 Failure。建議寶劍五改「挫敗」。
  - 「力量」：權杖九 Strength、圓盤四 Power。建議圓盤四改「權力」。
- 質點照數字：2 Chokmah、3 Binah、4 Chesed、5 Geburah、6 Tiphareth、7 Netzach、8 Hod、9 Yesod、10 Malkuth。

## 附錄 C　宮廷牌與王牌

| 牌 | 子元素 | 黃道範圍 | 約略日期 | 質點 |
|---|---|---|---|---|
| 權杖騎士 | 火中之火 | 天蠍 20°～射手 20° | 11/13–12/11 | 2 |
| 權杖女王 | 火中之水 | 雙魚 20°～牡羊 20° | 3/11–4/10 | 3 |
| 權杖王子 | 火中之風 | 巨蟹 20°～獅子 20° | 7/12–8/11 | 6 |
| 權杖公主 | 火中之土 | 象限：巨蟹、獅子、處女 | — | 10 |
| 聖杯騎士 | 水中之火 | 水瓶 20°～雙魚 20° | 2/9–3/10 | 2 |
| 聖杯女王 | 水中之水 | 雙子 20°～巨蟹 20° | 6/11–7/11 | 3 |
| 聖杯王子 | 水中之風 | 天秤 20°～天蠍 20° | 10/13–11/12 | 6 |
| 聖杯公主 | 水中之土 | 象限：天秤、天蠍、射手 | — | 10 |
| 寶劍騎士 | 風中之火 | 金牛 20°～雙子 20° | 5/11–6/10 | 2 |
| 寶劍女王 | 風中之水 | 處女 20°～天秤 20° | 9/12–10/12 | 3 |
| 寶劍王子 | 風中之風 | 摩羯 20°～水瓶 20° | 1/11–2/8 | 6 |
| 寶劍公主 | 風中之土 | 象限：摩羯、水瓶、雙魚 | — | 10 |
| 圓盤騎士 | 土中之火 | 獅子 20°～處女 20° | 8/12–9/11 | 2 |
| 圓盤女王 | 土中之水 | 射手 20°～摩羯 20° | 12/12–1/10 | 3 |
| 圓盤王子 | 土中之風 | 牡羊 20°～金牛 20° | 4/11–5/10 | 6 |
| 圓盤公主 | 土中之土 | 象限：牡羊、金牛、雙子 | — | 10 |

- 子元素統一寫成「花色元素中之階級元素」，例如權杖女王是「火中之水」（Water of Fire），也就是火元素花色裡的水之面向。
- 筆記的寫法前後順序不一致：權杖公主寫「火中之土」（花色在前），圓盤女王、寶劍女王寫「水中之土」「水中之風」（階級在前）。資料檔統一成上面的寫法，例如圓盤女王＝土中之水、寶劍女王＝風中之水，對應的英文不變。
- 12 張騎士、女王、王子的範圍依序接起來剛好是完整一圈，資料測試會檢查。
- 王牌：權杖一、聖杯一、寶劍一、圓盤一都在 Kether（1），和同花色公主共管同一個象限。

## 附錄 D　生命之樹 10 質點

| # | 名稱 | 白話主題 | 對應天體 | 柱 | 層 |
|---|---|---|---|---|---|
| 1 | Kether 王冠 | 源頭、最純粹的意圖 | 原動天 | 平衡 | 上三角 |
| 2 | Chokmah 智慧 | 原始的動力、衝勁 | 黃道（恆星天） | 慈悲 | 上三角 |
| 3 | Binah 理解 | 成形、界線、承接 | 土星 | 嚴厲 | 上三角 |
| 4 | Chesed 慈悲 | 擴張、建立秩序、給予 | 木星 | 慈悲 | 倫理三角 |
| 5 | Geburah 嚴厲 | 削減、力量、裁斷 | 火星 | 嚴厲 | 倫理三角 |
| 6 | Tiphareth 美 | 核心、平衡、自我 | 太陽 | 平衡 | 倫理三角 |
| 7 | Netzach 勝利 | 渴望、情感、吸引 | 金星 | 慈悲 | 星光三角 |
| 8 | Hod 榮耀 | 思考、語言、分析 | 水星 | 嚴厲 | 星光三角 |
| 9 | Yesod 基礎 | 潛意識、習慣、想像 | 月亮 | 平衡 | 星光三角 |
| 10 | Malkuth 王國 | 現實、身體、結果 | 地球（四元素） | 平衡 | 物質 |

- 白話主題是給一般使用者看的說法，階段 1 由 Claude Code 依筆記再潤飾。
- 質點的對應天體也拿來做 T3 的連結。例如抽到火星的牌落在生命之樹牌陣的 Geburah 位置，算「回到本位」的一種，會在 T9 標出。
