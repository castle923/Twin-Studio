// The saved document is the only scene state. Lengths are centimetres.
// Clockwise angles in plan view increase from +y (towards the front wall).
import {OBJECT_LABELS as names, ENVIRONMENT_LABELS, MAX_OBJECTS, appendItem, checkCounts,
  generateSpace, detectEnvironment} from './worlds.mjs'
import {validateCustom} from './custom-schema.mjs'
export {OBJECT_LABELS, ENVIRONMENT_LABELS, detectEnvironment, defaultDimensions} from './worlds.mjs'
const aliases = {
  island: /아일랜드|조리대|island/i, sofa: /소파|쇼파|sofa/i, plant: /화분|화초|식물|플랜트|plant/i,
  pendant: /펜던트|팬던트|천장등|식탁등|pendant/i, window: /창문|창호|통창|유리창|window/i,
  door: /출입문|현관문|방문|(?:^|\s)문(?=을|이|은|\s|$)|door/i,
  cooktop: /쿡탑|인덕션|가스레인지|cooktop/i, sink: /싱크볼|개수대|수전|sink/i,
  cabinet: /싱크대|씽크대|수납장|상부장|하부장|붙박이장|캐비닛|cabinet/i,
  fridge: /냉장고|fridge/i, chair: /의자|체어|chair/i, table: /식탁|테이블|table/i
}
const woods = { walnut: '월넛', oak: '오크', white: '화이트' }
const defaults = {width: 660, depth: 560, height: 285}
const defaultStyle = {wood: 'walnut', floor: 'oak', light: 'warm'}
const defaultItems = new Set(Object.keys(names).filter(k => !['sofa', 'island'].includes(k)))
const round = x => Math.round(x * 100) / 100
const radians = angle => angle * Math.PI / 180
const turn = angle => ((angle % 360) + 360) % 360
const nameFor = style => woods[style.wood] + ' 다이닝 키친'
const clone = scene => JSON.parse(JSON.stringify(scene))
const get = (scene, type) => scene.objects.find(item => item.type === type)
const seatCount = scene => scene.objects.filter(o => o.type === 'chair').length
const enabled = scene => new Set(scene.objects.map(o => o.type))
const fields = ['x', 'y', 'z', 'w', 'd', 'h', 'rot']
const between = (n, min, max) => Number.isFinite(n) && n >= min && n <= max

export function validateScene(scene) {
  const {room, style, objects, name, version} = scene || {}
  if (version !== 1 || typeof name !== 'string' || !name.trim() || name.length > 120)
    throw new Error('프로젝트 이름 또는 버전을 확인해 주세요.')
  if ((scene.environment !== undefined && (typeof scene.environment !== 'string' || !Object.hasOwn(ENVIRONMENT_LABELS,scene.environment))) ||
      (scene.openRoof !== undefined && typeof scene.openRoof !== 'boolean')) throw new Error('공간 유형 또는 천장 설정을 확인해 주세요.')
  const kitchen=(scene.environment??'kitchen')==='kitchen'
  if (!room || !between(room.width, 200, 50000) || !between(room.depth, 200, 50000) ||
      !between(room.height, 210, kitchen ? 600 : 40000))
    throw new Error(kitchen ? '가로·세로 2~500m, 주방 높이 2.1~6m로 입력해 주세요.' : '가로·세로 2~500m, 높이 2.1~400m로 입력해 주세요.')
  if (!style || typeof style.wood !== 'string' || !Object.hasOwn(woods, style.wood) || !['stone', 'oak'].includes(style.floor) ||
      !['warm', 'day', 'night'].includes(style.light)) throw new Error('지원하지 않는 마감 또는 조명입니다.')
  if (!Array.isArray(objects) || objects.length > MAX_OBJECTS) throw new Error('한 장면에는 최대 320개까지 배치할 수 있습니다.')
  const ids = new Set()
  for (const o of objects) {
    if (!o || typeof o.id !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(o.id) || ids.has(o.id) ||
        typeof o.type !== 'string' || !Object.hasOwn(names, o.type) || typeof o.label !== 'string' || !o.label.trim() || o.label.length > 80)
      throw new Error('가구 이름, 종류 또는 고유 번호를 확인해 주세요.')
    if (!fields.every(key => between(o[key], -100000, 100000)) ||
        !['w', 'd', 'h'].every(key => between(o[key], 0.1, 50000)))
      throw new Error(o.label + '의 위치, 치수 또는 각도가 올바르지 않습니다.')
    if (o.color !== undefined && (typeof o.color !== 'string' || !/^#[a-f\d]{6}$/i.test(o.color)))
      throw new Error(o.label + '의 색상은 #rrggbb 형식으로 입력해 주세요.')
    if (o.type==='assembly' || o.type==='asset') validateCustom(o)
    ids.add(o.id)
  }
  return scene
}

function chairLayout(table, seats) {
  const list = []
  const a = radians(table.rot)
  for (const side of [-1, 1]) {
    const count = side < 0 ? Math.ceil(seats / 2) : Math.floor(seats / 2)
    for (let i = 0; i < count; i++) {
      const x = ((i + .5) / count - .5) * table.w
      const y = side * (table.d / 2 + 27)
      const n = list.length + 1
      list.push({
        id: 'chair' + n, type: 'chair', label: '의자 ' + n,
        x: round(table.x + Math.cos(a) * x - Math.sin(a) * y),
        y: round(table.y + Math.sin(a) * x + Math.cos(a) * y),
        z: 0, w: 48, d: 52, h: 84, rot: turn(table.rot + (side < 0 ? 0 : 180))
      })
    }
  }
  return list
}

function furnish(room, seats, types) {
  const {width: W, depth: D, height: H} = room
  const objects = []
  function add(type, x, y, z, w, d, h, rot = 0) {
    const item = {id: type, type, label: names[type], x: round(x), y: round(y), z, w, d, h, rot}
    if (types.has(type)) objects.push(item)
    return item
  }
  const left = Math.round(W * .06)
  const fridgeW = Math.min(92, Math.round(W * .21))
  const start = left + (types.has('fridge') ? fridgeW : 0)
  const right = W - Math.min(112, Math.round(W * .17))
  const span = right - start
  add('fridge', left + fridgeW / 2, 36, 0, fridgeW, 72, 206)
  add('cabinet', (start + right) / 2, 32, 0, span, 64, Math.min(H - 4, 225))
  add('cooktop', start + Math.round(span * .207), 31, 91, Math.min(70, span * .37), 49, 4)
  add('sink', start + Math.round(span * .728), 31, 91, Math.min(74, span * .42), 46, 4)
  add('window', W, Math.round(D * .432), 72, Math.min(350, Math.round(.048 * D) * 10), 12, Math.min(168, H - 91), 90)
  add('door', Math.round(W * .17), D, 0, 94, 12, Math.min(217, H - 5), 180)
  add('plant', (W + right) / 2 - 6, 67, 0, 56, 56, 160)
  add('sofa', 52, D * .56, 0, 195, 90, 84, 270)
  add('island', W / 2, Math.min(181, Math.round(D * .324)), 0, Math.min(220, W * .5), 72, 91)
  const y = Math.round(D * .602) + (types.has('island') ? 51 : 0)
  const table = add('table', Math.round(W * .51), y, 0, Math.max(100, Math.ceil(seats / 2) * 72), 96, 76)
  if (types.has('chair')) objects.push(...chairLayout(table, seats))
  add('pendant', table.x, table.y, 162, 85, 46, H - 162)
  return objects
}

function baseScene(room = defaults, style = defaultStyle) {
  return {version: 1, name: nameFor(style), room: {...room}, style: {...style}, objects: furnish(room, 6, defaultItems)}
}

export function createScene(prompt = '') {
  const scene = baseScene()
  return prompt ? applyPrompt(scene, prompt).scene : scene
}

export function createEnvironment(kind, options={}) {
  const counts=options.counts??{}
  checkCounts(counts)
  if (kind!=='kitchen') return validateScene(generateSpace(kind, options))
  const room={width:options.width??defaults.width,depth:options.depth??defaults.depth,height:options.height??defaults.height}
  const scene=baseScene(room)
  scene.environment='kitchen'
  const types=new Set(defaultItems)
  for (const [type,n] of Object.entries(counts)) n ? types.add(type) : types.delete(type)
  scene.objects=furnish(room,counts.chair??6,types)
  for (const [type,n] of Object.entries(counts)) {
    for (let i=scene.objects.filter(o=>o.type===type).length;i<n;i++) appendItem(scene,type)
  }
  return validateScene(scene)
}

export function addItem(scene,type,extra={}) {
  const next=clone(validateScene(scene))
  appendItem(next,type,clone(extra))
  return validateScene(next)
}

// Keep chairs, overhead light, and appliances in the parent's local frame.
function editInPlace(scene, id, patch, moveLine=false) {
  const item = scene.objects.find(o => o.id === id)
  if (!item) throw new Error('가구를 찾을 수 없습니다.')
  const before = {...item}
  for (const key of [...fields, 'label','color']) {
    if (Object.hasOwn(patch, key)) item[key] = patch[key]
  }
  if (Number.isFinite(item.rot)) item.rot = round(turn(item.rot))
  const followers = item.type === 'table' ? ['chair', 'pendant'] : item.type === 'cabinet' ? ['sink', 'cooktop'] : []
  const unique=scene.objects.filter(o=>o.type===item.type).length===1
  function linked(o) {
    if (o===item) return false
    if (item.type==='conveyor' && item.line && o.line===item.line) return moveLine || o.type==='car'
    if (item.type==='track' && unique) return o.type==='train'
    if (!followers.includes(o.type)) return false
    if (item.tableNo) return o.tableNo===item.tableNo
    return unique && (scene.environment??'kitchen')==='kitchen'
  }
  const a = radians(before.rot)
  const b = radians(item.rot)
  for (const o of scene.objects.filter(linked)) {
    const dx = o.x - before.x, dy = o.y - before.y
    const u = (Math.cos(a) * dx + Math.sin(a) * dy) * item.w / before.w
    let v = -Math.sin(a) * dx + Math.cos(a) * dy
    if (o.type === 'chair') v += Math.sign(v) * (item.d - before.d) / 2
    o.x = round(item.x + Math.cos(b) * u - Math.sin(b) * v)
    o.y = round(item.y + Math.sin(b) * u + Math.cos(b) * v)
    o.rot = round(turn(o.rot + item.rot - before.rot))
    if (item.type === 'cabinet') o.z += item.z - before.z
    if (o.type==='car'||o.type==='train') o.z=round(o.z+item.z-before.z+item.h-before.h)
  }
}

export function editObject(scene, id, patch) {
  const next = clone(validateScene(scene))
  editInPlace(next, id, patch)
  return validateScene(next)
}

function resizeRoom(scene, room) {
  const types = enabled(scene)
  const seats = seatCount(scene)
  const oldBase = new Map(furnish(scene.room, seats, types).map(o => [o.id, o]))
  const newBase = new Map(furnish(room, seats, types).map(o => [o.id, o]))
  for (const o of scene.objects) {
    const from = oldBase.get(o.id), to = newBase.get(o.id)
    if (!from || !to) continue
    for (const key of ['x', 'y', 'z', 'w', 'd', 'h']) o[key] = round(to[key] + (o[key] - from[key]))
  }
  scene.room = room
}

function setSeats(scene, seats) {
  if (seats < 0 || seats > 12) throw new Error('의자는 최대 12개까지 배치할 수 있습니다.')
  if (seats === seatCount(scene)) return
  let table = get(scene, 'table')
  if (!table && seats > 0) {
    table = furnish(scene.room, seats, new Set([...enabled(scene), 'table'])).find(o => o.type === 'table')
    scene.objects.push(table)
  }
  scene.objects = scene.objects.filter(o => o.type !== 'chair')
  if (table && seats > 0) {
    table.w = Math.max(100, Math.ceil(seats / 2) * 72)
    scene.objects.push(...chairLayout(table, seats))
  }
}

function toggle(scene, type, add) {
  if (Boolean(get(scene, type)) === add) return
  const types = enabled(scene)
  const group = {table: ['table', 'chair', 'pendant'], cabinet: ['cabinet', 'sink', 'cooktop']}[type] ?? [type]
  if (type === 'island') {
    const table = get(scene, 'table')
    const baseY = Math.round(scene.room.depth * .602)
    if (table && Math.abs(table.y - baseY - (add ? 0 : 51)) < .1)
      editInPlace(scene, table.id, {y: baseY + (add ? 51 : 0)})
  }
  if (!add) {
    scene.objects = scene.objects.filter(o => !group.includes(o.type))
    return
  }
  if (type === 'chair') return setSeats(scene, 6)
  const additions = furnish(scene.room, seatCount(scene) || 6, new Set([...types, ...group]))
  for (const o of additions) {
    if (!group.includes(o.type) || types.has(o.type)) continue
    const table = get(scene, 'table')
    if (o.type === 'pendant' && table) Object.assign(o, {x: table.x, y: table.y, rot: table.rot})
    scene.objects.push(o)
  }
}

function updateStyle(scene, text) {
  const {style} = scene
  const originalName = nameFor(style)
  for (const phrase of text.split(/[,\n]|하고|(?:으로|로)\s+(?=바닥|가구|주방|조명)|[.](?!\d)/)) {
    const floorOnly = /바닥|마루|floor/.test(phrase) && !/가구|가구장|수납장|식탁/.test(phrase)
    if (/타일|석재|대리석|스톤|포세린|콘크리트|stone/.test(phrase)) style.floor = 'stone'
    else if (/마루|원목\s*바닥|바닥.*(?:우드|원목|오크|나무)|wood floor/.test(phrase)) style.floor = 'oak'
    if (!floorOnly) {
      if (/월넛|월너트|호두나무|다크\s*우드|walnut/.test(phrase)) style.wood = 'walnut'
      else if (/오크|참나무|밝은\s*(?:나무|우드|원목)|oak/.test(phrase)) style.wood = 'oak'
      else if (/화이트(?!\s*(?:조명|빛))|흰색|하얀|white/.test(phrase)) style.wood = 'white'
    }
    if (/야간|저녁|한밤|밤|어둡|해질녘|night/.test(phrase)) style.light = 'night'
    else if (/따뜻|은은|전구색|노을|포근|웜|웜톤|warm/.test(phrase)) style.light = 'warm'
    else if (/주간|주광색|주백색|한낮|낮(?!춰|게|추|아)|아침|차갑|자연광|햇빛|밝게|day/.test(phrase)) style.light = 'day'
    const kelvin = phrase.match(/(\d{4})\s*(?:k\b|켈빈)/i)
    if (kelvin) style.light = Number(kelvin[1]) <= 3500 ? 'warm' : 'day'
  }
  if (scene.name === originalName) scene.name = nameFor(style)
}

const quantity = '(\\d+(?:\\.\\d+)?)'
const units = '(mm|cm|m|밀리미터|센티미터|센티|미터)?'
const lengthPattern = quantity + '\\s*' + units
const dimensions = [['width', 'w', '가로|너비|폭|길이'], ['depth', 'd', '세로|깊이'], ['height', 'h', '높이|층고|천장고']]
function cm(n, unit, isRoom) {
  if (['mm', '밀리미터'].includes(unit)) return round(Number(n) / 10)
  if (['m', '미터'].includes(unit) || (!unit && isRoom && Number(n) < 20)) return round(Number(n) * 100)
  return Number(n)
}
function parseDimensions(text, isRoom) {
  const patch = {}
  const rect = text.match(new RegExp(lengthPattern + '\\s*[x×*]\\s*' + lengthPattern + '(?:\\s*[x×*]\\s*' + lengthPattern + ')?'))
  if (rect) {
    const fallbackUnit = rect[2] || rect[4] || rect[6]
    for (let i = 0; i < 3; i++) {
      const [n, u] = rect.slice(1 + 2 * i, 3 + 2 * i)
      if (n != null) patch[dimensions[i][isRoom ? 0 : 1]] = cm(n, u || fallbackUnit, isRoom)
    }
  }
  for (const [roomKey, key, phrase] of dimensions) {
    const match = text.match(new RegExp('(?:' + phrase + ')\\s*(?:은|는|를|을|이|가|:|=)?\\s*' + lengthPattern))
    if (match) patch[isRoom ? roomKey : key] = cm(match[1], match[2], isRoom)
  }
  return patch
}

function targetType(phrase) {
  return Object.keys(aliases).map(type => ({type, index: phrase.search(aliases[type])}))
    .filter(match => match.index >= 0)
    .sort((a,b) => a.index - b.index)[0]?.type
}

const worldAliases={
  agv:/자율\s*주행\s*(?:운반\s*|물류\s*|이송\s*)?(?:차량|운반차|로봇)|(?:운반|물류|이송|배송)\s*로봇|무인\s*운반차|agv|amr/i,
  conveyor:/컨베(?:이어|어)(?:\s*벨트)?|(?:조립|생산|공정)\s*라인|conveyor(?:\s*belt)?/i,
  robot:/산업용\s*로봇(?:\s*팔)?|로봇(?:\s*팔)?|robot/i, rack:/(?:적재|물류|팔레트|파렛트|보관)?\s*랙|rack/i,
  car:/(?:자동차|승용차|차량)(?!\s*(?:생산|제조|조립|공장))|car\b/i,
  machine:/생산\s*설비|설비|기계|머신|machine/i,
  crate:/(?:나무|목재|물류|운반|적재|화물)?\s*상자|화물\s*박스|crate/i,
  desk:/책상|업무용\s*테이블|데스크|desk/i, partition:/파티션|칸막이|가벽|partition/i,
  shelf:/선반|책장|진열대|shelf|shelves/i,bench:/벤치|긴\s*의자|bench/i, counter:/카운터|안내\s*데스크|접수대|counter/i,
  train:/전동차|열차|기차(?!역)|train/i,track:/선로|철로|기찻길|레일|track/i,
  column:/원형\s*기둥|기둥|column/i,tent:/텐트|tent/i,tree:/가로수|(?<![가-힣])나무(?!\s*(?:상자|바닥|색|마루|재질|테이블|식탁))|tree/i,
  campfire:/모닥불|캠프\s*파이어|campfire/i,building:/건물|빌딩|고층건물|아파트\s*동|building/i,
  road:/도로|차도|road/i,lamp:/가로등|스탠드\s*조명|lamp/i,stairs:/계단|stairs/i,
  box:/직육면체|정육면체|큐브|박스|cube|box/i,cylinder:/원기둥|실린더|cylinder/i,
  sphere:/구체(?!적)|구형\s*물체|(?<![가-힣])구(?=를|가|[ \d]|$)|(?<![가-힣])공(?=을|이|[ \d]|$)|sphere/i,
  assembly:/조립체|조립\s*모델|assembly/i,asset:/외부\s*모델|가져온\s*모델|asset/i
}
const allAliases={...worldAliases,...aliases}
const creation=/만들|생성|설계|구성|구현|지어|새로|건설|그려/
const additional=/추가|늘려|더\s*놓|더\s*넣|증설|더해/
const deletion=/제거|삭제|없애|없이|빼|치워|지워|줄여|철거/
const placement=/배치|설치|넣어|갖춘|세워|놓아|놓고|두고|있는/
const scaling=/확장|확대|축소|키워|줄여|늘려|배로/
const numberWord='(?:개|대|동|줄|기|세트|열|칸|명|인용|그루|채|쌍)'
const beforeCount=new RegExp('(\\d+)\\s*'+numberWord+'(?:의)?\\s*$')
const afterCount=new RegExp('^\\s*(?:을|를|은|는|이|가)?\\s*(\\d+)\\s*'+numberWord)

function mentions(text) {
  const hits=[]
  for (const [type,pattern] of Object.entries(allAliases)) {
    for (const m of text.matchAll(new RegExp(pattern.source,'gi'))) {
      const index=m.index, end=index+m[0].length
      hits.push({type,index,end,word:m[0]})
    }
  }
  const matches=[]
  for (const hit of hits.sort((a,b)=>a.index-b.index || b.end-a.end)) {
    if (matches.length && matches.at(-1).end>hit.index) continue
    const left=text.slice(0,hit.index), right=text.slice(hit.end)
    const count=right.match(afterCount) || left.match(beforeCount)
    const ordinal=left.match(/(\d+)\s*번(?:째)?\s*$/) || right.match(/^\s*(\d+)\s*번(?:째)?/)
    matches.push({...hit,count:count?Number(count[1]):null,ordinal:ordinal?Number(ordinal[1]):null})
  }
  return matches
}

function stretchSpace(scene,room) {
  validateScene({...scene,room})
  const sx=room.width/scene.room.width,sy=room.depth/scene.room.depth,sz=room.height/scene.room.height
  for (const o of scene.objects) {
    o.x=round(o.x*sx)
    o.y=round(o.y*sy)
    if (['conveyor','track','road'].includes(o.type)) o.w=round(o.w*(o.rot%180===0?sx:sy))
    if (o.type==='column') o.h=round(o.h*sz)
    if (o.type==='pendant') o.z=round(room.height-o.h)
  }
  scene.room=room
}

function replicateLines(scene,n) {
  const last=scene.objects.filter(o=>o.type==='conveyor' && Number.isInteger(o.line)).sort((a,b)=>b.y-a.y)[0]
  if (!last) return false
  const template=scene.objects.filter(o=>o.line===last.line)
  const pitch=Math.max(760,last.d*3.7)
  if (n*template.length+scene.objects.length>MAX_OBJECTS) throw new Error('생산라인을 추가하면 320개 제한을 초과합니다.')
  const base=Math.max(...scene.objects.filter(o=>Number.isInteger(o.line)).map(o=>o.line))
  // Extend the front wall and dispatch aisle. Unrelated manual edits stay put.
  for (const item of scene.objects) {
    if (item.type==='agv' || (item.type==='door' && item.y===scene.room.depth)) item.y=round(item.y+n*pitch)
  }
  scene.room.depth=round(scene.room.depth+n*pitch)
  for (let i=1;i<=n;i++) for (const part of template) {
    const {id,label,...copy}=part
    appendItem(scene,part.type,{...copy,line:base+i,y:round(copy.y+i*pitch)})
  }
  return true
}

function connectWarehouse(scene) {
  if (scene.name.includes('물류 창고')) return
  const {width:w,depth:d}=scene.room
  scene.room.width+=1500
  for (const o of scene.objects) if (['window','door'].includes(o.type)&&o.x===w) o.x=scene.room.width
  for (const f of [.2,.8]) appendItem(scene,'partition',{x:w+20,y:d*f,rot:90,w:d*.32,d:12,h:280})
  for (let y=0;y<4;y++) for (let x=0;x<3;x++)
    appendItem(scene,'rack',{x:w+400+x*380,y:(y+.5)*d/4})
  scene.name+=' · 물류 창고'
}

const palette=[
  [/빨간|빨강|붉은|적색|red\b/,'#d74740'],[/파란|파랑|청색|푸른|blue\b/,'#3b78c6'],
  [/녹색|초록|그린|green\b/,'#39a873'],[/노랑|노란|황색|yellow\b/,'#eab735'],
  [/주황|오렌지|orange\b/,'#e98139'],[/검정|검은|블랙|black\b/,'#252b31'],
  [/흰색|하얀|백색|화이트|white\b/,'#edf2f4'],[/보라|퍼플|purple\b/,'#956cc8'],
  [/회색|그레이|grey\b|gray\b/,'#8896a0']
]
function colorOf(text) {
  return text.match(/#[a-f\d]{6}\b/i)?.[0] ?? palette.find(([pat])=>pat.test(text))?.[1]
}
function targetEdits(text,o) {
  const patch=parseDimensions(text,false)
  const color=colorOf(text)
  if (color) patch.color=color
  const angle=text.match(/(-?\d+(?:\.\d+)?)\s*(?:도|°)/)
  if (angle || /회전|돌려|돌리/.test(text)) {
    const sign=/반시계|왼쪽|좌측/.test(text)?-1:1
    patch.rot=turn(o.rot+sign*(angle?Number(angle[1]):90))
  } else {
    const side=text.match(/왼쪽|왼편|좌측|오른쪽|오른편|우측|앞쪽|앞으|아래|뒤쪽|뒤로|위쪽|위로|뒤편|동쪽|서쪽|남쪽|북쪽/)
    const dist=text.match(/(\d+(?:\.\d+)?)\s*(mm|cm|m|밀리미터|센티미터|센티|미터)/)
    if (side && (dist || /옮|이동|밀어/.test(text))) {
      const key=/왼|좌|오른|우|동|서/.test(side[0])?'x':'y'
      const sign=/왼|좌|뒤|위|북|서/.test(side[0])?-1:1
      patch[key]=round(o[key]+sign*(dist?cm(dist[1],dist[2]):30))
    }
  }
  for (const [key,n,u] of Array.from(text.matchAll(/\b([xyz])\s*(?:=|:)?\s*(-?\d+(?:\.\d+)?)\s*(mm|cm|m)?/gi),m=>m.slice(1))) {
    patch[key]=cm(n,u,false)
  }
  return patch
}

function updateWorldItems(scene,text) {
  for (const {type,count,ordinal,word} of mentions(text)) {
    const all=scene.objects.filter(o=>o.type===type)
    const selected=ordinal ? all.filter(o=>o.id===type+ordinal) : all
    const remove=deletion.test(text)
    const absolute=/개로|대로|줄로|그루로|동으로/.test(text)
    const add=additional.test(text)
    const hasAmount=count!==null
    const transform=/회전|옮|이동|돌려|올려|내려/.test(text)
    const setCount=hasAmount && (absolute || (!remove&&!add&&!transform))
    const delta=setCount ? count-all.length : remove ?
      -Math.min(selected.length,count??(ordinal||!/모두|전부|전체/.test(text)?1:selected.length)) :
      add || ((placement.test(text)||creation.test(text))&&!all.length) ? count??1 : 0
    if (delta>0) {
      checkCounts({[type]:delta})
      if (/라인/.test(word)) {
        if (replicateLines(scene,delta)) continue
        throw new Error('현재 설계에 복제할 생산라인이 없습니다. “자동차 생산공장을 만들어줘”로 공장을 만든 뒤 생산라인을 추가해 주세요.')
      }
      const extra=targetEdits(text,{x:0,y:0,z:0,rot:0})
      for (let i=0;i<delta;i++) appendItem(scene,type,extra)
    } else if (delta<0) {
      const cut=selected.slice(delta)
      const groups=/라인/.test(word) ? new Set(cut.map(o=>o.line).filter(Number.isInteger)) : new Set()
      scene.objects=scene.objects.filter(o=>!cut.includes(o)&&!groups.has(o.line))
    } else if (!remove) {
      const targets=!ordinal && !/모두|전부|전체|모든|각각/.test(text) && !colorOf(text) ? selected.slice(0,count??1) : selected
      for (const o of targets) {
        const edits=targetEdits(text,o)
        if (/중앙|가운데/.test(text)) Object.assign(edits,{x:scene.room.width/2,y:scene.room.depth/2})
        if (Object.keys(edits).length) editInPlace(scene,o.id,edits,/라인/.test(word))
      }
    }
  }
}

function worldRequest(scene,text,clauses,kind) {
  const current=scene.environment??'kitchen'
  // Match an actual request to join a warehouse, not the suffix of 컨베이어.
  const connect=clauses.some(part=>/창고|물류\s*센터/.test(part) &&
    /연결|붙여|연계|(?<!베)이어\s*(?:줘|주|붙|서|놓)|공장.*함께/.test(part))
  const request=connect && current==='factory' ? 'factory' : kind
  const inferred= !/공장|창고|센터|factory|warehouse/.test(text) && ['factory','warehouse'].includes(kind)
  const edit=additional.test(text)||deletion.test(text)||scaling.test(text)||/회전|이동|옮|변경/.test(text)
  const impliedLayout=inferred && !edit && mentions(text).some(m=>m.count!==null)
  const fresh=request && ((current!==request && !(inferred && current!=='kitchen' && !impliedLayout)) ||
    /초기화|새로|처음부터/.test(text) || creation.test(text)&&!edit || impliedLayout && current==='warehouse')
  let next
  if (fresh) {
    const counts={}
    const requested=new Set()
    const sizes={}
    for (const part of clauses) {
      const hits=mentions(part)
      for (const {type,count} of hits) {
        if (count!==null) counts[type]=count
        else if (!deletion.test(part) && (placement.test(part)||additional.test(part)||creation.test(part))) requested.add(type)
      }
      const first=hits[0]
      const section=first ? part.slice(0,first.index) : part
      Object.assign(sizes,parseDimensions(section,true))
    }
    if (request==='warehouse') {
      if (requested.has('conveyor')) counts.conveyor??=1
      if (/대형|대규모/.test(text)) {
        sizes.width??=7200
        sizes.depth??=4800
        sizes.height??=1000
      }
    }
    next=createEnvironment(request,{...sizes,counts,connected:connect})
    for (const type of requested) {
      if (counts[type]===undefined && !get(next,type)) appendItem(next,type)
    }
    if (scaling.test(text) && /(\d+(?:\.\d+)?)\s*배|절반|반으로/.test(text)) {
      const factor=Number(text.match(/(\d+(?:\.\d+)?)\s*배/)?.[1]??.5)
      stretchSpace(next,{...next.room,width:round(next.room.width*factor),depth:round(next.room.depth*factor)})
    }
    for (const part of clauses) {
      const color=colorOf(part)
      if (!color) continue
      const types=new Set(mentions(part).map(m=>m.type))
      for (const o of next.objects) if (types.has(o.type)) o.color=color
    }
  } else {
    next=clone(scene)
    for (const part of clauses) {
      if (connect && /창고|물류센터/.test(part) && current==='factory') {connectWarehouse(next);continue}
      const hits=mentions(part)
      if (!hits.length) {
        const room={...next.room,...parseDimensions(part,true)}
        const times=part.match(/(\d+(?:\.\d+)?)\s*배/)
        if (times || /절반|두배|반으로/.test(part)) {
          let factor=times?Number(times[1]):/두배/.test(part)?2:.5
          if (/면적/.test(part)) factor=Math.sqrt(factor)
          if (/축소/.test(part)&&factor>1) factor=1/factor
          room.width=round(room.width*factor)
          room.depth=round(room.depth*factor)
        }
        if (Object.keys(room).some(k=>next.room[k]!==room[k])) stretchSpace(next,room)
      } else updateWorldItems(next,part)
    }
  }
  updateStyle(next,text)
  return next
}

function handleClause(scene, text) {
  const type = targetType(text)
  const remove = /제거|삭제|없애|없고|없이|빼|치워|지워|빼고/.test(text)
  const add = /추가|배치|만들|놓|설치|생성|넣|복원|두고|있게|포함|있는/.test(text)
  const matchSeats = text.match(/(\d+)\s*(?:인(?!덕션)(?:용|석)?|명|좌석)|(?:의자|체어)\s*(?:를|는|가)?\s*(\d+)\s*(?:개|석)/)
  if (matchSeats) {
    const count = Number(matchSeats[1] ?? matchSeats[2])
    if (matchSeats[2] && remove) setSeats(scene, Math.max(0, seatCount(scene) - count))
    else if (matchSeats[2] && /추가|늘려/.test(text)) setSeats(scene, seatCount(scene) + count)
    else setSeats(scene, count)
  }
  if (type && (add || remove)) {
    for (const target of text.split(/(?:와|과|이랑|및)\s*/).map(targetType).filter(Boolean)) {
      if (matchSeats && ['chair','table'].includes(target)) continue
      toggle(scene, target, !remove)
    }
  }
  const roomTarget = !type || /방\s*(?:크기|가로|세로|높이)|주방\s*(?:크기|가로|세로|높이)|층고|천장고/.test(text) ||
    /[x×*]\s*\d|가로\s*\d.*세로\s*\d/.test(text.split(aliases[type])[0])
  const patch = parseDimensions(text, roomTarget)
  if (roomTarget && Object.keys(patch).length) {
    const room = {...scene.room, ...patch}
    validateScene({...scene, room})
    resizeRoom(scene, room)
  }
  if (!type) return
  const chairNumber = text.match(/(?:의자|체어)\s*(\d+)\s*번|(\d+)\s*번\s*(?:의자|체어)/)
  const o = chairNumber ? scene.objects.find(k => k.id === 'chair' + (chairNumber[1] ?? chairNumber[2])) : get(scene, type)
  if (!o) return
  const edits = roomTarget ? {} : patch
  const direction = text.match(/왼쪽|왼편|좌측|오른쪽|오른편|우측|앞쪽|앞으|아래|뒤쪽|뒤로|뒤에|위쪽|위로|뒤편/)
  if (direction && !/회전|돌려|돌리|시계/.test(text)) {
    const dist = text.match(/(\d+(?:\.\d+)?)\s*(mm|cm|m|밀리미터|센티미터|센티|미터)/)
    if (dist || /옮|이동|밀어/.test(text)) {
      const step = dist ? cm(dist[1], dist[2]) : 30
      const axis = /왼|좌|오른|우/.test(direction[0]) ? 'x' : 'y'
      edits[axis] = round(o[axis] + (/왼|좌|뒤|위/.test(direction[0]) ? -step : step))
    }
  } else if (/중앙|가운데/.test(text)) edits.x = scene.room.width / 2
  const rotation = text.match(/(\d+(?:\.\d+)?)\s*(?:도|°)/)
  if (rotation || /회전|돌려|돌리/.test(text)) {
    const sign = /반시계|왼쪽|왼편|좌측/.test(text) ? -1 : 1
    edits.rot = turn(o.rot + sign * (rotation ? Number(rotation[1]) : 90))
  }
  if (Object.keys(edits).length) editInPlace(scene, o.id, edits)
}

export function applyPrompt(scene, text) {
  validateScene(scene)
  const numbers = {'한':1,'두':2,'세':3,'네':4,'다섯':5,'여섯':6,'일곱':7,'여덟':8,'아홉':9,'열':10}
  const input = String(text ?? '').normalize('NFKC').toLowerCase().trim()
    .replace(/(\d),(?=\d{3}(?:\D|$))/g, '$1')
    .replace(/(?<![가-힣])(다섯|여섯|일곱|여덟|아홉|한|두|세|네|열)\s*(?=명(?!령)|개|인용|좌석|배(?!치)|대(?!리석)|동(?!쪽)|그루|줄)/g, (_, k) => numbers[k])
  let next = /초기화|처음부터|기본\s*(?:배치|설계)|새\s*(?:공간|주방)\s*(?:을|를)?\s*만들/.test(input) ? baseScene() : clone(scene)
  try {
    const clauses = input.split(/[,\n!?;]|\.(?!\d)|(?<=하고|주고|빼고|한 뒤|한 다음|바꾸고|놓고|넣고|옮기고|돌리고|치우고|없애고)\s+/)
    const kind=detectEnvironment(input)
    const current=scene.environment??'kitchen'
    const multi=kind && kind!=='kitchen' || current!=='kitchen' || mentions(input).some(m=>Object.hasOwn(worldAliases,m.type))
    if (multi) next=worldRequest(scene,input,clauses,kind)
    else {
      updateStyle(next, input)
      for (const phrase of clauses) handleClause(next, phrase.trim())
    }
    for (const part of clauses) {
      if (!/지붕|천장(?!등|고)/.test(part)) continue
      if (/열어|개방|제거|숨겨|없이|오픈/.test(part)) next.openRoof=true
      if (/닫아|닫기|복원|덮어/.test(part)) next.openRoof=false
    }
    validateScene(next)
  } catch (error) {
    return {scene, changed: false, message: error.message}
  }
  if (JSON.stringify(next) === JSON.stringify(scene)) return {
    scene, changed: false,
    message: '변경된 항목이 없어요. “식탁을 오른쪽으로 30cm 이동” 또는 “아일랜드 추가”처럼 입력해 보세요.'
  }
  const issues = warnings(next)
  return {scene: next, changed: true, message: issues[0] || '설계를 변경했습니다.'}
}

// Oriented bounding boxes, with a 1 mm tolerance for adjacent surfaces.
function box(o) {
  const c = Math.cos(radians(o.rot)), s = Math.sin(radians(o.rot))
  return {o, axes: [[c, s], [-s, c]], extent: [o.w / 2, o.d / 2]}
}
function radius(b, [x, y]) {
  return b.axes.reduce((sum, [u,v], i) => sum + Math.abs(u * x + v * y) * b.extent[i], 0)
}
function overlap(a, b) {
  if (a.o.z + a.o.h <= b.o.z + .1 || b.o.z + b.o.h <= a.o.z + .1) return false
  const dx = b.o.x - a.o.x, dy = b.o.y - a.o.y
  return [...a.axes, ...b.axes].every(([x, y]) =>
    Math.abs(dx*x + dy*y) < radius(a, [x,y]) + radius(b, [x,y]) - .1)
}
export function warnings(scene) {
  validateScene(scene)
  const issues = [], boxes = scene.objects.map(box)
  const {width, depth, height} = scene.room
  for (const b of boxes) {
    const o = b.o
    const dx = radius(b, [1,0]), dy = radius(b, [0,1])
    const opening = o.type === 'door' || o.type === 'window'
    const vertical = turn(o.rot) % 180 === 90
    const wall = vertical ? Math.min(Math.abs(o.x), Math.abs(width-o.x)) : Math.min(Math.abs(o.y), Math.abs(depth-o.y))
    if (opening && (wall > .1 || turn(o.rot) % 90 !== 0)) issues.push(o.label + ' 위치를 벽에 맞춰 주세요.')
    const beyondX = (!opening || !vertical) && (o.x - dx < -.1 || o.x + dx > width + .1)
    const beyondY = (!opening || vertical) && (o.y - dy < -.1 || o.y + dy > depth + .1)
    if (beyondX || beyondY || o.z < -.1 || o.z + o.h > height + .1)
      issues.push(o.label + ' 위치가 실내 범위를 벗어납니다.')
  }
  for (let i = 0; i < boxes.length; i++) {
    const a = boxes[i]
    for (const b of boxes.slice(i + 1)) {
      if (a.o.type==='road' && b.o.type==='road') continue
      if (Math.abs(a.o.x-b.o.x)>a.extent[0]+a.extent[1]+b.extent[0]+b.extent[1] ||
          Math.abs(a.o.y-b.o.y)>a.extent[0]+a.extent[1]+b.extent[0]+b.extent[1]) continue
      const pair = [a.o.type, b.o.type]
      if (pair.includes('cabinet') && (pair.includes('sink') || pair.includes('cooktop'))) continue
      if (overlap(a, b)) issues.push(a.o.label + ' · ' + b.o.label + ' 위치가 겹칩니다.')
    }
  }
  return issues
}
