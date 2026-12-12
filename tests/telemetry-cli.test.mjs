import test from 'node:test'
import assert from 'node:assert/strict'
import {Readable} from 'node:stream'
import {makeTelemetry} from '../studio-services.mjs'
import {options,cpuPercent,sensorPayload,run} from '../scripts/telemetry.mjs'

const cpu=(idle,user,sys=0)=>({times:{idle,user,sys,nice:0,irq:0}})
const snapshot=[cpu(100,5),cpu(400,30,10)]
const next=[cpu(175,30),cpu(550,50,40)]
const record={id:'machine1',state:'running',utilization:44,temperature:35.5}

function localTest(input=[]) {
  const store=makeTelemetry(()=>500)
  const sent=[],info=[],warnings=[]
  const send=async (url,req)=>{
    assert.match(url,/^http:\/\/127\.0\.0\.1:\d+\/api\/telemetry$/)
    assert.equal(req.method,'POST')
    assert.equal(req.redirect,'error')
    const headers=new Headers(req.headers)
    assert.equal(headers.get('content-type'),'application/json')
    assert.equal(headers.has('origin'),false)
    assert.equal(headers.has('sec-fetch-site'),false)
    const data=JSON.parse(req.body)
    sent.push(data)
    return Response.json(store.update(data))
  }
  return {store,info,sent,warnings,io:{send,input:Readable.from(input),
    log:x=>info.push(x),warn:x=>warnings.push(x)}}
}

test('CLI accepts local port and ID, refuses invalid operands and external destinations',()=>{
  assert.deepEqual(options(['cpu','robot1'],{}),{mode:'cpu',id:'robot1',interval:2000,count:Infinity,port:47831})
  assert.deepEqual(options(['--stdin'],{TWIN_PORT:'49821'}),{mode:'stdin',port:49821})
  assert.deepEqual(options(['--cpu','machine1','--interval','1000','--count','3','--port','49002'],{}),
                   {mode:'cpu',id:'machine1',port:49002,interval:1000,count:3})
  for (const args of [['cpu','bad id'],['cpu','constructor'],['cpu','ok','--count','0'],
                     ['stdin','--port','1234@other'],['stdin','--interval','2000'],['cpu','a','--interval','10000']])
    assert.throws(()=>options(args,{}))
})
test('CPU percent uses aggregate time deltas and skips resets, unchanged clocks and topology changes',()=>{
  assert.equal(cpuPercent(snapshot,next),25)
  assert.equal(cpuPercent(next,snapshot),null)
  assert.equal(cpuPercent(next,next),null)
  assert.equal(cpuPercent(snapshot,[cpu(555,75)]),null)
  assert.equal(cpuPercent([cpu(7,0)],[cpu(27,0)]),0)
  assert.equal(cpuPercent([cpu(10,0)],[cpu(10,1)]),100)
})
test('CPU run sends actual delta values to the in-memory server adapter, with no fictional temperature',async()=>{
  const t=localTest()
  const values=[snapshot,snapshot,next]
  const code=await run(options(['cpu','machine1','--count','1'],{}),
    {...t.io, cpus:()=>values.shift(), wait:async ms=>assert.equal(ms,2000)})
  assert.equal(code,0)
  assert.deepEqual(t.sent,[{id:'machine1',state:'running',utilization:25}])
  assert.equal(t.store.current().devices.machine1.temperature,null)
})
test('stdin supports fragmented UTF-8/CRLF, batches, unknown field removal and no final newline',async()=>{
  const bytes=Buffer.from('\ufeff'+JSON.stringify({...record,remark:'설명'})+'\r\n\n'+
    JSON.stringify({devices:[{...record,id:'robot1'}, {...record,id:'robot2',state:'fault'}]}))
  const split=bytes.indexOf('설')+1
  const t=localTest([bytes.subarray(0,split),bytes.subarray(split)])
  assert.equal(await run(options(['stdin'],{}),t.io),0)
  assert.equal(t.sent.length,2)
  assert.deepEqual(t.sent[0],record)
  assert.equal(t.store.current().devices.robot2.state,'fault')
  assert.deepEqual(t.info,['1행  1개 장비 반영','3행  2개 장비 반영'])
})
test('bad lines and oversized rows do not reach server, subsequent lines are processed',async()=>{
  const t=localTest(['not json\n', Buffer.alloc(140000,97),'\n',JSON.stringify({...record,utilization:101}),
                     '\n',JSON.stringify(record)])
  assert.equal(await run(options(['stdin'],{}),t.io),1)
  assert.equal(t.warnings.length,3)
  assert.deepEqual(t.sent,[record])
  for(const value of [null,{},[],{devices:[]},{...record,state:'xyz'},{...record,temperature:-400}])
    assert.throws(()=>sensorPayload(JSON.stringify(value)))
})
test('server rejection or unavailable connection produces a useful error',async()=>{
  for (const send of [async()=>Response.json({}, {status:403}), async()=>{throw Error('network')}]) {
    const t=localTest([JSON.stringify(record)])
    await assert.rejects(run(options(['stdin'],{}),{...t.io,send}),/서버/)
  }
})
