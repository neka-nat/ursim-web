import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { assetUrl } from './assets'
import { frames, LINKS, type RobotId } from '../sim/kinematics'
import { batch, box, cyl, group, material, palette, wire, surface, sticker } from './parts'

export async function robotAsset(model: RobotId) {
  const loader = new GLTFLoader()
  const { scene } = await loader.loadAsync(assetUrl('robots/'+model.toLowerCase()+'.glb'))
  scene.traverse(obj => {
    if (!(obj instanceof T.Mesh)) return
    obj.castShadow = obj.receiveShadow = true
  })
  return scene
}

export function robotRig(model: RobotId, asset: T.Group, preview = false) {
  const root = new T.Group()
  const links = LINKS.map(name => {
    const link = asset.getObjectByName(name)!
    link.matrixAutoUpdate = false
    root.add(link)
    return link
  })
  const flange = links[6]
  const fingers: T.Group[] = []
  let effector: T.Group | undefined
  const mount = new T.Group()
  if (!preview) {
    const { dark, metal, rubber, zinc, alu, bolt, shadow } = palette()
    const body = material(0x262d35, .43, .3)
    const anodized = material(0x0b74af,.5,.36)
    const polyurethane = material(0x181b1e,.08,.75)
    const led = material(0x40e8ff,0,.18,{ emissive:0x1bdcff, emissiveIntensity:.65 })
    const r = model === 'UR3e' ? .060 : model === 'UR5e' ? .075 : .095
    const w = r*2.72
    box(mount, dark, w,w,.0155,0,0,-.008,.004)
    box(mount, metal, w-.004,w-.004,.002,0,0,-.001,.0009)
    for (const i of [-1,1]) for (const j of [-1,1]) bolt(mount,i*w*.41,j*w*.41,.00005,.0065)
    shadow(mount,w*1.78,w*1.78,0,0,-.016)
    shadow(mount,w*1.24,w*1.24,0,0,.0002)
    // Moulded strain relief, power cable and gland in the mounting plate.
    const cable = group(mount)
    cable.rotation.z = .36
    cyl(cable,rubber,.018,.042,-r-.012,0,.03,24).rotation.y = Math.PI/2
    for(let i=0;i<6;i++) cyl(cable,dark,.017-i*.0006,.0033,-r-.029-i*.005,0,.03,24).rotation.y=Math.PI/2
    wire(cable,polyurethane,.009,[[-r-.043,0,.03],[-r-.095,.002,.022],[-r-.16,.032,-.005],[-r-.207,.104,-.005],[-r-.21,.205,-.005],[-r-.19,.249,-.013],[-r-.19,.255,-.033]])
    cyl(cable,rubber,.024,.005,-r-.19,.254,-.015)
    batch(mount)
    root.add(mount)

    effector = group(flange)
    const palm = group(effector)
    cyl(palm, zinc, .034,.008,0,0,.004,48)
    cyl(palm, dark,.036,.014,0,0,.015,48)
    cyl(palm, metal,.0365,.003,0,0,.023,48)
    cyl(palm, rubber,.033,.005,0,0,.027)
    box(palm,body,.108,.063,.050,0,0,.053,.007)
    box(palm,polyurethane,.107,.0632,.006,0,0,.049,.001)
    box(palm,anodized,.103,.058,.004,0,0,.078,.0014)
    box(palm,alu,.104,.049,.008,0,0,.084,.002)
    for (const side of [-1,1]) {
      box(palm,metal,.065,.001,.019,0,side*.0319,.053,.0004)
      const tag = surface(palm,sticker('PG  •  85','#202930','#ffffff',5),.061,.016,0,side*.03255,.053)
      tag.rotation.x = -side*Math.PI/2
      if (side < 0) tag.rotation.z = Math.PI
      box(palm,led,.009,.002,.003,.042,side*.0316,.057,.001)
      for (const x of [-1,1]) {
        const screw = group(palm,x*.044,side*.031,.04)
        screw.rotation.x = -side*Math.PI/2
        bolt(screw,0,0,0,.003)
      }
      const finger = group(effector)
      fingers.push(finger)
      box(finger,dark,.024,.041,.014,0,0,.094,.0018)
      box(finger,metal,.016,.035,.055,side*.003,0,.124,.0017)
      box(finger,polyurethane,.006,.038,.031,-side*.006,0,.14,.001)
      for (let k=0;k<6;k++) box(finger,body,.004,.038,.001,-side*.008,0,.13+k*.004)
      for (const j of [-1,1]) {
        const screw = group(finger,side*.011,j*.009,.12)
        screw.rotation.y = side*Math.PI/2
        bolt(screw,0,0,0,.0029)
      }
      batch(finger)
    }
    wire(palm,rubber,.004,[[-.048,.002,.052],[-.072,0,.042],[-.079,-.004,.006],[-.063,-.008,-.025],[-.034,-.005,-.031]])
    cyl(palm,zinc,.006,.012,-.059,0,.052,18).rotation.y = Math.PI/2
    batch(palm)
  }
  function sync(q: number[], gap: number, gripper: boolean) {
    const matrices = frames(model,q)
    links.forEach((link,i) => {
      link.matrix.copy(matrices[i])
      link.matrixWorldNeedsUpdate = true
    })
    if (effector) {
      effector.visible = gripper
      fingers[0].position.x = -gap/2 - .009
      fingers[1].position.x = gap/2 + .009
    }
  }
  return { root, sync, flange, links }
}
