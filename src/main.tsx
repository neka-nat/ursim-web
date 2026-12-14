import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { CheckCircle2, FileUp, LoaderCircle, X, TriangleAlert } from 'lucide-react'
import { Vector3, type Group, type Quaternion } from 'three'
import { World } from './scene/world'
import { Simulator } from './sim/simulator'
import { MAX_BYTES } from './sim/parser'
import { type Pose2D } from './sim/task'
import { Official, OfficialScreen } from './official'
import Pendant from './components/Pendant'
import ScriptEditor from './components/ScriptEditor'
import { UI, downloadText, type Tab, type Language, type Dialog } from './components/common'
import { CameraTools, Placement, StatusBar, TopBar, WorkDialogs, moveBase, type Popover } from './components/Chrome'
import './components/tabs.css'
import './style.css'
import './responsive.css'

// Keep the Docker/PolyScope client out of all hosted and single-file builds.
const localBridge = import.meta.env.MODE !== 'static' && location.protocol === 'http:'
  && ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)

function drawGizmo(el:SVGSVGElement|null,camera:Quaternion){
  if(!el)return
  const basis=camera.clone().invert()
  for(let axis=0;axis<3;axis++) {
    const v=new Vector3().setComponent(axis,1).applyQuaternion(basis)
    const g=el.children[axis]
    const x=46+v.x*32,y=46-v.y*32
    g.children[0].setAttribute('x2',String(x))
    g.children[0].setAttribute('y2',String(y))
    g.children[1].setAttribute('transform','translate('+x+' '+y+')')
  }
}

function App(){
  const [sim]=useState(()=>new Simulator())
  const [official]=useState(()=>localBridge ? new Official(sim) : null)
  useSyncExternalStore(sim.subscribe,sim.snapshot)
  const view=useRef<HTMLCanvasElement>(null)
  const gizmo=useRef<SVGSVGElement>(null)
  const world=useRef<World|null>(null)
  const uploadInput=useRef<HTMLInputElement>(null)
  const [asset,setAsset]=useState<Group|null>(null)
  const [error,setError]=useState('')
  const [tab,setTab]=useState<Tab>('move')
  const [dialog,setDialog]=useState<Dialog>(null)
  const [visible,setVisible]=useState(true)
  const [expanded,setExpanded]=useState(false)
  const [lang,setLang]=useState<Language>('ja')
  const [pop,show]=useState<Popover>(null)
  const [dragging,setDragging]=useState(false)
  const [previous,setPrevious]=useState<Pose2D|null>(null)
  const [portrait,setPortrait]=useState(false)
  const script=dialog==='script'
  const displayPad=visible&&!script&&!sim.placement
  const enlarged=displayPad&&expanded
  const t=(ja:string,en:string)=>lang==='ja'?ja:en
  const changeTab=(value:Tab)=>{
    sim.endJog()
    sim.freedrive=false
    sim.onVisualChange()
    setTab(value)
    setDialog(null)
    show(null)
  }
  const open=(value:Dialog)=>{
    sim.endJog()
    if(value!==null) {
      sim.freedrive=false;sim.onVisualChange()
    }
    show(null)
    setDialog(value)
    if(value==='init'){setVisible(true);setExpanded(false)}
    if(value==='script')setExpanded(false)
  }
  const togglePendant=()=>{
    sim.endJog()
    sim.freedrive=false
    setVisible(!displayPad)
    setExpanded(false)
    open(null)
    if(displayPad&&!sim.busy)sim.notify('作業台のペンダントをクリックすると開けます',2.8)
  }

  useLayoutEffect(()=>{
    let scene:World
    try{scene=new World(view.current!,sim)}
    catch(e){setError('WebGL 2 での描画を開始できません。ブラウザのハードウェアアクセラレーションを確認してください。');console.error(e);return}
    world.current=scene
    scene.onReady=asset=>setAsset(asset)
    scene.onError=message=>setError(message)
    scene.onPendant=()=>{setDialog(null);setVisible(true);setExpanded(false)}
    scene.onPlace=(x,y)=>moveBase(sim,scene,{...sim.base,x:Math.round(x*1000)/1000,y:Math.round(y*1000)/1000})
    scene.onDrag=d=>sim.drag(d)
    scene.onOrient=q=>{
      drawGizmo(gizmo.current,q)
      const right=new Vector3(1,0,0).applyQuaternion(q)
      sim.viewYaw=Math.atan2(right.y,right.x)
    }
    sim.onVisualChange=()=>scene.sync()
    sim.onSceneChange=()=>{setAsset(null);setError('');void scene.load()}
    void scene.load()
    let frame=0,previousTime=performance.now()
    const render=(time:number)=>{
      const dt=Math.min(.12,Math.max(0,(time-previousTime)/1000))
      previousTime=time
      if(!document.hidden)sim.tick(dt)
      frame=requestAnimationFrame(render)
    }
    frame=requestAnimationFrame(render)
    const onHidden=()=>{if(document.hidden)sim.interrupt()}
    const close=()=>{if(sim.remote)official?.disconnect()}
    window.addEventListener('blur',sim.interrupt)
    window.addEventListener('pagehide',close)
    document.addEventListener('visibilitychange',onHidden)
    return ()=>{
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange',onHidden)
      window.removeEventListener('blur',sim.interrupt)
      window.removeEventListener('pagehide',close)
      close();scene.dispose();world.current=null
    }
  },[sim,official])
  useLayoutEffect(()=>{
    const panel=document.querySelector(sim.placement?'.placement':script?'.script-editor':'.pendant')
    const resize=()=>{
      const w=view.current!.clientWidth,h=view.current!.clientHeight
      const column=(w<880 && h>w*.8)||h>w*1.03
      setPortrait(column)
      let right=0,bottom=0
      const bounds=panel?.getBoundingClientRect()
      if(!enlarged&&(displayPad||script||sim.placement)&&bounds){
        if(column||(sim.placement&&w<=680))bottom=Math.min(h*.64,h-(bounds.top-view.current!.getBoundingClientRect().top)+8)
        else if(sim.placement&&w>=1280)right=0
        else right=Math.min(w*.615,w-bounds.left+8)
      }
      world.current?.resize(right,bottom,!displayPad&&!script)
    }
    const observer=new ResizeObserver(resize)
    observer.observe(view.current!)
    if(panel)observer.observe(panel)
    resize()
    return ()=>observer.disconnect()
  },[displayPad,enlarged,script,portrait,sim.placement])

  useLayoutEffect(()=>world.current?.sync(),[sim.power,sim.status])
  const finishPlacement=(apply:boolean)=>{
    if(!apply&&previous)sim.base=previous
    if(apply)sim.commitBase(sim.base)
    else {sim.placement=false;sim.onVisualChange();sim.emit()}
    setPrevious(null)
    setExpanded(false)
    setVisible(true)
    world.current?.setPreset('iso',true)
  }
  const place=()=>{
    if(sim.placement){finishPlacement(false);return}
    if(sim.remote||sim.busy)return
    open(null);sim.endJog();sim.freedrive=false;sim.message=''
    setPrevious({...sim.base});sim.placement=true
    world.current?.setPreset('wide',true)
    sim.onVisualChange()
    sim.emit()
  }
  useEffect(()=>{
    const onKey=(e:KeyboardEvent)=>{
      if(e.key!=='Escape')return
      if(sim.busy||sim.jogging||sim.freedrive||sim.remote)sim.stop()
      if(sim.placement)finishPlacement(false)
      else if(pop)show(null)
      else if(dialog)open(null)
      else if(enlarged)setExpanded(false)
      else if(sim.error)sim.clearError()
    }
    const outside=(e:PointerEvent)=>{if(!(e.target as Element).closest('[data-popover]'))show(null)}
    window.addEventListener('keydown',onKey,true)
    window.addEventListener('pointerdown',outside)
    return ()=>{window.removeEventListener('keydown',onKey,true);window.removeEventListener('pointerdown',outside)}
  },[dialog,enlarged,pop,previous,sim])
  const loadFile=async(file:File|undefined)=>{
    if(!file)return
    if(sim.busy||sim.placement){sim.notify('停止してから読み込んでください');return}
    if(file.size>MAX_BYTES){sim.notify('256 KB 以下の URScript を選択してください');return}
    if(!/\.(script|urscript|txt)$/i.test(file.name)){sim.notify('拡張子 .script / .urscript / .txt のファイルに対応しています');return}
    try{
      const source=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()).replace(/\r\n?/g,'\n')
      if(source.includes('\0'))throw new Error()
      if(sim.busy||sim.placement)return
      sim.setProgram(source,file.name)
      open('script')
    }catch{sim.notify('UTF-8 のテキストファイルを選択してください')}
  }
  const upload=()=>uploadInput.current?.click()
  const save=()=>downloadText(sim.source,sim.name)
  const launch=()=>{setExpanded(false);setVisible(true);open(null);official?.launch()}
  const expand=()=>{sim.endJog();setExpanded(!expanded)}
  const overlay=error||sim.error||sim.message||(sim.freedrive?'フリードライブ　作業画面をドラッグして手先を移動':'')
  return <UI.Provider value={{sim,asset,tab,changeTab,lang,setLang,t,dialog,open,upload,save,expand,expanded,minimize:togglePendant}}>
    <div className={'app'+(portrait?' portrait':'')} data-ready={asset?'1':'0'} data-model={sim.model} data-env={sim.env} data-status={sim.status}
      onDragOver={e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();setDragging(true)}}}
      onDragLeave={e=>{if(!e.relatedTarget)setDragging(false)}}
      onDrop={e=>{e.preventDefault();setDragging(false);void loadFile(e.dataTransfer.files[0])}}>
      <input hidden type="file" accept=".script,.urscript,.txt" data-testid="file" ref={uploadInput}
        onChange={e=>{void loadFile(e.target.files?.[0]);e.target.value=''}}/>
      <TopBar visible={displayPad} toggle={togglePendant} pop={pop} show={show} place={place}/>
      <main className={'workspace'+(enlarged?' enlarged':'')+(script?' editing':'')+(displayPad?' showing':'')}>
        <canvas className="viewport" ref={view} aria-label="3D ロボット作業環境"/>
        <div className="vignette"/>
        {!asset&&!error&&<div className="loading"><LoaderCircle className="spin"/>{sim.model} を読み込み中…</div>}
        {!sim.placement&&!enlarged&&<div className="view-hud">
          <svg viewBox="0 0 92 92" ref={gizmo} className="axis-gizmo" aria-label="ワールド座標軸">
            {['X','Y','Z'].map(axis=><g key={axis}><line x1="46" y1="46"/><g><circle r="9"/><text textAnchor="middle" y="4">{axis}</text></g></g>)}
          </svg>
          <CameraTools world={world.current} pop={pop} show={show} reset={()=>open('reset')}/>
        </div>}
        <Pendant hidden={!displayPad} remotePanel={localBridge&&official&&<OfficialScreen session={official}/>}/>
        {script&&<ScriptEditor/>}
        {sim.placement&&<Placement finish={finishPlacement} world={world.current}/>}
        {overlay&&(!script||!sim.error)&&!sim.placement&&<div role="status" className={'toast'+(error||sim.error?' bad':'')}>
          {error||sim.error?<TriangleAlert/>:null}<span>{overlay}</span>
          <button aria-label="通知を閉じる" onClick={()=>{sim.message='';setError('');sim.clearError()}}><X/></button>
        </div>}
        {sim.pieces.delivered>0&&!overlay&&!sim.placement&&!enlarged&&<button className="task-done" data-testid={sim.pieces.delivered>=sim.goal?'task-done':'task-progress'} onClick={()=>{if(!sim.busy)sim.resetTask()}} disabled={sim.busy}>
          <CheckCircle2/> {sim.pieces.delivered>=sim.goal?'移載完了':'移載中'}
          {sim.goal===3&&'　'+sim.pieces.delivered+' / 3'}{!sim.busy&&<span>ワークを戻す</span>}
        </button>}
        <WorkDialogs official={official} launch={launch} pendantVisible={displayPad}/>
        {dragging&&<div className="drop-target"><FileUp/>URScript をここにドロップ</div>}
      </main>
      <StatusBar showFile={()=>open(script?null:'script')} showPower={()=>open(sim.remote?'backend':'init')}/>
    </div>
  </UI.Provider>
}
createRoot(document.getElementById('root')!).render(<App/>)
