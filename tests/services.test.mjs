import test from 'node:test'
import assert from 'node:assert/strict'
import {makeTelemetry, validateBinary, getAsset, reconstruct} from '../studio-services.mjs'
import {buildDraft, photoDraft, compose} from '../studio-create.mjs'
import {createEnvironment, validateScene, warnings} from '../web/planner.mjs'

const reading = (id, override={}) => ({id,state:'running',utilization:54.5,...override})
const style = {wood:'oak',floor:'stone',light:'day'}
const block = (overrides={})=>({
  type:'box', label:'수납함', x:120,y:110,z:0,w:80,d:45,h:100,color:'blue',...overrides
})
const draft = (...items)=>({name:'검토 공간',width:1300,depth:880,height:300,items})
const close = (a,b)=>assert.ok(Math.abs(a-b)<1e-8, String(a)+' vs '+String(b))

test('telemetry records server time per ID, retains stale readings for diagnostics, expires old devices',()=>{
  let now=1000
  const feed=makeTelemetry(()=>now)
  assert.deepEqual(feed.current(),{now,devices:{}})
  assert.deepEqual(feed.update({...reading('robot1'),time:1}),{accepted:1})
  assert.deepEqual(feed.current().devices.robot1,
    {time:1000,state:'running',utilization:54.5,temperature:null})
  now+=10001
  feed.update(reading('robot2',{state:'idle',utilization:0,temperature:0}))
  const result=feed.current()
  assert.equal(result.now-result.devices.robot1.time,10001)
  assert.equal(result.devices.robot2.temperature,0)
  now=301001
  assert.deepEqual(Object.keys(feed.current().devices),['robot2'])
  now+=10001
  assert.deepEqual(feed.current().devices,{})
})

test('a failed telemetry batch cannot mutate existing IDs or insert partial records',()=>{
  let now=550
  const feed=makeTelemetry(()=>now)
  feed.update(reading('a'))
  const before=structuredClone(feed.current().devices)
  now=800
  assert.throws(()=>feed.update({devices:[
    reading('a',{state:'fault'}), reading('b'), reading('c',{temperature:5001})
  ]}))
  assert.deepEqual(feed.current().devices,before)
  assert.deepEqual(feed.update({devices:[reading('a',{state:'idle'}),
    reading('a',{state:'fault',utilization:100,temperature:-273.15}),
    reading('b',{temperature:5000})]}),{accepted:2})
  assert.deepEqual(feed.current().devices.a,
    {time:800,state:'fault',utilization:100,temperature:-273.15})
  assert.equal(feed.current().devices.b.temperature,5000)
})

test('telemetry validates ID, numeric ranges, reserved keys, and channel capacity',()=>{
  let now=0
  const feed=makeTelemetry(()=>now)
  for(const invalid of [
    ...['','a'.repeat(65),'constructor','__proto__','prototype','machine 1',3].map(id=>({id})),
    {state:'unknown'}, {utilization:'23'}, {utilization:NaN}, {utilization:-.1}, {utilization:100.1},
    {temperature:-274}, {temperature:Infinity}
  ])assert.throws(()=>feed.update(reading('m',invalid)))
  assert.throws(()=>feed.update({devices:[]}))
  const batch=(start,n)=>({devices:Array.from({length:n},(_,i)=>reading('m_'+(start+i)))})
  assert.throws(()=>feed.update(batch(0,321)))
  assert.equal(Object.keys(feed.current().devices).length,0)
  for(const i of [0,320,640])assert.equal(feed.update(batch(i,320)).accepted,320)
  feed.update(batch(960,40))
  assert.throws(()=>feed.update({devices:[reading('m_0',{state:'fault'}),reading('new')]}))
  assert.equal(feed.current().devices.m_0.state,'running')
  assert.equal(Object.keys(feed.current().devices).length,1000)
  now=300001
  feed.update(reading('a'.repeat(64)))
  assert.equal(Object.keys(feed.current().devices).length,1)
})

// Valid, self-contained GLB 2.0 with three float32 positions. No asset files or network I/O.
function triangle(edit=()=>{}){
  const positions=Buffer.alloc(36)
  positions.writeFloatLE(1,12)
  positions.writeFloatLE(1,28)
  const doc={
    asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],
    meshes:[{primitives:[{attributes:{POSITION:0}}]}],
    buffers:[{byteLength:positions.length}],bufferViews:[{buffer:0,byteOffset:0,byteLength:36,target:34962}],
    accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[0,0,0],max:[1,1,0]}]
  }
  edit(doc)
  const json=Buffer.from(JSON.stringify(doc))
  const n=Math.ceil(json.length/4)*4
  const file=Buffer.alloc(28+n+positions.length,32)
  file.write('glTF',0);file.writeUInt32LE(2,4);file.writeUInt32LE(file.length,8)
  file.writeUInt32LE(n,12);file.write('JSON',16)
  json.copy(file,20)
  file.writeUInt32LE(positions.length,20+n);file.write('BIN\0',24+n)
  positions.copy(file,28+n)
  return file
}

test('GLB accepts an embedded triangle and rejects wrong magic, version, size and chunk framing',()=>{
  const good=triangle()
  assert.equal(validateBinary(good).accessors[0].count,3)
  assert.throws(()=>validateBinary(good.subarray(0,24)))
  for(const offset of [0,4,8,12,16,20+good.readUInt32LE(12),24+good.readUInt32LE(12)]){
    const bad=Buffer.from(good)
    bad.writeUInt32LE(0xffffffff,offset)
    assert.throws(()=>validateBinary(bad))
  }
})

test('GLB rejects external dependencies, unsafe metadata, mismatched buffers and unsupported content',()=>{
  for(const edit of [
    doc=>{doc.buffers[0].uri='https://example.invalid/mesh.bin'},
    doc=>{doc.images=[{uri:'textures/map.png',mimeType:'image/png'}]},
    doc=>{doc.extras={nested:{uri:'file:///external'}}},
    doc=>{doc.extras=JSON.parse('{"__proto__":{"label":"not allowed"}}')},
    doc=>{doc.asset.version='1.0'},
    doc=>{doc.buffers[0].byteLength=99},
    doc=>{doc.buffers[0].byteLength=-1},
    doc=>{delete doc.buffers[0].byteLength},
    doc=>{doc.bufferViews[0].byteOffset=4},
    doc=>{doc.bufferViews[0].byteOffset=-4},
    doc=>{doc.bufferViews[0].byteLength=37},
    doc=>{doc.bufferViews[0].buffer=1},
    doc=>{doc.buffers.push({byteLength:4})},
    doc=>{doc.meshes=[]},
    doc=>{doc.accessors[0].count=8000001},
    doc=>{doc.images=[{bufferView:0,mimeType:'image/svg+xml'}]}
  ]) assert.throws(()=>validateBinary(triangle(edit)),String(edit))
})

test('invalid model IDs and malformed photo requests fail before reading assets or running estimation',async()=>{
  for(const id of ['model-abc','../file','model-'+'g'.repeat(64)])
    await assert.rejects(getAsset(id),/ID/)
  for(const input of [
    {},{image:'not-a-photo'},{image:'/9j/AA==',width:49},{image:'/9j/AA==',width:50001},
    {images:['/9j/AA==']},{images:['/9j/AA==','/9j/AA==','/9j/AA==','bad']}
  ])await assert.rejects(reconstruct(input),/사진|너비/)
})

test('buildDraft produces editable custom spaces, moves colliding items, clamps dimensions and preserves the source',()=>{
  const original=createEnvironment('office')
  const before=structuredClone(original)
  const r=buildDraft(original,draft(block(), block(), block({x:20000,y:-100,z:400,w:91,d:50,h:30})),false)
  assert.deepEqual(original,before)
  assert.equal(r.changed,true)
  const scene=validateScene(r.scene)
  assert.equal(scene.environment,'custom')
  assert.equal(scene.objects.length,3)
  assert.equal(scene.objects[0].label,'수납함')
  assert.notEqual(scene.objects[0].id,scene.objects[1].id)
  assert.deepEqual(warnings(scene),[])
  const last=scene.objects[2]
  assert.equal(last.x+last.w/2,scene.room.width)
  assert.equal(last.y-last.d/2,0)
  assert.equal(last.z+last.h,scene.room.height)
  const tiny=buildDraft(original,{...draft(block()),width:4,depth:1,height:1},false).scene
  assert.deepEqual(tiny.room,{width:600,depth:500,height:210})
  const large=buildDraft(original,{...draft(block()),width:1e6,depth:1e6,height:1e6},false).scene
  assert.deepEqual(large.room,{width:50000,depth:50000,height:40000})
})

test('buildDraft places door and window on opposing walls, with safe elevations',()=>{
  const result=buildDraft(createEnvironment('custom'),draft(
    block({type:'door',x:230,z:20,h:215}),block({type:'window',x:855,z:170,h:160})
  ),false)
  const [door,window]=result.scene.objects
  assert.equal(door.x,230)
  assert.equal(window.x,855)
  assert.equal(door.y,result.scene.room.depth)
  assert.equal(door.z,0)
  assert.equal(door.rot,180)
  assert.equal(window.y,0)
  assert.equal(window.z+window.h,result.scene.room.height)
  assert.equal(window.rot,0)
  assert.ok(door.d<=14&&window.d<=14)
})

test('buildDraft assembly uses the entire local bounding box, preserves proportions and caps part count',()=>{
  const original=createEnvironment('warehouse')
  const input={...draft(
    block({x:35,y:50,z:20,w:30,d:40,h:20}),
    block({type:'cylinder',color:'red',x:65,y:50,z:40,w:30,d:40,h:40})
  ),width:72,depth:68,height:96}
  const scene=validateScene(buildDraft(original,input,true).scene)
  assert.equal(scene.objects.length,original.objects.length+1)
  const obj=scene.objects.at(-1)
  assert.equal(obj.type,'assembly')
  assert.deepEqual([obj.w,obj.d,obj.h],[72,68,96])
  const [left,right]=obj.parts
  assert.deepEqual(obj.parts.map(p=>p.shape),['box','cylinder'])
  close(left.x-left.w/2,-.5);close(right.x+right.w/2,.5)
  close(left.y,0);close(left.d,1);close(left.z,0)
  close(left.h,1/3);close(right.z,1/3);close(right.z+right.h,1)
  const capped=buildDraft(createEnvironment('custom'),{
    ...draft(...Array.from({length:20},()=>block())),width:2,depth:8000,height:1
  },true).scene.objects.at(-1)
  assert.equal(capped.parts.length,16)
  assert.deepEqual([capped.w,capped.d,capped.h],[3,5000,3])
})

test('draft boundary checks reject unrecognized assets, invalid colors and shape types',()=>{
  const original=createEnvironment('office')
  for(const item of [block({type:'asset'}),block({type:'unknown'}),block({color:'constructor'}),block({color:'#bad'})])
    assert.throws(()=>buildDraft(original,draft(item),false))
  assert.throws(()=>buildDraft(original,draft(),false))
  assert.throws(()=>buildDraft(original,draft(block({type:'desk'})),true))
  const max=buildDraft(original,draft(...Array.from({length:28},()=>block())),false)
  assert.equal(max.scene.objects.length,24)
})

test('draft normalizes outsize local coordinates per axis without collapsing adjacent parts',()=>{
  const request=draft(
    block({x:100,y:100,z:0,w:200,d:200,h:50}),
    block({x:300,y:100,z:50,w:200,d:200,h:150})
  )
  const before=structuredClone(request)
  const result=buildDraft(createEnvironment('custom'),request,true)
  const [a,b]=result.scene.objects[0].parts
  close(a.x,-.25);close(b.x,.25)
  close(a.w,.5);close(b.w,.5)
  close(a.d,1);close(b.d,1)
  close(a.h,.25);close(b.h,.75)
  close(a.z,0);close(b.z,.25)
  assert.deepEqual(request,before)
})

test('photoDraft applies warehouse and office dimensions, counts, style and a valid standard layout',()=>{
  for(const [kind,focus,count,width] of [['warehouse','rack',12,5400],['office','desk',8,1500]]){
    const result=photoDraft({kind,focus,count,...style},width)
    const scene=validateScene(result.scene)
    assert.ok(result.changed)
    assert.equal(scene.environment,kind)
    assert.equal(scene.room.width,width)
    assert.deepEqual(scene.style,style)
    assert.equal(scene.objects.filter(o=>o.type===focus).length,count)
    assert.deepEqual(warnings(scene),[])
  }
})

test('photoDraft limits high counts, ignores unrelated focus and rejects unrecognized environments or finishes',()=>{
  for(const [kind,focus,limit] of [['office','desk',24],['warehouse','rack',100],['factory','conveyor',10],['kitchen','chair',12]]){
    const scene=photoDraft({kind,focus,count:999,...style}).scene
    assert.equal(scene.objects.filter(o=>o.type===focus).length,limit)
  }
  const office=photoDraft({kind:'office',focus:'rack',count:1,...style},50000).scene
  assert.equal(office.room.width,50000)
  assert.equal(office.objects.some(o=>o.type==='rack'),false)
  for(const width of [199,50001,NaN,-1,Infinity])
    assert.throws(()=>photoDraft({kind:'office',focus:'desk',count:4,...style},width),/너비/)
  for(const invalid of [{kind:'custom'}, {kind:'missing'}, {wood:'unlisted'}, {light:'midnight'}])
    assert.throws(()=>photoDraft({kind:'warehouse',focus:'rack',count:3,...style,...invalid}))
})

test('compose routes photo and object generation through mocked responses without any model or internet calls',async t=>{
  const reply=[{kind:'warehouse',focus:'rack',count:8,...style},draft(block())]
  const mock=t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(url,'http://127.0.0.1:11434/api/chat')
    const request=JSON.parse(options.body)
    assert.equal(request.stream,false)
    const content=JSON.stringify(reply.shift())
    return Response.json({message:{content},done_reason:'stop'})
  })
  const base={scene:createEnvironment('office'),model:'mock',signal:new AbortController().signal}
  const photo=await compose({...base,image:'synthetic',width:5400})
  assert.equal(photo.scene.environment,'warehouse')
  assert.equal(photo.scene.objects.filter(o=>o.type==='rack').length,8)
  const object=await compose({...base,text:'파란색 모델',kind:'object'})
  assert.equal(object.scene.objects.at(-1).type,'assembly')
  assert.equal(mock.mock.calls.length,2)
})

test('compose discards truncated, missing and malformed responses without changing a working scene',async t=>{
  const input={scene:createEnvironment('office'),model:'mock',text:'간단한 공간',signal:new AbortController().signal}
  const before=structuredClone(input.scene)
  const responses=[
    Response.json({message:{content:JSON.stringify(draft(block()))},done_reason:'length'}),
    Response.json({message:{}}, {status:503}),
    Response.json({message:{content:'{unfinished'}})
  ]
  t.mock.method(globalThis,'fetch',async()=>responses.shift())
  for(let i=0;i<3;i++) await assert.rejects(compose(input))
  assert.deepEqual(input.scene,before)
})
