import * as T from 'three'
import { batch, box, cyl, group, material, palette, rng, sticker, surface, texture, wire, type Palette } from './parts'
import type { layout } from '../sim/task'

function floor(root: T.Group, p: Palette) {
  const random = rng(84)
  const map = texture(512,512,c=>{
    c.fillStyle='#878d90'
    c.fillRect(0,0,512,512)
    for(let k=0;k<50000;k++){
      const size = Math.pow(random(),6)*14+1
      c.fillStyle='rgba('+(random()>.5?'255,255,255,':'0,0,0,')+(.038/Math.sqrt(size))+')'
      c.fillRect(random()*512,random()*512,size,size)
    }
    c.fillStyle='#626a6f'
    c.fillRect(0,0,512,1); c.fillRect(0,0,1,512)
  })
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.repeat.set(6,6)
  const concrete = material(0xb9c5cc,.1,.63,{map})
  surface(root,concrete,12,12,0,0,-.851)
  const line = material(0xf1b940,.13,.51)
  for (const s of [-1,1]) {
    box(root,line,.074,8,.002,s*1.73,0,-.849)
    box(root,line,3.4,.075,.002,0,s*1.48,-.849)
  }
  p.shadow(root,3.35,2.15,0,0,-.85)
}

function shelving(root:T.Group, p:Palette) {
  const blue=material(0x105389,.4,.46), orange=material(0xf47112,.36,.54)
  const board=texture(128,128,c=>{
    const gradient=c.createLinearGradient(0,0,0,128)
    for(const [n,v] of [[0,255],[.035,231],[.55,210],[.95,179],[1,98]]){
      gradient.addColorStop(n,'rgb('+v+','+v+','+v+')')
    }
    c.fillStyle=gradient
    c.fillRect(0,0,128,128)
    c.strokeStyle='#0003'
    c.lineWidth=2
    c.strokeRect(0,0,128,128)
    for(let i=0;i<128;i+=3){c.fillStyle='#fcf5e510';c.fillRect(i,0,1,128)}
  })
  const label=texture(256,144,c=>{
    c.fillStyle='#f4f0e7'
    c.fillRect(0,0,256,144)
    c.fillStyle='#1e2631'
    c.font='bold 36px sans-serif'
    c.fillText('A  0731',14,45)
    c.fillRect(14,51,224,2)
    for(let x=16;x<230;x+=8+(x%7)){
      c.fillRect(x,67,3+x%5,47)
      c.fillRect(x,120,3,8)
    }
  })
  const sticker=material(0xffffff,0,.6,{map:label})
  const paper=[0xbf9569,0x987551,0xd4ae7e,0xaf845e].map(color=>material(color,0,.89,{map:board}))
  const tape=material(0xd0ab76,.03,.5,{map:board})
  const rackDeck=material(0x594d3f,.2,.65)
  const corner=material(0xffa812,.2,.5)
  const random=rng(140)
  for (const s of [1,-1]) {
    const rack = group(root,0,s*3.34,-.85)
    if(s<0) rack.rotation.z=Math.PI
    for(let i=0;i<6;i++) {
      const x=-4.25+i*1.7
      for (const j of [-1,1]) {
        box(rack,blue,.075,.072,4.3,x,.44*j,2.15)
        box(rack,blue,.095,.019,4.3,x,.47*j,2.15)
      }
      for(let n=0;n<62;n++) box(rack,p.dark,.018,.008,.028,x,-.48,.09+n*.068)
      box(rack,corner,.161,.151,.461,x,-.47,.23,.008)
      box(rack,p.dark,.204,.2,.045,x,-.47,.024)
      p.shadow(rack,.59,.58,x,-.47,.001)
      for(let k=0;k<5;k++) {
        const cross = box(rack,blue,.025,.026,1.24,x,0,.43+k*.86)
        cross.rotation.x=k%2?.8:-.8
      }
      if (i===5) continue
      for(let l=0;l<4;l++){
        const z = l*1.02+.16
        box(rack,rackDeck,1.66,.88,.044,x+.85,0,z)
        for(const j of [-1,1]){
          box(rack,orange,1.68,.068,.109,x+.85,j*.441,z-.03,.006)
          box(rack,p.dark,1.61,.05,.012,x+.85,j*.436,z-.09)
        }
        surface(rack,sticker,.159,.071,x+.2,-.476,z-.03).rotation.x=Math.PI/2
        box(rack,corner,.19,.004,.063,x+1.49,-.477,z-.03)
        for(let c=0;c<4;c++) {
          if(random()>.81) continue
          const h=.23+random()*.17
          const px=x+.275+c*.384, py=.19*random()-.113
          const count=random()>.7?1:2
          p.shadow(rack,.71,.91,px,py,z+.023)
          for(let pyIndex=0;pyIndex<count;pyIndex++){
            const pz=z+.025+h/2+pyIndex*h
            const parcel=group(rack,px,py,pz)
            parcel.rotation.z=(random()-.5)*.074
            box(parcel,paper[Math.floor(random()*4)],.36,.55,h-.004,0,0,0,.005)
            box(parcel,tape,.049,.553,h-.002,0,0,0)
            surface(parcel,sticker,.126,.076,-.088,-.277,.023).rotation.x=Math.PI/2
            if(random()>.62){
              box(parcel,p.rubber,.082,.003,.028,.103,-.276,h*.25)
              box(parcel,p.rubber,.116,.003,.006,.098,-.276,-h*.33)
            }
          }
        }
      }
    }
  }
}

function factoryEquipment(root:T.Group,p:Palette) {
  const { dark, alu, metal, rubber }=p
  const wall = material(0xb8c3c9,.29,.48)
  const blue = material(0x24789d,.36,.45)
  const amber = material(0xe7a51b,.29,.53)
  const black = material(0x273541,.48,.23)
  const glow = material(0x63accc,.03,.32,{emissive:0x1b647d, emissiveIntensity:.45})
  for (const side of [-1]) {
    const line = group(root,0,side*2.68,-.85)
    if(side<0) line.rotation.z=Math.PI
    for(let i=0;i<4;i++) {
      const x=-3.7+i*2.35
      if (i===2 && side===1) continue
      const machine = group(line,x,.65,0)
      box(machine,dark,1.84,1.52,.17,0,0,.10)
      box(machine,wall,1.94,1.62,1.91,0,0,1.117,.022)
      box(machine,blue,1.956,1.638,.21,0,0,.31)
      box(machine,rubber,1.22,.023,1.09,-.18,-.823,1.31)
      for (const j of [-1,1]) {
        const mid = -.18+.305*j
        box(machine,alu,.598,.042,1.073,mid,-.836,1.31)
        box(machine,black,.426,.046,.565,mid,-.854,1.436)
        box(machine,dark,.027,.087,.4,-.18+.047*j,-.885,1.34)
      }
      box(machine,dark,.319,.12,.668,.693,-.852,1.35)
      box(machine,glow,.259,.014,.213,.693,-.916,1.53)
      for(let k=0;k<6;k++) box(machine,metal,.245,.018,.019,.693,-.918,1.14+k*.039)
      cyl(machine,metal,.025,.24,.739,-.579,2.18)
      cyl(machine,material(0x2db780),.042,.16,.739,-.579,2.38)
    }
    for (const i of [-1,1]) {
      const pole = group(line,i*1.56,-.79,0)
      box(pole,dark,.24,.24,.029,0,0,.015)
      cyl(pole,amber,.055,1.08,0,0,.545)
      for(const h of [.51,.7,.89]) cyl(pole,rubber,.056,.085,0,0,h)
      cyl(pole,amber,.055,.022,0,0,1.09,16,.046)
      box(pole,amber,1.6,.072,.082,i*.81,0,.83)
      box(pole,amber,1.6,.072,.082,i*.81,0,.43)
    }
  }
  // Low return conveyor behind the workstation.
  const conveyor=group(root,.2,-1.36,-.85)
  for (const y of [-.221,.221]) {
    box(conveyor,metal,3.9,.039,.102,0,y,.754)
    box(conveyor,dark,3.9,.042,.01,0,y,.752)
    for(const x of [-1.72,-.8,.66,1.76]) box(conveyor,alu,.044,.044,.73,x,y,.365)
  }
  for(let i=0;i<58;i++) cyl(conveyor,p.zinc,.031,.426,-1.88+i*.066,0,.77,12).rotation.x=Math.PI/2
  for(const x of [-1.45,.82,1.48]){
    box(conveyor,blue,.47,.355,.244,x,0,.927,.009)
    box(conveyor,blue,.491,.374,.036,x,0,1.048,.005)
    box(conveyor,p.alu,.164,.006,.061,x-.07,-.178,.943)
    for (let i=-1;i<=1;i++) box(conveyor,blue,.012,.367,.219,x+i*.19,0,.917)
  }
}

export function environment(warehouse: boolean) {
  const root=new T.Group(), p=palette()
  const ground = group(root), background = group(root)
  floor(ground,p)
  if (warehouse) shelving(background,p)
  else {
    factoryEquipment(background,p)
    // Keep the main aisle open to the photographic shop floor.
    ground.visible = false
    background.rotation.z = -Math.PI/2
    background.position.x = -.92
  }
  batch(ground)
  batch(background,false)
  return root
}

export function pendantStand(table: ReturnType<typeof layout>) {
  const root = new T.Group()
  const p = palette(), edge = table.centerX + table.lengthX/2
  const blue = material(0x8db8d2,.22,.38)
  const red = material(0xc31e18,.24,.25)
  const yellow = material(0xffbd04,.18,.43)
  const x = edge+.068, y = -table.lengthY*.32
  box(root,p.dark,.15,.15,.03,edge-.047,y,-.079,.005)
  box(root,p.alu,.04,.07,.288,x,y,.042,.003)
  box(root,p.dark,.066,.09,.022,x,y,.188,.004)
  const pad=group(root,x,y-.02,.218)
  pad.rotation.z=-.43
  pad.rotation.x=.98
  box(pad,p.dark,.321,.252,.042,0,0,-.015,.014)
  box(pad,blue,.326,.257,.02,0,0,.013,.009)
  box(pad,p.rubber,.286,.179,.003,0,-.022,.023,.0014)
  const display=texture(640,400,c=>{
    c.fillStyle='#333'; c.fillRect(0,0,640,400)
    c.fillStyle='#eeeeee'; c.fillRect(0,35,640,330)
    c.fillStyle='#fff'; c.fillRect(136,48,308,291)
    c.fillStyle='#70bdf0'; c.fillRect(99,0,32,33)
    for(let i=0;i<6;i++){
      c.fillStyle='#fff'; c.fillRect(9+i*32,6,17,17)
      c.fillStyle='#79c7fa'; c.fillRect(454,170+i*30,19,14); c.fillRect(606,170+i*30,19,14)
      c.fillStyle='#8e989e'; c.fillRect(478,184+i*30,120,3)
    }
    c.strokeStyle='#719dbf'; c.lineWidth=17
    c.beginPath(); c.moveTo(238,267); c.lineTo(265,149); c.lineTo(355,187); c.lineTo(355,223); c.stroke()
    c.fillStyle='#79c7fa'; c.font='bold 84px sans-serif'
    c.fillText('↕',40,145); c.fillText('↔',19,270)
    c.fillStyle='#24db65'; c.beginPath(); c.arc(18,382,11,0,2*Math.PI); c.fill()
  })
  surface(pad,new T.MeshBasicMaterial({map:display}),.282,.176,0,-.022,.025)
  cyl(pad,yellow,.025,.004,-.062,.096,.024)
  cyl(pad,red,.018,.016,-.062,.096,.035)
  cyl(pad,red,.02,.007,-.062,.096,.045,36,.019)
  cyl(pad,p.zinc,.011,.004,-.006,.096,.024)
  surface(pad,sticker('UNIVERSAL ROBOTS','transparent','#131821'),.108,.021,.066,.095,.0234)
  wire(root,p.rubber,.006,[[x-.032,y-.088,.124],[x-.038,y-.101,.053],[x-.006,y-.103,-.124],[x+.03,y-.038,-.332],[x-.033,y+.015,-.4],[edge-.068,y+.05,-.25]])
  return batch(root)
}
