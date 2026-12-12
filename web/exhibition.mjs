import {addItem,validateScene} from './planner.mjs'
// A wall panel and a plinth are regular editable assemblies in centimetres.
const part=(shape,color,x,y,z,w,d,h)=>({shape,color,x,y,z,w,d,h,rot:0})
const box=(...a)=>part('box',...a)
const colors=['#cf573d','#e5b557','#326464','#313f64','#87a7b6','#643d3f']
function panel(i){
  const a=colors[i%6],b=colors[(i+2)%6]
  const p=[box('#343136',0,-.18,0,1,.64,1),box('#f2ecde',0,.15,.025,.94,.12,.95)]
  p.push(box(a,-.19,.22,.1,.42,.08,.5),box(b,.2,.27,.45,.39,.08,.43),
    part('sphere',colors[(i+4)%6],.12,.35,.26,.42,.12,.39),
    box('#24252b',i%2?-.29:.28,.41,.15,.035,.08,.67),
    box('#f2ecde',0,.46,.33,.81,.06,.018))
  if(i%2)for(const s of p)s.x*=-1
  return p
}
function sculpture(i){
 const p=[box('#d8d6cd',0,0,0,1,1,.03),box('#f4f2e9',0,0,.03,.94,.94,.36),
   box('#a39164',0,.48,.24,.38,.02,.043)]
 for(let j=0;j<15;j++){
    const t=j/14,angle=t*Math.PI
    const disc=box(i%2?'#33625a':'#ad7041',Math.sin(angle*2)*.095,0,.39+t*.56,.68,.25,.04)
    disc.rot=i*33+t*142
    p.push(disc)
 }
 return p
}
export function exhibit(scene,text){
 const gallery=/미술관|갤러리|화랑|art gallery/i.test(text)
 if(!gallery)return scene
 const {width:w,depth:d,height:h}=scene.room
 const pieces=(re,defaultCount)=>{
   const found=text.match(re)
   return found?Math.max(1,Math.min(12,Number(found[1]||found[2]))):defaultCount
 }
 const paintings=pieces(/(?:그림|회화|액자)[을를이가]?\s*(\d+)|(\d+)\s*(?:개의?|점의?)\s*(?:그림|회화|액자)/,Math.max(3,Math.min(7,Math.round(w/260))))
 const sculptures=pieces(/(?:조각상?|조형물)[을를이가]?\s*(\d+)|(\d+)\s*(?:개의?|점의?)\s*(?:조각|조형물)/,2)
 const rows=Math.ceil(sculptures/4),cols=Math.min(4,sculptures)
 const modelSize=Math.min(90,w/(cols*2.2),d/(rows*3.2),h*.4)
 let next={...scene,objects:[]}
 // Keep the AI's room dimensions, composition hints, and compatible furniture.
 const retain=scene.objects.filter(o=>['door','chair','bench','plant','sofa','desk','partition','counter','column','shelf'].includes(o.type))
 for(let i=0;i<paintings;i++){
   const width=Math.min(w/paintings*.7,h*.4,180),height=width*1.05
   next=addItem(next,'assembly',{label:'추상화 '+(i+1),parts:panel(i),w:width,d:6,h:height,
     x:w*(i+.5)/paintings,y:4,z:Math.min(h*.54,184)-height/2})
 }
 for(let i=0;i<sculptures;i++){
   const k=Math.floor(i/cols),n=Math.min(cols,sculptures-k*cols)
   next=addItem(next,'assembly',{label:'조각 '+(i+1),parts:sculpture(i),w:modelSize,d:modelSize,h:modelSize*2.35,
     x:w*((i%cols)+1)/(n+1),y:d*(.2+.48*(k+1)/(rows+1))})
 }
 for(const o of retain){
   const {type,x,y,id,...spec}=o
   if(type==='door')Object.assign(spec,{x,y:d,rot:180,d:Math.min(14,o.d)})
   else if(!next.objects.some(p=>Math.abs(x-p.x)<(o.w+p.w)/2&&Math.abs(y-p.y)<(o.d+p.d)/2))Object.assign(spec,{x,y})
   next=addItem(next,type,spec)
 }
 if(!retain.some(o=>o.type==='bench'))next=addItem(next,'bench',{y:d*.79})
 return validateScene(next)
}
