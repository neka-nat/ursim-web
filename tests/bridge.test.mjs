import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { WebSocket } from 'ws'
import { installBridge, localOrigin } from '../server/bridge.mjs'

test('controller and display require the serving loopback origin',()=>{
  const req=(address,host,origin)=>({socket:{remoteAddress:address},headers:{host,origin}})
  const host='127.0.0.1:4181'
  assert.ok(localOrigin(req('127.0.0.1',host,'http://'+host)))
  assert.ok(localOrigin(req('::1','localhost:5173','http://localhost:5173')))
  assert.ok(!localOrigin(req('192.0.2.90',host,'http://'+host)))
  assert.ok(!localOrigin(req('127.0.0.1',host,'http://127.0.0.1:1234')))
  assert.ok(!localOrigin(req('127.0.0.1',host,undefined)))
  assert.ok(!localOrigin(req('127.0.0.1','example.test','http://example.test')))
})

test('one session, explicit model list and no implicit display access',async()=>{
  const server=createServer()
  const close=installBridge(server)
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const host='127.0.0.1:'+server.address().port
  const socket=(path='control',origin='http://'+host)=>new WebSocket('ws://'+host+'/__ursim/'+path,{origin})
  try{
    await assert.rejects(once(socket('control','http://example.test'),'open'),/403/)
    await assert.rejects(once(socket('display/unknown'),'open'),/403/)
    const client=socket()
    await once(client,'open')
    const [message]=await once(socket(),'message')
    assert.match(JSON.parse(message.toString()).message,/別の公式セッション/)
    const refusal=once(client,'message')
    client.send(JSON.stringify({type:'launch',source:'Unsupported'}))
    assert.match(JSON.parse((await refusal)[0].toString()).message,/機種|モデル/)
    await once(client,'close')
  }finally{
    await close()
    server.close()
  }
})
