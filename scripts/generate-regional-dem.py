"""Pack GSI DEM into an aligned RGB height atlas (missing ocean pixels = no data)."""
import concurrent.futures as cf, io, json, math, subprocess, sys
from pathlib import Path
from PIL import Image
city=sys.argv[1]
root=Path(__file__).resolve().parents[1]; assets=root/'assets'
spec=next(s for s in json.loads((assets/f'{city}-night-atlas.json').read_text()) if s['z']==14)
x0,y0=spec['x']//2,spec['y']//2;x1,y1=math.ceil((spec['x']+spec['side'])/2),math.ceil((spec['y']+spec['side'])/2)
w,h=x1-x0,y1-y0
im=Image.new('RGB',(w*256,h*256),(128,0,0))
def fetch(xy):
 x,y=xy; url=f'https://cyberjapandata.gsi.go.jp/xyz/dem_png/13/{x}/{y}.png'
 p=subprocess.run(['curl','-fsSL','--max-time','20',url],capture_output=True)
 if p.returncode:return x,y,None
 try:return x,y,Image.open(io.BytesIO(p.stdout)).convert('RGB')
 except:return x,y,None
count=0
with cf.ThreadPoolExecutor(max_workers=8) as pool:
 for x,y,tile in pool.map(fetch,[(x,y) for x in range(x0,x1) for y in range(y0,y1)]):
  if tile:im.paste(tile,((x-x0)*256,(y-y0)*256));count+=1
assert count>=1,'no DEM source'
im.save(assets/f'{city}-dem-13.png')
(assets/f'{city}-dem.json').write_text(json.dumps({'z':13,'x':x0,'y':y0,'width':w*256,'height':h*256,'datum':38,'encoding':'gsi','validTiles':count})+'\n')
print(city,'DEM',count,'/',w*h)
