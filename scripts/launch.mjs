import {spawn} from 'node:child_process'
const url='http://127.0.0.1:47831/'
const running=async()=>{
 try{
  const r=await fetch(url+'api/health',{signal:AbortSignal.timeout(1200)})
  const data=await r.json()
  return data?.name==='twin-local' && data.version===1
 }catch{return false}
}
if(!await running()){
  delete process.env.TWIN_PORT
  await import('../server.mjs')
  if(!await running())throw Error('Twin Studio를 시작하지 못했습니다. 47831 포트를 확인해 주세요.')
  console.log('이 창을 닫으면 로컬 편집기가 종료됩니다. 저장 후 종료하세요.')
}
if(!process.argv.includes('--no-open')){
 const launcher=spawn('rundll32.exe',['url.dll,FileProtocolHandler',url],{windowsHide:true,stdio:'ignore'})
 launcher.on('error',()=>console.log('브라우저에서 '+url+' 를 여세요.'))
 launcher.unref()
}
