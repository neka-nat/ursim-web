import { execFile, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { promisify } from 'node:util'
import { WebSocketServer, WebSocket } from 'ws'

const exec = promisify(execFile)
const control = readFileSync(new URL('controller.py',import.meta.url),'utf8')
const display = readFileSync(new URL('display.py',import.meta.url),'utf8')
const models = new Map([['UR3e','UR3'],['UR5e','UR5'],['UR10e','UR10'],['UR16e','UR16']])
const image = 'universalrobots/ursim_e-series'
const pathPrefix = '/__ursim/'
const MAX_BYTES = 256*1024

export function localOrigin(req) {
  const {host,origin}=req.headers
  return ['127.0.0.1','::ffff:127.0.0.1','::1'].includes(req.socket.remoteAddress) &&
    /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host||'') && origin==='http://'+host
}

function send(ws, data) {
  if(ws.readyState===WebSocket.OPEN) ws.send(JSON.stringify(data))
}

async function start(model,token) {
  // Neither a host socket nor a host filesystem is available inside the container.
  const args=['run','--rm','--detach','--pull','never','--network','none',
    '--hostname','ursim','--add-host','ursim:127.0.0.1',
    '--memory','2g','--pids-limit','512','--cpus','2',
    '--name','ursim-web-'+token,'--label','com.ursim-web.session='+token,
    '--env','LANG=C.UTF-8','--env','ROBOT_MODEL='+model,image]
  const {stdout}=await exec('docker',args,{timeout:45000})
  const id=stdout.trim()
  if (!/^[0-9a-f]{64}$/.test(id)) throw Error('Cannot identify URSim container')
  return id
}

function attach(id,program) {
  // Only fixed, packaged programs go to Python. Uploaded URScript is JSON on stdin.
  const cp=spawn('docker',['exec','-i',id,'python3','-u','-c',program],{stdio:['pipe','pipe','pipe']})
  cp.stdin.on('error',()=>{})
  cp.stderr.on('data',chunk=>console.warn('[ursim]',String(chunk).slice(0,240)))
  return cp
}

class Session {
  token=randomUUID()
  closed=false
  ready=false
  active=false
  pending=false
  constructor(ws,release) {
    this.ws=ws
    this.release=release
    this.expiry=setTimeout(()=>this.fail('起動要求がタイムアウトしました'),15000)
    ws.on('message',(data,binary)=>this.message(data,binary))
    ws.on('close',()=>this.shutdown())
    ws.on('error',()=>this.shutdown())
  }
  fail(message) {
    if(this.closed)return
    send(this.ws,{type:'failed',message})
    void this.shutdown()
  }
  message(data,binary){
    if(this.closed||binary)return
    let message
    try{message=JSON.parse(data.toString('utf8'))}catch{return this.fail('不正なメッセージです')}
    const {type,source}=message||{}
    if(type==='launch' && !this.launching) {
      const model=models.get(source)
      if(!model)return this.fail('対応していないモデルです')
      this.launching=this.launch(model)
      return
    }
    if(!this.control || !this.ready) return
    if(type==='script'){
      if(this.active || this.pending || typeof source!=='string' || Buffer.byteLength(source)>MAX_BYTES || !source.trim() || source.includes('\0')) {
        send(this.ws,{type:'error',message:'実行中か、ファイルが空または 256 KB を超えています。'})
        return
      }
      this.pending=true
    }else if(!['stop','pause','resume'].includes(type))return
    this.control.stdin.write(JSON.stringify({type,source:type==='script'?source:undefined})+'\n')
  }

  async launch(model) {
    clearTimeout(this.expiry)
    send(this.ws,{type:'status',message:'Docker で仮想コントローラーを起動中…'})
    try{
      this.id=await start(model,this.token)
    }catch(err){
      console.error('[URSim launch]',err.message?.slice(-500))
      this.fail('URSim を起動できません。Docker とローカルの universalrobots/ursim_e-series イメージを確認してください。')
      return
    }
    if (this.closed) return
    send(this.ws,{type:'status',message:'PolyScope を起動中…'})
    send(this.ws,{type:'vnc',id:this.token})
    this.control=attach(this.id,control)
    this.control.on('error',()=>this.fail('URSim に接続できませんでした'))
    this.control.on('close',()=>this.fail('URSim との通信が終了しました'))
    const lines=createInterface({input:this.control.stdout})
    lines.on('line',line=>{
      let msg
      try{msg=JSON.parse(line)}catch{return this.fail('URSim の応答を解釈できませんでした')}
      if(msg.type==='feedback'){
        this.ready=true
        this.active=msg.frame.running || msg.frame.paused
        if(this.active)this.pending=false
      }
      if(msg.type==='log'||msg.type==='error')this.pending=false
      if(msg.type==='failed')return this.fail(msg.message)
      if(this.ws.bufferedAmount<512*1024 || msg.type!=='feedback')send(this.ws,msg)
    })
  }

  connectDisplay(ws) {
    if(this.closed||!this.id||this.vnc){ws.close();return}
    this.vnc=ws
    const proc=this.display=attach(this.id,display)
    ws.on('message',(data,binary)=>{
      if(!binary||proc.stdin.writableLength>4*1024*1024) return this.fail('画面の通信を中断しました')
      proc.stdin.write(data)
    })
    ws.on('close',()=>this.fail('ペンダント画面との通信が切れたため、URSim を終了しました'))
    ws.on('error',()=>this.fail('ペンダント画面と通信できませんでした'))
    proc.on('error',()=>this.fail('VNC を起動できませんでした'))
    proc.on('close',()=>this.fail('仮想ペンダントの表示を終了しました'))
    proc.stdout.on('data',chunk=>{
      if(ws.readyState!==WebSocket.OPEN)return
      if(ws.bufferedAmount>4*1024*1024)proc.stdout.pause()
      ws.send(chunk,{binary:true},()=>{if(ws.bufferedAmount<1024*1024)proc.stdout.resume()})
    })
  }

  async shutdown(){
    if(this.closed)return this.ending
    this.closed=true
    clearTimeout(this.expiry)
    this.ws.close()
    this.vnc?.close()
    this.control?.stdin.end()
    this.display?.stdin.end()
    this.ending=(async()=>{
      await this.launching
      if(this.id) {
        try {
          await exec('docker',['stop','--timeout','1',this.id],{timeout:10000})
        }catch(err) {
          if(!/No such container/.test(err.message))console.error('[URSim cleanup]',err.message)
        }
      }
      this.release()
    })()
    return this.ending
  }
}

export function installBridge(server) {
  const wss=new WebSocketServer({noServer:true,maxPayload:MAX_BYTES*6+1024,perMessageDeflate:false})
  let session
  const onUpgrade=(req,socket,head)=>{
    if(!req.url?.startsWith(pathPrefix))return
    const path=req.url.slice(pathPrefix.length)
    const isControl=path==='control'
    const isDisplay=session && !session.closed && session.id && path==='display/'+session.token
    if(!localOrigin(req)||(!isControl&&!isDisplay)) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      return
    }
    wss.handleUpgrade(req,socket,head,ws=>{
      ws.on('error',()=>ws.terminate())
      ws.alive=true
      ws.on('pong',()=>{ws.alive=true})
      if(isDisplay){session.connectDisplay(ws);return}
      if(session){
        send(ws,{type:'failed',message:'別の公式セッションが起動中か終了処理中です。数秒後にお試しください。'})
        ws.close()
        return
      }
      session=new Session(ws,()=>{session=undefined})
    })
  }
  const heartbeat=setInterval(()=>{
    for(const ws of wss.clients){
      if(!ws.alive){ws.terminate();continue}
      ws.alive=false
      ws.ping()
    }
  },10000)
  heartbeat.unref()
  const close=async()=>{
    server.off('upgrade',onUpgrade)
    clearInterval(heartbeat)
    const finished=session?.shutdown()
    for(const ws of wss.clients)ws.terminate()
    wss.close()
    await finished
  }
  server.on('upgrade',onUpgrade)
  server.once('close',close)
  return close
}
