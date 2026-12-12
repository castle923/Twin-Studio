import {createHash} from 'node:crypto'

// Khronos Group, glTF Sample Assets (model metadata CC BY 4.0).
// Adapted metadata: local keywords, Korean labels and initial placement widths in cm.
// Only assets whose Models/<name>/metadata.json legal[] entries were ALL CC0-1.0
// at this revision are listed. Each byte length and git blob ID comes from
// https://api.github.com/repos/KhronosGroup/glTF-Sample-Assets/git/trees/e124e8d8d7330a5372bc2b4d00d39a4a9d7997ea?recursive=1
// No user-provided URL, search string or filesystem path is sent to the network.
const REV='e124e8d8d7330a5372bc2b4d00d39a4a9d7997ea'
const REPO='KhronosGroup/glTF-Sample-Assets'
const entries=[
  ['sheen-chair', 'SheenChair', '패브릭 의자', 'Sheen Chair', 62, '의자 체어 좌석 가구 소품 사무실 거실 식탁 주방 카페 chair furniture seat fabric', 4125648,'6652347f769f090f76688b727134aef92a9213b9'],
  ['glass-vase-flowers','GlassVaseFlowers','꽃이 담긴 유리 화병 세트','Glass Vase with Flowers',54,'화병 꽃병 유리병 식물 식탁 장식 꽃다발 소품 플라워 로비 거실 카페 vase flowers plant decoration',1819824,'3be38c754941576462ff7baa71d438c101fe2bec'],
  ['lantern','Lantern','목재 랜턴','Lantern',29,'등불 캠핑장 캠핑 램프 조명 전등 등 갓 랜턴 조명등 손전등 빛 lamp lighting camp wood light',9564264,'0c97893aee066b6fa36f7725443b7536c3510d09'],
  ['teacup','DiffuseTransmissionTeacup','도자기 찻잔','Diffuse Transmission Teacup',13,'카페 주방 커피잔 찻잔 컵 머그컵 그릇 접시 식기 커피 tea cup coffee mug cafe kitchen',4795028,'62a65993057147a8cb0c4a60a33d0062d522ad1f'],
  ['water-bottle','WaterBottle','금속 물병','Water Bottle',8,'텀블러 물통 물병 보틀 캠핑 소품 주방 음료 사무실 책상 bottle thermos flask desk',8966700,'27894ec0ce010ba689e04e4801520ebb5ccc849f'],
  ['boom-box','BoomBox','휴대용 오디오','Boom Box',50,'라디오 스피커 음향 음악 전자제품 카세트 사무실 거실 오디오 소품 speaker radio music audio stereo',10614184,'8d46a04283be023e3dd5154a4a8d65a68abf597c'],
  ['toy-car','ToyCar','장난감 자동차','Toy Car',35,'모형 장난감 자동차 차량 승용차 자동차 모형 미니카 완구 로비 car toy vehicle auto',5422412,'6b3eaab83218894ab27bcf48fcc9a0f7a04be45e'],
  ['avocado','Avocado','아보카도','Avocado',9,'과일 식품 식재료 주방 음식 카페 푸드 소품 food fruit cafe kitchen',8110040,'dd79cb8043a835f8589bf9f8e55c9a2c672360b5'],
  ['barramundi-fish','BarramundiFish','바라문디 물고기','Barramundi Fish',62,'생선 수족관 물고기 동물 농어 해양 물고기 어류 수조 aquarium fish animal',12488144,'145f6e0fa39dbd0393e3002edb49907943f176d4'],
  ['corset','Corset','의류 전시 마네킹','Corset',46,'의상 의류 옷 패션 코르셋 상점 매장 쇼윈도 진열 마네킹 fashion mannequin shop',13491364,'d162de8a41dcaafeb72306a4e593e54f7b6a22e7'],
  ['iridescence-suzanne','IridescenceSuzanne','무지갯빛 원숭이 조형물','Iridescence Suzanne',38,'조각상 미술 전시 장식 조형물 원숭이 수잔 로비 소품 statue art monkey sculpture decor',507608,'1d1d591cf59f99f1c7ec0268c5a5556a6f229857'],
  ['scattering-skull','ScatteringSkull','두개골 모형','Skull',17,'의학 교육 과학 전시 해골 두개골 모형 학교 병원 medical anatomy display skull',8959408,'e5344c0c60742db7b1ca2b2146fdb746fd12ee68'],
  ['wicker-sphere','ClearcoatWicker','라탄 재질 구체','Clearcoat Wicker',28,'구체 공 샘플 재질 등나무 라탄 전시 소품 위커 공예 sphere ball material sample',1299752,'dd445122a87fb96132784b628366c609302a8e85'],
  ['paint-sphere','ClearCoatCarPaint','차량 도료 샘플 구체','Clear Coat Car Paint',28,'구체 공 샘플 재질 도색 도료 페인트 전시장 산업 공장 sphere ball material paint sample',116948,'6258704274c6b17609d4a542ad86ff98cd83bd3c']
]
const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/[-_\s]+/g,' ')
const registry=new Map(entries.map(([id,name,label,title,width,aliases,bytes,hash])=>{
  const source='https://github.com/'+REPO+'/tree/'+REV+'/Models/'+name
  const item={id,label,title,source,license:'CC0-1.0',width}
  const url='https://raw.githubusercontent.com/'+REPO+'/'+REV+'/Models/'+name+'/glTF-Binary/'+name+'.glb'
  return [id,{item,bytes,hash,url,words:normalize([id,name,label,title,aliases].join(' '))}]
}))

export async function searchCatalog(query=''){
  if(typeof query!=='string')throw Error('모델 이름을 입력해 주세요.')
  const words=normalize(query).trim().split(' ').filter(Boolean)
  return [...registry.values()].filter(row=>words.every(w=>row.words.includes(w))).map(row=>({...row.item}))
}

export async function downloadCatalog(id){
  const row=registry.get(id)
  if(!row)throw Error('카탈로그에 없는 모델입니다.')
  const chunks=[]
  let bytes=0
  try{
    const res=await fetch(row.url,{
      redirect:'error', signal:AbortSignal.timeout(45000),
      headers:{'User-Agent':'Twin-Studio/0.2 (Khronos sample asset import)', 'Accept':'model/gltf-binary, application/octet-stream'}
    })
    if(!res.ok || !res.body)throw Error('HTTP')
    for await(const b of res.body){
      bytes+=b.length
      if(bytes>row.bytes)throw Error('length')
      chunks.push(b)
    }
  }catch{
    throw Error('Khronos 모델을 받지 못했습니다. 인터넷 연결과 GitHub 접속 상태를 확인해 주세요.')
  }
  const data=Buffer.concat(chunks)
  const hash=createHash('sha1').update('blob '+data.length+'\0').update(data).digest('hex')
  if(data.length!==row.bytes||hash!==row.hash||data.toString('ascii',0,4)!=='glTF'||
     data.readUInt32LE(4)!==2||data.readUInt32LE(8)!==data.length)
    throw Error('모델이 Khronos 원본과 일치하지 않아 가져오지 않았습니다.')
  return {data,item:{...row.item}}
}
