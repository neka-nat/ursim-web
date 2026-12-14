import assert from 'node:assert/strict'
import test from 'node:test'
import { compile, ScriptError } from '../src/sim/parser'
import { maxDelta, robotIds, initialQ, GRIPPER } from '../src/sim/kinematics'
import { Simulator } from '../src/sim/simulator'
import { canPlace } from '../src/sim/task'

function finish(s:Simulator,max=3600) {
  for(let i=0;i<max&&s.status==='running';i++) s.tick(1/60)
  assert.equal(s.status,'finished',s.error||s.status)
}
for (const model of robotIds) for(const env of ['factory','warehouse'] as const) {
  test(model+' • '+env+' • run URScript, grasp, transport and release',()=>{
    const s=new Simulator()
    s.setModel(model,env)
    s.play()
    let held=false
    for(let i=0;i<1200&&s.status==='running';i++) {
      s.tick(1/60)
      held=held||s.pieces.attached
    }
    assert.equal(s.status,'finished',s.error)
    assert.ok(held)
    assert.equal(s.pieces.delivered,1)
    assert.equal(s.outputs[0],false)
    assert.ok(maxDelta(s.q,initialQ(model))<2e-6)
    assert.deepEqual(s.tcp,GRIPPER)
  })
}

for (const model of robotIds) for(const env of ['factory','warehouse'] as const) {
  test(model+' • '+env+' • pick three individual parts and stack them',()=>{
    const s=new Simulator()
    s.setModel(model,env)
    s.demo(true)
    assert.ok(s.canTransfer)
    s.play()
    finish(s)
    assert.equal(s.pieces.delivered,3)
    const items=s.pieces.items
    for(const [i,p] of items.entries()){
      assert.ok(Math.abs(p.center.z-p.cell.to.z-i*p.cell.height)<1e-7)
      assert.ok(!p.attached && !p.falling)
    }
    s.resetTask()
    assert.equal(s.pieces.delivered,0)
    assert.equal(s.pieces.items[2].center.y,items[2].cell.from.y+items[2].cell.step*2)
  })
}

test('workcell coordinates account for a rotated, translated mount',()=>{
  const s=new Simulator()
  const base={x:.042,y:.02,yaw:30}
  assert.ok(canPlace(s.model,s.env,base))
  s.commitBase(base)
  s.play()
  finish(s)
  assert.equal(s.pieces.delivered,1)
})

test('a program may use functions, globals, poses, index assignment, conditionals, loops and digital IO',()=>{
  const s=new Simulator()
  const start=[...s.pose]
  s.setProgram(`def test():
  def delta(x):
    return x*0.01
  end
  p = get_actual_tcp_pose()
  global i = 0
  while i < 3:
    i = i + 1
    if i == 2:
      continue
    elif i == 3:
      p[2] = p[2] + delta(i)
    else:
      textmsg("first")
    end
  end
  q = get_inverse_kin(p, qnear=get_actual_joint_positions())
  movej(q, t=1.0)
  q[0] = 0
  movel(pose_trans(get_actual_tcp_pose(),
    p[0, 0, 0.01, 0, 0, 0]), a=1.2, v=0.25)
  set_standard_digital_out(4, True)
  set_tool_digital_out(1, get_standard_digital_out(4))
end`,'test.script')
  s.play(); finish(s)
  assert.equal(s.variables.get('i'),3)
  assert.ok(Math.abs(s.pose[2]-start[2]-.02)<1e-6)
  assert.ok(s.outputs[4]&&s.outputs[17])
  assert.ok(s.logs.some(x=>x.message==='first'))
})

test('line errors, unsupported constructs, untrusted source and unbounded loops',()=>{
  for(const bad of ['window.alert("bad")','movej([0,0,0])\nread_input_register(2)','def missing_end():\n sleep(1)','socket_open("example.org",80)','movej([0,)']) {
    assert.throws(()=>compile(bad),ScriptError)
  }
  const s=new Simulator()
  s.setProgram('sleep(0.1)\nmovej([0, 1])','error.script')
  s.play();s.tick(.25)
  assert.equal(s.status,'error')
  assert.equal(s.line,2)
  assert.match(s.error,/6 個/)
  s.setProgram('while True:\n  i=1\nend','infinite.script')
  s.play();s.tick(.05)
  assert.equal(s.status,'running')
  s.stop()
  assert.equal(s.status,'stopped')
})

test('motion only on command, pause, resume, stop, manual control and emergency latch',()=>{
  const s=new Simulator()
  const q=[...s.q]
  s.tick(1)
  assert.deepEqual(s.q,q)
  s.beginJog('joint',1,-1)
  s.tick(.1)
  assert.ok(s.q[1]<q[1])
  s.endJog()
  const jog=[...s.q]
  s.tick(1)
  assert.deepEqual(s.q,jog)
  s.setProgram('movej([0, -1, 0, -1.5, 0, 0], t=3)','move.script')
  s.play()
  s.tick(.4)
  s.pause()
  const paused=[...s.q]
  s.tick(1)
  assert.deepEqual(s.q,paused)
  s.play()
  s.tick(.4)
  assert.notDeepEqual(s.q,paused)
  s.emergency()
  const stopped=[...s.q]
  s.play()
  s.beginJog('joint',0,1)
  s.tick(1)
  assert.deepEqual(s.q,stopped)
  assert.equal(s.power,'estop')
  s.emergency()
  assert.equal(s.power,'off')
  s.setPower('idle')
  s.setPower('normal')
  s.tick(1)
  assert.deepEqual(s.q,stopped)
  assert.equal(s.status,'stopped')
})

test('all six Cartesian controls jog in Base and Tool frames',()=>{
  for(const frame of ['Base','Tool'] as const) for(let axis=0;axis<6;axis++) {
    const s=new Simulator()
    const initial=s.pose
    s.frame=frame
    s.beginJog('tcp',axis,1)
    for(let j=0;j<10;j++)s.tick(1/60)
    s.endJog()
    assert.ok(maxDelta(s.pose,initial)>.001)
    if(axis>=3) assert.ok(maxDelta(s.pose.slice(0,3),initial)<1e-7)
  }
})

test('script motion errors never teleport to unreachable positions',()=>{
  const s=new Simulator()
  const before=[...s.q]
  s.setProgram('movel(p[8,0,1,0,0,0])','bad.script')
  s.play();s.tick(.02)
  assert.equal(s.status,'error')
  assert.deepEqual(s.q,before)
})
