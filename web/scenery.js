// Procedural props in centimetres. All moving parts pivot in their own local
// frame. Transforms under these pivots are intentionally preserved for GLB.
import * as T from 'three'

const V=(x,y,z)=>new T.Vector3(x,y,z),PI=Math.PI,S=[-1,1]
const clamp=T.MathUtils.clamp
const hash=s=>Array.from(s).reduce((x,c)=>(x*33+c.charCodeAt(0))>>>0,111)
const hallTypes=new Set(['factory','warehouse','station'])
export const outdoorPlan=p=>p.environment==='city'||p.environment==='camp'
export const isHall=p=>hallTypes.has(p.environment)

export function createScenery(m,textures,style,{parts,batch,texture,random}){
  const mat=(color,roughness=.62,metalness=.1,props={})=>new T.MeshStandardMaterial({color,roughness,metalness,...props})
  const lit=color=>new T.MeshBasicMaterial({color,toneMapped:false})
  const night=style.light==='night'
  const painted=(key,w,h,draw)=>{
    if(!textures.has(key))textures.set(key,texture(w,h,draw))
    return textures.get(key)
  }
  const sign=(label,background='#18354a',color='#fff')=>{
    const key='sign:'+label+background+color
    if(!m[key])m[key]=mat(0xffffff,.62,.02,{map:painted(key,512,128,(c,w,h)=>{
      c.fillStyle=background;c.fillRect(0,0,w,h)
      c.fillStyle=color;c.font='700 78px Arial, sans-serif'
      c.textAlign='center';c.textBaseline='middle';c.fillText(label,w*.5,h*.54,w-46)
    })})
    return m[key]
  }
  const concrete=painted('concrete',512,512,(c,w,h)=>{
    const rand=random(95)
    c.fillStyle='#c7ccce';c.fillRect(0,0,w,h)
    for(let i=0;i<45000;i++){
      c.fillStyle=rand()>.5?'rgba(255,255,255,.095)':'rgba(34,56,63,.052)'
      c.fillRect(rand()*w,rand()*h,rand()*3,rand()*3)
    }
    c.strokeStyle='rgba(53,64,72,.22)';c.lineWidth=2;c.strokeRect(0,0,w,h)
  })
  const hazard=painted('hazard',512,64,(c,w,h)=>{
    c.fillStyle='#ffc63d';c.fillRect(0,0,w,h);c.fillStyle='#1b2531'
    for(let i=-1;i<9;i++) {
      const x=i*64
      c.beginPath();c.moveTo(x,0);c.lineTo(x+32,0);c.lineTo(x,64);c.lineTo(x-32,64);c.fill()
    }
  })
  const asphalt=painted('grass',512,512,(c,w,h)=>{
    const rand=random(72);c.fillStyle='#849b56';c.fillRect(0,0,w,h)
    for(let i=0;i<54000;i++){
      c.fillStyle=rand()>.5?'rgba(240,230,145,.2)':'rgba(25,61,33,.21)'
      c.fillRect(rand()*w,rand()*h,1+rand()*3,1+rand()*6)
    }
  })
  const facade=(tint)=>{
    const key='facade:'+night+tint
    return painted(key,512,1024,(c,w,h)=>{
      const rand=random(299)
      c.fillStyle=tint;c.fillRect(0,0,w,h)
      for(let j=0;j<24;j++)for(let i=0;i<12;i++){
        const a=w/12,b=h/24
        c.fillStyle=night?(rand()>.68?'#ffcf80':'#263952'):(rand()>.69?'#9db6be':'#5e7a88')
        c.fillRect(a*i+2,b*j+3,a-4,b-11)
        c.fillStyle='rgba(240,240,238,.19)'; c.fillRect(a*i+2,b*j+2,a-4,b*.23)
      }
    })
  }
  const wallFinish=tint=>mat(0xffffff,.29,.34,{map:facade(tint),emissive:night?0xe3ddcc:0x000000,emissiveMap:facade(tint)})
  Object.assign(m,{
    silver:mat(0xd5dee3,.28,.48),aluminium:mat(0x8898a3,.37,.58),metalDark:mat(0x364452,.39,.52),
    anthracite:mat(0x192430,.49,.44),rubber:mat(0x20262a,.85,.02),tinted:mat(0x162d3f,.18,.3),
    enamel:mat(0xf1f4f4,.34,.32),orangePaint:mat(0xf26316,.32,.23),yellowPaint:mat(0xffb307,.43,.21),
    slate:mat(0x374b63,.45,.33),blue:mat(0x1d67ae,.41,.29),turquoise:mat(0x057c84,.36,.27),
    blueGrey:mat(0xb4c7d1,.63,.13),cardboard:mat(0xc8894d,.82,.01),cardboard2:mat(0xd9ac72,.81,.01),
    concrete:mat(0xd2dbde,.59,.12,{map:concrete}),hazard:mat(0xffffff,.55,.07,{map:hazard,side:T.DoubleSide}),
    grass:mat(0xffffff,.92,0,{map:asphalt}),pine:mat(0x245541,.91,0),pine2:mat(0x377256,.92,0),
    tarmac:mat(0x384452,.85,.01),sand:mat(0xbeb392,.81,.02),canvas:mat(0xbe7642,.88,.01,{side:T.DoubleSide}),
    whiteLight:lit(night?0xffedbd:0xf2fbff),redLight:lit(0xff3328),warmLight:lit(0xffb543),fire:lit(0xff7838),
    running:lit(0x2fe995),idle:lit(0xffce50),fault:lit(0xff4138),
    screen:lit(0x41cdf6),facade1:wallFinish('#364958'),facade2:wallFinish('#bfbaa7'),
    facade3:wallFinish('#71969a'),exteriorLight:lit(night?0x3c546d:0xdff6fc),
    transitSign:sign('02   →   METRO'),coffeeSign:sign('SLOW BREW','#53392d','#f7e4b6'),
    panelSign:sign('LINE   01'),barcode:sign('||| | ||| || |','#f6f6f3','#1a2739')
  })
  function tint(o,base=m.blue){
    if(!/^#[\da-f]{6}$/i.test(o.color||''))return base
    const key='paint:'+o.color
    return m[key]??=mat(o.color,.39,.18)
  }
  // Bind each status lens separately, so toggling one device never changes
  // a neighbouring unit that happens to share the same original material.
  function beacon(group,x,y,z,r=3.7){
    const holder=new T.Group(),p=parts(holder,m)
    p.cylinder(m.anthracite,x,y+r,z,r*.8,r,r*2)
    const lens=p.cylinder(m.idle,x,y+r*3.18,z,r*.84,r*.84,r*2.36)
    p.cylinder(m.anthracite,x,y+r*4.68,z,r*.95,r*.95,r*.65)
    group.add(holder)
    group.signal=state=>lens.material=m[state]||m.idle
  }
  function object(o,environment) {
    const {w,d,h}=o, g=new T.Group(),rand=random(o.type==='rack'?1461+hash(o.id)%4:hash(o.id))
    if(o.type==='rack')g.variant=hash(o.id)%4
    const {add,box,plane,cylinder,line,ell,lathe,tube,ao,vase,bowl,foliage}=parts(g,m)
    const paint=base=>tint(o,base), offset=(hash(o.id)%101)/101*2*PI
    const pivot=(parent,x,y,z,name)=>{
      const a=new T.Group()
      a.position.set(x,y,z);a.name=name;parent.add(a)
      return a
    }
    const shipment=(p,x,y,z,a,b,c,material=m.cardboard)=>{
      p.box(material,x,y+b/2,z,a,b,c)
      p.box(m.sand,x,y+b+.06,z,a*.16,.22,c)
      p.box(m.sand,x,y+b*.83,z+c*.501,a*.16,b*.34,.19)
      p.plane(m.barcode,x-a*.235,y+b*.45,z+c*.504,a*.31,b*.2)
    }
    switch(o.type){
      case 'robot':{
        // A four-pivot arm. Its wrist counter-rotates against the shoulder
        // and forearm so that the two gripper fingers always point down.
        const ink=paint(m.orangePaint),k=Math.min(w,d)/160,b=h/245
        const rig=pivot(g,0,0,0,'Armature')
        rig.scale.set(k,b,k)
        const base=parts(rig,m)
        base.ao(0,0,0,210,210,m.contact)
        base.box(m.metalDark,0,5,0,104,10,104,4)
        base.cylinder(ink,0,18,0,39,45,22,36)
        base.cylinder(m.anthracite,0,31,0,37,38,6,36)
        base.cylinder(m.silver,0,34,0,37,37,2,36)
        for(const side of S)for(const j of S)base.cylinder(m.silver,side*42,11,j*42,4,4,4,6)
        const baseYaw=pivot(rig,0,35,0,'Axis01'),p=parts(baseYaw,m)
        p.cylinder(ink,0,8,0,36,38,16,36)
        p.box(ink,0,24,-5,49,34,51,6)
        p.box(m.anthracite,0,22,-35,39,30,16,4)
        for(let i=0;i<6;i++)p.box(m.aluminium,0,12+i*4,-43.2,31,1,.8)
        const arm=pivot(baseYaw,0,37,0,'Axis02'),a=parts(arm,m)
        const joint=(draw,y,r,wide)=>{
          draw.cylinder(ink,0,y,0,r,r,wide,32).rotation.z=PI/2
          for(const s of S){
            draw.cylinder(m.metalDark,s*(wide/2+.9),y,0,r*.79,r*.79,3,24).rotation.z=PI/2
            draw.cylinder(m.silver,s*(wide/2+3),y,0,r*.49,r*.49,2,24).rotation.z=PI/2
            for(let i=0;i<6;i++){
              const u=i*PI/3
              draw.cylinder(m.aluminium,s*(wide/2+3.1),y+r*.64*Math.sin(u),r*.64*Math.cos(u),r*.073,r*.073,2.1,6).rotation.z=PI/2
            }
          }
        }
        joint(a,0,25,57)
        a.box(ink,0,52,2,35,105,32,7)
        a.box(m.metalDark,0,53,-14,22,72,3.3,1.5)
        a.box(ink,0,49,-17.5,17,61,4,1.45)
        a.tube(m.rubber,[V(-17,1,-21),V(-18,9,-36),V(-18,42,-34),V(-18,82,-34),V(-18,108,-23)],4.7)
        a.line(m.silver,V(18,7,18),V(18,91,20),3.8)
        a.line(m.metalDark,V(18,12,18),V(18,61,19),5.05)
        const elbow=pivot(arm,0,107,0,'Axis03'),e=parts(elbow,m)
        joint(e,0,21,49)
        e.box(ink,0,44,0,29,92,29,6)
        e.box(m.metalDark,0,-21,0,28,45,28,4)
        e.box(m.anthracite,0,31,15.7,14,30,3)
        e.tube(m.rubber,[V(-16,-25,-18),V(-18,2,-35),V(-16,55,-31),V(-9,87,-20),V(-3,98,-11)],3.45)
        e.cylinder(m.metalDark,0,87,0,13.8,14,12,24)
        e.cylinder(ink,0,97,0,12,13.6,10)
        const wrist=pivot(elbow,0,106,0,'Axis04'),f=parts(wrist,m)
        joint(f,0,12,28)
        f.cylinder(ink,0,-11,0,10,9,10); f.cylinder(m.iron,0,-19,0,9,8,7)
        f.box(m.aluminium,0,-25,0,34,7,15,2)
        const jaws=S.map(s=>{
          const finger=pivot(wrist,s*13,-28,0,'Jaw')
          const q=parts(finger,m)
          q.box(m.rubber,0,-7,0,3.7,17,11);q.box(m.silver,-s*3,-16,0,9,3,11)
          batch(finger)
          return finger
        })
        ;[rig,baseYaw,arm,elbow,wrist].forEach(batch)
        beacon(g,36*k,10*b,37*k,3.4*k)
        g.motion=t=>{
          const u=t*1.03+offset, progress=(1-Math.cos(2*u))*.5
          baseYaw.rotation.y=.47*Math.cos(u)
          arm.rotation.x=-.25+.87*progress
          elbow.rotation.x=2.36-.97*progress
          wrist.rotation.x=-arm.rotation.x-elbow.rotation.x
          jaws.forEach((j,i)=>j.position.x=S[i]*(13-6*progress))
        }
        break
      }
      case 'conveyor':{
        const ink=paint(m.blue),count=clamp(Math.floor(w/192),2,22)
        ao(0,0,0,w*1.31,d*1.58)
        box(m.anthracite,0,h*.8,0,w-1,h*.26,d*.91)
        for(const side of S){
          box(ink,0,h*.803,side*d*.47,w,h*.26,d*.06)
          box(m.silver,0,h*.956,side*d*.47,w,h*.041,d*.06)
          box(m.yellowPaint,0,h*.828,side*d*.501,w,2,1.2)
          for(let i=0;i<=count;i++){
            const x=w*.96*(i/count-.5),z=side*d*.4
            box(m.aluminium,x,h*.36,z,10,h*.69,11)
            box(m.metalDark,x,3,z,23,6,19)
            ao(x,0,z,65,54,m.contact)
            if(side===1)plane(m.hazard,x,h*.795,side*(d*.507),Math.min(65,w/count*.6),9)
          }
        }
        const rollers=clamp(Math.floor(w/21),5,90)
        for(let i=0;i<rollers;i++){
          cylinder(i%3===0?m.aluminium:m.silver,w*((i+.5)/rollers-.5),h*.922,0,h*.078,h*.078,d*.86,12).rotation.x=PI/2
        }
        const motion=pivot(g,0,0,0,'Belt index')
        const p=parts(motion,m), n=Math.max(2,Math.floor(w/105)),span=w/(n+1)
        for(let i=0;i<n;i++)for(const s of S)p.box(m.yellowPaint,(i-n*.5)*span,h+.16,s*d*.386,Math.min(24,span*.37),.47,d*.046)
        batch(motion)
        beacon(g,w*.45,h*.94,-d*.47,4)
        g.motion=t=>motion.position.x=t*63%span
        break
      }
      case 'agv': {
        const ink=paint(m.turquoise)
        ao(0,0,0,w*1.39,d*1.42,m.contact)
        box(m.rubber,0,h*.22,0,w*.87,h*.31,d*.88,7)
        box(ink,0,h*.562,0,w,h*.54,d,8)
        box(m.anthracite,0,h*.85,0,w*.89,h*.095,d*.88,2.6)
        box(m.silver,0,h*.94,0,w*.8,h*.105,d*.78,2.2)
        for(const side of S){
          for(const k of S)cylinder(m.rubber,k*w*.279,h*.193,side*d*.416,h*.18,h*.18,d*.085,16).rotation.x=PI/2
          box(m.hazard,0,h*.5,side*d*.501,w*.53,h*.162,.31)
          box(m.whiteLight,w*.5,h*.62,side*d*.32,.46,4.2,12)
        }
        cylinder(m.anthracite,w*.43,h*.93,0,9,9,12)
        cylinder(m.screen,w*.43,h*1.02,0,9.05,9.05,4.3)
        beacon(g,-w*.38,h*.88,0,2.5)
        break
      }
      case 'rack':{
        const ink=paint(m.blue),bays=clamp(Math.round(h/105),2,6),step=(h-18)/bays
        ao(0,0,0,w*1.34,d*1.85,m.contact)
        for(const s of S){
          for(const side of S){
            box(ink,s*(w/2-4),h/2,side*(d/2-4),8,h,8)
            box(m.yellowPaint,s*(w/2-4),22,side*(d/2-4),12,44,12)
          }
          for(let j=0;j<bays;j++){
            const a=j%2===1?1:-1,yy=10+j*step
            line(ink,V(s*(w/2-4),yy,a*(d/2-4)),V(s*(w/2-4),yy+step,-a*(d/2-4)),2.4,2.4,6)
          }
        }
        const cols=clamp(Math.floor((w-18)/67),1,9)
        for(let i=0;i<bays;i++){
          const y=9+i*step
          box(m.aluminium,0,y,0,w-10,4,d-6)
          for(const s of S)box(m.orangePaint,0,y,s*(d/2-4),w-12,10,8)
          for(let j=0;j<cols;j++){
            if(rand()<.125)continue
            const span=(w-24)/cols,x=(j+.5-cols*.5)*span
            const high=step*(.54+.26*rand())
            shipment(parts(g,m),x,y+3,0,span-4,high,d*.79,rand()>.5?m.cardboard2:m.cardboard)
          }
        }
        break
      }
      case 'crate': {
        ao(0,0,0,w*1.44,d*1.43)
        shipment(parts(g,m),0,0,0,w,h,d,paint(m.cardboard))
        for(const s of S)box(m.joint,s*w*.34,h*.5,0,w*.024,h+.74,d+.66)
        break
      }
      case 'machine':{
        const ink=paint(m.turquoise)
        ao(0,0,0,w*1.46,d*1.46,m.contact)
        box(m.metalDark,0,h*.435,0,w*.93,h*.84,d*.94)
        box(m.enamel,0,h*.529,-.03*d,w,h*.83,d*.88,5)
        box(ink,0,h*.163,d*.427,w,h*.17,d*.11,2)
        box(m.anthracite,-w*.116,h*.55,d*.441,w*.657,h*.481,d*.06,4)
        box(m.tinted,-w*.116,h*.55,d*.475,w*.59,h*.403,d*.01,1)
        box(m.aluminium,-w*.116,h*.55,d*.485,w*.018,h*.45,d*.012)
        for(const side of S){
          box(m.aluminium,side*w*.497,h*.48,0,w*.019,h*.61,d*.74)
          for(let i=0;i<10;i++)box(m.iron,side*w*.51,h*(.32+i*.032),0,w*.012,h*.012,d*.52)
        }
        box(ink,0,h*.892,d*.424,w,h*.103,d*.08)
        box(m.iron,w*.345,h*.56,d*.475,w*.184,h*.42,d*.055,2)
        box(m.screen,w*.345,h*.645,d*.505,w*.143,h*.154,.5)
        for(let i=0;i<3;i++)for(let j=0;j<4;j++)box(m.silver,w*(.289+j*.037),h*(.444+i*.038),d*.51,4,4,1.8)
        const spin=pivot(g,-w*.264,h*.56,d*.488,'Spindle')
        const p=parts(spin,m)
        for(let i=0;i<6;i++){
          const a=i*PI/3
          p.box(m.aluminium,16*Math.sin(a),16*Math.cos(a),0,7,20,2).rotation.z=-a
        }
        batch(spin);g.motion=t=>spin.rotation.z=t*3.6
        beacon(g,w*.37,h*.941,d*.33,4)
        break
      }
      case 'car': {
        const ink=paint(m.blue)
        ao(0,0,0,w*1.24,d*1.51,m.contact)
        box(m.rubber,0,h*.249,0,w*.95,h*.184,d*.95,12)
        box(ink,0,h*.406,0,w,h*.334,d,18)
        box(ink,w*.32,h*.549,0,w*.321,h*.118,d*.903,7)
        // Sloped windshield, rear glass and cabin pillars in one tapered shell.
        const form=new T.BoxGeometry(1,1,1),pos=form.getAttribute('position')
        for(let i=0;i<pos.count;i++){
          const high=pos.getY(i)>0
          pos.setX(i,w*((high?.345:.665)*pos.getX(i)-.047))
          pos.setY(i,h*(high?.924:.521))
          pos.setZ(i,d*(high?.767:.92)*pos.getZ(i))
        }
        form.computeVertexNormals()
        add(form,m.tinted,0,0,0)
        box(ink,-w*.047,h*.927,0,w*.37,h*.071,d*.81,5.45)
        for(const s of S){
          for(const k of S) {
            line(ink,V(w*(k*.332-.047),h*.533,s*d*.457),V(w*(k*.172-.047),h*.91,s*d*.387),5.45)
            const x=k*w*.302,r=h*.204,z=s*d*.47
            cylinder(m.rubber,x,r,z,r,r,d*.112,24).rotation.x=PI/2
            cylinder(m.silver,x,r,z*1.118,r*.68,r*.68,3.5,24).rotation.x=PI/2
            cylinder(m.iron,x,r,z*1.137,r*.41,r*.41,4,8).rotation.x=PI/2
            box(k===1?m.whiteLight:m.redLight,k*w*.492,h*.468,s*d*.321,7,h*.07,d*.215,2)
            box(m.aluminium,x*.68,h*.505,s*d*.502,19,3,1)
          }
          line(m.rubber,V(-w*.072,h*.54,s*d*.465),V(-w*.072,h*.922,s*d*.389),5)
          box(ink,w*.189,h*.602,s*d*.5,17,8,15,3)
        }
        box(m.black,w*.502,h*.348,0,2,h*.116,d*.5,1)
        break
      }
      default:return civic(o,environment)
    }
    if(g.motion)g.motion(0)
    return batch(g)
  }

  function decorate(plan,shell,ceiling,floor,walls) {
    const {width:w,depth:d,height:h}=plan.room,kind=plan.environment
    const f=parts(floor,m),c=parts(ceiling,m)
    const stripe=(x,z,a,b,material=m.yellowPaint)=>f.box(material,x,.37,z,a,.37,b,0,false)
    if(outdoorPlan(plan)){
      const grass=kind==='camp'
      m.grass.map.repeat.set(Math.max(1,w/700),Math.max(1,d/700))
      m.concrete.map.repeat.set(Math.max(1,w/490),Math.max(1,d/490))
      f.box(grass?m.grass:m.concrete,w/2,-20,d/2,w,40,d,0,false)
      f.box(grass?m.pine2:m.blueGrey,w/2,-36,d/2,w*4,52,d*4,0,false).userData.omit=true
      if(grass){
        f.cylinder(m.sand,w/2,.18,d/2,430,444,.5,42)
        const rand=random(155)
        for(let i=0;i<85;i++){
          const x=rand()*w,z=rand()*d
          if(Math.hypot(w/2-x,d/2-z)<455) continue
          for(let j=0;j<5;j++) {
            const r=9+12*rand()
            f.add(new T.ConeGeometry(4,r,4),j%2?m.pine2:m.leaf2,x+rand()*25,r/2,z+rand()*19).rotation.z=(rand()-.5)*.66
          }
        }
      }else{
        for(let i=0;i<3;i++)for(let j=0;j<3;j++){
          const x=(i+.5)*w/3,z=(j+.5)*d/3
          f.box(m.trim,x,-2,z,Math.max(20,w/3-845),7,Math.max(20,d/3-845),0,false)
        }
      }
      batch(floor)
      return
    }
    if(kind==='cafe'||kind==='lobby'){
      const p=parts(walls[0],m),start=-w/2
      if(kind==='cafe'){
        p.box(m.wood,start+w*.294,h*.772,4,w*.42,h*.396,8)
        p.plane(m.coffeeSign,start+w*.294,h*.775,8.3,263,64)
      }else{
        p.box(m.stone,start+w*.236,h*.497,7,w*.417,h*.99,14)
        for(let i=0;i<20;i++)p.box(m.table,start+w*(.021+i*.007),h*.5,11,6,h,16)
        p.plane(sign('A    /    01','#343f40','#f3e1c1'),start+w*.274,h*.495,14.5,233,58)
        for(const s of S)p.box(m.bulb,start+w*(.236+s*.21),h*.495,11,3,h*.99,7)
      }
      batch(walls[0])
    }
    if(kind==='office') {
      for(let i=0;i<4;i++)for(let j=0;j<3;j++){
        c.box(m.whiteLight,w*((i+.5)/4),h-1.31,d*((j+.5)/3),140,2.4,16,0,false)
      }
      batch(ceiling)
    }
    if(!isHall(plan))return
    const station=kind==='station',warehouse=kind==='warehouse'
    m.concrete.map.repeat.set(Math.max(1,w/412),Math.max(1,d/412))
    f.box(m.concrete,w/2,-3.5,d/2,w+8,7,d+8,0,false)
    c.box(station?m.silver:m.blueGrey,w/2,h+3.5,d/2,w,7,d,0,false)
    const count=clamp(Math.floor(d/440),3,15)
    for(let i=0;i<count;i++){
      const z=d*(i+.5)/count
      const n=clamp(Math.round(w/275),6,64)
      for(const y of [h-19,h-92])c.box(m.metalDark,w/2,y,z,w,13,20,0,false)
      for(let j=0;j<n;j++){
        c.line(m.aluminium,V(w*j/n,h-(j%2?92:19),z),V(w*(j+1)/n,h-(j%2?19:92),z),5.4,5.4,6)
      }
      for(let j=0;j<7;j++){
        const x=w*(j+.5)/7
        c.box(m.metalDark,x,h-119,z,264,13,39,0,false)
        c.box(m.whiteLight,x,h-126,z,252,4,34,0,false)
        for(const s of S)c.box(m.aluminium,x+s*87,h-107,z,2,24,2,0,false)
      }
    }
    for(const [i,x] of [.112,.419,.799,.951].entries()){
      c.box(m.metalDark,w*x,h-18,d/2,12,28,d,0,false)
      c.line(i%2?m.aluminium:m.blue,V(w*x+33,h-57,0),V(w*x+33,h-57,d),12)
    }
    for(const [side,wall] of walls.entries()) {
      const width=side%2?d:w,p=parts(wall,m)
      p.box(station?m.blue:m.slate,0,98,3.5,width,196,5,0,false)
      p.box(station?m.turquoise:m.orangePaint,0,210,4,width,9,5,0,false)
      const n=clamp(Math.round(width/490),2,42)
      for(let i=0;i<n;i++){
        const x=width*((i+.5)/n-.5)
        p.box(m.aluminium,x,99,8,4,189,2,0,false)
        p.box(m.blueGrey,x,h*.895,5,13,h*.19,9,0,false)
      }
      if(side===0){
        const title=station?'CENTRAL     STATION':warehouse?'DISTRIBUTION':'ASSEMBLY     /     01'
        p.plane(sign(title),0,276,11,543,118)
        for(const s of S)p.plane(sign(s>0?'B    /    02':'A    /    01','#f29827','#253947'),s*width*.32,276,11,313,89)
      }
      batch(wall)
    }
    if(station){
      const z=d*.23+250
      stripe(w/2,z,w,36)
      stripe(w/2,z+42,w,8,m.enamel)
      for(let k=0;k<5;k++){
        const x=w*(k+.5)/5
        c.box(m.metalDark,x,h-217,d*.413,272,77,9)
        c.plane(m.transitSign,x,h-217,d*.413+5,266,65)
        for(const s of S)c.box(m.iron,x+91*s,h-141,d*.413,3,89,3)
        for(let j=0;j<9;j++)stripe(x+(j-4)*23,z+135,14,114,m.enamel)
      }
    }else{
      const aisle=d-235
      stripe(w/2,aisle,w*.996,244,m.turquoise)
      for(const s of S)stripe(w/2,aisle+s*131,w-18,9)
      for(let k=1;k<=10;k++){
        for(const s of S)f.box(m.enamel,w*k/11,.89,aisle+s*20,69,.6,12,0,false).rotation.y=s*.66
      }
      const perimeter=(x,z,a,b)=>{
        for(const s of S) {
          stripe(x,z+s*b*.5,a,7);stripe(x+s*a*.5,z,7,b)
        }
      }
      if(!warehouse) {
        let i=0
        for(const belt of plan.objects.filter(o=>o.type==='conveyor')){
          const a=belt.w+278,b=belt.d+488
          const guide=new T.Group(),q=parts(guide,m)
          guide.position.set(belt.x,0,belt.y)
          guide.rotation.y=-belt.rot*PI/180
          for(const s of S){
            q.box(m.yellowPaint,0,.37,s*b*.5,a,.37,7,0,false)
            q.box(m.yellowPaint,s*a*.5,.37,0,7,.37,b,0,false)
          }
          i++
          const label=sign('L  '+String(belt.line||i).padStart(2,'0'),'#354957','#fff8df')
          q.plane(label,-belt.w*.329,.94,b*.5-104,260,77,-PI/2)
          for(const s of S)for(let j=0;j<3;j++){
            const x=s*(a/2+8),z=(j-1)*b*.4
            q.cylinder(m.yellowPaint,x,47,z,7,7,94,10)
            q.cylinder(m.black,x,71,z,7.1,7.1,15,10)
            q.cylinder(m.iron,x,6,z,14,14,12,10)
          }
          floor.add(batch(guide))
        }
      }else{
        const rows=[...new Set(plan.objects.filter(o=>o.type==='rack').map(o=>o.y))]
        for(const row of rows)perimeter(w/2,row,w-390,178)
      }
    }
    batch(floor);batch(ceiling)
  }

  function civic(o,environment){
    const {w,d,h}=o,g=new T.Group(),rand=random(hash(o.id))
    const {add,box,plane,cylinder,line,ell,lathe,tube,ao,vase,bowl,foliage}=parts(g,m)
    const paint=base=>tint(o,base)
    switch(o.type){
      case 'desk':{
        ao(0,0,0,w*1.45,d*1.72)
        box(paint(m.table),0,h-2,0,w,4,d,1.55)
        for(const s of S){
          box(m.enamel,(w/2-10)*s,h*.483,0,6,h*.95,10,2)
          box(m.aluminium,(w/2-10)*s,2.5,0,9,5,d*.87,2)
        }
        const x=-w*.084
        box(m.iron,x,h+1,-d*.25,22,2,15,.88)
        box(m.metalDark,x,h+12,-d*.31,5,23,4,1.24)
        box(m.anthracite,x,h+29,-d*.265,56,34,4,1.6)
        box(m.slate,x,h+29,-d*.265+2.07,54.6,31,.35)
        for(let i=0;i<7;i++){
          const length=8+rand()*18
          box(i%2?m.silver:m.screen,x-24+length/2,h+40-i*3,-d*.265+2.46,length,.78,.31)
        }
        box(m.iron,x,h+1,12,39,1.6,14,.73)
        for(let i=0;i<5;i++)box(m.aluminium,x,h+2,7+i*2.5,36,.5,1.84)
        ell(m.dark,25,h+1.5,12,6,3,10)
        cylinder(m.chalk,w*.31,h+5,0,4.4,3.4,10,14)
        break
      }
      case 'partition':{
        box(paint(m.blueGrey),0,h*.524,0,w-2,h*.941,d,.8)
        for(const s of S){
          box(m.aluminium,s*(w/2-1),h/2,0,2.5,h,d+1)
          box(m.aluminium,s*(w/2-1),2,0,3,4,d+21)
        }
        box(m.silver,0,h-1,0,w,2,d+.87)
        break
      }
      case 'shelf':{
        const wood=paint(m.wood)
        ao(0,0,0,w*1.3,d*2)
        box(wood,0,h*.5,-d*.48,w,h,3)
        for(const s of S)box(wood,s*(w/2-1.8),h*.5,0,3.6,h,d)
        const count=clamp(Math.floor(h/42),2,8)
        for(let j=0;j<=count;j++){
          const y=1.6+(h-3.2)*j/count
          box(wood,0,y,0,w-4,3.2,d)
          if(j===count)continue
          for(let x=-w/2+9;x<w*.18;x+=5.6){
            const height=h/count*(.42+.41*rand())
            box([m.pot,m.linen,m.clay,m.moss,m.slate][Math.floor(rand()*5)],x,y+height*.5+1.6,d*.045,5.1,height,d*.653)
            box(m.chalk,x,y+height*.725,d*.38,3.5,1.12,.28)
          }
          if(j%2)vase(m.chalk,w*.32,y+1.65,2,17,26)
          else for(let i=0;i<3;i++)bowl(m.pot,w*.32,y+1.63+i*3,2,11,6)
        }
        break
      }
      case 'bench':{
        const wood=paint(environment==='station'?m.silver:m.table)
        ao(0,0,0,w*1.32,d*1.68)
        for(const s of S){
          box(m.iron,w*.349*s,h*.24,0,7,h*.51,d*.71)
          line(m.iron,V(w*.35*s,h*.45,-d*.3),V(w*.35*s,h*.95,-d*.465),3)
        }
        for(let i=0;i<6;i++)box(wood,0,h*.521,d*(.41-i*.149),w,4.1,d*.14,.92)
        for(let i=0;i<4;i++)box(wood,0,h*(.707+.081*i),d*(-.295-.03*i),w,h*.07,4.3,.88).rotation.x=-.17
        break
      }
      case 'counter':{
        const wood=paint(m.wood)
        ao(0,0,0,w*1.32,d*1.86)
        box(wood,0,h*.478,0,w-7,h*.956,d-6,3)
        for(let i=0;i<w-14;i+=7)box(wood,i-w/2+8,h*.493,d/2-3,4.66,h*.85,4.3)
        box(m.marble,0,h-3,0,w,6,d,2.31)
        box(m.brass,0,8,d*.48,w-6,3,2)
        box(m.bulb,0,h-7,d*.48,w-9,1.2,2)
        if(environment==='cafe'){
          box(m.iron,-w*.222,h+21,0,84,41,54,4)
          box(m.silver,-w*.222,h+30,26,80,19,6,2)
          box(m.silver,-w*.222,h+3,26,83,4,21,1)
          for(const k of S){
            const x=-w*.222+18*k
            cylinder(m.black,x,h+18,27,5,4,9)
            cylinder(m.chalk,x,h+9,27,4.1,3.4,9)
            cylinder(m.tinted,x,h+47,0,11,8,16)
          }
          for(let i=0;i<6;i++){
            const x=w*.04+i*7
            cylinder(m.chalk,x,h+4,6,3.49,2.87,8,16)
            cylinder(m.joint,x,h+8.3,6,3.1,3,.41,16)
          }
        }
        vase(m.pot,w*.34,h,-4,19,22);foliage(w*.34,h+19,-4,19,46,6)
        break
      }
      case 'track': {
        box(paint(m.tarmac),0,h*.21,0,w,h*.42,d)
        const count=clamp(Math.floor(w/69),4,190)
        for(let i=0;i<count;i++)box(m.gray,w*((i+.5)/count-.5),h*.48,0,w/count*.37,h*.28,d*.85)
        for(const s of S)box(m.silver,0,h*.79,d*.241*s,w,h*.42,10)
        break
      }
      case 'train':{
        const ink=paint(m.blue),cars=clamp(Math.round(w/1730),1,9),span=w/cars
        ao(0,0,0,w*1.19,d*1.45,m.contact)
        for(let i=0;i<cars;i++) {
          const x=(i+.5-cars*.5)*span
          box(m.metalDark,x,h*.26,0,span-8,h*.339,d*.852)
          box(m.enamel,x,h*.552,0,span-22,h*.819,d,Math.min(d*.119,38))
          box(m.aluminium,x,h*.965,0,span*.67,h*.067,d*.56,8)
          for(const side of S) {
            const z=side*d*.5
            box(ink,x,h*.41,z,span-52,h*.11,1.5)
            box(ink,x,h*.831,z,span-85,8,1.7)
            for(const k of S){
              const anchor=x+k*span*.322
              for(let j=-1;j<=1;j+=2)cylinder(m.rubber,anchor+j*54,h*.087,side*d*.363,h*.089,h*.089,16,20).rotation.x=PI/2
            }
            for(let j=0;j<11;j++){
              const cx=x+(j-5)*(span-109)/11,wd=(span-109)/11*.792
              if(j===1||j===5||j===9){
                box(m.silver,cx,h*.48,z,wd,h*.633,5)
                box(m.iron,cx,h*.48,z+side*3,2,h*.63,1)
                for(const k of S)box(m.tinted,cx+k*.241*wd,h*.625,z+side*4,wd*.389,h*.221,4)
              } else box(m.tinted,cx,h*.636,z+side*.65,wd,h*.289,3.8)
            }
            const front=x+side*(span/2-11)
            box(m.tinted,front,h*.625,0,4,h*.37,d*.751)
            for(const q of S)box(m.whiteLight,front,h*.382,q*d*.301,5,13,38)
          }
        }
        break
      }
      case 'column':{
        const hall=hallTypes.has(environment)
        box(paint(hall?m.metalDark:m.stone),0,h*.5,0,w,h,d)
        box(hall?m.silver:m.trim,0,8,0,w*1.2,16,d*1.2)
        if(hall){
          box(m.yellowPaint,0,58,0,w+2,84,d+2)
          for(const s of S)box(m.hazard,0,79,s*(d/2+1.1),w,15,.4)
        }else for(const s of S)box(m.brass,s*(w/2+.23),h*.5,0,.45,h,d*.134)
        ao(0,0,0,w*2.9,d*2.9,m.contact)
        break
      }
      case 'tent': {
        const ink=paint(m.canvas)
        ao(0,0,0,w*1.45,d*1.39,m.contact)
        box(m.dark,0,5,0,w,10,d)
        const cross=new T.Shape()
        cross.moveTo(-w/2,0).lineTo(0,h).lineTo(w/2,0).closePath()
        add(new T.ExtrudeGeometry(cross,{depth:d,bevelEnabled:false}),ink,0,0,-d/2)
        const entry=new T.Shape()
        entry.moveTo(-w*.29,0).lineTo(0,h*.78).lineTo(w*.29,0).closePath()
        add(new T.ShapeGeometry(entry),m.joint,0,2,d/2+1)
        for(const s of S){
          for(const j of S){
            line(m.sand,V(0,h,j*d*.502),V(s*w*.503,0,j*d*.502),3)
            line(m.sand,V(s*w*.25,h*.5,j*d*.5),V(s*w*.63,.5,j*d*.61),.83)
            line(m.dark,V(s*w*.63,0,j*d*.61),V(s*w*.646,15,j*d*.605),1.46)
          }
          line(m.sand,V(0,h*.781,d/2+2),V(s*w*.29,1,d/2+2),1.89)
        }
        line(m.stem,V(0,h,-d*.55),V(0,h,d*.55),3)
        break
      }
      case 'tree':{
        ao(0,0,0,w*1.29,d*1.16)
        cylinder(m.stem,0,h*.273,0,w*.031,w*.056,h*.535,9)
        if(environment==='camp'){
          for(let i=0;i<5;i++){
            const r=.5-i*.069
            const geo=new T.ConeGeometry(w*r,h*(.46-i*.033),12,3)
            const p=geo.attributes.position
            for(let j=0;j<p.count;j++){
              const s=.931+rand()*.138
              p.setXYZ(j,p.getX(j)*s,p.getY(j)+h*(rand()-.5)*.045,p.getZ(j)*s)
            }
            geo.computeVertexNormals()
            add(geo,paint(i%2?m.pine:m.pine2),0,h*(.416+i*.106),0).scale.z=d/w
          }
        }else{
          for(let i=0;i<8;i++){
            const a=i*2.472,r=.19*rand()
            const obj=add(new T.DodecahedronGeometry(1,0),paint(i%2?m.pine2:m.leaf2),w*Math.cos(a)*r,h*(.55+rand()*.229),d*Math.sin(a)*r)
            obj.scale.set(.342*w,.235*h,.342*d)
          }
        }
        break
      }
      case 'campfire':{
        ao(0,0,0,w*2,d*2,m.contact)
        plane(m.pool,0,1,0,w*3.2,d*3.2,-PI/2)
        for(let i=0;i<16;i++){
          const u=i*PI/8
          ell(i%3?m.gray:m.iron,w*.436*Math.sin(u),h*.093,d*.436*Math.cos(u),w*.174,h*.22,d*.191,8)
        }
        for(let i=0;i<6;i++){
          const u=i*PI/3
          line(m.stem,V(w*.29*Math.sin(u),h*.1,d*.29*Math.cos(u)),V(0,h*.48,0),w*.08)
        }
        const flames=[]
        for(let i=0;i<9;i++){
          const a=i*PI*.25
          const f=add(new T.ConeGeometry(w*.112,h*.58,7),i%2?m.warmLight:m.fire,w*.128*Math.sin(a),h*.53,d*.128*Math.cos(a),false)
          g.remove(f);const holder=new T.Group();holder.add(f);g.add(holder)
          flames.push(f)
        }
        g.motion=t=>flames.forEach((f,i)=>{
          f.scale.y=.89+.235*Math.sin(t*(5.1+i*.663)+i)
          f.rotation.z=Math.sin(i+t*3)*.19
        })
        break
      }
      case 'building':{
        const ink=paint([m.facade1,m.facade2,m.facade3][hash(o.id)%3])
        ao(0,0,0,w*1.54,d*1.54,m.contact)
        box(ink,0,h*.48,0,w,h*.96,d)
        const inner=Math.min(w,d)*.038
        for(const s of S)for(const k of S)box(m.enamel,s*(w-inner)*.5,h*.49,k*(d-inner)*.5,inner*1.11,h*.98,inner*1.11)
        box(m.aluminium,0,h*.955,0,w*1.017,h*.027,d*1.017)
        box(m.blueGrey,0,h*.983,0,w*.46,h*.036,d*.48)
        box(m.silver,0,h*.053,0,w*1.025,h*.018,d*1.025)
        break
      }
      case 'road':{
        box(paint(m.tarmac),0,h/2,0,w,h,d)
        const n=clamp(Math.round(w/465),2,90)
        for(let i=0;i<n;i++)box(m.whiteLight,w*((i+.5)/n-.5),h+.11,0,w/n*.54,.18,9)
        for(const s of S)box(m.yellowPaint,0,h+.15,s*d*.454,w,.2,7)
        break
      }
      case 'lamp':{
        cylinder(m.metalDark,0,h*.4,0,w*.084,w*.119,h*.8)
        cylinder(m.dark,0,h*.066,0,w*.199,w*.246,h*.13)
        cylinder(m.whiteLight,0,h*.881,0,w*.366,w*.294,h*.175)
        cylinder(paint(m.metalDark),0,h*.97,0,w*.175,w*.485,h*.065)
        if(night)plane(m.pool,0,.69,0,h*1.1,h*1.1,-PI/2)
        break
      }
      case 'stairs':{
        const n=clamp(Math.round(h/17),2,66)
        for(let i=0;i<n;i++) {
          const y=h*(i+1)/n,z=d*(.5-(i+.5)/n)
          box(paint(m.stone),0,y/2,z,w,y,d/n)
          box(m.brass,0,y+.11,z+d/n*.41,w,.24,3)
          if(i%3===0)for(const s of S)cylinder(m.aluminium,s*(w*.5-7),y+44,z,2,2,88,10)
        }
        for(const s of S)line(m.table,V(s*(w*.5-7),88+h*.5/n,d*.5),V(s*(w*.5-7),h+88+h*.5/n,-d*.5),3.2)
        break
      }
      case 'box':box(paint(m.blueGrey),0,h/2,0,w,h,d);break
      case 'cylinder':cylinder(paint(m.blueGrey),0,h/2,0,w/2,w/2,h,40).scale.z=d/w;break
      case 'sphere':ell(paint(m.blueGrey),0,h/2,0,w,h,d,32);break
      default:return null
    }
    return batch(g)
  }
  return {object,decorate,tint}
}

export function overview(plan) {
  const {width:w,depth:d,height:h}=plan.room
  const views={
    factory:[.196,.716,.948,.44,.467,.114],
    warehouse:[.182,.774,.968,.469,.432,.215],
    station:[.201,.552,.88,.52,.227,.242],
    cafe:[.21,.735,1.035,.483,.303,.35],
    lobby:[.175,.65,1.068,.512,.298,.264],
    office:[.135,.852,1.026,.482,.32,.281],
    camp:[.425,1.062,1.021,.5,.457,.057],
    city:[-.136,1.247,1.327,.50,.48,.186],
    custom:[.238,.73,1.094,.5,.4,.22]
  }
  const settings=views[plan.environment]
  if(!settings)return null
  const [x,y,z,tx,tz,ty]=settings
  return {position:V(x*w,h*y,z*d),target:V(tx*w,ty*h,tz*d)}
}

// The motion preview uses authored lanes, not a physical PLC connection. Each
// vehicle keeps its authored position at t=0. Neighbours split the travel span.
export function laneMotion(o,plan) {
  if(!['train','car','agv'].includes(o.type))return null
  const a=o.rot*PI/180,c=Math.cos(a),s=Math.sin(a)
  const dx=v=>(v.x-o.x)*c+(v.y-o.y)*s
  const dz=v=>(v.y-o.y)*c-(v.x-o.x)*s
  const aligned=v=>Math.abs(Math.sin(v.rot*PI/180-a))<.01
  const lanes=o.type==='train'?['track']:o.type==='agv'?[]:['conveyor','road']
  const lane=plan.objects.find(v=>lanes.includes(v.type)&&aligned(v)&&Math.abs(dz(v))<v.d*.5&&Math.abs(dx(v))<v.w*.5)
  if(!lane&&o.type!=='agv')return null
  let low=-Infinity,high=Infinity
  if(lane){
    const room=(lane.w-o.w)/2-6
    low=dx(lane)-room;high=dx(lane)+room
  }else{
    for(const [center,axis,perp,limit] of [[o.x,c,s,plan.room.width],[o.y,s,c,plan.room.depth]]) {
      if(Math.abs(axis)<.0001)continue
      const edge=(Math.abs(axis)*o.w+Math.abs(perp)*o.d)/2+20
      const min=(edge-center)/axis,max=(limit-edge-center)/axis
      low=Math.max(low,Math.min(min,max));high=Math.min(high,Math.max(min,max))
    }
  }
  for(const v of plan.objects){
    if(v.id===o.id||v===lane||v.z>=o.z+o.h||o.z>=v.z+v.h)continue
    const b=(v.rot-o.rot)*PI/180,k=Math.abs(Math.cos(b)),l=Math.abs(Math.sin(b))
    if(Math.abs(dz(v))>=(o.d+v.d*k+v.w*l)/2)continue
    const gap=dx(v), clearance=(o.w+v.w*k+v.d*l)/2+10
    const factor=v.type===o.type?.5:1
    if(gap>0)high=Math.min(high,(gap-clearance)*factor)
    else low=Math.max(low,(gap+clearance)*factor)
  }
  if(low>0||high<0||high-low<12||!isFinite(high-low))return null
  const mid=(high+low)/2,span=(high-low)/2,phase=Math.asin(clamp(-mid/span,-1,1))
  const rate=clamp(({agv:109,car:lane?.type==='road'?409:158,train:290})[o.type]/span,.086,1.23)
  return {parent:lane?.type==='conveyor'?lane.id:null,apply(node,t){
    const travel=mid+span*Math.sin(t*rate+phase)
    node.position.x=o.x+travel*c;node.position.z=o.y+travel*s
  }}
}
