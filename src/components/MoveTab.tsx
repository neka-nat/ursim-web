import { useState } from 'react'
import { Axis3d, ChevronRight, House } from 'lucide-react'
import { Matrix4, Quaternion, Vector3 } from 'three'
import { DEG, forward, fromPose, inRange, inverse, limit, position } from '../sim/kinematics'
import { fmtPose, Hold, jointNames, jointProportion, Panel, Popup, poseNames, useUI } from './common'
import RobotPreview from './RobotPreview'
import type { Frame, Simulator } from '../sim/simulator'

function Arrow({shape}:{shape:string}){
  return <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="arrow" aria-hidden="true"><path d={shape}/></svg>
}
const straight='M50 3 L97 49 Q100 54 94 54 H77 V95 Q77 98 73 98 H27 Q23 98 23 95 V54 H6 Q0 54 3 49 Z'
const horizontal='M2 50 L39 4 Q44 0 44 6 L40 24 H96 Q100 24 99 29 L95 72 Q94 77 90 77 H40 L43 94 Q44 100 38 96 Z'
const back='M50 2 L97 46 Q102 50 94 50 H77 L81 97 H19 L23 50 H6 Q-2 50 3 46 Z'
const front='M50 98 L2 41 Q0 37 6 37 H20 L25 3 H75 L80 37 H94 Q100 37 98 41 Z'
const curve='M98 2 Q56 4 17 52 L5 39 Q1 36 1 41 V96 Q1 99 6 99 H42 L34 87 Q61 50 98 46 Z'
const swivel='M2 50 L29 4 Q32 0 32 6 V19 L96 14 V86 L32 81 V94 Q32 99 29 96 Z'

function AxisKey({axis,sign,part,shape}:{axis:number,sign:number,part:string,shape:string}){
  const {sim}=useUI()
  const name=poseNames[axis]+(sign>0?'+':'−')
  return <Hold className={'jog-arrow '+part} label={'TCP '+name} id={'tcp-'+axis+'-'+(sign>0?'plus':'minus')}
    disabled={!sim.ready||sim.freedrive} start={()=>sim.beginJog('tcp',axis,sign)} end={sim.endJog}>
    <Arrow shape={shape}/>
  </Hold>
}

function Arrows({rotation=false}:{rotation?:boolean}){
  const offset=rotation?3:0
  return <div className={'direction-pad'+(rotation?' orientation':'')}>
    <AxisKey part="up" axis={offset+2} sign={1} shape={rotation?curve:straight}/>
    <AxisKey part="down" axis={offset+2} sign={-1} shape={rotation?curve:straight}/>
    <AxisKey part="left" axis={rotation?4:0} sign={-1} shape={rotation?swivel:horizontal}/>
    <AxisKey part="right" axis={rotation?4:0} sign={1} shape={rotation?swivel:horizontal}/>
    <AxisKey part="back" axis={rotation?3:1} sign={1} shape={back}/>
    <AxisKey part="front" axis={rotation?3:1} sign={-1} shape={front}/>
  </div>
}
type Edit={joint:boolean,index:number}
function PoseEditor({edit,close}:{edit:Edit,close:()=>void}) {
  const {sim,t,lang}=useUI()
  const {joint,index}=edit
  const [values,setValues]=useState(()=>joint?sim.q.map(n=>(n/DEG).toFixed(3)):sim.pose.map((v,i)=>(i<3?v*1000:v).toFixed(i<3?3:6)))
  const [moving,setMoving]=useState(false)
  const num=values.map((s,i)=>s.trim()===''?NaN: Number(s)*(joint?DEG:i<3?.001:1))
  const target=num.every(Number.isFinite)?joint?(inRange(sim.model,num)?num:null):inverse(sim.model,fromPose(num),sim.q,sim.tcp):null
  const labels=joint?jointNames[lang]:poseNames
  return <Popup title={joint?t('ジョイント位置','Joint Position'):t('ポーズエディター','Pose Editor')} close={close} wide>
    <div className="ps-edit">
      <div className="ps-edit-grid">{values.map((v,i)=><label key={i}>{labels[i]}
        <input type="number" step={joint||i<3?1:.01} value={v} autoFocus={i===index} aria-label={labels[i]} onFocus={e=>e.target.select()}
          onChange={e=>setValues(values.map((a,j)=>i===j?e.target.value:a))}/>
        {joint?'°':i<3?'mm':'rad'}</label>)}</div>
      <p>{!target?t('可動範囲外または無効な値です','Invalid or unreachable pose'):
        moving?t('ボタンを離すと停止します','Release to stop'):t('「移動」を長押しして目標位置へ移動します','Hold Move to reach the target')}</p>
    </div>
    <footer><button onClick={close}>{t('閉じる','Close')}</button>
      <Hold className="ps-primary" disabled={!target||!sim.ready} label={t('目標へ移動','Move to target')} start={()=>{setMoving(true);if(target)sim.holdTarget(target)}} end={()=>{sim.endJog();setMoving(false)}}>{t('移動','Move')}</Hold></footer>
  </Popup>
}

function align(sim:Simulator){
  const m=forward(sim.model,sim.q,sim.tcp)
  const z=new Vector3().setFromMatrixColumn(m,2)
  const axis=z.toArray().map(Math.abs)
  const i=axis.indexOf(Math.max(...axis))
  const alignTo=new Vector3().setComponent(i,Math.sign(z.getComponent(i)))
  const turn=new Quaternion().setFromUnitVectors(z,alignTo)
  const target=new Matrix4().makeRotationFromQuaternion(turn).multiply(m).setPosition(position(m))
  const q=inverse(sim.model,target,sim.q,sim.tcp)
  if(q)sim.holdTarget(q)
  else sim.notify('整列できる姿勢が見つかりません')
}

export default function MoveTab(){
  const {sim,t,lang}=useUI()
  const [edit,setEdit]=useState<Edit|null>(null)
  const pose=sim.pose
  const jogDisabled=!sim.ready||sim.freedrive
  const jointButton=(idx:number,sign:number)=>{
    const label=jointNames[lang][idx]+(sign<0?' −':' +')
    return <Hold className={'joint-arrow'+(sign===1?' plus':'')} id={'joint-'+idx+'-'+(sign===1?'plus':'minus')}
      disabled={jogDisabled} label={label} start={()=>sim.beginJog('joint',idx,sign)} end={sim.endJog}><Arrow shape={straight}/></Hold>
  }
  return <div className="ps-move">
    <div className="ps-move-left">
      <Panel title={t('TCP 位置','TCP Position')}><Arrows/></Panel>
      <Panel title={t('TCP 方向','TCP Orientation')}><Arrows rotation/></Panel>
    </div>
    <Panel title={t('ロボット','Robot')} className="ps-robot">
      <div className="feature-bar">
        <label>{t('フィーチャー','Feature')}
          <select aria-label={t('フィーチャー','Feature')} value={sim.frame} onChange={e=>{sim.frame=e.target.value as Frame;sim.emit()}}>
            <option value="View">{t('ビュー','View')}</option><option value="Base">{t('ベース','Base')}</option><option value="Tool">{t('ツール','Tool')}</option>
          </select>
        </label>
        <label>{t('アクティブ TCP','Active TCP')}<span>{sim.gripper?'TCP':'tool0'}</span></label>
      </div>
      <RobotPreview/>
      <div className="ps-move-buttons">
        <Hold start={()=>sim.holdTarget(sim.home)} end={sim.endJog} label={t('ホームへ移動（長押し）','Hold for Home')} disabled={jogDisabled}><House/>{t('ホーム','Home')}</Hold>
        <Hold start={()=>align(sim)} end={sim.endJog} label={t('ツールを整列（長押し）','Hold to align')} disabled={jogDisabled}><Axis3d/>{t('整列','Align')}</Hold>
        <button className={sim.freedrive?'ps-active':''} disabled={!sim.ready} onClick={()=>{
          sim.endJog();sim.freedrive=!sim.freedrive;sim.onVisualChange();sim.emit()
        }}>{t('フリードライブ','Freedrive')}<ChevronRight/></button>
      </div>
    </Panel>
    <div className="ps-move-right">
      <Panel title={t('ツール位置','Tool Position')}>
        <div className="pose-readout">{pose.map((n,i)=><div key={i}>
          <span>{poseNames[i]}</span><button disabled={jogDisabled} aria-label={poseNames[i]+' '+t('座標編集','edit')} onClick={()=>setEdit({joint:false,index:i})}>{fmtPose(n,i)}</button>
          <span>{i<3?'mm':'rad'}</span>
        </div>)}</div>
      </Panel>
      <Panel title={t('ジョイント位置','Joint Position')}>
        <div className="ps-joints">{sim.q.map((q,i)=><div className="joint-row" key={i}>
          {jointButton(i,-1)}<label>{jointNames[lang][i]}</label>
          <button className="joint-value" disabled={jogDisabled} title={'± '+limit(sim.model,i)/DEG+'°'} onClick={()=>setEdit({joint:true,index:i})}>{(q/DEG).toFixed(2)}</button>
          <span>°</span>{jointButton(i,1)}
          <div className="joint-track"><i style={{left:jointProportion(sim,i)+'%'}}/></div>
        </div>)}</div>
      </Panel>
    </div>
    {edit&&<PoseEditor edit={edit} close={()=>{sim.endJog();setEdit(null)}}/>}
  </div>
}
