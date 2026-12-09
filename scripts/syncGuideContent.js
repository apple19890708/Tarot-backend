// 把前端的托特學習手冊 Markdown 複製到後端 src/data/guideContent/（v32 D9）：小助手的 searchGuide 工具查這一份。
// 手冊內容以前端為準（Tfontend/src/content/thoth-guide/*.md）；後端 CI 沒有前端 repo，所以複製出來的檔案要 commit。
//
//   node scripts/syncGuideContent.js          複製（多的刪掉、少的補上、內容不同的覆蓋）
//   node scripts/syncGuideContent.js --check  只比對，不一致時列出差異並以代碼 1 結束（不改檔）
//
// 相鄰 repo 的資料夾名稱在各台電腦不同（Tfontend／Tarot-fontEnd），沿用 .claude/hooks/gate.json 的候選清單；
// 都找不到時說明並以代碼 1 結束。比對時忽略換行字元的差別（Windows 的 CRLF 與 Git 的 LF）。
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..')
const TARGET_DIR = path.join(ROOT, 'src', 'data', 'guideContent')
const SOURCE_SUBDIR = path.join('src', 'content', 'thoth-guide')
const FALLBACK_CANDIDATES = ['../Tfontend', '../Tarot-fontEnd']

function frontendCandidates() {
  try {
    const gate = JSON.parse(fs.readFileSync(path.join(ROOT, '.claude', 'hooks', 'gate.json'), 'utf8'))
    const target = (gate.targets || []).find((item) => item.name === '前端')
    const dirs = Array.isArray(target?.dir) ? target.dir : target?.dir ? [target.dir] : []
    return dirs.length ? dirs : FALLBACK_CANDIDATES
  } catch {
    return FALLBACK_CANDIDATES
  }
}

// 找得到的前端手冊資料夾；都沒有回 null
function findSourceDir() {
  for (const dir of frontendCandidates()) {
    const full = path.resolve(ROOT, dir, SOURCE_SUBDIR)
    if (fs.existsSync(full) && fs.statSync(full).isDirectory()) return full
  }
  return null
}

const normalize = (text) => text.replace(/\r\n/g, '\n')
const markdownFiles = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((name) => /^\d{2}-[a-z0-9-]+\.md$/.test(name)).sort() : [])

// 回傳 { added, changed, removed }（檔名清單）
function diffGuideContent(sourceDir, targetDir = TARGET_DIR) {
  const source = markdownFiles(sourceDir)
  const target = markdownFiles(targetDir)
  const added = source.filter((name) => !target.includes(name))
  const removed = target.filter((name) => !source.includes(name))
  const changed = source.filter(
    (name) =>
      target.includes(name) &&
      normalize(fs.readFileSync(path.join(sourceDir, name), 'utf8')) !== normalize(fs.readFileSync(path.join(targetDir, name), 'utf8')),
  )
  return { added, changed, removed }
}

function syncGuideContent(sourceDir, targetDir = TARGET_DIR) {
  const diff = diffGuideContent(sourceDir, targetDir)
  fs.mkdirSync(targetDir, { recursive: true })
  for (const name of [...diff.added, ...diff.changed]) {
    fs.writeFileSync(path.join(targetDir, name), normalize(fs.readFileSync(path.join(sourceDir, name), 'utf8')))
  }
  for (const name of diff.removed) fs.unlinkSync(path.join(targetDir, name))
  return diff
}

function main() {
  const check = process.argv.includes('--check')
  const sourceDir = findSourceDir()
  if (!sourceDir) {
    console.error(`找不到前端的學習手冊資料夾（試過：${frontendCandidates().join('、')}）。`)
    process.exit(1)
  }
  const diff = check ? diffGuideContent(sourceDir) : syncGuideContent(sourceDir)
  const total = diff.added.length + diff.changed.length + diff.removed.length
  const lines = [
    ...diff.added.map((name) => `新增 ${name}`),
    ...diff.changed.map((name) => `內容不同 ${name}`),
    ...diff.removed.map((name) => `前端已沒有 ${name}`),
  ]
  if (check) {
    if (total) {
      console.error(`後端的手冊內容和前端不一致（${total} 個檔案），請執行 node scripts/syncGuideContent.js：\n${lines.join('\n')}`)
      process.exit(1)
    }
    console.log('後端的手冊內容和前端一致。')
    return
  }
  console.log(total ? `已同步 ${total} 個檔案：\n${lines.join('\n')}` : '已經一致，沒有變更。')
}

if (require.main === module) main()

module.exports = { findSourceDir, diffGuideContent, syncGuideContent, TARGET_DIR }
