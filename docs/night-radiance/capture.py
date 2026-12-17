import sys,time,json,os
from playwright.sync_api import sync_playwright
tag,port,level,quality=sys.argv[1:5]
light=sys.argv[5] if len(sys.argv)>5 else 'night'
w,h=(1100,620) if quality!="mobile" else (390,844)
out=os.path.join(os.getenv('SKY_CAPTURE_DIR','capture-output'),tag);os.makedirs(out,exist_ok=True)
with sync_playwright() as p:
 args=['--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']
 proxy=os.getenv('SKY_CAPTURE_PROXY')
 if proxy:args.extend(['--proxy-server='+proxy,'--proxy-bypass-list=localhost;127.0.0.1'])
 browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None,headless=True,args=args)
 page=browser.new_page(viewport={'width':w,'height':h},device_scale_factor=1,has_touch=quality=='mobile',is_mobile=quality=='mobile',ignore_https_errors=bool(proxy))
 errs=[]
 page.on('pageerror',lambda e:errs.append(str(e)));page.on('console',lambda m:errs.append(m.text[:700]) if m.type=='error' else None)
 def inject(route):
  r=route.fetch();js=r.text();js=js.replace('welcome.showModal();','''welcome.showModal();globalThis.cap={pose(f,x,z,yaw,pitch){setFloor(f);player.x=x;player.z=z;control.setView(yaw,pitch)},stats(){let types={},cityGroup=scene.getObjectByName("PLATEAU Osaka 2024");cityGroup.traverseVisible(o=>{if(o.isMesh){for(const m of [].concat(o.material)){const k=m.type+":"+!!m.map;types[k]=(types[k]||0)+1}}});return {city:city.stats,types,frame:renderer.info.render,contextLost:renderer.getContext().isContextLost(),camera:camera.position.toArray(),yaw:control.yaw,pitch:control.pitch}},snap(){pipeline.render(0);return renderer.domElement.toDataURL('image/png')}};''')
  route.fulfill(response=r,body=js)
 page.route('**/main.mjs',inject)
 try:
  page.goto(f'http://127.0.0.1:{port}/?quality={quality if quality!="mobile" else "low"}&light={light}',wait_until='domcontentloaded',timeout=60000);page.wait_for_function('!!globalThis.cap',timeout=120000);page.locator('#enter').click(timeout=60000)
  page.evaluate('document.exitPointerLock?.();document.activeElement?.blur();cap.pose('+ ('61,-8,-12.62,.78,-.17' if level=='roof' else '60,-14,-10.6,.78,-.29') +')')
  start=time.time()
  while time.time()-start<65:
   s=page.evaluate('cap.stats()');print(round(time.time()-start),s['city']['loaded'],len(s['city']['visible']),s['city']['ground'],s['city']['groundFailed'],s['types'],flush=True)
   if len(s['city']['visible'])>=40 and s['city']['ground']>=22 and (s['city'].get('nightAtlas') or light=='day'):break
   page.wait_for_timeout(2500)
  page.screenshot(path=out+'/view.png',timeout=60000)
  print('CAPTURED',flush=True)
  roof=page.evaluate('cap.stats()')
  page.evaluate('cap.pose(60,-14,-10.6,.78,-.29)')
  page.wait_for_timeout(3000);page.screenshot(path=out+'/60f.png',timeout=60000)
  indoor=page.evaluate('cap.stats()')
  page.set_viewport_size({'width':390,'height':844});page.wait_for_timeout(1500);page.screenshot(path=out+'/portrait.png',timeout=60000)
  portrait=page.evaluate('cap.stats()')
  page.set_viewport_size({'width':844,'height':390});page.wait_for_timeout(1500);page.screenshot(path=out+'/landscape.png',timeout=60000)
  landscape=page.evaluate('cap.stats()')
  open(out+'/views.json','w').write(json.dumps({'roof':roof,'60f':indoor,'portrait':portrait,'landscape':landscape},indent=2))
  open(out+'/log.json','w').write(json.dumps({'stats':page.evaluate('cap.stats()'),'errors':errs},indent=2))
 except Exception as e:
  print('ERROR',e,flush=True);open(out+'/errors.txt','w').write(str(errs));raise
 finally:browser.close()
