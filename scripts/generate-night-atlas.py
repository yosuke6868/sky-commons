"""Build georeferenced artistic night-light atlases from GSI map and aerial tiles.
Source layers: std and seamlessphoto. This is not a measured night photograph.
Run from repository root, Python 3 + pillow/numpy. No captions or map labels
are transferred: only aerial pixels and color masks for mapped major roads.
"""
import concurrent.futures as cf
import io,json,math,os,ssl,urllib.request
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

CITY=os.getenv("SKY_ATLAS_CITY","osaka")
SITES={"tokyo":(35.6597,139.7431),"osaka":(34.6462,135.5135),"yokohama":(35.45495,139.63139),"shinyokohama":(35.5099852,139.6195259),"ikebukuro":(35.729383,139.718153)}
LAT,LON=SITES[CITY]
GSI='https://cyberjapandata.gsi.go.jp/xyz'
ROOT=Path(__file__).resolve().parents[1]
CACHE=Path(os.getenv('SKY_TILE_CACHE','/tmp/sky-night-tiles'))
CACHE.mkdir(exist_ok=True)
context=ssl.create_default_context()
if os.getenv('SSL_CERT_FILE'):
    context.load_verify_locations(os.environ['SSL_CERT_FILE'])

def tile(layer,z,x,y):
    ext='jpg' if layer=='seamlessphoto' else 'png'
    path=CACHE/f'{layer}-{z}-{x}-{y}.{ext}'
    if path.exists():
        try:
            with Image.open(path) as im:im.verify()
        except Exception:path.unlink(missing_ok=True)
    if not path.exists():
        url=f'{GSI}/{layer}/{z}/{x}/{y}.{ext}'
        for retry in range(3):
            try:
                with urllib.request.urlopen(url,context=context,timeout=18) as r:
                    data=r.read()
                im=Image.open(io.BytesIO(data)); im.verify()
                tmp=path.with_name(path.name+"."+str(os.getpid())+".tmp");tmp.write_bytes(data);tmp.replace(path);break
            except Exception:
                if retry==2:raise
    return Image.open(path).convert('RGB')

def box(z,side):
    cx=(LON+180)/360*2**z
    cy=(1-math.asinh(math.tan(math.radians(LAT)))/math.pi)/2*2**z
    return dict(z=z,x=math.floor(cx)-side//2,y=math.floor(cy)-side//2,side=side)

def atlas(spec):
    z,x0,y0,side=(spec[k] for k in ('z','x','y','side'))
    size=side*256
    photo=Image.new('RGB',(size,size)); std=Image.new('RGB',(size,size))
    jobs=[(layer,x,y) for y in range(y0,y0+side) for x in range(x0,x0+side) for layer in ('std','seamlessphoto')]
    def fetch(job):
        layer,x,y=job
        return layer,x,y,tile(layer,z,x,y)
    with cf.ThreadPoolExecutor(max_workers=14) as executor:
        for count,(layer,x,y,im) in enumerate(executor.map(fetch,jobs),1):
            (photo if layer=='seamlessphoto' else std).paste(im,((x-x0)*256,(y-y0)*256))
            if count%12==0:print(z,count,'/',len(jobs),flush=True)
    if CITY!="osaka":photo.save(ROOT/"assets"/f"{CITY}-day-{z}.webp",quality=82,method=5)
    a=np.asarray(photo).astype(np.float32)/255
    m=np.asarray(std).astype(np.int16)
    r,g,b=np.moveaxis(m,-1,0)
    # Only saturated road fill colors are sampled; black/green text is not copied.
    yellow=(r>240)&(g>220)&(b<55)
    orange=(r>245)&(g>=112)&(g<=175)&(b>=48)&(b<=110)
    red=(r>245)&(g>=85)&(g<=115)&(b>=85)&(b<=115)
    # Green road fill, distinct from dark green station labels or pale park polygons.
    highway=(r>=45)&(r<=85)&(g>=185)&(g<=220)&(b>=75)&(b<=125)
    road=(yellow|orange|red|highway).astype(np.float32)
    # Map water has saturated light blue coloring; retain water/parks as dark areas.
    water=(b>210)&(g>r+12)&(b>r+24)&(g>145)
    # Close label-sized holes inside water; do not reproduce map labels.
    water=np.asarray(Image.fromarray(np.uint8(water)*255).filter(ImageFilter.MaxFilter(7)).filter(ImageFilter.MinFilter(7)))>127
    ar,ag,ab=np.moveaxis(a,-1,0)
    lum=.2126*ar+.7152*ag+.0722*ab
    vegetation=(ag>ar*1.1)&(ag>ab*1.08)
    # Low-saturation, textured, bright aerial pixels proxy for roofs and built districts.
    # Actual lighting/occupancy is NOT measured. A deterministic pixel field adds
    # coherent, mottled small lights without creating a regular checkerboard.
    sat=a.max(-1)-a.min(-1)
    built=np.clip((lum-.11)*3.3,0,1)*np.clip(1.25-sat*2.8,0,1)
    built*=np.where(vegetation,.17,1)*np.where(water,.025,1)
    def blur(v,radius):
        return np.asarray(Image.fromarray(np.uint8(np.clip(v*255,0,255))).filter(ImageFilter.GaussianBlur(radius))).astype(np.float32)/255
    density=blur(built,3.)
    rng=np.random.default_rng(202412+z)
    rand=rng.random((size,size),dtype=np.float32)
    local=np.maximum(0,(rand-.68)/.32)*built**1.5
    road*=np.where(water,.06,1)
    roadGlow=blur(road,.95)
    lamps=road*(.38+.62*rng.random((size,size),dtype=np.float32))
    # Values are display-space intensities; texture is decoded to scene-linear.
    base=np.stack([.030+.20*density,.043+.17*density,.060+.15*density],axis=-1)
    base+=a*.09
    base+=local[:,:,None]*np.array([.60,.45,.30])
    base+=roadGlow[:,:,None]*np.array([.18,.10,.035])
    base+=lamps[:,:,None]*np.array([.53,.35,.13])
    base=np.where(water[:,:,None],base*.20+np.array([.025,.035,.045]),base)
    out=Image.fromarray(np.uint8(np.clip(base,0,1)*255))
    path=ROOT/'assets'/f'{CITY}-night-{z}.webp'
    out.save(path,quality=82,method=6)
    print(path,path.stat().st_size,flush=True)
    return spec
if __name__=='__main__':
    specs=[box(14,4),box(16,6)] if CITY=="tokyo" else [box(12,3),box(14,4),box(16,5)] if CITY!="osaka" else [box(12,6),box(14,8),box(16,6)]
    for spec in specs:atlas(spec)
    (ROOT/'assets'/f'{CITY}-night-atlas.json').write_text(json.dumps(specs,indent=2)+'\n')
