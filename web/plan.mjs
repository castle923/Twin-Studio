import {editObject, validateScene} from './planner.mjs'

const ink = '#d8e1e3'
const mint = '#9df1ca'
const roomColor = '#1c2023'
const mm = cm => String(Math.round(cm * 10))
const num = v => Math.round(v * 100) / 100
const clamp = (v, low, high) => Math.max(low, Math.min(v,high))
const escapeXml = value => String(value).replace(/[&<>"']/g, c => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&apos;'
})[c])
const shape = (x,y,w,h,r=0,fill='none',attrs='') =>
  `<rect x="${num(x)}" y="${num(y)}" width="${Math.max(0,num(w))}" height="${Math.max(0,num(h))}" rx="${r}" fill="${fill}" ${attrs}/>`
const line = (x,y,u,v,attrs='') =>
  `<path d="M${num(x)} ${num(y)}L${num(u)} ${num(v)}" ${attrs}/>`
const circle = (x,y,r,attrs='') => `<circle cx="${num(x)}" cy="${num(y)}" r="${num(r)}" ${attrs}/>`
const repeats = (count, fn) => Array.from({length:count}, (_,i) => fn(i)).join('')
const transform = o => `translate(${o.x} ${o.y}) rotate(${o.rot})`
const isOpening = o => o.type === 'window' || o.type === 'door'
const isSide = o => Math.abs(Math.round(o.rot/90)) % 2 === 1
const layers = {track:-2, road:-2, door:0, window:0, cabinet:1, fridge:1, conveyor:1,
  train:3, car:3, sink:3, cooktop:3, pendant:4}
let serial = 0

const accents = {
  conveyor:'#8ebacf',robot:'#fab578',agv:'#ffe083',rack:'#91c8da',machine:'#aabed1',crate:'#c9a889',
  train:'#9abdf5',track:'#8c99a5',campfire:'#f6ae71',tree:'#98c29b',tent:'#ecce8d',building:'#b4cad1',
  road:'#858e98',car:'#c6d5df',lamp:'#f6d99d',assembly:'#c3aff5',asset:'#bdd6ea'
}

function worldSymbol(o,solid,light,mini) {
  const {w,d,type}=o
  const rect=(x,y,a,b,r=0,fill='none',attr='')=>shape(x*w,y*d,a*w,b*d,r*Math.min(w,d),fill,attr)
  const seg=(x,y,a,b,attr='')=>line(x*w,y*d,a*w,b*d,attr)
  const dot=(x,y,r,attr='')=>circle(x*w,y*d,Math.min(w,d)*r,attr)
  const muted='opacity=".58"'
  const colored=o.color ? `${o.color}85` : light
  const filled=`fill="${colored}"`
  const contour=(pts,opts='')=>`<polygon points="${pts.map(([x,y])=>num(x*w)+','+num(y*d)).join(' ')}" ${opts}/>`
  const bands=(n,start=.05,end=.95,y=.08,b=.92)=>repeats(n,i=>{
    const x=start+(end-start)*(i+.5)/n
    return seg(x,y,x,b,muted)
  })
  switch (type) {
    case 'conveyor':
      return rect(0,0,1,1,.07,solid)+rect(.012,.12,.976,.76,.035,roomColor)
        + bands(Math.min(60,Math.max(4,Math.round(w/(mini?126:56)))),.018,.982,.14,.86)
        + repeats(2,i=>contour([[i*.81+.065,.28],[i*.81+.095,.5],[i*.81+.065,.72]],'fill="currentColor"'))
    case 'robot':
      return rect(.01,.01,.98,.98,.15,solid)+dot(.5,.36,.29,filled)+dot(.5,.36,.135)
        + rect(.4,.42,.2,.38,.06,roomColor)+dot(.5,.78,.11,filled)+seg(.34,.91,.66,.91)
    case 'agv':
      return rect(0,0,1,1,.17,colored)+rect(.12,.16,.5,.68,.06,roomColor)
        +contour([[.74,.3],[.91,.5],[.74,.7]],'fill="currentColor"')
    case 'rack':
      return rect(0,0,1,1,.03,solid)+repeats(3,i=>rect(i/3+.028,.16,.278,.68,.03,colored))
        +seg(0,.05,1,.05)+seg(0,.95,1,.95)
    case 'machine':
      return rect(0,0,1,1,.05,solid)+rect(.07,.1,.61,.8,.03,colored)+bands(4,.1,.65,.19,.79)
        +dot(.83,.26,.07)+rect(.755,.57,.15,.32,.02,roomColor)
    case 'crate':
      return rect(0,0,1,1,.02,colored)+seg(.03,.03,.97,.97)+seg(.03,.97,.97,.03)
    case 'desk':
      return rect(0,0,1,1,.045,solid)+rect(.29,.14,.42,.09,.03,roomColor)
        +rect(.32,.54,.36,.22,.04,light)+dot(.77,.64,.06)
    case 'partition': return rect(0,0,1,1,.12,colored)+seg(.5,0,.5,1)
    case 'shelf': return rect(0,0,1,1,.02,solid)+bands(6,0,1,0,1)
    case 'bench':
      return rect(0,0,1,1,.035,solid)+repeats(3,i=>seg(.02,(i+1)/4,.98,(i+1)/4,muted))
    case 'counter':
      return rect(0,0,1,1,.12,colored)+rect(.02,.105,.96,.79,.08,solid)+rect(.64,.13,.13,.36,.03,light)
    case 'track':
      return rect(0,0,1,1,0,'#232930')+bands(Math.min(90,Math.max(4,Math.round(w/80))),0,1,.11,.89)
        +seg(0,.24,1,.24)+seg(0,.76,1,.76)
    case 'train': {
      const n=Math.max(1,Math.min(12,Math.round(w/900)))
      return rect(0,0,1,1,.2,solid)+repeats(n,i=>rect((i+.016)/n,.035,.968/n,.93,.15,colored)
        +rect((i+.28)/n,.24,.44/n,.52,.07,solid)+bands(4,(i+.3)/n,(i+.7)/n,.26,.74))
    }
    case 'column': return rect(0,0,1,1,.04,'#8599a1')+seg(0,0,1,1,muted)+seg(0,1,1,0,muted)
    case 'tent':
      return rect(0,0,1,1,.08,colored)+seg(.5,0,.5,.68)
        +contour([[.12,.98],[.5,.65],[.88,.98]],`fill="${roomColor}"`)
        +seg(.03,.03,.5,.65,muted)+seg(.97,.03,.5,.65,muted)
    case 'tree': {
      const foliage=Array.from({length:24},(_,i)=>{
        const a=i*Math.PI/12, r=i%2===0?.49:.368
        return [.5+r*Math.cos(a),.5+r*Math.sin(a)]
      })
      return contour(foliage,`fill="${o.color||'#30483e'}"`)+dot(.5,.5,.22,muted)+dot(.5,.5,.05,'fill="currentColor"')
    }
    case 'campfire':return dot(.5,.5,.48,'fill="#4b342d"')+dot(.5,.5,.29,'fill="#e99a54"')+dot(.5,.5,.12,'fill="#fff1c0"')
    case 'building':
      return rect(0,0,1,1,.02,colored)+rect(.045,.045,.91,.91,.01,solid)
        +rect(.2,.21,.26,.35,.02,light)+rect(.53,.21,.26,.35,.02,light)+seg(.15,.79,.84,.79,muted)
    case 'road':
      return rect(0,0,1,1,0,'#30353d')+seg(0,.1,1,.1,muted)+seg(0,.9,1,.9,muted)
        +seg(0,.5,1,.5,`stroke="#dfc596" stroke-dasharray="${num(d*.24)} ${num(d*.16)}"`)
    case 'car':
      return rect(0,0,1,1,.21,colored)+rect(.18,.09,.56,.82,.17,roomColor)
        +rect(.29,.12,.32,.76,.085,solid)+seg(.94,.22,.94,.78)
    case 'lamp':return dot(.5,.5,.42,filled)+dot(.5,.5,.18,'fill="#ffe4a9"')
    case 'stairs':
      return rect(0,0,1,1,0,solid)+repeats(11,i=>seg(0,(i+1)/12,1,(i+1)/12,muted))
        +seg(.5,.86,.5,.17)+contour([[.37,.24],[.5,.07],[.63,.24]],'fill="currentColor"')
    case 'sphere':case 'cylinder':
      return `<ellipse cx="${w/2}" cy="${d/2}" rx="${w/2}" ry="${d/2}" ${filled}/>`+
        (type==='cylinder'?seg(.36,.5,.64,.5)+seg(.5,.36,.5,.64):dot(.36,.36,.102))
    case 'assembly':
      return rect(0,0,1,1,.03,solid,`stroke-dasharray="${Math.min(w,d)*.12} ${Math.min(w,d)*.05}"`)+
        [...o.parts].sort((a,b)=>a.z-b.z).map(p=>{
          const x=(p.x+.5)*w, y=(p.y+.5)*d
          const transform=`transform="rotate(${p.rot} ${x} ${y})" fill-opacity=".78"`
          return p.shape==='box'?shape(x-p.w*w/2,y-p.d*d/2,p.w*w,p.d*d,0,p.color,transform)
            :`<ellipse cx="${x}" cy="${y}" rx="${p.w*w/2}" ry="${p.d*d/2}" fill="${p.color}" ${transform}/>`
        }).join('')
    case 'asset':return rect(0,0,1,1,.07,colored)+contour([[.18,.5],[.5,.18],[.82,.5],[.5,.82]],`fill="${roomColor}"`)
    default: return rect(0,0,1,1,.025,colored)
  }
}

// Every symbol has a local origin at its top left, with its front facing down.
// Doors and windows cut the wall from its interior face towards the exterior.
function symbol(o, wall, mini, selected) {
  const {w,d} = o
  const solid = selected ? '#284b41' : '#343c41'
  const light = selected ? '#376354' : '#414b50'
  const detail = 'opacity=".62"'
  switch (o.type) {
    case 'cabinet': {
      const n = Math.min(48, Math.max(1,Math.round(w/60)))
      return shape(0,0,w,d,1,solid)
        + shape(1,1,w-2,d*.13,0,light,'stroke="none"')
        + repeats(n-1,i => line(w*(i+1)/n,0,w*(i+1)/n,d,detail))
        + line(0,d*.92,w,d*.92,detail)
        + repeats(n,i => line(w*(i+.38)/n,d*.965,w*(i+.62)/n,d*.965))
    }
    case 'fridge':
      return shape(0,0,w,d,4,solid) + line(0,.86*d,w,.86*d)
        + line(w/2,.86*d,w/2,d) + line(.18*w,.94*d,.4*w,.94*d) + line(.6*w,.94*d,.82*w,.94*d)
        + line(.12*w,.12*d,.88*w,.74*d,'opacity=".22"') + line(.88*w,.12*d,.12*w,.74*d,'opacity=".22"')
    case 'sink':
      return shape(0,0,w,d,4,light) + shape(.07*w,.15*d,.86*w,.76*d,6,roomColor)
        + circle(.5*w,.63*d,d*.064,detail) + shape(.475*w,.06*d,.05*w,.28*d,1,light)
    case 'cooktop':
      return shape(0,0,w,d,3,roomColor) + repeats(4,i => circle(w*(i%2 ? .725 : .275),
        d*(i>1 ? .7 : .255), Math.min(w,d)*(i===1||i===2 ? .177 : .127)))
    case 'island':
      return shape(0,0,w,d,3,light) + shape(5,5,w-10,d-10,1,'none',detail)
        + line(5,.27*d,w-5,.27*d,'stroke-dasharray="5 4" opacity=".55"')
    case 'table':
      return shape(0,0,w,d,6,solid) + shape(4,4,w-8,d-8,3,'none',detail)
        + (mini ? '' : repeats(4,i => circle(i%2?w-10:10,i>1?d-10:10,2.7,'opacity=".44"')))
    case 'chair':
      return shape(.045*w,.1*d,.91*w,.88*d,8,solid)
        + shape(.01*w,.025*d,.98*w,.205*d,5,light)
        + (mini ? '' : line(.2*w,.83*d,.8*w,.83*d,'opacity=".4"'))
    case 'pendant':
      // Leave the centre open for selecting and dragging the tabletop underneath.
      return `<ellipse cx="${w/2}" cy="${d/2}" rx="${w*.48}" ry="${d*.48}" stroke-dasharray="5 4"
                stroke-opacity="${selected ? 1 : .72}" pointer-events="stroke"/>`
    case 'window':
      return shape(-.1,d/2-wall-1,w+.2,wall+2,0,roomColor,'stroke="none"')
        + shape(0,d/2-wall,w,wall,0,selected ? '#38645c' : '#42575f')
        + line(0,(d-wall)/2,w,(d-wall)/2) + line(w/2,d/2-wall,w/2,d/2)
    case 'door':
      return shape(0,d/2-wall-1,w,wall+2,0,roomColor,'stroke="none"')
        + line(0,d/2-wall,0,d/2) + line(w,d/2-wall,w,d/2)
        + shape(0,d/2,4,w,0,solid)
        + `<path d="M${w} ${d/2} A${w} ${w} 0 0 1 0 ${d/2+w}" stroke-opacity=".72"/>`
    case 'plant':
      return `<g transform="translate(${w/2} ${d/2}) scale(${w/60} ${d/60})" stroke="${selected ? mint : '#abc7ad'}">
              ${circle(0,0,15,'fill="#293d34"')}
              ${repeats(7,i => `<path d="M0 1 Q-10 -14 0 ${i%2?-29:-24} Q11 -14 0 1"
                fill="#374e45" transform="rotate(${num(i*360/7)})"/>`)}
              ${circle(0,0,4,'fill="#53685f"')}</g>`
    case 'sofa':
      return shape(0,0,w,d,8,solid)
        + repeats(3,i => shape(w*(.085+i*.28),d*.25,w*.27,d*.71,5,light))
        + shape(.02*w,.03*d,.96*w,.2*d,5,light)
        + shape(.01*w,.22*d,.064*w,.75*d,4,light) + shape(.925*w,.22*d,.064*w,.75*d,4,light)
    default: return worldSymbol(o,solid,light,mini)
  }
}

function objectMarkup(o, selected, {wall, scale, mini}) {
  const c = selected ? mint : accents[o.type] || ink
  const label = escapeXml(o.label)
  const controls = mini ? '' : `tabindex="0" role="button" aria-label="${label}" aria-pressed="${selected}"`
  const hit = mini || o.type === 'pendant' ? '' : shape(-1,-1,o.w+2,o.d+2,0,'transparent','stroke="none"')
  const gap=Math.max(4,scale*4)
  const selector = selected && !mini
    ? shape(-gap,-gap,o.w+2*gap,o.d+2*gap,3,'#9df1ca0e',`pointer-events="none" stroke="${mint}" stroke-width="${2.2*scale}" stroke-dasharray="${6*scale} ${3*scale}"`)
    : ''
  const sw=Math.min(scale*(mini?3.7:selected?1.85:1.25), Math.min(o.w,o.d)*(mini ? .24 : .092))
  return `<g data-id="${escapeXml(o.id)}" ${controls} transform="${transform(o)}" color="${c}"
    fill="none" stroke="currentColor" stroke-width="${num(Math.max(.02,sw))}">
      <g transform="translate(${-o.w/2} ${-o.d/2})">
        ${hit}${symbol(o,wall,mini,selected)}${selector}
      </g>
    </g>`
}

// Dimension rails are measured along their local x axis. Vertical text reads bottom to top.
function rail(parts, y, {scale:s,wall}, side=1) {
  const offset = side*(wall + 35*s)
  const cap = 5*s
  const fromWall = side*(wall + 6*s)
  const ticks = parts.map(x =>
    line(x,fromWall,x,offset+side*9*s,'opacity=".48"') +
    line(x-cap,offset+cap,x+cap,offset-cap,`stroke-width="${1.4*s}"`)).join('')
  const values = parts.slice(1).map((x,i) => {
    const distance = x - parts[i]
    const value = mm(distance)
    const size = Math.min(17*s, (distance-6*s)/(value.length*.65))
    if (size < 9*s) return ''
    return `<text x="${num((x+parts[i])/2)}" y="${num(offset-7*s)}"
       text-anchor="middle" font-size="${num(size)}" fill="${mint}" stroke="none">${value}</text>`
  }).join('')
  return `<g transform="translate(0 ${y})">${line(parts[0],offset,parts.at(-1),offset)}${ticks}${values}</g>`
}

function dimensions(scene, options) {
  const {width:w,depth:d} = scene.room
  const parts = (horizontal) => {
    const max = horizontal ? w : d
    const positions = [0,max]
    for (const o of scene.objects) {
      if (!isOpening(o) || (horizontal ? (isSide(o) || o.y < d/2) : (!isSide(o) || o.x < w/2))) continue
      const center = horizontal ? o.x : d-o.y
      for (const pos of [center-o.w/2,center+o.w/2]) if (pos > 0 && pos < max) positions.push(pos)
    }
    return [...new Set(positions)].sort((a,b) => a-b)
  }
  const yparts = parts(false), xparts = parts(true)
  return `<g fill="none" stroke="${mint}" stroke-width="${.8*options.scale}" font-weight="500" opacity=".88">
    ${rail([0,w],0,options,-1)}
    ${xparts.length > 2 ? rail(xparts,d,options) : ''}
    <g transform="translate(0 ${d}) rotate(-90)">
      ${rail([0,d],0,options,-1)}
      ${yparts.length > 2 ? rail(yparts,w,options) : ''}
    </g>
  </g>`
}

function selectedTag(o, scene, s) {
  if (!o) return ''
  const {width,depth} = scene.room
  const text = `${o.label.length > 16 ? o.label.slice(0,15)+'…' : o.label}   ${mm(o.w)} × ${mm(o.d)} mm`
  return `<g transform="translate(${width/2} ${depth+86*s})" pointer-events="none">
    <text fill="${mint}" text-anchor="middle" font-weight="600" font-size="${14*s}" xml:space="preserve">${escapeXml(text)}</text>
  </g>`
}

export function planSvg(scene, selectedId=null, mini=false) {
  validateScene(scene)
  const {width:w,depth:d} = scene.room
  const scale = Math.max(.58,Math.max(w,d)/660)
  const wall = mini ? 16*scale : Math.max(11,scale*2.4)
  const id = 'cad' + (++serial)
  const pad = mini ? wall+8*scale : wall+67*scale
  const viewBox = [-pad,-pad,w+2*pad,d+2*pad+(mini ? 0 : 22*scale)].map(num).join(' ')
  const selected = scene.objects.find(o => o.id === selectedId)
  const props = {scale,wall,mini}
  const objects = [...scene.objects].sort((a,b) => (layers[a.type]??2) - (layers[b.type]??2))
  const step=[50,100,200,500,1000,2000,5000].find(v=>v>=30*scale)
  const grid = mini ? '' : `<defs>
    <pattern id="${id}-grid" width="${step}" height="${step}" patternUnits="userSpaceOnUse" viewBox="0 0 50 50">
      <path d="M50 0H0V50" stroke="#839299" opacity=".23" stroke-width="1.45" fill="none"/>
      <path d="M10 0V50M20 0V50M30 0V50M40 0V50M0 10H50M0 20H50M0 30H50M0 40H50"
        stroke="#839299" opacity=".065" stroke-width=".62"/>
    </pattern>
  </defs>
  <style>
    #${id} [data-id] { cursor:grab }
    #${id} [data-id]:is(:hover,:focus-visible) {color:${mint}; outline:none}
    #${id} [data-id]:active {cursor:grabbing}
  </style>
  ${shape(0,0,w,d,0,roomColor)}
  ${shape(-pad,-pad,w+2*pad,d+2*pad+22*scale,0,`url(#${id}-grid)`)}`
  const walls = ['camp','city'].includes(scene.environment)
    ? shape(0,0,w,d,0,'none',`stroke="#abb5b8" stroke-width="${2*scale}" stroke-dasharray="${6*scale} ${4*scale}"`)
    : `<path fill="${mini ? '#c4cecf' : '#abb5b8'}" fill-rule="evenodd"
    d="M${-wall} ${-wall}H${w+wall}V${d+wall}H${-wall}Z M0 0H${w}V${d}H0Z"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" class="plan-svg" id="${id}" data-plan="${mini?'mini':'editor'}"
    viewBox="${viewBox}" width="100%" height="100%" preserveAspectRatio="xMidYMid meet"
    style="display:block;user-select:none;touch-action:${mini ? 'auto' : 'none'};background:${mini?'transparent':'#181b1e'};font-family:inherit;font-variant-numeric:tabular-nums"
    stroke-linejoin="round" stroke-linecap="round"
    ${mini ? 'aria-hidden="true"' : 'role="group" aria-label="평면도 · 치수 단위 mm"'}>
    ${grid}${walls}
    ${objects.map(o => objectMarkup(o, o.id===selectedId, props)).join('')}
    ${mini ? '' : dimensions(scene,props) + selectedTag(selected,scene,scale)}
  </svg>`
}

// Capture belongs to the stable container. Any redraw triggered by onSelect
// can replace the SVG without losing the gesture or creating new listeners.
const bindings = new WeakMap()
export function bindPlan(container,{onSelect,onCommit,getScene}) {
  bindings.get(container)?.()
  const svg = () => container.querySelector('svg[data-plan="editor"]')
  let drag
  const position = (e, inverse) => new DOMPoint(e.clientX,e.clientY).matrixTransform(inverse)
  const release = () => {
    if (!drag) return
    const {pid} = drag
    drag = undefined
    if (container.hasPointerCapture(pid)) container.releasePointerCapture(pid)
  }
  function down(e) {
    const canvas = svg()
    if (!canvas || !canvas.contains(e.target) || drag || e.button !== 0 || e.isPrimary===false) return
    const id = e.target.closest('[data-id]')?.getAttribute('data-id')
    const start = getScene()
    const item = start.objects.find(o => o.id === id)
    if (!item) { onSelect(null); return }
    const inverse = canvas.getScreenCTM()?.inverse()
    if (!inverse) return
    e.preventDefault()
    drag = {pid:e.pointerId, item, start, inverse, point:position(e,inverse), x:e.clientX, y:e.clientY}
    container.setPointerCapture(e.pointerId)
    onSelect(item.id)
  }
  function move(e) {
    if (!drag || drag.pid !== e.pointerId) return
    if (!drag.current && Math.hypot(e.clientX-drag.x,e.clientY-drag.y) < 3) return
    const {item:o,start,point,inverse} = drag
    const cursor = position(e,inverse)
    const {width:w, depth:d} = start.room
    let x = clamp(Math.round(o.x + cursor.x-point.x),0,w)
    let y = clamp(Math.round(o.y + cursor.y-point.y),0,d)
    if (isOpening(o)) {
      const vertical = isSide(o)
      const len = vertical ? d : w
      const margin = Math.min(len/2,o.w/2)
      if (vertical) { x=o.x; y=clamp(y,margin,d-margin) }
      else { y=o.y; x=clamp(x,margin,w-margin) }
    }
    if (drag.lastX===x && drag.lastY===y) return
    drag.lastX = x
    drag.lastY = y
    drag.current = x === o.x && y === o.y ? start : editObject(start,o.id,{x,y})
    const canvas = svg()
    if (!canvas) return
    // Move the selected family in-place. No history entry or three.js
    // rebuild until pointerup, including on a slow touch display.
    const next = new Map(drag.current.objects.map(k => [k.id,k]))
    for (const group of canvas.querySelectorAll('[data-id]')) {
      const o = next.get(group.getAttribute('data-id'))
      if (o) group.setAttribute('transform',transform(o))
    }
  }
  function up(e) {
    if (!drag || drag.pid !== e.pointerId) return
    move(e)
    const {current,start} = drag
    release()
    if (current && current !== start) onCommit(current)
  }
  function cancel(e) {
    if (!drag || (e && e.pointerId !== drag.pid)) return
    const {current,item} = drag
    release()
    const canvas = svg()
    if (canvas && current) canvas.outerHTML = planSvg(getScene(),item.id)
  }
  function key(e) {
    if (!svg()?.contains(e.target)) return
    const id = e.target.closest('[data-id]')?.getAttribute('data-id')
    if (id && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault()
      onSelect(id)
    }
  }
  const events = {pointerdown:down,pointermove:move,pointerup:up,pointercancel:cancel,lostpointercapture:cancel,keydown:key}
  function unbind() {
    cancel()
    for (const [type,fn] of Object.entries(events)) container.removeEventListener(type,fn)
    if (bindings.get(container) === unbind) bindings.delete(container)
  }
  for (const [type,fn] of Object.entries(events)) container.addEventListener(type,fn)
  bindings.set(container,unbind)
  return unbind
}
