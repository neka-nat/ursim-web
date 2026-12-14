import { Matrix4, Quaternion, Vector3 } from 'three'
import { DEG, GRIPPER, forward, initialQ, inverse, models, position, toPose, type RobotId } from './kinematics'

export type Environment = 'factory' | 'warehouse'
export type Pose2D = { x: number, y: number, yaw: number }
export const ORIGIN: Pose2D = { x: 0, y: 0, yaw: 0 }
export const environmentNames = { factory: '組立工場', warehouse: '物流倉庫' }
export const deck = -0.016
export const baseMatrix = (base: Pose2D) =>
  new Matrix4().makeRotationZ(base.yaw * DEG).setPosition(base.x, base.y, 0)

export function layout(model: RobotId, env: Environment) {
  const { reach, d4 } = models[model]
  const scale = reach / 850
  const source = forward(model, initialQ(model), GRIPPER)
  const x = source.elements[12]
  const parcel = env === 'warehouse'
  const width = 0.054
  const height = parcel ? .074 : .058
  const length = parcel ? .081 : .054
  const from = new Vector3(x, -d4, deck + (parcel ? .044 : .022) + height / 2)
  const to = new Vector3(.295 * scale, -d4 - .215 * scale, deck + (parcel ? .037 : .022) + height / 2)
  const lengthX = .88 + .69 * scale
  const lengthY = .71 + .46 * scale
  const centerX = .455 * x
  return { from, to, width, height, length, parcel, lengthX, lengthY, centerX, scale, step: parcel ? .138 : .098 }
}

export function canPlace(model: RobotId, env: Environment, base: Pose2D) {
  const { lengthX, lengthY, centerX, from, to, step } = layout(model, env)
  const angle = base.yaw*DEG
  const half = model==='UR3e'?.0816:model==='UR5e'?.102:.1292
  const margin = half*(Math.abs(Math.cos(angle))+Math.abs(Math.sin(angle)))+.006
  const left = centerX-lengthX/2
  const blocked = (x:number,y:number,w:number,d:number) =>
    Math.abs(base.x-x)<margin+w/2 && Math.abs(base.y-y)<margin+d/2
  return [base.x,base.y,base.yaw].every(Number.isFinite) && Math.abs(base.yaw) <= 180 &&
    Math.abs(base.x - centerX) < lengthX/2 - margin && Math.abs(base.y) < lengthY/2 - margin &&
    !blocked(left+.153,-lengthY*.255,.187,.275) &&
    !blocked(left+.07,lengthY/2-.07,.082,.082) &&
    !blocked(to.x,to.y,.18,.18) &&
    !(env==='warehouse'?blocked(from.x,.075,.184,lengthY-.23):blocked(from.x,from.y+step,.16,2*step+.14))
}

export const fmt = (n: number) => String(Number(n.toFixed(6)))
export const list = (v: number[]) => '[' + v.map(fmt).join(', ') + ']'

/** Positions are in the workcell frame. Convert to Base, then program the actual finger TCP. */
export function transferProgram(model: RobotId, env: Environment, base: Pose2D, count:1|3=1) {
  const { from, to, height:partHeight, step } = layout(model,env)
  const intoBase = baseMatrix(base).invert()
  const approach = (p: Vector3) => {
    const tip = new Matrix4().makeRotationX(Math.PI).setPosition(p)
    return intoBase.clone().multiply(tip)
  }
  const height = model === 'UR3e' ? .055 : .11
  const over = (target: Matrix4) => {
    const m = target.clone()
    m.elements[14] += height
    return m
  }
  const ready = initialQ(model)
  let seed = ready
  let reachable = true
  const pose = (m: Matrix4) => 'p' + list(toPose(m))
  const lines = [
    count===1?'def pick_and_place():':'def stack_parts():',
    '  set_tcp(p' + list(GRIPPER) + ')',
    '  set_standard_digital_out(0, False)',
  ]
  for(let i=0;i<count;i++){
    const pick = approach(from.clone().add(new Vector3(0,i*step,0)))
    const place = approach(to.clone().add(new Vector3(0,0,i*partHeight)))
    for(const m of [over(pick),pick,over(pick),over(place),place,over(place)]){
      const solution=inverse(model,m,seed,GRIPPER)
      if(solution) seed=solution
      else reachable=false
    }
    if(count===3)lines.push('  # Part '+(i+1))
    lines.push(
      '  above_pick = ' + pose(over(pick)),
      '  above_drop = ' + pose(over(place)),
      '  movej(above_pick, a=1.8, v=1.05)',
      '  movel(' + pose(pick) + ', a=1.2, v=0.18)',
      '  set_standard_digital_out(0, True)',
      '  sleep(0.35)',
      '  movel(above_pick, a=1.2, v=0.2)',
      '  movej(above_drop, a=1.8, v=1.05)',
      '  movel(' + pose(place) + ', a=1.2, v=0.18)',
      '  set_standard_digital_out(0, False)',
      '  sleep(0.35)',
      '  movel(above_drop, a=1.2, v=0.2)'
    )
  }
  lines.push('  movej(' + list(ready) + ', a=1.8, v=1.05)','end','')
  return { source:lines.join('\n'), reachable }
}

class Workpiece {
  center: Vector3
  rotation = new Quaternion()
  attached = false
  done = false
  private grasp = new Matrix4()
  private velocity = 0
  private support = 0
  private closed = false

  constructor(public cell: ReturnType<typeof layout>,i:number) {
    this.center = cell.from.clone()
    this.center.y+=cell.step*i
    this.support = this.center.z
  }

  update(tool: Matrix4, close: boolean, dt: number, all:Workpiece[]) {
    const cell=this.cell
    const aligned=(other:Workpiece)=>this!==other && !other.attached &&
      Math.abs(this.center.x-other.center.x)<cell.width*.48 &&
      Math.abs(this.center.y-other.center.y)<cell.length*.48
    if (close && !this.closed) {
      const local = this.center.clone().applyMatrix4(tool.clone().invert())
      const clear=!all.some(p=>p.attached||aligned(p)&&p.center.z>this.center.z)
      if (clear && tool.elements[10]<-.82 && Math.abs(local.x) < .015 && Math.abs(local.y) < .032 && Math.abs(local.z) < .023) {
        this.attached = true
        this.done = false
        this.velocity=0
        this.grasp = tool.clone().invert().multiply(new Matrix4().makeRotationFromQuaternion(this.rotation).setPosition(this.center))
      }
    }
    this.closed = close
    if (this.attached && close) {
      const part = tool.clone().multiply(this.grasp)
      this.center.copy(position(part))
      this.rotation.setFromRotationMatrix(part)
    } else {
      if (this.attached) {
        this.attached = false
        const { from, to, height, step, lengthX, lengthY, centerX } = this.cell
        const at = (p: Vector3, dx: number, dy: number) =>
          Math.abs(this.center.x - p.x) < dx && Math.abs(this.center.y - p.y) < dy
        const onBench = Math.abs(this.center.x - centerX) < lengthX / 2 && Math.abs(this.center.y) < lengthY / 2
        const onSource=cell.parcel?at(new Vector3(from.x,.075,0),.09,(lengthY-.23)/2):
          at(new Vector3(from.x,from.y+step,0),.08,step+.07)
        this.support = at(to,.082,.082)?to.z:onSource?from.z:(onBench ? deck : -.85) + height/2
        for(const p of all)if(aligned(p))this.support=Math.max(this.support,p.center.z+height)
      }
      if (this.center.z !== this.support) {
        this.velocity += 9.81 * dt
        this.center.z = Math.max(this.support, this.center.z - this.velocity * dt)
      }
      if (this.center.z === this.support) {
        this.velocity = 0
        this.done = Math.hypot(this.center.x-cell.to.x,this.center.y-cell.to.y)<.032 &&
          this.center.z>=cell.to.z-1e-5
      }
    }
  }

  get falling() { return !this.attached && this.center.z !== this.support }
}

/** The three parts can be picked individually. Released parts rest on the
 * table, the fixture, or a part below them. This is a task model, not dynamics. */
export class Workpieces {
  readonly items:Workpiece[]
  constructor(cell:ReturnType<typeof layout>){
    this.items=[0,1,2].map(i=>new Workpiece(cell,i))
  }
  get attached(){return this.items.some(p=>p.attached)}
  get falling(){return this.items.some(p=>p.falling)}
  get delivered(){return this.items.filter(p=>p.done).length}
  update(tool:Matrix4,close:boolean,dt:number){
    for(const part of this.items)part.update(tool,close,dt,this.items)
  }
}
