"""Bundle distributable files only, never include the user's local assets or saved project."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import json, hashlib

root = Path(__file__).resolve().parents[1]
sources = ['.gitignore','README.md','TELEMETRY.md','PERFORMANCE.md','Start.cmd','Unreal-FPS.cmd',
           'Unreal-Open.cmd','package.json','package-lock.json','server.mjs','catalog.mjs',
           'studio-ai.mjs','studio-create.mjs','studio-services.mjs','scenes/kitchen.json',
           'Unreal/Run.ps1','Unreal/README.md','Unreal/.gitignore','Unreal/DigitalTwin.uproject']
for pattern in ['web/*.js','web/*.mjs','web/index.html','web/style.css','web/logo.svg','web/vendor/**/*',
                'Unreal/Content/Python/*.py','Unreal/Tools/*.py','Unreal/Config/*.ini',
                'scripts/*.mjs','scripts/*.py','scripts/ue.ps1','tests/*.test.mjs','tests/test_four.py']:
    sources.extend(p.relative_to(root).as_posix() for p in root.glob(pattern) if p.is_file())
for demo in ['Oak-4-Night','Walnut-6','2026-12-12T16-57-03-957Z-181ff','2026-12-12T17-11-39-048Z-22c1d']:
    for name in ['room.glb','scene.json','view.jpg','plan.svg']:
        sources.append('exports/'+demo+'/'+name)
out = root/'Twin-Studio-0.2.zip'
with ZipFile(out,'w',compression=ZIP_DEFLATED,compresslevel=6) as z:
    for name in sorted(set(sources)):
        assert not any(s in name for s in ['.local/','assets/','saved-','current.json','node_modules/'])
        z.write(root/name,name)
with ZipFile(out) as z:
    assert z.testzip() is None
    assert json.loads(z.read('package.json'))['version']=='0.2.0'
    assert len(json.loads(z.read('scenes/kitchen.json'))['objects'])>0
    print(len(z.namelist()),'files checked')
print(out.name, out.stat().st_size, 'bytes SHA-256',hashlib.sha256(out.read_bytes()).hexdigest())
