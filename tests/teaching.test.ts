import assert from 'node:assert/strict'
import test from 'node:test'
import { Simulator } from '../src/sim/simulator'
import { DEG, maxDelta } from '../src/sim/kinematics'
import { appendLine, editable, instruction, motionText, rateScale, teach } from '../src/sim/teaching'

test('teaching both motion types, editing rates and playing saved code',()=>{
  const sim=new Simulator()
  sim.setProgram('def training():\nend\n','training.script','taught')
  sim.q[0]=.15
  teach(sim,'movej')
  sim.q[0]=.2
  teach(sim,'movel')
  const lines=sim.source.split('\n')
  const joint=editable(lines[1])
  const linear=editable(lines[2])
  assert.ok(joint?.kind==='movej')
  assert.ok(linear?.kind==='movel')
  const changed=instruction({...joint,speed:30/rateScale('movej')})
  assert.equal(30/rateScale('movej'),30*DEG)
  assert.equal(linear.speed*rateScale(linear.kind),250)
  assert.ok(changed.startsWith('  movej([0.15,'))
  lines[1]=changed
  lines[2]=instruction({...linear,accel:600/rateScale('movel')})
  assert.ok(lines[2].endsWith('a=0.6, v=0.25)'))
  const reloaded=new Simulator()
  reloaded.setProgram(lines.join('\n'),sim.name)
  reloaded.play()
  for(let k=0;k<600&&reloaded.busy;k++)reloaded.tick(.025)
  assert.equal(reloaded.status,'finished',reloaded.error)
  assert.ok(maxDelta(reloaded.q,sim.q)<1e-5)
})

test('editing static commands preserves user indentation, comments and parameter semantics',()=>{
  const s=new Simulator()
  for(const kind of ['movej','movel'] as const){
    const source='\t'+motionText(s,kind)+'  # next position'
    const node=editable(source)
    assert.ok(node)
    assert.equal(instruction(node),source)
  }
  const src=appendLine('','set_standard_digital_out(0, True)')
  const node=editable(src.split('\n')[1])
  assert.ok(node?.kind==='output')
  assert.equal(instruction({...node,channel:4,value:false}),'  set_standard_digital_out(4, False)')
  const wait=editable('    sleep(1.5) # settle')
  assert.ok(wait?.kind==='wait')
  assert.equal(instruction({...wait,seconds:.25}),'    sleep(0.25) # settle')
  const step=editable('movel(approach, v=.25, a=2)')
  assert.ok(step?.kind==='movel')
  assert.equal(instruction(step),'movel(approach, a=2, v=0.25)')
})

test('forms do not overwrite dynamic commands or unrelated text',()=>{
  for(const line of ['# sleep(3)','sleep(unknown)','movej(q,t=1)','movej(q, a=1, a=2)',
    'movel(p[0,1,2])','movej(get_actual_joint_positions())','movel(p, r=0.2)',
    'set_standard_digital_out(0, not state)','textmsg("set_standard_digital_out(0, True)")']){
    assert.equal(editable(line),null,line)
  }
})

test('editor keeps a running program immutable and resets stale execution state after changes',()=>{
  const s=new Simulator()
  s.setProgram('sleep(0.2)','one.script')
  s.play()
  s.tick(.05)
  s.editSource('sleep(0.1)')
  assert.equal(s.source,'sleep(0.2)')
  s.tick(.2)
  assert.equal(s.status,'finished')
  s.editSource('sleep(0.1)')
  assert.equal(s.status,'stopped')
  assert.equal(s.elapsed,0)
  assert.equal(s.line,0)
  assert.equal(s.source,'sleep(0.1)')
})
