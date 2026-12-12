import test from 'node:test'
import assert from 'node:assert/strict'
import {searchCatalog,downloadCatalog} from '../catalog.mjs'

test('Khronos metadata search is local and returns distinct attributed CC0 assets',async t=>{
  t.mock.method(globalThis,'fetch',()=>{throw Error('network should not be used')})
  const all = await searchCatalog('')
  assert.equal(all.length,14)
  assert.equal(new Set(all.map(row=>row.id)).size,all.length)
  for(const item of all){
    assert.match(item.id,/^[a-z][a-z0-9-]+$/)
    assert.match(item.source,/^https:\/\/github.com\/KhronosGroup\/glTF-Sample-Assets\/tree\/[a-f0-9]{40}\/Models\/[A-Za-z0-9]+$/)
    assert.equal(item.license,'CC0-1.0')
    assert.ok(item.label&&item.title&&item.width>0)
  }
  all[0].label='changed'
  assert.equal((await searchCatalog('패브릭 의자'))[0].label,'패브릭 의자')
  assert.equal((await searchCatalog('SHEEN-Chair'))[0].id,'sheen-chair')
  assert.equal((await searchCatalog('화병'))[0].id,'glass-vase-flowers')
  assert.equal((await searchCatalog('자동차'))[0].id,'toy-car')
  assert.equal((await searchCatalog('티라노사우루스')).length,0)
  assert.equal(globalThis.fetch.mock.calls.length,0)
})
test('rejects unknown URLs and objects before fetching',async t=>{
  t.mock.method(globalThis,'fetch',()=>{throw Error('unexpected network request')})
  for(const id of ['../../test','https://example.org/x','__proto__','',null,{},'sheen-chair?x'])
    await assert.rejects(downloadCatalog(id),/카탈로그/)
  assert.equal(globalThis.fetch.mock.calls.length,0)
})
test('rejects incorrect bytes even with a matching GLB header and expected size',async t=>{
  const data=Buffer.alloc(116948)
  data.write('glTF')
  data.writeUInt32LE(2,4)
  data.writeUInt32LE(data.length,8)
  const fetch=t.mock.method(globalThis,'fetch',async()=>new Response(data))
  await assert.rejects(downloadCatalog('paint-sphere'),/원본과 일치하지/)
  const [url,opts]=fetch.mock.calls[0].arguments
  assert.match(url,/^https:\/\/raw\.githubusercontent\.com\/KhronosGroup\/glTF-Sample-Assets\/[0-9a-f]{40}\/Models\/ClearCoatCarPaint\/glTF-Binary\/ClearCoatCarPaint\.glb$/)
  assert.equal(opts.redirect,'error')
})
