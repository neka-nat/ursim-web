import { useEffect, useRef, useState } from 'react'
import { LoaderCircle } from 'lucide-react'
import type RFB from '@novnc/novnc'
import type { Feedback, Simulator } from './sim/simulator'
import { MAX_BYTES } from './sim/parser'

function endpoint(path:string){
  return (location.protocol==='https:'?'wss:':'ws:')+'//'+location.host+'/__ursim/'+path
}

/** The browser never supplies a network or robot address. Only the local helper
 * can start a new isolated simulator and attach this session's two WebSockets. */
export class Official {
  private ws?:WebSocket
  private started=false
  private timer?:number
  url=''
  status=''
  constructor(private sim:Simulator) {
    sim.onRemoteRun=source=>{
      if(this.sim.status==='paused')this.command('resume')
      else if(this.sim.remoteReady && !sim.busy && sim.power==='normal'){
        if(!source.trim() || new TextEncoder().encode(source).length>MAX_BYTES){
          sim.notify('実行する URScript を 256 KiB 以内で入力してください')
          return
        }
        this.sim.remoteLoading=true
        sim.emit()
        this.command('script',source)
      }
    }
    sim.onRemotePause=()=>this.command('pause')
    sim.onRemoteStop=()=>this.command('stop')
    sim.onRemoteEmergency=()=>this.disconnect('非常停止により公式 URSim のセッションを終了しました',true)
  }
  private command(type:string,source?:string){
    if(this.ws?.readyState===WebSocket.OPEN)this.ws.send(JSON.stringify({type,source}))
  }
  launch=()=>{
    if(this.ws)return
    const sim=this.sim
    this.started=false
    sim.setRemote(true)
    this.status='公式 URSim を起動中…'
    const socket=this.ws=new WebSocket(endpoint('control'))
    this.timer=window.setTimeout(()=>{if(!this.started)this.disconnect('URSim が応答しません。Docker の状態を確認してください。')},90000)
    socket.onopen=()=>this.command('launch',sim.model)
    socket.onmessage=({data})=>{
      if(this.ws!==socket)return
      const msg=JSON.parse(data)
      switch(msg.type){
        case 'status':this.status=msg.message;break
        case 'vnc':this.url=endpoint('display/'+msg.id);break
        case 'feedback':{
          const frame:Feedback=msg.frame
          this.started=true
          sim.feedback(frame)
          return
        }
        case 'log':sim.log(msg.message);sim.remoteLoading=false;break
        case 'error':sim.log(msg.message,'error');sim.remoteLoading=false;sim.notify(msg.message,7);break
        case 'failed':this.disconnect(msg.message);return
      }
      sim.emit()
    }
    socket.onclose=()=>{if(this.ws===socket)this.disconnect(this.started?'URSim との接続が切れました':'公式モードの起動にはローカルサーバーが必要です。npm start で起動してください。')}
    sim.emit()
  }
  displayConnected=()=>{
    this.sim.notify('初期画面を確認後、左下の Power off → ON → START で仮想ロボットを起動できます。',24)
  }
  disconnect=(message='',emergency=false)=>{
    const s=this.sim
    const {q,tcp,pieces,gripper,gap,outputs}=s
    window.clearTimeout(this.timer)
    this.command('stop')
    this.ws?.close()
    this.ws=undefined
    this.url=''
    this.status=''
    if(s.remote) {
      s.setRemote(false)
      if(emergency||message&&this.started){
        Object.assign(s,{q,tcp,pieces,gripper,gap,outputs})
        s.setPower(emergency?'estop':'off')
        s.onVisualChange()
      }
    }
    if(message){s.log(message,'error');s.notify(message,7)}
    else if(s.message){s.message='';s.emit()}
  }
}

export function OfficialScreen({session}:{session:Official}){
  const el=useRef<HTMLDivElement>(null)
  const [connected,setConnected]=useState(false)
  const url=session.url
  useEffect(()=>{
    if(!url||!el.current)return
    const node=el.current
    let client:RFB|undefined,active=true
    import('@novnc/novnc').then(({default:RfbClient})=>{
      if(!active)return
      client=new RfbClient(node,url,{shared:false})
      client.scaleViewport=true
      client.resizeSession=false
      client.qualityLevel=8
      client.compressionLevel=2
      client.addEventListener('connect',()=>{
        setConnected(true)
        session.displayConnected()
      })
      client.addEventListener('disconnect',()=>{
        if(active)session.disconnect('ペンダント画面との接続を終了しました',true)
      })
    }).catch(()=>{if(active)session.disconnect('ペンダント画面を開けませんでした')})
    return ()=>{active=false;client?.disconnect();node.replaceChildren()}
  },[url,session])
  return <div className="native-screen">
    <div className="native-vnc" ref={el}/>
    {!connected&&<div className="native-wait"><LoaderCircle className="spin"/>{session.status}</div>}
  </div>
}
