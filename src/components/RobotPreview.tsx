import { useEffect, useRef, useState } from 'react'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { Minus, Plus } from 'lucide-react'
import { useUI } from './common'
import { robotRig } from '../scene/arm'
import { forward, models } from '../sim/kinematics'

export default function RobotPreview(){
  const {sim,asset,t}=useUI()
  const canvas=useRef<HTMLCanvasElement>(null)
  const [zoom,setZoom]=useState(106)
  const redraw=useRef<((n:number)=>void)|undefined>(undefined)
  useEffect(()=>{
    const el=canvas.current
    if(!asset||!el)return
    const model=sim.model
    const renderer=new T.WebGLRenderer({canvas:el,antialias:true,alpha:false})
    renderer.setPixelRatio(Math.min(2,window.devicePixelRatio*1.4))
    renderer.setClearColor(0xffffff,1)
    const scene=new T.Scene()
    const clone=asset.clone(true)
    clone.traverse(o=>{
      if(!(o instanceof T.Mesh))return
      const color={LinkGrey:0xc2c4bf,URBlue:0x61abe7,JointGrey:0x898e94,Black:0x323a42}[o.material.name as string]
      o.material=new T.MeshPhongMaterial({color,specular:0x989898,shininess:23})
    })
    const rig=robotRig(model,clone,true)
    const stem=new T.Line(new T.BufferGeometry(),new T.LineDashedMaterial({color:0x697c8c,dashSize:.014,gapSize:.008}))
    stem.frustumCulled=false
    rig.flange.add(stem)
    scene.add(rig.root,new T.HemisphereLight(0xffffff,0x989694,1.62))
    const right=new T.DirectionalLight(0xfff6df,2.45)
    right.position.set(1,-2,4)
    const left=new T.DirectionalLight(0xe2f6ff,1.46)
    left.position.set(-4,2,3)
    scene.add(right,left)
    const axes=new T.Group()
    axes.matrixAutoUpdate=false
    for(let i=0;i<3;i++)axes.add(new T.ArrowHelper(new T.Vector3().setComponent(i,1),new T.Vector3(),.114,[0xef2323,0x16ac12,0x154bfa][i],.036,.019))
    scene.add(axes)
    const extent=models[model].reach/1000
    const camera=new T.OrthographicCamera(-1,1,1,-1,.001,12)
    camera.position.set(-.73,2,1)
    camera.up.set(0,0,1)
    const controls=new OrbitControls(camera,el)
    controls.target.set(extent*.3,-.08,extent*.38)
    controls.enablePan=false
    controls.enableZoom=false
    controls.update()
    const draw=()=>{renderer.render(scene,camera)}
    controls.addEventListener('change',draw)
    const resize=()=>{
      const {clientWidth:w,clientHeight:h}=el
      if(!w||!h)return
      const halfHeight=extent*.69+.048
      camera.left=-halfHeight*w/h;camera.right=-camera.left
      camera.top=halfHeight;camera.bottom=-halfHeight
      camera.updateProjectionMatrix()
      renderer.setSize(w,h,false)
      draw()
    }
    const observer=new ResizeObserver(resize)
    observer.observe(el)
    redraw.current=(z)=>{
      if(model!==sim.model)return
      rig.sync(sim.q,0,false)
      const tcp=new T.Vector3().fromArray(sim.tcp)
      stem.geometry.setFromPoints([new T.Vector3(),tcp])
      stem.computeLineDistances()
      axes.matrix.copy(forward(model,sim.q,sim.tcp))
      axes.matrixWorldNeedsUpdate=true
      camera.zoom=z/100
      camera.updateProjectionMatrix()
      draw()
    }
    resize()
    redraw.current(zoom)
    return ()=>{
      observer.disconnect()
      redraw.current=undefined
      controls.dispose()
      stem.geometry.dispose()
      stem.material.dispose()
      rig.root.traverse(obj=>{if(obj instanceof T.Mesh)obj.material.dispose()})
      axes.traverse(obj=>{if(obj instanceof T.ArrowHelper)obj.dispose()})
      renderer.dispose()
      // Release detached pendant canvases when switching between tabs.
      if (!el.isConnected) renderer.forceContextLoss()
    }
  },[asset,sim.model])
  const signature=[...sim.q,...sim.tcp].join(',')
  useEffect(()=>{redraw.current?.(zoom)},[zoom,signature])
  return <div className="mini-robot">
    <canvas ref={canvas} aria-label={t('ペンダントのロボット表示','Robot view')}/>
    <div className="preview-zoom">
      <button onClick={()=>setZoom(Math.min(200,zoom+15))} aria-label="拡大"><Plus/></button>
      <input type="range" min="40" max="200" aria-label="ロボット表示倍率" value={zoom} onChange={e=>setZoom(+e.target.value)}/>
      <button onClick={()=>setZoom(Math.max(40,zoom-15))} aria-label="縮小"><Minus/></button>
    </div>
  </div>
}
