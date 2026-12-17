import sys,time,json,os,base64
from playwright.sync_api import sync_playwright
tag,port,light,layout=sys.argv[1:5]
size={'pc':(720,405),'portrait':(390,844),'landscape':(844,390)}[layout]
out=f'capture-output/{tag}-{light}-{layout}';os.makedirs(out,exist_ok=True)
# Specific surveyed source data already confirmed in actual NW view. Same exact IDs for both builds.
targets=['https://assets.cms.plateau.reearth.io/assets/5e/0018df-1dd1-4ca3-a687-776d22faeb7c/27100_osaka-shi_city_2024_citygml_1_op_bldg_3dtiles_27122_nishinari-ku_lod1/data/data0.b3dm', 'https://assets.cms.plateau.reearth.io/assets/5e/0018df-1dd1-4ca3-a687-776d22faeb7c/27100_osaka-shi_city_2024_citygml_1_op_bldg_3dtiles_27122_nishinari-ku_lod1/data/data1.b3dm', 'https://assets.cms.plateau.reearth.io/assets/5e/0018df-1dd1-4ca3-a687-776d22faeb7c/27100_osaka-shi_city_2024_citygml_1_op_bldg_3dtiles_27122_nishinari-ku_lod1/data/data3.b3dm', 'https://assets.cms.plateau.reearth.io/assets/5e/0018df-1dd1-4ca3-a687-776d22faeb7c/27100_osaka-shi_city_2024_citygml_1_op_bldg_3dtiles_27122_nishinari-ku_lod1/data/data4.b3dm', 'https://assets.cms.plateau.reearth.io/assets/5e/0018df-1dd1-4ca3-a687-776d22faeb7c/27100_osaka-shi_city_2024_citygml_1_op_bldg_3dtiles_27122_nishinari-ku_lod1/data/data5.b3dm', 'https://assets.cms.plateau.reearth.io/assets/5e/0018df-1dd1-4ca3-a687-776d22faeb7c/27100_osaka-shi_city_2024_citygml_1_op_bldg_3dtiles_27122_nishinari-ku_lod1/data/data7.b3dm', 'https://assets.cms.plateau.reearth.io/assets/5e/0018df-1dd1-4ca3-a687-776d22faeb7c/27100_osaka-shi_city_2024_citygml_1_op_bldg_3dtiles_27122_nishinari-ku_lod1/data/data8.b3dm', 'https://assets.cms.plateau.reearth.io/assets/67/518aac-0ebe-44d6-b8e2-3a3691eae2e1/27100_osaka-shi_city_2024_citygml_1_op_bldg_3dtiles_27111_naniwa-ku_lod2/data/data1.b3dm', 'https://assets.cms.plateau.reearth.io/assets/67/518aac-0ebe-44d6-b8e2-3a3691eae2e1/27100_osaka-shi_city_2024_citygml_1_op_bldg_3dtiles_27111_naniwa-ku_lod2/data/data10.b3dm', 'https://assets.cms.plateau.reearth.io/assets/67/518aac-0ebe-44d6-b8e2-3a3691eae2e1/27100_osaka-shi_city_2024_citygml_1_op_bldg_3dtiles_27111_naniwa-ku_lod2/data/data11.b3dm', 'https://assets.cms.plateau.reearth.io/assets/67/518aac-0ebe-44d6-b8e2-3a3691eae2e1/27100_osaka-shi_city_2024_citygml_1_op_bldg_3dtiles_27111_naniwa-ku_lod2/data/data12.b3dm', 'https://assets.cms.plateau.reearth.io/assets/67/518aac-0ebe-44d6-b8e2-3a3691eae2e1/27100_osaka-shi_city_2024_citygml_1_op_bldg_3dtiles_27111_naniwa-ku_lod2/data/data14.b3dm', 'https://assets.cms.plateau.reearth.io/assets/67/518aac-0ebe-44d6-b8e2-3a3691eae2e1/27100_osaka-shi_city_2024_citygml_1_op_bldg_3dtiles_27111_naniwa-ku_lod2/data/data16.b3dm', 'https://assets.cms.plateau.reearth.io/assets/67/518aac-0ebe-44d6-b8e2-3a3691eae2e1/27100_osaka-shi_city_2024_citygml_1_op_bldg_3dtiles_27111_naniwa-ku_lod2/data/data2.b3dm', 'https://assets.cms.plateau.reearth.io/assets/67/518aac-0ebe-44d6-b8e2-3a3691eae2e1/27100_osaka-shi_city_2024_citygml_1_op_bldg_3dtiles_27111_naniwa-ku_lod2/data/data9.b3dm']
assert len(targets)==15,len(targets)
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/tmp/chromium'),headless=True,args=['--proxy-server='+os.environ['HTTPS_PROXY'],'--proxy-bypass-list=localhost;127.0.0.1','--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-certificate-errors'])
 page=browser.new_page(viewport={'width':size[0],'height':size[1]},device_scale_factor=1,has_touch=layout!='pc',is_mobile=layout!='pc',ignore_https_errors=True)
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('console',lambda m:errors.append(m.text[:500]) if m.type=='error' else None);page.on('crash',lambda:print('CRASH',flush=True))
 def inject(route):
  res=route.fetch();js=res.text()
  injection='''globalThis.capture={freeze:false,pose(x,z,yaw,pitch){player.x=x;player.z=z;control.setView(yaw,pitch)},stats(){const cg=scene.getObjectByName("PLATEAU Osaka 2024"),terrain=scene.getObjectByName("GSI aerial terrain"),gl=renderer.getContext();let ids=[];cg.traverseVisible(o=>{if(o.userData.sourceTile)ids.push(String(o.userData.sourceTile))});return {city:city.stats,ids:ids.sort(),terrain:terrain.children.filter(o=>o.visible).map(o=>o.userData.tileId).sort(),contextLost:gl.isContextLost(),gpu:gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL),camera:camera.position.toArray(),yaw:control.yaw,pitch:control.pitch}},mask(ids){const cg=scene.getObjectByName("PLATEAU Osaka 2024");cg.traverse(o=>{if(o.userData.sourceTile)o.visible=ids.includes(String(o.userData.sourceTile))})},snapshot(){pipeline.render(0);return renderer.domElement.toDataURL("image/png")},move(){return [player.x,player.z]}};'''
  js=js.replace('welcome.showModal();','welcome.showModal();'+injection).replace('city.update();','if(!globalThis.capture?.freeze)city.update();')
  route.fulfill(response=res,body=js)
 page.route('**/main.mjs',inject)
 try:
  page.goto(f'http://127.0.0.1:{port}/?quality=low&light={light}',wait_until='domcontentloaded',timeout=60000);page.wait_for_function('!!globalThis.capture',timeout=120000);page.locator('#enter').click(timeout=60000)
  page.evaluate('document.exitPointerLock?.();document.activeElement?.blur();capture.pose(-14,-10.6,.78,-.29)')
  start=time.time()
  while time.time()-start<140:
   stats=page.evaluate('capture.stats()');common=set(targets)&set(stats['ids']);print(round(time.time()-start),'common',len(common),'visible',len(stats['ids']),'terrain',len(stats['terrain']),'landmark',stats['city'].get('landmark'),flush=True)
   if len(common)==len(targets) and len(stats['terrain'])>=50:break
   page.wait_for_timeout(2000)
  if len(common)!=len(targets):raise RuntimeError('target readiness not reached')
  page.evaluate('capture.freeze=true')
  natural=page.evaluate('capture.snapshot()');open(out+'/natural.png','wb').write(base64.b64decode(natural.split(',',1)[1]))
  page.evaluate('(ids)=>capture.mask(ids)',targets)
  page.wait_for_timeout(300)
  stats=page.evaluate('capture.stats()');assert set(stats['ids'])==set(targets),(len(stats['ids']),len(targets))
  def snap(path):
   data=page.evaluate('capture.snapshot()');open(path,'wb').write(base64.b64decode(data.split(',',1)[1]))
  snap(out+'/matched.png');print('MATCHED',flush=True)
  # Candidate natural view restored from masks through tile selection next frames; actual capture held after exact comparison.
  if tag=='candidate' and layout=='pc' and light=='day':
   page.set_viewport_size({'width':480,'height':270})
   for i in range(9):
    x=-14+2.2*i/8*.71;z=-10.6-2.2*i/8*.71
    page.evaluate(f'capture.pose({x},{z},.78,-.29)');page.wait_for_timeout(200);snap(out+f'/frame-{i:03d}.png')
   for i in range(7):
    page.evaluate(f'capture.pose(-12.44,-12.16,{.78+(i-3)*.14},-.29)');page.wait_for_timeout(200);snap(out+f'/pan-{i:03d}.png')
  if layout!='pc':
   before=page.evaluate('capture.move()')
   box=page.locator('#stick').bounding_box();cdp=page.context.new_cdp_session(page)
   x=box['x']+box['width']/2;y=box['y']+box['height']/2
   cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y}]});cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':x+box['width']*.37,'y':y}]});page.wait_for_timeout(2600);cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
   print('MOVE',before,page.evaluate('capture.move()'),flush=True)
   page.locator('#menu').click(timeout=15000);assert page.locator('#help').is_visible();page.locator('#resume').click();assert not page.locator('#help').is_visible();print('MENU OK',flush=True)
 except Exception as e:
  print('EXCEPTION',e,flush=True)
 finally:
  with open(out+'/log.json','w') as f:json.dump({'stats':locals().get('stats'),'errors':errors,'targets':targets},f,indent=2)
  browser.close()
