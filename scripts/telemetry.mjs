#!/usr/bin/env node
// A read-only CPU sampler and a one-way, loopback-only NDJSON telemetry bridge.
import {cpus} from 'node:os'
import {parseArgs} from 'node:util'
import {setTimeout as sleep} from 'node:timers/promises'
import {pathToFileURL} from 'node:url'
import {makeTelemetry} from '../studio-services.mjs'

const HELP = [
  'Twin Studio · 로컬 데이터 연결',
  '  node scripts/telemetry.mjs cpu machine1 [--interval 2000] [--count 3]',
  '  node scripts/telemetry.mjs stdin',
  '  공통 옵션  --port 47831  또는 환경 변수 TWIN_PORT',
  'CPU 사용률은 이 PC 전체의 값입니다. Ctrl+C로 종료합니다.',
  'stdin 입력은 한 줄에 JSON 한 건입니다. TELEMETRY.md의 예시를 확인하세요.'
].join('\n')

function integer(value, min, max, name) {
  const n = Number(value)
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(n) || n < min || n > max)
    throw Error(name+'에 '+min+'~'+max+' 범위의 정수를 입력하세요.')
  return n
}

export function options(argv, env=process.env) {
  const {values:v, positionals:p} = parseArgs({args:argv, allowPositionals:true, options:{
    port:{type:'string'}, interval:{type:'string'}, count:{type:'string'},
    help:{type:'boolean',short:'h'}, cpu:{type:'string'}, stdin:{type:'boolean'}
  }})
  if (v.help || (!p.length && v.cpu === undefined && !v.stdin)) return {mode:'help'}
  if ((v.cpu !== undefined && v.stdin) || ((v.cpu !== undefined || v.stdin) && p.length)) throw Error(HELP)
  const port=integer(v.port ?? env.TWIN_PORT ?? '47831',1,65535,'포트')
  const mode=v.cpu !== undefined ? 'cpu' : v.stdin ? 'stdin' : p[0]
  if (mode==='stdin' && p.length<=1 && v.interval===undefined && v.count===undefined) return {mode,port}
  if (mode!=='cpu' || (v.cpu===undefined && p.length!==2)) throw Error(HELP)
  const id=v.cpu ?? p[1]
  makeTelemetry().update({id,state:'running',utilization:0})
  return {mode,id,port,interval:integer(v.interval ?? '2000',250,9000,'전송 간격(ms)'),
          count:v.count===undefined ? Infinity : integer(v.count,1,10000000,'전송 횟수')}
}

// Aggregate scheduler time across logical processors. A topology change or reset
// means the two snapshots cannot be compared. Never manufacture a zero reading.
export function cpuPercent(before,after) {
  if (!before.length || before.length!==after.length) return null
  let idle=0,total=0
  for (let i=0; i<before.length; i++) {
    for (const field of ['user','nice','sys','idle','irq']) {
      const diff=after[i].times[field]-before[i].times[field]
      if (!Number.isFinite(diff) || diff<0) return null
      total+=diff
      if (field==='idle') idle+=diff
    }
  }
  return total>0 ? Math.round(1000*(total-idle)/total)/10 : null
}

export function sensorPayload(line) {
  let value
  try { value=JSON.parse(line) } catch { throw Error('올바른 JSON을 한 줄에 입력하세요.') }
  makeTelemetry().update(value)
  // Send only fields the server understands, never arbitrary serial-port data.
  const fields=({id,state,utilization,temperature})=>({
    id,state,utilization,...(temperature==null ? {} : {temperature})
  })
  return Array.isArray(value.devices) ? {devices:value.devices.map(fields)} : fields(value)
}

// Bound pending input even if an upstream stream never emits a newline.
async function* readLines(input) {
  let size=0,parts=[],line=0
  for await (const chunk of input) {
    const bytes=Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    let pos=0
    while (pos<bytes.length) {
      const nl=bytes.indexOf(10,pos)
      const end=nl===-1 ? bytes.length : nl
      size+=end-pos
      if (size<=128000) parts.push(bytes.subarray(pos,end))
      if (nl===-1) break
      yield {number:++line, text:size>128000 ? null : Buffer.concat(parts).toString('utf8').trim()}
      parts=[];size=0;pos=end+1
    }
  }
  if (size) yield {number:++line,text:size>128000 ? null : Buffer.concat(parts).toString('utf8').trim()}
}

async function post(port,payload,send) {
  let res
  try {
    res=await send('http://127.0.0.1:'+port+'/api/telemetry',{
      method:'POST',headers:{'Content-Type':'application/json'},redirect:'error',
      body:JSON.stringify(payload),signal:AbortSignal.timeout(4000)
    })
  } catch {
    throw Error('로컬 서버에 연결할 수 없습니다. Start.cmd와 포트 '+port+'을 확인하세요.')
  }
  const data=await res.json().catch(()=>null)
  if (!res.ok || !Number.isInteger(data?.accepted) || data.accepted<1)
    throw Error('서버가 데이터를 받지 못했습니다. HTTP '+res.status+' (포트 '+port+')')
  return data.accepted
}

export async function run(config, io={}) {
  const log=io.log ?? console.log
  const warn=io.warn ?? console.error
  const send=io.send ?? fetch
  if (config.mode==='help') {log(HELP);return 0}
  const port=integer(config.port,1,65535,'포트')
  if (config.mode==='cpu') {
    const sample=io.cpus ?? cpus
    const wait=io.wait ?? sleep
    let previous=sample()
    let missed=0
    for (let sent=0; sent<config.count;) {
      await wait(config.interval)
      const next=sample()
      const utilization=cpuPercent(previous,next)
      previous=next
      if (utilization===null) {
        if (++missed>=3) throw Error('CPU 시간 변화를 읽을 수 없습니다.')
        continue
      }
      missed=0
      const record={id:config.id,state:utilization===0?'idle':'running',utilization}
      await post(port,record,send)
      sent++
      log('PC CPU '+utilization.toFixed(1)+'%  →  '+config.id+'  ('+sent+')')
    }
    return 0
  }
  if (config.mode!=='stdin') throw Error(HELP)
  let bad=false
  for await (const {number,text} of readLines(io.input ?? process.stdin)) {
    if (text==='') continue
    let payload
    try {
      if (text===null) throw Error('한 줄은 128,000바이트 이하여야 합니다.')
      payload=sensorPayload(text)
    } catch (e) {
      warn(number+'행 오류  '+e.message);bad=true;continue
    }
    const accepted=await post(port,payload,send)
    log(number+'행  '+accepted+'개 장비 반영')
  }
  return bad ? 1 : 0
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try { process.exitCode=await run(options(process.argv.slice(2))) }
  catch (e) { console.error(e.message);process.exitCode=1 }
}
