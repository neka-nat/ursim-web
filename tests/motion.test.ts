import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { forward, initialQ, GRIPPER, position, robotIds, maxDelta, inverse } from '../src/sim/kinematics'
import { layout, ORIGIN, transferProgram } from '../src/sim/task'
import { cartesianPath, jointPath, profile } from '../src/sim/motion'
import { compile } from '../src/sim/parser'

test('trapezoidal, triangular, and time-priority profiles',()=>{
  const path=profile(2,2,1)
  assert.equal(path.duration,2.5)
  assert.equal(path.progress(.5),.125)
  assert.equal(path.progress(2),.875)
  assert.equal(profile(.5,2,4).duration,1)
  assert.equal(profile(3,1,1,5).progress(2.5),.5)
  assert.throws(()=>profile(1,0,0))
})

for (const model of robotIds) {
  for (const env of ['factory','warehouse'] as const) {
    test(model+' • '+env+' • reachable pick and drop, consistent linear interpolation',()=>{
      const program=transferProgram(model,env,ORIGIN)
      assert.ok(program.reachable)
      assert.deepEqual(compile(program.source).warnings,[])
      const {from,to} = layout(model,env)
      const s={model,q:initialQ(model),tcp:GRIPPER}
      for (const p of [from,to]){
        const end=forward(model,initialQ(model),GRIPPER).setPosition(p)
        const start=end.clone().setPosition(p.clone().add(new Vector3(0,0,model==='UR3e'?.055:.11)))
        const solution=inverse(model,start,s.q,s.tcp)!
        const move=jointPath(s,solution,1.5,1.05,1.8)
        s.q=move.sample(1.8,s.q)
        assert.ok(maxDelta(solution,s.q)<1e-8)
        const line=cartesianPath(s,end)
        for(let i=0;i<=50;i++) {
          s.q=line.sample(i*line.duration/50,s.q)
          const v=position(forward(model,s.q,s.tcp))
          assert.ok(Math.hypot(v.x-p.x,v.y-p.y)<1e-7)
          if(i===50)assert.ok(v.distanceTo(p)<1e-7)
        }
      }
    })
  }
}
