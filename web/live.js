const animated=new Set(['robot','machine','conveyor','agv','train','car','campfire'])
export function controller({getScene,getRoom,icon,esc,refresh,dialog}){
 const state={running:false,speed:1,showStatus:false,live:false}
 let received={},tick=0,serial=0,connected=false,waiting=false
 const el=id=>document.getElementById(id)
 const list=()=>getScene().objects.filter(o=>animated.has(o.type)||state.live&&Object.hasOwn(received,o.id))
 const labels={running:'가동',idle:'대기',fault:'오류',stale:'수신 지연',waiting:'수신 대기'}
 function metrics(o,index){
   if(state.live){
     const record=Object.hasOwn(received,o.id)?received[o.id]:null
     if(!record)return {state:'idle',source:'waiting'}
     if(!connected||Date.now()-record.time>10000)return {state:'idle',source:'stale'}
     return {...record,source:record.state}
   }
   const util=state.running?Math.round(79+Math.sin(tick*.27+index*2)*12+6*Math.cos(index)):0
   return {state:state.running?'running':'idle',utilization:util,temperature:Math.round(21+util*.35+index%8)}
 }
 function draw(){
    const items=list(),devices=Object.fromEntries(items.map((o,i)=>[o.id,metrics(o,i)]))
    getRoom()?.setSimulation({...state,devices})
    const panel=el('deviceList')
    if(!panel)return
    const active=Object.values(devices).filter(d=>d.state==='running').length
    el('deviceCount').textContent=active+' / '+items.length
    el('feedSource').textContent=!state.live?'시뮬레이션 값':connected?'로컬 API · 1초 간격':'데이터 연결 확인 중'
    const html=items.map(o=>{
      const d=devices[o.id],label=labels[d.source||d.state]
      return `<button class="channel ${d.state}" data-id="${esc(o.id)}"><span><b>${esc(o.label)}</b><small>${esc(o.id)} · ${label}</small></span><span><b>${d.utilization!=null?Math.round(d.utilization)+'%':'—'}</b><small>${d.temperature!=null?Math.round(d.temperature)+' °C':' '}</small></span></button>`
    }).join('')
    if(panel.innerHTML!==html)panel.innerHTML=html||'<p class="note">생산 공장이나 물류 창고를 열어 움직이는 설비를 확인하세요.</p>'
 }
 async function poll(){
    if(waiting||!state.live)return
    waiting=true
    const key=serial
    try{
      const r=await fetch('/api/telemetry',{cache:'no-store',signal:AbortSignal.timeout(2200)})
      if(!r.ok)throw Error()
      const body=await r.json()
      if(key===serial){received=body.devices;connected=true}
    }catch{connected=false}
    finally{waiting=false;if(state.live)draw()}
 }
 function change(patch){
   if(patch.live!=null){serial++;received={};connected=false}
   Object.assign(state,patch)
   refresh();draw();if(state.live)poll()
 }
 setInterval(()=>{
    if(document.hidden)return
    if(state.running)tick++
    if(state.live)poll()
    else if(state.running&&(state.showStatus||el('deviceList')))draw()
 },1000)
 function html(){
   const toggle=(k,v)=>`<button data-play="${k}" class="${state[k]?'on':''}" aria-pressed="${state[k]}">${v}</button>`
   return `<article><h3>${icon('activity')}시뮬레이션<small id="deviceCount"></small></h3>
   <button class="primary wide" data-play="running">${icon(state.running?'circle-pause':'circle-play')}${state.running?'일시 정지':'동작 시작'}</button>
   <h4>재생 속도</h4><div class="choices">${[.5,1,2,4].map(v=>`<button data-speed="${v}" class="${v===state.speed?'on':''}">${v}×</button>`).join('')}</div>
   <h4>화면 표시 및 데이터</h4><div class="choices">${toggle('showStatus','가동률 표시')}${toggle('live','외부 데이터')}</div>
   <button class="line group" data-play="help">${icon('workflow')}로컬 데이터 연결 방법</button></article>
   <article class="list"><h3>설비 상태<small id="feedSource"></small></h3><div id="deviceList"></div></article>`
 }
 function action({play,speed}){
   if(speed)return change({speed:Number(speed)})
   if(play==='help'){
     const id=list()[0]?.id||'robot1'
     return dialog('외부 데이터 연결',`<p>같은 PC의 프로그램에서 장비 ID로 상태를 보내세요. 외부 데이터를 켜면 수신한 값만 표시합니다. 10초간 새 값이 없으면 해당 설비의 동작을 멈춥니다.</p>
     <p>프로젝트 폴더에서 다음 명령을 실행하면 PC의 실제 CPU 사용률을 예제 채널에 보냅니다.</p><code>node scripts/telemetry.mjs cpu ${esc(id)}</code>
     <p>직접 연결할 때는 아래 주소로 JSON을 POST하세요.</p><code>${location.origin}/api/telemetry</code><p><code>${esc(JSON.stringify({id,state:'running',utilization:78,temperature:47}))}</code></p>
     <p>동작 시작은 화면 재생만 제어합니다. 실제 설비에는 명령을 보내지 않습니다.</p>`)
   }
   if(play==='live')return change({live:!state.live,showStatus:true})
   if(play==='running'||play==='showStatus')change({[play]:!state[play]})
 }
 function parse(text){
   const p={}
   if(/작동시켜|시뮬레이션.*(?:시작|재생|실행|켜)|가동해|가동시켜|동작시켜|움직이|움직여|돌려줘.*로봇|재생해/.test(text))p.running=true
   if(/멈춰|멈추|정지|시뮬레이션.*(?:중지|꺼)/.test(text))p.running=false
   if(/가동률|설비.*상태|온도.*표시/.test(text))p.showStatus=!/숨겨|꺼|그만|제거/.test(text)
   if(/외부\s*데이터|실시간\s*데이터/.test(text))p.live=!/꺼|해제|그만|중단/.test(text)
   const speed=text.match(/(?:속도|재생|시뮬레이션).*?(0\.5|[124])\s*배/)
   if(speed)p.speed=Number(speed[1])
   return Object.keys(p).length?p:null
 }
 return {state,draw,change,html,action,parse,hasMotion:()=>list().length>0}
}
