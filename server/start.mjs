import { createServer } from 'node:http'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { installBridge } from './bridge.mjs'

const root=fileURLToPath(new URL('../dist',import.meta.url))
if(!existsSync(resolve(root,'index.html'))){
  const {build}=await import('vite')
  await build()
}
const media={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css',
  '.txt':'text/plain; charset=utf-8','.glb':'model/gltf-binary','.svg':'image/svg+xml','.png':'image/png',
  '.woff2':'font/woff2','.json':'application/json','.hdr':'image/vnd.radiance'}
const server=createServer((req,res)=>{
  const fail=()=>{res.writeHead(404);res.end('Not found')}
  if(!['GET','HEAD'].includes(req.method))return fail()
  try {
    const pathname=decodeURIComponent(new URL(req.url,'http://localhost/').pathname)
    const target=resolve(root,pathname==='/'?'index.html':'.'+pathname)
    if(!target.startsWith(root+sep))return fail()
    const stat=statSync(target)
    if(!stat.isFile())return fail()
    res.writeHead(200,{'Content-Type':media[extname(target)]||'application/octet-stream',
      'Content-Length':stat.size,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff',
      'X-Frame-Options':'SAMEORIGIN','Referrer-Policy':'no-referrer'})
    if(req.method==='HEAD')res.end()
    else createReadStream(target).on('error',()=>res.destroy()).pipe(res)
  }catch{fail()}
})
const closeBridge=installBridge(server)
server.on('upgrade',(req,socket)=>{
  if(!req.url?.startsWith('/__ursim/'))socket.destroy()
})
for (const signal of ['SIGINT','SIGTERM']) process.once(signal,async()=>{
  server.close()
  await closeBridge()
  process.exit(0)
})
server.listen(Number(process.env.PORT||4173),'127.0.0.1',()=>{
  console.log('URSim Web  http://127.0.0.1:'+server.address().port+'/')
})
