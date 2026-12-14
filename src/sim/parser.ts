export const MAX_BYTES = 256 * 1024

export class ScriptError extends Error {
  constructor(public line:number, detail:string) {
    super((line ? line+' 行目　' : '')+detail)
  }
}

type Token = { kind:'number'|'name'|'string'|'op'|'eol'|'eof', value:string, line:number }
export type Expr =
  | { tag:'literal', value:string|number|boolean }
  | { tag:'name', name:string }
  | { tag:'list', pose:boolean, items:Expr[] }
  | { tag:'index', collection:Expr, index:Expr }
  | { tag:'unary', op:string, expr:Expr }
  | { tag:'binary', op:string, left:Expr, right:Expr }
  | { tag:'call', name:string, args:Expr[], keys:Map<string,Expr> }

export type Statement = { line:number } & (
  | { type:'assign', name:string, index?:Expr, scope:string, expr:Expr }
  | { type:'expression', expr:Expr }
  | { type:'while', test:Expr, body:Statement[] }
  | { type:'if', branches:{test?:Expr, body:Statement[]}[] }
  | { type:'break'|'continue'|'halt'|'pause' }
  | { type:'return', expr?:Expr }
)
export type Definition = { line:number, params:string[], body:Statement[] }
export interface Program {
  main: Statement[]
  functions: Map<string, Definition>
  lines: number[]
  warnings: string[]
}

export const motions = ['movej','movel','movec','movep','speedj','speedl','servoj','stopj','stopl']
export const actions = new Set([...motions,'sleep','sync','textmsg','popup','halt','pause',
  'set_tcp','set_payload','set_digital_out','set_standard_digital_out','set_tool_digital_out','set_configurable_digital_out',
  'set_analog_out','set_standard_analog_out','set_gravity'])
const builtins = new Set([...actions,'get_actual_joint_positions','get_actual_tcp_pose','get_actual_tool_flange_pose',
  'get_forward_kin','get_inverse_kin','get_inverse_kin_has_solution','get_tcp_offset',
  'get_digital_in','get_digital_out','get_standard_digital_in','get_standard_digital_out','get_configurable_digital_in',
  'get_configurable_digital_out','get_tool_digital_in','get_tool_digital_out','get_standard_analog_in','get_standard_analog_out',
  'pose_add','pose_sub','pose_trans','pose_inv','pose_dist','point_dist','interpolate_pose','rotvec2rpy','rpy2rotvec',
  'd2r','r2d','sin','cos','tan','asin','acos','atan','atan2','sqrt','abs','pow','floor','ceil','ln','norm','length','to_str','str_cat'])
const precedence: Record<string,number> = {'or':1,'xor':2,'and':3,'==':4,'!=':4,'<':5,'>':5,'<=':5,'>=':5,'+':6,'-':6,'*':7,'/':7,'%':7}
const stops = new Set(['end','elif','else'])

// Validate before starting any motion, including calls in branches that have
// not run yet. A typo such as "vel=" should never fall back to default speed.
type Call = Extract<Expr,{tag:'call'}>
const signature: Record<string,[number,string]> = {
  movej:[1,'q a v t r'], movel:[1,'pose a v t r'], movep:[1,'pose a v r'],
  movec:[2,'pose_via pose_to a v r mode'], servoj:[1,'q a v t lookahead_time gain'],
  speedj:[2,'qd a t'], speedl:[2,'xd a t aRot'], stopj:[1,'a'], stopl:[1,'a aRot'],
  get_forward_kin:[0,'q tcp'], get_inverse_kin:[1,'x qnear maxPositionError maxOrientationError tcp'],
  get_inverse_kin_has_solution:[1,'x qnear maxPositionError maxOrientationError tcp'],
  set_tcp:[1,'pose name'], set_payload:[1,'m cog'], set_gravity:[1,'d'],
  sleep:[1,'t'], popup:[1,'s title warning error blocking'], textmsg:[1,'s1 s2'],
  sync:[0,''], pause:[0,''], halt:[0,''], get_actual_tool_flange_pose:[0,''],
  get_actual_joint_positions:[0,''], get_actual_tcp_pose:[0,''], get_tcp_offset:[0,'']
}
const pairs=new Set(['pose_add','pose_sub','pose_trans','pose_dist','point_dist','atan2','pow','str_cat'])

function validate({name,args,keys}:Call, line:number, fn:Definition|undefined){
  if(!fn&&!builtins.has(name)) throw new ScriptError(line,'ブラウザモードで未対応の関数です「'+name+'」')
  const invalid=(s:string):never=>{throw new ScriptError(line,name+' の'+s)}
  let spec=Object.hasOwn(signature,name)?signature[name]:undefined
  if(name.startsWith('set_')&&name.endsWith('digital_out'))spec=[2,'n b']
  if(name.startsWith('set_')&&name.endsWith('analog_out'))spec=[2,'n f']
  if(!fn&&!spec) {
    const count=pairs.has(name)?2:name==='interpolate_pose'?3:1
    if(keys.size)invalid('引数は位置で指定してください')
    if(args.length!==count)invalid('引数は '+count+' 個必要です')
    return
  }
  const params=fn?.params??(spec?.[1]?spec[1].split(' '):[])
  const required=fn?params.length:spec![0]
  if(args.length>params.length)invalid('引数が多すぎます')
  for(const key of keys.keys()) {
    const index=params.indexOf(key)
    if(index<0)invalid('引数「'+key+'」には対応していません')
    if(index<args.length)invalid('引数「'+key+'」が重複しています')
  }
  for(let i=0;i<required;i++){
    const expr=args[i]??keys.get(params[i])
    if(!expr)invalid('引数「'+params[i]+'」が必要です')
    if(expr?.tag==='list' && (motions.includes(name)||name==='set_tcp') && expr.items.length!==6)
      invalid('目標には 6 個の値が必要です')
  }
}

function tokenize(text:string) {
  if (new TextEncoder().encode(text).length > MAX_BYTES) throw new ScriptError(0,'256 KB 以下のファイルを使用してください')
  const tokens:Token[]=[]
  let line=1, level=0, pos=0
  const lexer = /[ \t]+|#[^\n]*|\$[^\n]*|\n|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z_]\w*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|==|!=|>=|<=|[+*/%:,=><()\[\]-]/y
  const src=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n')+'\n'
  while(pos<src.length) {
    lexer.lastIndex=pos
    const token=lexer.exec(src)?.[0]
    if(!token) throw new ScriptError(line,'不正な文字または閉じていない文字列です「'+src[pos]+'」')
    pos=lexer.lastIndex
    const c=token[0]
    if(c===' '||c==='\t'||c==='#'||c==='$') continue
    if(c==='\n') {
      if(!level && tokens.length && tokens[tokens.length-1].kind!=='eol') tokens.push({kind:'eol',value:'\n',line})
      line++
      continue
    }
    if(c==='['||c==='(') level++
    else if(c===']'||c===')') level--
    if(level<0 || level>64) throw new ScriptError(line,'括弧の対応または深さを確認してください')
    const kind = /[\d.]/.test(c)?'number':/[a-z_]/i.test(c)?'name':c==='"'||c==="'"?'string':'op'
    tokens.push({kind,value:token,line})
    if(tokens.length>65000) throw new ScriptError(line,'プログラムが長すぎます')
  }
  tokens.push({kind:'eof',value:'',line:line-2||1})
  return tokens
}

/** Parse a data-only AST. No script text is ever evaluated as JavaScript. */
export function compile(text:string): Program {
  const tokens=tokenize(text)
  let pos=0, depth=0, nesting=0, loop=0
  const current=()=>tokens[pos]
  const is=(s:string)=>current().value===s
  const take=()=>tokens[pos++]
  const match=(s:string)=>{if(!is(s)) return false; take();return true}
  const error=(msg:string): never=>{throw new ScriptError(current().line,msg)}
  const expect=(s:string)=>{if(!match(s)) error(s==='\n'?'行末に余分な記述があるか、括弧が閉じていません':'「'+s+'」が必要です')}
  const identifier=()=>current().kind==='name'?take().value:error('変数名が必要です')
  const functions=new Map<string,Definition>()
  const calls:{call:Call,line:number}[]=[]
  const lines:number[]=[]
  const warnings:string[]=[]

  function expression(min=1):Expr {
    if(++depth>64) error('式の入れ子が深すぎます')
    const token=current()
    let value:Expr
    if(match('-')||match('+')||match('not')) value={tag:'unary',op:token.value,expr:expression(8)}
    else if(match('(')) {value=expression(); expect(')')}
    else if(token.kind==='number') {
      const n=Number(take().value)
      if(!Number.isFinite(n)) error('数値の範囲外です')
      value={tag:'literal',value:n}
    } else if(token.kind==='string') {
      value={tag:'literal',value:take().value.slice(1,-1).replace(/\\(.)/g,(_,c)=>c==='n'?'\n':c==='t'?'\t':c)}
    } else if(/^(true|false)$/i.test(token.value)) value={tag:'literal',value:take().value.toLowerCase()==='true'}
    else if(is('[') || (is('p')&&tokens[pos+1].value==='[')) {
      const pose=match('p')
      expect('[')
      const items:Expr[]=[]
      if(!is(']')) do { items.push(expression()) } while(match(',') && !is(']'))
      expect(']')
      if (pose && items.length===1) value={tag:'index',collection:{tag:'name',name:'p'},index:items[0]}
      else {
        if (pose && items.length!==6) throw new ScriptError(token.line,'ポーズには6つの値が必要です')
        value={tag:'list',pose,items}
      }
    } else if(token.kind==='name') {
      const name=take().value
      if(match('(')) {
        const args:Expr[]=[],keys=new Map<string,Expr>()
        if(!is(')')) do {
          if(current().kind==='name' && tokens[pos+1].value==='=') {
            const key=take().value
            take()
            if(keys.has(key)) error(key+' が重複しています')
            keys.set(key,expression())
          } else {
            if(keys.size) error('名前付き引数は末尾に指定してください')
            args.push(expression())
          }
        } while(match(',') && !is(')'))
        expect(')')
        if(motions.includes(name)) {
          const blend = keys.get('r') ?? (name.startsWith('move')?args[name==='movep'?3:4]:undefined)
          if(blend && !(blend.tag==='literal' && blend.value===0)) warnings.push(token.line+' 行目のブレンド半径は 0 として実行します')
          if(['movep','servoj','speedj','speedl'].includes(name)) warnings.push(token.line+' 行目の '+name+' は簡易補間です')
        }
        if(name==='set_gravity') warnings.push(token.line+' 行目の重力設定は運動計算に影響しません')
        value={tag:'call',name,args,keys}
        calls.push({call:value,line:token.line})
      } else value={tag:'name',name}
    } else return error('式を解釈できません。値と括弧を確認してください')
    let size=0
    while(match('[')) {
      value={tag:'index',collection:value,index:expression()}
      expect(']')
      if(++size>64) error('添字が多すぎます')
    }
    while(Object.hasOwn(precedence,current().value) && precedence[current().value]>=min) {
      const op=take().value
      value={tag:'binary',op,left:value,right:expression(precedence[op]+1)}
      if(++size>128) error('式が長すぎます')
    }
    depth--
    return value
  }
  function begin(){expect(':');expect('\n')}
  function block():Statement[] {
    if(++nesting>48) error('ブロックが深すぎます')
    const result:Statement[]=[]
    while(current().kind!=='eof' && !stops.has(current().value)) {
      const line=current().line
      if(match('def')){
        const name=identifier()
        if(functions.has(name)||builtins.has(name)) error('関数名 '+name+' が重複しています')
        const params:string[]=[]
        expect('(')
        if(!is(')')) do {params.push(identifier())} while(match(','))
        if(new Set(params).size!==params.length)error('関数の引数名が重複しています')
        expect(')');begin()
        const def:Definition={line,params,body:[]}
        functions.set(name,def)
        def.body=block()
        expect('end')
      } else {
        lines.push(line)
        if(match('if')) {
          const branches:{test?:Expr,body:Statement[]}[]=[]
          do {
            const test=expression()
            begin()
            branches.push({test,body:block()})
          } while(match('elif'))
          if(match('else')){begin();branches.push({body:block()})}
          expect('end')
          result.push({line,type:'if',branches})
        } else if(match('while')) {
          const test=expression()
          begin();loop++
          const body=block()
          loop--
          expect('end')
          result.push({line,type:'while',test,body})
        } else if(match('return')) {
          result.push({line,type:'return',expr:is('\n')?undefined:expression()})
        } else if(is('break')||is('continue')) {
          if(!loop) error('ループの外では使用できません')
          result.push({line,type:take().value as 'break'|'continue'})
        } else if((is('halt')||is('pause')) && tokens[pos+1].kind==='eol') {
          result.push({line,type:take().value as 'halt'|'pause'})
        } else {
          const scope=is('global')||is('local')?take().value:''
          const lhs=expression()
          if(match('=')) {
            if(lhs.tag==='name') result.push({line,type:'assign',name:lhs.name,scope,expr:expression()})
            else if(lhs.tag==='index' && lhs.collection.tag==='name')
              result.push({line,type:'assign',name:lhs.collection.name,index:lhs.index,scope,expr:expression()})
            else error('代入先が不正です')
          } else if(scope || lhs.tag!=='call') error('代入または関数呼び出しが必要です')
          else result.push({line,type:'expression',expr:lhs})
        }
      }
      expect('\n')
    }
    nesting--
    return result
  }

  const main=block()
  if(current().kind!=='eof') error('対応するブロックがありません')
  if(!main.length && functions.size) {
    const fn=functions.values().next().value!
    if(fn.params.length)throw new ScriptError(fn.line,'先頭のプログラムには引数を指定できません')
    main.push(...fn.body)
  }
  if(!lines.length) throw new ScriptError(1,'実行する命令がありません')
  for(const {call,line} of calls)validate(call,line,functions.get(call.name))
  return {main,functions,lines,warnings}
}
