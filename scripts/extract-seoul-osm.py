"""Convert local OSM XML bbox extracts into anonymous building/road geometry.
OSM database attribution and ODbL conditions: docs/seoul-sources.md.
No OSM contributor IDs, user names or metadata are retained.
"""
import glob,json,sys,xml.etree.ElementTree as E,re,math
from pathlib import Path
from PIL import Image,ImageDraw,ImageFilter
import numpy as np
root=Path(__file__).resolve().parents[1];assets=root/'assets'
ways={};nodes={};bounds=[]
for path in sorted(glob.glob(sys.argv[1]+'/*.osm')):
 if Path(path).name=='test.osm':continue
 r=E.parse(path).getroot();bounds.append(r.find('bounds').attrib)
 nodes.update({e.attrib['id']:[float(e.attrib['lat']),float(e.attrib['lon'])] for e in r.findall('node')});ways.update({e.attrib['id']:e for e in r.findall('way')})
dem=json.loads((assets/'seoul-dem.json').read_text());elev=Image.open(assets/'seoul-dem-13.png').convert('RGB')
def ground(lat,lon):
 x=int(((lon+180)/360*2**dem['z']-dem['x'])*256);y=int(((1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*2**dem['z']-dem['y'])*256)
 x=max(0,min(elev.width-1,x));y=max(0,min(elev.height-1,y));r,g,b=elev.getpixel((x,y));return dem['datum']+r*256+g+b/256-32768
buildings=[];roads=[];stats={'height':0,'levels':0,'estimated':0,'hostExcluded':0}
for w in ways.values():
 t={e.attrib['k']:e.attrib['v'] for e in w.findall('tag')};refs=[n.attrib['ref'] for n in w.findall('nd')]
 if any(x not in nodes for x in refs):continue
 points=[nodes[x] for x in refs]
 if t.get('highway') in {'motorway','trunk','primary','secondary','tertiary','residential'} and len(points)>1:roads.append([t['highway'],points])
 if t.get('building','no') in {'no','roof','construction'} or len(points)<4 or refs[0]!=refs[-1]:continue
 points=points[:-1];lat,lon=np.mean(points,axis=0);distance=math.hypot((lat-37.5125)*111000,(lon-127.1025)*88000)
 # Keep the occupied tower's actual site free for its authored silhouette.
 if distance<55:stats['hostExcluded']+=1;continue
 def numeric(k):
  v=t.get(k,'');m=re.match(r'^(\d+(?:\.\d+)?)\s*(m|ft|feet)?$',v)
  if not m:return None
  n=float(m[1]);return n*.3048 if m[2] in ('ft','feet') else n
 height=numeric('height');levels=numeric('building:levels')
 if height and 2<height<300:kind='height'
 elif levels and 0<levels<90:height=levels*3.1;kind='levels'
 else:height=12 if t['building'] in {'apartments','commercial','office'} else 6;kind='estimated'
 stats[kind]+=1;buildings.append(dict(id=w.attrib['id'],points=points,height=height,kind=kind,ground=ground(lat,lon)))
print(len(buildings),stats,len(roads));(Path(sys.argv[2])).write_text(json.dumps(dict(buildings=buildings,roads=roads,stats=stats,bounds=bounds),separators=(',',':')))
# Add estimated illumination along mapped roads rather than arbitrary road locations.
for s in json.loads((assets/'seoul-night-atlas.json').read_text()):
 z,x,y,side=[s[k] for k in ('z','x','y','side')];dim=side*256;image=Image.open(assets/f'seoul-night-{z}.webp').convert('RGB');line=Image.new('RGB',(dim,dim));d=ImageDraw.Draw(line)
 def px(p):
  lat,lon=p;return ((lon+180)/360*2**z*256-x*256,((1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*2**z-y)*256)
 for kind,points in roads:
  p=[px(a) for a in points];wide=kind in {'motorway','trunk','primary'};d.line(p,fill=(220,140,66) if wide else (100,88,55),width=2 if wide and z>=14 else 1)
 a=np.asarray(image).astype(float);b=np.asarray(line).astype(float);blur=np.asarray(line.filter(ImageFilter.GaussianBlur(1.8))).astype(float);out=np.uint8(np.clip(a+b*.65+blur*.55,0,255));Image.fromarray(out).save(assets/f'seoul-night-{z}.webp',quality=88)
