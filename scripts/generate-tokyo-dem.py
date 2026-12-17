from PIL import Image
import subprocess,io,concurrent.futures as cf
def fetch(p):
 x,y=p;d=subprocess.check_output(['curl','-fsSL','--max-time','20',f'https://cyberjapandata.gsi.go.jp/xyz/dem_png/13/{x}/{y}.png']);return x,y,Image.open(io.BytesIO(d)).convert('RGB')
im=Image.new('RGB',(3*256,2*256))
with cf.ThreadPoolExecutor(max_workers=6) as ex:
 for x,y,t in ex.map(fetch,[(x,y) for x in range(7274,7277) for y in range(3225,3227)]):im.paste(t,((x-7274)*256,(y-3225)*256))
im.save('assets/tokyo-dem-13.png')
