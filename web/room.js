// Shared dimensions are in cm. Plan (x, y, z) maps to Three.js (x, z, y).
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { createScenery, isHall, outdoorPlan, overview, laneMotion } from './scenery.js'
import { customObject } from './custom.js'

const PI = Math.PI, V = (x,y,z) => new T.Vector3(x,y,z)
const clamp = T.MathUtils.clamp
const random = seed => () => (seed = Math.imul(seed,1664525)+1013904223>>>0)/4294967296
const rgb = (v,a=1) => 'rgba('+v.join(',')+','+a+')'

function texture(width,height,draw) {
  const c = document.createElement('canvas')
  c.width=width; c.height=height
  draw(c.getContext('2d'), width, height)
  const t = new T.CanvasTexture(c)
  t.colorSpace=T.SRGBColorSpace
  t.wrapS=t.wrapT=T.RepeatWrapping
  t.anisotropy=8
  return t
}

// Low frequency value noise with cosine interpolation. Everything is seeded so
// cabinet fronts, the outside view and the marble are stable after an edit.
function noiseFactory(seed) {
  const rand=random(seed), data=Float32Array.from({length:65536},()=>rand()*2-1)
  const value=(x,y)=>data[(x&255)+((y&255)<<8)]
  return (x,y)=>{
    let i=Math.floor(x),j=Math.floor(y)
    x=.5-.5*Math.cos((x-i)*PI); y=.5-.5*Math.cos((y-j)*PI)
    return (value(i,j)*(1-x)+value(i+1,j)*x)*(1-y)+(value(i,j+1)*(1-x)+value(i+1,j+1)*x)*y
  }
}

function fieldTexture(w,h,paint) {
  return texture(w,h,(ctx)=>{
    const image=ctx.createImageData(w,h)
    for(let j=0,k=0;j<h;j++) for(let i=0;i<w;i++,k+=4) {
      const c=paint(i/w,j/h)
      image.data[k]=c[0];image.data[k+1]=c[1];image.data[k+2]=c[2];image.data[k+3]=255
    }
    ctx.putImageData(image,0,0)
  })
}

function timber(key,horizontal=false,floor=false) {
  const rand=random(352),noise=noiseFactory(45)
  const base={walnut:[139,91,60],oak:[206,170,125],white:[234,230,218]}[key] || [146,101,70]
  const grain=(x,y)=>{
    const board=floor?Math.floor(x*18):Math.floor(x*4)
    const pos=floor?(x*18%1):x
    const row=floor?(y*2+board*.418)%1:y
    const offset=board*8+(floor?Math.floor(y*2+board*.418)*16:0)
    const u=pos*(floor?.46:1)
    const v=row+offset
    const shift=.008*noise(5*u,v*1.2)+.002*noise(u*19,v*3)+.0008*noise(77*u,v*6)
    const r=u+shift
    const growth=Math.sin(r*317+noise(r*8,v*1.8)*4)+Math.sin(r*804+noise(r*30,v)*3)
    const pore=Math.max(0,noise(r*260,v*15)-.5)
    let n=noise(r*14,v)*10+noise(r*93,v*4)*8+growth*2+noise(r*220,v*3)*7+rand()*8-4-pore*40
    if (floor) {
      n += noise(board,offset)*11
      if(pos<.018||pos>.987||row<.0025||row>.9975) n-=31
      else if(pos<.036||row<.005) n+=7
    }
    n*=key==='white'?.16:1
    return [base[0]+n,base[1]+n*.91,base[2]+n*.81]
  }
  return fieldTexture(floor?1024:512,floor?1024:512,(x,y)=>horizontal?grain(y,x):grain(x,y))
}

function stone() {
  const rand=random(245),noise=noiseFactory(92)
  return fieldTexture(768,384,(x,y)=>{
    const k=noise(x*3,y*2)+.5*noise(x*9,y*4)+.15*noise(x*21,y*11)+.064*noise(x*62,y*31)
    const t=x*4+y*1.3+.53*k+.014*noise(160*x,80*y)
    const v=Math.abs(Math.sin(t*PI))
    const n=rand()*10-5+k*5-25*Math.exp(-v*35)-13*Math.exp(-v*7)
    return [238+n,233+n,218+n*.85]
  })
}

function shadeMap(kind) {
  const radial=kind==='pool'||kind==='glow'
  return texture(128,128,(ctx)=>{
    const g=radial?ctx.createRadialGradient(64,64,0,64,64,64):ctx.createLinearGradient(0,0,0,128)
    const stops={
      pool:[1,.73,.32,.08,0],glow:[1,.75,.38,.09,0],strip:[1,.38,.12,.03,0],
      edge:[1,.35,.09,.02,0],rim:[.65,.12,.05,.12,.65]
    }[kind]
    stops.forEach((a,i)=>g.addColorStop(i/(stops.length-1),rgb([255,255,255],a)))
    ctx.fillStyle=g;ctx.fillRect(0,0,128,128)
  })
}

function skyline(light) {
  const night=light==='night', rand=random(75)
  const t=texture(1536,768,(c,w,h)=>{
    const grad=c.createLinearGradient(0,0,0,h)
    const tones=night?['#1c3047','#435c72','#966b68','#324252']:['#8cb6d8','#c3deed','#f7efe1','#9fb2a9']
    tones.forEach((t,i)=>grad.addColorStop([0,.31,.64,1][i],t))
    c.fillStyle=grad;c.fillRect(0,0,w,h)
    for(let j=0;j<4;j++) {
      c.beginPath();c.moveTo(0,h)
      for(let i=0;i<=w;i+=5) {
        const a=i*.011+j*17
        const y=h*(.44+.066*j)+Math.cos(a*.35)*31+Math.sin(a)*19+Math.sin(a*2.2)*8+(rand()-.5)*5
        c.lineTo(i,y)
      }
      c.lineTo(w,h);c.closePath()
      c.fillStyle=(night?['#735d65','#554e5b','#464758','#353e50']:['#c2cfcd','#b6c5c6','#9cb3b7','#8da7aa'])[j]
      c.fill()
    }
    for(let i=0;i<130;i++){
      const x=rand()*w,b=8+rand()*40,y=(.51+rand()*.25)*h
      const n=Math.floor((night?39:182)+rand()*(night?24:42))
      c.fillStyle=rgb([n,n+5,n+(night?15:3)]);c.fillRect(x,y,b,h-y)
      c.fillStyle='rgba(42,65,94,.16)';c.fillRect(x,y,b*.25,h-y)
      for(let r=y+5;r<h;r+=8)for(let z=x+3;z<x+b-3;z+=6){
        c.fillStyle=night&&rand()>.73?'#ead09e':'rgba(36,66,92,.18)'
        c.fillRect(z,r,3,3.2)
      }
    }
    for(let j=0;j<3;j++) for(let i=0;i<190;i++){
      const x=rand()*w,y=h*(.74+.105*j)+Math.cos(x*.02)*14+rand()*35,size=8+rand()*40
      const n=(night?22:112)-j*10+rand()*35
      c.fillStyle=rgb([n-9,n+(night?9:23),n+(night?18:-7)])
      c.beginPath();c.arc(x,y,size,0,2*PI);c.fill()
      for(let k=0;k<40;k++){
        const a=rand()*PI*2
        c.beginPath();c.arc(x+size*Math.sin(a),y+size*Math.cos(a),rand()*7,0,2*PI);c.fill()
      }
    }
    if(!night){c.fillStyle='rgba(255,246,219,.20)';c.fillRect(0,0,w,h)}
    c.filter='blur(1.4px)';c.drawImage(c.canvas,0,0)
  })
  t.wrapS=t.wrapT=T.ClampToEdgeWrapping
  return t
}

function buildMaterials(style,cache) {
  const mat=(color,roughness=.68,metalness=0,props={})=>new T.MeshStandardMaterial({color,roughness,metalness,...props})
  const image=(name,create)=>{
    if(!cache.has(name))cache.set(name,create())
    return cache.get(name)
  }
  const basic=(color,props={})=>new T.MeshBasicMaterial({color,...props})
  const alpha=(name,color,opacity,extra={})=>basic(color,{map:image(name,()=>shadeMap(name)),opacity,transparent:true,depthWrite:false,...extra})
  const wood=(key,horiz=false,tint=0xffffff)=>mat(tint,.47,0,{map:image('wood'+key+horiz,()=>timber(key,horiz))})
  const marble=image('stone',stone)
  const oak=image('planks',()=>timber('oak',false,true))
  const w=style.wood||'walnut', night=style.light==='night', day=style.light==='day'
  const furniture=w==='white'?'oak':w
  const m={
    body:wood(w), wood:wood(furniture), front:wood(w,false,0xfff4e7), panel:wood(w,false,0xede7da),
    seatWood:wood(furniture,false,0xe5d8c8),table:wood(furniture,true,0xfff4e6),edgeWood:wood(furniture,true,0xe6d4c2),
    planks:mat(0xfff8f1,.59,0,{map:oak}), marble:mat(0xfcfaf4,.39,0,{map:marble}),stone:mat(0xe8e4dc,.59,0,{map:marble}),
    floorTile:mat(0xdad3c8,.62,0,{map:marble}),wall:mat(0xf2ede2,.88),ceiling:mat(0xf8f7f1,.9),trim:mat(0xece8df,.7),
    joint:mat(0x382b24),gray:mat(0x685e54),dark:mat(0x242425,.5,.32),metal:mat(0xb5aba0,.29,.74),
    satin:mat(0xccc3b7,.33,.49),brass:mat(0xbe9558,.31,.77),iron:mat(0x393835,.42,.53),
    black:mat(0x16191a,.22,.36),pan:mat(0x353031,.34,.42),chalk:mat(0xf3ecdb,.41),clay:mat(0x9c5535,.8),
    moss:mat(0x6f7950),pot:mat(0xd1bfa9,.7),linen:mat(0xe1cdb2,.88),olive:mat(0x393b21,.24,.06),
    stem:mat(0x4f422e),leaf:mat(0x344d2e,.7,0,{side:T.DoubleSide}),leaf2:mat(0x708642,.8,0,{side:T.DoubleSide}),
    lemon:mat(0xe2ab38),orange:mat(0xdb7429),apple:mat(0x95a146),shade:mat(0xf2d7b3,.77,0,{emissive:day?0x896c4c:0xffc178,emissiveIntensity:day?.11:.58}),
    bulb:basic(day?0xfff2df:0xffe7b9,{toneMapped:false}),
    shadow:alpha('pool',0x291708,.45),contact:alpha('pool',0x251406,.73),wallAO:alpha('edge',0x341d0c,.33),soft:alpha('strip',0x341d0c,.20),
    led:alpha('strip',day?0xffecd4:0xffbb60,day?.42:(night?.76:.61),{blending:T.AdditiveBlending}),
    pool:alpha('glow',day?0xfff5dd:0xffc36c,day?.15:.31,{blending:T.AdditiveBlending}),
    exterior:basic(night?0xffffff:0xfffefa,{map:image('sky'+style.light,()=>skyline(style.light)),toneMapped:false,side:T.DoubleSide}),
    glass:basic(0xb3d2d7,{transparent:true,opacity:.064,depthWrite:false,side:T.DoubleSide}),
    veil:mat(0xf5eede,.87,0,{side:T.DoubleSide,transparent:true,opacity:.84,depthWrite:false,emissive:night?0x000000:0x332a21}),
    steam:mat(0xf6f3ec,.1,0,{transparent:true,opacity:.2,depthWrite:false,side:T.DoubleSide}),
  }
  return m
}

// Consolidate the parts of each editable object by material, without changing
// its local origin or ID. A six-chair table stays individually pickable.
function batch(group) {
  const buckets=new Map()
  for(const child of group.children.slice()) {
    if(!child.isMesh) continue
    const key=child.material.uuid+child.castShadow
    if(!buckets.has(key)) buckets.set(key,[])
    buckets.get(key).push(child)
  }
  for(const meshes of buckets.values()){
    if(meshes.length<2)continue
    const bits=meshes.map(mesh=>{
      mesh.updateMatrix()
      const geo=mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry
      geo.applyMatrix4(mesh.matrix)
      if(geo!==mesh.geometry)mesh.geometry.dispose()
      group.remove(mesh)
      return geo
    })
    const combined=new T.Mesh(mergeGeometries(bits,false),meshes[0].material)
    combined.castShadow=meshes[0].castShadow
    combined.receiveShadow=meshes[0].receiveShadow
    combined.renderOrder=meshes[0].renderOrder
    group.add(combined)
    bits.forEach(g=>g.dispose())
  }
  return group
}

function parts(g,materials) {
  const add=(geo,m,x,y,z,cast=true)=>{
    const obj=new T.Mesh(geo,m)
    obj.position.set(x,y,z)
    obj.castShadow=cast&&!m.transparent
    obj.receiveShadow=!m.isMeshBasicMaterial
    if(m.transparent)obj.renderOrder=2
    g.add(obj)
    return obj
  }
  const box=(m,x,y,z,w,h,d,r=0,cast=true)=>{
    const geo=r>0?new RoundedBoxGeometry(w,h,d,2,Math.min(w/2,h/2,d/2,r)):new T.BoxGeometry(w,h,d)
    return add(geo,m,x,y,z,cast)
  }
  const plane=(m,x,y,z,w,h,rx=0,ry=0,rz=0)=>{
    const o=add(new T.PlaneGeometry(w,h),m,x,y,z,false)
    o.rotation.set(rx,ry,rz)
    return o
  }
  const cylinder=(m,x,y,z,top,bottom,h,n=24)=>add(new T.CylinderGeometry(top,bottom,h,n),m,x,y,z)
  const line=(m,a,b,r,s=r,n=10)=>{
    const d=b.clone().sub(a)
    const obj=cylinder(m,(a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2,s,r,d.length(),n)
    obj.quaternion.setFromUnitVectors(V(0,1,0),d.normalize())
    return obj
  }
  const ell=(m,x,y,z,w,h,d,seg=16)=>{
    const o=add(new T.SphereGeometry(1,seg,Math.max(5,seg*.52|0)),m,x,y,z)
    o.scale.set(w/2,h/2,d/2)
    return o
  }
  const lathe=(m,x,y,z,profile,n=32)=>{
    const geo=new T.LatheGeometry(profile.map(([r,h])=>new T.Vector2(r,h)),n)
    return add(geo,m,x,y,z)
  }
  const tube=(m,points,r,steps=24)=>{
    return add(new T.TubeGeometry(new T.CatmullRomCurve3(points),steps,r,8),m,0,0,0)
  }
  const ao=(x,y,z,w,d,mat=materials.shadow)=>plane(mat,x,y+.12,z,w,d,-PI/2)
  const vase=(m,x,y,z,w,h)=>{
    lathe(m,x,y,z,[[0,0],[.29,0],[.42,.12],[.5,.4],[.49,.54],[.43,.69],[.27,.84],[.235,.9],[.23,1],[.182,1],[.19,.87],[.2,.68],[0,.67]].map(([r,a])=>[w*r,h*a]))
    ao(x,y,z,w*1.65,w*1.65)
  }
  const bowl=(m,x,y,z,r,h)=>{
    lathe(m,x,y,z,[[0,0],[r*.43,0],[r*.44,h*.1],[r*.6,h*.18],[r*.84,h*.49],[r*.97,h*.83],[r,h],[r-.55,h],[r*.88,h*.66],[r*.69,h*.42],[r*.51,h*.29],[0,h*.24]])
    ao(x,y,z,r*3.3,r*3.3)
  }
  const foliage=(x,y,z,span,h,n=7,seed=84)=>{
    const rand=random(seed)
    for(let j=0;j<n;j++){
      const a=rand()*2*PI, out=span*(.33+.67*rand()), rise=h*(.68+.37*rand())
      const base=V(x,y,z), mid=V(x+.34*out*Math.cos(a),y+rise*.61,z+.34*out*Math.sin(a))
      const top=V(x+out*Math.cos(a),y+rise,z+out*Math.sin(a))
      line(materials.stem,base,mid,h*.011,h*.005,6)
      line(materials.stem,mid,top,h*.006,h*.002,6)
      for(let i=0;i<9;i++) {
        const p=mid.clone().lerp(top,.09+i*.112), angle=a+i*2.32
        const len=span*(.23+rand()*.23)
        const delta=V(Math.cos(angle),rand()*.9-.22,Math.sin(angle)).normalize()
        const q=p.clone().addScaledVector(delta,len*.59)
        line(materials.stem,p,q,h*.0027,h*.001,5)
        const leaf=ell(rand()>.48?materials.leaf:materials.leaf2,q.x,q.y,q.z,len*.42,len,len*.105,8)
        leaf.quaternion.setFromUnitVectors(V(0,1,0),delta)
        leaf.rotateY(rand()*PI)
      }
    }
  }
  return {add,box,plane,cylinder,line,ell,lathe,tube,ao,vase,bowl,foliage}
}

function furniture(o,m) {
  const g=new T.Group()
  const {box,plane,cylinder,line,ell,lathe,tube,ao,vase,bowl,foliage,add}=parts(g,m)
  const {w,d,h}=o
  const sides=[-1,1]
  switch(o.type){
    case 'table': {
      ao(0,0,0,w*1.32,d*1.94)
      // Elliptical corners at full slab thickness, plus a narrow chamfer.
      const slab=(width,depth,r,thick,y,material)=>{
        const a=width/2-r, b=depth/2-r
        const p=new T.Shape()
        p.moveTo(-a,-b-r).lineTo(a,-b-r).absarc(a,-b,r,-PI/2,0,false)
        p.lineTo(a+r,b).absarc(a,b,r,0,PI/2,false)
        p.lineTo(-a,b+r).absarc(-a,b,r,PI/2,PI,false)
        p.lineTo(-a-r,-b).absarc(-a,-b,r,PI,PI*1.5,false)
        const geo=new T.ExtrudeGeometry(p,{depth:thick,bevelSegments:3,steps:1,bevelSize:.59,bevelThickness:.55,curveSegments:8})
        const uv=geo.attributes.uv
        for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)/width+.5,uv.getY(i)/depth+.5)
        add(geo,material,0,y,0).rotation.x=-PI/2
      }
      slab(w-1.2,d-1.2,Math.min(18,d*.21),3.9,h-4.45,m.table)
      slab(w-5,d-5,Math.min(16,d*.2),2,h-6.5,m.edgeWood)
      for(const s of sides){
        const x=s*w*.314
        // Fluted pedestal ends.
        cylinder(m.seatWood,x,(h-7)/2,0,16,16,h-7,44).scale.z=d*.016
        for(let k=0;k<36;k++){
          const a=k*2*PI/36
          cylinder(m.wood,x+15.65*Math.cos(a),(h-7)/2,15.65*d*.016*Math.sin(a),1.3,1.3,h-8,7)
        }
        ao(x,0,0,88,d*.99,m.contact)
      }
      if(w>95 && d>58) {
        // Still life stays with the table when it moves.
        const a=Math.min(32,w*.135)
        vase(m.pot,-a,h,0,18,24); foliage(-a,h+19,0,19,37,6,39)
        bowl(m.chalk,a,h,4,16,6)
        for(let i=0;i<6;i++)ell([m.lemon,m.apple,m.orange][i%3],a+Math.cos(i*1.21)*8,h+5.1+Math.sin(i*3.2),4+Math.sin(i*1.21)*7,8.3,7.6,7.9,18)
        ell(m.apple,a,h+9,5,8,7.6,7.8)
        for(let i=0;i<3;i++)bowl(m.chalk,2,h+i*1.5,-9,10,2.6)
      }
      break
    }
    case 'chair': {
      const seat=h*.509, side=w*.36, back=-d*.368
      ao(0,0,0,w*1.65,d*1.48)
      box(m.seatWood,0,seat,-1,w*.87,4.7,d*.79,2.3)
      box(m.linen,0,seat+3.45,-1,w*.876,5.1,d*.805,2.52)
      for(const s of sides){
        const front=V(s*side,0,d*.373), rear=V(s*(side+1),0,-d*.432)
        line(m.seatWood,front,V(s*(side-2),seat,d*.287),1.6,2.38,14)
        line(m.seatWood,rear,V(s*(side-.8),seat,back+2.5),1.56,2.45,14)
        line(m.seatWood,V(s*(side-.8),seat,back+2.5),V(s*side,h-4,back-2),2.46,1.94,14)
        line(m.seatWood,V(s*(side-2),seat-3,d*.287),V(s*(side-1),seat-3,back+2.5),2.28)
        for(const foot of [front,rear]){
          cylinder(m.brass,foot.x,1,foot.z,1.63,1.64,2)
          ao(foot.x,0,foot.z,18,18,m.contact)
        }
      }
      // Bent timber back with rounded edge rails and sculpted ends.
      const arc=new T.Shape()
      arc.moveTo(-w*.46,-d*.26)
      arc.quadraticCurveTo(0,-d*.604,w*.46,-d*.26)
      arc.quadraticCurveTo(w*.5,-d*.19,w*.43,-d*.19)
      arc.quadraticCurveTo(0,-d*.526,-w*.43,-d*.19)
      arc.quadraticCurveTo(-w*.5,-d*.19,-w*.46,-d*.26)
      const geo=new T.ExtrudeGeometry(arc,{depth:h*.146,bevelSize:.63,bevelThickness:.8,bevelSegments:3,curveSegments:13})
      const uv=geo.getAttribute('uv')
      for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)/w+.5,uv.getY(i)/h+.5)
      const obj=add(geo,m.edgeWood,0,h-1.8,0)
      obj.rotation.x=PI/2-.112
      break
    }
    case 'cabinet':
    case 'island': {
      const island=o.type==='island'
      const top=island?h:Math.min(91,h)
      box(m.joint,0,top*.48,-.7,w-1,top*.913,d-4)
      box(m.iron,0,4.5,-2.2,w-8,9,d-7)
      box(m.marble,0,top-1.95,0,w,3.9,d,.58)
      const count=Math.max(2,Math.round(w/58)), each=w/count
      for(let i=0;i<count;i++){
        const x=-w/2+each*(i+.5), mat=i%3===0?m.panel:m.front
        for(const s of island?sides:[1]){
          const panels=i===1||i===count-1?3:1
          const step=(top-15)/panels
          for(let j=0;j<panels;j++){
            box(mat,x,9+step*(j+.5),s*(d/2-1.65),each-.49,step-(panels>1?1.4:.6),2.8,.24)
          }
        }
      }
      ao(0,0,0,w*1.38,d*2.34)
      plane(m.wallAO,0,.2,d*.5+10,w,35,-PI/2)
      if(island){
        for(const s of sides)box(m.marble,s*(w/2-1.4),(h-3.8)/2,0,2.8,h-3.8,d,.52)
        box(m.table,-w*.31,h+1,0,39,2,31,.9).rotation.y=-.18
        bowl(m.pot,-w*.31,h+2,1,12,8)
        break
      }
      const upperBase=top+(h-top)*.445, upperH=h-upperBase
      const upperD=d*.583, front=-d*.5+upperD
      box(m.stone,0,(upperBase+top)/2,-d*.5+1.42,w,upperBase-top,2.8)
      plane(m.led,0,(top+upperBase)/2,-d*.5+3,w,upperBase-top)
      box(m.joint,0,upperBase+upperH*.5,-d*.5+upperD*.5-1.55,w-1,upperH-1,upperD-3.1)
      for(let i=0;i<count;i++){
        const x=-w/2+each*(i+.5)
        if(i===count-2&&each>36&&upperH>54){
          box(m.body,x,upperBase+upperH*.5,-d*.5+1.92,each-.69,upperH-1,2)
          // Cut out the cubby visually by stepping the back in front of the plinth.
          box(m.wood,x,upperBase+upperH*.5,front-2.85,each-.54,upperH-.22,.72)
          for(const s of sides)box(m.seatWood,x+s*(each/2-1.1),upperBase+upperH*.5,front+1.65,1.97,upperH,9,.29)
          for(let j=0;j<3;j++)box(m.edgeWood,x,upperBase+1.1+(upperH-2.2)*j*.5,front+1.7,each,2.2,10,.24)
          for(let j=0;j<2;j++){
            const yy=upperBase+2.22+(upperH-2.2)*j*.5
            plane(m.led,x,yy+(upperH*.5-3.7)*.5,front-2.4,each-3.5,upperH*.5-3.7)
            vase(j?m.pot:m.chalk,x-9,yy,front+2,12,j?21:16)
            for(let k=0;k<3;k++)bowl(m.chalk,x+10,yy+k*3,front+2,8,4.5)
          }
        } else {
          box(i%3===2?m.body:m.front,x,upperBase+upperH*.5,front-1.39,each-.54,upperH,2.85,.28)
        }
      }
      box(m.bulb,0,upperBase-.65,front-5,w-4,.68,3)
      plane(m.pool,0,top+.13,-d*.23,w*1.46,d*.89,-PI/2)
      const x=-w*.075,z=-d*.5+10
      if(w>172) {
        // Cutting boards, oils and ceramics on the empty stretch between appliances.
        for(const [dx,ww,hh,mat] of [[-6,24,34,m.wood],[6,18,26,m.pot]]){
          const obj=box(mat,x+dx,top+hh/2,z+(dx>0?4:0),ww,hh,2.4,1.16)
          obj.rotation.x=-.14;obj.rotation.z=dx*.015
          cylinder(mat,x+dx+1,top+hh+3,z-1+(dx>0?4:0),1.92,2.48,9)
        }
        for(const s of sides){
          const bx=x+s*3-18
          lathe(s>0?m.olive:m.gray,bx,top,0,[[0,0],[3.6,0],[3.55,16],[1.4,18],[1.2,25],[0,25]])
          cylinder(m.brass,bx,top+25,0,1.35,1.35,2.78)
          ao(bx,top,0,16,16)
        }
        vase(m.chalk,w*.415,top,-4,16,18);foliage(w*.415,top+15,-4,14,27,5)
        cylinder(m.pot,w*.368,top+5,7,5,5,10)
        cylinder(m.wood,w*.368,top+10,7,5.3,5.3,1.6)
        ao(w*.368,top,7,18,18)
      }
      break
    }
    case 'fridge': {
      box(m.gray,0,h*.5,-3,w-1.1,h-2,d-6,1.3)
      for(const side of sides)for(const upper of [true,false]){
        const hi=upper?.609:.373
        const y=upper?.688:.192
        box(m.satin,w*.25*side,h*y,d*.5-3.7,w*.5-.84,h*hi,7.35,1.1)
        box(m.iron,side*1.76,h*y+(upper?-13:12),d*.5-.21,1.05,h*hi*.47,.65,.29)
      }
      box(m.black,-w*.315,h*.71,d*.5,12,3,.46,.21)
      for(let i=0;i<4;i++)box(m.bulb,-w*.342+i*1.95,h*.712,d*.5+.29,.66,.45,.35)
      ao(0,0,0,w*1.58,d*1.62,m.contact)
      break
    }
    case 'sink': {
      box(m.metal,0,.48,2,w,.94,d-6,.43)
      box(m.gray,0,1,2,w-3.2,.2,d-9.3,.08)
      box(m.iron,0,1.17,2,w-6.1,.2,d-12.2)
      cylinder(m.satin,0,1.36,2,4.36,4.36,.31)
      const z=-d/2+1
      tube(m.metal,[V(0,2,z),V(0,23,z),V(0,31,z+1),V(0,35,z+9.5),V(0,33,z+17.2),V(0,25,z+20)],1.44)
      cylinder(m.metal,0,6,z,2.3,2.5,12); cylinder(m.iron,0,25,z+20,1.68,1.75,5)
      line(m.metal,V(0,5,z),V(6,5,z),1.6);line(m.metal,V(6,5,z),V(6,15,z+2),.69)
      break
    }
    case 'cooktop': {
      box(m.black,0,.75,0,w,1.52,d,.75)
      for(const i of sides)for(const j of sides){
        const r=Math.min(d*.186,w*.178)
        add(new T.TorusGeometry(r,.095,5,48),m.satin,w*.25*i,1.56,d*.232*j).rotation.x=-PI/2
      }
      for(let i=0;i<8;i++)box(m.metal,(i-4)*2.1,1.59,d*.407,.82,.17,.69)
      const x=-w*.25
      cylinder(m.pan,x,9,-3,13,11.8,15);cylinder(m.iron,x,17,-3,13.5,13.8,1.6)
      cylinder(m.brass,x,19,-3,2.6,1.36,3.2)
      box(m.pan,x,12.8,-3,35,1.4,3.3,.65)
      break
    }
    case 'pendant': {
      const drop=Math.min(35,h*.57)
      cylinder(m.iron,0,h-1.8,0,7,7,3.6)
      cylinder(m.iron,0,(h+drop)/2,0,.28,.28,h-drop)
      cylinder(m.brass,0,drop,0,1.72,2.92,5.4)
      const p=[[.001,.038],[.33,.04],[.396,.063],[.453,.156],[.49,.31],[.5,.46],[.49,.57],[.45,.69],[.355,.825],[.21,.944],[.097,.987],[0,1]]
      const dome=lathe(m.shade,0,0,0,p.map(([r,y])=>[r*w,y*drop]),72)
      dome.scale.z=d/w
      ell(m.bulb,0,1.52,0,w*.68,3,d*.68,36)
      const rim=add(new T.TorusGeometry(w*.38,.43,8,60),m.brass,0,drop*.062,0)
      rim.rotation.x=-PI/2;rim.scale.y=d/w
      break
    }
    case 'plant': {
      const ph=h*.211, r=Math.min(w,d)*.31
      lathe(m.pot,0,0,0,[[0,0],[r*.69,0],[r*.88,1],[r,ph-2],[r,ph],[r-1.6,ph],[r-1.6,ph-4],[0,ph-4]])
      cylinder(m.stem,0,ph-3,0,r-1,r-1,1)
      line(m.stem,V(0,ph-3,0),V(-2,h*.446,0),1.85,1.25,7)
      foliage(-2,h*.39,0,w*.532,h*.56,16)
      foliage(0,h*.29,0,w*.47,h*.354,7,98)
      ao(0,0,0,w*1.6,d*1.6,m.contact)
      break
    }
    case 'sofa': {
      ao(0,0,0,w*1.32,d*1.42,m.contact)
      box(m.seatWood,0,12,0,w*.97,13,d*.97,4)
      box(m.linen,0,h*.584,-d*.34,w,h*.83,d*.31,10)
      for(const s of sides){
        box(m.linen,s*(w/2-9),h*.379,0,18,h*.608,d,7.8)
        box(m.linen,s*(w-37)*.25,h*.331,d*.101,(w-37)*.5,h*.284,d*.75,9.45)
        box(m.pot,s*(w-37)*.25,h*.68,-d*.201,(w-37)*.5,h*.581,d*.25,9).rotation.x=-.21
        box(s>0?m.clay:m.moss,s*(w*.5-35),h*.66,d*.051,38,38,14,7).rotation.set(-.29,0,s*.26)
      }
      break
    }
    case 'door': {
      box(m.trim,0,h/2,0,w+6,h+4,d+3)
      box(m.joint,0,(h-2)/2,0,w-1,h-1.5,d+4)
      box(m.body,0,(h-2)/2,0,w-2,h-3,d+4.6,.25)
      for(const s of sides){
        cylinder(m.brass,w*.37,h*.435,s*(d*.5+5),2,2,4).rotation.x=PI/2
        box(m.brass,w*.31,h*.435,s*(d*.5+7),14,1.75,2.33,.67)
      }
      break
    }
    case 'window': {
      const frame=3.95
      for(const s of sides){
        box(m.trim,s*(w/2+1.2),h/2,0,4.5,h+8,d+5)
        box(m.trim,0,s*h/2+h/2,0,w+4,4,d+6)
        box(m.iron,s*(w/2-frame/2),h/2,.5,frame,h,d)
        box(m.iron,0,s*(h/2-frame/2)+h/2,.6,w,frame,d)
      }
      for(let k=1;k<3;k++)box(m.iron,(k/3-.5)*w,h/2,0,4,h,d-.6)
      box(m.wood,0,0,.2,w+13,3.2,d+11,.68)
      plane(m.glass,0,h/2,0,w,h)
      // The camera looks through real openings to a separate recessed panorama.
      // Panorama object is attached to the room along with the corresponding wall.
      break
    }
  }
  return batch(g)
}

function sideOf(o,{width:w,depth:d}) {
  const distances=[Math.abs(o.y),Math.abs(w-o.x),Math.abs(d-o.y),Math.abs(o.x)]
  return distances.indexOf(Math.min(...distances))
}

function makeShell(plan,m,kit) {
  const {width:w,depth:d,height:h}=plan.room
  const shell=new T.Group(), ceiling=new T.Group(), floor=new T.Group()
  const hall=isHall(plan),walls=[]
  if(outdoorPlan(plan)){
    shell.add(ceiling,floor)
    kit.decorate(plan,shell,ceiling,floor,walls)
    return {shell,ceiling,walls}
  }
  const f=parts(floor,m), c=parts(ceiling,m)
  const tile=plan.style.floor==='stone'
  if(!hall){
    f.box(tile?m.gray:m.planks,w/2,-3.5,d/2,w+12,7,d+12,0,false)
    if(tile) {
      const nx=Math.min(24,Math.ceil(w/105)), nz=Math.min(24,Math.ceil(d/105))
      for(let i=0;i<nx;i++)for(let k=0;k<nz;k++){
        const obj=f.box(m.floorTile,(i+.5)*w/nx,-.8,(k+.5)*d/nz,w/nx-.22,1.77,d/nz-.22,w*d>1250000?0:.22,false)
        if((i+k)%2===0)obj.rotation.y=PI
      }
    }
    c.box(m.ceiling,w/2,h+3.4,d/2,w+10,6.8,d+10,0,false)
    for(const x of [.155,.38,.625,.855])for(const z of [.235,.812]){
      c.cylinder(m.gray,x*w,h-.33,z*d,5.7,5.7,.56)
      c.cylinder(m.bulb,x*w,h-.7,z*d,4.83,4.83,.32)
      c.plane(m.pool,x*w,h-.99,z*d,50,50,PI/2)
    }
  }
  shell.add(batch(ceiling),batch(floor))
  for(let side=0;side<4;side++) {
    const sideWidth=side%2===0?w:d
    const wall=new T.Group()
    const {box,plane,add,cylinder}=parts(wall,m)
    const angle=-side*PI/2
    wall.position.set([w/2,w,w/2,0][side],0,[0,d/2,d,d/2][side])
    wall.rotation.y=angle
    const windows=plan.objects.filter(o=>o.type==='window'&&sideOf(o,plan.room)===side)
    const holes=windows.map(o=>{
      const center=(o.x-wall.position.x)*Math.cos(angle)-(o.y-wall.position.z)*Math.sin(angle)
      return {min:clamp(center-o.w/2,-sideWidth/2,sideWidth/2),max:clamp(center+o.w/2,-sideWidth/2,sideWidth/2),lo:clamp(o.z,0,h),hi:clamp(o.z+o.h,0,h)}
    })
    const xs=[...new Set([-sideWidth/2,sideWidth/2,...holes.flatMap(o=>[o.min,o.max])])].sort((a,b)=>a-b)
    holes.sort((a,b)=>a.lo-b.lo)
    for(let i=1;i<xs.length;i++){
      const x=(xs[i]+xs[i-1])/2
      let cursor=0
      const section=top=>{
        if(top>cursor)box(hall?m.silver:m.wall,x,(cursor+top)/2,-4,xs[i]-xs[i-1],top-cursor,8,0,!hall&&side===1)
      }
      // Merge overlapping vertical openings in this strip before tessellation.
      for(const hole of holes){
        if(x<hole.min||x>hole.max)continue
        section(hole.lo)
        cursor=Math.max(cursor,hole.hi)
      }
      section(h)
    }
    box(m.trim,0,5,1,sideWidth,10,2,.29,false)
    box(m.trim,0,h-2,1,sideWidth,4,2,.29,false)
    plane(m.soft,0,h-28,.23,sideWidth,56)
    plane(m.soft,0,19,.32,sideWidth,38,0,0,PI)
    plane(m.wallAO,0,.3,16,sideWidth,32,-PI/2)
    for(const a of [-1,1])plane(m.soft,a*(sideWidth/2-15),h/2,.19,h,30,0,0,-a*PI/2)
    if(holes.length) {
      // Keep the panorama parallel to the window, a little behind the frame.
      plane(hall?m.exteriorLight:m.exterior,0,h*.51,-78,sideWidth*2.28,h*1.52)
      for(const o of holes){
        if(hall||plan.environment==='office')continue
        const curtainHeight=h-9
        const curtainWidth=Math.min(61,(o.max-o.min)*.206)
        box(m.trim,(o.min+o.max)/2,h-4,16,o.max-o.min+curtainWidth*1.36,3,3,1.4,false)
        for(const s of [-1,1]) {
          const x=(s===-1?o.min:o.max)+s*curtainWidth*.066
          const cloth=new T.PlaneGeometry(curtainWidth,curtainHeight,68,12)
          const p=cloth.getAttribute('position')
          for(let i=0;i<p.count;i++) {
            const a=p.getX(i)/curtainWidth, b=p.getY(i)/curtainHeight
            p.setX(i,p.getX(i)*(1.02-.15*b)+2*Math.cos(6*b+a))
            p.setZ(i,5.7*Math.sin(a*PI*12+b*.39)+.88*Math.sin(a*PI*21-b*1.3))
          }
          cloth.computeVertexNormals()
          add(cloth,m.veil,x,h/2-1,18,false)
        }
      }
    } else if(side===3 && d>325&&!hall&&plan.environment!=='custom'){
      // Tiny relief print on the otherwise empty west wall.
      box(m.seatWood,0,h*.554,1.96,125,121,3.55,.51,false)
      box(m.chalk,0,h*.554,3.78,121,117,.55)
      box(m.pot,0,h*.554,4.12,97,93,.46)
      cylinder(m.clay,10,h*.554+12,4.39,27,27,.31,64).rotation.x=PI/2
      box(m.moss,-18,h*.554-16,4.59,38,47,.26)
    }
    walls.push(batch(wall));shell.add(wall)
  }
  kit.decorate(plan,shell,ceiling,floor,walls)
  return {shell,ceiling,walls}
}

function makeLighting(plan) {
  const {width:w,depth:d,height:h}=plan.room
  const night=plan.style.light==='night',day=plan.style.light==='day'
  const lights=new T.Group()
  lights.add(new T.HemisphereLight(night?0xa2bddb:0xf7f7fa,night?0xeaa86a:0xdeb794,night?.47:(day?1.74:1.48)))
  const fill=new T.DirectionalLight(night?0xffcf91:0xfff1d7,night?.32:.85)
  fill.position.set(w*.08,h,d*.96);fill.target.position.set(.53*w,68,.21*d)
  lights.add(fill,fill.target)
  const sun=new T.DirectionalLight(day?0xfff4df:0xffdfac,night?.16:(day?3.15:2.87))
  const span=Math.max(w,d,h)*.73
  sun.position.set(w*1.7,h*1.82,d*.91);sun.target.position.set(w*.27,0,d*.27)
  Object.assign(sun.shadow.camera,{left:-span,right:span,bottom:-span,top:span,near:3,far:span*6.7})
  sun.shadow.camera.updateProjectionMatrix()
  sun.castShadow=true
  sun.shadow.mapSize.set(2048,2048)
  sun.shadow.bias=-.00016; sun.shadow.normalBias=.49;sun.shadow.radius=3.6
  if(isHall(plan)||outdoorPlan(plan)){
    sun.position.set(w*.99,Math.max(w,d,h)*.98,d*.94)
    sun.target.position.set(w*.466,0,d*.37)
    sun.shadow.normalBias=span*.00083
    sun.shadow.radius=2
    sun.color.set(night?0x9aaff8:day?0xfff8ed:0xffca8d)
    sun.intensity=night?.69:2.41
    fill.color.set(night?0xadc7ef:0xdceaf8)
    lights.children[0].color.set(night?0x729de6:0xe4f0ff)
    lights.children[0].groundColor.set(night?0x8b6650:0xc9c3b7)
  }
  lights.add(sun,sun.target)
  const overTable=new T.PointLight(night?0xffb866:0xffda9d,0,390,2)
  const backsplash=new T.PointLight(day?0xffecd6:0xffbf6f,0,315,2)
  lights.add(overTable,backsplash)
  function move(plan) {
    const lamp=plan.objects.find(o=>o.type==='pendant')
    const cabinet=plan.objects.find(o=>o.type==='cabinet')
    overTable.intensity=lamp?(night?31600:(day?4600:13800)):0
    if(lamp)overTable.position.set(lamp.x,lamp.z-7,lamp.y)
    backsplash.intensity=cabinet?(night?13100:(day?2500:6170)):0
    if(cabinet){
      const a=T.MathUtils.degToRad(cabinet.rot)
      backsplash.position.set(cabinet.x-Math.sin(a)*80,cabinet.z+153,cabinet.y+Math.cos(a)*80)
    }
    const fire=plan.objects.find(o=>o.type==='campfire')
    if(fire){
      overTable.color.set(0xff872e)
      overTable.position.set(fire.x,fire.h+fire.z,fire.y)
      overTable.intensity=night?126000:28500
      overTable.distance=710
    }else overTable.color.set(night?0xffb866:0xffda9d)
  }
  move(plan)
  return {lights,move,dispose:()=>sun.shadow.dispose()}
}

function selectionFrame(o,material) {
  const g=new T.Group()
  const {w,d,h}=o, points=[],len=clamp(Math.min(w,d,h)*.21,6,17)
  for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1]){
    const p=V(x*(w/2+1.25),h/2+y*(h/2+1.25),z*(d/2+1.25))
    for(const offset of [V(-x*len,0,0),V(0,-y*len,0),V(0,0,-z*len)])
      points.push(p,p.clone().add(offset))
  }
  const frame=new T.LineSegments(new T.BufferGeometry().setFromPoints(points),material)
  frame.renderOrder=25
  g.add(frame)
  return g
}

// Invert the projections used in scripts/reconstruct.py. The depth pipeline
// recentres the vertex cloud before saving it, so aiming at the bounds centre
// alone would misalign foreground and distant features in an asymmetric scan.
export function scanCamera(item) {
  if(item?.data.type!=='asset'||!String(item.data.source||'').startsWith('Depth Anything'))return null
  let surface
  item.node.updateWorldMatrix(true,true)
  item.node.traverse(child=>{if(child.isMesh&&child.geometry.attributes.uv)surface=child})
  if(!surface)return null
  const {position,uv}=surface.geometry.attributes
  const local=item.node.matrixWorld.clone().invert().multiply(surface.matrixWorld)
  const p=V(0,0,0)
  const fit=(axis,zc=0)=>{
    let n=0,sum=0,yy=0,xx=0,xy=0
    const stride=Math.max(1,Math.floor(position.count/7000))
    for(let i=0;i<position.count;i+=stride){
      p.fromBufferAttribute(position,i).applyMatrix4(local)
      const x=axis==='x'?(uv.getX(i)-.5)*1.274:(.5-uv.getY(i))*(zc-p.z)
      const y=axis==='x'?p.x+x*p.z:p.y
      n++;sum+=x;yy+=y;xx+=x*x;xy+=x*y
    }
    const slope=(n*xy-sum*yy)/(n*xx-sum*sum)
    return [(yy-slope*sum)/n,slope]
  }
  const [x,z]=fit('x'),[y,ky]=fit('y',z)
  if(![x,y,z,ky].every(Number.isFinite)||ky<.12||ky>7||z<.01)return null
  const worldPoint=depth=>V(x,y,depth).applyMatrix4(item.node.matrixWorld)
  return {position:worldPoint(z),target:worldPoint(0),vertical:ky/2,horizontal:.637}
}

function panoramaEye(item) {
  const {node,data}=item
  node.updateWorldMatrix(true,true)
  const center=node.localToWorld(V(0,data.h*.5,0))
  // The importer normalizes the mesh around its bounds. A single very near
  // wall skews that box, so recover the acquisition axis from the source mesh.
  let surface,eye
  node.traverse(obj=>{
    if(!surface&&obj.isMesh&&obj.geometry.attributes.uv)surface=obj
    const point=obj.userData.eyeM
    if(!eye&&Array.isArray(point)&&point.length===3&&point.every(Number.isFinite)){
      eye=obj.localToWorld(V(...point))
    }
  })
  if(eye)return eye
  if(surface){
    const axis=V(0,0,0).applyMatrix4(surface.matrixWorld)
    const local=node.worldToLocal(axis.clone())
    if(Math.abs(local.x)<data.w*.499&&Math.abs(local.z)<data.d*.499){
      center.x=axis.x;center.z=axis.z
    }
  }
  return center
}

export function createRoom(container,{onSelect=()=>{},onFps=()=>{}}={}) {
  const renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'})
  const canvas=renderer.domElement
  Object.assign(canvas.style,{display:'block',width:'100%',height:'100%',outline:'none',touchAction:'none'})
  canvas.setAttribute('aria-label','3D 실내 보기')
  canvas.tabIndex=0
  container.appendChild(canvas)
  const photo=document.createElement('img')
  photo.alt='';photo.hidden=true
  Object.assign(photo.style,{position:'absolute',inset:0,width:'100%',height:'100%',objectFit:'contain',opacity:'.45',pointerEvents:'none'})
  container.appendChild(photo)
  function setBackdrop(url){
    if(url&&/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(url)){photo.src=url;photo.hidden=false}
    else {photo.hidden=true;photo.removeAttribute('src')}
  }
  const overlay=document.createElement('div')
  Object.assign(overlay.style,{position:'absolute',inset:0,pointerEvents:'none',overflow:'hidden'})
  container.appendChild(overlay)
  renderer.outputColorSpace=T.SRGBColorSpace
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  renderer.shadowMap.autoUpdate=false
  const world=new T.Scene()
  world.background=new T.Color(0xe5dfd5)
  const camera=new T.PerspectiveCamera(52,1,1.2,16000)
  const pmrem=new T.PMREMGenerator(renderer), studio=new RoomEnvironment()
  const environment=pmrem.fromScene(studio,.045)
  world.environment=environment.texture
  studio.dispose();pmrem.dispose()

  const controls=new OrbitControls(camera,canvas)
  controls.minDistance=48
  controls.enableDamping=true
  controls.dampingFactor=.143
  controls.rotateSpeed=.63
  controls.panSpeed=.68
  controls.zoomSpeed=.8
  controls.minPolarAngle=.018
  controls.maxPolarAngle=PI*.57
  const frameMat=new T.LineBasicMaterial({color:0xfff6cd,transparent:true,opacity:.96,depthTest:false,depthWrite:false,toneMapped:false})
  const textures=new Map(), meshes=new Map(), pressed=new Set(),ray=new T.Raycaster()
  // Keep full, independently selectable nodes for editing and GLB export.
  // Repeated parts render once per matching geometry through an instance list.
  const instanced=[],instancedTypes=new Set(['robot','chair','column','rack','crate','bench','lamp','desk','partition','table','pendant','machine','conveyor','box','cylinder','sphere'])
  ray.layers.enable(31)
  function clearInstances(){
    for(const {mesh,originals} of instanced){
      for(const part of originals)part.layers.set(0)
      mesh.removeFromParent()
      mesh.dispose()
    }
    instanced.length=0
  }
  function updateInstances(all=false) {
    for(const {mesh,originals,dynamic} of instanced){
      if(!all&&!dynamic)continue
      for(let i=0;i<originals.length;i++)mesh.setMatrixAt(i,originals[i].matrixWorld)
      mesh.instanceMatrix.needsUpdate=true
    }
  }
  function batchInstances(){
    if(meshes.size<18)return
    const buckets=new Map()
    for(const {node,data,signature} of meshes.values()){
      if(!instancedTypes.has(data.type))continue
      let index=0
      node.updateWorldMatrix(true,true)
      node.traverse(child=>{
        if(!child.isMesh||child.material.transparent||[materials.idle,materials.running,materials.fault].includes(child.material))return
        const key=signature+':'+(node.variant??'')+':'+(index++)+':'+child.material.uuid
        if(!buckets.has(key))buckets.set(key,{dynamic:!!node.motion,originals:[]})
        buckets.get(key).originals.push(child)
      })
    }
    for(const batch of buckets.values()){
      const {originals,dynamic}=batch
      if(originals.length<3)continue
      const [first]=originals
      if(!originals.every(o=>o.geometry.attributes.position.count===first.geometry.attributes.position.count))continue
      const mesh=new T.InstancedMesh(first.geometry,first.material,originals.length)
      mesh.castShadow=first.castShadow;mesh.receiveShadow=first.receiveShadow
      for(const part of originals)part.layers.set(31)
      if(dynamic){mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)}
      world.add(mesh);instanced.push({...batch,mesh})
    }
    updateInstances(true)
  }
  let scene=null,materials=null,structure=null,lighting=null,filterKey='',wallKey='',colorKey='',kit=null
  let simulation={running:false,devices:{},showStatus:false,speed:1},lastShadow=-1,lastLabels=-1
  const badges=new Map()
  let selected=null,outline=null,mode='orbit',drag=null,disposed=false,ticker=0
  let walkYaw=0,walkPitch=0,bench=null,active=true
  let previous=performance.now(),frames=0,fpsStart=previous,photoLens=null,scanOnly=false,panorama=false
  let awakeUntil=previous+3200, idle=false
  function wake(){
    if(idle){frames=0; fpsStart=performance.now(); idle=false}
    awakeUntil=performance.now()+2600
  }
  controls.addEventListener('change',wake)
  const orbitHome=()=> {
    if(scanOnly){
      const o=scene.objects[0]
      if(panorama){
        const target=V(o.x,o.z+o.h*.5,o.y)
        const span=Math.max(o.w,o.h,o.d)
        const offset=V(-.32,.66,1).normalize().multiplyScalar(span*1.64)
        return {position:target.clone().add(offset),target}
      }
      const view=scanCamera(meshes.get(o.id))
      if(view)return view
    }
    const view=overview(scene)
    if(view)return view
    const {width:w,depth:d,height:h}=scene.room
    const table=scene.objects.find(o=>o.type==='table')
    const yShift=table?clamp(table.y-d*.602,0,d*.2):0
    const small=Math.min(w/660,d/560,1)
    const end=d+Math.min(125,w*.19)+yShift*.33
    return {
      position:V(w*.213,Math.min(h*.75,145+10*small),end),
      target:V(.548*w,Math.min(h*.52,114),.338*d+yShift*.7)
    }
  }
  function setFov() {
    const a=camera.aspect
    camera.fov=(mode==='walk')?68:clamp(T.MathUtils.radToDeg(2*Math.atan(.701/a)),48.8,65)
    if(mode==='walk'&&panorama)camera.fov=clamp(T.MathUtils.radToDeg(2*Math.atan(.95/a)),38,78)
    if(photoLens&&mode==='orbit')camera.fov=T.MathUtils.radToDeg(2*Math.atan(1.035*Math.max(photoLens.horizontal/a,photoLens.vertical)))
    camera.updateProjectionMatrix()
  }
  function reset() {
    wake()
    if(!scene||bench)return
    const {width:w,depth:d,height:h}=scene.room
    const home=orbitHome()
    photoLens=home.vertical?home:null
    controls.minDistance=photoLens?Math.min(48,photoLens.position.distanceTo(photoLens.target)*.06):48
    camera.far=Math.max(16000,Math.max(w,d,h)*8)
    camera.near=mode==='walk'?1.2:Math.max(1.2,Math.max(w,d,h)*.00038)
    if(mode==='walk'){
      camera.position.set(w*.19,Math.min(159,h*.79),d*.91)
      if(scene.environment==='camp')camera.position.set(w*.399,164,d*.766)
      if(scene.environment==='city')camera.position.set(w/3+343,171,d*.87)
      if(scene.environment==='station')camera.position.set(w*.256,163,d*.76)
      if(isHall(scene)&&scene.environment!=='station')camera.position.set(w*.272,171,d*.857)
      walkYaw=-.51;walkPitch=-.098
      if(scene.environment==='city'){walkYaw=-.116;walkPitch=.121}
      if(panorama){
        const item=meshes.get(scene.objects[0].id)
        camera.position.copy(panoramaEye(item))
        camera.near=Math.min(.9,item.data.d*.002)
        walkYaw=item.node.rotation.y;walkPitch=0
      }
      camera.rotation.set(walkPitch,walkYaw,0,'YXZ')
    } else {
      controls.maxDistance=2.4*Math.max(w,d,h)
      controls.enableDamping=false;controls.update()
      camera.position.copy(home.position)
      controls.target.copy(home.target);controls.update();controls.enableDamping=true
    }
    setFov()
  }
  function top(){
    if(bench||!scene)return
    setMode('orbit')
    photoLens=null;setFov()
    const {width:w,depth:d,height:h}=scene.room
    const distance=Math.max(w/Math.max(.2,camera.aspect),d)*.58/Math.tan(camera.fov*PI/360)+h
    camera.position.set(w*.5,distance,d*.5+distance*.0181)
    controls.target.set(w*.5,0,d*.5)
    controls.maxDistance=Math.max(controls.maxDistance,distance*1.2)
    camera.far=Math.max(camera.far,distance*2);camera.updateProjectionMatrix()
    controls.update();wake()
  }
  function focus(id) {
    const obj=meshes.get(id)
    if(!obj||bench||mode!=='orbit')return
    photoLens=scanCamera(obj);setFov()
    const {w,h,d}=obj.data
    const radius=Math.max(w,d,h,2)
    const distance=radius*.78/(Math.tan(camera.fov*PI/360)*Math.min(1,camera.aspect))
    const center=obj.node.position.clone()
    center.y+=h*.463
    const angle=obj.node.rotation.y
    const offset=V(-.48,.43,1).applyAxisAngle(V(0,1,0),angle).normalize().multiplyScalar(distance)
    if(obj.side!=null){
      offset.x=scene.room.width/2-center.x
      offset.z=scene.room.depth/2-center.z
      offset.y=distance*.15
      offset.normalize().multiplyScalar(distance)
    }
    controls.enableDamping=false;controls.update()
    controls.minDistance=Math.min(48,distance*.6)
    camera.near=Math.min(camera.near,distance*.008)
    camera.updateProjectionMatrix()
    camera.position.copy(center).add(offset)
    if(photoLens){camera.position.copy(photoLens.position);center.copy(photoLens.target)}
    controls.target.copy(center);controls.update();controls.enableDamping=true
    wake()
  }
  function setMode(value) {
    if(bench)return
    mode=value==='walk'?'walk':'orbit'
    controls.enabled=mode==='orbit'
    canvas.style.cursor=mode==='walk'?'crosshair':'grab'
    pressed.clear();reset()
    if(mode==='walk')canvas.focus({preventScroll:true})
  }
  function resize() {
    wake()
    const width=container.clientWidth,height=container.clientHeight
    active=width>1&&height>1
    if(disposed||!active)return
    camera.aspect=width/height
    setFov()
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.75))
    renderer.setSize(width,height,false)
    frames=0;fpsStart=performance.now()
  }
  const observer=new ResizeObserver(resize)
  observer.observe(container);resize()
  function remove(node) {
    if(!node)return
    node.removeFromParent()
    node.traverse(obj=>{
      obj.geometry?.dispose()
      if(obj.disposeMaterial)obj.material?.dispose()
    })
  }
  function select(id) {
    wake()
    selected=id||null
    remove(outline);outline=null
    if(!selected||!scene)return
    const o=scene.objects.find(o=>o.id===id)
    if(!o||!meshes.has(id)){selected=null;return}
    outline=selectionFrame(o,frameMat)
    meshes.get(id).node.add(outline)
  }
  function clearMeshes(){
    remove(outline);outline=null
    meshes.forEach(({node})=>remove(node));meshes.clear()
  }
  function setScene(value) {
    wake()
    clearInstances()
    const prevRoom=filterKey
    scene=value
    const colors=JSON.stringify([value.style,value.environment||'kitchen'])
    scanOnly=value.environment==='custom'&&value.openRoof&&value.objects.length===1&&
      value.objects[0].type==='asset'&&/^(Depth Anything|Four views)/.test(String(value.objects[0].source||''))
    panorama=scanOnly&&String(value.objects[0].source).startsWith('Four views')
    const area=JSON.stringify([value.room,value.environment||'kitchen',scanOnly?value.objects[0].assetId:null])
    const walls=JSON.stringify(value.objects.filter(o=>['window','conveyor','rack'].includes(o.type)))
    const refresh=colors!==colorKey
    if(refresh){
      clearMeshes()
      if(materials)Object.values(materials).forEach(mat=>mat.dispose())
      materials=buildMaterials(value.style,textures)
      kit=createScenery(materials,textures,value.style,{parts,batch,texture,random})
      const night=value.style.light==='night',day=value.style.light==='day'
      renderer.toneMappingExposure=night?.84:(day?1.08:1.07)
      world.environmentIntensity=night?.14:(day?.44:.35)
      world.background=new T.Color(outdoorPlan(value)?(night?0x0b1e36:day?0xbddaf0:0xe7c29b):isHall(value)?0xdde6ea:0xe5dfd5)
      world.fog=outdoorPlan(value)?new T.Fog(world.background,Math.max(value.room.width,value.room.depth)*1.62,Math.max(value.room.width,value.room.depth)*3.63):null
      colorKey=colors
    }
    if(refresh||prevRoom!==area||wallKey!==walls){
      if(structure)remove(structure.shell)
      structure=makeShell(scene,materials,kit)
      structure.shell.visible=!scanOnly
      world.add(structure.shell)
      wallKey=walls
    }
    if(refresh||prevRoom!==area){
      if(lighting){world.remove(lighting.lights);lighting.dispose()}
      lighting=makeLighting(scene)
      world.add(lighting.lights)
    } else lighting.move(scene)
    filterKey=area
    const live=new Set(value.objects.map(o=>o.id))
    for(const [id,mesh] of meshes)if(!live.has(id)){remove(mesh.node);meshes.delete(id)}
    for(const o of value.objects){
      const signature=JSON.stringify([o.type,o.w,o.d,o.h,o.color,o.assetId,o.parts,o.source,value.environment])
      let item=meshes.get(o.id)
      if(!item||item.signature!==signature||item.placeholder){
        if(item)remove(item.node)
        let node,placeholder=false
        if(o.type==='asset'||o.type==='assembly'){
          node=customObject(o)
          node.traverse(t=>{
            if(t.isMesh&&t.geometry.getAttribute('position')&&!t.geometry.getAttribute('normal'))t.geometry.computeVertexNormals()
            if(t.isMesh&&t.material?.isMeshBasicMaterial&&/^(Depth Anything|Four views)/.test(String(o.source||''))){
              t.material=t.material.clone()
              t.material.toneMapped=false
              t.disposeMaterial=true
            }
          })
          if(o.type==='assembly')node.traverse(t=>{if(t.isMesh)t.disposeMaterial=true})
          if(o.type==='asset'&&node.children[0]?.material?.wireframe) {
            node.children[0].disposeMaterial=true;placeholder=true
          }
        }else{
          node=kit.object(o,value.environment)
          if(!node){
            node=furniture(o,materials)
            if(o.color){
              const eligible=new Set(['body','front','panel','wood','table','seatWood','edgeWood','linen','satin','shade','pot','marble'].map(k=>materials[k]))
              node.traverse(t=>{if(eligible.has(t.material))t.material=kit.tint(o)})
            }
          }
        }
        node.userData.id=o.id
        item={node,signature,placeholder,time:0}
        meshes.set(o.id,item);world.add(node)
      }
      item.data=o
      item.lane=laneMotion(o,value)
      item.node.position.set(o.x,o.z,o.y)
      item.lane?.apply(item.node,item.time)
      item.node.rotation.y=-T.MathUtils.degToRad(o.rot)
      item.side=(o.type==='window'||o.type==='door')?sideOf(o,value.room):null
    }
    batchInstances()
    renderer.shadowMap.needsUpdate=true
    select(selected)
    setSimulation({})
    if(prevRoom!==area)reset()
  }
  function updateWalls(){
    const {width:w,depth:d,height:h}=scene.room
    const {x,y,z}=camera.position
    const visible=[z>1.3,x<w-1.3,z<d-1.3,x>1.3]
    structure.ceiling.visible=!scene.openRoof&&y<h-1.4
    structure.walls.forEach((wall,i)=>{
      if(wall.visible!==visible[i])renderer.shadowMap.needsUpdate=true
      wall.visible=visible[i]
    })
    for(const obj of meshes.values())if(obj.side!==null)obj.node.visible=visible[obj.side]
  }
  function pick(e){
    const rect=canvas.getBoundingClientRect()
    const point=new T.Vector2((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2)
    ray.setFromCamera(point,camera)
    const candidates=[],owners=new Map()
    for(const {node,data} of meshes.values())if(node.visible)node.traverseVisible(child=>{
      if(child.isMesh&&(!child.material.transparent||child.material===materials.glass||data.type==='asset')){
        candidates.push(child);owners.set(child,node.userData.id)
      }
    })
    const found=ray.intersectObjects(candidates,false)[0]
    const id=owners.get(found?.object)||null
    select(id)
    onSelect(id)
  }
  function pointerdown(e){
    wake()
    if(bench||e.button!==0||!e.isPrimary)return
    canvas.focus({preventScroll:true})
    if(mode==='walk')canvas.setPointerCapture(e.pointerId)
    drag={x:e.clientX,y:e.clientY,id:e.pointerId,yaw:walkYaw,pitch:walkPitch}
    canvas.style.cursor='grabbing'
  }
  function pointermove(e){
    if(!drag||e.pointerId!==drag.id||mode!=='walk')return
    walkYaw=drag.yaw-(e.clientX-drag.x)*.004
    walkPitch=clamp(drag.pitch-(e.clientY-drag.y)*.004,-1.46,1.46)
  }
  function pointerup(e){
    if(!drag||drag.id!==e.pointerId)return
    const click=e.type==='pointerup' && Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<4
    drag=null;canvas.style.cursor=mode==='walk'?'crosshair':'grab'
    if(click&&!bench)pick(e)
  }
  function key(e){
    if(mode!=='walk'||bench||e.ctrlKey||e.metaKey||e.altKey)return
    if(!['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowRight','ArrowDown','ShiftLeft','ShiftRight'].includes(e.code))return
    if(e.target!==canvas&&e.target!==document.body)return
    e.preventDefault()
    if(e.type==='keydown')pressed.add(e.code)
    else pressed.delete(e.code)
  }
  const clearKeys=()=>pressed.clear()
  const events=[[canvas,'pointerdown',pointerdown],[canvas,'pointermove',pointermove],[canvas,'pointerup',pointerup],[canvas,'pointercancel',pointerup],
    [window,'keydown',key],[window,'keyup',key],[window,'blur',clearKeys],[canvas,'blur',clearKeys]]
  events.forEach(([el,event,fn])=>el.addEventListener(event,fn))
  function stepWalk(dt) {
    const has=(a,b)=>Number(pressed.has(a)||pressed.has(b))
    const move=has('KeyW','ArrowUp')-has('KeyS','ArrowDown')
    const strafe=has('KeyD','ArrowRight')-has('KeyA','ArrowLeft')
    const step=panorama?clamp(Math.min(scene.room.width,scene.room.depth)/1800,.08,.61):clamp(Math.min(scene.room.width,scene.room.depth)/980,1,4.8)
    const speed=step*dt*(has('ShiftLeft','ShiftRight')?324:145)/Math.max(1,Math.hypot(move,strafe))
    const {width:w,depth:d}=scene.room, p=camera.position
    if(move||strafe) {
      p.x=clamp(p.x+speed*(strafe*Math.cos(walkYaw)-move*Math.sin(walkYaw)),14,w-14)
      p.z=clamp(p.z+speed*(-strafe*Math.sin(walkYaw)-move*Math.cos(walkYaw)),14,d-14)
    }
    camera.rotation.set(walkPitch,walkYaw,0,'YXZ')
  }
  function setSimulation(next={}){
    simulation={...simulation,...next}
    simulation.devices??={}
    simulation.speed=clamp(Number(simulation.speed)||0,0,8)
    const keep=new Set()
    for(const [id,item] of meshes){
      const data=Object.hasOwn(simulation.devices,id)?simulation.devices[id]:null
      const status=['running','fault','idle'].includes(data?.state)?data.state:simulation.running?'running':'idle'
      item.status=status
      item.factor=data?.utilization==null?1:clamp(Number(data.utilization)||0,0,100)*.01
      item.node.signal?.(status)
      if(!data||!simulation.showStatus)continue
      keep.add(id)
      let badge=badges.get(id)
      if(!badge){
        badge=document.createElement('div')
        const text=document.createElement('span')
        const light=document.createElement('span')
        Object.assign(badge.style,{position:'absolute',alignItems:'center',display:'flex',gap:'6px',left:0,top:0,
          whiteSpace:'nowrap',color:'#f2f7ff',fontSize:'11px',fontWeight:600,letterSpacing:'0',lineHeight:'16px',
          fontVariantNumeric:'tabular-nums',borderRadius:'7px',boxShadow:'0 3px 9px #091d332f',
          padding:'4px 8px',border:'1px solid #c5d8e537',background:'#122333e6'})
        Object.assign(light.style,{display:'block',width:'7px',height:'7px',borderRadius:'50%',flexShrink:'0'})
        text.style.overflow='hidden';text.style.textOverflow='ellipsis';text.style.maxWidth='161px'
        badge.appendChild(light);badge.appendChild(text)
        overlay.appendChild(badge);badges.set(id,badge)
      }
      const pct=Number.isFinite(data.utilization)?' '+Math.round(data.utilization)+'%':''
      const temp=Number.isFinite(data.temperature)?' · '+Math.round(data.temperature)+'°C':''
      const label=String(item.data.label).slice(0,10)
      badge.firstChild.style.background={running:'#30edac',idle:'#ffce66',fault:'#ff6557'}[status]
      badge.style.borderColor=status==='fault'?'#ff6b60':'#c5d8e537'
      badge.lastChild.textContent=label+(data.source==='stale'?' · 수신 지연':data.source==='waiting'?' · 수신 대기':status==='fault'?' · 오류':status==='idle'?' · 대기':'')+pct+temp
    }
    for(const [id,badge] of badges)if(!keep.has(id)){badge.remove();badges.delete(id)}
    lastLabels=-1;wake()
  }
  const marker=V(0,0,0)
  function layoutBadges(now){
    if(!badges.size)return
    overlay.hidden=!!bench
    if(bench||(lastLabels>=0&&now-lastLabels<50))return
    lastLabels=now
    const width=container.clientWidth,height=container.clientHeight,occupied=[]
    const priority=id=>id===selected?-1:meshes.get(id)?.status==='fault'?0:1
    for(const [id,badge] of [...badges].sort(([a],[b])=>priority(a)-priority(b))){
      const item=meshes.get(id)
      if(!item?.node.visible){badge.style.visibility='hidden';continue}
      marker.copy(item.node.position)
      marker.y+=item.data.h+Math.min(item.data.h*.12,38)
      marker.project(camera)
      const x=Math.round((marker.x+1)*width*.5),y=Math.round((1-marker.y)*height*.5)-15
      if(marker.z>1||marker.z< -1||x<86||x>width-86||y<60||y>height-35||
        occupied.some(([cx,cy])=>Math.abs(cx-x)<191&&Math.abs(cy-y)<31)){
        badge.style.visibility='hidden'
      }else{
        badge.style.visibility='visible'
        badge.style.transform='translate('+x+'px,'+y+'px) translate(-50%,-50%)'
        occupied.push([x,y])
      }
    }
  }
  function animate(dt,now){
    if(!simulation.running||!simulation.speed)return
    let moved=false
    for(const item of meshes.values()){
      if(item.status!=='running'||!item.factor||(!item.node.motion&&!item.lane))continue
      const controller=item.lane?.parent?meshes.get(item.lane.parent):null
      if(controller?.status&&controller.status!=='running')continue
      const scale=Math.min(controller?.factor??1,item.factor)
      if(!scale)continue
      item.time+=dt*scale*simulation.speed
      item.node.motion?.(item.time)
      item.lane?.apply(item.node,item.time)
      if(instanced.length&&item.node.motion)item.node.updateWorldMatrix(true,true)
      moved=true
    }
    if(moved&&instanced.length)updateInstances()
    if(moved&&now-lastShadow>=80){
      renderer.shadowMap.needsUpdate=true
      lastShadow=now
    }
    if(moved)wake()
  }
  function benchmark({width=0,height=0}={}){
    wake()
    if(bench)return bench.promise
    if(disposed||!scene||!active||document.hidden)return Promise.reject(new Error('3D 보기를 열어 주세요.'))
    const fixed=Number.isInteger(width)&&Number.isInteger(height)&&width>=320&&height>=200&&width<=3840&&height<=2160
    if(fixed) {
      renderer.setPixelRatio(1)
      renderer.setSize(width,height,false)
      canvas.style.objectFit='contain'
      canvas.style.backgroundColor='#1d201e'
      camera.aspect=width/height
    }
    let resolve,reject
    const promise=new Promise((res,rej)=>{resolve=res;reject=rej})
    bench={start:performance.now(),last:0,times:[],resolve,reject,promise,position:camera.position.clone(),
      q:camera.quaternion.clone(),fov:camera.fov,home:orbitHome(),width:canvas.width,height:canvas.height,fixed}
    controls.enabled=false;pressed.clear()
    camera.fov=scanOnly&&bench.home.vertical?T.MathUtils.radToDeg(2*Math.atan(1.035*Math.max(.637/camera.aspect,bench.home.vertical))):clamp(T.MathUtils.radToDeg(2*Math.atan(.701/camera.aspect)),48.8,65)
    camera.updateProjectionMatrix()
    return promise
  }
  function finishTest(error){
    wake()
    const b=bench
    if(!b)return
    bench=null
    camera.position.copy(b.position);camera.quaternion.copy(b.q)
    camera.fov=b.fov;camera.updateProjectionMatrix()
    if(b.fixed){
      canvas.style.objectFit='';canvas.style.backgroundColor=''
      resize()
    }
    controls.enabled=mode==='orbit'
    if(error){b.reject(new Error(error));return}
    const total=b.times.reduce((a,c)=>a+c,0),count=b.times.length
    const slow=b.times.sort((a,c)=>c-a).slice(0,Math.ceil(count*.01))
    b.resolve({avg:1000*count/total,low1:1000*slow.length/slow.reduce((a,c)=>a+c,0),
      frames:count,duration:total/1000,width:b.width,height:b.height})
  }
  function benchmarkFrame(now){
    const b=bench
    if(canvas.width!==b.width||canvas.height!==b.height||document.hidden||!active){
      finishTest('측정 중 화면이 변경되었습니다. 다시 시도해 주세요.');return
    }
    const elapsed=now-b.start
    const t=(elapsed-1000)/8000*2*PI
    camera.position.copy(b.home.position)
    camera.position.x+=Math.sin(t)*scene.room.width*.139
    camera.position.y+=Math.sin(t*2)*7
    camera.position.z-=(1-Math.cos(t))*scene.room.depth*.115
    camera.lookAt(b.home.target)
    if(elapsed<1000)return
    if(b.last)b.times.push(now-b.last)
    b.last=now
    if(elapsed>=9000&&b.times.length>1)finishTest()
  }
  const visibility=()=>{if(document.hidden&&bench)finishTest('측정 중 창이 숨겨졌습니다. 다시 시도해 주세요.')}
  document.addEventListener('visibilitychange',visibility)
  function render(now) {
    if(disposed)return
    ticker=requestAnimationFrame(render)
    const dt=Math.min(.07,(now-previous)/1000);previous=now
    if(bench)benchmarkFrame(now)
    if(!scene||!active||document.hidden)return
    animate(dt,now)
    if(!bench && (pressed.size || drag))wake()
    if(!bench && now>awakeUntil){
      if(!idle){idle=true;onFps(null)}
      return
    }
    if(!bench){
      if(mode==='orbit'){
        controls.update()
        if(camera.position.y<8)camera.position.y=8
      } else stepWalk(dt)
    }
    updateWalls()
    renderer.render(world,camera)
    layoutBadges(now)
    frames++
    if(now-fpsStart>=800){
      onFps(1000*frames/(now-fpsStart))
      frames=0;fpsStart=now
    }
  }
  ticker=requestAnimationFrame(render)
  function captureViews(){
    if(disposed||!scene||!active)throw Error('3D 보기를 열어 주세요.')
    const original=camera.clone()
    try{
      const {width:w,depth:d,height:h}=scene.room
      if(mode!=='walk')camera.position.set(w*.45,Math.min(160,h*.8),d*.43)
      camera.aspect=1;camera.fov=90;camera.updateProjectionMatrix()
      renderer.setPixelRatio(1);renderer.setSize(900,900,false)
      if(outline)outline.visible=false
      updateWalls()
      return [0,1,2,3].map(i=>{
        camera.rotation.set(0,-i*PI/2,0,'YXZ')
        renderer.render(world,camera)
        return canvas.toDataURL('image/jpeg',.87).split(',')[1]
      })
    }finally{
      camera.copy(original)
      if(outline)outline.visible=true
      resize();updateWalls();wake()
    }
  }
  function capture(fhd=false){
    if(disposed||!scene||!active)throw new Error('3D 보기를 열어 주세요.')
    try{
      if(fhd){
        camera.aspect=1920/1080;setFov()
        renderer.setPixelRatio(1);renderer.setSize(1920,1080,false)
      }
      if(outline)outline.visible=false
      updateWalls()
      renderer.render(world,camera)
      return canvas.toDataURL('image/jpeg',.94)
    }finally{
      if(outline)outline.visible=true
      if(fhd)resize()
      wake()
    }
  }
  function dispose(){
    if(disposed)return
    disposed=true;cancelAnimationFrame(ticker)
    if(bench)finishTest('측정이 취소되었습니다.')
    document.removeEventListener('visibilitychange',visibility)
    observer.disconnect()
    events.forEach(([el,event,fn])=>el.removeEventListener(event,fn))
    controls.removeEventListener('change',wake)
    controls.dispose()
    clearInstances()
    clearMeshes()
    if(structure)remove(structure.shell)
    lighting?.dispose()
    frameMat.dispose()
    environment.dispose()
    textures.forEach(map=>map.dispose())
    if(materials)Object.values(materials).forEach(m=>m.dispose())
    renderer.dispose();canvas.remove();photo.remove();overlay.remove();badges.clear()
  }
  async function model(){
    const {GLTFExporter}=await import('three/addons/exporters/GLTFExporter.js')
    const root=new T.Group()
    root.name='TwinStudio'
    root.scale.setScalar(.01) // authoring centimeters -> glTF meters
    const shell=structure.shell.clone()
    shell.name='Architecture'
    ;['Ceiling','Floor','Wall_Back','Wall_Right','Wall_Front','Wall_Left'].forEach((name,i)=>{
      if(shell.children[i])shell.children[i].name=name
    })
    shell.traverse(o=>{o.visible=true})
    if(scene.openRoof)shell.children[0]?.removeFromParent()
    if(!scanOnly)root.add(shell)
    for(const {node} of meshes.values()){
      const group=node.clone()
      group.visible=true
      group.name=node.userData.id
      root.add(group)
    }
    const fakeShadows=new Set(['shadow','contact','wallAO','soft','led','pool'].map(k=>materials[k]))
    const omit=[]
    root.traverse(o=>{if(o.isLine||fakeShadows.has(o.material)||o.userData.omit||o.isLight)omit.push(o)})
    omit.forEach(o=>o.removeFromParent())
    const stage=new T.Scene()
    stage.add(root)
    const cameraCopy=camera.clone()
    cameraCopy.name=scene.environment&&scene.environment!=='kitchen'?'StudioView':'KitchenView'
    // The editor hides walls between the camera and the room. An exported
    // model has all four, so move any outside orbit camera into the doorway.
    const {width:w,depth:d,height:h}=scene.room
    const p=cameraCopy.position
    if(!scanOnly&&!outdoorPlan(scene)&&(p.x<12||p.x>w-12||p.z<12||p.z>d-12||p.y>h-12)){
      p.set(.19*w,Math.min(159,.79*h),d-22)
      cameraCopy.lookAt(.56*w,110,d*.39)
      cameraCopy.fov=66
    }
    cameraCopy.aspect=16/9
    cameraCopy.position.multiplyScalar(.01)
    cameraCopy.near*=.01
    cameraCopy.far*=.01
    cameraCopy.updateProjectionMatrix()
    stage.add(cameraCopy)
    stage.updateMatrixWorld(true)
    return new GLTFExporter().parseAsync(stage,{binary:true,onlyVisible:false,maxTextureSize:2048})
  }
  return {setScene,select,setMode,reset,dispose,resize,benchmark,capture,captureViews,model,setSimulation,top,setBackdrop,focus}
}
