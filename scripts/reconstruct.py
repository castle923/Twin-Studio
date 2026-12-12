"""Single-view, relative-depth surface. No network access or temporary images."""
import io, json, struct, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageOps
import onnxruntime as ort

def estimate(im):
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 4
    session = ort.InferenceSession(str(Path(__file__).resolve().parents[1]/'.local/depth.onnx'),
                                   sess_options=opts, providers=['CPUExecutionProvider'])
    dims = tuple(max(98, round(n*37/max(im.size))*14) for n in im.size)
    a = np.asarray(im.resize(dims, Image.Resampling.BICUBIC), dtype=np.float32)/255
    a = (a-[.485,.456,.406])/[.229,.224,.225]
    pred = session.run(None, {'pixel_values': a.transpose(2,0,1)[None].astype(np.float32)})[0][0]
    return Image.fromarray(pred)

def unproject(im, pred, span):
    w,h = (max(16, round(n*288/max(im.size))) for n in im.size)
    disp = np.asarray(pred.resize((w,h), Image.Resampling.BILINEAR))
    lo,hi = np.percentile(disp,[1,99])
    if not np.isfinite(hi-lo) or hi-lo < 1e-6:
        raise ValueError('Insufficient depth variation')
    # Approximate focal length for a 65 degree horizontal field of view.
    z = (span/1.274)/(1+2.8*np.clip((disp-lo)/(hi-lo),0,1))
    y,x = np.mgrid[:h,:w]
    u,v = x/(w-1), y/(h-1)
    pos = np.stack(((u-.5)*z*1.274,(.5-v)*z*1.274*h/w,-z),axis=2).reshape(-1,3)
    pos -= (pos.min(axis=0)+pos.max(axis=0))/2
    pos[:,1] -= pos[:,1].min()
    pos *= span/np.ptp(pos[:,0])
    uv = np.stack((u,v),axis=2).reshape(-1,2)
    a = (y*w+x)[:-1,:-1].ravel()
    tris = np.vstack((np.stack([a,a+w,a+1],axis=1), np.stack([a+1,a+w,a+w+1],axis=1)))
    edges = z.ravel()[tris]
    # Keep neighboring samples connected. Choose the smaller depth jump for
    # each diagonal to minimize stretching without leaving holes in the front view.
    flat = z.ravel()
    flip = np.abs(flat[a]-flat[a+w+1]) < np.abs(flat[a+1]-flat[a+w])
    q = a[flip]
    tris[:len(a)][flip] = np.stack([q,q+w,q+w+1],axis=1)
    tris[len(a):][flip] = np.stack([q,q+w+1,q+1],axis=1)
    if len(tris)<100: raise ValueError('Insufficient surface')
    return pos.astype('<f4'), uv.astype('<f4'), tris.astype('<u4')

def glb(im, pos, uv, tris):
    img = io.BytesIO()
    im.save(img,format='JPEG',quality=92)
    binary = bytearray()
    views = []
    for data in (pos.tobytes(),uv.tobytes(),tris.tobytes(),img.getvalue()):
        views.append(dict(buffer=0, byteOffset=len(binary), byteLength=len(data)))
        binary.extend(data)
        binary.extend(bytes(-len(data)%4))
    gltf = dict(asset=dict(version='2.0',generator='Twin Studio / Relative depth'),
        scene=0, scenes=[dict(nodes=[0])],nodes=[dict(mesh=0)],
        meshes=[dict(primitives=[dict(attributes=dict(POSITION=0,TEXCOORD_0=1),indices=2, material=0)])],
        buffers=[dict(byteLength=len(binary))],bufferViews=views,
        accessors=[dict(bufferView=0,componentType=5126,count=len(pos),type='VEC3',min=pos.min(axis=0).tolist(),max=pos.max(axis=0).tolist()),
                   dict(bufferView=1,componentType=5126,count=len(uv),type='VEC2'),
                   dict(bufferView=2,componentType=5125,count=tris.size,type='SCALAR')],
        textures=[dict(source=0)], images=[dict(bufferView=3,mimeType='image/jpeg')],
        extensionsUsed=['KHR_materials_unlit'],
        materials=[dict(pbrMetallicRoughness=dict(baseColorTexture=dict(index=0), metallicFactor=0),
                        doubleSided=True,extensions=dict(KHR_materials_unlit={}))])
    desc = json.dumps(gltf,separators=(',',':')).encode()
    desc += b' '*(-len(desc)%4)
    return struct.pack('<4sIII4s',b'glTF',2,28+len(desc)+len(binary),len(desc),b'JSON')+desc+struct.pack('<I4s',len(binary),b'BIN\0')+binary

if __name__=='__main__':
    im = Image.open(io.BytesIO(sys.stdin.buffer.read()),formats=['JPEG'])
    if min(im.size)<48 or max(im.size)>2400 or max(im.size)/min(im.size)>5:
        raise ValueError('Image size')
    im = ImageOps.exif_transpose(im).convert('RGB')
    mesh = unproject(im,estimate(im),float(sys.argv[1])/100)
    sys.stdout.buffer.write(glb(im,*mesh))
