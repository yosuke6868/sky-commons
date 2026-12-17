"""Browser regression for all seven towers. Requires Playwright and Chromium.
Start `npm run dev`, set CHROMIUM_PATH if necessary. Location is declined.
External tiles are blocked for deterministic offline-local regression; this does not
verify live external Osaka tiles or GPU/device performance. Screenshots/metrics are
written outside the repository. The injected observer only reads live state.
"""
import os,time,json,sys
from pathlib import Path
from playwright.sync_api import sync_playwright
OUT=Path(os.getenv('SKY_VERIFY_OUT','/tmp/sky-cycle'));OUT.mkdir(exist_ok=True)
PORT=os.getenv('SKY_TEST_PORT','4178')
FAST=os.getenv('SKY_VERIFY_FAST')=='1'
NO_SCREENSHOT=os.getenv('SKY_VERIFY_NO_SCREENSHOT')=='1'
ORDER=['osaka','tokyo-tower','lotte-world-tower','azabudai','landmark-tower','shinyokohama-prince','sunshine60','osaka']
EXPECTED={'tokyo-tower':209,'azabudai':209,'lotte-world-tower':300,'landmark-tower':300,'shinyokohama-prince':215,'sunshine60':214}
variants=[('pc',480,300,False,'day'),('portrait',320,480,True,'night'),('landscape',480,320,True,'day')]
if FAST:variants=[(n,max(180,w//2),max(160,h//2),m,l) for n,w,h,m,l in variants]
if len(sys.argv)>1:variants=[v for v in variants if v[0] in sys.argv[1:]]
with sync_playwright() as p:
 for name,w,h,mobile,light in variants:
  browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None,headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-proxy-server','--single-process'])
  page=browser.new_page(viewport={'width':w,'height':h},device_scale_factor=1,is_mobile=mobile,has_touch=mobile)
  errors=[];blocked_tile_errors=[]
  def console_error(m):
   if m.type!='error':return
   if 'ERR_FAILED' in m.text or 'ERR_BLOCKED' in m.text:return
   if ('TilesRenderer : Failed to load tile at url \"https://' in m.text or ('TypeError: Failed to fetch' in m.text and '/city-runtime.mjs' in m.text)):
    blocked_tile_errors.append(m.text);return
   errors.append(m.text)
  page.on('pageerror',lambda e:errors.append(str(e)));page.on('console',console_error)
  def observer(route):
   r=route.fetch();route.fulfill(response=r,body=r.text()+'''\nglobalThis.cycleState=()=>({id:room?.id, map:map.id, floor, snapshot:snapshot.mapId, yaw:control.yaw,pitch:control.pitch,spawnPitch:context.world.spawnPitch, memory:{...renderer.info.memory},calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,city:context.city.stats});''')
  page.route('**/main.mjs*',observer);page.route('https://**/*',lambda r:r.abort())
  page.goto(f'http://127.0.0.1:{PORT}/?quality=low&light={light}',wait_until='domcontentloaded',timeout=90000);page.locator('#location-decline').click(timeout=90000)
  page.wait_for_function('!!globalThis.cycleState?.().id',timeout=90000);identity=page.evaluate('cycleState().id');metrics=[]
  for i,mid in enumerate(ORDER):
   started=time.monotonic()
   if i:
    if mobile:page.locator('#tower-next').tap(timeout=60000)
    else:page.keyboard.press('KeyT')
   page.wait_for_function('(id)=>cycleState().map===id&&cycleState().snapshot===id',arg=mid,timeout=90000)
   if mid in EXPECTED:page.wait_for_function('(n)=>cycleState().city.loaded>=n',arg=1 if FAST else EXPECTED[mid],timeout=120000)
   if mid in EXPECTED and not FAST:page.wait_for_function('cycleState().city.ground>=3',timeout=120000)
   page.wait_for_timeout(300);state=page.evaluate('cycleState()');assert state['id']==identity
   assert abs(state['pitch']-state['spawnPitch'])<.20,(mid,state['pitch'],state['spawnPitch'])
   assert page.locator('#tower-next').is_visible();assert page.locator('dialog[open]').count()==0
   state['seconds']=round(time.monotonic()-started,2);state['index']=i
   if not NO_SCREENSHOT:page.screenshot(path=str(OUT/f'{name}-{i}-{mid}.jpg'),type='jpeg',quality=85,timeout=90000)
   metrics.append(state);(OUT/f'{name}-metrics.json').write_text(json.dumps(metrics,indent=2));print(name,mid,state['seconds'],state['memory'],state['city'].get('loaded'),flush=True)
  assert not errors,errors
  (OUT/f'{name}-metrics.json').write_text(json.dumps(metrics,indent=2));browser.close()
  print('PASS',name,'blocked external tile errors:',len(blocked_tile_errors),flush=True)
