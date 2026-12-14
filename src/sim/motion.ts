import { Matrix4, Vector3 } from 'three'
import { DEG, clamp, forward, fromPose, inRange, interpolate, inverse, maxDelta, models, orientation, position, type RobotId } from './kinematics'
import { numeric, Pose, vector, type Step, type Value } from './interpreter'

export type MotionState = { model:RobotId, q:number[], tcp:number[] }
export interface Trajectory {
  duration: number
  sample: (time:number, seed:number[])=>number[]
}

function positive(n:number) {
  if (n<=0 || !Number.isFinite(n)) throw new Error('速度と加速度には正の値が必要です')
  return n
}

export function profile(distance:number, acceleration:number, speed:number, seconds=0) {
  if (seconds<0 || !Number.isFinite(seconds) || seconds>86400) throw new Error('移動時間が範囲外です')
  positive(acceleration)
  positive(speed)
  if (distance<1e-10) return {duration:seconds, progress:()=>1}
  const velocity=Math.min(speed,Math.sqrt(distance*acceleration))
  const ramp=velocity/acceleration
  const nominal=distance/velocity+ramp
  const duration=seconds||nominal
  if(!Number.isFinite(nominal) || !Number.isFinite(duration)) throw new Error('移動時間が不正です')
  const progress=(elapsed:number)=>{
    if(elapsed>=duration) return 1
    const t=Math.max(0,elapsed)*nominal/duration
    if(t<ramp)return acceleration*t*t/(2*distance)
    if(nominal-t<ramp)return 1-acceleration*(nominal-t)**2/(2*distance)
    return velocity*(t-ramp/2)/distance
  }
  return {duration,progress}
}

export function jointPath(state:MotionState, target:number[],a=1.4,v=1.05,t=0):Trajectory {
  const start=[...state.q]
  if(!inRange(state.model,target))throw new Error('目標が関節の可動範囲外です')
  const distance=maxDelta(start,target)
  const minTime=Math.max(...start.map((q,i)=>Math.abs(target[i]-q)/(models[state.model].max[i]*DEG)))
  const speed=minTime?Math.min(v,distance/minTime):v
  const {duration,progress}=profile(distance,a,speed,t)
  return { duration, sample(time){
    const k=progress(time)
    return start.map((q,i)=>q+(target[i]-q)*k)
  }}
}

function arc(start:Matrix4,via:Matrix4,end:Matrix4,mode:number) {
  const a=position(start),u=position(via).sub(a),v=position(end).sub(a)
  const n=u.clone().cross(v)
  const denom=2*n.lengthSq()
  if(denom<1e-14) throw new Error('円弧には同一直線上にない3点が必要です')
  const center=a.clone().addScaledVector(v.clone().cross(n),u.lengthSq()/denom)
    .addScaledVector(n.clone().cross(u),v.lengthSq()/denom)
  n.normalize()
  const initial=a.clone().sub(center)
  const last=position(end).sub(center)
  let angle=Math.atan2(n.dot(initial.clone().cross(last)),initial.dot(last))
  if(angle<0)angle+=Math.PI*2
  return {
    length:initial.length()*angle,
    pose(k:number) {
      const m=mode===1?new Matrix4().makeRotationAxis(n,angle*k).multiply(start):interpolate(start,end,k)
      return m.setPosition(initial.clone().applyAxisAngle(n,angle*k).add(center))
    }
  }
}

export function cartesianPath(state:MotionState, end:Matrix4, a=1.2,v=.25,t=0,via?:Matrix4,mode=0):Trajectory {
  const {model,tcp}=state
  const start=forward(model,state.q,tcp)
  const circle=via?arc(start,via,end,mode):null
  const angle=orientation(start).angleTo(orientation(end))
  const distance=Math.max(circle?.length??position(start).distanceTo(position(end)),angle*.12)
  const {duration,progress}=profile(distance,a,v,t)
  function solve(k:number,seed:number[]) {
    const m=circle ? circle.pose(k) : interpolate(start,end,k)
    const q=inverse(model,m,seed,tcp)
    if(!q || maxDelta(seed,q)>.65) throw new Error('経路上に到達不能な姿勢または特異点があります')
    return q
  }
  // Check continuity before starting the segment, including at the endpoint.
  const steps=clamp(Math.ceil(distance/.006),2,1000)
  // Save the branch chosen along the path. Even if a slow renderer skips
  // several samples it must follow the same joint solution.
  const seeds=[state.q]
  for(let i=1;i<=steps;i++) seeds.push(solve(i/steps,seeds[i-1]))
  return { duration, sample(time) {
    const k=progress(time)
    return solve(k,seeds[Math.min(steps,Math.floor(k*steps))])
  }}
}

function velocityPath(state:MotionState, velocity:number[], seconds:number|undefined, cartesian:boolean,a:number,aRot:number):Trajectory {
  const {model,q,tcp}=state
  const translation=new Vector3(...velocity.slice(0,3)), turn=new Vector3(...velocity.slice(3))
  const ramp=(cartesian?translation.length():Math.max(...velocity.map(Math.abs)))/positive(a)
  const angularRamp=cartesian?turn.length()/positive(aRot):ramp
  const duration=seconds??Math.max(ramp,angularRamp)
  if(duration<0 || duration>86400)throw new Error('速度指令の時間が範囲外です')
  const start=forward(model,q,tcp)
  const integral=(t:number,r:number)=>t<r?.5*t*t/r:t-.5*r
  return {duration, sample(time,seed) {
    const elapsed=Math.min(time,duration)
    const t=integral(elapsed,ramp)
    if(!cartesian) {
      const target=q.map((a,i)=>a+t*velocity[i])
      if(!inRange(model,target))throw new Error('関節の可動範囲外です')
      return target
    }
    const m=turn.length()?new Matrix4().makeRotationAxis(turn.clone().normalize(),integral(elapsed,angularRamp)*turn.length()).multiply(start):start.clone()
    m.setPosition(position(start).addScaledVector(translation,t))
    const target=inverse(model,m,seed,tcp)
    if(!target || maxDelta(target,seed)>.65)throw new Error('目標姿勢に到達できません')
    return target
  }}
}

export function plan(state:MotionState,step:Step):Trajectory {
  const {model,q,tcp}=state
  const {name,args,keys}=step
  const arg=(i:number,key:string)=>args[i]??keys.get(key)
  const num=(i:number,key:string,fallback:number)=>numeric(arg(i,key)??fallback)
  const pose=(x:Value|undefined)=>x instanceof Pose ? fromPose(vector(x)) : forward(model,vector(x),tcp)
  const joint=(x:Value|undefined)=>{
    if(!(x instanceof Pose))return vector(x)
    const result=inverse(model,fromPose(vector(x)),q,tcp)
    if(!result)throw new Error('目標ポーズは可動範囲外です')
    return result
  }
  if(name.startsWith('move')){
    const r=num(name==='movep'?3:4,'r',0)
    if(r<0)throw new Error('ブレンド半径には 0 以上の値が必要です')
  }
  if(name==='movec' && ![0,1].includes(num(5,'mode',0)))throw new Error('movec の mode は 0 または 1 を指定してください')
  switch (name) {
    case 'movej':return jointPath(state,joint(arg(0,'q')),num(1,'a',1.4),num(2,'v',1.05),num(3,'t',0))
    case 'movel':return cartesianPath(state,pose(arg(0,'pose')),num(1,'a',1.2),num(2,'v',.25),num(3,'t',0))
    case 'movep':return cartesianPath(state,pose(arg(0,'pose')),num(1,'a',1.2),num(2,'v',.25))
    case 'movec':return cartesianPath(state,pose(arg(1,'pose_to')),num(2,'a',1.2),num(3,'v',.25),0,pose(arg(0,'pose_via')),num(5,'mode',0))
    case 'servoj':return jointPath(state,joint(arg(0,'q')),1.4,1.05,num(3,'t',.002))
    case 'speedj':case 'speedl':{
      const speed=vector(arg(0,name==='speedj'?'qd':'xd'))
      const accel=numeric(arg(1,'a'))
      const time=arg(2,'t')
      return velocityPath(state,speed,time===undefined?undefined:numeric(time),name==='speedl',accel,num(3,'aRot',accel))
    }
    default:throw new Error(name+' は未対応です')
  }
}
