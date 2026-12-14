import { Euler, Matrix4, Quaternion, Vector3 } from 'three'
import { DEG, GRIPPER, HOME, clamp, forward, initialQ, inverse, limit, maxDelta, offsetTCP, orientation, position, toPose, type RobotId } from './kinematics'
import { bool, display, execute, indexOf, ioIndex, numeric, vector, type Step, type Value } from './interpreter'
import { compile, motions, ScriptError } from './parser'
import { plan, type Trajectory } from './motion'
import { ORIGIN, Workpieces, baseMatrix, layout, transferProgram, type Environment, type Pose2D } from './task'

type BrowserPower = 'normal' | 'off' | 'idle' | 'estop'
export type Power = BrowserPower | 'protective' | 'blocked'
export type RunState = 'stopped' | 'running' | 'paused' | 'finished' | 'error'
export type Frame = 'Base'|'Tool'|'View'
export type Entry = {time:string, type:'info'|'error'|'warning', message:string}
type Jog = { kind:'joint'|'tcp', index:number, sign:number, basis:Quaternion } | { kind:'target', q:number[] }
type Task = { trajectory?: Trajectory, elapsed:number, duration:number }
export type ProgramKind = 'demo'|'stack'|'taught'|'custom'
export interface Feedback {
  q:number[], tcp:number[], offset:number[], outputs:number, inputs:number, mode:number,
  running:boolean, paused:boolean, speed:number, safety:number
}

export class Simulator {
  model:RobotId='UR5e'
  env:Environment='factory'
  q=initialQ(this.model)
  home=[...HOME]
  tcp=[...GRIPPER]
  payload=.5
  base:Pose2D={...ORIGIN}
  gripper=true
  gap=.084
  inputs:boolean[]=Array(18).fill(false)
  outputs:boolean[]=Array(18).fill(false)
  analogIn=[0,0]
  analogOut=[0,0]
  pieces=new Workpieces(layout(this.model,this.env))
  frame:Frame='Base'
  viewYaw=0
  power:Power='normal'
  status:RunState='stopped'
  remote=false
  remoteReady=false
  remoteReduced=false
  remoteLoading=false
  speed=100
  elapsed=0
  line=0
  error=''
  message=''
  popup=''
  name='pick_and_place.script'
  source=transferProgram(this.model,this.env,this.base).source
  kind:ProgramKind='demo'
  variables=new Map<string,Value>()
  logs:Entry[]=[]
  loop=false
  placement=false
  freedrive=false
  showAxes=false
  showTrail=false
  trail:Vector3[]=[]
  onSceneChange=()=>{}
  onVisualChange=()=>{}
  onRemoteStop=()=>{}
  onRemoteRun=(_source:string)=>{}
  onRemotePause=()=>{}
  onRemoteEmergency=()=>{}
  private listeners=new Set<()=>void>()
  private version=0
  private generator?: ReturnType<typeof execute>
  private task?:Task
  private jog?:Jog
  private oneStep=false
  private stepped=false
  private atLine=false
  private lastUpdate=0
  private messageTime=0
  private remoteTCP?:number[]
  private restoreBrowser?:()=>void

  constructor(){this.log(this.model+' を初期化しました')}
  subscribe=(listener:()=>void)=>{ this.listeners.add(listener);return ()=>{this.listeners.delete(listener)} }
  snapshot=()=>this.version
  emit=()=>{this.version++;for(const fn of this.listeners)fn()}
  get pose(){return this.remoteTCP??toPose(forward(this.model,this.q,this.tcp))}
  get busy(){return this.remoteLoading||this.status==='running'||this.status==='paused'}
  get ready(){return !this.remote && this.power==='normal' && !this.placement && !this.busy}
  get jogging(){return !!this.jog}
  get currentProgram(){return this.name.replace(/\.(?:script|urscript|txt)$/i,'')}
  get goal(){return this.kind==='stack'?3:1}
  get canTransfer(){return transferProgram(this.model,this.env,this.base,this.goal).reachable}

  log(message:string,type:Entry['type']='info'){
    this.logs.unshift({time:new Date().toLocaleTimeString('ja-JP',{hour12:false}),type,message:message.slice(0,600)})
    this.logs.length=Math.min(200,this.logs.length)
  }
  notify(message:string,seconds=3.2) {
    this.message=message
    this.messageTime=seconds
    this.emit()
  }
  private report(err:unknown) {
    const info=err instanceof ScriptError?err:new ScriptError(this.line,err instanceof Error?err.message:String(err))
    this.stop(false)
    this.status='error'
    this.line=info.line
    this.error=info.message
    this.log(this.error,'error')
    this.emit()
  }
  clearError(){ this.error=''; if(this.status==='error')this.status='stopped'; this.emit() }
  private updateVisual(dt=0){
    const old=this.pieces.delivered
    const tip=baseMatrix(this.base).multiply(forward(this.model,this.q,GRIPPER))
    this.pieces.update(tip,this.gripper && !!this.outputs[0],dt)
    if(this.pieces.delivered>old)this.log('ワークを移載しました（'+this.pieces.delivered+' 個）')
    if(this.showTrail) {
      const at=position(baseMatrix(this.base).multiply(forward(this.model,this.q,this.tcp)))
      if(!this.trail.length || this.trail[this.trail.length-1].distanceTo(at)>.002){
        this.trail.push(at)
        if(this.trail.length>2000)this.trail.shift()
      }
    }
    this.onVisualChange()
  }
  setModel(model:RobotId,env:Environment) {
    if(this.remote)return
    this.stop(false)
    const changed=this.model!==model
    this.model=model
    this.env=env
    this.base={...ORIGIN}
    this.placement=false
    this.q=initialQ(model)
    this.outputs.fill(false)
    if(changed) {
      this.home=[...HOME]
      this.tcp=[...GRIPPER]
      this.gripper=true
      this.payload=.5
      this.inputs.fill(false)
      this.analogIn=[0,0];this.analogOut=[0,0]
    }
    this.trail=[]
    this.pieces=new Workpieces(layout(model,env))
    if(this.kind==='demo'||this.kind==='stack')this.source=transferProgram(model,env,this.base,this.goal).source
    this.log(model+' の作業環境を変更しました')
    this.onSceneChange()
    this.emit()
  }
  commitBase(base:Pose2D) {
    this.base={...base}
    this.placement=false
    this.trail=[]
    if(this.kind==='demo'||this.kind==='stack')this.source=transferProgram(this.model,this.env,this.base,this.goal).source
    this.resetTask()
    if(!this.canTransfer)this.notify('この設置位置からは移載サンプルの目標に届きません',6)
  }
  resetTask(resetPose=false) {
    if(!this.remote) {
      this.stop(false)
      this.outputs[0]=false
      this.gap=.084
      if(resetPose)this.q=initialQ(this.model)
    }
    this.pieces=new Workpieces(layout(this.model,this.env))
    this.trail=[]
    this.updateVisual()
    this.emit()
  }
  setProgram(source:string,name:string,kind:ProgramKind='custom'){
    if(!this.remote)this.stop(false)
    this.elapsed=0
    this.kind=kind
    this.source=source
    this.name=name
    this.variables.clear()
    this.log(name+' を読み込みました')
    this.emit()
  }
  editSource(source:string){
    if(this.busy)return
    this.kind='custom'
    this.source=source
    this.elapsed=0
    this.line=0
    this.variables.clear()
    if(!this.remote)this.status='stopped'
    this.clearError()
  }
  demo(stack=false){
    const {source,reachable}=transferProgram(this.model,this.env,this.base,stack?3:1)
    this.setProgram(source,stack?'stack_parts.script':'pick_and_place.script',stack?'stack':'demo')
    this.gripper=true
    this.resetTask()
    if(!reachable)this.notify('目標に届きません。「配置」で設置位置を調整してください。',6)
  }
  setSpeed(n:number){if(!this.remote){this.speed=clamp(Math.round(n),0,100); this.emit()}}
  setPower(power:BrowserPower) {
    if(this.remote)return
    this.stop(false)
    this.power=power
    if(power==='off'){
      this.outputs.fill(false)
      this.updateVisual()
    }
    this.log(({off:'電源オフ',idle:'待機中',normal:'ブレーキ解放',estop:'非常停止'})[power],power==='estop'?'warning':'info')
    this.emit()
  }
  emergency() {
    if(this.remote){this.onRemoteEmergency();return}
    this.setPower(this.power==='estop'?'off':'estop')
  }
  toggleIO(output:boolean,i:number) {
    if(this.remote || (output && (this.busy || this.power!=='normal')))return
    const channels=output?this.outputs:this.inputs
    channels[i]=!channels[i]
    this.log((output?'DO':'DI')+i+' → '+(channels[i]?'ON':'OFF'))
    this.updateVisual()
    this.emit()
  }

  play(single=false){
    if(this.remote){if(this.power==='normal')this.onRemoteRun(this.source);return}
    if(this.status==='running') {this.pause();return}
    if(this.power!=='normal'||this.placement) {this.notify('ロボットを初期化し、配置を確定してください');return}
    if(this.speed===0){this.notify('速度スライダーを 0% より上に設定してください');return}
    this.endJog()
    this.freedrive=false
    this.oneStep=single
    this.stepped=this.atLine||!!this.task
    this.atLine=false
    this.popup=''
    if(!this.generator){
      this.line=0
      this.error=''
      this.elapsed=0
      this.trail=[]
      this.variables.clear()
      try {
        const program=compile(this.source)
        if(program.warnings.length)this.notify(program.warnings[0],5)
        for(const message of program.warnings)this.log(message,'warning')
        this.generator=execute(program,this)
        this.log(this.name+' を開始しました')
      } catch(e){this.report(e);return}
    }
    this.status='running'
    this.emit()
  }
  pause(){
    if(this.remote){this.onRemotePause();return}
    if(this.status!=='running')return
    this.status='paused'
    this.log('プログラムを一時停止しました')
    this.emit()
  }
  stop=(notifyRemote=true)=>{
    if(this.remote && notifyRemote) {this.onRemoteStop();return}
    if(this.busy)this.log('プログラムを停止しました')
    this.jog=undefined
    this.generator=undefined
    this.task=undefined
    this.atLine=false
    this.freedrive=false
    this.popup=this.error=''
    this.status='stopped'
    this.line=0
    this.emit()
  }
  interrupt=()=>{
    this.endJog()
    this.freedrive=false
    if (this.remote && this.remoteReady) this.onRemoteStop()
    else if(this.status==='running') this.pause()
    this.emit()
  }

  beginJog(kind:'joint'|'tcp',index:number,sign:number){
    if(!this.ready || this.freedrive)return
    let basis=new Quaternion()
    if(this.frame==='Tool')basis=orientation(forward(this.model,this.q,this.tcp))
    if(this.frame==='View')basis.setFromEuler(new Euler(0,0,this.viewYaw-this.base.yaw*DEG))
    this.jog={kind,index,sign,basis}
    this.clearError()
    // A short click still produces a single, bounded nudge.
    this.advanceJog(1/60)
    this.updateVisual()
    this.emit()
  }
  holdTarget(q:number[]){
    if(!this.ready || this.freedrive)return
    this.jog={kind:'target',q}
    this.emit()
  }
  endJog=()=>{ if(this.jog){this.jog=undefined;this.emit()} }
  private advanceJog(dt:number){
    if(!this.jog||!this.ready)return
    const j=this.jog, elapsed=dt*this.speed/100
    if(j.kind==='target') {
      const delta=maxDelta(this.q,j.q)
      const k=delta>0?Math.min(1,.78*elapsed/delta):1
      this.q=this.q.map((v,i)=>v+(j.q[i]-v)*k)
      if(k===1)this.endJog()
    } else if(j.kind==='joint') {
      const bound=limit(this.model,j.index)
      const desired=this.q[j.index]+j.sign*.65*elapsed
      this.q[j.index]=clamp(desired,-bound,bound)
      if(Math.abs(desired)>bound){this.endJog();this.notify('関節の可動限界です')}
    } else {
      const m=forward(this.model,this.q,this.tcp)
      const target=offsetTCP(m,j.index,(j.index<3?.135:.65)*j.sign*elapsed,j.basis)
      if(!this.tryPose(target)){this.endJog();this.notify('可動範囲または特異点のため移動を停止しました')}
    }
  }
  private tryPose(target:Matrix4){
    const q=inverse(this.model,target,this.q,this.tcp)
    if(!q || maxDelta(this.q,q)>.38)return false
    this.q=q
    return true
  }
  drag(delta:Vector3){
    if(!this.ready||!this.freedrive)return
    const m=forward(this.model,this.q,this.tcp)
    const d=delta.clone().applyAxisAngle(new Vector3(0,0,1),-this.base.yaw*DEG).clampLength(0,.018)
    if(!this.tryPose(m.setPosition(position(m).add(d))))this.notify('目標に到達できません')
    this.updateVisual()
    this.emit()
  }

  private action(step:Step) {
    const {name,args,keys}=step
    const arg=(i:number,key:string)=>args[i]??keys.get(key)
    if(name==='line'){
      this.line=step.line
      if(this.oneStep && this.stepped) {this.atLine=true;this.pause()}
      this.stepped=true
    } else if(name==='stopj'||name==='stopl'){
      // Segments finish at zero velocity in the browser planner.
      return
    } else if(motions.includes(name)){
      const trajectory=plan(this,step)
      this.task={trajectory,elapsed:0,duration:trajectory.duration}
    } else if(name==='sleep'||name==='sync') {
      const duration=name==='sync'?.002:numeric(arg(0,'t'))
      if(duration<0||duration>86400)throw new Error('待機時間が範囲外です')
      this.task={duration,elapsed:0}
    } else if(name.endsWith('digital_out')) {
      const i=ioIndex(name,arg(0,'n'))
      this.outputs[i]=bool(arg(1,'b'))
      this.updateVisual()
    } else if(name.endsWith('analog_out')){
      this.analogOut[indexOf(arg(0,'n'),2)]=clamp(numeric(arg(1,'f')),0,1)
    } else if(name==='set_tcp')this.tcp=[...vector(arg(0,'pose'))]
    else if(name==='set_payload'){
      const mass=numeric(arg(0,'m'))
      if(mass<0)throw new Error('有効荷重は 0 以上で指定してください')
      if(arg(1,'cog')!==undefined)vector(arg(1,'cog'),3)
      this.payload=mass
    }
    else if(name==='set_gravity')vector(arg(0,'d'),3)
    else if(name==='textmsg'||name==='popup'){
      const text=(name==='popup'?[arg(0,'s')]:[arg(0,'s1'),arg(1,'s2')])
        .filter((value):value is Value=>value!==undefined).map(display).join(' ').slice(0,600)
      this.log(text)
      if(name==='popup'){
        if(bool(arg(4,'blocking')??false)) {this.popup=text||'Popup';this.pause()}
        else this.notify(text)
      }
    } else if(name==='pause')this.pause()
    else if(name==='halt')this.stop()
  }

  private advanceProgram(dt:number) {
    let budget=dt
    for(let n=0;n<128 && this.generator && this.status==='running';n++){
      if(this.task) {
        const task=this.task
        const wait=Math.min(task.duration-task.elapsed,budget)
        task.elapsed+=wait
        this.elapsed+=wait
        budget-=wait
        if(task.trajectory)this.q=task.trajectory.sample(task.elapsed,this.q)
        if(task.elapsed<task.duration-1e-10)break
        this.task=undefined
        this.updateVisual()
      } else {
        const event=this.generator.next()
        if(event.done){
          this.generator=undefined
          this.status='finished'
          this.line=0
          this.log(this.name+' が完了しました')
          if(this.loop)this.play()
          break
        }
        this.action(event.value)
      }
    }
  }

  tick(dt:number) {
    if(dt<=0||!Number.isFinite(dt))return
    if(this.message && (this.messageTime-=dt)<=0){this.message='';this.emit()}
    const target=this.outputs[0]?(this.pieces.attached?.054:.006):.084
    if(!this.jog && (this.remote||this.status!=='running') && !this.pieces.falling && this.gap===target)return
    try {
      if(!this.remote){
        if(this.jog)this.advanceJog(dt)
        if(this.status==='running' && this.speed>0)this.advanceProgram(dt*this.speed/100)
      }
      this.gap+=clamp(target-this.gap,-dt*.28,dt*.28)
      this.updateVisual(dt)
      this.lastUpdate+=dt
      if(this.lastUpdate>=.035 || !this.busy || this.status==='paused'){this.lastUpdate=0;this.emit()}
    } catch(err){this.report(err)}
  }

  setRemote(enabled:boolean) {
    if(enabled===this.remote)return
    if(enabled){
      const {env,power,speed,q,tcp,inputs,outputs,gripper,gap,pieces,trail}=this
      this.restoreBrowser=()=>{
        if(this.env===env)Object.assign(this,{power,speed,q,tcp,gripper,gap,inputs,outputs,pieces,trail})
      }
    }
    this.remoteLoading=false
    this.stop(false)
    this.remote=enabled
    this.remoteReady=false
    this.remoteReduced=false
    this.remoteTCP=undefined
    this.power=enabled?'off':'normal'
    this.speed=100
    this.outputs=Array(18).fill(false)
    this.inputs=Array(18).fill(false)
    this.tcp=[...GRIPPER]
    this.gripper=true
    this.q=initialQ(this.model)
    this.resetTask()
    if(!enabled){
      this.restoreBrowser?.()
      this.restoreBrowser=undefined
      this.onVisualChange()
    }
    this.emit()
  }
  feedback(frame:Feedback){
    if(!this.remote)return
    this.remoteReady=true
    this.q=frame.q
    this.tcp=frame.offset
    this.remoteTCP=frame.tcp
    this.speed=Math.round(frame.speed*100)
    this.outputs=this.outputs.map((_,i)=>!!(frame.outputs & (1<<i)))
    this.inputs=this.inputs.map((_,i)=>!!(frame.inputs & (1<<i)))
    // RTDE safety_status is independent of robot_mode. In particular a
    // protective stop can occur while robot_mode still reports RUNNING.
    this.remoteReduced=frame.safety===2
    if([6,7,15,20].includes(frame.safety))this.power='estop'
    else if(frame.safety===3)this.power='protective'
    else if(![1,2].includes(frame.safety))this.power='blocked'
    else this.power=frame.mode===7?'normal':frame.mode===5?'idle':'off'
    this.status=frame.paused?'paused':frame.running?'running':'stopped'
    if(frame.paused||frame.running)this.remoteLoading=false
    this.updateVisual()
    this.emit()
  }
}
