import { Euler, Matrix4 } from 'three'
import { actions, ScriptError, type Expr, type Program, type Statement } from './parser'
import { DEG, forward, fromPose, interpolate, inverse, orientation, position, toPose, type RobotId } from './kinematics'

export class Pose {
  constructor(public values: number[]) {}
}
export type Value = number | string | boolean | number[] | Pose
type Scope = Map<string,Value>
export type Step = { name:string, line:number, args:Value[], keys:Map<string,Value> }
type Evaluation<T> = Generator<Step,T,void>
export type InterpreterState = {
  model: RobotId, q: number[], tcp:number[], inputs:boolean[], outputs:boolean[],
  analogIn:number[], analogOut:number[], variables:Scope
}
export const display = (v: Value):string => v instanceof Pose?'p'+display(v.values):Array.isArray(v)?'['+v.map(display).join(', ')+']':
  typeof v==='number'?String(+v.toFixed(6)): typeof v==='boolean'?v?'True':'False':v

export function numeric(v: Value|undefined) {
  if (typeof v!=='number'||!Number.isFinite(v)) throw new Error('有限の数値を指定してください')
  return v
}
export function bool(v:Value|undefined) {
  if(typeof v!=='boolean' && v!==1 && v!==0) throw new Error('True または False を指定してください')
  return Boolean(v)
}
export function vector(v:Value|undefined, length=6) {
  const values=v instanceof Pose?v.values:v
  if(!Array.isArray(values)||values.length!==length||!values.every(Number.isFinite))
    throw new Error(length+' 個の有限の数値が必要です')
  return values
}
export function indexOf(v:Value|undefined, length:number) {
  const n=numeric(v)
  if(!Number.isInteger(n)||n<0||n>=length) throw new Error('番号は 0 ～ '+(length-1)+' で指定してください')
  return n
}
export function ioIndex(name:string,v:Value|undefined) {
  if(name.includes('tool_')) return 16+indexOf(v,2)
  if(name.includes('configurable_')) return 8+indexOf(v,8)
  const i=indexOf(v,name.includes('standard_')?8:10)
  return i<8?i:16+i-8
}

function arithmetic(op:string, a:number,b:number) {
  switch(op) {
    case '+':return numeric(a+b)
    case '-':return numeric(a-b)
    case '*':return numeric(a*b)
    case '/':return numeric(a/b)
    case '%':return numeric(a%b)
    default:throw new Error('演算子が不正です')
  }
}

function binary(op:string, left:Value, right:Value):Value {
  switch(op) {
    case '==':return JSON.stringify(left)===JSON.stringify(right)
    case '!=':return JSON.stringify(left)!==JSON.stringify(right)
    case 'and':return bool(left)&&bool(right)
    case 'or':return bool(left)||bool(right)
    case 'xor':return bool(left)!==bool(right)
    case '<':return numeric(left)<numeric(right)
    case '>':return numeric(left)>numeric(right)
    case '<=':return numeric(left)<=numeric(right)
    case '>=':return numeric(left)>=numeric(right)
  }
  if(op==='+' && typeof left==='string') return left+display(right)
  const a=left instanceof Pose?left.values:left
  const b=right instanceof Pose?right.values:right
  if(Array.isArray(a) || Array.isArray(b)) {
    if(Array.isArray(a) && Array.isArray(b) && a.length!==b.length) throw new Error('リストの長さが異なります')
    const v=Array.from({length:Array.isArray(a)?a.length:(b as number[]).length},(_,i)=>
      arithmetic(op,Array.isArray(a)?a[i]:numeric(a),Array.isArray(b)?b[i]:numeric(b)))
    return left instanceof Pose||right instanceof Pose?new Pose(v):v
  }
  return arithmetic(op,numeric(a),numeric(b))
}

function builtin(s:InterpreterState,{name,args,keys}:Step): Value {
  const arg=(i:number,key?:string)=>args[i]??(key?keys.get(key):undefined)
  const num=(i:number)=>numeric(arg(i))
  const mat=(i:number)=>fromPose(vector(arg(i)))
  const pose=(m:Matrix4)=>new Pose(toPose(m))
  const value=arg(0)
  switch(name) {
    case 'd2r':return num(0)*DEG
    case 'r2d':return num(0)/DEG
    case 'sin':case 'cos':case 'tan':case 'acos':case 'asin':case 'atan':
    case 'abs':case 'sqrt':case 'floor':case 'ceil':return Math[name](num(0))
    case 'ln':return Math.log(num(0))
    case 'atan2':return Math.atan2(num(0),num(1))
    case 'pow':return Math.pow(num(0),num(1))
    case 'to_str': return display(args[0])
    case 'str_cat':return display(args[0])+display(args[1])
    case 'length':
      if(value instanceof Pose) return 6
      if(Array.isArray(value)||typeof value==='string')return value.length
      throw new Error('リストまたは文字列が必要です')
    case 'norm':return value instanceof Pose?Math.hypot(...value.values):Array.isArray(value)?Math.hypot(...value):Math.abs(num(0))
    case 'get_actual_joint_positions':return [...s.q]
    case 'get_tcp_offset':return new Pose([...s.tcp])
    case 'get_actual_tool_flange_pose':return pose(forward(s.model,s.q))
    case 'get_actual_tcp_pose':return pose(forward(s.model,s.q,s.tcp))
    case 'get_forward_kin':return pose(forward(s.model,vector(arg(0,'q')??s.q),vector(arg(1,'tcp')??s.tcp)))
    case 'get_inverse_kin':case 'get_inverse_kin_has_solution': {
      const q=inverse(s.model,fromPose(vector(arg(0,'x'))),vector(arg(1,'qnear')??s.q),vector(arg(4,'tcp')??s.tcp))
      if (name!=='get_inverse_kin') return !!q
      if (!q) throw new Error('目標までの逆運動学解がありません')
      return q
    }
    case 'pose_trans':return pose(mat(0).multiply(mat(1)))
    case 'pose_inv':return pose(mat(0).invert())
    case 'pose_add':case 'pose_sub': {
      const a=mat(0),b=mat(1)
      const p=position(a).addScaledVector(position(b),name==='pose_add'?1:-1)
      return pose(a.multiply(name==='pose_add'?b:b.invert()).setPosition(p))
    }
    case 'interpolate_pose':return pose(interpolate(mat(0),mat(1),num(2)))
    case 'point_dist':return position(mat(0)).distanceTo(position(mat(1)))
    case 'pose_dist':return Math.max(position(mat(0)).distanceTo(position(mat(1))),.25*orientation(mat(0)).angleTo(orientation(mat(1))))
    case 'rotvec2rpy':{
      const r=new Euler().setFromRotationMatrix(fromPose([0,0,0,...vector(value,3)]),'ZYX')
      return [r.x,r.y,r.z]
    }
    case 'rpy2rotvec':{
      const [x,y,z]=vector(value,3)
      return toPose(new Matrix4().makeRotationFromEuler(new Euler(x,y,z,'ZYX'))).slice(3)
    }
    case 'get_standard_analog_in':return s.analogIn[indexOf(value,2)]
    case 'get_standard_analog_out':return s.analogOut[indexOf(value,2)]
    default:
      if(name.endsWith('digital_out')) return s.outputs[ioIndex(name,value)]
      if(name.endsWith('digital_in')) return s.inputs[ioIndex(name,value)]
      throw new Error('未対応の関数です「'+name+'」')
  }
}

const cloneValue=(v:Value)=>v instanceof Pose?new Pose([...v.values]):Array.isArray(v)?[...v]:v
type Control = {kind:'return', value:Value}|{kind:'break'|'continue'}|undefined

/** Cooperative VM. Each statement yields before evaluation, so even a busy loop
 * can be stopped without blocking rendering or the emergency-stop button. */
export function* execute(program:Program, s:InterpreterState):Evaluation<void> {
  const globals=s.variables
  let line=1, calls=0, steps=0
  const tick=(n:number):Step=>{
    line=n
    if (++steps>200000) throw new ScriptError(n,'実行上限の20万ステップに達しました')
    return {name:'line',line,args:[],keys:new Map()}
  }

  function* evaluate(node:Expr, local:Scope):Evaluation<Value> {
    const ev=(e:Expr)=>evaluate(e,local)
    switch(node.tag) {
      case 'literal':return node.value
      case 'name':{
        const v=local.get(node.name)??globals.get(node.name)
        if(v!==undefined)return v
        if(node.name==='pi'||node.name==='PI') return Math.PI
        throw new Error('未定義の変数です「'+node.name+'」')
      }
      case 'list': {
        const a:number[]=[]
        if(node.items.length>1024) throw new Error('リストは1024要素までです')
        for(const e of node.items) a.push(numeric(yield* ev(e)))
        return node.pose?new Pose(a):a
      }
      case 'index': {
        const list=yield* ev(node.collection)
        const a=list instanceof Pose?list.values:list
        if(!Array.isArray(a))throw new Error('リストまたはポーズが必要です')
        return a[indexOf(yield* ev(node.index),a.length)]
      }
      case 'unary':{
        const v=yield* ev(node.expr)
        return node.op==='not'?!bool(v):node.op==='-'?binary('*',-1,v):v
      }
      case 'binary':{
        const left=yield* ev(node.left)
        if(node.op==='and' && !bool(left)) return false
        if(node.op==='or' && bool(left)) return true
        const v=binary(node.op,left,yield* ev(node.right))
        if(typeof v==='string' && v.length>8192)throw new Error('文字列が長すぎます')
        return v
      }
      case 'call':{
        const name=node.name, args:Value[]=[], keys=new Map<string,Value>()
        for(const arg of node.args) args.push(yield* ev(arg))
        for(const [key,val] of node.keys) keys.set(key,yield* ev(val))
        const fn=program.functions.get(name)
        if(fn) {
          if(++calls>24) throw new Error('関数呼び出しが深すぎます')
          const memo=line
          const inner:Scope=new Map()
          if(args.length+keys.size!==fn.params.length) throw new Error(name+' の引数の数が不正です')
          fn.params.forEach((p,i)=>{
            const param=args[i]??keys.get(p)
            if(param===undefined) throw new Error('引数 '+p+' が必要です')
            inner.set(p,cloneValue(param))
          })
          const result=yield* visit(fn.body,inner)
          calls--;line=memo
          return result?.kind==='return'?result.value:0
        }
        const step={name,line,args,keys}
        if(actions.has(name)) {yield step;return 0}
        const v=builtin(s,step)
        if(typeof v==='number') numeric(v)
        if(typeof v==='string' && v.length>8192) throw new Error('文字列が長すぎます')
        return v
      }
    }
  }

  function* visit(body:Statement[], local:Scope):Evaluation<Control> {
    for(const st of body) {
      yield tick(st.line)
      const ev=(e:Expr)=>evaluate(e,local)
      switch(st.type) {
        case 'assign':{
          const v=yield* ev(st.expr)
          const target=(st.scope==='global'||(!st.scope&&!local.has(st.name)&&globals.has(st.name)))?globals:local
          if(st.index) {
            const old=target.get(st.name)
            const a=old instanceof Pose?old.values:old
            if(!Array.isArray(a)) throw new Error('リストが必要です')
            a[indexOf(yield* ev(st.index),a.length)]=numeric(v)
          } else {
            if(target.size>=512 && !target.has(st.name)) throw new Error('変数が多すぎます')
            target.set(st.name,cloneValue(v))
          }
          break
        }
        case 'expression':yield* ev(st.expr);break
        case 'return':return {kind:'return',value:st.expr?yield* ev(st.expr):0}
        case 'if':{
          for(const branch of st.branches) {
            if(!branch.test || bool(yield* ev(branch.test))) {
              const signal=yield* visit(branch.body,local)
              if(signal) return signal
              break
            }
          }
          break
        }
        case 'while':{
          while(bool(yield* ev(st.test))) {
            const signal=yield* visit(st.body,local)
            if(signal?.kind==='return') return signal
            if(signal?.kind==='break') break
            yield tick(st.line)
          }
          break
        }
        case 'break':case 'continue':return {kind:st.type}
        case 'pause':case 'halt':yield {name:st.type,line:st.line,args:[],keys:new Map()};break
      }
    }
    return undefined
  }

  try {yield* visit(program.main,globals)}
  catch(err) {
    if(err instanceof ScriptError) throw err
    throw new ScriptError(line,err instanceof Error?err.message:String(err))
  }
}
