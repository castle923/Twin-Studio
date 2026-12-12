// All coordinates and dimensions are in centimetres. IDs survive insertion,
// deletions and room edits. Layouts produce ordinary v1 objects, not meshes.
const catalog = {
  table:['식탁',216,96,76], chair:['의자',48,52,84], cabinet:['주방 수납장',416,64,225],
  fridge:['냉장고',92,72,206], sink:['싱크볼',74,46,4], cooktop:['인덕션',70,49,4],
  island:['아일랜드',220,72,91], pendant:['펜던트 조명',85,46,123], window:['창문',270,12,168],
  door:['출입문',94,12,217], plant:['화분',56,56,160], sofa:['소파',195,90,84],
  conveyor:['컨베이어',1400,200,75], robot:['산업용 로봇',160,160,245],
  agv:['자율주행 운반 로봇',146,90,65], rack:['적재 랙',260,115,395],
  machine:['생산 설비',250,215,235], car:['자동차',426,180,158], crate:['물류 상자',90,90,95],
  desk:['책상',145,76,75], partition:['파티션',160,6,136], shelf:['선반',150,46,195],
  bench:['벤치',195,56,82], counter:['카운터',400,88,106],
  train:['전동차',3250,304,370], track:['선로',4500,300,15],
  column:['기둥',60,60,480], tent:['텐트',310,300,215], tree:['나무',315,315,690],
  campfire:['모닥불',135,135,95], building:['건물',1550,1300,4200],
  road:['도로',7000,780,4], lamp:['가로등',65,65,390], stairs:['계단',260,420,240],
  box:['직육면체',100,100,100], cylinder:['원기둥',100,100,100], sphere:['구',100,100,100],
  assembly:['조립체',100,100,100], asset:['외부 모델',100,100,100]
}
export const OBJECT_LABELS = Object.freeze(Object.fromEntries(Object.entries(catalog).map(([k,v])=>[k,v[0]])))
export const ENVIRONMENT_LABELS = Object.freeze({
  kitchen:'주방', factory:'생산 공장', warehouse:'물류 창고', office:'사무실',
  cafe:'카페', station:'지하철 역사', camp:'캠핑장', city:'도시', lobby:'로비', custom:'빈 공간'
})
const presets = {
  kitchen:[660,560,285], factory:[5000,3000,800], warehouse:[5400,3600,800], office:[1500,1100,320],
  cafe:[1300,1000,350], station:[5200,2400,600], camp:[3800,3100,1200], city:[12000,9000,9000],
  lobby:[2000,1400,550], custom:[1600,1200,500]
}
export const MAX_OBJECTS = 320
const round = n => Math.round(n*100)/100
const clamp = (n,a,b) => Math.min(b, Math.max(a,n))
const pattern = {
  factory:/공장|공업단지|제조시설|생산시설|생산동|조립동|factory|manufacturingplant/i,
  warehouse:/창고|물류센터|물류허브|물류단지|warehouse/i,
  office:/오피스|사무실|사무공간|업무공간|회의실|office/i,
  cafe:/카페|커피숍|커피전문점|café|cafe|coffeeshop/i,
  station:/지하철|철도역|기차역|전철역|승강장|플랫폼역|station|subway/i,
  camp:/캠핑|야영장|글램핑|campsite|camping/i,
  city:/도시|도심|시가지|빌딩숲|거리풍경|city|downtown/i,
  lobby:/로비|리셉션홀|lobby/i, kitchen:/주방|키친|부엌|다이닝|kitchen/i,
  custom:/빈공간|빈방|빈장면|빈프로젝트|사용자정의공간|emptyroom|blankscene/i
}
export function detectEnvironment(text) {
  const s = String(text ?? '').normalize('NFKC').replace(/\s+/g,'')
  if (/예약|날씨|주소|전화번호|배달|검색/.test(s)) return null
  const hits = Object.entries(pattern).map(([key,re])=>[key,s.search(re)])
    .filter(([,i])=>i>=0).sort((a,b)=>a[1]-b[1])
  if (hits.length) return hits[0][0]
  if (/컨베이어|컨베어|생산라인|조립라인|산업용로봇|conveyor/i.test(s)) return 'factory'
  if (/적재랙|물류랙|팔레트랙|운반로봇|물류로봇|\bagv\b|자율주행운반/i.test(s)) return 'warehouse'
  return null
}
export function defaultDimensions(type) {
  if (!Object.hasOwn(catalog,type)) throw new Error('지원하지 않는 오브젝트입니다.')
  const [,w,d,h] = catalog[type]
  return {w,d,h}
}
export function checkCounts(counts) {
  if (!counts || typeof counts !== 'object' || Array.isArray(counts)) throw new Error('배치 수량을 확인해 주세요.')
  let total = 0
  for (const [type,n] of Object.entries(counts)) {
    if (!Object.hasOwn(catalog,type) || !Number.isInteger(n) || n < 0) throw new Error('종류와 수량을 확인해 주세요.')
    total += n
  }
  if (total > MAX_OBJECTS) throw new Error('한 장면에는 최대 320개까지 배치할 수 있습니다.')
}
function footprint(o) {
  const angle=o.rot*Math.PI/180, c=Math.abs(Math.cos(angle)), s=Math.abs(Math.sin(angle))
  return [(c*o.w+s*o.d)/2,(s*o.w+c*o.d)/2]
}

// Search from the middle of the plan outwards. A compact occupancy list keeps
// arbitrary additional objects clear of furniture even after manual rotation.
function findPosition(scene,item,extra) {
  const {width:W,depth:D}=scene.room
  const [dx,dy]=footprint(item)
  const occupied=scene.objects.filter(o => o.z < item.z+item.h && item.z < o.z+o.h)
    .map(o=>[o.x,o.y,...footprint(o)])
  const opening=['window','door'].includes(item.type)
  const side=Math.abs(Math.round(item.rot/90))%2===1
  const px=extra.x ?? (opening && side ? (item.rot===90 ? W : 0) : null)
  const py=extra.y ?? (opening && !side ? (item.rot===180 ? D : 0) : null)
  const points=(extent,half,locked) => {
    if (locked!=null) return [locked]
    const center=extent/2,list=[center]
    const step=Math.max(half*1.15,extent/45,12)
    for (let i=step; i<=center-half; i+=step) list.push(center+i,center-i)
    return list
  }
  const xs=points(W,dx,px), ys=points(D,dy,py)
  for (const y of ys) for (const x of xs) {
    if (occupied.every(([u,v,w,h])=> Math.abs(x-u)>=w+dx+2 || Math.abs(y-v)>=h+dy+2))
      return {x:round(x),y:round(y)}
  }
  // Keep the new item selectable; the collision panel describes any conflict.
  return {x:px??round(W/2),y:py??round(D/2)}
}
export function appendItem(scene,type,extra={}) {
  if (scene.objects.length>=MAX_OBJECTS) throw new Error('한 장면에는 최대 320개까지 배치할 수 있습니다.')
  const size = defaultDimensions(type)
  if (type==='assembly' && !extra.parts?.length) throw new Error('조립체를 구성할 부품이 필요합니다.')
  if (type==='asset' && !extra.assetId) throw new Error('먼저 모델 파일을 불러와 주세요.')
  const used = new Set(scene.objects.map(o=>o.id))
  let n=1
  while (used.has(type+n)) n++
  const id=extra.id && !used.has(extra.id) ? extra.id : type+n
  const initial = {window:{rot:90,z:72}, door:{rot:180}, pendant:{z:scene.room.height-size.h},
    cooktop:{z:91},sink:{z:91},column:{h:scene.room.height}}[type]
  const item = {z:0,rot:0,...size,...initial,...extra,id,type,label:extra.label || OBJECT_LABELS[type]+' '+n}
  if (item.x == null || item.y == null) Object.assign(item,findPosition(scene,item,extra))
  scene.objects.push(item)
  return item
}

// Positions are authored at the reference size. Furniture stays at its real
// size in larger spaces. In compact rooms a uniform scale avoids intersections.
export function generateSpace(kind, options={}) {
  if (!Object.hasOwn(presets,kind) || kind==='kitchen') throw new Error('지원하지 않는 공간입니다.')
  const counts=options.counts??{}
  checkCounts(counts)
  let [W,D,H]=presets[kind]
  const beltRows=Math.ceil((counts.conveyor??0)/3)
  if (kind==='factory') D=Math.max(D,620+(counts.conveyor??3)*740)
  if (kind==='warehouse') {
    const qty=counts.rack??48
    W=Math.max(W,Math.ceil(Math.sqrt(qty*1.35))*315+460,(counts.agv??4)*225+400)
    D=Math.max(D,Math.ceil(qty/Math.floor((W-460)/315))*260+760)+beltRows*360
  }
  if (kind==='office') D+=Math.max(0,Math.ceil((counts.desk??12)/4)-3)*245
  if (kind==='cafe') D+=Math.max(0,Math.ceil((counts.table??8)/4)-2)*335
  if (kind==='city') {
    const blocks=Math.ceil((counts.building??18)/2)
    const cols=Math.max(3,Math.ceil(Math.sqrt(blocks)))
    W=cols*4000
    D=Math.max(3,Math.ceil(blocks/cols))*3000
  }
  const room = {width:options.width??W,depth:options.depth??D,height:options.height??H}
  if (Object.values(room).some(n=>!Number.isFinite(n)||n<=0||n>50000))
    throw new Error('공간 크기와 길이 단위를 확인해 주세요.')
  const outdoors = kind==='camp'||kind==='city'
  const scene = {version:1, environment:kind, name:ENVIRONMENT_LABELS[kind], room, openRoof:outdoors,
    style:{wood:['office','cafe','camp'].includes(kind)?'oak':'walnut',
      floor:kind==='cafe'?'oak':'stone',light:kind==='cafe'?'warm':'day'}, objects:[]}
  const sx=room.width/W, sy=room.depth/D, sz=room.height/H
  const f=Math.min(1,sx,sy,sz)
  const made = {}
  function put(type,x,y,attr={}) {
    if ((made[type]??0)>=(counts[type]??Infinity)) return
    const {w,d,h}=defaultDimensions(type)
    const stretch=['conveyor','road','track','window','door','train'].includes(type)
    const wall=['window','door'].includes(type)
    const longAxis=(attr.rot??0)%180===0 ? sx : sy
    const dims={
      x:round(x*sx),y:round(y*sy),w:round((attr.w??w)*(stretch?longAxis:f)),
      d:round((attr.d??d)*f),h:round((attr.h??h)*(type==='column'?sz:f)),
      z:round((attr.z??0)*(wall?sz:f))
    }
    made[type]=(made[type]??0)+1
    return appendItem(scene,type,{rot:0,...attr,...dims})
  }
  const repeat = (count,callback) => {for (let i=0;i<count;i++) callback(i,(i+.5)/count)}
  const band = (type,n,y,x0=0,x1=W,attr={})=>repeat(n,(_,r)=>put(type,x0+(x1-x0)*r,y,attr))
  function industrialShell() {
    band('window',4,0,125,W-125,{w:620,h:215,z:355})
    band('column',5,70,0,W,{w:72,d:72,h:H})
    put('door',W*.23,D,{w:360,h:375,rot:180})
    put('door',W*.78,D,{w:360,h:375,rot:180})
    band('agv',counts.agv??4,D-235,180,W-180)
  }
  function racks(n,x0,y0,width,depth) {
    const cols=Math.max(1,Math.min(n,Math.round(Math.sqrt(n*width/depth*.82)),Math.floor(width/275)))
    const rows=Math.ceil(n/cols)
    const w=Math.min(260,width/cols-12),d=Math.min(115,.64*depth/rows)
    repeat(n,i=>put('rack',x0+(i%cols+.5)*width/cols,y0+(Math.floor(i/cols)+.5)*depth/rows,{w,d}))
  }
  switch (kind) {
    case 'factory': {
      const lines=counts.conveyor??3
      const robots=counts.robot??lines*2
      const cars=counts.car??lines
      const connected=options.connected===true
      scene.name=connected ? '자동차 생산 공장 · 물류 창고' : '자동차 생산 공장'
      repeat(lines,(i,r)=>{
        const y=150+(D-620)*r
        const lane={line:i+1}
        put('conveyor',2050,y,{w:2840,d:204,...lane})
        put('machine',304,y,{...lane})
        const arms=Math.floor(robots/lines)+(i<robots%lines?1:0)
        const perSide=Math.ceil(arms/2)
        repeat(arms,j=>{
          const front=j>=perSide
          const t=(j%perSide+.5)/(front?arms-perSide:perSide)
          put('robot',740+t*2620,y+(front?236:-236),{...lane,rot:front?180:0})
        })
        const vehicles=Math.floor(cars/lines)+(i<cars%lines?1:0)
        repeat(vehicles,(j,t)=>put('car',2050+(t-.5)*2400+(vehicles===1?(i%3-1)*240:0),y,
          {...lane,z:75,color:['#eaeef2','#427aaa','#c85c40'][i%3]}))
      })
      if (connected) {
        // Two walls flank a pass-through between production and logistics.
        for (const y of [.21,.79]) put('partition',3660,D*y,{w:D*.31,d:12,h:300,rot:90})
      }
      racks(counts.rack??(connected?12:6),3800,185,W-3900,D-1100)
      band('crate',5,D-685,3790,W-120)
      industrialShell()
      break
    }
    case 'warehouse': {
      // Reserve a loading belt strip in front of the rack rows. Keep the
      // independent box staging and AGV aisles nearest the loading doors.
      const rackDepth=D-1040-beltRows*360
      racks(counts.rack??48,220,230,W-440,rackDepth)
      repeat(beltRows,row=>{
        const n=Math.min(3,counts.conveyor-row*3)
        const w=Math.min(3100,(W-440)/n-150)
        band('conveyor',n,230+rackDepth+180+row*360,220,W-220,{w})
      })
      band('crate',10,D-595,200,W-200)
      industrialShell()
      break
    }
    case 'office': {
      const desks=counts.desk??12
      const cols=4
      repeat(desks,i=>{
        const x=170+(i%cols)*320,y=200+Math.floor(i/cols)*245
        put('desk',x,y)
        put('chair',x,y+77,{rot:180})
        put('partition',x,y-46)
      })
      band('window',3,0,0,W,{w:350,h:170,z:90})
      put('door',315,D,{rot:180})
      band('shelf',3,D-120,545,W-110)
      put('sofa',1360,390,{rot:90})
      put('plant',1360,138)
      put('plant',1360,650)
      break
    }
    case 'cafe':
      put('counter',390,170,{w:555})
      put('shelf',380,40,{w:550})
      put('fridge',765,56)
      put('plant',891,108)
      put('plant',86,795)
      put('door',580,D,{w:126,rot:180})
      band('window',2,0,800,W,{w:190,h:225,z:65})
      put('window',W,D*.54,{rot:90,w:D*.655,h:235,z:55})
      repeat(counts.table??8,i=>{
        const x=230+(i%4)*295, y=420+Math.floor(i/4)*335
        const group={tableNo:i+1}
        put('table',x,y,{...group,w:100,d:80})
        put('chair',x,y-75,group)
        put('chair',x,y+75,{...group,rot:180})
        put('pendant',x,y,{...group,w:52,d:52,z:180,h:170})
      })
      break
    case 'station':
      put('track',W/2,D*.23,{w:W*.96,d:342})
      put('train',W*.48,D*.23,{w:W*.67,z:15})
      band('column',7,D*.48,110,W-110,{h:H,w:78,d:78})
      band('bench',6,D*.60,150,W-150,{rot:180})
      put('stairs',650,1940,{w:475,d:550,h:355})
      put('stairs',W-650,1940,{w:475,d:550,h:355})
      band('machine',4,1940,1670,W-1670,{w:119,d:96,h:215,label:'승차권 발매기'})
      put('door',W/2,D,{w:540,h:340,rot:180})
      break
    case 'camp': {
      const cx=W/2,cy=D/2
      put('campfire',cx,cy)
      repeat(4,i=>{
        const a=i*Math.PI/2
        put('bench',cx+325*Math.sin(a),cy-325*Math.cos(a),{rot:i*90})
      })
      const tents=counts.tent??5
      repeat(tents,(i,r)=>{
        const a=(r-.5)*Math.PI*1.65
        put('tent',cx+1000*Math.sin(a),cy-812*Math.cos(a),
          {rot:Math.round(a*180/Math.PI),color:['#d6ae72','#75917b','#c47e4b'][i%3]})
      })
      const total=counts.tree??25
      const nx=Math.round(total*W/(W+D)), ny=total-nx
      const tree=(x,y,pitch)=>{
        const i=made.tree??0
        const size=Math.min(205+(i*43)%91,pitch*.88)
        put('tree',x,y,{w:size,d:size,h:512+(i*63)%290})
      }
      for (const far of [0,1]) {
        const horizontal=far?Math.floor(nx/2):Math.ceil(nx/2)
        const vertical=far?Math.floor(ny/2):Math.ceil(ny/2)
        const dx=(W-402)/Math.max(1,horizontal-1),dy=(D-402)/(vertical+1)
        repeat(horizontal,i=>tree(201+i*dx,far?D-201:201,Math.min(dx,dy)))
        repeat(vertical,i=>tree(far?W-201:201,201+(i+1)*dy,Math.min(dx,dy)))
      }
      break
    }
    case 'city': {
      const cols=W/4000, rows=D/3000
      repeat(rows-1,i=>put('road',W/2,(i+1)*3000,{w:W}))
      repeat(cols-1,i=>put('road',(i+1)*4000,D/2,{w:D,rot:90}))
      repeat(cols*rows,i=>{
        const x=(i%cols+.5)*4000,y=(Math.floor(i/cols)+.5)*3000
        put('building',x-670,y,{w:1370,d:1560,h:1900+(i*1683)%5700})
        put('building',x+830,y-265,{w:1070,d:1050,h:1650+(i*932)%4800})
        put('tree',x+420,y+693,{h:800})
        put('tree',x+900,y+693,{h:695})
        put('lamp',x+1305,y+913)
      })
      const onRoad=Math.ceil((counts.car??8)/(rows-1))
      repeat(counts.car??8,i=>put('car',W*(i%onRoad+.5)/onRoad,3000*(1+Math.floor(i/onRoad))+(i%2?182:-182),
        {z:4,rot:i%2?180:0,color:['#cad6e1','#a14336','#ddaf53'][i%3]}))
      break
    }
    case 'lobby':
      put('counter',460,300,{w:575})
      put('stairs',1450,326,{w:410,d:530,h:320})
      put('door',990,D,{w:260,h:290,rot:180})
      put('window',W,680,{rot:90,w:1070,h:370,z:45})
      band('column',3,680,30,W-30,{h:H,w:78,d:78})
      put('sofa',320,1035,{w:264,rot:270})
      put('sofa',810,1035,{w:264,rot:90})
      put('table',565,1035,{w:155,d:84,h:45,rot:90})
      put('plant',105,206)
      put('plant',1775,1055)
      break
  }
  for (const [type,n] of Object.entries(counts)) {
    for (let i=made[type]??0;i<n;i++) appendItem(scene,type)
  }
  return scene
}
