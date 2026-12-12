import {addItem} from './planner.mjs'

const swatch=[[/초록|녹색|그린|green/i,'#33875a'],[/금빛|금색|황금|골드|gold/i,'#c49a48'],[/빨간|빨강|적색|붉은|레드|red/i,'#c53b33'],[/파란|파랑|청색|블루|blue/i,'#2770b3'],[/주황|오렌지|orange/i,'#eb832d'],[/검정|검은|검은색|블랙|black/i,'#24272b'],[/흰|하얀|화이트|white/i,'#eceee9'],[/노란|노랑|옐로|yellow/i,'#eec556'],[/분홍|핑크|pink/i,'#e590a7'],[/보라|퍼플|purple/i,'#9d70b9']]
function colors(text){
  return swatch.map(([re,c])=>[text.search(re),c]).filter(([i])=>i>=0).sort(([a],[b])=>a-b).map(([,c])=>c)
}
function requested(text,pattern,init){
 const r=text.match(new RegExp('(?:'+pattern+')\\s*(?:은|는|이|가)?\\s*([0-9]+(?:\\.[0-9]+)?)\\s*(mm|cm|m|미터|센티미터|밀리미터)?','i'))
 if(!r)return init
 return Math.max(.1,Math.min(50000,Number(r[1])*({mm:.1,m:100,미터:100,밀리미터:.1}[r[2]]??1)))
}
export function sizeObject(obj,text,room){
 const original=Math.max(obj.w,obj.h,obj.d)
 const limit=/탁상|테이블용|책상용|소품|가방|컵|토스터|공구함|라디오|물병|도시락|작은|소형/.test(text)?65:Math.min(room.width,room.depth,room.height)*.88
 const ratio=original>limit*2.6&&original/10<=limit? .1 : Math.min(limit/original,1)
 const rounded=k=>Math.max(.1,Math.round(obj[k]*ratio*10)/10)
 return {...obj,w:requested(text,'너비|폭|가로',rounded('w')),d:requested(text,'깊이|세로',rounded('d')),h:requested(text,'높이',rounded('h'))}
}
export function placeAssembly(scene,obj){
 const {x,y,z,id,...spec}=obj
 const surface=scene.objects.find(o=>['table','island','desk','counter'].includes(o.type)&&o.w>=obj.w*1.2&&o.d>=obj.d*1.2)
 if(surface&&!/스툴|의자|침대|책상|소파|벤치|테이블|탁자|선반|바닥/.test(obj.label)&&obj.w<=65&&obj.h<=90){
   const z=surface.z+surface.h
   for(const delta of [0,-.28,.28]){
     if(Math.abs(delta)*surface.w+obj.w/2>surface.w/2)continue
     if(!scene.objects.some(o=>o.z<z+obj.h&&o.z+o.h>z&&Math.abs(surface.x+surface.w*delta-o.x)<(o.w+obj.w)/2&&Math.abs(surface.y-o.y)<(o.d+obj.d)/2)){
       Object.assign(spec,{x:surface.x+surface.w*delta,y:surface.y,z})
       break
     }
   }
 }
 return addItem(scene,'assembly',spec)
}
// Parts are expressed on a 100-unit grid, x and y measured from the centre.
export function shapedObject(scene,text){
 const [body,trim]=colors(text),parts=[]
 const steel='#aab3b8',black='#24272a',silver='#e3e6e5'
 function part(shape,color,x,y,z,w,d,h){
   parts.push({shape,color,x:x/100,y:y/100,z:z/100,w:w/100,d:d/100,h:h/100,rot:0})
 }
 const box=(...args)=>part('box',...args),cyl=(...args)=>part('cylinder',...args)
 let label,w,d,h
 if(/탁상.*(?:스탠드|등|조명|램프)|스탠드\s*조명|테이블\s*램프|책상.*(?:램프|조명|스탠드)|desk lamp|table lamp/i.test(text)){
    label='탁상 조명';w=d=28;h=46
    const metal=trim||'#bf9349',shade=body||'#36745b'
    cyl(black,0,0,0,54,54,2);cyl(metal,0,0,2,56,56,4);cyl(metal,0,0,6,22,22,4)
    cyl(metal,0,0,10,7,7,60);cyl(black,0,0,54,13,13,8)
    part('sphere','#fff0cb',0,0,58,34,34,22)
    for(let i=0;i<18;i++)cyl(shade,0,0,61+i*2,100-i*2.4,100-i*2.4,2.05)
    cyl(metal,0,0,60,100,100,1.5);cyl(metal,0,0,97,60,60,1)
    cyl(metal,0,0,98,11,11,2)
    cyl(metal,18,6,45,1,1,19);part('sphere',metal,18,6,42,5,5,3)
 }else if(/공구\s*함|도구\s*상자|tool\s*box/i.test(text)){
    label='휴대용 공구함';w=42;d=21;h=24
    const color=body||'#de5032',handle=trim||black
    box(black,0,0,0,94,94,5);box(color,0,0,5,98,98,52)
    box(black,0,0,57,100,100,3);box(color,0,0,60,100,100,17)
    box(color,0,0,77,94,95,4)
    for(const x of [-32,32]){
      box(black,x,48,45,10,4,24);box(steel,x,49,48,7,2,18)
      box(silver,x,49,62,7,2,3);box(handle,x*.59,0,81,5,13,13)
    }
    box(handle,0,0,94,43,13,6);box(steel,0,49.2,24,24,1.5,10)
    box(black,0,49.7,26,21,.6,6)
 }else if(/스툴|원형\s*의자|간이\s*의자|stool/i.test(text)){
    label='원형 스툴';w=d=40;h=48
    cyl(trim||'#a57e59',0,0,80,97,97,6)
    cyl(body||'#4e7c72',0,0,86,100,100,14)
    for(const x of [-27,27])for(const y of [-27,27]){
      cyl(trim||'#976c49',x,y,3,10,10,77);cyl(black,x,y,0,10,10,3)
    }
    for(const t of [-27,27]){
      box(trim||'#976c49',t,0,27,5,54,6);box(trim||'#976c49',0,t,27,54,5,6)
    }
 }else return null
 const obj=sizeObject({label,w,d,h,parts},text,scene.room)
 return {scene:placeAssembly(scene,obj),summary:label+' · 규격형 모델 · '+parts.length+'개 부품',changed:true}
}
