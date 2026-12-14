import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

type Parent = T.Object3D
type Point = [number,number,number]
export const material = (color: number, metalness = .08, roughness = .52, extra: T.MeshStandardMaterialParameters = {}) =>
  new T.MeshStandardMaterial({ color, metalness, roughness, ...extra })

export function group(parent: Parent, x = 0, y = 0, z = 0) {
  const obj = new T.Group()
  obj.position.set(x,y,z)
  parent.add(obj)
  return obj
}

function add(parent: Parent, geometry: T.BufferGeometry, mat: T.Material, x: number, y: number, z: number) {
  const obj = new T.Mesh(geometry,mat)
  obj.position.set(x,y,z)
  obj.castShadow = obj.receiveShadow = !mat.transparent
  parent.add(obj)
  return obj
}

export function box(parent: Parent, mat: T.Material, w: number, d: number, h: number, x: number, y: number, z: number, radius = 0) {
  return add(parent, radius ? new RoundedBoxGeometry(w,d,h,1,radius) : new T.BoxGeometry(w,d,h), mat,x,y,z)
}

export function cyl(parent: Parent, mat: T.Material, radius: number, h: number, x: number, y: number, z: number, count = 28, top = radius) {
  const geometry = new T.CylinderGeometry(top,radius,h,count)
  geometry.rotateX(Math.PI/2)
  return add(parent,geometry,mat,x,y,z)
}

export function surface(parent: Parent, mat: T.Material, w: number, h: number, x: number, y: number, z: number) {
  const obj = add(parent, new T.PlaneGeometry(w,h), mat,x,y,z)
  obj.castShadow = false
  return obj
}

export function wire(parent: Parent, mat: T.Material, radius: number, points: Point[]) {
  const path = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p)))
  return add(parent, new T.TubeGeometry(path, Math.max(16, points.length * 7), radius, 10), mat, 0,0,0)
}

export function texture(w: number, h: number, draw: (c:CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d')!)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  return map
}

export function sticker(text: string, bg: string, fg: string, tracking = 0) {
  const map = texture(512,128,c => {
    c.fillStyle = bg
    c.fillRect(0,0,512,128)
    c.fillStyle = fg
    c.letterSpacing = tracking+'px'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font = 'bold 79px Arial, sans-serif'
    c.fillText(text,256,69,464)
  })
  return material(0xffffff, .15,.44,{map, transparent:bg === 'transparent', depthWrite: bg !== 'transparent'})
}

export function rng(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}

export function palette() {
  const shade = texture(128,128,c=>{
    const gradient = c.createRadialGradient(64,64,0,64,64,64)
    gradient.addColorStop(0,'rgba(0,0,0,.84)')
    gradient.addColorStop(.5,'rgba(0,0,0,.52)')
    gradient.addColorStop(.8,'rgba(0,0,0,.12)')
    gradient.addColorStop(1,'rgba(0,0,0,0)')
    c.fillStyle = gradient
    c.fillRect(0,0,128,128)
  })
  const ao = new T.MeshBasicMaterial({map:shade,transparent:true,depthWrite:false,toneMapped:false})
  const metal = material(0xb6bec4,.79,.32)
  const dark = material(0x303640,.54,.37)
  const rubber = material(0x151920,.06,.56)
  const zinc = material(0xd9dfe4,.88,.24)
  const alu = material(0xc1c7c9,.67,.37)
  const bolt = (parent: Parent, x: number, y: number, z: number, r=.005) => {
    cyl(parent,rubber,r*1.18,.001,x,y,z+.0005,16)
    cyl(parent,zinc,r,.002,x,y,z+.0016,16,r*.88)
    cyl(parent,rubber,r*.56,.0004,x,y,z+.00272,6)
  }
  const shadow = (parent: Parent,w: number,d: number,x: number,y: number,z: number) =>
    surface(parent,ao,w,d,x,y,z+.00035)
  return { metal, dark, rubber, zinc, alu, ao, bolt, shadow }
}

export type Palette = ReturnType<typeof palette>

/** Combine static subassemblies per material, leaving actuators in their own groups. */
export function batch(root: T.Group, shadows = true) {
  const parts = new Map<T.Material,T.BufferGeometry[]>()
  root.updateWorldMatrix(true,true)
  const inverse = root.matrixWorld.clone().invert()
  root.traverse(o=>{
    if (!(o instanceof T.Mesh)) return
    const geometry = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()
    geometry.applyMatrix4(inverse.clone().multiply(o.matrixWorld))
    const bucket = parts.get(o.material) ?? []
    bucket.push(geometry)
    parts.set(o.material,bucket)
  })
  root.clear()
  for (const [mat, geometries] of parts) {
    const obj = add(root,mergeGeometries(geometries),mat,0,0,0)
    obj.castShadow = shadows && !mat.transparent
    obj.receiveShadow = shadows && !mat.transparent
    for (const g of geometries) g.dispose()
  }
  return root
}

export function disposeTree(obj: T.Object3D) {
  const mats = new Set<T.Material>()
  obj.traverse(o=>{
    if (o instanceof T.Mesh || o instanceof T.Line || o instanceof T.Points) {
      o.geometry.dispose()
      if (Array.isArray(o.material)) o.material.forEach(m=>mats.add(m))
      else mats.add(o.material)
    }
  })
  const maps = new Set<T.Texture>()
  for (const m of mats) {
    for (const field of Object.values(m)) if (field instanceof T.Texture) maps.add(field)
    m.dispose()
  }
  for (const map of maps) map.dispose()
  obj.removeFromParent()
}
