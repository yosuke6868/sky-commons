from playwright.sync_api import sync_playwright
import os
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None,headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-proxy-server'])
 page=b.new_page(viewport={'width':800,'height':500},device_scale_factor=1)
 errs=[]
 page.on('pageerror',lambda e:errs.append(str(e)))
 def intercept(route):
  r=route.fetch();js=r.text().replace('welcome.showModal();','''welcome.showModal();globalThis.inspect=()=>({id:room?.id,focus:focus?.id,held:held?.id,state:snapshot.items,pose:[player.x,player.z,control.yaw,control.pitch],hands:camera.getObjectByName('first-person-hands')?.visible,spills:scene.getObjectByName('sandbox-coffee-spills')?.count});''')
  route.fulfill(response=r,body=js)
 page.route('**/main.mjs',intercept)
 page.route('https://**/*',lambda r:r.abort())
 page.goto(f"http://127.0.0.1:{os.getenv('SKY_TEST_PORT','4199')}/?quality=low&light=night",wait_until='domcontentloaded',timeout=60000)
 page.locator('#enter').click(timeout=60000)
 page.wait_for_function('!!inspect().id',timeout=60000)
 page.wait_for_timeout(500)
 print("ENTRY",page.evaluate("inspect().pose"),page.evaluate("inspect().focus"),flush=True)
 # Normal mouse-look input, never teleport or set yaw/pitch directly.
 if page.evaluate('inspect().focus')!='cup-observatory-0':
  page.wait_for_function('!!document.pointerLockElement',timeout=15000)
  page.mouse.move(310,340,steps=5)
 page.wait_for_function('inspect().focus==="cup-observatory-0"',timeout=15000)
 print('NATURAL SPAWN',page.evaluate('inspect().pose'),page.evaluate('inspect().focus'),page.locator('#action').inner_text(),flush=True)
 assert page.evaluate('inspect().focus')=='cup-observatory-0'
 page.keyboard.press('KeyE')
 page.wait_for_function('inspect().held==="cup-observatory-0"',timeout=15000)
 page.locator('#held-actions').wait_for(state='visible',timeout=10000)
 print('HOLD LABELS',page.locator('#action').inner_text(),page.locator('#held-actions').inner_text(),flush=True)
 page.wait_for_timeout(750)
 if os.getenv('SKY_CAPTURE'):page.screenshot(path=os.environ['SKY_CAPTURE'],type='jpeg',quality=85,timeout=20000)
 assert '[F]' in page.locator('#throw-button').inner_text()
 assert '[R]' in page.locator('#drink-button').inner_text()
 page.wait_for_timeout(220)
 if os.getenv('SKY_DRINK'):
  page.keyboard.press('KeyR')
  page.wait_for_function('inspect().state["cup-observatory-0"]?.drunk===true',timeout=15000)
  print('PASS R',flush=True)
  page.wait_for_timeout(250)
 page.keyboard.press('KeyF')
 page.wait_for_function('!inspect().held && inspect().state["cup-observatory-0"]?.moving===true',timeout=20000)
 print('PASS F',flush=True)
 page.wait_for_function('inspect().state["cup-observatory-0"]?.broken===true',timeout=20000)
 print('PASS broken coffee',flush=True)
 if not os.getenv('SKY_DRINK'):
  page.wait_for_function('inspect().spills===4',timeout=10000)
  print('PASS coffee spill',flush=True)
 assert not errs,errs
 b.close()
