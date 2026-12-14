import * as T from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { environment } from './environment'
import { disposeTree } from './parts'

/**
 * Photograph and room fixtures form a soft-focus layer, kept out of the arm's
 * depth buffer. Cache it between camera changes so motion only draws the cell.
 */
export class Backdrop {
  readonly scene=new T.Scene()
  private target:T.WebGLRenderTarget
  private filtered:T.WebGLRenderTarget
  private filter=new FullScreenQuad(new T.ShaderMaterial({
    uniforms:{image:{value:null},offset:{value:new T.Vector2()}},
    depthWrite:false,
    depthTest:false,
    vertexShader:`
      varying vec2 coord;
      void main(){
        coord=uv;
        gl_Position=vec4(position.xy,0.,1.);
      }`,
    fragmentShader:`
      varying vec2 coord;
      uniform sampler2D image;
      uniform vec2 offset;
      void main(){
        vec4 color=vec4(0.);
        for(int i=-1;i<=1;i++){
          for(int j=-1;j<=1;j++){
            float w=(i==0?.375:.3125)*(j==0?.375:.3125);
            color+=w*texture2D(image,coord+vec2(float(i),float(j))*offset);
          }
        }
        gl_FragColor=color;
      }`
  }))
  private camera=new T.PerspectiveCamera()
  private room?:T.Group
  private dirty=true
  private warehouse?:boolean

  constructor(renderer:T.WebGLRenderer){
    const hdr=renderer.extensions.has('EXT_color_buffer_float')
    this.target=new T.WebGLRenderTarget(1,1,{type:hdr?T.HalfFloatType:T.UnsignedByteType})
    this.filtered=new T.WebGLRenderTarget(1,1,{type:this.target.texture.type,depthBuffer:false})
    this.scene.background=new T.Color(0x8797a5)
    this.scene.fog=new T.FogExp2(0x8a99a8,.084)
    const light=new T.DirectionalLight(0xfff9ef,1.5)
    light.position.set(-1.3,-.6,2)
    this.scene.add(light,new T.HemisphereLight(0xf4fbff,0x9191a1,.41))
  }
  get image(){return this.filtered.texture}

  setRoom(warehouse:boolean){
    if(this.warehouse===warehouse)return
    this.warehouse=warehouse
    if(this.room)disposeTree(this.room)
    this.room=environment(warehouse)
    this.scene.add(this.room)
    this.dirty=true
  }
  setLighting(tex:T.DataTexture,rotation:T.Euler){
    const s=this.scene
    s.background=s.environment=tex
    s.backgroundIntensity=this.warehouse?.42:.81
    s.environmentIntensity=this.warehouse?.26:.36
    s.backgroundRotation.copy(rotation)
    s.environmentRotation.copy(rotation)
    this.dirty=true
  }

  invalidate=()=>{this.dirty=true}

  draw(renderer:T.WebGLRenderer,camera:T.PerspectiveCamera,distance:number){
    if(!this.dirty)return
    this.dirty=false
    this.camera.copy(camera)
    // A high portrait camera can end up outside the aisle. Clip the near wall
    // of shelving instead of placing it between the lens and the user’s work.
    this.camera.near=Math.max(.026,distance-1.52)
    this.camera.updateProjectionMatrix()
    const {clientWidth:w,clientHeight:h}=renderer.domElement
    const scale=this.warehouse?.54:.68
    const width=Math.max(1,Math.round(w*scale)),height=Math.max(1,Math.round(h*scale))
    this.target.setSize(width,height)
    this.filtered.setSize(width,height)
    renderer.setRenderTarget(this.target)
    renderer.render(this.scene,this.camera)
    renderer.setRenderTarget(this.filtered)
    const uniforms=(this.filter.material as T.ShaderMaterial).uniforms
    uniforms.image.value=this.target.texture
    const radius=this.warehouse?1.38:1.08
    uniforms.offset.value.set(radius/width,radius/height)
    this.filter.render(renderer)
    renderer.setRenderTarget(null)
  }

  dispose(){
    this.target.dispose()
    this.filtered.dispose()
    this.filter.material.dispose()
    this.filter.dispose()
    if(this.room)disposeTree(this.room)
  }
}
