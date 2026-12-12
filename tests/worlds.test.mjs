import test from 'node:test'
import assert from 'node:assert/strict'
import {createScene, applyPrompt, validateScene, editObject, addItem, warnings, createEnvironment, detectEnvironment, OBJECT_LABELS, ENVIRONMENT_LABELS, defaultDimensions} from '../web/planner.mjs'
import {planSvg} from '../web/plan.mjs'

const all=(scene,kind)=>scene.objects.filter(o=>o.type===kind)
const individual=(scene,id)=>scene.objects.find(o=>o.id===id)
const factoryPrompt='가로 50m, 세로 30m, 높이 8m의 자동화 생산공장을 만들어줘. 컨베이어 벨트 3개와 산업용 로봇 6대를 배치하고 물류창고도 연결해줘'

test('all ten scene types round-trip as editable v1 objects with unique IDs and valid clearances',()=>{
  assert.equal(Object.keys(ENVIRONMENT_LABELS).length,10)
  for(const kind of Object.keys(ENVIRONMENT_LABELS)) {
    const scene=createEnvironment(kind)
    assert.equal(scene.environment,kind)
    assert.deepEqual(createEnvironment(kind),scene)
    assert.deepEqual(validateScene(JSON.parse(JSON.stringify(scene))),scene)
    assert.deepEqual(warnings(scene),[],kind)
    assert.equal(new Set(scene.objects.map(o=>o.id)).size,scene.objects.length)
    for(const mini of [true,false]){
      const svg=planSvg(scene,scene.objects[0]?.id,mini)
      assert.equal((svg.match(/data-id=/g)??[]).length,scene.objects.length)
      assert.doesNotMatch(svg,/NaN|undefined|Infinity/)
      assert.equal(svg.includes('<text'),!mini)
    }
  }
})

test('자동차 생산공장을 만들어줘',()=>{
  const scene=createScene('자동차 생산공장을 만들어줘')
  assert.equal(scene.environment,'factory')
  assert.equal(all(scene,'car').length,3)
  for(const car of all(scene,'car')) {
    const belt=all(scene,'conveyor').find(o=>o.line===car.line)
    assert.equal(car.z,belt.h)
    assert.equal(car.y,belt.y)
    assert.ok(Math.abs(car.x-belt.x)<belt.w/2)
  }
  assert.deepEqual(warnings(scene),[])
})

test(factoryPrompt,()=>{
  const scene=createScene(factoryPrompt)
  assert.equal(scene.environment,'factory')
  assert.deepEqual(scene.room,{width:5000,depth:3000,height:800})
  assert.equal(all(scene,'conveyor').length,3)
  assert.equal(all(scene,'robot').length,6)
  assert.ok(all(scene,'rack').length>=8)
  assert.equal(all(scene,'partition').length,2)
  assert.ok(all(scene,'rack').every(r=>r.x>scene.room.width*.72))
  assert.deepEqual(warnings(scene),[])
})

test('100개의 적재 랙과 10대의 자율주행 운반 로봇',()=>{
  const scene=createScene('100개의 적재 랙과 10대의 자율주행 운반 로봇')
  assert.equal(scene.environment,'warehouse')
  assert.equal(all(scene,'rack').length,100)
  assert.equal(all(scene,'agv').length,10)
  assert.equal(all(scene,'robot').length,0)
  assert.deepEqual(warnings(scene),[])
})

test('공장을 두 배로 확장해줘 → 생산라인을 3개 추가해줘',()=>{
  const original=createScene(factoryPrompt)
  const larger=applyPrompt(original,'공장을 두 배로 확장해줘').scene
  assert.deepEqual(larger.room,{width:10000,depth:6000,height:800})
  assert.deepEqual(original.room,{width:5000,depth:3000,height:800})
  const next=applyPrompt(larger,'생산라인을 3개 추가해줘').scene
  assert.equal(all(next,'conveyor').length,6)
  assert.equal(all(next,'car').length,6)
  assert.equal(all(next,'robot').length,12)
  assert.equal(all(next,'machine').length,6)
  assert.deepEqual(warnings(next),[])
  assert.deepEqual(all(next,'rack'),all(larger,'rack'))
  const back=applyPrompt(next,'생산라인을 2개 제거').scene
  assert.equal(all(back,'conveyor').length,4)
  assert.equal(all(back,'robot').length,8)
  assert.deepEqual(warnings(back),[])
})

test('지하철 역사 내부 및 숲속에 있는 캠핑장',()=>{
  const station=createScene('지하철 역사 내부')
  assert.equal(station.environment,'station')
  assert.equal(all(station,'train')[0].y,all(station,'track')[0].y)
  assert.equal(station.openRoof,false)
  const camp=applyPrompt(station,'숲속에 있는 캠핑장').scene
  assert.equal(camp.environment,'camp')
  assert.equal(camp.openRoof,true)
  for(const kind of ['tent','tree','campfire','bench']) assert.ok(all(camp,kind).length)
  assert.equal(detectEnvironment('실내 카페를 설계해 줘'),'cafe')
  assert.equal(detectEnvironment('사무실'),'office')
  assert.equal(detectEnvironment('기존 조명만 밝게'),null)
})

test('warehouse edits preserve quantities, colors, and immutable input for numbered moves',()=>{
  const scene=createEnvironment('warehouse',{counts:{rack:20,agv:3}})
  const plus=applyPrompt(scene,'운반 로봇 2대 추가').scene
  assert.equal(all(plus,'agv').length,5)
  const fewer=applyPrompt(plus,'적재 랙 5개 삭제').scene
  assert.equal(all(fewer,'rack').length,15)
  const moved=applyPrompt(fewer,'2번 적재 랙을 오른쪽으로 20cm 이동').scene
  assert.equal(individual(moved,'rack2').x,individual(fewer,'rack2').x+20)
  const turned=applyPrompt(moved,'적재 랙 2번을 반시계 방향 90도 회전').scene
  assert.equal(individual(turned,'rack2').rot,270)
  assert.equal(individual(turned,'rack3').rot,0)
  const recolored=applyPrompt(turned,'운반 로봇을 모두 빨간색으로 변경').scene
  assert.ok(all(recolored,'agv').every(o=>o.color==='#d74740'))
  assert.equal(all(scene,'rack').length,20)
  assert.equal(all(scene,'agv').length,3)
})

test('all supported types have dimensions. Custom primitives, parts and asset IDs are validated',()=>{
  const base=createEnvironment('custom',{width:3300,depth:2400,height:800})
  assert.equal(base.objects.length,0)
  const parts=[{shape:'box',x:0,y:0,z:0,w:1,d:1,h:1,rot:0,color:'#446699'}]
  for (const type of Object.keys(OBJECT_LABELS)){
    const extra=type==='assembly'?{parts}:type==='asset'?{assetId:'test-01',source:'chair.glb'}:{}
    const scene=addItem(base,type,extra)
    const [o]=scene.objects
    assert.equal(o.type,type)
    assert.equal(o.w,defaultDimensions(type).w)
    assert.equal(base.objects.length,0)
    assert.ok(planSvg(scene,o.id).includes('data-id="'+o.id+'"'))
  }
  const one=addItem(base,'assembly',{parts,id:'unit1',x:500,y:500})
  const two=addItem(one,'asset',{id:'unit1',assetId:'test-01',color:'#c5ce33'})
  assert.notEqual(two.objects[1].id,'unit1')
  assert.deepEqual(one.objects[0].parts,parts)
  assert.throws(()=>addItem(base,'assembly'))
  assert.throws(()=>addItem(base,'asset'))
  assert.throws(()=>addItem(base,'asset',{assetId:'../escape'}))
  assert.throws(()=>addItem(base,'box',{color:'url(https://bad.example/)'}))
  assert.throws(()=>createEnvironment('warehouse',{counts:{rack:321}}))
})

test('invalid scale, overflows and invalid imports preserve the last valid state',()=>{
  const scene=createEnvironment('factory')
  for(const cmd of ['공장을 150배로 확장','생산라인 500개 추가해줘','컨베이어 벨트 1번의 가로 0cm']){
    const result=applyPrompt(scene,cmd)
    assert.equal(result.scene,scene,cmd)
    assert.equal(result.changed,false)
  }
  assert.throws(()=>validateScene({...scene,openRoof:'yes'}))
  assert.throws(()=>validateScene({...scene,environment:'unknown'}))
  const broken=editObject(scene,'robot1',{x:-200})
  assert.ok(warnings(broken).length)
})

test('linked vehicles and seats follow their individual supports, independent tables stay fixed',()=>{
  const cafe=createEnvironment('cafe')
  const edit=editObject(cafe,'table1',{x:250})
  assert.equal(individual(edit,'chair1').x,250)
  assert.equal(individual(edit,'pendant1').x,250)
  assert.deepEqual(individual(edit,'chair3'),individual(cafe,'chair3'))
  const station=createEnvironment('station')
  const result=editObject(station,'track1',{h:22,y:460})
  assert.equal(individual(result,'train1').z,22)
  assert.equal(individual(result,'train1').y,460)
  const factory=createEnvironment('factory')
  const moved=applyPrompt(factory,'1번 생산라인을 오른쪽으로 15cm 이동').scene
  for(const part of moved.objects.filter(o=>o.line===1))
    assert.equal(part.x,individual(factory,part.id).x+15)
  assert.deepEqual(individual(factory,'conveyor2'),individual(moved,'conveyor2'))
})

test('larger programs get enough aisles and bays without silently omitting requested items',()=>{
  for(const [kind,counts] of [
    ['office',{desk:20}],['cafe',{table:12}],['camp',{tree:50,tent:8}],
    ['warehouse',{rack:200,agv:10}],['city',{building:25,car:16}],
    ['factory',{conveyor:5,robot:20}]
  ]){
    const scene=createEnvironment(kind,{counts})
    for (const [type,count] of Object.entries(counts)) assert.equal(all(scene,type).length,count)
    assert.deepEqual(warnings(scene),[],kind)
  }
})

test('대형 물류창고를 만들어줘. 컨베이어 벨트도 배치해줘',()=>{
  for(const kind of ['kitchen','factory','office']){
    const start=kind==='kitchen'?createScene():createEnvironment(kind)
    const result=applyPrompt(start,'대형 물류창고를 만들어줘. 컨베이어 벨트도 배치해줘')
    assert.equal(result.changed,true,kind)
    const scene=result.scene
    assert.equal(scene.environment,'warehouse',kind)
    const belts=all(scene,'conveyor')
    assert.ok(belts.length>0,kind)
    assert.ok(all(scene,'rack').length>0)
    assert.equal(all(scene,'robot').length,0)
    const rackFront=Math.max(...all(scene,'rack').map(o=>o.y+o.d/2))
    for (const o of belts) {
      assert.ok(o.y-o.d/2>rackFront)
      assert.ok(o.w>1000 && o.h>30 && o.d>40)
      assert.ok(planSvg(scene).includes('data-id="'+o.id+'"'))
    }
    assert.deepEqual(warnings(scene),[],kind)
  }
  const explicit=createScene('가로 50m 세로 30m 높이 8m의 대형 물류창고를 만들어줘. 컨베이어 벨트 5개도 배치해줘')
  assert.deepEqual(explicit.room,{width:5000,depth:3000,height:800})
  assert.equal(all(explicit,'conveyor').length,5)
  assert.deepEqual(warnings(explicit),[])
})

test('생산라인 추가는 기존 사무실과 캠핑장에 설비를 겹쳐 놓지 않는다',()=>{
  for(const kind of ['office','camp']){
    const start=createEnvironment(kind)
    const result=applyPrompt(start,'생산라인을 3개 추가해줘')
    assert.equal(result.changed,false)
    assert.equal(result.scene,start)
    assert.match(result.message,/생산라인/)
    assert.deepEqual(warnings(result.scene),[])
  }
})

test('천장 제거와 복원은 기존 주방 및 새 공간에서 펜던트를 유지한다',()=>{
  for (const scene of [createScene(),createEnvironment('kitchen'),createEnvironment('office')]){
    const open=applyPrompt(scene,'천장 제거')
    assert.equal(open.changed,true)
    assert.equal(open.scene.openRoof,true)
    assert.deepEqual(open.scene.objects,scene.objects)
    const closed=applyPrompt(open.scene,'천장 복원')
    assert.equal(closed.changed,true)
    assert.equal(closed.scene.openRoof,false)
    assert.deepEqual(closed.scene.objects,scene.objects)
  }
  const noLight=createScene('천장등 제거')
  assert.equal(all(noLight,'pendant').length,0)
  assert.ok(!noLight.openRoof)
})
