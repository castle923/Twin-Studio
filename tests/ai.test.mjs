import test from 'node:test'
import assert from 'node:assert/strict'
import {createScene,validateScene} from '../web/planner.mjs'
import {applyDesign} from '../studio-ai.mjs'
import {planSvg} from '../web/plan.mjs'
test('직접 지정한 좌석과 가구 재질이 모델 누락보다 우선',()=>{
 const s=createScene()
 const out=applyDesign(s,{seats:6,floor:'stone'},0,false,'밝은 오크 식탁에 네 명이 앉을 수 있게 하고 바닥은 스톤으로 바꿔줘')
 assert.equal(out.scene.style.wood,'oak')
 assert.equal(out.scene.style.floor,'stone')
 assert.equal(out.scene.objects.filter(o=>o.type==='chair').length,4)
 assert.equal(s.style.wood,'walnut')
})
test('사진의 기준 폭과 표준 골조를 적용',()=>{
 const out=applyDesign(createScene(),{wood:'white',seats:4,island:true,window:true,light:'night'},720,true)
 assert.equal(out.scene.room.width,720)
 assert.equal(out.scene.style.light,'night')
 assert.ok(out.scene.objects.some(o=>o.type==='island'))
 assert.throws(()=>applyDesign(createScene(),{seats:6},-1,true))
 assert.throws(()=>applyDesign(createScene(),{wood:'unknown'},600,true))
})
test('도면 치수와 식탁 좌표가 설계에 일치',()=>{
 const s=validateScene(createScene())
 assert.match(planSvg(s,null,false),/6600/)
 assert.match(planSvg(s,null,false),/5600/)
 assert.match(planSvg(s,null,false),/data-id="table"/)
})
