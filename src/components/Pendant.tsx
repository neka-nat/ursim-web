import { useEffect, useState, type ReactNode } from 'react'
import { Activity, ChevronRight, CircuitBoard, FilePlus2, FolderOpen, HelpCircle, ListTree, Maximize2, Menu, Minimize2, Minus, Move, Pause, Play, Power, Save, Settings, StepForward, Square, X } from 'lucide-react'
import { Popup, powerLabels, useUI, type Tab } from './common'
import { InstallationTab, IOTab, LogTab, ProgramTab, RunTab } from './ProgramTabs'
import { teach } from '../sim/teaching'
import MoveTab from './MoveTab'
import RobotPreview from './RobotPreview'
import './pendant.css'

export function ArmMark({className=''}:{className?:string}){
  return <svg viewBox="0 0 40 40" className={className} fill="none" stroke="currentColor" strokeWidth="3.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 36h24M9 36l2-7h13l2 7M14 28l-5-14m10 13 8-10M13 9l12 3M13 15l10 2M32 18l3 5-5 3-3-6"/>
    <circle cx="9" cy="11" r="5"/><circle cx="28" cy="15" r="5"/><circle cx="17" cy="26" r="4"/>
  </svg>
}

function Shell(){
  return <svg className="shell" viewBox="0 0 1000 753" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id="rim" x1=".05" y1="0" x2=".12" y2="1">
        <stop stopColor="#d6e8f2"/><stop offset=".027" stopColor="#b6d2e4"/><stop offset=".132" stopColor="#a5c8dc"/>
        <stop offset=".51" stopColor="#8eb6cf"/><stop offset=".93" stopColor="#86acc6"/><stop offset="1" stopColor="#5d7c94"/>
      </linearGradient>
      <linearGradient id="rim-edge">
        <stop stopColor="#6589a5"/><stop offset=".009" stopColor="#cfdfeb"/><stop offset=".022" stopColor="#fff" stopOpacity=".09"/>
        <stop offset=".93" stopColor="#fff" stopOpacity=".015"/><stop offset=".973" stopColor="#4e738e" stopOpacity=".26"/>
        <stop offset=".991" stopColor="#b7d3e6" stopOpacity=".58"/><stop offset="1" stopColor="#364b60"/>
      </linearGradient>
      <linearGradient id="case-base">
        <stop stopColor="#18222a"/><stop offset=".02" stopColor="#4d606b"/><stop offset=".07" stopColor="#465360"/><stop offset=".92" stopColor="#384753"/><stop offset="1" stopColor="#17212a"/>
      </linearGradient>
      <path id="housing" d="M4 110 Q3 57 48 45 L168 11 Q196 3 226 3 H775 Q807 3 831 11 L950 45 Q996 56 996 108 V676 Q996 737 934 737 H65 Q4 737 4 676Z"/>
    </defs>
    <use href="#housing" transform="translate(0 14)" fill="url(#case-base)" stroke="#131f2c" strokeWidth="3"/>
    <use href="#housing" transform="translate(0 4)" fill="#324559" stroke="#192937" strokeWidth="3"/>
    <use href="#housing" fill="url(#rim)" stroke="#b2c9da" strokeWidth="2"/>
    <use href="#housing" fill="url(#rim-edge)"/>
  </svg>
}

function Cable() {
  return <div aria-hidden="true" className="cable"><div/>
    <svg viewBox="0 0 300 420" preserveAspectRatio="none">
      <defs><linearGradient id="cord"><stop stopColor="#0d141c"/><stop offset=".3" stopColor="#37404a"/><stop offset="1" stopColor="#131921"/></linearGradient></defs>
      <path d="M16 -5 C5 213 233 187 249 421" stroke="black" strokeWidth="23" fill="none"/>
      <path d="M16 -5 C5 213 233 187 249 421" stroke="url(#cord)" strokeWidth="18" fill="none"/>
      <path d="M14 -5 C3 213 231 187 247 421" stroke="#a1aab5" strokeOpacity=".21" strokeWidth="4" fill="none"/>
    </svg>
  </div>
}

function Hardware(){
  const {sim,open,t,expand,expanded,minimize}=useUI()
  const stop=sim.power==='estop'
  return <>
    <Cable/><Shell/>
    <div className="case-grip" aria-hidden="true"/>
    <button type="button" className={'estop'+(stop?' latched':'')} data-testid="estop" title={stop?t('非常停止を解除','Release emergency stop'):t('非常停止','Emergency stop')}
      aria-label={stop?'非常停止を解除':'非常停止'} onClick={()=>{sim.emergency(); if(!sim.remote)open('init')}}>
      <span><svg viewBox="0 0 100 100" fill="currentColor" aria-hidden="true">
        {[0,120,240].map(n=><g key={n} transform={'rotate('+n+' 50 50)'}><path d="M20 31A36 36 0 0 1 67 19L66 21A34 34 0 0 0 22 32Z"/><path d="M62 14L74 23L59 23L65 20Z"/></g>)}
      </svg></span>
    </button>
    <button className={'power-key'+(sim.power==='off'?' off':'')} onClick={()=>open(sim.remote?'backend':'init')} title={t('ロボットの初期化','Initialize robot')} aria-label="電源"><Power/></button>
    <div className="case-brand">UNIVERSAL ROBOTS</div>
    <div className="case-tools">
      <button onClick={expand} aria-label={expanded?'元のサイズ':'ペンダントを拡大'} title={expanded?'元のサイズ':'ペンダントを拡大'}>{expanded?<Minimize2/>:<Maximize2/>}</button>
      <button onClick={minimize} aria-label="ペンダントをしまう" title="ペンダントをしまう"><Minus/></button>
    </div>
  </>
}

function Navigation(){
  const {t,sim,tab,changeTab,open,upload}=useUI()
  const links:[Tab,ReactNode,string][]=[
    ['run',<span className="run-symbol">UR</span>,t('実行','Run')],
    ['program',<ListTree/>,t('プログラム','Program')],
    ['installation',<ArmMark/>,t('設置設定','Installation')],
    ['move',<Move/>,t('移動','Move')],
    ['io',<CircuitBoard/>,'I/O'],['log',<Activity/>,t('ログ','Log')]]
  return <div className="ps-header">
    {links.map(([key,icon,name])=><button key={key} title={name} data-testid={'tab-'+key} className={key===tab?'current':''}
      aria-pressed={tab===key} onClick={()=>changeTab(key)}>{icon}<span>{name}</span></button>)}
    <div className="ps-file">
      <div><small>{t('プログラム','PROGRAM')}</small><b>{sim.currentProgram||'Untitled'}</b></div>
      <div><small>{t('設置設定','INSTALLATION')}</small><b>default</b></div>
    </div>
    <button disabled={sim.busy} onClick={()=>open('new')}><FilePlus2/><span>{t('新規…','New…')}</span></button>
    <button disabled={sim.busy} onClick={upload}><FolderOpen/><span>{t('開く…','Open…')}</span></button>
    <button onClick={()=>open('save')}><Save/><span>{t('保存…','Save…')}</span></button>
    <div className="ps-sim-id" title="ブラウザシミュレーター">SIM<br/>{sim.model}</div>
    <button className="ps-menu-toggle" aria-label="メニュー" onClick={()=>open('menu')}><Menu/></button>
  </div>
}

function BottomBar(){
  const {t,sim,lang,open}=useUI()
  const running=sim.status==='running'
  return <div className="ps-footer">
    <button className="ps-power" onClick={()=>open('init')}>
      <i className={'indicator '+sim.power}/>{powerLabels[lang][sim.power]}
    </button>
    <div className="ps-speed">
      <input aria-label={t('速度','Speed')} type="range" min="0" max="100" step="1" value={sim.speed}
        style={{'--value':sim.speed+'%'} as React.CSSProperties}
        onChange={e=>sim.setSpeed(Number(e.target.value))}/>
      <span>{t('速度','Speed')} {sim.speed}%</span>
    </div>
    <div className="ps-playback">
      <button data-testid="pendant-play" aria-label={running?'一時停止':'再生'} onClick={()=>sim.power==='normal'?sim.play():open('init')}>{running?<Pause/>:<Play/>}</button>
      <button disabled={running||sim.power!=='normal'} aria-label="ステップ実行" title="ステップ実行" onClick={()=>sim.play(true)}><StepForward/></button>
      <button data-testid="pendant-stop" disabled={!sim.busy&&!sim.jogging} aria-label="停止" onClick={()=>sim.stop()}><Square/></button>
    </div>
    <button className="ps-simulation" title={t('実行モード','Runtime')} onClick={()=>open('backend')}><span>Simulation</span><i/></button>
  </div>
}

function Initialize({close}:{close:()=>void}){
  const {sim,t,lang}=useUI()
  const off=sim.power==='off',idle=sim.power==='idle',estop=sim.power==='estop'
  const steps=[t('電源オフ','Power Off'),t('起動中','Booting'),t('待機中','Robot Idle'),t('ブレーキ解放','Brake Release'),t('稼働可能','Operational')]
  const index=estop||off?0:idle?2:4
  return <div className="init-layer">
    <section role="dialog" aria-label={t('ロボットの初期化','Initialize Robot')} className="init-dialog">
      <h2>{t('初期化','Initialize')}</h2>
      <h3>{t('ロボットの状態','Robot Status')}</h3>
      <div className="init-status">
        <div className="init-track">{steps.map((s,i)=><div key={s}>
          <i className={index===i?'lit '+sim.power:''}/>{estop&&i===0?t('非常停止','Emergency stop'):s}
        </div>)}</div>
        <div className="init-switch">
          <button disabled={estop||(!off&&!idle)} onClick={()=>sim.setPower(off?'idle':'normal')}>
            <i className="lit normal"/>{off||estop?t('オン','ON'):t('起動','START')}
          </button>
          <button disabled={off||estop} onClick={()=>sim.setPower('off')}><i className="lit off"/>{t('オフ','OFF')}</button>
        </div>
        <p>{estop?t('上部の赤いボタンをもう一度押すと解除できます。','Press the red button again to release.'):
          off?t('設置設定と有効荷重を確認して「オン」を押してください。','Confirm installation and payload, then press ON.'):
          idle?t('「起動」を押すとブレーキを解放します。','Press START to release the brakes.'):
          t('初期化が完了しました。「終了」で操作画面に戻ります。','The robot is ready. Press Exit to return.')}</p>
      </div>
      <div className="init-info">
        <div><h3>{t('有効荷重','Payload')}</h3><div>
          {t('アクティブな有効荷重','Active payload')}
          <b>✓　{t('有効荷重','Payload')}</b>
          <span>{sim.payload.toFixed(3)} kg</span>
        </div></div>
        <div><h3>{t('ロボット','Robot')}</h3>
          <div>{sim.model}　{powerLabels[lang][sim.power]}
            {off||estop?<strong>{t('電源を入れてください','Power ON the robot first')}</strong>:<RobotPreview/>}
          </div>
        </div>
      </div>
      <footer><button className="ps-primary" onClick={close}>{t('終了','Exit')}</button></footer>
    </section>
  </div>
}

function PendantDialog(){
  const {sim,open,dialog,changeTab,lang,setLang,save,t}=useUI()
  const [filename,setFilename]=useState(sim.name)
  const close=()=>open(null)
  switch(dialog){
    case 'init':return <Initialize close={close}/>
    case 'save':return <Popup title={t('名前を付けて保存','Save as')} close={close}>
      <div className="ps-edit"><label>URScript　<input value={filename} onChange={e=>setFilename(e.target.value)}/></label></div>
      <footer><button onClick={close}>{t('キャンセル','Cancel')}</button><button className="ps-primary" disabled={!filename.trim()} onClick={()=>{
        sim.name=filename.trim().replace(/\.(script|urscript|txt)$/i,'')+'.script';save();sim.emit();close()
      }}>{t('保存','Save')}</button></footer>
    </Popup>
    case 'new':return <Popup title={t('新規プログラム','New Program')} close={close}>
      <p>{t('編集中のプログラムを置き換えます。','This replaces the current program.')}</p>
      <footer><button onClick={close}>{t('キャンセル','Cancel')}</button><button className="ps-primary" onClick={()=>{sim.setProgram('def training():\nend\n','training.script','taught');changeTab('program');close()}}>{t('新規作成','Create')}</button></footer>
    </Popup>
    case 'menu':return <div className="ps-menu" role="menu">
      <button onClick={close}><X/> {t('閉じる','Close')}</button>
      <button onClick={()=>open('help')}><HelpCircle/> {t('ヘルプ','Help')}</button>
      <button onClick={()=>open('settings')}><Settings/> {t('設定','Settings')}</button>
      <button onClick={()=>open('init')}><Power/> {t('電源','Power')}</button>
    </div>
    case 'settings':return <Popup title={t('設定','Settings')} close={close}>
      <div className="ps-edit"><label>{t('表示言語','Language')}　<select value={lang} onChange={e=>setLang(e.target.value as typeof lang)}><option value="ja">日本語</option><option value="en">English</option></select></label></div>
      <footer><button className="ps-primary" onClick={close}>OK</button></footer>
    </Popup>
    default:return null
  }
}

function BrowserPanel(){
  const {sim,t,tab,changeTab,dialog}=useUI()
  const [teaching,setTeaching]=useState<'movej'|'movel'|null>(null)
  useEffect(()=>{if(tab!=='move')setTeaching(null)},[tab])
  return <div className="ps-screen">
    <Navigation/>
    <div className="ps-center">
      {tab==='move'&&<MoveTab/>}
      {tab==='program'&&<ProgramTab startTeach={kind=>{setTeaching(kind);changeTab('move')}}/>}
      {tab==='run'&&<RunTab/>}
      {tab==='installation'&&<InstallationTab/>}
      {tab==='io'&&<IOTab/>}
      {tab==='log'&&<LogTab/>}
      {teaching&&tab==='move'&&<div className="ps-teach">
        <button onClick={()=>changeTab('program')}>{t('キャンセル','Cancel')}</button>
        <button className="ps-primary" disabled={!sim.ready} onClick={()=>{teach(sim,teaching);changeTab('program')}}>{t('位置を登録','Set waypoint')} <ChevronRight/></button>
      </div>}
    </div>
    <BottomBar/>
    {dialog&&<PendantDialog key={dialog}/>}
    {sim.popup&&<Popup title="Popup" close={()=>{sim.popup='';sim.emit()}}><p>{sim.popup}</p><footer><button className="ps-primary" onClick={()=>sim.play()}>{t('続行','Continue')}</button></footer></Popup>}
  </div>
}

export default function Pendant({hidden,remotePanel}:{hidden:boolean,remotePanel?:ReactNode}){
  const {expanded,sim}=useUI()
  return <aside className={'pendant'+(expanded?' expanded':'')+(hidden?' hidden':'')} aria-label="ティーチペンダント" aria-hidden={hidden}>
    <div className="hardware">
      <Hardware/>
      <div className="display">
        {sim.remote?remotePanel:(!hidden&&<BrowserPanel/>)}
      </div>
    </div>
  </aside>
}
