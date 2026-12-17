"""PC smoke: real key/button inputs; elevator approach uses the documented fixture."""
from playwright.sync_api import sync_playwright
import os

PORT=os.getenv('SKY_TEST_PORT','4205')
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None,headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-proxy-server'])
    page=b.new_page(viewport={'width':720,'height':450},device_scale_factor=1)
    errors=[]
    page.on('pageerror',lambda e:(errors.append(str(e)),print('PAGE ERROR',e,flush=True)))
    def intercept(route):
        r=route.fetch()
        js=r.text().replace('welcome.showModal();','''welcome.showModal();globalThis.testView={
          state:()=>({id:room?.id,floor,position:player.toArray(),yaw:control.yaw,pitch:control.pitch,interactions:world.interactables.map(x=>x.kind),hands:!!camera.getObjectByName('first-person-hands'),count:snapshot.count,active:active(),focus:findLift()?.id,locked:!!document.pointerLockElement,camera:camera.position.toArray(),rotation:camera.rotation.toArray(),frame:last}),
          approachLift(){const entry=world.interactables.find(i=>i.floor===floor);player.set(entry.mesh.position.x,world.floorHeight(floor),entry.mesh.position.z+2.5);control.setView(0,-.1);sendPose()}
        };''')
        route.fulfill(response=r,body=js)
    page.route('**/main.mjs',intercept)
    page.route('https://**/*',lambda r:r.abort())
    page.goto(f'http://127.0.0.1:{PORT}/?quality=low&light=night',wait_until='domcontentloaded',timeout=60000)
    page.locator('#enter').click(timeout=60000)
    page.wait_for_function('!!testView.state().id',timeout=60000)
    assert page.evaluate('testView.state().interactions')==['lift']*4
    assert not page.evaluate('testView.state().hands')
    assert page.locator('#held-actions,#coffee,#cafe,#reticle').count()==0
    assert page.locator('#action').is_hidden()
    start=page.evaluate('testView.state().position')
    page.keyboard.down('KeyW')
    try:page.wait_for_function('(p)=>Math.hypot(testView.state().position[0]-p[0],testView.state().position[2]-p[2])>.3',arg=start,timeout=20000)
    finally:page.keyboard.up('KeyW')
    print('PASS entry, movement, removed UI and props',flush=True)
    page.keyboard.press('KeyM')
    page.locator('#help').wait_for(state='visible')
    assert 'コーヒー' not in page.locator('#help').inner_text()
    page.locator('#resume').click()
    page.wait_for_function('testView.state().active && testView.state().locked',timeout=10000)
    page.wait_for_timeout(300)
    # Targeted fixture for lift interaction; no direct floor/state changes during actual transition.
    page.evaluate('testView.approachLift()')
    page.wait_for_timeout(450)
    print('LIFT APPROACH',page.evaluate('testView.state()'),flush=True)
    page.locator('#action').wait_for(state='visible',timeout=20000)
    assert 'エレベーター' in page.locator('#action').inner_text()
    page.keyboard.press('KeyE')
    page.locator('#lift').wait_for(state='visible',timeout=10000)
    page.locator('[data-floor="58"]').click()
    page.wait_for_function('testView.state().floor===58',timeout=10000)
    assert page.locator('#floor').inner_text()=='58F'
    page.evaluate('testView.approachLift()')
    page.wait_for_timeout(450)
    print('LIFT APPROACH',page.evaluate('testView.state()'),flush=True)
    page.locator('#action').wait_for(state='visible',timeout=20000)
    page.keyboard.press('KeyE')
    page.locator('[data-floor="61"]').click(timeout=10000)
    page.wait_for_function('testView.state().floor===61',timeout=10000)
    assert page.locator('#floor').inner_text()=='屋上'
    print('PASS elevator 60F → 58F → rooftop and menu',flush=True)
    assert not errors,errors
    b.close()
