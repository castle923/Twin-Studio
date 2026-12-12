"""Install the offline depth model in an isolated local environment."""
import hashlib, os, subprocess, sys, urllib.request, venv
from pathlib import Path

root = Path(__file__).resolve().parent.parent / '.local'
env = root / 'depth-env'
python = env / ('Scripts/python.exe' if os.name == 'nt' else 'bin/python')
if not python.is_file():
    venv.create(env, with_pip=True)
subprocess.check_call([str(python), '-m', 'pip', 'install', '--only-binary=:all:', '--disable-pip-version-check',
                       'numpy==1.26.4', 'Pillow==11.3.0', 'onnxruntime==1.22.1'])
dest = root / 'depth.onnx'
expected = 'afb6a5c28f3b6bf1618c6e43f02073ef9dfdc70e937502d51603e57b0a1df10c'
def valid(file):
    return file.exists() and hashlib.sha256(file.read_bytes()).hexdigest() == expected
if not valid(dest):
    tmp = root / 'depth.onnx.part'
    urllib.request.urlretrieve('https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/4472b7362082ad9968fee890ca0f1e5aca36b93d/onnx/model.onnx', tmp)
    if not valid(tmp):
        raise RuntimeError('Model SHA256 mismatch')
    tmp.replace(dest)
print('Depth Anything V2 Small ready', dest)
