import http from 'node:http'
import {readFile,writeFile,mkdir,rename} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {extname,join} from 'node:path'
import {suggest} from './studio-ai.mjs'
import {validateScene} from './web/planner.mjs'
import {planSvg} from './web/plan.mjs'
import {searchCatalog,downloadCatalog} from './catalog.mjs'
import {getAsset,putAsset,reconstruct,makeTelemetry} from './studio-services.mjs'
const feed=makeTelemetry()
const base=fileURLToPath(new URL('.',import.meta.url))
const port=Number(process.env.TWIN_PORT||47831)
const host='127.0.0.1:'+port
let generating=false
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.woff2':'font/woff2','.svg':'image/svg+xml','.jpg':'image/jpeg','.png':'image/png','.webp':'image/webp','.txt':'text/plain; charset=utf-8'}
const server=http.createServer(async(req,res)=>{
  const respond=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data))}
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Cache-Control','no-cache')
  res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'")
  if(req.headers.host!==host)return respond(403,{error:'로컬 접속만 지원합니다.'})
  const url=new URL(req.url,'http://'+host)
  try {
    if(req.method==='GET'){
      if(url.pathname==='/api/telemetry')return respond(200,feed.current())
      if(url.pathname==='/api/catalog')return respond(200,await searchCatalog((url.searchParams.get('q')||'').slice(0,150)))
      if(url.pathname.startsWith('/api/assets/')){
        const data=await getAsset(url.pathname.slice(12))
        res.writeHead(200,{'Content-Type':'model/gltf-binary'});res.end(data);return
      }
      if(url.pathname==='/api/health')return respond(200,{name:'twin-local',version:1,release:'0.2.0'})
      if(url.pathname==='/api/current'){
        let source
        try {source=await readFile(join(base,'scenes/current.json'),'utf8')}catch{source=await readFile(join(base,'scenes/kitchen.json'),'utf8')}
        return respond(200,validateScene(JSON.parse(source)))
      }
      const file=url.pathname==='/'?'index.html':url.pathname.slice(1)
      const type=types[extname(file)]
      if(!type||!/^[a-zA-Z0-9_./-]+$/.test(file)||file.includes('..'))return respond(404,{})
      const content=await readFile(join(base,'web',file))
      res.writeHead(200,{'Content-Type':type}); res.end(content);return
    }
    const bundle=url.pathname==='/api/package'
    const telemetry=url.pathname==='/api/telemetry', upload=url.pathname==='/api/upload'
    const localScript=telemetry&&req.headers.origin===undefined&&!req.headers['sec-fetch-site']
    const contentType=req.headers['content-type']||''
    if(req.method!=='POST'||(!localScript&&req.headers.origin!=='http://'+host)||
      !(bundle?contentType.startsWith('multipart/form-data;'):upload?contentType==='model/gltf-binary':contentType.split(';')[0]==='application/json'))return respond(403,{})
    const chunks=[];let length=0
    for await(const c of req){length+=c.length;if(length>(bundle?85_000_000:upload?32_000_000:telemetry?128000:8_000_000))return respond(413,{error:'파일이 너무 큽니다.'});chunks.push(c)}
    if(upload)return respond(200,await putAsset(Buffer.concat(chunks),{source:'로컬 GLB'}))
    if(bundle){
      const fields=await new Response(Buffer.concat(chunks),{headers:{'Content-Type':req.headers['content-type']}}).formData()
      const scene=validateScene(JSON.parse(fields.get('scene')))
      const data=String(fields.get('image')||'')
      const model=Buffer.from(await fields.get('model').arrayBuffer())
      if(model.length<20||model.toString('ascii',0,4)!=='glTF'||model.readUInt32LE(4)!==2||model.readUInt32LE(8)!==model.length) throw Error('GLB 형식을 확인해 주세요.')
      if(!/^\/9j\/[A-Za-z0-9+/=]+$/.test(data))throw Error('JPG 형식만 지원합니다.')
      const image=Buffer.from(data,'base64')
      if(image.length<1000||image.at(-2)!==255||image.at(-1)!==217)throw Error('이미지 변환에 실패했습니다.')
      const folder=new Date().toISOString().replace(/[:.]/g,'-')+'-'+crypto.randomUUID().slice(0,5)
      const dest=join(base,'exports',folder)
      await mkdir(dest,{recursive:true})
      await Promise.all([
        writeFile(join(dest,'room.glb'),model,{flag:'wx'}),
        writeFile(join(dest,'view.jpg'),image,{flag:'wx'}),
        writeFile(join(dest,'plan.svg'),planSvg(scene,null,false),{flag:'wx'}),
        writeFile(join(dest,'scene.json'),JSON.stringify(scene,null,2),{flag:'wx'})
      ])
      return respond(200,{folder})
    }
    const payload=JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if(telemetry)return respond(200,feed.update(payload))
    if(url.pathname==='/api/reconstruct'){
      const controller=new AbortController()
      res.on('close',()=>{if(!res.writableEnded)controller.abort()})
      return respond(200,await reconstruct(payload,controller.signal))
    }
    if(url.pathname==='/api/catalog'){
      const {item,data}=await downloadCatalog(payload.id)
      return respond(200,await putAsset(data,item))
    }
    if(url.pathname==='/api/save'){
      const text=JSON.stringify(validateScene(payload),null,2)
      if(Buffer.byteLength(text)>8_000_000)throw Error('설계 파일이 너무 큽니다.')
      const dest=join(base,'scenes')
      await mkdir(dest,{recursive:true})
      const backup=join(dest,'saved-'+Date.now()+'-'+crypto.randomUUID().slice(0,6)+'.json')
      await writeFile(backup,text,{flag:'wx'})
      const temp=backup+'.tmp'
      await writeFile(temp,text,{flag:'wx'})
      await rename(temp,join(dest,'current.json'))
      return respond(200,{ok:true,backup:backup.split('saved-').at(-1)})
    }
    if(url.pathname==='/api/suggest'){
      if(generating)return respond(409,{error:'로컬 AI가 기존 요청을 처리 중입니다.'})
      generating=true
      const controller=new AbortController()
      res.on('close',()=>{if(!res.writableEnded)controller.abort()})
      try {return respond(200,await suggest(payload, controller.signal))}finally{generating=false}
    }
    return respond(404,{})
  }catch(e){if(!res.destroyed)respond(e.code==='ENOENT'?404:400,{error:e.message==='fetch failed'?'로컬 Ollama 연결을 확인해 주세요.':e.code?'파일을 열거나 저장할 수 없습니다.':e.message})}
})
server.listen(port,'127.0.0.1',()=>console.log('Twin Studio  http://'+host))
