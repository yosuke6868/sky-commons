"""Seoul 2016 EOxCloudless CC BY 4.0 and open Terrarium elevation.
Day imagery is 10m source imagery; night is estimated. See docs/seoul-sources.md.
"""
import math,subprocess,concurrent.futures as cf,io,json,pathlib
import numpy as np
from PIL import Image,ImageFilter
root=pathlib.Path(__file__).resolve().parents[1]/'assets';lat,lon=37.5125,127.1025;R=20037508.342789244
specs=[]
for z,side in [(12,3),(14,4),(16,5)]:
 x=math.floor((lon+180)/360*2**z)-side//2;y=math.floor((1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*2**z)-side//2;specs.append(dict(z=z,x=x,y=y,side=side))
def atlas(s):
 z,x,y,side=[s[k] for k in ('z','x','y','side')];dim=side*256;u=lambda a:-R+2*R*a/2**z;v=lambda a:R-2*R*a/2**z
 bbox=','.join(str(i) for i in [u(x),v(y+side),u(x+side),v(y)])
 url='https://tiles.maps.eox.at/wms?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=s2cloudless_3857&SRS=EPSG:3857&STYLES=&FORMAT=image/jpeg&WIDTH='+str(dim)+'&HEIGHT='+str(dim)+'&BBOX='+bbox
 b=subprocess.check_output(['curl','-fsSL','--retry','2','--max-time','45',url]);im=Image.open(io.BytesIO(b)).convert('RGB');assert im.size==(dim,dim);im.save(root/f'seoul-day-{z}.webp',quality=85)
 a=np.asarray(im).astype(float)/255;lum=a.mean(2);r,g,b=np.moveaxis(a,-1,0)
 # Aerial luminance and low vegetation saturation approximate urban lighting.
 # No fabricated road or building coordinates. Water and vegetation stay dark.
 urban=np.clip((lum-.16)*3,0,.95)*np.clip(1-(g-r)*7,0,1)*np.clip(1-(b-r)*5,0,1)
 detail=np.clip(np.abs(lum-np.asarray(im.filter(ImageFilter.GaussianBlur(2))).mean(2)/255)*4,0,.22)
 radiance=urban*(.50+detail*2);night=np.stack([.024+radiance*.64,.030+radiance*.43,.045+radiance*.23],2)
 Image.fromarray(np.uint8(np.clip(night*255,0,255))).save(root/f'seoul-night-{z}.webp',quality=85);print('atlas',z,flush=True)
with cf.ThreadPoolExecutor(max_workers=1) as pool:list(pool.map(atlas,specs))
(root/'seoul-night-atlas.json').write_text(json.dumps(specs)+'\n')
s=specs[1];x0,y0=s['x']//2,s['y']//2;x1,y1=math.ceil((s['x']+s['side'])/2),math.ceil((s['y']+s['side'])/2);w,h=x1-x0,y1-y0;im=Image.new('RGB',(w*256,h*256))
for x in range(x0,x1):
 for y in range(y0,y1):
  b=subprocess.check_output(['curl','-fsSL','--max-time','30',f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/13/{x}/{y}.png']);tile=Image.open(io.BytesIO(b)).convert('RGB');im.paste(tile,((x-x0)*256,(y-y0)*256))
im.save(root/'seoul-dem-13.png');(root/'seoul-dem.json').write_text(json.dumps(dict(z=13,x=x0,y=y0,width=w*256,height=h*256,datum=30,encoding='terrarium',validTiles=w*h))+'\n');print('DEM',w*h)
