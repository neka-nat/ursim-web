import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { maxDelta } from '../src/sim/kinematics'
import { Simulator } from '../src/sim/simulator'
import { compile, ScriptError } from '../src/sim/parser'

function program(source:string) {
  const s=new Simulator()
  s.setProgram('def test():\n  '+source.split('\n').join('\n  ')+'\nend\n','check.script')
  return s
}

for(const name of ['joints','linear','io']){
  test('example '+name+' returns to its original position',()=>{
    const s=new Simulator(),start=[...s.q]
    s.setProgram(readFileSync(new URL('../examples/'+name+'.script',import.meta.url),'utf8'),name+'.script')
    s.play()
    let moved=false,closed=false
    for(let k=0;k<500&&s.status==='running';k++){
      s.tick(.025)
      if(maxDelta(start,s.q)>.01)moved=true
      if(s.outputs[0])closed=true
    }
    assert.equal(s.status,'finished',s.error)
    assert.ok(name==='io'?closed:moved)
    assert.ok(maxDelta(s.q,start)<1e-6)
    assert.equal(s.outputs[0],false)
  })
}

test('entering and closing a simulator session preserves browser configuration, workpieces and stopped state',()=>{
  const s=new Simulator()
  s.beginJog('joint',0,1)
  s.tick(.5)
  s.endJog()
  s.toggleIO(true,4)
  s.toggleIO(false,5)
  s.setSpeed(46)
  s.gripper=false
  s.tcp=[0,0,0,0,0,0]
  const pose=[...s.q],before=s.pieces
  s.setRemote(true)
  assert.equal(s.gripper,true)
  assert.equal(s.outputs[4],false)
  assert.notEqual(s.pieces,before)
  s.remoteLoading=true
  assert.equal(s.busy,true)
  s.setRemote(false)
  assert.equal(s.ready,true)
  assert.equal(s.speed,46)
  assert.deepEqual(s.q,pose)
  assert.equal(s.outputs[4],true)
  assert.equal(s.inputs[5],true)
  assert.equal(s.gripper,false)
  assert.equal(s.pieces,before)
})

test('a reported protective or emergency stop takes precedence over the controller RUNNING mode',()=>{
  const s=new Simulator()
  let requests=0
  s.onRemoteRun=()=>{requests++}
  s.setRemote(true)
  const send=(safety:number)=>s.feedback({
    safety,mode:7,q:s.q,tcp:s.pose,offset:s.tcp,outputs:0,inputs:0,
    running:false,paused:false,speed:1
  })
  for(const [safety,state] of [[3,'protective'],[6,'estop'],[7,'estop'],[5,'blocked'],[9,'blocked'],[99,'blocked']] as const) {
    send(safety)
    assert.equal(s.power,state)
    s.play()
    assert.equal(requests,0)
  }
  send(2)
  assert.equal(s.remoteReduced,true)
  send(1)
  assert.equal(s.remoteReduced,false)
  assert.equal(requests,0)
  s.play()
  assert.equal(requests,1)
})

test('invalid argument names, shapes and duplicates stop the whole file before motion',()=>{
  for(const command of [
    'movej(q,vel=1)', 'movej(q,0.8,a=1.5)', 'movel(pose=[1,2])', 'speedl(q)',
    'sleep(1,2)', 'set_standard_digital_out(b=True)', 'set_tcp(p[0,0,0,0,0,0],bad=1)',
    'get_actual_joint_positions(1)', 'sync(wait=1)', 'is_within_safety_limits(q)',
    'movec(pose_via=q)', 'bad(q)'
  ]) {
    const s=program('set_standard_digital_out(1, True)\n'+command)
    s.play()
    assert.equal(s.status,'error',command)
    assert.equal(s.line,3,command)
    assert.equal(s.outputs[1],false)
  }
  assert.throws(()=>compile('def fn(a, a):\n  return a\nend'),ScriptError)
})

test('one step executes exactly one simple instruction, including array updates and motion',()=>{
  const s=program('x = 1\nx = x + 1\nq = get_actual_joint_positions()\nq[0] = 0.1\nmovej(q, t=0.2)\nx = x + 8')
  const step=()=>{s.play(true);for(let n=0;n<10&&s.status==='running';n++)s.tick(.1)}
  step()
  assert.equal(s.variables.get('x'),1)
  assert.equal(s.line,3)
  step()
  assert.equal(s.variables.get('x'),2)
  assert.equal(s.variables.has('q'),false)
  step()
  assert.deepEqual(s.variables.get('q'),s.q)
  step()
  assert.notDeepEqual(s.variables.get('q'),s.q)
  assert.equal(s.q[0],0)
  step()
  assert.equal(s.q[0],.1)
  assert.equal(s.status,'paused')
  assert.equal(s.variables.get('x'),2)
  step()
  assert.equal(s.variables.get('x'),10)
  assert.equal(s.status,'finished')
})

test('step from a pause in a trajectory stops before the next statement',()=>{
  const s=program('movej([0.2,-1,0,-1,0,0],t=1)\nsleep(1)\nx=2')
  s.play()
  s.tick(.2)
  s.pause()
  s.play(true)
  s.tick(.95)
  assert.equal(s.elapsed,1)
  assert.equal(s.status,'paused')
  assert.equal(s.line,3)
  s.play()
  s.tick(1.5)
  assert.equal(s.variables.get('x'),2)
})

test('named arguments and a blocking popup',()=>{
  const s=program('set_standard_digital_out(n=2,b=True)\npopup(s="OK?",blocking=True)\ntextmsg(s1="Done",s2=2)')
  s.play()
  s.tick(.1)
  assert.equal(s.outputs[2],true)
  assert.equal(s.popup,'OK?')
  assert.equal(s.status,'paused')
  s.play()
  s.tick(.1)
  assert.equal(s.popup,'')
  assert.ok(s.logs.some(l=>l.message==='Done 2'))
})

test('speedj and speedl ramp up before integrating constant speeds',()=>{
  const j=program('speedj([0.5,0,0,0,0,0],1,t=1)')
  j.play()
  j.tick(.25)
  assert.equal(j.q[0],.03125)
  j.tick(.75)
  assert.equal(j.q[0],.375)
  const l=program('speedl([0,0,0.04,0,0,0],0.08,t=1)')
  const z=l.pose[2]
  l.play()
  for(let k=0;k<10;k++)l.tick(.1)
  assert.ok(Math.abs(l.pose[2]-z-.03)<1e-7)
})

test('circular interpolation visits the via point and is independent of step size',()=>{
  const src='s=get_actual_tcp_pose()\nv=pose_add(s,p[0.02,0,0.02,0,0,0])\ne=pose_add(s,p[0,0,0.04,0,0,0])\nmovec(v,e,a=0.1,v=0.1,mode=0)'
  const s=program(src),fast=program(src)
  const start=s.pose
  const half=Math.sqrt(Math.PI*.02/.1)
  s.play()
  s.tick(half)
  assert.ok(Math.abs(s.pose[0]-start[0]-.02)<1e-8)
  assert.ok(Math.abs(s.pose[2]-start[2]-.02)<1e-8)
  s.tick(half+.01)
  fast.play()
  fast.tick(2)
  assert.ok(Math.abs(s.pose[2]-start[2]-.04)<1e-8)
  assert.deepEqual(fast.q,s.q)
})

test('simulated input allows synchronization in a loop and blur cannot resume it',()=>{
  const s=program('while not get_standard_digital_in(0):\n  sync()\nend\nset_standard_digital_out(7,True)')
  s.play();s.tick(.05)
  assert.equal(s.outputs[7],false)
  s.interrupt()
  s.toggleIO(false,0)
  s.tick(.1)
  assert.equal(s.status,'paused')
  assert.equal(s.outputs[7],false)
  s.play();s.tick(.05)
  assert.equal(s.outputs[7],true)
})
