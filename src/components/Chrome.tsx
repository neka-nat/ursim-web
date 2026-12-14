import { useEffect, useState, type ReactNode } from 'react'
import {
  Axis3d, Box, Check, ChevronDown, CircleHelp, CodeXml, Crosshair, Factory, FileCode2, Fullscreen, Globe2, Grid3X3, Layers3,
  Maximize, Minimize, Minus, Monitor, Move3d, Pause, Play, Plus, RotateCcw, RotateCw, Server, Spline, Square, Tablet, Warehouse, X
} from 'lucide-react'
import { ArmMark } from './Pendant'
import { powerLabels, statusLabels, useUI } from './common'
import { type CameraPreset, type World } from '../scene/world'
import { models, robotIds } from '../sim/kinematics'
import { canPlace, environmentNames, ORIGIN, type Environment, type Pose2D } from '../sim/task'
import type { Official } from '../official'
import type { Simulator } from '../sim/simulator'

const views:Record<CameraPreset,string>={iso:'標準',front:'正面',side:'側面',top:'上面',wide:'全体',tool:'手先'}
const environments:Environment[]=['factory','warehouse']
export type Popover = 'env'|'robot'|'camera'|null

export function TopBar({visible,toggle,pop,show,place}:{visible:boolean,toggle:()=>void,pop:Popover,show:(v:Popover)=>void,place:()=>void}){
  const {sim,open,dialog}=useUI()
  const [full,setFull]=useState(!!document.fullscreenElement)
  useEffect(()=>{
    const sync=()=>setFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange',sync)
    return ()=>document.removeEventListener('fullscreenchange',sync)
  },[])
  const changeFull=async()=>{
    try{if(document.fullscreenElement)await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()}
    catch{sim.notify('このブラウザでは全画面表示を利用できません')}
  }
  return <header className="topbar">
    <div className="brand"><ArmMark/><strong>URSim <span>Web</span></strong></div>
    <i className="divider"/>
    <div className="header-controls">
      <div className="with-pop" data-popover>
        <button className="bar-button" data-testid="environment" aria-expanded={pop==='env'} aria-label="環境を選択" disabled={sim.busy||sim.placement||sim.remote} onClick={()=>show(pop==='env'?null:'env')}>
          {sim.env==='factory'?<Factory/>:<Warehouse/>}<span>{environmentNames[sim.env]}</span><ChevronDown className="chevron"/>
        </button>
        {pop==='env'&&<div className="popover source-select"><h3>作業環境</h3>{environments.map(key=>
          <button className={key===sim.env?'chosen':''} key={key} onClick={()=>{if(key!==sim.env)sim.setModel(sim.model,key);show(null)}}>
            {key==='factory'?<Factory/>:<Warehouse/>}<span>{environmentNames[key]}<small>{key==='factory'?'部品のピック＆プレース':'荷物のパレタイズ'}</small></span>{sim.env===key&&<Check/>}
          </button>)}</div>}
      </div>
      <div className="with-pop" data-popover>
        <button className="bar-button" data-testid="model" aria-label="ロボットを選択" aria-expanded={pop==='robot'} disabled={sim.busy||sim.placement} onClick={()=>show(pop==='robot'?null:'robot')}>
          <ArmMark/><span>{sim.model}</span><ChevronDown className="chevron"/>
        </button>
        {pop==='robot'&&<div className="popover source-select">
          <h3>Universal Robots · e-Series</h3>
          {robotIds.map(id=><button key={id} disabled={sim.remote} className={id===sim.model?'chosen':''} onClick={()=>{if(sim.model!==id)sim.setModel(id,sim.env);show(null)}}>
            <ArmMark/><span>{id}<small>{models[id].kg} kg　/　{models[id].reach} mm</small></span>{id===sim.model&&<Check/>}
          </button>)}
          {sim.remote&&<p>機種変更は公式セッションの終了後に行えます。</p>}
        </div>}
      </div>
      <button className={'bar-button place-button'+(sim.placement?' active':'')} title="ロボットを配置" aria-label="ロボットを配置" disabled={sim.busy||sim.remote} onClick={place}><Move3d/><span>配置</span></button>
    </div>
    <div className="bar-spacer"/>
    <div className="header-controls right">
      <button className={'bar-button script-button'+(dialog==='script'?' active':'')} aria-label="URScript" data-testid="open-script" disabled={sim.placement} onClick={()=>open(dialog==='script'?null:'script')}><CodeXml/><span>URScript</span></button>
      <button className={'bar-button pendant-button'+(visible?' active':'')} aria-pressed={visible} aria-label="ティーチペンダント" data-testid="toggle-pendant" disabled={sim.placement} onClick={toggle}><Tablet/><span>ペンダント</span></button>
    </div>
    <i className="divider"/>
    <div className="bar-utils">
      <button title="ヘルプ" aria-label="ヘルプ" onClick={()=>open('help')}><CircleHelp/></button>
      {document.fullscreenEnabled&&<button title="全画面表示" aria-label="全画面表示" onClick={changeFull}>{full?<Minimize/>:<Maximize/>}</button>}
    </div>
  </header>
}

export function CameraTools({world,pop,show,reset}:{world:World|null,pop:Popover,show:(v:Popover)=>void,reset:()=>void}){
  const {sim}=useUI()
  const [view,setView]=useState<CameraPreset>('iso')
  useEffect(()=>setView('iso'),[sim.model,sim.env])
  function change(key:CameraPreset) {world?.setPreset(key);setView(key);show(null)}
  return <div className="camera-tools">
    <div className="with-pop" data-popover>
      <button className="view-picker" aria-label="カメラ視点" aria-expanded={pop==='camera'} onClick={()=>show(pop==='camera'?null:'camera')}><Box/><span>{views[view]}</span><ChevronDown className="chevron"/></button>
      {pop==='camera'&&<div className="popover camera-select"><h3>カメラ視点</h3>{(Object.keys(views) as CameraPreset[]).map(key=>
        <button key={key} onClick={()=>change(key)}>{views[key]}{key===view&&<Check/>}</button>)}</div>}
    </div>
    <i className="divider"/>
    <button title="縮小" aria-label="カメラを引く" onClick={()=>world?.zoom(1.17)}><Minus/></button>
    <button title="拡大" aria-label="カメラを近づける" onClick={()=>world?.zoom(.85)}><Plus/></button>
    <button title="視点を戻す" aria-label="視点を戻す" onClick={()=>change('iso')}><Fullscreen/></button>
    <i className="divider"/>
    <button className={sim.showAxes?'on':''} aria-pressed={sim.showAxes} title="TCP 座標軸" aria-label="TCP 座標軸" onClick={()=>{sim.showAxes=!sim.showAxes;sim.onVisualChange();sim.emit()}}><Axis3d/></button>
    <button className={sim.showTrail?'on':''} aria-pressed={sim.showTrail} title="TCP 軌跡" aria-label="TCP 軌跡" onClick={()=>{sim.showTrail=!sim.showTrail;sim.trail=[];sim.onVisualChange();sim.emit()}}><Spline/></button>
    <i className="divider"/>
    <button title="作業をリセット" aria-label="作業をリセット" disabled={sim.busy} onClick={reset}><RotateCcw/></button>
  </div>
}

export function StatusBar({showPower,showFile}:{showPower:()=>void,showFile:()=>void}){
  const {sim,open}=useUI()
  const pose=sim.pose
  const running=sim.status==='running'
  const mode=sim.remote?'公式 URSim':'ブラウザ'
  return <footer className="statusbar">
    <button className="state" disabled={sim.placement} onClick={showPower} title="ロボットの状態"><i className={'status-dot '+sim.power}/>{sim.remote&&!sim.remoteReady?'起動中':sim.power==='normal'&&sim.remoteReduced?'低減モード':powerLabels.ja[sim.power]}</button>
    <i className="divider"/>
    <div className="tcp-values"><b>TCP</b>{['X','Y','Z'].map((axis,i)=><span key={axis}><i>{axis}</i>{(pose[i]*1000).toFixed(1)}</span>)}<b>mm</b></div>
    <div className="bar-spacer"/>
    <div className="program-status">
      <button className="file-name" disabled={sim.placement} onClick={showFile}><FileCode2/><span>{sim.name}</span></button>
      <span className={'running-label '+sim.status}>{sim.remoteLoading?'読込中':statusLabels.ja[sim.status]}{sim.line&&sim.busy?' L'+sim.line:''}</span>
      <button className="transport" aria-label={running?'プログラム一時停止':'プログラム再生'} title={running?'一時停止':'プログラムを再生'}
        disabled={sim.remoteLoading||sim.placement||sim.power!=='normal'} onClick={()=>running?sim.pause():sim.play()}>{running?<Pause/>:<Play/>}</button>
      <button className="transport stop" data-testid="stop-all" title="停止 (Esc)" aria-label="すべて停止" onClick={()=>sim.stop()}><Square/></button>
    </div>
    <i className="divider"/>
    <button className="backend-select" disabled={sim.placement} aria-label="実行モード" data-testid="backend" onClick={()=>open('backend')}>{sim.remote?<Server/>:<Monitor/>}<span>{mode}</span><ChevronDown className="chevron"/></button>
  </footer>
}

export function moveBase(sim:Simulator,world:World|null,base:Pose2D) {
  if(!canPlace(sim.model,sim.env,base))return false
  sim.base={...base}
  world?.sync()
  sim.emit()
  return true
}
export function Placement({finish,world}:{finish:(apply:boolean)=>void,world:World|null}){
  const {sim}=useUI()
  const [message,setMessage]=useState('')
  const modify=(p:Pose2D)=>{
    if(!moveBase(sim,world,p)) setMessage('台の内側で、治具と重ならない場所を選択してください。')
    else setMessage('')
  }
  return <div className="placement panel">
    <header><Move3d/>ロボットを配置<button aria-label="配置をキャンセル" onClick={()=>finish(false)}><X/></button></header>
    <p>作業台をクリックするか、ドラッグしてベースを移動します。</p>
    <div className="xy-entry">{(['x','y'] as const).map(axis=><label key={axis}>{axis.toUpperCase()}
      <input key={sim.base[axis]} type="number" aria-label={'設置 '+axis.toUpperCase()} defaultValue={Math.round(sim.base[axis]*1000)}
        onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}
        onBlur={e=>{
          modify({...sim.base,[axis]:Math.round(e.target.valueAsNumber)/1000})
          e.currentTarget.value=String(Math.round(sim.base[axis]*1000))
        }}/>mm</label>)}</div>
    <label className="yaw"><RotateCw/> 回転 <input type="range" min="-180" max="180" step="1" value={sim.base.yaw}
      onChange={e=>modify({...sim.base,yaw:+e.target.value})}/><b>{sim.base.yaw}°</b></label>
    <p className={message||!sim.canTransfer?'warn':'ok'}>{message||(!sim.canTransfer?'移載サンプルの目標に届きません。':'移載サンプルの目標に到達できます。')}</p>
    <footer><button className="quiet" onClick={()=>modify(ORIGIN)}>初期位置</button><button className="primary" data-testid="place-apply" onClick={()=>finish(true)}>配置を確定</button></footer>
  </div>
}

function Modal({title,children}:{title:string,children:ReactNode}) {
  const {open}=useUI()
  return <div className="modal-cover" onClick={e=>{if(e.target===e.currentTarget)open(null)}}>
    <section className="panel modal" role="dialog" aria-modal="true" aria-label={title}>
      <header>{title}<button aria-label="閉じる" onClick={()=>open(null)}><X/></button></header>
      {children}
    </section>
  </div>
}

export function WorkDialogs({official,launch,pendantVisible}:{official:Official|null,launch:()=>void,pendantVisible:boolean}) {
  const {dialog,open,sim}=useUI()
  const localNote='このページではブラウザモードを利用できます。公式 URSim は Docker を用意し、ローカルで npm start を実行して開いてください。'
  if(sim.popup&&!pendantVisible)return <div className="modal-cover">
    <section className="panel modal" role="dialog" aria-modal="true" aria-label="URScript Popup">
      <header>URScript</header>
      <p>{sim.popup}</p>
      <footer>
        <button className="quiet" onClick={()=>sim.stop()}>停止</button>
        <button className="primary" onClick={()=>sim.play()}>続行</button>
      </footer>
    </section>
  </div>
  if(dialog==='reset')return <Modal title="作業をリセット">
    <p>ワークを最初の位置に戻します。編集中のプログラムは残ります。</p>
    <footer><button className="quiet" onClick={()=>{sim.resetTask();open(null)}}>ワークのみ</button>
      {!sim.remote&&<button className="primary" onClick={()=>{sim.resetTask(true);open(null)}}>ロボットとワーク</button>}</footer>
  </Modal>
  if(dialog==='backend'||dialog==='closeRemote')return <Modal title="実行モード">
    <div className="runtime-options">
      <button className={!sim.remote?'picked':''} onClick={()=>open(sim.remote?'closeRemote':null)}>
        <Globe2/><span><b>ブラウザ</b><small>インストール不要の練習用シミュレーター。主要な移動命令と I/O、教示に対応します。</small></span>{!sim.remote&&<Check/>}</button>
      <button data-testid="launch-official" className={sim.remote?'picked':''} disabled={!official||sim.busy||sim.placement} onClick={sim.remote?()=>open(null):launch}>
        <Server/><span><b>公式 URSim　/　{sim.model}</b><small>{!official?'ローカル専用':sim.remote?'PolyScope 5 のセッションを使用中です。':'ローカルの Docker で PolyScope 5 を起動します。公式画面で操作し、URScript を実行できます。'}</small></span>{sim.remote&&<Check/>}</button>
    </div>
    {!official?<p className="note">{localNote}</p>:dialog==='closeRemote'?<>
      <p>仮想コントローラーを終了します。公式画面内のファイルと未保存の設定は破棄されます。</p>
      <footer><button className="quiet" onClick={()=>open(null)}>キャンセル</button><button className="primary" data-testid="end-official" onClick={()=>{official.disconnect();open(null)}}>終了して切り替え</button></footer>
    </>:<p className="note">{sim.remote?'起動時は画面の案内を確認し、左下の Power off → ON → START で初期化します。終了時に公式画面の設定とファイルは破棄されます。':'公式モードには npm start とローカルの公式イメージが必要です。初回は docker pull universalrobots/ursim_e-series で取得してください。実機への通信機能はありません。'}</p>}
  </Modal>
  if(dialog==='help') return <Modal title="操作ガイド">
    <div className="guide">
      <h3><Layers3/> 移載を試す</h3>
      <p>ペンダント下部の ▶ で開始します。DO0 でグリッパーが開閉し、手前のワークを移載します。「URScript」→「サンプル」では 3 個の積み上げも選べます。<RotateCcw/> でワークを戻せます。</p>
      <h3><Move3d/> 手動操作と教示</h3>
      <p>「移動」の青い矢印を長押しするか数値を選びます。「新規」→「プログラム」→「位置を教示」で姿勢を順番に記録できます。「I/O」のデジタル出力 0 で把持します。</p>
      <h3><Crosshair/> 視点と設置</h3>
      <p>左ドラッグで回転、右ドラッグで平行移動、ホイールでズーム。タッチでは 1 本指で回転、2 本指で移動・拡縮。「配置」でベースの位置と向きを変えます。</p>
      <h3><Grid3X3/> URScript と公式モード</h3>
      <p>ファイルを画面にドロップするか、上部の「URScript」で編集します。読込時には実行されません。{official?'右下のモード選択から、公式 URSim に切り替えられます。':localNote}</p>
      <p className="note">Esc で停止。ペンダントの赤いボタンは模擬非常停止です。ブラウザ版では解除後に「オン」→「起動」で復帰します。実機の検証や安全判定には使用できません。</p>
    </div>
  </Modal>
  return null
}
