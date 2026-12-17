"""Local-only evidence harness (Python Playwright). Serve baseline/candidate separately.
Usage: CHROMIUM_BIN=/path/to/chromium python scripts/capture-northwest.py before 4178 day pc
The optional system HTTPS_PROXY is passed to Chromium; no instrumentation ships in production.
"""
import sys, time, json, os, base64, shutil
from playwright.sync_api import sync_playwright
tag,port,light,layout=sys.argv[1:5]
size={'pc':(960,540),'portrait':(390,844),'landscape':(844,390)}[layout]
out=f'evidence/{tag}-{light}-{layout}'
os.makedirs(out,exist_ok=True)
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_BIN') or shutil.which('chromium'),headless=True,args=(['--proxy-server='+os.environ['HTTPS_PROXY'],'--proxy-bypass-list=localhost;127.0.0.1'] if os.environ.get('HTTPS_PROXY') else [])+['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-certificate-errors'])
 page=browser.new_page(viewport={'width':size[0],'height':size[1]},device_scale_factor=1,has_touch=layout!='pc',is_mobile=layout!='pc',ignore_https_errors=True)
 errors=[]; requests=set()
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.on('console',lambda m: errors.append(m.text[:500]) if m.type=='error' else None)
 page.on('crash',lambda:print('CRASH',flush=True))
 page.on('response',lambda r:requests.add(r.url) if r.ok and ('b3dm' in r.url or 'seamlessphoto' in r.url) else None)
 def inject(route):
  res=route.fetch()
  js=res.text()
  js=js.replace('welcome.showModal();','welcome.showModal(); globalThis.capture={freeze:false,snapshot(){pipeline.render(0);return renderer.domElement.toDataURL("image/png")},pose(x,z,yaw,pitch){player.x=x;player.z=z;control.setView(yaw,pitch)},stats(){const cityGroup=scene.getObjectByName("PLATEAU Osaka 2024"),terrain=scene.getObjectByName("GSI aerial terrain");let meshes=0,visible=0,nw=0;const fr=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));cityGroup.traverseVisible(o=>{if(o.isMesh){visible++;if(fr.intersectsObject(o)){const b=new THREE.Box3().setFromObject(o);if(b.min.x<0&&b.min.z<0)nw++}}});cityGroup.traverse(o=>{if(o.isMesh)meshes++});const gl=renderer.getContext();return {city:city.stats,meshes,visible,nw,terrain:terrain.children.filter(o=>o.visible).length,contextLost:gl.isContextLost(),gpu:gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL),camera:camera.position.toArray(),yaw:control.yaw,pitch:control.pitch,frames:renderer.info.render.frame,quality:quality.name}}, move(){return [player.x,player.z]}};')
  js=js.replace('city.update();','if(!globalThis.capture?.freeze)city.update();');route.fulfill(response=res,body=js)
 page.route('**/main.mjs',inject)
 try:
  page.goto(f'http://127.0.0.1:{port}/?quality=low&light={light}',wait_until='domcontentloaded',timeout=60000)
  page.wait_for_function('!!globalThis.capture',timeout=120000)
  page.locator('#enter').click(timeout=60000)
  page.evaluate('document.exitPointerLock?.();capture.pose(-12,-8.4,.78,-.18)')
  start=time.time()
  while time.time()-start<160:
   stats=page.evaluate('capture.stats()')
   print(round(time.time()-start),stats,flush=True)
   if stats['nw']>=5 and stats['visible']>=20 and stats['terrain']>=12 and time.time()-start>25:break
   page.wait_for_timeout(4000)
  if stats['nw']<5 or stats['visible']<20 or stats['terrain']<12 or stats['contextLost']:
   raise RuntimeError('Insufficient city/terrain readiness; no comparison capture')
  page.evaluate('capture.freeze=true'); stats=page.evaluate('capture.stats()'); print('FINAL',stats,flush=True)
  def snap(path):
   data=page.evaluate('capture.snapshot()');open(path,'wb').write(base64.b64decode(data.split(',',1)[1]))
  snap(out+'/still.png')
  print('STILL',flush=True)
  if layout=='pc' and tag=='after' and light=='day' and stats['nw']>=5:
   for i in range(15):
    x=-12+2.8*i/14*.71; z=-8.4-2.8*i/14*.71
    page.evaluate(f'capture.pose({x},{z},.78,-.18)')
    page.wait_for_timeout(100)
    snap(out+f'/frame-{i:03d}.png')
   for i in range(9):
    page.evaluate(f'capture.pose(-10,-10.4,{.78+(i-4)*.11},-.18)')
    page.wait_for_timeout(100)
    snap(out+f'/pan-{i:03d}.png')
  if layout!='pc':
   before=page.evaluate('capture.move()')
   box=page.locator('#stick').bounding_box()
   if box:
    page.mouse.move(box['x']+box['width']/2,box['y']+box['height']/2);page.mouse.down();page.mouse.move(box['x']+box['width']/2,box['y']+box['height']*.15);page.wait_for_timeout(1500);page.mouse.up()
   print('MOVE',before,page.evaluate('capture.move()'),flush=True)
 except Exception as e:
  print('EXCEPTION',e,flush=True)
  raise
 finally:
  with open(out+'/log.json','w') as f:json.dump({'stats':locals().get('stats'), 'errors':errors,'requests':sorted(requests)},f,indent=2)
  browser.close()
