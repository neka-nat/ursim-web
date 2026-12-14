import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react'
import type { Group } from 'three'
import type { Simulator } from '../sim/simulator'
import { DEG, limit } from '../sim/kinematics'
export type Tab = 'run'|'program'|'installation'|'move'|'io'|'log'
export type Dialog = 'init'|'new'|'menu'|'settings'|'help'|'backend'|'reset'|'save'|'closeRemote'|'script'|null
export type Language = 'ja'|'en'
export interface Context {
  sim:Simulator
  asset:TGroup
  tab:Tab
  changeTab:(t:Tab)=>void
  lang:Language
  setLang:(lang:Language)=>void
  t:(ja:string,en:string)=>string
  dialog:Dialog
  open:(d:Dialog)=>void
  upload:()=>void
  save:()=>void
  expand:()=>void
  expanded:boolean
  minimize:()=>void
}
type TGroup = Group|null
export const UI = createContext<Context>(null!)
export const useUI = () => useContext(UI)
export const poseNames=['X','Y','Z','RX','RY','RZ']
export const jointNames = {
  ja:['ベース','肩','肘','手首 1','手首 2','手首 3'],
  en:['Base','Shoulder','Elbow','Wrist 1','Wrist 2','Wrist 3']
}
export const powerLabels={
  ja:{normal:'正常',off:'電源オフ',idle:'待機中',estop:'非常停止',protective:'保護停止',blocked:'要確認'},
  en:{normal:'Normal',off:'Power off',idle:'Idle',estop:'Emergency stop',protective:'Protective stop',blocked:'Check status'}
}
export const statusLabels={
  ja:{running:'実行中',paused:'一時停止',stopped:'停止',finished:'完了',error:'エラー'},
  en:{running:'Running',paused:'Paused',stopped:'Stopped',finished:'Complete',error:'Error'}
}
export const fmtPose=(n:number,i:number)=>i<3?(n*1000).toFixed(2):n.toFixed(3)
export const jointProportion=(s:Simulator,i:number)=>{
  const bound=limit(s.model,i)
  const angle=s.q[i]/DEG
  return Number.isFinite(bound)?50+50*s.q[i]/bound:50+((angle%360)+540)%360/3.6-50
}
export function Panel({title,children,className=''}:{title:string,children:ReactNode,className?:string}){
  return <section className={'ps-panel '+className}><h3>{title}</h3>{children}</section>
}

export function Hold({start,end,label,children,disabled=false,className='',id}:{
  start:()=>void, end:()=>void, label:string, children:ReactNode, disabled?:boolean, className?:string,id?:string
}) {
  const held=useRef(false)
  const finish=()=>{if(held.current){held.current=false;end()}}
  useEffect(()=>()=>finish(),[])
  return <button className={'hold '+className} disabled={disabled} data-testid={id} aria-label={label} title={label}
    onContextMenu={e=>e.preventDefault()}
    onPointerDown={e=>{
      if (e.button!==0||!e.isPrimary)return
      e.currentTarget.setPointerCapture(e.pointerId)
      held.current=true;start()
    }}
    onPointerCancel={finish} onLostPointerCapture={finish} onPointerUp={finish} onBlur={finish}
    onKeyDown={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();if(!e.repeat){held.current=true;start()}}}}
    onKeyUp={finish}>{children}</button>
}

export function Popup({title,children,close,wide=false}:{title:string,children:ReactNode,close:()=>void,wide?:boolean}){
  return <div className="ps-backdrop"><section className={'ps-popup'+(wide?' wide':'')} role="dialog" aria-label={title}>
    <h2>{title}<button aria-label="閉じる" onClick={close}>×</button></h2>{children}
  </section></div>
}

export function downloadText(source:string,name:string) {
  const url=URL.createObjectURL(new Blob([source],{type:'text/plain;charset=utf-8'}))
  const link=document.createElement('a')
  link.href=url
  link.download=name
  link.click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}
