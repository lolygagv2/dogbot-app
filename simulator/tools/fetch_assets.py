import json,subprocess,os,hashlib,sys
from concurrent.futures import ThreadPoolExecutor
UA='scene-asset-fetcher/1.0'
def get(url,out=None):
    a=['curl','-sfL','--retry','3','-A',UA,url]
    if out: os.makedirs(os.path.dirname(out),exist_ok=True); return subprocess.run(a+['-o',out]).returncode
    return subprocess.run(a,capture_output=True).stdout
def dl(t):
    url,md5,out=t
    if os.path.exists(out) and hashlib.md5(open(out,'rb').read()).hexdigest()==md5: return 0
    get(url,out); ok=hashlib.md5(open(out,'rb').read()).hexdigest()==md5
    if not ok: print('MD5 MISMATCH',out)
    return os.path.getsize(out)
def model(n):
    f=json.loads(get(f'https://api.polyhaven.com/files/{n}')); 
    g=f['gltf']['1k']['gltf']; r=[(g['url'],g['md5'],f'assets/models/{n}/{n}.gltf')]
    for p,i in g['include'].items(): r.append((i['url'],i['md5'],f'assets/models/{n}/{p}'))
    return r
def tex(n):
    f=json.loads(get(f'https://api.polyhaven.com/files/{n}')); r=[]
    for k,o in (('Diffuse','diff'),('nor_gl','nor'),('arm','arm'),('Rough','rough')):
        if k in f: i=f[k]['1k']['jpg']; r.append((i['url'],i['md5'],f'assets/textures/{n}/{o}.jpg'))
    return r
here=os.path.dirname(os.path.abspath(__file__)); models=open(here+'/models.txt').read().split(); texs=open(here+'/texs.txt').read().split()
os.makedirs(here+'/../.cache',exist_ok=True); os.chdir(here+'/../.cache')
for n in ('models','textures'): open(n+'.json','wb').write(get(f'https://api.polyhaven.com/assets?type={n}')) # authors, for licences.py
def safe(fn,n):
    try: return fn(n)
    except Exception as e: print('FAIL',n,e); return []
with ThreadPoolExecutor(16) as ex:
    jobs=[j for l in list(ex.map(lambda n:safe(model,n),models))+list(ex.map(lambda n:safe(tex,n),texs)) for j in l]
    tot=sum(ex.map(dl,jobs))
print(len(jobs),'files',tot/1e6,'MB new')
