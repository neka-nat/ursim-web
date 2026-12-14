import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { forward, fromPose, GRIPPER, HOME, inRange, inverse, limit, maxDelta, models, robotIds, TAU, toPose, ZERO } from '../src/sim/kinematics'

for (const id of robotIds) {
  test(id + ' • controller zero pose and singular home', () => {
    const { d1, a2, a3, d4, d5, d6 } = models[id]
    const zero = forward(id, ZERO)
    assert.ok(maxDelta(toPose(zero), [a2 + a3, -d4 - d6, d1 - d5, Math.PI/2, 0, 0]) < 1e-9)
    const home = forward(id, HOME, GRIPPER)
    const q = inverse(id, home, HOME, GRIPPER)
    assert.ok(q && maxDelta(q, HOME) < 1e-6)
    assert.equal(inverse(id, home.clone().setPosition(new Vector3(4,0,1)), HOME), null)
  })

  test(id + ' • forward/inverse with turns, tool offsets and rotations', () => {
    let seed = 6
    const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 2**32)
    for (let j = 0; j < 500; j++) {
      const q = ZERO.map((_,i) => (random()*2-1) * Math.min(TAU*2, limit(id,i)))
      const tcp = [0.014,0.023,0.175,0.23,-0.1,0.54]
      const pose = forward(id, q, tcp)
      assert.ok(maxDelta(fromPose(toPose(pose)).elements, pose.elements) < 1e-8)
      const solution = inverse(id, pose, q, tcp)
      assert.ok(solution && inRange(id, solution))
      assert.ok(maxDelta(solution, q) < 1e-6, String([solution, q]))
      const next = inverse(id, pose, ZERO, tcp)
      assert.ok(next && maxDelta(forward(id, next, tcp).elements, pose.elements) < 1e-7)
    }
  })
}
