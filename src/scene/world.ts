import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { buildBench } from './bench'
import { disposeTree } from './parts'
import { pendantStand } from './environment'
import { Backdrop } from './backdrop'
import { assetUrl } from './assets'
import { robotAsset, robotRig } from './arm'
import { GRIPPER, forward, frames, initialQ, models, position, type RobotId } from '../sim/kinematics'
import { baseMatrix, type Environment, type Pose2D, type Workpieces } from '../sim/task'
import type { Power, RunState } from '../sim/simulator'

export type CameraPreset = 'iso' | 'front' | 'side' | 'top' | 'wide' | 'tool'
export interface VisualState {
  model: RobotId
  env: Environment
  base: Pose2D
  pieces: Workpieces
  power: Power
  status: RunState
  q: number[]
  tcp: number[]
  gap: number
  gripper: boolean
  remoteReady: boolean
  placement: boolean
  freedrive: boolean
  showAxes: boolean
  showTrail: boolean
  trail: T.Vector3[]
}

function rendererFor(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({ canvas, antialias:true, powerPreference:'high-performance',alpha:false })
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.outputColorSpace = T.SRGBColorSpace
  return renderer
}

function axes() {
  const g = new T.Group()
  for (let i=0;i<3;i++) {
    const direction=new T.Vector3().setComponent(i,1)
    g.add(new T.ArrowHelper(direction,new T.Vector3(),.125,[0xef4444,0x23b752,0x157ff5][i],.026,.014))
  }
  g.matrixAutoUpdate=false
  return g
}

export class World {
  readonly scene = new T.Scene()
  readonly camera = new T.PerspectiveCamera(32,1,.026,45)
  readonly renderer: T.WebGLRenderer
  readonly controls: OrbitControls
  readonly base = new T.Group()
  readonly tcpAxes = axes()
  readonly grid = new T.LineSegments(new T.BufferGeometry(),new T.LineBasicMaterial({color:0x229ed9,toneMapped:false}))
  readonly path = new T.Line(new T.BufferGeometry(),new T.LineBasicMaterial({color:0x00caff,toneMapped:false}))
  private ray = new T.Raycaster()
  private plane = new T.Plane(new T.Vector3(0,0,1),0)
  private assetId = 0
  private dirty = true
  private size = { w:0, h:0, right:0, bottom:0 }
  private stand?: T.Group
  private showStand = false
  private rig?: ReturnType<typeof robotRig>
  private bench?: ReturnType<typeof buildBench>
  private backdrop:Backdrop
  private preset: CameraPreset = 'iso'
  private lastTrail = -1
  private lastRemote = false
  private texture?: T.DataTexture
  private light = new T.DirectionalLight(0xfff9f2,3.15)
  private pointer?: { x:number, y:number, id:number, mode:'tap'|'place'|'free', previous:T.Vector3 }
  private tween?: { start:number, from:T.Vector3, to:T.Vector3, target:T.Vector3, oldTarget:T.Vector3 }
  private frame = 0
  private disposed = false
  onReady = (_asset: T.Group) => {}
  onError = (_message: string) => {}
  onPendant = () => {}
  onPlace = (_x: number, _y: number) => {}
  onDrag = (_delta: T.Vector3) => {}
  onOrient = (_q: T.Quaternion) => {}

  constructor(public canvas: HTMLCanvasElement, public state: VisualState) {
    this.renderer = rendererFor(canvas)
    this.backdrop=new Backdrop(this.renderer)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = T.PCFShadowMap
    this.renderer.toneMappingExposure = 1.03
    this.camera.up.set(0,0,1)
    this.controls = new OrbitControls(this.camera,canvas)
    this.controls.maxPolarAngle = Math.PI * .54
    this.controls.minDistance = .14
    this.controls.maxDistance = 8
    this.controls.zoomSpeed = .82
    this.controls.rotateSpeed = .67
    this.controls.screenSpacePanning=true
    this.controls.addEventListener('change',this.invalidate)
    this.controls.addEventListener('change',this.backdrop.invalidate)
    this.controls.addEventListener('start',()=>{ this.tween=undefined })
    this.scene.background = this.backdrop.image
    this.scene.fog = new T.FogExp2(0xb4c1ce,.106)
    this.light.position.set(-1.3,-1.8,3.8)
    this.light.castShadow=true
    const shadow=this.light.shadow
    shadow.mapSize.set(2048,2048)
    Object.assign(shadow.camera,{left:-1.63,right:1.63,top:1.63,bottom:-1.63,near:.1,far:8})
    shadow.camera.updateProjectionMatrix()
    shadow.normalBias=.0015
    shadow.bias=-.00016
    shadow.radius=6
    const rim = new T.DirectionalLight(0xb3dfff,1.08)
    rim.position.set(1.8,1.7,2.6)
    this.scene.add(this.light,rim,new T.HemisphereLight(0xebf7ff,0x857d73,.52))
    this.base.matrixAutoUpdate=false
    this.grid.position.z=-.0149
    this.grid.material.transparent=true
    this.grid.material.opacity=.58
    this.path.frustumCulled=false
    this.scene.add(this.base,this.tcpAxes,this.grid,this.path)
    canvas.addEventListener('pointerdown',this.down,true)
    canvas.addEventListener('pointermove',this.move,true)
    canvas.addEventListener('pointerup',this.up,true)
    canvas.addEventListener('pointercancel',this.cancel,true)
    canvas.addEventListener('lostpointercapture',this.cancel,true)
    canvas.addEventListener('webglcontextrestored',this.invalidate)
  }

  async load() {
    const key = ++this.assetId
    const { model, env } = this.state
    if(this.rig) disposeTree(this.rig.root)
    this.rig = undefined
    if(this.bench) disposeTree(this.bench.root)
    if(this.stand) disposeTree(this.stand)
    const warehouse = env === 'warehouse'
    this.backdrop.setRoom(warehouse)
    this.bench = buildBench(model,env)
    const {centerX,lengthX,lengthY}=this.bench.table
    const l=centerX-lengthX/2+.006,r=l+lengthX-.012,b=lengthY/2-.006
    const lines:number[]=[]
    for(let i=Math.ceil(l*20);i<=Math.floor(r*20);i++)lines.push(i/20,-b,0,i/20,b,0)
    for(let i=-Math.floor(b*20);i<=Math.floor(b*20);i++)lines.push(l,i/20,0,r,i/20,0)
    this.grid.geometry.dispose()
    this.grid.geometry=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(lines,3))
    this.stand = pendantStand(this.bench.table)
    this.scene.add(this.bench.root,this.stand)
    this.setPreset('iso',true)
    this.sync()
    const map = warehouse ? 'empty_warehouse_01' : 'machine_shop_02'
    const lighting = new HDRLoader().loadAsync(assetUrl('env/'+map+'.hdr')).then(tex=>{
      if (this.disposed || key!==this.assetId) {tex.dispose(); return}
      tex.mapping = T.EquirectangularReflectionMapping
      this.texture?.dispose()
      this.texture=tex
      this.scene.environment=tex
      this.scene.environmentIntensity=warehouse ? .46 : .5
      this.scene.environmentRotation.set(Math.PI/2,0,warehouse ? -.94 : 4.16,'ZXY')
      this.backdrop.setLighting(tex,this.scene.environmentRotation)
      this.invalidate()
    }).catch(()=>this.onError('照明マップを読み込めませんでした'))
    try {
      const asset = await robotAsset(model)
      if (this.disposed || key!==this.assetId) { disposeTree(asset); return }
      const preview = asset.clone(true)
      this.rig = robotRig(model,asset)
      this.base.add(this.rig.root)
      this.sync()
      await lighting
      if (!this.disposed && key===this.assetId) this.onReady(preview)
    } catch (e) { this.onError('3Dモデルを読み込めませんでした。' + (e instanceof Error ? e.message : '')) }
  }

  sync() {
    const s=this.state
    if(this.lastRemote!==s.remoteReady){
      this.lastRemote=s.remoteReady
      this.setPreset('iso',true)
    }
    this.base.matrix.copy(baseMatrix(s.base))
    this.base.matrixWorldNeedsUpdate=true
    this.rig?.sync(s.q,s.gap,s.gripper)
    if (this.stand) this.stand.visible = this.showStand
    if(this.bench) {
      const {parts,table,lamps}=this.bench
      parts.forEach(({part,shade},i)=>{
        const {center,rotation,attached,falling}=s.pieces.items[i]
        part.position.copy(center)
        part.quaternion.copy(rotation)
        shade.position.set(center.x,center.y,center.z-table.height/2+.0012)
        shade.visible=!attached&&!falling
      })
      const lit=['estop','protective','blocked'].includes(s.power)||s.status==='error'?2:s.power==='off'?-1:s.power==='idle'||s.status==='paused'?1:0
      lamps.forEach((lamp,i)=>lamp.emissiveIntensity=i===lit?1.5:.03)
    }
    this.grid.visible=!!s.placement
    this.tcpAxes.visible=!!(s.showAxes || s.freedrive)
    if(this.tcpAxes.visible) {
      this.tcpAxes.matrix.copy(this.base.matrix).multiply(forward(s.model,s.q,s.tcp))
      this.tcpAxes.matrixWorldNeedsUpdate=true
    }
    this.path.visible=s.showTrail && s.trail.length>1
    if(this.path.visible && (this.lastTrail!==s.trail.length || this.lastTrail>=2000)) {
      this.path.geometry.dispose()
      this.path.geometry=new T.BufferGeometry().setFromPoints(s.trail)
    }
    this.lastTrail=s.trail.length
    this.invalidate()
  }

  resize(right:number,bottom:number,showStand:boolean) {
    this.backdrop.invalidate()
    const w=this.canvas.clientWidth,h=this.canvas.clientHeight
    if(!w||!h) return
    const old=this.size
    this.size={w,h,right,bottom}
    this.showStand = showStand
    if (this.stand) this.stand.visible = showStand
    this.renderer.setPixelRatio(Math.min(1.7,window.devicePixelRatio || 1))
    this.renderer.setSize(w,h,false)
    this.camera.aspect=w/h
    const lift=bottom?Math.min((h-bottom)*.069,32):right?Math.min(39,h*.048):8
    this.camera.setViewOffset(w,h,right/2,bottom/2+lift,w,h)
    this.camera.updateProjectionMatrix()
    if (old.bottom!==bottom || old.right!==right || !old.w || Math.abs((old.w/old.h)/(w/h)-1)>.06) this.setPreset(this.preset,true)
    this.invalidate()
  }

  setPreset(preset: CameraPreset, instant=false) {
    this.preset=preset
    const {model,base}=this.state
    const {w,h,right,bottom}=this.size
    const stand = this.bench?.table
    const start = forward(model,initialQ(model),GRIPPER)
    const scale = models[model].reach/850
    const height = models[model].d1-models[model].a2+.073
    let target = new T.Vector3(start.elements[12]*.465,-.084,height*.414).applyMatrix4(baseMatrix(base))
    let dir = new T.Vector3(.34,-1,.337)
    let extentX = start.elements[12]+.44, extentY = height+.365
    if(preset==='iso' && !right && !bottom && stand) {
      target.x=stand.centerX+.098
      extentX=stand.lengthX+.78
      extentY+=.18
    }
    if(preset==='top') dir.set(0,-.0001,1)
    if(preset==='front') dir.set(.001,-1,.08)
    if(preset==='side') dir.set(1,0,.25)
    if(preset==='wide' && stand) {
      target.set(stand.centerX+.055,0,.14*scale)
      dir.set(.5,-1,.625)
      extentY=1.12+.68*scale
      extentX=stand.lengthX+.97
      if(this.state.placement && (bottom||right)) {
        // Keep the whole mounting surface selectable above the touch controls.
        target.set(stand.centerX,0,.075*scale)
        dir.set(.24,-1,1.3)
        extentX=stand.lengthX+.4
        extentY=stand.lengthY+.32
      }
    } else if(preset==='tool') {
      target=position(forward(model,this.state.q,this.state.tcp)).applyMatrix4(baseMatrix(base))
      extentY=extentX=.36
      dir.set(.62,-1,.45)
    } else if(preset==='top') {
      target.z=.02
      extentY = .87+.28*scale
    }
    // Fit the real starting pose as well as the two fixtures. The nominal
    // bent-arm pose looks along +X, whereas URSim may start facing -Y.
    if(stand && preset!=='wide' && preset!=='tool' && (right||bottom)){
      const rightAxis=new T.Vector3(-dir.y,dir.x,0).normalize()
      const upAxis=dir.clone().cross(rightAxis).normalize()
      const mount=baseMatrix(base)
      const joints=frames(model,this.state.q).map(m=>position(m).applyMatrix4(mount))
      joints.push(position(forward(model,this.state.q,GRIPPER)).applyMatrix4(mount))
      const contain=(axis:T.Vector3,size:number,margin:number)=>{
        const jointCoords=joints.map(p=>p.clone().sub(target).dot(axis))
        const fixtures=[stand.from,stand.to].map(p=>p.clone().sub(target).dot(axis))
        const lo=Math.min(-size/2,Math.min(...jointCoords)-margin,Math.min(...fixtures)-.115)
        const hi=Math.max(size/2,Math.max(...jointCoords)+margin,Math.max(...fixtures)+.09)
        target.addScaledVector(axis,(lo+hi)/2)
        return hi-lo
      }
      extentX=contain(rightAxis,extentX,.115+.04*scale)
      extentY=contain(upAxis,extentY,.113+.024*scale)
    }
    const vertical = h ? Math.max(extentY*h/Math.max(1,h-bottom),extentX*h/Math.max(1,w-right)) : extentY
    const distance = vertical / (2*Math.tan(T.MathUtils.degToRad(this.camera.fov/2)))
    const to=dir.normalize().multiplyScalar(distance).add(target)
    if(instant || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.camera.position.copy(to)
      this.controls.target.copy(target)
      this.controls.update()
      this.tween=undefined
    } else this.tween={start:performance.now(),from:this.camera.position.clone(),to,target,oldTarget:this.controls.target.clone()}
    this.invalidate()
  }

  zoom(factor:number) {
    this.camera.position.lerp(this.controls.target,1-factor)
    this.controls.update()
  }

  invalidate = () => {
    if(this.disposed) return
    this.dirty=true
    if(!this.frame) this.frame=requestAnimationFrame(this.draw)
  }

  private draw = (time:number) => {
    this.frame=0
    if(!this.dirty || this.disposed) return
    this.dirty=false
    if(this.tween) {
      const {start,from,to,target,oldTarget}=this.tween
      const k=1-(1-Math.min(1,Math.max(0,(time-start)/360)))**3
      this.camera.position.lerpVectors(from,to,k)
      this.controls.target.lerpVectors(oldTarget,target,k)
      this.controls.update()
      if(k===1) this.tween=undefined
      else this.invalidate()
    }
    this.onOrient(this.camera.quaternion)
    this.backdrop.draw(this.renderer,this.camera,this.controls.getDistance())
    this.renderer.render(this.scene,this.camera)
  }

  private setRay(e:PointerEvent) {
    const r=this.canvas.getBoundingClientRect()
    this.ray.setFromCamera(new T.Vector2((e.clientX-r.left)*2/r.width-1,1-(e.clientY-r.top)*2/r.height),this.camera)
  }
  private hitsPendant() {return this.stand?.visible && this.ray.intersectObject(this.stand,true).length>0}

  private down = (e:PointerEvent) => {
    if(e.button!==0 || !e.isPrimary) return
    this.setRay(e)
    const mode=this.state.placement?'place':this.state.freedrive?'free':'tap'
    const target=position(forward(this.state.model,this.state.q,this.state.tcp)).applyMatrix4(this.base.matrix)
    if(mode==='free') this.plane.setFromNormalAndCoplanarPoint(this.camera.getWorldDirection(new T.Vector3()),target)
    else this.plane.set(new T.Vector3(0,0,1),0)
    const previous=this.ray.ray.intersectPlane(this.plane,new T.Vector3())
    if(!previous) return
    this.pointer={id:e.pointerId,x:e.clientX,y:e.clientY,mode,previous}
    if(mode!=='tap') {
      e.stopImmediatePropagation()
      this.canvas.setPointerCapture(e.pointerId)
      if(mode==='place') this.onPlace(previous.x,previous.y)
    }
  }

  private move = (e:PointerEvent) => {
    this.setRay(e)
    const pt=this.pointer
    if(!pt) {
      this.canvas.style.cursor=(this.state.placement?'crosshair':this.state.freedrive?'move':this.hitsPendant()?'pointer':'grab')
      return
    }
    if(pt.id!==e.pointerId || pt.mode==='tap') return
    const point=this.ray.ray.intersectPlane(this.plane,new T.Vector3())
    if(!point) return
    if(pt.mode==='place') this.onPlace(point.x,point.y)
    else this.onDrag(point.clone().sub(pt.previous))
    pt.previous=point
  }

  private up = (e:PointerEvent) => {
    const pt=this.pointer
    if(pt && pt.id===e.pointerId && pt.mode==='tap' && Math.hypot(pt.x-e.clientX,pt.y-e.clientY)<5) {
      this.setRay(e)
      if(this.hitsPendant()) this.onPendant()
    }
    this.cancel()
  }
  private cancel = () => { this.pointer=undefined }

  dispose() {
    this.disposed=true
    cancelAnimationFrame(this.frame)
    this.controls.dispose()
    this.canvas.removeEventListener('pointerdown',this.down,true)
    this.canvas.removeEventListener('pointermove',this.move,true)
    this.canvas.removeEventListener('pointerup',this.up,true)
    this.canvas.removeEventListener('pointercancel',this.cancel,true)
    this.canvas.removeEventListener('lostpointercapture',this.cancel,true)
    this.canvas.removeEventListener('webglcontextrestored',this.invalidate)
    disposeTree(this.scene)
    this.backdrop.dispose()
    this.texture?.dispose()
    this.light.shadow.dispose()
    this.renderer.dispose()
  }
}
