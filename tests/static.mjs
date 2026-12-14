import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { join, resolve, sep } from 'node:path'
import { chromium } from 'playwright'
import { preview } from 'vite'

// Accept Vercel's local Build Output API directory as well as the Vite build.
const dir = resolve(process.argv[2] || 'dist-static')
const files = (await readdir(dir, { recursive: true })).map(path => path.split(sep).join('/'))
for (const name of ['index.html', 'licenses/ur-description.txt', 'licenses/third-party.txt',
  'env/machine_shop_02.hdr', 'env/empty_warehouse_01.hdr',
  ...['ur3e', 'ur5e', 'ur10e', 'ur16e'].map(id => 'robots/' + id + '.glb')]) {
  assert.ok(files.includes(name), 'Missing ' + name)
}
assert.deepEqual(await readFile(join(dir, 'licenses/ursim-web.txt')), await readFile('LICENSE'))
for (const name of files) {
  assert.doesNotMatch(name, /(^|[/\\])(\.internal|\.vercel|server|test-results|release|tests|scripts|node_modules)([/\\]|$)|\.(py|map|zip)$/i)
  if (!name.endsWith('.js')) continue
  const contents = await readFile(join(dir, name), 'utf8')
  assert.doesNotMatch(contents, /\/__ursim\/|new WebSocket\b|@novnc\/novnc/, 'Local bridge in ' + name)
}

const server = await preview({
  mode: 'static',
  appType: 'mpa',
  build: { outDir: dir },
  preview: { host: '127.0.0.1', port: 0, open: false }
})
let browser
try {
  assert.ok(!server.config.plugins.some(plugin => plugin.name === 'ursim-local'))
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port
  browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 1240, height: 800 } })
  const by = id => page.getByTestId(id)
  const errors = []
  const requests = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
  page.on('websocket', socket => errors.push('Unexpected WebSocket ' + socket.url()))
  page.on('response', response => { if (response.status() >= 400) errors.push(response.url()) })
  page.on('request', req => {
    if (/^(blob|data):/.test(req.url())) return
    requests.push(req.url())
    if (req.method() !== 'GET' || new URL(req.url()).origin !== origin) errors.push(req.url())
  })

  await page.goto(origin)
  await page.locator('[data-ready="1"][data-model="UR5e"]').waitFor()
  await by('backend').click()
  assert.ok(await by('launch-official').isDisabled())
  assert.match(await by('launch-official').innerText(), /ローカル専用/)
  await page.keyboard.press('Escape')
  await by('environment').click()
  await page.locator('.source-select button').last().click()
  await page.locator('[data-ready="1"][data-env="warehouse"]').waitFor()
  await by('model').click()
  await page.locator('.source-select button').filter({ hasText: 'UR3e' }).click()
  await page.locator('[data-ready="1"][data-model="UR3e"]').waitFor()
  console.log('Static models, environments and browser-only controls OK')

  const before = requests.length
  await by('file').setInputFiles({
    name: 'test.script', mimeType: 'text/plain',
    buffer: Buffer.from('q = get_actual_joint_positions()\nq[0] = q[0] + 0.1\nmovej(q)\n')
  })
  await page.locator('.editor-check.ok').waitFor()
  assert.equal(await page.locator('.app').getAttribute('data-status'), 'stopped')
  await by('script-run').click()
  await page.locator('[data-status=finished]').waitFor({ timeout: 45000 })
  await by('open-script').click()
  const angle = Number(await page.locator('.joint-value').first().innerText())
  assert.ok(Math.abs(angle - 18 / Math.PI) < 0.01)
  assert.deepEqual(requests.slice(before), [], 'Running a file should stay in the browser')
  assert.deepEqual(errors, [])
  console.log('URScript executed in browser, no uploads or WebSockets')
} finally {
  await browser?.close()
  await server.close()
}
