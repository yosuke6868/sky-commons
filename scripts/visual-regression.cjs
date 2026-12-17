// Optional local headless browser evidence. npm install --no-save playwright;
// CHROME_PATH=/path/to/chrome node scripts/visual-regression.cjs <output> <quality> <light> <pc|portrait|landscape>
// The server must already be running. Test-only instrumentation is injected by
// Playwright; production has no debug interface or special floor controls.
const {chromium}=require('playwright');
const fs=require('node:fs');
const [out='visual-evidence',quality='low',light='day',mode='pc']=process.argv.slice(2);
const viewport=mode==='portrait'?{width:390,height:844}:mode==='landscape'?{width:844,height:390}:{width:896,height:560};
(async()=>{
 fs.mkdirSync(out,{recursive:true});
 const args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage'];
 if(process.env.TEST_PROXY_CERT==='1')args.push('--ignore-certificate-errors');
 if(process.env.HTTPS_PROXY)args.push('--proxy-server='+process.env.HTTPS_PROXY,'--proxy-bypass-list=127.0.0.1;localhost');
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args,headless:true});
 try{
 const page=await browser.newPage({viewport,deviceScaleFactor:1,isMobile:mode!=='pc',hasTouch:mode!=='pc',ignoreHTTPSErrors:process.env.TEST_PROXY_CERT==='1'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&/shader|WebGL/i.test(m.text()))errors.push(m.text())});
 await page.route('**/main.mjs',async route=>{const res=await route.fetch();await route.fulfill({response:res,body:(await res.text())+'\nwindow.__visualTest={setFloor,control,player,world,renderer,scene,city};'});});
 const started=Date.now();
 await page.goto('http://127.0.0.1:4178/?quality='+quality+'&light='+light,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__visualTest,null,{timeout:90000});
 const initMs=Date.now()-started;
 await page.locator('#enter').click({timeout:90000});
 await page.evaluate(()=>document.exitPointerLock?.());
 let actualCity=true;try{await page.waitForFunction(()=>+document.documentElement.dataset.cityTiles>=6&&+document.documentElement.dataset.terrainTiles>=5,null,{timeout:40000});}catch{actualCity=false;}
 const data=[];
 const capture=async(name,view)=>{
  await page.evaluate(view=>{const t=window.__visualTest;document.exitPointerLock?.();if(view){t.player.x=view.x;t.player.z=view.z;t.control.setView(view.yaw,view.pitch)}},view);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await page.screenshot({path:out+'/'+name+'.jpg',quality:85,timeout:90000});
  const stats=await page.evaluate(()=>new Promise(resolve=>{
    const t=window.__visualTest,start=performance.now();let frames=0;
    function tick(now){frames++;if(now-start<1000){requestAnimationFrame(tick);return}resolve({city:t.city.stats,framesPerSecond:frames*1000/(now-start),geometryCount:t.renderer.info.memory.geometries,textureCount:t.renderer.info.memory.textures,jsHeapBytes:performance.memory?.usedJSHeapSize??null})}
    requestAnimationFrame(tick);
  }));
  data.push({name,...stats});console.log(name,JSON.stringify(stats));
 };
 for(const f of (process.env.FLOORS||'60,58,59,61').split(',').map(Number)){
  await page.evaluate(()=>{document.exitPointerLock?.();const l=document.querySelector('#lift');if(!l.open)l.showModal()});
  await page.locator('[data-floor="'+f+'"]').click({timeout:60000});
  // Restore the exact spawn perspective after pointer-lock/automation events.
  await page.evaluate(f=>{const t=window.__visualTest,v=t.world.viewForFloor(f);t.control.setView(v.yaw,v.pitch)},f);
  await capture(String(f),null);
 }
 if(mode==='pc')for(const [name,x,z,yaw] of [['north',-10,-12.2,0],['east',15.1,0,-Math.PI/2],['south',10,12.2,Math.PI],['west',-15.1,0,Math.PI/2]])await capture('roof-'+name,{x,z,yaw,pitch:-.32});
 const result={quality,light,mode,initMs,actualCity,data,errors};
 fs.writeFileSync(out+'/metrics.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
 if(errors.length||!actualCity)process.exitCode=1;
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
