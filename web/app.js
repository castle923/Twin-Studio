import {exhibit} from './exhibition.mjs'
import * as T from 'three'
import icons from './vendor/icons.js'
import {library} from './library.js'
import {controller} from './live.js'
import {placeAssembly,shapedObject} from './object-design.mjs'
import {preloadScene,previewModel,customObject} from './custom.js'
import {createEnvironment,detectEnvironment,ENVIRONMENT_LABELS,applyPrompt,createScene,editObject,validateScene,warnings} from './planner.mjs'
import {planSvg,bindPlan} from './plan.mjs'
const $=id=>document.getElementById(id)
const esc=value=>String(value).replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]))
function icon(name) {
 return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${(icons[name]||icons.box).map(([tag,attrs])=>`<${tag} ${Object.entries(attrs).map(([k,v])=>`${k}="${esc(v)}"`).join(' ')}/>`).join('')}</svg>`
}
for(const el of document.querySelectorAll('[data-i]')) el.outerHTML=icon(el.dataset.i)
const objects={table:'table-2',chair:'armchair',cabinet:'panel-top',fridge:'refrigerator',window:'blinds',door:'door-open',plant:'tree-pine',pendant:'lamp-ceiling',sofa:'armchair',cooktop:'cooking-pot',island:'box',sink:'glass-water'}
const labels={wood:{walnut:'월넛',oak:'오크',white:'화이트'},floor:{oak:'오크 마루',stone:'스톤 타일'},light:{day:'자연광',warm:'온백색',night:'야간'}}
let scene=createScene(), selected=null, tab='style', view='orbit', saved='', room, toastTimer, ai=false, busy=false, measuring=false
const past=[],future=[]
const live=controller({getScene:()=>scene,getRoom:()=>room,icon,esc,dialog,refresh:()=>{sidebar();quick()}})
const lib=library({$,dialog,api,esc,commit,getScene:()=>scene,select:id=>{select(id);if(view==='orbit')room?.focus?.(id)},icon,generate,switchTo})
const kind=()=>scene.environment||'kitchen'
$('spaces').onclick=()=>lib.environments()
$('insert').onclick=()=>lib.objects()
$('top').onclick=()=>{mode('orbit');room?.top()}
$('backdropOff').onclick=()=>{room?.setBackdrop(null);$('backdropOff').hidden=true}
function switchTo(next,initial='orbit'){
  selected=null;tab='style'
  commit(next)
  if(room){mode(initial);room.reset()}
  live.change({running:false,live:false,showStatus:false})
  sidebar()
}
function toast(text,ms=3200){
  clearTimeout(toastTimer);$('toast').textContent=text;$('toast').hidden=false
  toastTimer=setTimeout(()=>$('toast').hidden=true,ms)
}
function dialog(title,content){
  $('title').textContent=title;$('dialogContent').innerHTML=content
  if(!$('dialog').open)$('dialog').showModal()
}
$('close').onclick=()=>$('dialog').close()
$('dialog').onclick=e=>{if(e.target===$('dialog')&& !e.target.matches(':hover'))$('dialog').close()}
async function api(path,body,signal) {
 const res=await fetch('/api/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal}:{cache:'no-store'})
 const data=await res.json()
    if(!res.ok) throw Error(data.error||'요청을 처리할 수 없습니다.')
 return data
}
const current=()=>scene.objects.find(o=>o.id===selected)
const active=(ok)=>ok?' class="on" aria-pressed="true"':' aria-pressed="false"'
function numeric(key,label,value,min=-100000,max=100000){
 return `<label>${label}<input type="number" step="any" min="${min}" max="${max}" data-key="${key}" value="${Number(value.toFixed(2))}"></label>`
}
function group(key,kind){
 return `<div class="${kind}">${Object.entries(labels[key]).map(([value,label])=>{
 const hit=scene.style[key]===value
 return `<button data-style="${key}" data-value="${value}"${active(hit)}>${key==='light'?icon(({day:'sun',warm:'sunset',night:'moon'})[value]):`<span class="sample ${value}">${hit?icon('check'):''}</span>`}${label}</button>`
 }).join('')}</div>`
}
function sidebar(){
 document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('on',b.dataset.tab===tab))
 const {room:r,objects:all}=scene
 const o=current()
 const count=all.filter(obj=>obj.type==='chair').length
 const size=(r.width*r.depth/10000).toFixed(2)
 if(tab==='sim'){$('side').innerHTML=live.html();live.draw();return}
 if(tab==='style'){
 $('side').innerHTML=`<article><h3>${icon('ruler')}공간 크기<small>${size} m²</small></h3>
 <div class="numGrid">${numeric('width','가로 (cm)',r.width,200,50000)}${numeric('depth','세로 (cm)',r.depth,200,50000)}${numeric('height','층고 (cm)',r.height,210,kind()==='kitchen'?600:40000)}</div></article>
 <article><h3>${icon('swatch-book')}마감재</h3><h4>가구 및 수납장</h4>${group('wood','swatches')}<h4>바닥</h4>${group('floor','swatches')}</article>
 <article><h3>${icon('sun')}조명 분위기</h3>${group('light','choices tall')}</article>
 ${kind()!=='kitchen'?`<article><h3>${icon('layers')}${ENVIRONMENT_LABELS[kind()]}<small>${all.length}개</small></h3>
 <div class="row"><button class="line" data-action="roof">${scene.openRoof?'천장 복원':'천장 열기'}</button><button class="line" data-action="add">${icon('plus')}추가</button></div>
 ${live.hasMotion()?`<button data-play="running" class="primary group">${icon(live.state.running?'circle-pause':'circle-play')}${live.state.running?'일시 정지':'동작 시작'}</button>`:''}</article>`:`<article><h3>${icon('armchair')}식탁 구성<small>${count} SEATS</small></h3>
 <div class="choices">${[2,4,6,8].map(n=>`<button data-prompt="${n}인용 식탁으로 변경"${active(n===count)}>${n}인</button>`).join('')}</div></article>`}`
 }else{
 const open=['door','window'].includes(o?.type)
 $('side').innerHTML=(o?`<article><h3>${icon(objects[o.type])}${esc(o.label)} <small>cm</small></h3>
 <div class="numGrid">${numeric('x','가로 위치',o.x)}${numeric('y','세로 위치',o.y)}${numeric('z','띄움',o.z)}</div>
 <h4>크기 · ${esc(o.id)}</h4><div class="numGrid">${numeric('w','너비',o.w,.1,50000)}${numeric('d','깊이',o.d,.1,50000)}${numeric('h','높이',o.h,.1,50000)}</div>
 <div class="row" style="margin-top:15px"><button class="line" data-action="turn"${open?' disabled':''}>${icon('rotate-cw')} ${o.rot}°</button><button class="line" data-action="remove">${icon('minus')}제거</button></div></article>`:'')+
 `<article class="list"><h3>배치된 오브젝트<small>${all.length}</small></h3>
 <button class="line wide" data-action="add">${icon('plus')}오브젝트 추가</button>${all.map(a=>`<button class="item ${selected===a.id?'on':''}" data-id="${a.id}">${icon(objects[a.type])}<span style="overflow:hidden;text-overflow:ellipsis">${esc(a.label)}</span><span class="space"></span><small>${Math.round(a.w)} × ${Math.round(a.d)}</small></button>`).join('')}
</article>`
 }
}
function reflect(){
 $('undo').disabled=!past.length;$('redo').disabled=!future.length
 $('name').textContent=scene.name;$('dirty').hidden=saved===JSON.stringify(scene)
 $('status').textContent=$('dirty').hidden?'로컬에 저장됨':'저장하지 않은 변경 사항'
 $('stat').textContent=`${(scene.room.width*scene.room.depth/10000).toFixed(2)} m²　 ·　${scene.objects.length}개 오브젝트`
}
function drawPlan(){
 $('minimap').innerHTML=planSvg(scene,selected,true)
 $('plan').innerHTML=planSvg(scene,selected,false)
}
function quick(){
 const lit=scene.style.light==='night',run=live.state.running
 const prompts=kind()==='kitchen'?[['factory','자동차 공장','자동차 생산공장을 만들어줘'],['warehouse','물류 창고','대형 물류창고를 만들어줘'],['building','사무실','서울 강남에 있는 고급 사무실'],['tent','캠핑장','숲속에 있는 캠핑장']]:
 [live.hasMotion()?[run?'circle-pause':'circle-play',run?'일시 정지':'동작 시작',run?'시뮬레이션 정지':'시뮬레이션 시작']:['house','주방으로','주방으로 변경'],
 ...(['factory','warehouse'].includes(kind())?[[ 'activity',live.state.showStatus?'가동률 숨기기':'가동률 표시',live.state.showStatus?'가동률 숨겨':'설비별 가동률 표시']]:[]),
 ['panel-top-open','위에서 보기','천장을 제거하고 위에서 볼 수 있게 해줘'],[lit?'sun':'moon',lit?'자연광':'야간 조명',lit?'자연광':'야간 조명']]
 $('quick').innerHTML=prompts.map(([symbol,label,text])=>`<button data-prompt="${esc(text)}">${icon(symbol)}${label}</button>`).join('')
}
function redraw(){
 if(!current())selected=null
 const issues=warnings(scene)
 $('warnings').hidden=!issues.length
 $('warnings').innerHTML=icon('info')+' 배치 확인 '+issues.length+'건'
 $('warnings').onclick=()=>dialog('배치 확인',issues.map(t=>`<p>${esc(t)}</p>`).join(''))
 quick();sidebar();reflect();drawPlan();room?.setScene(scene);room?.select(selected);live.draw()
}
function commit(next){
 if(measuring)return
 validateScene(next)
 if(JSON.stringify(next)===JSON.stringify(scene))return
 past.push(scene); if(past.length>65)past.shift()
 future.length=0
 const changed=kind()!==(next.environment||'kitchen')
 if(changed){selected=null;tab='style';Object.assign(live.state,{running:false,showStatus:false,live:false})}
 scene=next;redraw()
}
function travel(from,to){
 if(from.length&&!measuring){to.push(scene);scene=from.pop();redraw();if(!live.hasMotion()&&live.state.running)live.change({running:false})}
}
$('undo').onclick=()=>travel(past,future)
$('redo').onclick=()=>travel(future,past)
function select(id){
 if(measuring)return
 selected=id
 if(id)tab='items'
 sidebar();drawPlan();room?.select(id)
 $('side').scrollTop=0
}
bindPlan($('plan'),{onSelect:select,onCommit:commit,getScene:()=>scene})
function mode(next){
 if(measuring)return
 if(next!=='plan'&&!room){toast('3D 초기화를 기다려 주세요.');return}
 view=next
 const isPlan=next==='plan'
 $('top').hidden=isPlan;$('room').hidden=isPlan;$('plan').hidden=!isPlan;$('minimap').hidden=isPlan;$('resetView').hidden=isPlan;$('indicator').hidden=isPlan
 if(!isPlan){room.setMode(next);room.resize()}
 document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('on',b.dataset.view===view))
 $('guide').innerHTML=icon(isPlan?'move':next==='orbit'?'orbit':'footprints')+({plan:'물체를 드래그해 이동 · 치수 단위 mm',orbit:'드래그로 회전  ·  휠로 확대',walk:'WASD 이동  ·  드래그로 시선 조절'})[view]
}
$('minimap').onclick=()=>mode('plan')
$('resetView').onclick=()=>room?.reset()
$('expand').onclick=()=>{
 const full=document.body.classList.toggle('full')
 $('expand').innerHTML=icon(full?'minimize':'maximize')
 $('expand').title=full?'편집 화면으로 돌아가기':'작업 화면 확대 (F)'
 requestAnimationFrame(()=>room?.resize())
}
function promptChange(text){
 const result=applyPrompt(scene,text)
 if(result.changed){commit(result.scene);return true}
 toast(result.message);return false
}
function handleError(e){toast(e.message,5600)}
$('side').onchange=e=>{
 const el=e.target,key=el.dataset.key
 if(!key)return
 try{
 if(!el.value||!el.checkValidity())throw Error('입력 범위를 확인해 주세요.')
 if(tab==='style')promptChange(({width:'가로',depth:'세로',height:'층고'})[key]+' '+el.value+'cm')
 else commit(editObject(scene,selected,{[key]:Number(el.value)}))
 }catch(e){handleError(e);sidebar()}
}
document.addEventListener('click',e=>{
 const button=e.target.closest('button')
 if(!button||button.disabled||measuring)return
 const d=button.dataset,o=current()
 try{
 if(d.play||d.speed)live.action(d)
 if(d.action==='roof')commit({...scene,openRoof:!scene.openRoof})
 if(d.tab){tab=d.tab;if(tab!=='items'){selected=null;room?.select(null);drawPlan()}sidebar();$('side').scrollTop=0}
 if(d.view)mode(d.view)
 if(d.style){
 const s=structuredClone(scene);s.style[d.style]=d.value
 if(d.style==='wood'&&scene.name===labels.wood[scene.style.wood]+' 다이닝 키친')s.name=labels.wood[d.value]+' 다이닝 키친'
 commit(s)
 }
 if(d.prompt){$('dialog').close();execute(d.prompt,false)}
 if(d.id){select(d.id);if(view==='orbit')room?.focus?.(d.id)}
 if(d.action==='turn'&&o)commit(editObject(scene,selected,{rot:(o.rot+90)%360}))
 if(d.action==='remove'&&o){
 const group=kind()!=='kitchen'?[]:o.type==='table'?['table','chair','pendant']:o.type==='cabinet'?['cabinet','sink','cooktop']:[]
 const next=structuredClone(scene)
 next.objects=next.objects.filter(k=>k.id!==o.id&&!group.includes(k.type))
 commit(next);toast('제거했습니다. Ctrl+Z로 되돌릴 수 있습니다.')
 }
 if(d.action==='add')lib.objects()
 }catch(error){handleError(error)}
})
$('rename').onclick=()=>{
 dialog('프로젝트 이름',`<input class="entry" id="newName" maxlength="64" value="${esc(scene.name)}"><button id="confirmName" class="primary group">이름 변경</button>`)
 $('newName').select()
 $('confirmName').onclick=()=>{const name=$('newName').value.trim();if(name){commit({...scene,name});$('dialog').close()}}
 $('newName').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)$('confirmName').click()}
}
async function save(){
 const snapshot=scene
 try{await api('save',snapshot);saved=JSON.stringify(snapshot);reflect();toast('프로젝트와 언리얼용 설계 파일을 저장했습니다.');return true}
 catch(e){handleError(e);return false}
}
$('save').onclick=save
$('open').onclick=()=>$('projectFile').click()
$('projectFile').onchange=async e=>{
 const file=e.target.files[0];if(!file)return
 try{
 if(file.size>8000000)throw Error('설계 파일이 너무 큽니다.')
 const next=validateScene(JSON.parse((await file.text()).replace(/^\uFEFF/,'')))
 const missing=await preloadScene(next);switchTo(next);toast(missing.length?'모델 파일 '+missing.length+'개가 없어 윤곽으로 표시합니다.':'설계 파일을 열었습니다.')
 }catch{toast('올바른 Twin Studio JSON 설계 파일을 선택해 주세요.')}
 e.target.value=''
}
function download(content,type,ext){
 const a=document.createElement('a'),blob=new Blob([content],{type})
 a.href=URL.createObjectURL(blob);a.download=scene.name+'.'+ext;a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),3000)
}
$('export').onclick=()=>{
 dialog('내보내기',`<button class="group line" id="json">${icon('file-down')} 설계 파일 다운로드 · JSON</button>
 <button class="group line" id="svg">${icon('scan')} 평면도 다운로드 · SVG</button>
 <button class="group line" id="shot" ${view==='plan'||!room?'disabled':''}>${icon('camera')} 현재 3D 화면 저장 · JPG</button>
 <button class="group line" id="bundle" ${view==='plan'||!room?'disabled':''}>${icon('folder')} 3D 모델과 설계 저장 · GLB, JPG, SVG, JSON</button>
 <button class="group primary" id="ue">${icon('box')} 언리얼용 설계 저장</button>
 <p>현재 설계를 <code>scenes/current.json</code>으로 저장하고 이전 저장본을 보관합니다. Unreal Engine 설치 후 프로젝트 폴더의 <b>Unreal-Open.cmd</b>를 실행하면 3D 레벨을 만들 수 있습니다.</p>`)
 $('json').onclick=()=>download(JSON.stringify(scene,null,2),'application/json','json')
 $('svg').onclick=()=>download(planSvg(scene,null,false),'image/svg+xml','svg')
 $('shot').onclick=()=>{const a=document.createElement('a');a.href=room.capture();a.download=scene.name+'.jpg';a.click()}
 $('bundle').onclick=async()=>{
   try{
     const trigger=$('bundle')
     trigger.disabled=true
     trigger.textContent='3D 모델을 만드는 중입니다…'
     const body=new FormData()
     body.append('scene',JSON.stringify(scene))
     body.append('image',room.capture(true).split(',')[1])
     body.append('model',new Blob([await room.model()],{type:'model/gltf-binary'}),'room.glb')
     const post=await fetch('/api/package',{method:'POST',body})
     const r=await post.json()
     if(!post.ok)throw Error(r.error||'파일 저장에 실패했습니다.')
     dialog('내보내기 완료','<p>3D 모델과 FHD 이미지, 도면, 설계 파일을 저장했습니다.</p><code>exports/'+esc(r.folder)+'</code>')
   }catch(e){dialog('내보내기 실패','<p>'+esc(e.message)+'</p>')}
 }
 $('ue').onclick=async()=>{if(await save())$('dialog').close()}
}
$('ai').onclick=()=>{
 ai=!ai;$('ai').setAttribute('aria-pressed',String(ai))
 toast(ai?'로컬 AI · 낯선 공간도 설명할 수 있습니다. 물체는 “3D 물체 생성”으로 시작하세요.':'빠른 명령 모드 · 한국어 규칙으로 편집합니다.')
}
async function generate(payload,origin){
 if(busy)return
 if(payload.kind==='object'){
   const known=shapedObject(scene,payload.text)
   if(known)return presentDraft(known,payload,origin)
 }
 busy=true
 const controller=new AbortController()
 dialog('로컬 AI 분석 중',`<p>${payload.image?'사진 속 마감과 가구를 살펴보고 있습니다.':'한국어 요청을 설계 항목으로 변환하고 있습니다.'}</p><p>이 PC의 Ollama를 사용합니다. 처음 모델을 불러올 때 시간이 걸릴 수 있습니다.</p>`)
 const dlg=$('dialog'),cancel=()=>controller.abort()
 dlg.addEventListener('close',cancel)
 try{
 const result=await api('suggest',payload,controller.signal)
 if(!dlg.open||controller.signal.aborted)return
 presentDraft(result,payload,origin)
 }catch(e){if(!controller.signal.aborted)dialog('AI 분석을 마치지 못했습니다',`<p>${esc(e.message)}</p><p>로컬 Ollama가 실행 중인지 확인해 주세요. 공간 선택과 기본 편집 명령은 AI 없이도 사용할 수 있습니다.</p>`)}
 finally{dlg.removeEventListener('close',cancel);busy=false}
}
function presentDraft(result,payload,origin){
 if(payload.kind==='space'&&!payload.image){
   const next=exhibit(result.scene,payload.text)
   if(next!==result.scene){
     result.scene=next
     result.summary=next.name+' · '+next.objects.length+'개 오브젝트 · 전시용 조립 모델 포함'
   }
 }
 const object=payload.kind==='object'
 const item=object?result.scene.objects.at(-1):null
 const message=payload.kind==='space'?(payload.image?'사진에서 추정한 공간과 마감, 주요 물체 수를 표준 배치에 반영합니다. 실측 위치와 다를 수 있습니다.':'새 공간으로 바뀝니다. 추정한 크기와 배치를 확인하세요.'):object?'모델을 돌려 보고 크기를 조정하세요. 입력 단위는 cm입니다.':payload.image?'사진의 마감과 좌석을 표준 주방 배치에 적용합니다.':'Ctrl+Z로 이전 설계로 돌아갈 수 있습니다.'
 const fields=object?`<div id="modelPreview"></div><div class="numGrid">${numeric('w','너비',item.w,.1,50000)}${numeric('d','깊이',item.d,.1,50000)}${numeric('h','높이',item.h,.1,50000)}</div>`:`<div class="draftPlan">${planSvg(result.scene,null,true)}</div>`
 const issues=object?[]:warnings(result.scene)
 dialog('설계 제안',`<p>${esc(object?(item.label+' · '+item.parts.length+'개 부품 · '+(result.model?'로컬 AI':'규격형')):result.summary)}</p>${fields}<p>${esc(message)}</p>
 <p id="draftWarning">${issues.length?'배치 확인 '+issues.length+'건 · '+esc(issues[0]):''}</p><button id="applyDraft" class="primary group">초안 적용</button>`)
 if(object){
   const group=customObject(item)
   const size=new T.Vector3(item.w,item.h,item.d);group.position.y=-item.h/2
   const clean=previewModel($('modelPreview'),{scene:group,size})
   $('dialog').addEventListener('close',()=>{clean();group.traverse(n=>{n.geometry?.dispose();n.material?.dispose()})},{once:true})
 }
 $('applyDraft').onclick=()=>{
   try{
     let draft=result.scene
     if(object){
       for(const input of $('dialogContent').querySelectorAll('input[data-key]')){
         if(!input.reportValidity()||!input.value)return
         item[input.dataset.key]=Number(input.value)
       }
       draft=placeAssembly(scene,item)
     }
     validateScene(draft)
     if(payload.kind==='space'||payload.image)switchTo(draft)
     else commit(draft)
     if(object){select(scene.objects.at(-1).id);if(view==='orbit')room?.focus?.(selected)}
     $('dialog').close();if(origin==='command')$('prompt').value=''
   }catch(e){$('draftWarning').textContent=e.message}
 }
}
function execute(text,fromInput=true){
 if(!text||busy||measuring)return
 const reset=()=>{if(fromInput)$('prompt').value=''}
 try{
   const search=text.match(/^(?:웹|온라인|인터넷|모델\s*검색)(?:에서)?\s*[:：]?\s*(.*)/i)
   if(search){
     const term=search[1].replace(/(?:을|를)?\s*(?:검색|다운로드|찾아|받아|배치|가져|추가).*$/,'').trim()
     lib.catalog(term,/배치|추가/.test(text));reset();return
   }
   const item=text.match(/^(?:AI\s*)?(?:3D\s*)?(?:물체|오브젝트|모델|모형)\s*(?:생성|만들기)\s*[:：]?\s*(.*)/i)
   const space=text.match(/^(?:AI\s*공간|맞춤\s*공간|공간\s*생성)\s*[:：]?\s*(.*)/i)
   if(item||space){
     const kind=item?'object':'space',description=(item||space)[1]
     if(!description)lib.describe(kind)
     else generate({scene,text:description,kind},'command')
     return
   }
   const sim=live.parse(text),top=/위에서|탑뷰|상단\s*시점|조감도/.test(text)
   const env=detectEnvironment(text)
   const motionOnly=sim&&!/만들|생성|배치|추가|확장|창고|공장|캠핑|역사|도시|사무실|카페|주방|천장|지붕/.test(text)
   const result=motionOnly?{}:applyPrompt(scene,text)
   if(result.changed)commit(result.scene)
   if(top){if(!scene.openRoof)commit({...scene,openRoof:true});mode('orbit');room?.top()}
   if(sim){
     tab='sim';live.change(sim)
     if(!live.hasMotion())toast('현재 공간에 움직이는 설비가 없습니다. 공장이나 물류 창고를 열어 보세요.')
   }
   if(sim||top||result.changed){reset();return}
   const novel=/만들|생성|꾸며|설계|공간|환경|배치|미술관|서재|갤러리|도서관|체육관|호텔|학교|병원|연구실|헬스장|정원|식당|놀이공원|정비소|공연장|박물관/.test(text)&&!env&&!/이동|추가|제거|회전|변경/.test(text)
   if(result.message&&!result.message.includes('변경된 항목이 없')){toast(result.message,5200);return}
   if(novel||ai){
     const route=/물체|모델|모형|오브젝트|3d|만들어.*추가/i.test(text)?'object':novel||kind()!=='kitchen'?'space':undefined
     generate({scene,text,kind:route},'command');return
   }
   toast(result.message||'다른 표현으로 시도해 주세요.')
 }catch(e){handleError(e)}
}
$('command').onsubmit=e=>{e.preventDefault();execute($('prompt').value.trim())}
$('photo').onclick=()=>{
 dialog('사진으로 3D 만들기',`<p>이 PC에서만 분석합니다. 사진 한 장에서 보이는 표면의 상대 깊이를 추정합니다. 가려진 부분과 실제 구조는 복원할 수 없습니다.</p>
 <input type="file" id="source" hidden accept="image/jpeg,image/png,image/webp">
 <div class="row"><button id="pick" class="line">${icon('image-plus')} 사진 선택</button>
 <button id="snap" class="line" ${view==='plan'||!room?'disabled':''}>${icon('camera')}현재 화면 사용</button></div>
 <img id="preview" hidden alt="분석할 사진">
 <label style="margin-top:18px">전체 너비 (cm, 선택)<input id="width" type="number" min="50" max="50000" placeholder="기본값 660"></label>
 <button class="primary group" id="surface" disabled>${icon('box')}사진에서 3D 표면 만들기</button>
 <p>표면을 만들면 사진이 포함된 GLB가 프로젝트의 assets 폴더에 저장됩니다.</p>
 <button class="line group" id="multiPhoto">${icon('orbit')}앞 · 오른쪽 · 뒤 · 왼쪽 사진 4장으로 만들기</button>
 <button class="line group" id="analyzeRoom" disabled>${icon('sparkles')}사진 속 공간을 편집 가능한 초안으로</button>
 <button class="line group" id="analyze" disabled>${icon('house')}주방 마감과 좌석 분석</button>
 <button class="line group" id="overlay" disabled>${icon('layers')}현재 화면에 사진 겹쳐 보기</button>`)
 $('multiPhoto').onclick=fourPhotos
 $('pick').onclick=()=>$('source').click()
 async function prepare(src){
 const img=new Image();img.src=src
 try{
 await img.decode()
 const canvas=document.createElement('canvas')
 const factor=Math.min(1,900/Math.max(img.naturalWidth,img.naturalHeight))
 canvas.width=Math.round(img.naturalWidth*factor);canvas.height=Math.round(img.naturalHeight*factor)
 canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height)
 $('preview').src=canvas.toDataURL('image/jpeg',.86);$('preview').hidden=false;for(const id of ['surface','analyze','analyzeRoom','overlay'])$(id).disabled=false
 }catch{dialog('사진을 읽을 수 없습니다','<p>JPG, PNG 또는 WebP 파일을 선택해 주세요.</p>')}
 finally{if(src.startsWith('blob:'))URL.revokeObjectURL(src)}
 }
 $('source').onchange=e=>{const file=e.target.files[0];if(file)prepare(URL.createObjectURL(file))}
 $('snap').onclick=()=>prepare(room.capture())
 $('surface').onclick=()=>{
   if($('width').reportValidity())lib.reconstruct($('preview').src.split(',')[1],Number($('width').value))
 }
 $('analyzeRoom').onclick=()=>$('width').reportValidity()&&generate({scene,image:$('preview').src.split(',')[1],kind:'space',width:Number($('width').value)},'photo')
 $('overlay').onclick=()=>{
   if(!room)return
   mode('orbit');room.setBackdrop($('preview').src);$('backdropOff').hidden=false;$('dialog').close()
 }
 $('analyze').onclick=()=>{
 if(!$('width').reportValidity())return
 const image=$('preview').src.split(',')[1],width=Number($('width').value)
 generate({scene,image,width},'photo')
 }
}
function fourPhotos(){
 const labels=['앞','오른쪽','뒤','왼쪽'],images=[]
 dialog('4방향 사진 연결',`<p>같은 위치에서 카메라를 수평으로 잡고 90°씩 돌려 찍은 사진을 순서대로 선택하세요. 가로 화각 90°를 가정합니다. 시야 밖의 바닥과 천장은 비어 있고 이음새가 어긋날 수 있습니다.</p>
 <div class="envGrid">${labels.map((label,i)=>`<label class="photoSlot">${label}<input type="file" accept="image/jpeg,image/png,image/webp" data-slot="${i}"><img hidden alt="${label} 미리보기"></label>`).join('')}</div>
 <button class="line group" id="fourSnap" ${room&&view!=='plan'?'':'disabled'}>현재 3D 공간에서 4방향 촬영</button>
 <p id="fourHint">연결한 표면과 사진이 포함된 GLB를 로컬 assets 폴더에 저장합니다.</p>
 <label>공간 전체 너비 (cm)<input id="span" type="number" min="200" max="49000" value="660"></label>
 <button class="group primary" id="combine" disabled>4방향 공간 만들기</button>`)
 const combine=$('combine')
 $('fourSnap').onclick=()=>{
   try{
     const frames=room.captureViews()
     for(const file of document.querySelectorAll('[data-slot]')){
       const i=Number(file.dataset.slot),img=file.nextElementSibling
       file.value='';images[i]=frames[i]
       img.src='data:image/jpeg;base64,'+frames[i];img.hidden=false
     }
     $('span').value=scene.room.width
     combine.disabled=false
   }catch(e){$('fourHint').textContent=e.message}
 }
 for(const file of document.querySelectorAll('[data-slot]'))file.onchange=async()=>{
   const index=Number(file.dataset.slot),f=file.files[0]
   if(!f)return
   const img=file.nextElementSibling,url=URL.createObjectURL(f)
   combine.disabled=true;img.src=url
   try{
     await img.decode()
     const canvas=document.createElement('canvas'),scale=Math.min(1,960/Math.max(img.naturalWidth,img.naturalHeight))
     canvas.width=Math.round(img.naturalWidth*scale);canvas.height=Math.round(img.naturalHeight*scale)
     canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height)
     images[index]=canvas.toDataURL('image/jpeg',.89).split(',')[1]
     img.hidden=false
     combine.disabled=images.filter(Boolean).length!==4
   }catch{images[index]=null;$('fourHint').textContent='사진을 다시 선택해 주세요.'}
   finally{URL.revokeObjectURL(url)}
 }
 combine.onclick=()=>{if($('span').reportValidity())lib.reconstruct(images,Number($('span').value))}
}
function benchmarkInfo(result){
 const show=result?`<div class="score">${result.avg.toFixed(1)} <small>평균 FPS</small></div>
 <div class="row metric">1% low<b>${result.low1.toFixed(1)} FPS</b></div>
 <div class="row metric">렌더링 해상도<b>${result.width} × ${result.height}</b></div>
 <div class="row metric">프레임 수 / 시간<b>${result.frames} / ${result.duration.toFixed(2)} s</b></div>`:''
 dialog('3D 미리보기 성능 측정',show+`<p>이 화면은 <b>WebGL</b>로 렌더링합니다. 1초 예열 후 8초간 카메라를 움직여 FHD 프레임 간격을 기록합니다. 화면 주사율과 브라우저의 영향을 받습니다.</p>
 <button id="runBench" class="group primary" ${!room||busy?'disabled':''}>${icon('gauge')} ${result?'다시 측정':'FHD 측정 시작'}</button>
 ${result?'<button id="report" class="group line">측정 결과 다운로드</button>':''}
 <p>언리얼 엔진의 FPS는 별도로 측정합니다. 엔진 설치 후 <b>Unreal-FPS.cmd</b>를 실행하세요.</p>`)
 if(result)$('report').onclick=()=>download(JSON.stringify(result,null,2),'application/json','fps.json')
 $('runBench').onclick=async()=>{
 $('dialog').close();if(view!=='orbit')mode('orbit')
 selected=null;room.select(null);drawPlan();sidebar()
 measuring=true;document.querySelector('header').inert=true;document.querySelector('main').inert=true
 toast('WebGL · FHD 측정 중입니다. 이 탭을 유지해 주세요.',11000)
 try{
 const m=await room.benchmark({width:1920,height:1080})
 const result={...m,engine:'Three.js WebGL',date:new Date().toISOString(),scene:scene.name,objects:scene.objects.length,style:scene.style}
 $('toast').hidden=true;benchmarkInfo(result)
 }catch(e){handleError(e)}
 finally{measuring=false;document.querySelector('header').inert=false;document.querySelector('main').inert=false}
 }
}
$('bench').onclick=()=>benchmarkInfo()
window.addEventListener('keydown',e=>{
 if($('dialog').open||measuring||e.isComposing)return
 if(e.ctrlKey&&e.code==='KeyS'){e.preventDefault();save();return}
 if(e.target.tagName==='INPUT')return
 if(e.ctrlKey&&['KeyZ','KeyY'].includes(e.code)){e.preventDefault();$(e.code==='KeyY'||e.shiftKey?'redo':'undo').click()}
 if(!e.ctrlKey&&e.code==='KeyF')$('expand').click()
 if(e.key==='Escape'){if(document.body.classList.contains('full'))$('expand').click();else{select(null);mode('orbit')}}
})
async function init(){
 const params=new URLSearchParams(location.search)
 try{scene=validateScene(await api('current'));saved=JSON.stringify(scene);const missing=await preloadScene(scene);if(missing.length)toast('찾을 수 없는 모델 '+missing.length+'개를 윤곽으로 표시합니다.')
 const demo=params.get('demo');if(Object.hasOwn(ENVIRONMENT_LABELS,demo))scene=createEnvironment(demo,{connected:params.get('connected')==='1'})}
 catch{toast('기본 주방으로 시작합니다. 저장 상태를 확인해 주세요.')}
 redraw()
 try{
 const {createRoom}=await import('./room.js')
 room=createRoom($('room'),{onSelect:select,onFps:value=>{$('meter').textContent=value===null?'3D 대기':Math.round(value)+' FPS'}})
 room.setScene(scene);mode(scene.objects.length===1&&scene.objects[0]?.source?.startsWith?.('Four views')?'walk':'orbit');live.draw()
 if(params.get('play')==='1'&&live.hasMotion()){tab='sim';live.change({running:true,showStatus:true})}
 }catch(e){console.error(e);room=null;mode('plan');toast('3D 화면을 시작할 수 없습니다. WebGL 2 설정을 확인해 주세요.',8000)}
}
init()
