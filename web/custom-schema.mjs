export function validateCustom(o) {
  if(o.type==='asset'){
    if(o.source!==undefined&&(typeof o.source!=='string'||o.source.length>1024))throw Error('모델 출처를 확인해 주세요.')
    if(typeof o.assetId!=='string'||!/^[a-z0-9][a-z0-9_-]{0,79}$/.test(o.assetId)) throw Error('3D 모델 식별자가 올바르지 않습니다.')
  }
  if(o.type==='assembly'){
    if(!Array.isArray(o.parts)||!o.parts.length||o.parts.length>64)throw Error('조립 모델에 1~64개 부품이 필요합니다.')
    for(const p of o.parts){
      if(!p||!['box','sphere','cylinder'].includes(p.shape)||!/^#[0-9a-f]{6}$/i.test(p.color)||
        !['x','y','z','w','d','h','rot'].every(k=>Number.isFinite(p[k]))||
        Math.abs(p.rot)>360||Math.abs(p.x)>.5||Math.abs(p.y)>.5||p.z<0||p.z>1||
        [p.w,p.d,p.h].some(d=>d<=0||d>1))throw Error('조립 모델의 부품 규격을 확인해 주세요.')
    }
  }
  return o
}
