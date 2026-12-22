#!/usr/bin/env python3
"""Compare built Osaka entry pages in fresh Chromium contexts (Python playwright).
Build each revision first; target LABEL=path/to/dist or LABEL=https://... .
Network byte counts are CDP-observed HTTP encoded bytes, not the bundle size.
Local builds get test-only parse/render timing instrumentation (no app mutation).
"""
import argparse, collections, functools, http.server, json, os, pathlib, threading, time, urllib.parse
from playwright.sync_api import sync_playwright

INSTRUMENT = """const __bench=globalThis.__osakaBench;"""
def instrument(path, data):
    text = data.decode()
    if path == 'main.mjs':
        text = INSTRUMENT + text
        edits = [
            ('const pmrem=new', 'const __pmStart=performance.now();const pmrem=new'),
            ('environment.dispose();pmrem.dispose();', 'environment.dispose();pmrem.dispose();__bench?.phase("environment",__pmStart);'),
            ('context=createContext(map);', 'const __ctxStart=performance.now();context=createContext(map);__bench?.phase("context",__ctxStart);'),
            ('city.setView(floor,player.x,player.z);city.update();', 'city.setView(floor,player.x,player.z);const __tileStart=performance.now();city.update();__bench?.phase("cityUpdate",__tileStart);'),
            ('if(arrival&&(map.id===\'osaka\'||map.region===\'seoul\')&&!arrival.pending)probes.update(now,true);','if(arrival&&(map.id===\'osaka\'||map.region===\'seoul\')&&!arrival.pending){const t=performance.now();probes.update(now,true);__bench?.phase("probeSubmit",t);}'),
            ('pipeline.render(dt);','const __renderStart=performance.now();pipeline.render(dt);__bench?.phase("renderSubmit",__renderStart);if(__bench?.syncGpu&&!__bench.gpuDone){__bench.gpuDone=true;const t=performance.now();renderer.getContext().finish();__bench.phase("gpuFirstFinishWait",t);}'),
            ('function finishEntry(){','function finishEntry(){__bench?.reveal();'),
            ('function failEntry(){','function failEntry(){__bench?.fail();'),
        ]
        for a,b in edits:
            if a not in text: raise RuntimeError('instrumentation source changed: '+a)
            text=text.replace(a,b,1)
    elif path.endswith('/GLTFLoader.js'):
        text += """
const __parse=GLTFLoader.prototype.parse;
GLTFLoader.prototype.parse=function(data,path,load,error){
 const t=performance.now(),size=data?.byteLength||0;
 return __parse.call(this,data,path,result=>{globalThis.__osakaBench?.phase('gltfParseWall',t,{size,path});load?.(result)},error);
};
"""
    elif path.endswith('/DRACOLoader.js'):
        text += """
const __decode=DRACOLoader.prototype.decodeGeometry;
DRACOLoader.prototype.decodeGeometry=function(buffer,config){
 const t=performance.now(),size=buffer.byteLength;
 return __decode.call(this,buffer,config).then(r=>{globalThis.__osakaBench?.phase('dracoDecodeWall',t,{size});return r});
};
"""
    return text.encode()

class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.mjs':'text/javascript', '.js':'text/javascript', '.wasm':'application/wasm', '.b3dm':'application/octet-stream'}
    def log_message(self, *args): pass
    def end_headers(self):
        self.send_header('Cache-Control','no-store')
        super().end_headers()
    def do_GET(self):
        path=urllib.parse.urlsplit(self.path).path.lstrip('/')
        if path.startswith('api/'):
            self.send_error(503);return
        if path=='main.mjs' or path.endswith(('/GLTFLoader.js','/DRACOLoader.js')):
            data=instrument(path, pathlib.Path(self.translate_path(self.path)).read_bytes())
            self.send_response(200);self.send_header('Content-Type','text/javascript');self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data);return
        super().do_GET()

INIT = """() => {
  const p=globalThis.__osakaBench={phases:[],events:{},phase(name,start,detail={}){this.phases.push({name,start,end:performance.now(),...detail})},reveal(){this.events.reveal=performance.now()},fail(){this.events.fail=performance.now()}};
  document.addEventListener('sky-entry-look',()=>p.events.consent=performance.now());
  new MutationObserver(()=>{const x=document.querySelector('#trip');if(!x)return; if(x.dataset.failed==='true')p.events.fail??=performance.now(); if(p.events.consent!==undefined&&x.hidden&&document.documentElement.dataset.map==='osaka')p.events.reveal??=performance.now()}).observe(document,{subtree:true,attributes:true,attributeFilter:['hidden','data-failed']});
}"""
def category(url):
    path=urllib.parse.urlsplit(url).path
    if '/osaka-entry/' in path:return 'mirror'
    if 'plateau.reearth.io' in url:return 'plateau'
    if 'cyberjapandata.gsi.go.jp' in url:return 'gsi'
    if '/night-overview/' in path:return 'skyline'
    if '/draco/' in path:return 'decoder'
    if path.startswith('/assets/'):return 'other-assets'
    if path.startswith('/api/'):return 'room'
    return 'app'

def run(browser, label,url,profile,args):
    ctx=browser.new_context(viewport={'width':args.width,'height':args.height},device_scale_factor=1,ignore_https_errors=args.ignore_https_errors,service_workers='block')
    page=ctx.new_page();cdp=ctx.new_cdp_session(page)
    if args.stall_plateau:
        # Deliberately hold official-host requests. Local mirror traffic remains real.
        page.route("https://assets.cms.plateau.reearth.io/**",lambda route: None)
    cdp.send('Network.enable');cdp.send('Network.setCacheDisabled',{'cacheDisabled':True})
    if profile!='fast':
        mbps,latency=map(float,profile.split(':'))
        rate=mbps*1_000_000/8
        cdp.send('Network.emulateNetworkConditions',{'offline':False,'latency':latency,'downloadThroughput':rate,'uploadThroughput':rate,'connectionType':'cellular3g'})
    page.add_init_script('('+INIT+')();globalThis.__osakaBench.syncGpu='+str(args.sync_gpu).lower())
    reqs={};origin=[None];errors=[]
    def started(e):
        if origin[0] is None and e['type']=='Document':origin[0]=e['timestamp']
        reqs[e['requestId']]={'url':e['request']['url'],'start':e['timestamp'],'chunks':[],'wire':0,'status':None,'end':None}
    def response(e):
        r=reqs.get(e['requestId'])
        if r:r.update(status=e['response']['status'],header=e['timestamp'],cache=e['response'].get('fromDiskCache',False))
    def data(e):
        r=reqs.get(e['requestId'])
        if r:r['chunks'].append([e['timestamp'],e['dataLength'],e['encodedDataLength']])
    def finish(e,fail=False):
        r=reqs.get(e['requestId'])
        if r:r.update(end=e['timestamp'],wire=e.get('encodedDataLength',0),failure=e.get('errorText') if fail else None)
    for event,fn in [('requestWillBeSent',started),('responseReceived',response),('dataReceived',data),('loadingFinished',finish),('loadingFailed',lambda e:finish(e,True))]:cdp.on('Network.'+event,fn)
    page.on('pageerror',lambda e:errors.append(str(e)))
    start=time.monotonic()
    try:
        page.goto(url+'/?map=osaka&light='+args.light+'&quality='+args.quality,wait_until='commit',timeout=30000)
        page.wait_for_function("document.querySelector('#location-consent')?.matches(':modal')",timeout=30000)
        page.locator('#location-decline').click(timeout=30000)
        page.wait_for_function('''() => !!(window.__osakaBench?.events?.reveal||window.__osakaBench?.events?.fail)''',timeout=args.timeout*1000,polling=250)
    except Exception as e:errors.append(str(e))
    try:
        state=page.evaluate("""() => ({...window.__osakaBench,now:performance.now(),status:document.querySelector('#trip-status')?.textContent,tiles:document.documentElement.dataset.cityTiles,ground:document.documentElement.dataset.terrainTiles,renderer:(()=>{const g=document.querySelector('#view canvas')?.getContext('webgl2');return g?.getParameter(g.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL)||null})()})""")
    except Exception as e:state={'events':{},'phases':[],'now':(time.monotonic()-start)*1000};errors.append(str(e))
    endpoint=state['events'].get('reveal',state['events'].get('fail',state['now']))
    cutoff=(origin[0] or 0)+endpoint/1000
    buckets=collections.defaultdict(lambda:dict(requests=0,complete=0,failed=0,decodedBody=0,encodedBody=0,finishedWire=0,wireEstimate=0))
    rows=[]
    for r in reqs.values():
        if r['start']>cutoff:continue
        b=buckets[category(r['url'])];b['requests']+=1
        body=sum(c[1] for c in r['chunks'] if c[0]<=cutoff);encoded=sum(c[2] for c in r['chunks'] if c[0]<=cutoff)
        b['decodedBody']+=body;b['encodedBody']+=encoded
        if r['end'] and r['end']<=cutoff:
            b['complete']+=not bool(r.get('failure'));b['failed']+=bool(r.get('failure'));b['finishedWire']+=r['wire']
        b['wireEstimate']+=r['wire'] if r['end'] and r['end']<=cutoff and not r.get('failure') else encoded
        rows.append({k:v for k,v in r.items() if k!='chunks'}|{'bodyAtCutoff':body,'encodedAtCutoff':encoded})
    phases=collections.defaultdict(lambda:dict(count=0,sumMs=0,maxMs=0))
    for e in state.get('phases',[]):
        if e['end']>endpoint:continue
        v=phases[e['name']];ms=e['end']-e['start'];v['count']+=1;v['sumMs']+=ms;v['maxMs']=max(v['maxMs'],ms)
    result={'label':label,'profile':profile,'stallPlateau':args.stall_plateau,'viewport':[args.width,args.height],'quality':args.quality,'light':args.light,'endpointMs':endpoint,'events':state['events'],'state':{k:v for k,v in state.items() if k!='phases'},'network':dict(buckets),'phases':dict(phases),'requests':rows,'errors':errors}
    if args.screens:
        if args.settle_seconds and 'reveal' in state['events']:
            page.wait_for_timeout(args.settle_seconds*1000)
            result['settledTiles']=page.evaluate("document.documentElement.dataset.cityTiles")
        pathlib.Path(args.screens).mkdir(parents=True,exist_ok=True)
        try:page.screenshot(path=str(pathlib.Path(args.screens)/(label+'-'+profile.replace(':','-')+'.png')),timeout=15000)
        except Exception as e:result['errors'].append('screenshot: '+str(e))
    ctx.close()
    return result

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('targets',nargs='+',help='LABEL=dist_directory or LABEL=https://host')
    ap.add_argument('--stall-plateau',action='store_true',help='Diagnostic only: hold external PLATEAU requests without responding.');ap.add_argument('--sync-gpu',action='store_true',help='Diagnostic only: block on first GPU completion; do not compare these times with normal runs.');ap.add_argument('--browser',default=os.environ.get('CHROMIUM'));ap.add_argument('--proxy',default=None);ap.add_argument('--swiftshader',action='store_true');ap.add_argument('--ignore-https-errors',action='store_true')
    ap.add_argument('--profiles',nargs='+',default=['fast','5:150'],help='fast or Mbps:latency_ms')
    ap.add_argument('--quality',default='low',choices=['low','medium','high']);ap.add_argument('--light',default='day',choices=['day','night']);ap.add_argument('--width',type=int,default=640);ap.add_argument('--height',type=int,default=360);ap.add_argument('--timeout',type=int,default=100);ap.add_argument('--repeat',type=int,default=1);ap.add_argument('--screens');ap.add_argument('--settle-seconds',type=int,default=0,help='Optional screenshot delay after reveal, not included in entry metrics.');ap.add_argument('--output',default='osaka-benchmark.json')
    args=ap.parse_args();targets=[];servers=[]
    for target in args.targets:
        label,value=target.split('=',1)
        if value.startswith(('https://','http://')):targets.append((label,value.rstrip('/')));continue
        directory=pathlib.Path(value).resolve()
        if not (directory/'city-runtime.mjs').exists():ap.error('build missing: '+str(directory))
        server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(directory)));servers.append(server);threading.Thread(target=server.serve_forever,daemon=True).start()
        targets.append((label,'http://127.0.0.1:'+str(server.server_port)))
    results=[]
    with sync_playwright() as p:
        launch={'args':['--no-sandbox','--disable-dev-shm-usage']+(['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] if args.swiftshader else [])}
        if args.browser:launch['executable_path']=args.browser
        if args.proxy:launch['proxy']={'server':args.proxy,'bypass':'localhost,127.0.0.1'}
        b=p.chromium.launch(**launch)
        for i in range(args.repeat):
            for profile in args.profiles:
                for label,url in targets:
                    print('Running',label,profile,i+1,flush=True)
                    r=run(b,label,url,profile,args);results.append(r)
                    pathlib.Path(args.output).write_text(json.dumps(results,ensure_ascii=False,indent=2))
                    print(json.dumps({k:v for k,v in r.items() if k not in ('requests','state')},ensure_ascii=False),flush=True)
        b.close()
    for s in servers:s.shutdown()
if __name__=='__main__':main()
