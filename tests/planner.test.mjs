import test from 'node:test'
import assert from 'node:assert/strict'
import {createScene, applyPrompt, editObject, validateScene, warnings} from '../web/planner.mjs'

const item = (scene, id) => scene.objects.find(o => o.id === id)
const seats = scene => scene.objects.filter(o => o.type === 'chair').length

test('default v1 document is deterministic, serializable and has no box intersections', () => {
  const scene = createScene()
  assert.equal(scene.name, '월넛 다이닝 키친')
  assert.equal(scene.objects.length, 15)
  assert.equal(seats(scene), 6)
  assert.deepEqual(scene.room, {width:660, depth:560, height:285})
  assert.deepEqual(item(scene, 'table'), {
    id:'table', type:'table', label:'식탁', x:337, y:337, z:0, w:216, d:96, h:76, rot:0
  })
  assert.deepEqual(warnings(scene), [])
  const copy = JSON.parse(JSON.stringify(scene))
  assert.equal(validateScene(copy), copy)
  assert.deepEqual(copy, createScene())
  scene.room.height = 301
  assert.equal(createScene().room.height, 285)
})

test('Korean request handles metric dimensions, seats, separate finishes and lighting', () => {
  const scene = createScene('가로 7m 세로 6m 층고 3m의 밝은 오크 주방, 대리석 바닥, 8인용 식탁과 아일랜드 추가, 저녁 분위기')
  assert.deepEqual(scene.room, {width:700, depth:600, height:300})
  assert.deepEqual(scene.style, {wood:'oak', floor:'stone', light:'night'})
  assert.equal(item(scene, 'window').x, 700)
  assert.equal(item(scene, 'door').y, 600)
  assert.equal(item(scene, 'pendant').h, 138)
  assert.equal(seats(scene), 8)
  assert.equal(item(scene, 'table').w, 288)
  assert.ok(item(scene, 'island'))
  assert.deepEqual(warnings(scene), [])
  const result = applyPrompt(scene, '화이트 수납장, 바닥은 오크 마루, 낮으로 변경')
  assert.equal(result.changed, true)
  assert.deepEqual(result.scene.style, {wood:'white', floor:'oak', light:'day'})
  assert.equal(result.scene.name, '화이트 다이닝 키친')
  assert.equal(scene.style.floor, 'stone')
  assert.equal(applyPrompt(scene, '조명 3000K').scene.style.light, 'warm')
})

test('room size accepts m, cm, mm, optional units, decimal fractions and compact dimensions', () => {
  for (const prompt of [
    '가로 7,200mm, 세로 6미터, 천장고 290cm',
    '7.2 × 6 × 2.9m',
    '7200mm x 600cm x 2.9m',
    '가로 7.2 세로 6 높이 2.9',
    '7.2 x 6m, 높이 290 센티'
  ]) {
    assert.deepEqual(createScene(prompt).room, {width:720, depth:600, height:290}, prompt)
  }
})

test('translation, rotation, and resize preserve the table group without mutating the input', () => {
  const start = createScene()
  const result = applyPrompt(start, '식탁을 오른쪽으로 30cm 옮기고 식탁 90도 회전')
  const scene = result.scene
  assert.deepEqual(start, createScene())
  assert.equal(item(scene, 'table').x, 367)
  assert.equal(item(scene, 'table').rot, 90)
  assert.equal(item(scene, 'chair1').x, 442)
  assert.equal(item(scene, 'chair1').y, 265)
  assert.equal(item(scene, 'chair1').rot, 90)
  assert.equal(item(scene, 'pendant').x, 367)
  assert.deepEqual(warnings(scene), [])
  const resized = applyPrompt(scene, '식탁 가로 2.4m 세로 1.1m 높이 78cm').scene
  assert.equal(item(resized, 'chair1').y, 257)
  assert.equal(item(resized, 'chair1').x, 449)
  assert.equal(item(resized, 'table').h, 78)
  assert.deepEqual(warnings(resized), [])
  assert.deepEqual(resized.room, start.room)
  const turned = applyPrompt(resized, '식탁 반시계 방향 90도 회전').scene
  assert.equal(item(turned, 'chair1').rot, 0)
})

test('style and room edits keep custom object offsets and project name', () => {
  const scene = createScene()
  scene.name = '우리 집'
  const moved = editObject(scene, 'table', {x:367})
  const larger = applyPrompt(moved, '가로 8m, 화이트').scene
  assert.equal(item(larger, 'table').x, item(createScene('가로 8m'), 'table').x + 30)
  assert.equal(larger.name, '우리 집')
  const kitchen = editObject(scene, 'cabinet', {x:350, y:50, z:2})
  assert.equal(item(kitchen, 'sink').x, 445)
  assert.equal(item(kitchen, 'cooktop').y, 49)
  assert.equal(item(kitchen, 'cooktop').z, 93)
  assert.equal(item(kitchen, 'fridge').x, 86)
})

test('chair counts can be replaced or incremented, and a numbered chair can move', () => {
  const four = createScene('4인용 식탁으로 바꾸고 아일랜드 넣어줘')
  assert.equal(seats(four), 4)
  assert.equal(item(four, 'table').y, 388)
  assert.deepEqual(warnings(four), [])
  const six = applyPrompt(four, '의자 두 개 더 추가하고 아일랜드 빼고 소파 추가').scene
  assert.equal(seats(six), 6)
  assert.equal(item(six, 'table').y, 337)
  assert.ok(item(six, 'sofa'))
  assert.ok(!item(six, 'island'))
  assert.deepEqual(warnings(six), [])
  const moved = applyPrompt(six, '2번 의자를 뒤로 0.2m').scene
  assert.equal(item(moved, 'chair2').y, 242)
  assert.equal(item(moved, 'chair1').y, 262)
  assert.equal(seats(applyPrompt(six, '의자 2개 제거').scene), 4)
  assert.equal(seats(applyPrompt(six, '의자 삭제').scene), 0)
  assert.equal(seats(applyPrompt(six, '8인용 식탁을 놓아 줘').scene), 8)
})

test('add and remove groups consistently, preserve independent furniture, reset explicitly', () => {
  const empty = createScene('식탁 삭제, 주방 수납장 삭제, 화분 삭제, 소파 추가')
  for (const id of ['table', 'chair1', 'pendant', 'cabinet', 'sink', 'cooktop', 'plant']) assert.ok(!item(empty, id))
  assert.ok(item(empty, 'sofa'))
  const next = applyPrompt(empty, '식탁과 의자를 배치하고 싱크대를 추가').scene
  for (const id of ['table', 'chair1', 'pendant', 'cabinet', 'sink', 'cooktop']) assert.ok(item(next, id), id)
  assert.deepEqual(applyPrompt(next, '초기화').scene, createScene())
})

test('oriented collisions distinguish vertical layers, wall cutouts, and room boundaries', () => {
  const scene = createScene()
  const rotated = editObject(scene, 'table', {rot:37})
  assert.deepEqual(warnings(rotated), [])
  const collision = editObject(rotated, 'plant', {x:337, y:337})
  assert.ok(warnings(collision).some(s => s.includes('식탁') && s.includes('화분')))
  const outside = editObject(scene, 'fridge', {x:-10})
  assert.ok(warnings(outside).some(s => s.includes('범위') && s.includes('냉장고')))
  assert.ok(warnings(editObject(scene, 'window', {x:600})).some(s => s.includes('벽')))
  assert.ok(warnings(editObject(scene, 'pendant', {z:190})).some(s => s.includes('범위')))
})

test('unsupported and invalid requests leave the previous valid scene intact', () => {
  const scene = createScene()
  for (const prompt of ['', '회의실 예약해줘', '의자 300개로 변경', '층고 7m', '오크, 가로 0m', '식탁 가로 0cm', '6인용 식탁']) {
    const result = applyPrompt(scene, prompt)
    assert.equal(result.changed, false, prompt)
    assert.equal(result.scene, scene)
    assert.ok(result.message.length > 0)
  }
  assert.throws(() => editObject(scene, 'unknown', {x:100}))
  assert.throws(() => editObject(scene, 'chair1', {w:NaN}))
  assert.throws(() => validateScene({...scene, version:2}))
  assert.throws(() => validateScene({...scene, style:{...scene.style, wood:['oak']}}))
  assert.throws(() => validateScene({...scene, objects:[...scene.objects, scene.objects[0]]}))
  assert.throws(() => validateScene({...scene, objects:[{...scene.objects[0], type:'unknown'}]}))
  assert.throws(() => validateScene({...scene, objects:[{...scene.objects[0], x:'85'}]}))
})
