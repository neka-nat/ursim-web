import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, ChevronDown, Download, FilePlus2, FileUp, Pause, Play, Square, TriangleAlert, X } from 'lucide-react'
import { compile, MAX_BYTES, ScriptError } from '../sim/parser'
import { useUI } from './common'
import joints from '../../examples/joints.script?raw'
import linear from '../../examples/linear.script?raw'
import io from '../../examples/io.script?raw'

const samples = {
  demo:'ピック＆プレース',
  stack:'3 個の積み上げ',
  joints:'関節の往復',
  linear:'TCP の直線移動',
  io:'デジタル出力',
}
const examples = {joints,linear,io}

function highlight(line:string) {
  const pieces=line.split(/(#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b(?:def|end|if|elif|else|while|return|global|local|True|False|break|continue)\b|\b[a-zA-Z_]\w*(?=\()|\b\d+\.?\d*(?:e[+-]?\d+)?\b)/g)
  return pieces.map((part,i)=>{
    if(i%2===0)return part
    const type=/^#/.test(part)?'comment':/^['"]/.test(part)?'str':/^\d/.test(part)?'num':/^(def|end|if|else|elif|return|while|local|global|True|False|break|continue)$/.test(part)?'kw':'call'
    return <span className={type} key={i}>{part}</span>
  })
}

export default function ScriptEditor() {
  const {sim,open,upload,save}=useUI()
  const [samplesOpen,setSamplesOpen]=useState(false)
  const text=useRef<HTMLTextAreaElement>(null)
  const code=useRef<HTMLPreElement>(null)
  const numbers=useRef<HTMLDivElement>(null)
  const [first,setFirst]=useState(0)
  const lines=useMemo(()=>sim.source.split('\n'),[sim.source])
  const plain=sim.source.length>64000||lines.length>2400
  const syncScroll=()=>{
    if(!code.current||!text.current||!numbers.current)return
    if(plain){
      const row=text.current.scrollTop/parseFloat(getComputedStyle(text.current).lineHeight)
      setFirst(Math.max(0,Math.floor(row/50)*50-50))
    }
    code.current.scrollTop=numbers.current.scrollTop=text.current.scrollTop
    code.current.scrollLeft=text.current.scrollLeft
  }
  const change=(source:string)=>{
    if(sim.busy)return
    sim.editSource(source)
  }
  const validation=useMemo(()=>{
    if(sim.remote&&(!sim.source.trim()||new TextEncoder().encode(sim.source).length>MAX_BYTES))
      return {info:'実行する URScript を 256 KiB 以内で入力してください',line:1,warn:false}
    if(sim.remote)return sim.power==='normal'
      ?{info:'実行時に PolyScope で専用プログラムと default 設置設定を開きます。',line:0,warn:false}
      :{info:sim.power==='off'||sim.power==='idle'?'ペンダント左下の Power off → ON → START で初期化してください':'仮想ペンダントに戻り、PolyScope の状態表示を確認してください',line:0,warn:true}
    try {
      const program=compile(sim.source)
      return {info:program.warnings[0]??'構文チェック済み',line:0,warn:program.warnings.length>0}
    } catch(e) {
      return {info:e instanceof Error?e.message:String(e),line:e instanceof ScriptError?e.line||1:1,warn:false}
    }
  },[sim.source,sim.remote,sim.power])
  // Large programs use the native text layer and only the visible line numbers.
  // A valid 256 KiB file may have hundreds of thousands of short lines.
  const colored=useMemo(()=>plain?null:lines.map((line,i)=><div key={i}>{highlight(line)}{!line&&' '}</div>),[lines,plain])
  const start=plain?Math.min(first,Math.max(0,lines.length-1)):0
  const end=plain?Math.min(lines.length,start+300):lines.length
  useEffect(()=>{syncScroll()},[sim.source])
  useEffect(()=>{
    if(!text.current||!sim.line)return
    const y=(sim.line-1)*parseFloat(getComputedStyle(text.current).lineHeight)
    if(y<text.current.scrollTop || y>text.current.scrollTop+text.current.clientHeight-50){
      text.current.scrollTop=Math.max(0,y-text.current.clientHeight*.32)
      syncScroll()
    }
  },[sim.line])
  const problem=!!(sim.error||validation.line)
  const active=sim.busy
  const run=sim.status==='running'
  return <section className="script-editor" aria-label="URScript エディター" data-panel>
    <header><span><strong>URScript</strong><small>{sim.remote?'公式 URSim':'ブラウザ'}</small></span>
      <button title="閉じる" aria-label="エディターを閉じる" onClick={()=>open(null)}><X/></button></header>
    <div className="file-actions">
      <button disabled={active} onClick={upload}><FileUp/> 読み込む</button>
      <button disabled={active} onClick={()=>setSamplesOpen(!samplesOpen)}>サンプル <ChevronDown/></button>
      <button disabled={active} title="新規" onClick={()=>{sim.setProgram('','untitled.script');text.current?.focus()}}><FilePlus2/></button>
      <button onClick={save} title="ダウンロード"><Download/></button>
      {samplesOpen&&<div className="sample-menu">{(Object.keys(samples) as (keyof typeof samples)[]).map(key=>
        <button key={key} disabled={active} onClick={()=>{
          if(key==='demo'||key==='stack')sim.demo(key==='stack')
          else sim.setProgram(examples[key],key+'.script')
          setSamplesOpen(false)
        }}>{samples[key]}</button>)}</div>}
    </div>
    <div className="file-heading"><b>{sim.name}</b><span>{lines.length} 行</span></div>
    <div className={'editor-area'+(plain?' plain':'')} onClick={()=>setSamplesOpen(false)}>
      <div className="numbers" ref={numbers} aria-hidden="true">
        <div style={{height:start+'lh'}}/>
        {lines.slice(start,end).map((_,offset)=>{
          const n=start+offset+1
          return <div key={n} className={n===validation.line||sim.error&&sim.line===n?'invalid':n===sim.line?'current':''}>{n}</div>
        })}
        <div style={{height:(lines.length-end)+'lh'}}/>
      </div>
      <pre className="code" aria-hidden="true" ref={code}>{colored}</pre>
      <textarea spellCheck="false" autoCapitalize="off" autoCorrect="off" wrap="off" aria-label="URScript コード" ref={text}
        value={sim.source} readOnly={active} onScroll={syncScroll} onChange={e=>change(e.target.value)}
        onKeyDown={e=>{
          if(e.key==='Tab'&&!active){
            e.preventDefault()
            const editor=e.currentTarget
            const index=editor.selectionStart
            change(editor.value.slice(0,index)+'  '+editor.value.slice(editor.selectionEnd))
            requestAnimationFrame(()=>editor.setSelectionRange(index+2,index+2))
          }
          if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&!validation.line&&!active&&sim.power==='normal'){e.preventDefault();sim.play()}
        }}/>
    </div>
    <div className={'editor-check '+(problem?'bad':validation.warn?'warn':'ok')}>
      {problem||validation.warn?<TriangleAlert/>:<CheckCircle2/>}
      <span>{sim.error||validation.info}</span>
    </div>
    <footer>
      <span>{sim.remote?(sim.remoteReady?'URSim':'接続中…'):sim.elapsed.toFixed(2)+' s'}{active&&sim.line?'　L'+sim.line:''}</span>
      <button disabled={!active} className="quiet" onClick={()=>sim.stop()}><Square/> 停止</button>
      <button className="primary" data-testid="script-run" disabled={sim.remoteLoading||!!validation.line||sim.power!=='normal'||sim.placement||(!active&&samplesOpen)}
        onClick={()=>run?sim.pause():sim.play()}>{run?<Pause/>:<Play/>}{sim.remoteLoading?'読込中…':run?'一時停止':active?'再開':'実行'}</button>
    </footer>
  </section>
}
