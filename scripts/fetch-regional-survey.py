"""Select near survey tiles and coarser distant tiles from official PLATEAU catalogs.
The source list can be reused with fetch-tokyo-survey.py's download format.
"""
import json, math, concurrent.futures as cf, pathlib, subprocess, sys
from urllib.parse import urljoin
LOCATIONS={
'yokohama':(35.45495,139.63139,['14103','14104','14102','14106','14105','14101','14109']),
'shinyokohama':(35.5099852,139.6195259,['14109','14102','14118','14101','14106','14103']),
'ikebukuro':(35.729383,139.718153,['13116','13105','13104','13117','13119','13120']),
}
key=sys.argv[1]; lat,lon,ids=LOCATIONS[key]; out=pathlib.Path(sys.argv[2] if len(sys.argv)>2 else '/tmp/sky-survey-'+key);out.mkdir(exist_ok=True)
catalog=pathlib.Path(sys.argv[3] if len(sys.argv)>3 else '/tmp/sky-add-districts')
sources=json.loads((catalog/'sources.json').read_text())
jobs=[]
cx,cy=map(math.radians,(lon,lat));scale=6371000*math.cos(cy)
def walk(t,d,id):
 r=t['boundingVolume']['region'];x=((r[0]+r[2])/2-cx)*scale;y=((r[1]+r[3])/2-cy)*6371000;dist=math.hypot(x,y)
 dx=max((r[0]-cx)*scale,0,(cx-r[2])*scale);dy=max((r[1]-cy)*6371000,0,(cy-r[3])*6371000)
 edge=math.hypot(dx,dy);ch=t.get('children',[])
 # 1.8 km full resolution where possible; surrounding skyline remains surveyed
 # at lower LOD. A huge district subdivides one extra level before capping.
 if ch and ((d<2 and edge<5200) or (edge<1800 and d<5) or (edge<3200 and d<3)):
  for c in ch:walk(c,d+1,id)
 elif t.get('content'):
  u=t['content']['uri'];name=u.replace('/','-');jobs.append((id,urljoin(sources[id],u),name,dist))
for id in ids:
 walk(json.loads((catalog/(id+'.json')).read_text())['root'],0,id)
jobs.sort(key=lambda j:j[-1]);print(key,'jobs',len(jobs),flush=True)
def fetch(j):
 id,u,name,dist=j;p=out/(id+'-'+name)
 if not p.exists():subprocess.run(['curl','-fsSL','--retry','2','--max-time','35',u,'-o',str(p)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
 if not p.exists() or p.read_bytes()[:4]!=b'b3dm':raise RuntimeError('missing tile '+u)
 return j
with cf.ThreadPoolExecutor(max_workers=10) as pool:
 for i,j in enumerate(pool.map(fetch,jobs)):
  if i%20==0:print(key,i,len(jobs),flush=True)
(out/'jobs.json').write_text(json.dumps(jobs));(pathlib.Path('docs')/f'{key}-survey-sources.json').write_text(json.dumps(jobs,indent=1)+'\n')
