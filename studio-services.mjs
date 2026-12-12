import {spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdir,writeFile,readFile,access} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
const root=fileURLToPath(new URL('.',import.meta.url))
const folder=join(root,'assets')

export function validateBinary(data){
  if(data.length<32||data.length>32_000_000||data.toString('ascii',0,4)!=='glTF'||data.readUInt32LE(4)!==2||
    data.readUInt32LE(8)!==data.length||data.toString('ascii',16,20)!=='JSON')throw Error('32MB 이하 GLB 2.0 파일을 선택해 주세요.')
  const n=data.readUInt32LE(12)
  if(n>6_000_000||n+28>data.length||data.toString('ascii',24+n,28+n)!=='BIN\0')throw Error('모델 데이터가 없습니다.')
  const doc=JSON.parse(data.toString('utf8',20,n+20),(k,v)=>{
    if(['uri','__proto__','constructor','prototype'].includes(k))throw Error('외부 링크가 없는 단일 GLB만 지원합니다.')
    return v
  })
  const bytes=data.readUInt32LE(20+n),declared=doc.buffers?.[0]?.byteLength
  const invalidView=v=>v.buffer!==0||!Number.isInteger(v.byteLength)||v.byteLength<1||!Number.isInteger(v.byteOffset??0)||
    (v.byteOffset??0)<0||(v.byteOffset??0)+v.byteLength>declared
  if(n%4||bytes%4||bytes!==data.length-n-28||!Number.isInteger(declared)||declared<=0||declared>bytes||bytes-declared>3||
    doc.bufferViews?.some(invalidView)||doc.asset?.version!=='2.0'||doc.buffers?.length!==1||!doc.meshes?.length||
    (doc.nodes?.length||0)>12000||doc.accessors?.some(a=>a.count>8000000)||doc.images?.some(i=>!['image/png','image/jpeg','image/webp'].includes(i.mimeType)))
    throw Error('지원하는 GLB 메시와 내장 텍스처를 확인해 주세요.')
  return doc
}
export async function putAsset(data,meta={}){
  validateBinary(data)
  const assetId='model-'+createHash('sha256').update(data).digest('hex')
  await mkdir(folder,{recursive:true})
  const path=join(folder,assetId)
  async function once(ext,bytes){
    try{await writeFile(path+ext,bytes,{flag:'wx'})}catch(e){if(e.code!=='EEXIST')throw e}
  }
  await once('.glb',data)
  await once('.json',JSON.stringify({...meta,assetId},null,2))
  return {...meta,assetId}
}
export async function getAsset(id){
  if(!/^model-[a-f0-9]{64}$/.test(id))throw Error('3D 모델 ID가 올바르지 않습니다.')
  const data=await readFile(join(folder,id+'.glb'))
  validateBinary(data)
  return data
}
let estimating=false
export async function reconstruct({image,images,width=660},signal){
  if(estimating)throw Error('이전 사진을 처리 중입니다.')
  const four=images!=null
  const valid=x=>typeof x==='string'&&/^\/9j\/[A-Za-z0-9+/=]+$/.test(x)
  if((four?(!Array.isArray(images)||images.length!==4||!images.every(valid)):!valid(image))||!Number.isFinite(width)||width<50||width>50000)throw Error('사진과 기준 너비를 확인하세요.')
  const python=join(root,'.local','depth-env',process.platform==='win32'?'Scripts/python.exe':'bin/python')
  estimating=true
  try{
    try{await Promise.all([access(python),access(join(root,'.local/depth.onnx'))])}catch{throw Error('프로젝트에서 python scripts/install-depth.py 로 사진 모델을 설치해 주세요.')}
    const data=await new Promise((resolve,reject)=>{
      const proc=spawn(python,['-B',join(root,'scripts',four?'four_views.py':'reconstruct.py'),String(width)],{windowsHide:true,signal,timeout:90000})
      const chunks=[]
      proc.stdout.on('data',c=>chunks.push(c))
      proc.stderr.resume()
      proc.on('error',reject)
      proc.stdin.on('error',()=>{})
      proc.on('close',code=>code===0?resolve(Buffer.concat(chunks)):reject(Error('깊이 추정에 실패했습니다. 다른 사진 또는 로컬 모델 설치를 확인하세요.')))
      proc.stdin.end(four?JSON.stringify(images):Buffer.from(image,'base64'))
    })
    return await putAsset(data,{label:four?'4방향 사진 공간':'사진 복원 표면',width,source:four?'Four views · Depth Anything V2 Small':'Depth Anything V2 Small · 단일 사진 추정'})
  }finally{estimating=false}
}
export function makeTelemetry(clock=Date.now){
  const feeds=new Map()
  function current(){
    const now=clock()
    for(const [id,v] of feeds)if(now-v.time>300000)feeds.delete(id)
    return {now,devices:Object.fromEntries(feeds)}
  }
  function update(body){
    const changes=body?.devices??[body]
    if(!Array.isArray(changes)||changes.length<1||changes.length>320)throw Error('1~320개 장비 데이터를 전송하세요.')
    const patch=new Map()
    for(const item of changes){
      const {id,state,utilization,temperature}=item||{}
      if(typeof id!=='string'||!/^[A-Za-z0-9_-]{1,64}$/.test(id)||['__proto__','constructor','prototype'].includes(id)||
        !['idle','fault','running'].includes(state)||!Number.isFinite(utilization)||utilization<0||utilization>100||
        (temperature!=null&&(!Number.isFinite(temperature)||temperature< -273.15||temperature>5000)))throw Error('id, state, utilization, temperature 값을 확인하세요.')
      patch.set(id,{state,utilization,temperature:temperature??null,time:clock()})
    }
    current()
    if(new Set([...feeds.keys(),...patch.keys()]).size>1000)throw Error('데이터 채널이 가득 찼습니다.')
    for(const [k,v] of patch)feeds.set(k,v)
    return {accepted:patch.size}
  }
  return {current,update}
}
