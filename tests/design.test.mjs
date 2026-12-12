import test from 'node:test'
import assert from 'node:assert/strict'
import {createScene,createEnvironment,validateScene,warnings} from '../web/planner.mjs'
import {shapedObject,sizeObject} from '../web/object-design.mjs'
import {customObject} from '../web/custom.js'
import {Box3,Vector3} from 'three'

test('small assembled objects use the tabletop with sufficient clearance, stools use the floor',()=>{
 const kitchen=createScene()
 for(const prompt of ['초록색 갓과 금색 기둥이 달린 탁상 조명','빨간 공구함','스툴']){
   const {scene}=shapedObject(kitchen,prompt)
   const item=scene.objects.at(-1)
   assert.equal(item.z,prompt==='스툴'?0:76)
   assert.deepEqual(warnings(scene),[])
   assert.ok(validateScene(scene))
   const size=new Box3().setFromObject(customObject(item)).getSize(new Vector3())
   assert.ok(Math.abs(size.y-item.h)<.0001)
 }
 assert.equal(shapedObject(kitchen,'다른 물체'),null)
 assert.equal(kitchen.objects.length,15)
})
test('size calibration corrects gross scale, explicit millimetre and metre measurements win',()=>{
 const room=createEnvironment('custom').room
 const out=sizeObject({w:200,d:200,h:400},'탁상 조명',room)
 assert.deepEqual(out,{w:20,d:20,h:40})
 const measured=sizeObject(out,'높이 1.5m, 너비 250mm, 깊이 32cm',room)
 assert.deepEqual(measured,{w:25,d:32,h:150})
})
