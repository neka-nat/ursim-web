import { Matrix4, Quaternion, Vector3 } from 'three'

export const DEG = Math.PI / 180
export const TAU = Math.PI * 2
export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
export const radians = (degrees: number[]) => degrees.map(n => n * DEG)
export const ZERO = [0, 0, 0, 0, 0, 0]
export const HOME = radians([0, -90, 0, -90, 0, 0])
export const LINKS = ['base', 'shoulder', 'upper_arm', 'forearm', 'wrist_1', 'wrist_2', 'wrist_3']
export const GRIPPER = [0, 0, 0.145, 0, 0, 0]

// Nominal DH parameters published by Universal Robots, in controller Base coordinates.
// Distances are metres, angles are radians, and TCP is relative to tool0.
export const models = {
  UR3e:  { reach: 500,  kg: 3,    d1: .15185, a2: -.24355, a3: -.2132,  d4: .13105, d5: .08535, d6: .0921,  max: [180,180,180,360,360,360] },
  UR5e:  { reach: 850,  kg: 5,    d1: .1625,  a2: -.425,   a3: -.3922,  d4: .1333,  d5: .0997,  d6: .0996,  max: [180,180,180,180,180,180] },
  UR10e: { reach: 1300, kg: 12.5, d1: .1807,  a2: -.6127,  a3: -.57155, d4: .17415, d5: .11985, d6: .11655, max: [120,120,180,180,180,180] },
  UR16e: { reach: 900,  kg: 16,   d1: .1807,  a2: -.4784,  a3: -.3600,  d4: .17415, d5: .11985, d6: .11655, max: [120,120,180,180,180,180] },
}
export type RobotId = keyof typeof models
export const robotIds = Object.keys(models) as RobotId[]
export const limit = (model: RobotId, axis: number) =>
  axis === 5 && model === 'UR3e' ? Infinity : axis === 2 ? Math.PI : TAU
export const inRange = (model: RobotId, q: number[]) =>
  q.length === 6 && q.every((v,i) => Number.isFinite(v) && Math.abs(v) <= limit(model, i) + 1e-9)
export const initialQ = (model: RobotId) =>
  model === 'UR3e' ? radians([0,-111,-78,-81,90,-90]) : radians([0,-109,-88,-73,90,-90])

const xRotation = (a: number) => new Matrix4().makeRotationX(a)
const zRotation = (a: number) => new Matrix4().makeRotationZ(a)
export const position = (m: Matrix4) => new Vector3().setFromMatrixPosition(m)
export const orientation = (m: Matrix4) => new Quaternion().setFromRotationMatrix(m).normalize()

/** Matrices at the six rotating joints, in the same frames as ur_description. */
export function frames(model: RobotId, q: number[]): Matrix4[] {
  const { d1, a2, a3, d4, d5, d6 } = models[model]
  const chain = [new Matrix4()]
  function joint(x: number, z: number, alpha: number, theta: number) {
    const parent = chain[chain.length - 1]
    const m = parent.clone().multiply(xRotation(alpha))
    m.multiply(new Matrix4().makeTranslation(x, 0, z)).multiply(zRotation(theta))
    chain.push(m)
  }
  joint(0, d1, 0, q[0])
  joint(0, 0, Math.PI/2, q[1])
  joint(a2, 0, 0, q[2])
  joint(a3, d4, 0, q[3])
  joint(0, d5, Math.PI/2, q[4])
  joint(0, d6, -Math.PI/2, q[5])
  return chain
}

export function fromPose(p: number[]) {
  const v = new Vector3(p[3], p[4], p[5])
  const theta = v.length()
  const m = theta < 1e-12 ? new Matrix4() : new Matrix4().makeRotationAxis(v.divideScalar(theta), theta)
  return m.setPosition(p[0], p[1], p[2])
}

export function toPose(m: Matrix4) {
  const q = orientation(m)
  const v = new Vector3(q.x, q.y, q.z)
  const theta = 2 * Math.atan2(v.length(), Math.abs(q.w))
  v.normalize().multiplyScalar(q.w < -1e-12 ? -theta : theta)
  return [...position(m).toArray(), ...v.toArray()]
}

export function forward(model: RobotId, q: number[], tcp = ZERO) {
  return frames(model, q)[6].multiply(fromPose(tcp))
}

export function interpolate(a: Matrix4, b: Matrix4, fraction: number) {
  const rot = orientation(a).slerp(orientation(b), fraction)
  return new Matrix4().makeRotationFromQuaternion(rot).setPosition(position(a).lerp(position(b), fraction))
}

function near(angle: number, seed: number, bound: number) {
  let n = angle + TAU * Math.round((seed - angle) / TAU)
  if (n > bound + 1e-9) n -= TAU
  if (n < -bound - 1e-9) n += TAU
  return n
}

/** Closed-form shoulder, wrist and elbow branches. Use the nearest legal turn.
 * At a wrist singularity, keep q6 from the seed to avoid arbitrary wrist flips. */
export function inverse(model: RobotId, target: Matrix4, seed: number[], tcp = ZERO): number[] | null {
  const { d1, a2, a3, d4, d5, d6 } = models[model]
  const tool = target.clone().multiply(fromPose(tcp).invert())
  const wrist = new Vector3(0, 0, -d6).applyMatrix4(tool)
  const r = Math.hypot(wrist.x, wrist.y)
  if (r < d4 - 1e-9) return null
  const bearing = Math.atan2(wrist.y, wrist.x)
  const offset = Math.asin(clamp(d4 / r, -1, 1))
  let best: number[] | null = null
  let bestScore = Infinity
  for (const q1 of [bearing + offset, bearing + Math.PI - offset]) {
    const rot = xRotation(-Math.PI/2).multiply(zRotation(-q1)).multiply(tool)
    const m = rot.elements
    const wristAngle = Math.acos(clamp(m[10], -1, 1))
    for (const q5 of [wristAngle, -wristAngle]) {
      const sign = Math.sign(Math.sin(q5))
      const q6 = Math.abs(Math.sin(q5)) < 1e-7 ? seed[5] : Math.atan2(-m[6] * sign, m[2] * sign)
      const sum = rot.clone().multiply(zRotation(-q6)).multiply(new Matrix4().makeRotationY(q5))
      const q234 = Math.atan2(sum.elements[1], sum.elements[0])
      const x = Math.cos(q1) * wrist.x + Math.sin(q1) * wrist.y - d5 * Math.sin(q234)
      const y = wrist.z - d1 + d5 * Math.cos(q234)
      const c3 = (x*x + y*y - a2*a2 - a3*a3) / (2*a2*a3)
      if (Math.abs(c3) > 1 + 1e-8) continue
      const elbow = Math.acos(clamp(c3, -1, 1))
      for (const q3 of [elbow, -elbow]) {
        const q2 = Math.atan2(y,x) - Math.atan2(a3 * Math.sin(q3), a2 + a3 * Math.cos(q3))
        const q = [q1, q2, q3, q234 - q2 - q3, q5, q6].map((a,i) => near(a, seed[i], limit(model,i)))
        const score = q.reduce((s,a,i) => s + (a-seed[i])**2, 0)
        if (score < bestScore && inRange(model,q)) {
          best = q
          bestScore = score
        }
      }
    }
  }
  return best
}

export function offsetTCP(m: Matrix4, axis: number, amount: number, basis: Quaternion) {
  const direction = new Vector3().setComponent(axis % 3, 1).applyQuaternion(basis)
  if (axis < 3) return m.clone().setPosition(position(m).addScaledVector(direction, amount))
  return new Matrix4().makeRotationAxis(direction, amount).multiply(m).setPosition(position(m))
}

export function maxDelta(a: number[], b: number[]) {
  return Math.max(...a.map((v,i) => Math.abs(v - b[i])))
}
