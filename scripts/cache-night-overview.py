"""Cache the actual official PLATEAU district-root coarse models for the NW skyline.
Root and geometry remain unchanged; all children continue to use official URLs.
"""
from pathlib import Path
import concurrent.futures as cf
import json,os,ssl,struct,urllib.request
from urllib.parse import urljoin
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'assets'/'night-overview'
OUT.mkdir(exist_ok=True)
districts=('27127_kita-ku','27128_chuo-ku','27106_nishi-ku','27103_fukushima-ku','27123_yodogawa-ku','27107_minato-ku','27104_konohana-ku')
ctx=ssl.create_default_context()
if os.getenv('SSL_CERT_FILE'):ctx.load_verify_locations(os.environ['SSL_CERT_FILE'])
manifest=json.loads((ROOT/'assets'/'osaka-tiles.json').read_text())
def read(url):
    with urllib.request.urlopen(url,context=ctx,timeout=40) as f:return f.read()
def cache(url):
    district=next(x for x in districts if x in url)
    data=json.loads(read(url));root=data['root']
    def fix(n):
        if 'content' in n:n['content']['uri']=urljoin(url,n['content']['uri'])
        for child in n.get('children',[]):fix(child)
    fix(root)
    b3dm=root['content']['uri'];blob=read(b3dm)
    assert blob[:4]==b'b3dm' and struct.unpack('<I',blob[8:12])[0]==len(blob)
    fname=district+'.b3dm';(OUT/fname).write_bytes(blob)
    root['content']['uri']='/assets/night-overview/'+fname
    (OUT/(district+'.json')).write_text(json.dumps(data,separators=(',',':')))
    print(district,len(blob),flush=True)
    return url,'/assets/night-overview/'+district+'.json'
urls=[n['content']['uri'] for n in manifest['root']['children'] if any(name in n['content']['uri'] for name in districts)]
assert len(urls)==len(districts)
with cf.ThreadPoolExecutor(max_workers=7) as e:cachemap=dict(e.map(cache,urls))
(OUT/'index.json').write_text(json.dumps(cachemap,indent=2)+'\n')

# Fast skyline-only tileset; district roots are exact survey content, not invented boxes.
children=[]
for local in cachemap.values():
    root=json.loads((ROOT/local.lstrip('/')).read_text())['root']
    children.append({k:v for k,v in root.items() if k!='children'}|{'geometricError':0,'refine':'REPLACE'})
fallback={'asset':manifest['asset'],'geometricError':500,'root':{'boundingVolume':manifest['root']['boundingVolume'],'refine':'ADD','geometricError':500,'children':children}}
(OUT/'skyline.json').write_text(json.dumps(fallback,separators=(',',':'))+'\n')
