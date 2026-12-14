/**
 * Integration check for a new, disposable URSim e-Series (5.25.2) instance.
 * All pendant interactions are inside our loopback-only test server. Coordinates
 * are specific to the stock English desktop in the tested Docker image.
 */
import { strict as assert } from 'node:assert'
import { promisify } from 'node:util'
import { execFile } from 'node:child_process'
import { exercise, until } from './harness.mjs'
import { forward, fromPose, maxDelta, robotIds } from '../src/sim/kinematics.ts'

const docker=promisify(execFile)
const [model='UR5e',env='factory',scenario='normal']=process.argv.slice(2)
const extended=scenario==='extended'
assert.ok(robotIds.includes(model))
assert.ok(['factory','warehouse'].includes(env))
let token
await exercise('ursim-'+model,async({page,by,upload,snap,button,ready})=>{
  let frame
  const history=[],faults=[]
  if(env==='warehouse'){
    await by('environment').click()
    await page.locator('.source-select button').last().click()
    await ready('[data-env=warehouse]')
  }
  if(model!=='UR5e'){
    await by('model').click()
    await page.locator('.source-select button').filter({hasText:model}).click()
    await ready('[data-model='+model+']')
  }
  page.on('websocket',ws=>{
    if(!ws.url().endsWith('/control'))return
    ws.on('framereceived',({payload})=>{
      const msg=JSON.parse(payload)
      if(msg.type==='feedback'){frame=msg.frame;history.push(frame)}
      if(msg.type==='vnc')token=msg.id
      if(['failed','error'].includes(msg.type))faults.push(msg.message)
    })
  })
  await by('backend').click()
  await by('launch-official').click()
  await until(()=>frame||faults.length,'RTDE session',90000)
  assert.deepEqual(faults,[])
  assert.match(token,/^[0-9a-f-]{36}$/)
  const discrepancy=f=>maxDelta(forward(model,f.q,f.offset).elements,fromPose(f.tcp).elements)
  console.log(model,env,'FK vs RTDE',discrepancy(frame))
  assert.ok(discrepancy(frame)<1e-5,'URSim must be the selected model')
  const {stdout}=await docker('docker',['inspect','--format','{{.HostConfig.NetworkMode}} {{len .HostConfig.Binds}} {{len .HostConfig.PortBindings}}','ursim-web-'+token])
  assert.equal(stdout.trim(),'none 0 0')
  const display=page.locator('.native-vnc canvas')
  await display.waitFor({timeout:45000})
  await until(()=>display.evaluate(c=>c.width===1280&&c.height===800),'VNC desktop')
  const touch=async(x,y,ms=100)=>{
    const r=await display.boundingBox()
    await page.mouse.move(r.x+x*r.width/1280,r.y+y*r.height/800)
    await page.mouse.down()
    await page.waitForTimeout(ms)
    await page.mouse.up()
    await page.waitForTimeout(640)
  }
  // Wait for the first-run safety confirmation on this fresh simulator.
  await page.waitForTimeout(10500)
  assert.equal(frame.mode,3)
  await snap('power-off')
  await touch(640,701)
  await page.waitForTimeout(1500)
  await touch(32,768)
  await touch(539,333)
  await until(()=>frame.mode===5,'simulated power on',10000)
  await page.waitForTimeout(950)
  await touch(539,333)
  await until(()=>frame.mode===7,'simulated brake release',13000)
  await page.waitForTimeout(1150)
  await touch(164,659)
  await touch(224,28)
  await page.waitForTimeout(700)
  await snap('move')
  const before=frame
  await touch(1242,359,725)
  await until(()=>!frame.running&&frame.q[0]>before.q[0]+.01,'Base + jog')
  assert.ok(frame.tcp.some((v,i)=>i<3&&Math.abs(v-before.tcp[i])>.003))
  console.log('PolyScope jog OK, delta =',frame.q[0]-before.q[0])
  const demo=async()=>{
    history.length=0
    await by('open-script').click()
    if(extended){
      await page.getByText('サンプル',{exact:true}).click()
      await page.getByText('3 個の積み上げ',{exact:true}).click()
    }
    await by('script-run').click()
    await by('open-script').click()
    await until(()=>history.some(f=>f.running),'program started')
    await until(()=>!frame.running && !frame.paused && history.some(f=>f.outputs&1),'transfer DO0',extended?90000:45000)
    assert.equal(frame.safety,1)
    assert.equal(frame.outputs&1,0)
    const peak=Math.max(...history.map(discrepancy))
    console.log('Peak matrix element difference over full run:',peak)
    assert.ok(peak<1e-5)
    await by('task-done').waitFor({timeout:16000})
    if(extended)assert.match(await by('task-done').textContent(),/3 \/ 3/)
    await snap('transfer')
    console.log('URSim pick and place OK, frames =',history.length)
  }
  await demo()
  const initial=frame.q[0]
  const script=[
    'def trial():',
    '  q = get_actual_joint_positions()',
    '  q[0] = q[0] + 0.12',
    '  movej(q, a=1.0, v=0.6)',
    '  set_standard_digital_out(2, True)',
    '  sleep(0.6)',
    '  set_standard_digital_out(2, False)',
    'end',''
  ].join('\n')
  await upload('trial.script',script)
  await page.locator('.script-editor').waitFor()
  assert.equal(frame.q[0],initial)
  history.length=0
  await by('script-run').click()
  await until(()=>history.some(f=>f.outputs&4)&&!frame.running,'uploaded movej + DO2 pulse')
  assert.ok(Math.abs(frame.q[0]-initial-.12)<1e-4)
  assert.equal(frame.outputs&4,0)
  for(const [i,value] of (await page.locator('.tcp-values span').allTextContents()).entries()){
    assert.ok(Math.abs(Number(value.slice(1))-frame.tcp[i]*1000)<.1)
  }
  assert.deepEqual(faults,[])
  console.log('URSim upload and RTDE OK')
  const stoppable='set_standard_digital_out(3, not get_standard_digital_out(3))\nsleep(45)\n'
  await upload('stop.script',stoppable)
  await until(async()=>await page.locator('textarea').inputValue()===stoppable,'loose statements')
  await by('script-run').click()
  await until(()=>frame.running&&(frame.outputs&8),'script wrapper')
  await page.waitForTimeout(600)
  await by('script-run').click()
  await until(()=>frame.paused,'dashboard pause',5000)
  await page.waitForTimeout(650)
  await by('script-run').click()
  await until(()=>frame.running,'dashboard resume',6500)
  await page.waitForTimeout(650)
  assert.equal(frame.outputs&8,8,'resume must not restart the program')
  await by('stop-all').click()
  await until(()=>!frame.running&&!frame.paused,'dashboard stop')
  assert.deepEqual(faults,[])
  await by('open-script').click()
  await touch(95,29)
  await snap('program')
  if(extended) {
    await upload('cancel.script','sleep(1)\nset_standard_digital_out(6, True)\nsleep(10)\n')
    await page.locator('.script-editor').waitFor()
    // Press stop immediately after dispatch, before any program can run.
    await page.evaluate(()=>{
      document.querySelector('[data-testid=script-run]').click()
      document.querySelector('[data-testid=stop-all]').click()
    })
    await page.waitForTimeout(3000)
    assert.equal(frame.running,false)
    assert.equal(frame.outputs&64,0)
    assert.equal(await by('script-run').isEnabled(),true)
    console.log('Cancellation during load OK')
    await by('script-run').click()
    await until(()=>frame.running&&(frame.outputs&64),'run before disconnect')
    await page.goto('about:blank')
    await until(async()=>{
      const left=await docker('docker',['ps','--filter','label=com.ursim-web.session='+token,'--format','{{.ID}}'])
      return !left.stdout.trim()
    },'close browser session',17000)
    console.log('Browser disconnect while running terminated URSim')
    return
  }
  await by('backend').click()
  await page.locator('.runtime-options button').first().click()
  await by('end-official').click()
  await by('tab-move').waitFor()
  assert.equal(await button('ロボットを配置').isEnabled(),true)
},{width:1520,height:970})
assert.ok(token)
const check=await docker('docker',['ps','--filter','label=com.ursim-web.session='+token,'--format','{{.ID}}'])
assert.equal(check.stdout.trim(),'')
console.log('URSim shutdown OK')
