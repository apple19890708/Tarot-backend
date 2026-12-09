// 所有 src/ 與 scripts/ 的程式都要能編譯（2026-12-09：server.js 的一行正規表示式寫壞，
// 但沒有測試載入 server.js，npm test 全綠、伺服器卻啟動不了）。只編譯不執行，不會連資料庫或啟動伺服器。
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')
const vm = require('vm')
const { wrap } = require('module')

const ROOT = path.resolve(__dirname, '..')

function listJs(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : listJs(full)
    return entry.name.endsWith('.js') ? [full] : []
  })
}

test('src/ 與 scripts/ 的每個 .js 都能編譯（含 server.js）', () => {
  const files = [...listJs(path.join(ROOT, 'src')), ...listJs(path.join(ROOT, 'scripts'))]
  assert.ok(files.some((file) => file.endsWith(path.join('src', 'server.js'))))
  const broken = []
  for (const file of files) {
    const code = fs.readFileSync(file, 'utf8').replace(/^#!.*/, '')
    try {
      new vm.Script(wrap(code), { filename: file })
    } catch (error) {
      broken.push(`${path.relative(ROOT, file)}：${error.message}`)
    }
  }
  assert.deepEqual(broken, [])
})
