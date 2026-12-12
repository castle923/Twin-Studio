import {mkdir, copyFile, writeFile} from 'node:fs/promises';
import {dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
async function cp(src, dst) {
  const file='web/vendor/'+dst;
  await mkdir(dirname(file),{recursive:true});
  await copyFile('node_modules/'+src,file);
}
for(const file of ['three.core.js','three.module.js']) await cp('three/build/'+file,file);
for(const file of ['utils/SkeletonUtils.js','loaders/GLTFLoader.js','geometries/RoundedBoxGeometry.js','controls/OrbitControls.js','environments/RoomEnvironment.js','utils/BufferGeometryUtils.js','exporters/GLTFExporter.js']){
  await cp('three/examples/jsm/'+file,'addons/'+file);
}
for (const font of ['pretendard','manrope']) {
  await cp('@fontsource-variable/'+font+'/files/'+font+'-latin-wght-normal.woff2',font+'.woff2');
  await cp('@fontsource-variable/'+font+'/LICENSE',font+'-LICENSE.txt');
}
for(const lib of ['three','lucide']) await cp(lib+'/LICENSE',lib+'-LICENSE.txt');
const icons={};
for(const key of ('factory warehouse building tent coffee train-front trees blocks circle-pause circle-play box boxes layers armchair lamp-desk lamp-ceiling panel-top sun moon star scan-line camera image image-plus focus maximize minimize expand settings-2 settings sliders-horizontal mouse-pointer-2 hand plus minus pencil check x rotate-ccw rotate-cw arrow-up arrow-down undo-2 redo-2 square-dashed arrow-left arrow-right chevron-right chevron-down chevron-up save folder-open file-down download share-2 upload cloud cloud-check ruler grid-2x2 layout-dashboard move-3d move-horizontal orbit footprints view square copy scan-eye wand-sparkles sparkles package tree-pine refrigerator panel-left panel-right panel-top-open door-open cooking-pot glass-water lamp table-2 frame sun-medium sunset lightbulb command info refresh-cw swatch-book palette circle-check activity gauge chart-no-axes-column ellipsis expand fullscreen maximize-2 minimize-2 pointer move workflow house keyboard square-stack waypoints drafting-compass folder clock-3 brick-wall wallpaper panel-bottom-close panel-bottom-open message-square-text shrink monitor monitor-play inbox list panel-top-dashed blinds scan bot brain-circuit').toLowerCase().split(' ')){
  try { const {default:node}=await import(pathToFileURL('node_modules/lucide/dist/esm/icons/'+key+'.mjs'));icons[key]=node; }
  catch { console.warn('Unavailable icon:',key); }
}
await writeFile('web/vendor/icons.js','// Lucide, ISC. See lucide-LICENSE.txt\nexport default '+JSON.stringify(icons)+';\n');



