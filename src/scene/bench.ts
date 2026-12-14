import * as T from 'three'
import { deck, layout, type Environment } from '../sim/task'
import { type RobotId } from '../sim/kinematics'
import { batch, box, cyl, group, material, palette, rng, sticker, surface, texture, wire, type Palette } from './parts'

type Table = ReturnType<typeof layout>

function toolingSurface(w: number, d: number) {
  const nx = Math.round(w / .05), ny = Math.round(d / .05)
  const tile = 128
  const random = rng(14211)
  const map = texture(tile*4,tile*4,c => {
    c.fillStyle = '#c7ccd0'
    c.fillRect(0,0,512,512)
    for(let n=0;n<7200;n++) {
      c.fillStyle = random()>.5 ? 'rgba(255,255,255,.034)' : 'rgba(53,61,69,.03)'
      c.fillRect(random()*635-125,random()*512,random()*212,.5+random())
    }
    for(let n=0;n<40;n++){
      c.beginPath()
      const x=random()*512, y=random()*512
      c.moveTo(x,y)
      c.lineTo(x+random()*80,y+random()*50-25)
      c.strokeStyle='rgba(255,255,255,0.13)'
      c.lineWidth=.6
      c.stroke()
    }
    for(let x=64;x<512;x+=128) for(let y=64;y<512;y+=128) {
      const g = c.createLinearGradient(x-6,y-9,x+5,y+12)
      g.addColorStop(0,'#606970')
      g.addColorStop(.39,'#858c94')
      g.addColorStop(.66,'#e6edf2')
      g.addColorStop(1,'#fff')
      c.fillStyle=g
      c.beginPath(); c.arc(x,y,11.2,0,2*Math.PI); c.fill()
      const hole=c.createLinearGradient(x,y-11,x,y+10)
      hole.addColorStop(0,'#161a20')
      hole.addColorStop(.5,'#10141c')
      hole.addColorStop(.83,'#393d46')
      hole.addColorStop(1,'#88939a')
      c.fillStyle=hole
      c.beginPath(); c.arc(x,y,8,0,2*Math.PI); c.fill()
    }
  })
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.repeat.set(nx/4,ny/4)
  return material(0xd3d8dd,.43,.48,{map})
}

function extrusionFrame(root: T.Group, p: Palette, table: Table) {
  const {lengthX:w,lengthY:d,centerX:cx} = table
  const frame = group(root,cx,0,deck)
  const wall = material(0x5c6771,.44,.49)
  box(frame,p.alu,w,d,.042,0,0,-.021,.006)
  // Separate the brushed top from its underlying solid even at wide camera distances.
  const top=toolingSurface(w,d)
  top.polygonOffset=true
  top.polygonOffsetUnits=-2
  surface(frame,top,w-.01,d-.01,0,0,.00015)
  for(const s of [-1,1]) {
    box(frame,p.alu,w-.045,.045,.088,0,s*(d/2-.033),-.087,.001)
    box(frame,p.alu,.045,d-.063,.088,s*(w/2-.033),0,-.087,.001)
    for (const h of [-.064,-.109]) {
      box(frame,p.rubber,w-.044,.003,.009,0,s*(d/2-.011),h)
      box(frame,p.rubber,.003,d-.08,.009,s*(w/2-.011),0,h)
      box(frame,wall,w-.047,.003,.002,0,s*(d/2-.0105),h-.005)
    }
    for (const t of [-1,1]) {
      const x = s*(w/2-.057), y=t*(d/2-.057)
      box(frame,p.alu,.09,.09,.635,x,y,-.45,.002)
      for (const dx of [-.022,.022]) {
        box(frame,p.rubber,.009,.002,.628,x+dx,y+t*.045,-.45)
        box(frame,p.rubber,.002,.009,.628,x+s*.045,y+dx,-.45)
      }
      box(frame,p.dark,.092,.092,.016,x,y,-.773,.003)
      cyl(frame,p.zinc,.015,.039,x,y,-.794)
      cyl(frame,p.rubber,.047,.022,x,y,-.823)
      p.bolt(frame,s*(w/2-.024),t*(d/2-.024),0,.008)
      const plate = group(frame,x,t*(d/2-.008),-.087)
      plate.rotation.x=-t*Math.PI/2
      box(plate,p.dark,.068,.076,.004,0,0,0,.001)
      for (const i of [-1,1]) for (const j of [-1,1]) p.bolt(plate,.022*i,.022*j,.002,.005)
    }
  }
  box(frame, wall, w-.267,d-.11,.553,0,0,-.424,.008)
  box(frame, p.rubber,w-.30,.012,.5,0,-d/2+.059,-.42)
  for (const s of [-1,1]) {
    box(frame, p.alu,(w-.31)/2,.013,.493,s*(w-.305)/4,-d/2+.052,-.42,.006)
    box(frame, p.dark,.022,.03,.13,s*.042,-d/2+.032,-.36,.007)
  }
  const tag = sticker('CELL  01','#193443','#f4fafc',5)
  surface(frame,tag,.16,.04,-w*.24,-d/2+.008,-.086).rotation.x=Math.PI/2
  const stripe = texture(128,128,c=>{
    c.fillStyle='#ffbd12'; c.fillRect(0,0,128,128)
    c.fillStyle='#202326'
    for (let i=-2;i<2;i++) {
      c.beginPath()
      c.moveTo(i*128,128); c.lineTo(i*128+64,128); c.lineTo(i*128+192,0); c.lineTo(i*128+128,0)
      c.fill()
    }
  })
  stripe.wrapS=T.RepeatWrapping
  stripe.repeat.x=8
  const tape = material(0xffffff,.17,.47,{map:stripe})
  for(const s of [-1,1]) surface(frame,tape,.175,.020,s*(w/2-.09),-d/2-.0005,-.022).rotation.x = Math.PI/2
}

function workpiece(parent: T.Group, p: Palette, table: Table) {
  const {width:w, height:h, length:d, parcel} = table
  const center = group(parent)
  if (parcel) {
    box(center,material(0xb48555,.03,.82),w,d,h,0,0,0,.0014)
    box(center,material(0xb48f62,.1,.45),w*.25,d+.0008,h+.0008,0,0,0)
    surface(center,sticker('▍▏▍▎▍▉▍▐','#eeeeeb','#1b2023'),.031,.015,.008,-.012,h/2+.0007)
  } else {
    const orange = material(0xff700b,.22,.33)
    box(center,orange,w,d,h,0,0,0,.0035)
    box(center,p.rubber,w+.0002,d+.0002,.0024,0,0,-h*.29,.001)
    cyl(center,p.dark,.015,.0015,0,0,h/2,36)
    cyl(center,p.zinc,.012,.002,0,0,h/2+.0001,36)
    cyl(center,p.rubber,.007,.0025,0,0,h/2+.0001,24)
    for(const i of [-1,1]) for (const j of [-1,1]) p.bolt(center,.019*i,.019*j,h/2,.0021)
  }
  return batch(center)
}

function fixture(parent:T.Group, p:Palette, table:Table, from:boolean) {
  const {x,y,z} = from ? table.from : table.to
  const h = z-deck-table.height/2
  const width = from ? .155 : .158
  const d = from ? table.step*2+.14 : .155
  const o = group(parent,x,y+(from ? table.step : 0),deck)
  const black = material(0x222c38,.46,.38)
  const blue = material(0x1078b4,.48,.38)
  const teal = material(0x4ce1cd,.28,.32)
  p.shadow(o,width*1.72,d*1.53,0,0,0)
  box(o,black,width,d,h,0,0,h/2,.004)
  box(o,blue,width+.0005,d+.0005,.004,0,0,.008,.0015)
  for(const i of [-1,1]) for (const j of [-1,1]) p.bolt(o,i*(width/2-.012),j*(d/2-.012),h,.004)
  for (const index of from ? [-1,0,1] : [0]) {
    const centerY = index*table.step
    box(o,p.rubber,.079,.079,.0014,0,centerY,h)
    for (const s of [-1,1]) {
      box(o,from ? p.metal : teal,.079,.003,.002,0,centerY+s*.039,h+.0004)
      box(o,from ? p.metal : teal,.003,.079,.002,s*.039,centerY,h+.0004)
      for(const k of [-1,1]) cyl(o,p.zinc,.003,.009,k*.021,centerY+s*.031,h+.004)
    }
  }
  const label=sticker(from?'PICK':'PLACE',from?'#20394c':'#105854','#f6fdff',4)
  surface(o,label,.068,.016,0,-d/2-.0004,h/2).rotation.x = Math.PI/2
}

function parcelStation(parent:T.Group, p:Palette, table:Table) {
  const { from, to } = table
  const roller = group(parent,from.x,.075,deck)
  const blue = material(0x1f557f,.5,.4)
  const timber = material(0xc29569,.0,.75)
  const depth = table.lengthY-.23
  box(roller,p.rubber,.166,depth,.019,0,0,.01)
  for (let i=0;i<depth/.026-1;i++) cyl(roller,p.metal,.012,.155,0,-depth/2+.018+i*.026,.032,20).rotation.y = Math.PI/2
  for (const s of [-1,1]) {
    box(roller,blue,.011,depth,.049,s*.085,0,.024,.002)
    for(let i=0;i<depth/.08;i++) p.bolt(roller,.085*s,-depth/2+.04+i*.08,.05,.003)
  }
  const pallet = group(parent,to.x,to.y,deck)
  for (const x of [-.07,0,.07]) box(pallet,timber,.022,.17,.029,x,0,.0145,.001)
  for (let i=-2;i<=2;i++) box(pallet,timber,.173,.031,.008,0,i*.035,.033,.001)
  p.shadow(pallet,.263,.263,0,0,0)
}

function stackLight(parent: T.Group, p: Palette, x:number, y:number) {
  const o = group(parent,x,y,deck)
  cyl(o,p.dark,.041,.008,0,0,.004)
  cyl(o,p.metal,.019,.045,0,0,.026)
  cyl(o,p.zinc,.011,.26,0,0,.176)
  cyl(o,p.dark,.027,.036,0,0,.308)
  const lamps:T.MeshStandardMaterial[]=[]
  for(const [i,color] of [0x04b371,0xe5850e,0xbf2123].entries()){
    const mat = material(color,.16,.23,{emissive:color, emissiveIntensity:i===0?1.1:.075})
    lamps.push(mat)
    const z = .35+i*.049
    cyl(o,mat,.026,.044,0,0,z)
    for (let j=-3;j<=3;j++) cyl(o,mat,.0266,.0018,0,0,z+j*.005)
    cyl(o,p.dark,.027,.005,0,0,z+.024)
  }
  cyl(o,p.dark,.027,.01,0,0,.477,32,.025)
  return lamps
}

function tray(parent:T.Group,p: Palette, x:number,y:number) {
  const o = group(parent,x,y,deck)
  const plastic = material(0x0961a1,.06,.45)
  const rim = material(0x1482c9,.13,.38)
  const inner = material(0x08477e,.04,.64)
  const w=.175, d=.263
  p.shadow(o,w*1.65,d*1.58,0,0,0)
  box(o,inner,w,d,.012,0,0,.007,.003)
  for(const side of [-1,1]) {
    box(o,plastic,.006,d,.109,side*(w/2-.003),0,.057,.002)
    box(o,rim,.012,d+.01,.008,side*w/2,0,.112,.002)
    box(o,plastic,w,.006,side===1?.108:.055,0,side*d/2,side===1?.057:.032,.002)
    box(o,rim,w+.01,.012,.008,0,side*d/2,side===1?.112:.06,.002)
    for(let i=-1;i<=1;i++) box(o,plastic,.004,.014,.094,side*(w/2+.001),i*.082,.055)
    const corner=box(o,plastic,.006,.09,.045,side*(w/2-.002),-.093,.084)
    corner.rotation.x=.2
  }
  for (let k=0;k<7;k++) {
    const x = (k%3-1)*.046, y= -.078+Math.floor(k/3)*.055
    cyl(o,p.metal,.021,.033,x,y,.028)
    cyl(o,p.dark,.012,.001,x,y,.045)
  }
  surface(o,sticker('BIN  02','#e1e7e9','#123449',6),.108,.026,0,-d/2-.0034,.032).rotation.x = Math.PI/2
}

export function buildBench(model: RobotId, env: Environment) {
  const table = layout(model,env)
  const { lengthX, lengthY, centerX, from, step } = table
  const p = palette()
  const root = new T.Group()
  const fixed = group(root)
  extrusionFrame(fixed,p,table)
  if (table.parcel) parcelStation(fixed,p,table)
  else {
    fixture(fixed,p,table,true)
    fixture(fixed,p,table,false)
  }
  const first=workpiece(root,p,table)
  const parts=[first,first.clone(),first.clone()].map((part,i)=>{
    if(i)root.add(part)
    part.position.copy(from)
    part.position.y+=step*i
    const shade=p.shadow(root,.129,.122,from.x,from.y+i*step,from.z-table.height/2+.001)
    return {part,shade}
  })
  const lamps=stackLight(fixed,p,centerX-lengthX/2+.07,lengthY/2-.07)
  tray(fixed,p,centerX-lengthX/2+.153,-lengthY*.255)
  wire(fixed,p.rubber,.004,[[from.x+.07,from.y+.18,0],[from.x+.13,from.y+.19,deck+.005],[from.x+.146,.25,deck+.004],[from.x+.18,lengthY*.5-.045,deck+.006],[from.x+.19,lengthY*.5-.03,deck-.006]])
  batch(fixed)
  return {root,table,parts,lamps}
}
