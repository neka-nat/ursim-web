import { chromium } from 'playwright'
import { strict as assert } from 'node:assert'
import { mkdir } from 'node:fs/promises'

const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
const page=await browser.newPage({viewport:{width:1440,height:900},offline:true})
page.setDefaultTimeout(25000)
const by=id=>page.getByTestId(id)
const errors=[]
page.on('pageerror',error=>errors.push(error.message))
page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())})
page.on('request',r=>{if(!r.isNavigationRequest()&&!/^(blob|data):/.test(r.url()))errors.push(r.url())})
await mkdir('.internal/test-results',{recursive:true})
try{
  await page.goto(new URL('../release/URSim-Web.html',import.meta.url).href)
  await page.locator('[data-ready="1"]').waitFor()
  await page.screenshot({path:'.internal/test-results/offline-start.png'})
  await by('backend').click()
  assert.ok(await by('launch-official').isDisabled())
  await page.keyboard.press('Escape')
  await by('environment').click()
  await page.locator('.source-select button').last().click()
  await page.locator('[data-env=warehouse][data-ready="1"]').waitFor()
  await by('model').click()
  await page.locator('.source-select button').filter({hasText:'UR3e'}).click()
  await page.locator('[data-model=UR3e][data-ready="1"]').waitFor()
  await by('open-script').click()
  await page.getByText('サンプル',{exact:true}).click()
  await page.getByText('3 個の積み上げ',{exact:true}).click()
  assert.ok((await page.locator('textarea').inputValue()).includes('stack_parts'))
  await by('script-run').click()
  await page.locator('[data-status=running]').waitFor()
  await by('open-script').click()
  await page.locator('[data-status=finished]').waitFor({timeout:170000})
  await by('task-done').waitFor()
  assert.match(await by('task-done').textContent(),/3 \/ 3/)
  await page.screenshot({path:'.internal/test-results/offline-stack.png'})
  await by('task-done').click()
  await by('file').setInputFiles('examples/joints.script')
  await page.locator('.script-editor').waitFor()
  await by('script-run').click()
  await page.locator('[data-status=finished]').waitFor({timeout:60000})
  assert.deepEqual(errors,[])
  console.log('Offline file URL, two embedded cells, 3-part stack, local script OK')
}catch(error){
  await page.screenshot({path:'.internal/test-results/offline-failure.png'}).catch(()=>{})
  console.error(errors)
  throw error
}finally{
  await browser.close()
}
