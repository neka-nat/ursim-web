import { DEG } from './kinematics'
import { list } from './task'
import type { Simulator } from './simulator'

export type MoveType = 'movej'|'movel'

type Motion = { kind: MoveType, target: string, speed: number, accel: number }
type Output = { kind:'output', channel:number, value:boolean }
type Wait = { kind:'wait', seconds:number }
export type Editable = (Motion | Output | Wait) & { indent:string, comment:string }

export function waypoint(sim:Simulator,kind:MoveType) {
  return kind==='movej' ? list(sim.q) : 'p'+list(sim.pose)
}

export function motionText(sim:Simulator,kind:MoveType) {
  const params=kind==='movej'?'a=1.4, v=1.05':'a=1.2, v=0.25'
  return kind+'('+waypoint(sim,kind)+', '+params+')'
}

export function appendLine(source:string,line:string) {
  const lines=source.trimEnd().split('\n')
  const wrapped=lines[0]?.trim().startsWith('def ') && lines.at(-1)?.trim()==='end'
  if(wrapped) lines.splice(lines.length-1,0,'  '+line)
  else if(!source.trim()) return 'def training():\n  '+line+'\nend\n'
  else lines.push(line)
  return lines.join('\n')+'\n'
}

export function teach(sim:Simulator,kind:MoveType) {
  sim.setProgram(appendLine(sim.source,motionText(sim,kind)),sim.name,'taught')
}

const number=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/
const literal=(s:string)=>number.test(s)&&Number.isFinite(Number(s))

// Expose form controls only for unambiguous instructions. Preserve comments
// and indentation. Leave expressions, t, r and other forms in the code editor.
export function editable(line:string):Editable|null {
  if(line.length>2048)return null
  const match=/^(\s*)([a-z_]+)\s*\(([^#()]*)\)(\s*(?:#.*)?)$/.exec(line)
  if(!match)return null
  const [,indent,kind,body,comment]=match
  const params=body.trim()
  if(kind==='sleep' && literal(params) && +params>=0) {
    return {kind:'wait',seconds:+params,indent,comment}
  }
  if(kind==='set_standard_digital_out') {
    const args=/^([0-7])\s*,\s*(True|False)$/.exec(params)
    return args?{kind:'output',channel:+args[1],value:args[2]==='True',indent,comment}:null
  }
  if(kind!=='movej' && kind!=='movel')return null
  const target=/^(p?\[([^\]]+)\]|[a-zA-Z_]\w*)(.*)$/.exec(params)
  if(!target)return null
  if(target[2]){
    const values=target[2].split(',').map(v=>v.trim())
    if(values.length!==6||!values.every(literal))return null
  }
  const options=target[3].split(',')
  if(options.shift()?.trim() || options.length>2)return null
  const values=new Map<string,number>()
  for(const option of options){
    const pair=/^([av])\s*=\s*(\S+)$/.exec(option.trim())
    if(!pair||!literal(pair[2])||+pair[2]<=0||values.has(pair[1]))return null
    values.set(pair[1],+pair[2])
  }
  const speed=values.get('v')??(kind==='movej'?1.05:.25)
  const accel=values.get('a')??(kind==='movej'?1.4:1.2)
  return {kind,indent,comment,target:target[1],speed,accel}
}

export function instruction(n:Editable) {
  let line:string
  if(n.kind==='output')line='set_standard_digital_out('+n.channel+', '+(n.value?'True':'False')+')'
  else if(n.kind==='wait')line='sleep('+n.seconds+')'
  else line=n.kind+'('+n.target+', a='+n.accel+', v='+n.speed+')'
  return n.indent+line+n.comment
}

// PolyScope displays angular rates in degrees, linear rates in millimetres.
export function rateScale(kind:MoveType) {
  return kind==='movej'?1/DEG:1000
}
