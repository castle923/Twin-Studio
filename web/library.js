import {loadAsset,previewModel} from './custom.js'
import {addItem,createEnvironment,OBJECT_LABELS,ENVIRONMENT_LABELS} from './planner.mjs'
export function library({$,dialog,api,esc,commit,getScene,select,icon,generate,switchTo}) {
 const envIcon={kitchen:'house',factory:'factory',warehouse:'warehouse',office:'building',camp:'tent',station:'train-front',city:'building',lobby:'lamp-ceiling',cafe:'coffee',custom:'box'}
 function environments(){
   dialog('공간 선택',`<div class="envGrid">${Object.entries(ENVIRONMENT_LABELS).map(([kind,label])=>`<button class="line" data-env="${kind}">${icon(envIcon[kind])}${label}</button>`).join('')}</div>
   <button class="primary group" id="createAI">${icon('sparkles')}원하는 공간 직접 설명하기</button>
   <p>공간을 바꾸면 현재 화면에 새 배치가 열립니다. Ctrl+Z로 이전 설계로 돌아갈 수 있습니다.</p>`)
   for(const b of document.querySelectorAll('[data-env]'))b.onclick=()=>{$('dialog').close();switchTo(createEnvironment(b.dataset.env))}
   $('createAI').onclick=()=>describe('space')
 }
 function describe(kind){
   const object=kind==='object'
   dialog(object?'3D 물체 만들기':'맞춤 공간 만들기',`<p>${object?'원하는 물체의 모양과 색을 설명하세요. 기본 도형을 조립해 편집 가능한 한 개의 모델을 만듭니다.':'공간 이름, 크기, 필요한 가구를 설명하세요. 이 PC의 Ollama가 배치 초안을 만듭니다.'}</p>
   <form id="describe"><input id="desc" class="entry" required maxlength="1200" placeholder="${object?'빨간 상자 위에 검은 손잡이가 달린 공구함':'그림과 조각상이 있는 현대 미술관'}"><button class="group primary">${icon('sparkles')}로컬 AI로 생성</button></form>`)
   $('desc').focus()
   $('describe').onsubmit=e=>{e.preventDefault();generate({scene:getScene(),text:$('desc').value.trim(),kind},'menu')}
 }
 function add(next){$('dialog').close();commit(next);select(next.objects.at(-1).id)}
 function objects(){
   dialog('오브젝트 추가',`<div class="row"><button class="line" id="aiObject">${icon('sparkles')}AI로 만들기</button><button class="line" id="online">${icon('download')}모델 검색</button></div>
   <button class="group line" id="upload">${icon('upload')}내 GLB 불러오기</button><input id="glb" type="file" hidden accept=".glb,model/gltf-binary">
   <p>단일 파일 GLB 2.0 · 32 MB 이하</p>
   <div class="envGrid stock">${Object.entries(OBJECT_LABELS).filter(([k])=>!['assembly','asset'].includes(k)).map(([type,label])=>`<button class="item" data-stock="${type}">${icon('plus')}${esc(label)}</button>`).join('')}</div>`)
   for(const b of document.querySelectorAll('[data-stock]'))b.onclick=()=>{
      try{add(addItem(getScene(),b.dataset.stock))}catch(e){failure(e)}
   }
   $('online').onclick=()=>catalog()
   $('aiObject').onclick=()=>describe('object')
   $('upload').onclick=()=>$('glb').click()
   $('glb').onchange=async e=>{
     const f=e.target.files[0];if(!f)return
     await fetchAsset('모델 불러오는 중',async()=>{
       if(f.size>32000000)throw Error('32MB 이하 모델을 선택하세요.')
       const r=await fetch('/api/upload',{method:'POST',headers:{'Content-Type':'model/gltf-binary'},body:f})
       const data=await r.json()
       if(!r.ok)throw Error(data.error)
       return {...data,label:f.name.replace(/\.glb$/i,'').slice(0,70)||'3D 모델'}
     })
   }
 }
 function failure(e){dialog('작업을 마치지 못했습니다','<p>'+esc(e.message)+'</p>')}
 async function catalog(q='',auto=false){
   dialog('온라인 모델 검색',`<form class="row" id="find"><input class="entry" id="query" maxlength="80" placeholder="의자, 화병, 랜턴…" value="${esc(q)}"><button class="primary">검색</button></form>
     <p>Khronos glTF Sample Assets에서 선정한 CC0 모델입니다. 목록은 로컬에서 검색하고 선택한 파일을 GitHub에서 받습니다.</p><div id="results"></div>`)
   $('find').onsubmit=e=>{e.preventDefault();catalog($('query').value)}
   const target=$('results')
   try{
     const rows=await api('catalog?q='+encodeURIComponent(q))
     if(!target.isConnected)return
     if(auto&&rows.length===1)return fetchAsset('온라인 모델 불러오는 중',()=>api('catalog',{id:rows[0].id}),true)
     target.innerHTML=rows.map(o=>`<button class="item" data-download="${esc(o.id)}">${icon('download')}${esc(o.label)}<span class="space"></span><small>${o.width} cm</small></button>`).join('')||'<p>일치하는 모델이 없습니다. 검색어를 지우고 전체 목록을 확인하세요.</p>'
     for(const b of target.querySelectorAll('button'))b.onclick=()=>fetchAsset('온라인 모델 불러오는 중',()=>api('catalog',{id:b.dataset.download}))
   }catch(e){if(target.isConnected)failure(e)}
 }
 async function fetchAsset(title,job,auto=false){
   dialog(title,`<p id="assetWait">로컬 모델 폴더에 GLB를 준비하고 있습니다…</p>`)
   const wait=$('assetWait'),cancel=new AbortController()
   const stop=()=>cancel.abort()
   $('dialog').addEventListener('close',stop)
   try{
     const meta=await job(cancel.signal)
     const model=await loadAsset(meta.assetId)
     if(!wait.isConnected||!$('dialog').open)return
     const {size}=model, initial=Math.max(1,Math.min(50000,meta.width||Math.round(size.x*100)))
     function dimensions(w){
       return {w,d:Math.max(.1,Math.round(w*size.z/size.x*10)/10),h:Math.max(.1,Math.round(w*size.y/size.x*10)/10),
          assetId:meta.assetId,label:meta.label,source:meta.source}
     }
     const placed=dims=>{
       const scene=getScene()
       const table=scene.objects.find(o=>['table','desk','counter','island'].includes(o.type)&&o.w>=dims.w&&o.d>=dims.d)
       if(meta.license&&table&&dims.w<=55){
         const top={...dims,x:table.x,y:table.y,z:table.z+table.h}
         if(!scene.objects.some(o=>o.z<top.z+top.h&&o.z+o.h>top.z&&Math.abs(top.x-o.x)<(o.w+top.w)/2&&Math.abs(top.y-o.y)<(o.d+top.d)/2))return addItem(scene,'asset',top)
       }
       return addItem(scene,'asset',dims)
     }
     if(auto)return add(placed(dimensions(initial)))
     const four=meta.source?.startsWith('Four views'),photo=four||meta.source?.startsWith('Depth Anything')
     dialog(meta.label,`<div id="modelPreview"></div>
       <p>드래그로 회전 · 휠로 확대${photo?' · 사진에 보이는 표면만 깊이를 추정했습니다.':meta.license?' · '+esc(meta.license):''}</p>
       <label>배치 너비 (cm)<input type="number" step="any" min="0.1" max="50000" id="modelWidth" value="${initial}"></label>
       <button class="group primary" id="place">현재 공간에 배치</button>
       ${photo?'<button class="group line" id="solo">새 공간에서 열기</button>':''}
       <a class="assetLink" download="${esc(meta.label)}.glb" href="/api/assets/${meta.assetId}">원본 GLB 다운로드</a>`)
     const cleanup=previewModel($('modelPreview'),model,meta.source)
     $('dialog').addEventListener('close',cleanup,{once:true})
     function place(alone){
       if(!$('modelWidth').reportValidity())return
       const dims=dimensions(+$('modelWidth').value)
       try{
         if(alone){
           const next=createEnvironment('custom',{width:Math.max(200,dims.w+20),depth:Math.max(200,dims.d+20),height:Math.max(210,dims.h+10)})
           next.name=meta.label;next.openRoof=true
           $('dialog').close();switchTo(addItem(next,'asset',dims),four?'walk':'orbit')
         }else add(placed(dims))
       }catch(e){failure(e)}
     }
     $('place').onclick=()=>place(false)
     if(photo)$('solo').onclick=()=>place(true)
   }catch(e){if(!cancel.signal.aborted&&$('dialog').open)failure(e)}
   finally{$('dialog').removeEventListener('close',stop)}
 }
 function reconstruct(image,width){
   fetchAsset('사진에서 3D 표면 추정 중',signal=>api('reconstruct',{...(Array.isArray(image)?{images:image}:{image}),width:width||660},signal))
 }
 return {environments,objects,catalog,describe,reconstruct}
}
