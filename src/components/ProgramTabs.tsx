import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Copy, FileCode2, FolderOpen, Pause, Play, Square, Trash2, Undo2 } from 'lucide-react'
import { display } from '../sim/interpreter'
import { list } from '../sim/task'
import { appendLine, editable, instruction, motionText, rateScale, waypoint, type Editable } from '../sim/teaching'
import { DEG, GRIPPER, ZERO, inverse, fromPose, inRange, models } from '../sim/kinematics'
import type { Simulator } from '../sim/simulator'
import { Hold, jointNames, jointProportion, Panel, poseNames, statusLabels, useUI } from './common'
import RobotPreview from './RobotPreview'

function Variables(){
  const {sim,t}=useUI()
  return <div className="var-list">
    <table><thead><tr><th>{t('名前','Name')}</th><th>{t('値','Value')}</th></tr></thead>
      <tbody>{[...sim.variables.entries()].map(([name,value])=>
        <tr key={name}><td>{name}</td><td>{display(value)}</td></tr>)}</tbody>
    </table>
  </div>
}

export function RunTab(){
  const {sim,t,lang,upload}=useUI()
  return <div className="ps-run">
    <div>
      <Panel title={t('プログラム','Program')}>
        <strong>{sim.currentProgram}</strong>
        <button className="ps-primary" onClick={upload} disabled={sim.busy}><FolderOpen/>{t('プログラムの読込','Load Program')}</button>
        <span>{t('ステータス','Status')}</span>
        <b>{statusLabels[lang][sim.status]}</b>
        <span>{sim.elapsed.toFixed(1)} s {sim.busy&&sim.line>0?'  /  L'+sim.line:''}</span>
      </Panel>
      <Panel title={t('制御','Control')}>
        <div><button aria-label="再生 / 一時停止" onClick={()=>sim.play()}>{sim.status==='running'?<Pause/>:<Play/>}</button>
          <button aria-label="停止" disabled={!sim.busy} onClick={()=>sim.stop()}><Square/></button>
        </div>
      </Panel>
    </div>
    <Panel title={t('変数','Variables')}><Variables/></Panel>
  </div>
}

function CommandInputs({node,apply}:{node:Editable,apply:(value:Editable)=>void}){
  const {sim,t}=useUI()
  const scale=node.kind==='movej'||node.kind==='movel'?rateScale(node.kind):1
  const units=node.kind==='movej'?'°':'mm'
  const asInput=(value:number)=>String(Number((value*scale).toFixed(3)))
  const [speed,setSpeed]=useState('speed' in node?asInput(node.speed):'')
  const [accel,setAccel]=useState('accel' in node?asInput(node.accel):'')
  const [wait,setWait]=useState(node.kind==='wait'?String(node.seconds):'')
  const locked=sim.busy
  if(node.kind==='wait')return <label>{t('待機時間','Wait')}
    <input type="number" aria-label={t('待機時間','Wait')} min={0} step=".1" disabled={locked} value={wait} onChange={e=>setWait(e.target.value)}/> s
    <button disabled={locked||!wait||!(+wait>=0&&+wait<=86400)} onClick={()=>apply({...node,seconds:+wait})}>{t('適用','Apply')}</button>
  </label>
  if(node.kind==='output')return <label>{t('デジタル出力','Digital output')}
    <select disabled={locked} aria-label={t('出力番号','Output number')} value={node.channel} onChange={e=>apply({...node,channel:+e.target.value})}>
      {Array.from({length:8},(_,i)=><option key={i} value={i}>DO{i}</option>)}
    </select>
    <button disabled={locked} onClick={()=>apply({...node,value:!node.value})}>{node.value?'ON → OFF':'OFF → ON'}</button>
  </label>
  const invalid=[speed,accel].some(v=>!Number.isFinite(+v)||+v<=0)
  // Keep the full stored precision for any fields the operator did not change.
  const rate=(s:string,v:number)=>s===asInput(v)?v:Number((+s/scale).toPrecision(10))
  return <div className="waypoint-rates">
    <label>{t('速度','Speed')}<input type="number" aria-label={t('移動速度','Move speed')} step="any" min={0} value={speed} disabled={locked} onChange={e=>setSpeed(e.target.value)}/>{units}/s</label>
    <label>{t('加速度','Acceleration')}<input type="number" aria-label={t('移動加速度','Move acceleration')} step="any" min={0} value={accel} disabled={locked} onChange={e=>setAccel(e.target.value)}/>{units}/s²</label>
    <button disabled={locked||invalid} onClick={()=>apply({...node,speed:rate(speed,node.speed),accel:rate(accel,node.accel)})}>{t('適用','Apply')}</button>
  </div>
}

function selectedTarget(sim:Simulator,text:string){
  const match=/^\s*move[jl]\(\s*(p?)\[([^\]]+)\]/.exec(text)
  if(!match)return null
  const nums=match[2].split(',').map(Number)
  if(nums.length!==6 || nums.some(n=>!Number.isFinite(n)))return null
  return match[1]?inverse(sim.model,fromPose(nums),sim.q,sim.tcp):inRange(sim.model,nums)?nums:null
}

export function ProgramTab({startTeach}:{startTeach:(kind:'movej'|'movel')=>void}){
  const {sim,t,open}=useUI()
  const lines=useMemo(()=>sim.source.trimEnd().split('\n'),[sim.source])
  const [selected,setSelected]=useState(()=>sim.kind==='taught'?Math.max(0,lines.length-(lines.at(-1)?.trim()==='end'?2:1)):0)
  const [mode,setMode]=useState(0)
  const [basic,setBasic]=useState(true)
  const [kind,setKind]=useState<'movej'|'movel'>('movej')
  const [previous,setPrevious]=useState('')
  const tree=useRef<HTMLDivElement>(null)
  const current=sim.busy&&sim.line?sim.line-1:Math.min(selected,lines.length-1)
  const text=lines[current]||''
  const node=editable(text)
  const start=Math.floor(current/400)*400
  const locked=sim.busy
  const target=selectedTarget(sim,text)
  const movable=current>0 && current<lines.length-1 && !locked
  useEffect(()=>{
    tree.current?.querySelector('.selected')?.scrollIntoView({block:'nearest'})
  },[current])
  const update=(source:string,index=selected)=>{
    setPrevious(sim.source)
    sim.setProgram(source,sim.name,'taught')
    setSelected(Math.max(0,index))
  }
  const apply=(value:Editable)=>{
    const rows=[...lines]
    rows[current]=instruction(value)
    update(rows.join('\n')+'\n',current)
  }
  const insert=(line:string)=>{
    const source=appendLine(sim.source,line)
    const rows=source.trimEnd().split('\n')
    update(source,rows.length-(rows.at(-1)?.trim()==='end'?2:1))
  }
  const shift=(d:number)=>{
    const rows=[...lines]
    const [s]=rows.splice(current,1)
    rows.splice(current+d,0,s)
    update(rows.join('\n')+'\n',current+d)
  }
  const lineLabel=(line:string)=>{
    const command=line.trim()
    if(command.startsWith('def '))return t('ロボットプログラム','Robot Program')
    if(command.startsWith('movej('))return 'MoveJ'
    if(command.startsWith('movel('))return 'MoveL'
    if(command.startsWith('sleep('))return t('待機 ','Wait ')+command.slice(6,-1)+' s'
    if(command.startsWith('set_standard_digital_out('))return 'Set DO '+command.slice(25,-1)
    return command
  }
  return <div className="ps-program">
    <div className="program-list">
      <button className="group-label" onClick={()=>setBasic(!basic)}>{basic?<ChevronDown/>:<ChevronRight/>}{t('基本','Basic')}</button>
      {basic&&<>
        <button disabled={locked} onClick={()=>startTeach(kind)}>{t('移動','Move')}</button>
        <button disabled={locked} onClick={()=>insert(motionText(sim,kind))}>{t('ウェイポイント','Waypoint')}</button>
        <button disabled={locked} onClick={()=>insert('sleep(1)')}>{t('待機','Wait')}</button>
        <button disabled={locked} onClick={()=>insert('set_standard_digital_out(0, True)')}>{t('設定','Set')}</button>
        <button disabled={locked} onClick={()=>insert('popup("Check", blocking=True)')}>{t('ポップアップ','Popup')}</button>
        <button disabled={locked} onClick={()=>insert('halt')}>{t('停止','Halt')}</button>
        <button disabled={locked} onClick={()=>insert('movej('+list(sim.home)+')')}>{t('ホーム','Home')}</button>
      </>}
      <button className="group-label" onClick={()=>setBasic(!basic)}>{basic?<ChevronRight/>:<ChevronDown/>}{t('高度','Advanced')}</button>
      {!basic&&<>
        <button disabled={locked} onClick={()=>insert('counter = 0')}>{t('代入','Assignment')}</button>
        <button disabled={locked} onClick={()=>insert('textmsg("Ready")')}>Textmsg</button>
      </>}
      <button onClick={()=>open('script')}>URScript</button>
    </div>
    <div className="node-view">
      <div ref={tree}>
        {start>0&&<button disabled={locked} onClick={()=>setSelected(start-1)}>↑ {t('前の行','Previous lines')}</button>}
        {lines.slice(start,start+400).map((s,offset)=>{
        const i=start+offset
        return <button key={i} className={(i===current?'selected ':'')+(sim.busy&&i===current?'executing':'')}
          onClick={()=>setSelected(i)} title={s}>
          <small>{i+1}</small><span>{i===0?'▾':'└'}</span><strong>{lineLabel(s)||t('空','Empty')}</strong>
        </button>})}
        {start+400<lines.length&&<button disabled={locked} onClick={()=>setSelected(start+400)}>↓ {t('次の行','Next lines')}</button>}
      </div>
      <div className="node-controls">
        <button title="上へ" disabled={!movable||current<=1} onClick={()=>shift(-1)}><ArrowUp/></button>
        <button title="下へ" disabled={!movable||current>=lines.length-2} onClick={()=>shift(1)}><ArrowDown/></button>
        <button title="元に戻す" disabled={locked||!previous} onClick={()=>update(previous)}><Undo2/></button>
        <button title="複製" disabled={!movable} onClick={()=>{const rows=[...lines];rows.splice(current,0,text);update(rows.join('\n')+'\n',current+1)}}><Copy/></button>
        <button title="削除" disabled={!movable} onClick={()=>{const rows=[...lines];rows.splice(current,1);update(rows.join('\n')+'\n',current-1)}}><Trash2/></button>
      </div>
    </div>
    <section className="ps-command">
      <div className="command-tabs">{[t('コマンド','Command'),t('グラフィック','Graphics'),t('変数','Variables')].map((s,i)=>
        <button key={s} className={mode===i?'ps-active':''} onClick={()=>setMode(i)}>{s}</button>)}</div>
      {mode===2?<Variables/>:mode===1?<RobotPreview/>:<div className="command-options">
        <h2>{lineLabel(text)||sim.currentProgram}</h2>
        <code>{text}</code>
        {node&&<CommandInputs key={current+':'+text} node={node} apply={apply}/>}
        {target&&<div>
          <Hold start={()=>sim.holdTarget(target)} end={sim.endJog} label={t('長押しで移動','Hold to move')} disabled={!sim.ready}>{t('指定位置へ移動','Move here')}</Hold>
          {node&&'target' in node&&<button disabled={!sim.ready} onClick={()=>apply({...node,target:waypoint(sim,node.kind)})}>{t('位置を更新','Update position')}</button>}
        </div>}
        <div>
          <label>{t('移動の種類','Move type')}<select value={kind} disabled={locked} onChange={e=>setKind(e.target.value as typeof kind)}>
            <option value="movej">MoveJ</option><option value="movel">MoveL</option></select></label>
          <button className="ps-primary" onClick={()=>startTeach(kind)} disabled={!sim.ready}>{t('位置を教示','Teach position')}</button>
          <button onClick={()=>open('script')}><FileCode2/> URScript</button>
        </div>
        <label><input type="checkbox" checked={sim.loop} disabled={locked} onChange={e=>{sim.loop=e.target.checked;sim.emit()}}/>{t('プログラムを繰り返す','Program Loops Forever')}</label>
      </div>}
    </section>
  </div>
}

export function InstallationTab(){
  const {sim,t}=useUI()
  const [section,setSection]=useState(0)
  const [fields,setFields]=useState(()=>sim.tcp.map((n,i)=>String(n*(i<3?1000:1))))
  const [weight,setWeight]=useState(String(sim.payload))
  const names=['TCP',t('有効荷重','Payload'),t('取り付け','Mounting'),t('ホーム','Home')]
  const apply=(p:number[],grip:boolean)=>{
    if(!p.every(Number.isFinite)||fields.some(f=>!f.trim())){sim.notify('数値を確認してください');return}
    sim.tcp=p; sim.gripper=grip
    setFields(p.map((v,i)=>String(v*(i<3?1000:1))))
    sim.onVisualChange();sim.notify('TCP を更新しました')
  }
  return <div className="ps-install">
    <div className="program-list"><div className="group-label"><ChevronDown/>{t('一般','General')}</div>
      {names.map((label,i)=><button className={section===i?'selected':''} key={label} onClick={()=>setSection(i)}>{label}</button>)}</div>
    <Panel title={section===0?t('ツール中心点','Tool Center Point'):names[section]}>
      <div className="install-form">
        {section===0&&<>
          <select value={sim.gripper?'grip':'bare'} disabled={!sim.ready} aria-label="エンドエフェクター" onChange={e=>apply(e.target.value==='grip'?[...GRIPPER]:[...ZERO],e.target.value==='grip')}>
            <option value="grip">{t('平行グリッパー','Parallel gripper')}</option>
            <option value="bare">{t('フランジのみ','Bare flange')}</option>
          </select>
          {fields.map((n,i)=><label key={i}>{poseNames[i]}
            <input type="number" value={n} step={i<3?1:.01} onChange={e=>setFields(fields.map((x,j)=>i===j?e.target.value:x))}/>{i<3?'mm':'rad'}</label>)}
          <button disabled={!sim.ready} onClick={()=>apply(fields.map((v,i)=>Number(v)/(i<3?1000:1)),sim.gripper)}>{t('適用','Apply')}</button>
        </>}
        {section===1&&<>
          <label>{t('質量','Mass')} <input type="number" min="0" max={models[sim.model].kg} step=".1" value={weight} onChange={e=>setWeight(e.target.value)}/>kg</label>
          <button disabled={!sim.ready||!weight||+weight<0||+weight>models[sim.model].kg} onClick={()=>{sim.payload=Number(weight);sim.notify('有効荷重を記録しました')}}>{t('適用','Apply')}</button>
          <p>{t('ブラウザモードでは荷重は記録のみです。','Browser mode stores this value only.')}</p></>}
        {section===2&&<><b>{sim.model}</b><p>X　{(sim.base.x*1000).toFixed(1)} mm</p><p>Y　{(sim.base.y*1000).toFixed(1)} mm</p>
          <p>RZ　{sim.base.yaw}°</p><p>{t('上部の「配置」で変更できます。','Use Placement in the toolbar to edit.')}</p></>}
        {section===3&&<>
          <p>{sim.home.map(n=>(n/DEG).toFixed(1)+'°').join(' , ')}</p>
          <button disabled={!sim.ready} onClick={()=>{sim.home=[...sim.q];sim.emit()}}>{t('現在位置をホームに設定','Set current position as Home')}</button>
          <Hold start={()=>sim.holdTarget(sim.home)} end={sim.endJog} label="Home" disabled={!sim.ready}>{t('ホームへ移動','Move Home')}</Hold></>}
      </div>
    </Panel>
    <Panel title={t('TCP の表示','TCP Visualization')}><RobotPreview/></Panel>
  </div>
}

export function IOTab(){
  const {sim,t}=useUI()
  const field=(out:boolean,offset:number,label:string)=>{
    const states=out?sim.outputs:sim.inputs
    return <Panel key={label} title={label} className={'io-field '+(offset===8?'io-config':'')}>
      <div>{states.slice(offset,offset+(offset===16?2:8)).map((on,n)=>
        <label key={n}>{n}<input aria-label={['','C','T'][offset/8]+(out?'DO':'DI')+n} type="checkbox" checked={on} onChange={()=>sim.toggleIO(out,offset+n)} disabled={out&&!sim.ready}/></label>)}</div>
    </Panel>
  }
  return <div className="ps-io">
    {field(false,8,t('設定可能な入力','Configurable Input'))}{field(true,8,t('設定可能な出力','Configurable Output'))}
    {field(false,0,t('デジタル入力','Digital Input'))}{field(true,0,t('デジタル出力','Digital Output'))}
    {[false,true].map(out=><Panel key={String(out)} title={out?t('アナログ出力','Analog Output'):t('アナログ入力','Analog Input')} className="analog">
      {(out?sim.analogOut:sim.analogIn).map((n,i)=><label key={i}>{out?'AO':'AI'}{i}<input type="range" min={0} max={1} step={.01} value={n}
        disabled={out&&!sim.ready} onChange={e=>{(out?sim.analogOut:sim.analogIn)[i]=+e.target.value;sim.emit()}}/>{(n*10).toFixed(1)} V</label>)}
    </Panel>)}
    {field(false,16,t('ツール入力','Tool Input'))}{field(true,16,t('ツール出力','Tool Output'))}
    <Panel title={t('グリッパー','Gripper')} className="io-gripper">
      <p>DO0　{sim.outputs[0]?t('閉','Closed'):t('開','Open')}　{sim.pieces.attached?t('把持中','Holding'):''}</p>
      <button disabled={!sim.ready||!sim.gripper} onClick={()=>sim.toggleIO(true,0)}>{sim.outputs[0]?t('開く','Open'):t('閉じる','Close')}</button>
    </Panel>
  </div>
}

export function LogTab(){
  const {sim,t,lang}=useUI()
  const [filtered,setFilter]=useState(false)
  return <div className="ps-log">
    <Panel title={t('読み取り値','Readings')}><div>{sim.model}<br/>TCP　{(sim.tcp[2]*1000).toFixed(1)} mm<br/>{t('有効荷重','Payload')}　{sim.payload} kg<br/>{t('速度','Speed')}　{sim.speed}%</div></Panel>
    <Panel title={t('ジョイント位置','Joint Position')}><div>{sim.q.map((n,i)=><label key={i}>{jointNames[lang][i]}<progress max="100" value={jointProportion(sim,i)}/>{(n/DEG).toFixed(2)}°</label>)}</div></Panel>
    <Panel title={t('ログ','Log')}>
      <header><label><input type="checkbox" checked={filtered} onChange={()=>setFilter(!filtered)}/> {t('警告とエラーのみ','Warnings and errors')}</label>
        <button onClick={()=>{sim.logs=[];sim.emit()}}>{t('クリア','Clear')}</button></header>
      <div className="log-lines">{sim.logs.filter(log=>!filtered||log.type!=='info').map((l,i)=>
        <div key={i} className={l.type}><time>{l.time}</time><span>{l.message}</span></div>)}</div>
    </Panel>
  </div>
}
