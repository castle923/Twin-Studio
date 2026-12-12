import validator from 'gltf-validator'
import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {validateScene} from '../web/planner.mjs'
for(const dir of ['Walnut-6','Oak-4-Night']){
 const root=new URL('../exports/'+dir+'/',import.meta.url)
 const scene=validateScene(JSON.parse(await readFile(new URL('scene.json',root),'utf8')))
 const data=await readFile(new URL('room.glb',root))
 const result=await validator.validateBytes(new Uint8Array(data),{maxIssues:1000})
 assert.equal(result.issues.numErrors,0)
 assert.equal(result.issues.numWarnings,0)
 const json=JSON.parse(data.toString('utf8',20,20+data.readUInt32LE(12)))
 const camera=json.nodes.find(n=>n.name==='KitchenView')
 assert.ok(camera)
 const [x,y,z]=camera.matrix.slice(-4)
 assert.ok(x>0&&x<scene.room.width/100&&z>0&&z<scene.room.depth/100&&y>0&&y<scene.room.height/100)
 for(const obj of scene.objects) assert.ok(json.nodes.some(n=>n.name===obj.id))
 assert.equal(json.nodes[0].matrix[0],.01)
 console.log(dir, result.info.totalTriangleCount, 'triangles, all objects and camera verified')
}
