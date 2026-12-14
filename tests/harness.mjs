import { strict as assert } from 'node:assert'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { setTimeout as sleep } from 'node:timers/promises'
import { chromium } from 'playwright'

export async function until(test, label, timeout=15000) {
  const end=Date.now()+timeout
  while(!await test()){
    if(Date.now()>end) throw Error('Timeout: '+label)
    await sleep(80)
  }
}

export async function exercise(name, callback, size={width:1366,height:820}){
  await mkdir('.internal/test-results',{recursive:true})
  const server=spawn(process.execPath,['server/start.mjs'],{
    stdio:['ignore','pipe','inherit'],env:{...process.env,PORT:'0'}
  })
  const result=once(server,'exit')
  const errors=[]
  let base,browser,page
  const lines=createInterface({input:server.stdout})
  lines.on('line',s=>{if(s.startsWith('URSim Web  http'))base=s.split('  ')[1]})
  const snap=async(s)=>page.screenshot({path:'.internal/test-results/'+name+'-'+s+'.png',timeout:20000})
  try{
    await until(()=>base||server.exitCode!==null, 'start local server')
    assert.ok(base)
    browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
    page=await browser.newPage({viewport:size})
    page.setDefaultTimeout(14000)
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',msg=>{
      if(msg.type()==='error'||msg.text().includes('Too many active WebGL'))errors.push(msg.text())
    })
    page.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(base))errors.push('External request '+r.url())})
    page.on('response',r=>{if(r.status()>=400)errors.push(r.url()+' '+r.status())})
    const by=id=>page.getByTestId(id)
    const button=(name,scope=page)=>scope.getByRole('button',{name,exact:true})
    const upload=(name,source)=>by('file').setInputFiles({name,mimeType:'text/plain',buffer:Buffer.from(source)})
    const ready=(attrs='')=>page.locator('[data-ready="1"]'+attrs).waitFor({timeout:30000})
    const status=(value,timeout=15000)=>page.locator('[data-status="'+value+'"]').waitFor({timeout})
    await page.goto(base)
    await ready('[data-env="factory"][data-model="UR5e"]')
    assert.equal(await page.locator('.viewport').evaluate(c=>!!c.getContext('webgl2')),true)
    await callback({page,by,button,ready,status,upload,snap,base})
    assert.deepEqual(errors,[])
  }catch(error){
    if(page&&!page.isClosed())await snap('failure').catch(()=>{})
    if(errors.length)console.error(errors.join('\n'))
    throw error
  }finally{
    await browser?.close()
    server.kill('SIGTERM')
    await result
  }
}
