import {scanCamera} from './room.js'
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
const loaded=new Map()
export async function loadAsset(assetId){
  if(loaded.has(assetId))return loaded.get(assetId)
  if(!/^[a-z0-9][a-z0-9_-]{0,79}$/.test(assetId))throw Error('모델 이름 오류')
  const res=await fetch('/api/assets/'+assetId)
  if(!res.ok)throw Error('로컬 모델을 찾을 수 없습니다. assets 폴더를 확인해 주세요.')
  const manager=new T.LoadingManager()
  manager.setURLModifier(url=>{if(!url.startsWith('blob:'))throw Error('모델에 외부 파일이 필요합니다.');return url})
  const {scene}=await new GLTFLoader(manager).parseAsync(await res.arrayBuffer(),'')
  scene.traverse(obj=>{
    if(obj.isLight)obj.visible=false
    const geo=obj.geometry
    if(obj.isMesh&&obj.material?.normalMap&&geo.index&&geo.attributes.normal&&geo.attributes.uv&&!geo.attributes.tangent)geo.computeTangents()
  })
  const bounds=new T.Box3().setFromObject(scene,true)
  const size=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3())
  if(!size.toArray().every(n=>n>0&&Number.isFinite(n)))throw Error('입체 메시가 없는 모델입니다.')
  scene.position.sub(center)
  const info={scene,size}
  loaded.set(assetId,info)
  return info
}
export async function preloadScene(scene){
  const missing=[]
  for(const id of new Set(scene.objects.filter(o=>o.type==='asset').map(o=>o.assetId))){
    try{await loadAsset(id)}catch{missing.push(id)}
  }
  return missing
}
export function customObject(o){
  const root=new T.Group()
  if(o.type==='asset'&&loaded.has(o.assetId)){
    const {scene,size}=loaded.get(o.assetId)
    const holder=new T.Group()
    const copy=scene.clone(true)
    copy.traverse(obj=>{if(obj.isMesh){obj.geometry=obj.geometry.clone();obj.castShadow=obj.receiveShadow=true}})
    holder.add(copy)
    holder.scale.set(o.w/size.x,o.h/size.y,o.d/size.z)
    holder.position.y=o.h/2
    root.add(holder)
  }else{
    const parts=o.parts||[{shape:'box',x:0,y:0,z:0,w:1,d:1,h:1,rot:0,color:'#ff9933'}]
    for(const p of parts){
      const geo=p.shape==='sphere'?new T.SphereGeometry(.5,28,18):p.shape==='cylinder'?new T.CylinderGeometry(.5,.5,1,32):new T.BoxGeometry()
      const obj=new T.Mesh(geo,new T.MeshStandardMaterial({color:p.color,roughness:.48,metalness:.14,wireframe:o.type==='asset'}))
      obj.position.set(p.x*o.w,(p.z+p.h/2)*o.h,p.y*o.d)
      obj.rotation.y=-T.MathUtils.degToRad(p.rot)
      obj.scale.set(p.w*o.w,p.h*o.h,p.d*o.d)
      obj.castShadow=obj.receiveShadow=true
      root.add(obj)
    }
  }
  return root
}
export function previewModel(host,model,source){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(44,1,.001,10000)
  const renderer=new T.WebGLRenderer({antialias:true,alpha:true})
  renderer.setPixelRatio(Math.min(2,devicePixelRatio))
  host.append(renderer.domElement)
  const controls=new OrbitControls(camera,renderer.domElement)
  const mesh=model.scene.clone(true),max=Math.max(...model.size.toArray())
  const node=new T.Group();node.add(mesh)
  const lens=scanCamera({node,data:{source,type:'asset'}})
  scene.add(node,new T.HemisphereLight(0xfffafa,0xbbc6de,2))
  const key=new T.DirectionalLight(0xffffff,2.4);key.position.set(1,2,3);scene.add(key)
  camera.near=max/1000;camera.far=max*100
  const draw=()=>renderer.render(scene,camera)
  const resize=new ResizeObserver(()=>{
    if(!host.clientWidth)return
    renderer.setSize(host.clientWidth,host.clientHeight)
    camera.aspect=host.clientWidth/host.clientHeight
    camera.updateProjectionMatrix()
    camera.position.set(max*.13,max*.08,Math.max(model.size.x/camera.aspect,model.size.y)*1.37+model.size.z*.45)
    if(lens){
      camera.position.copy(lens.position)
      controls.target.copy(lens.target)
      camera.fov=T.MathUtils.radToDeg(2*Math.atan(1.035*Math.max(lens.horizontal/camera.aspect,lens.vertical)))
      camera.updateProjectionMatrix()
    }
    controls.update();draw()
  })
  resize.observe(host)
  controls.addEventListener('change',draw)
  return ()=>{resize.disconnect();controls.dispose();renderer.dispose();renderer.domElement.remove()}
}
