// Resource-constrained devices should never allocate two complete city scenes.
// A synchronous swap permits the old resources to be freed before allocation;
// restore a fresh previous context if the destination cannot be constructed.
export function replaceTowerContext({previous,target,capture,dispose,create,restore}){
  const checkpoint=capture(previous);
  dispose(previous);
  try{return {context:create(target),restored:false}}
  catch(error){
    const context=create(checkpoint.target);
    try{restore(context,checkpoint)}catch(restoreError){dispose(context);throw restoreError}
    return {context,restored:true,error};
  }
}

const stops={
  osaka:['大阪','大阪'], 'tokyo-tower':['東京','東京タワー'],azabudai:['東京','麻布台'],
  sunshine60:['東京','池袋'],'landmark-tower':['横浜','みなとみらい'],
  'shinyokohama-prince':['横浜','新横浜'],'lotte-world-tower':['ソウル','ソウル']
};
export function journey(from,to){
  const [a,start]=stops[from], [b,end]=stops[to];
  const mode=a===b?'scooter':[a,b].includes('ソウル')?'plane':[a,b].includes('大阪')?'express':'train';
  const label={scooter:'キックボード',plane:'飛行機',express:'新幹線',train:'在来線'}[mode];
  return {mode,label,route:a===b?start+' → '+end:a+' → '+b};
}

// The renderer also streams lower-detail tiles for cameras facing away
// from the window. Only the first camera is the player's actual view.
export function pendingOsakaView(tiles,tilesToCheck=tiles.loadingTiles,url){
  const view=tiles.cameraInfo?.[0];
  if(!view)return false;
  for(const tile of tilesToCheck){
    if(url&&tile.content?.uri!==url)continue;
    const bounds=tile.engineData?.boundingVolume;
    if(!bounds||!tile.content?.uri?.endsWith('.b3dm'))continue;
    // 3D distance from the deck to the nearest point of the block.
    if(bounds.distanceToPoint(view.position)<750&&bounds.intersectsFrustum(view.frustum))return true;
  }
  return false;
}

// Keep the main camera registered throughout. During entry no view outside
// that camera can claim the download/DRACO queues used by required tiles.
export function configureOsakaCoverage(tiles,{overview,nwCamera,quality,mobile,focused,preparing}){
  for(const camera of overview){
    if(preparing)tiles.deleteCamera(camera);
    else{
      tiles.setCamera(camera);
      const resolution=focused?(mobile?60:110):quality.overview;
      tiles.setResolution(camera,resolution,resolution);
    }
  }
  if(!preparing&&focused){
    tiles.setCamera(nwCamera);const resolution=mobile?340:650;
    tiles.setResolution(nwCamera,resolution,resolution);
  }else tiles.deleteCamera(nwCamera);
  tiles.loadSiblings=!preparing&&!focused&&!mobile;
}

// Use the entry camera only. Discovery drives scheduling, never the reveal.
// Packaged cities need their foreground packs and both near atlas bands. Osaka
// streams individual survey models and has its own local day/night ground.
export function createArrival(camera,{osaka=false,region,nearPending=()=>false,needsDetail=()=>false}={}){
  const hooks=new Map(),discovered=new Set(),bands=new Set(),requiredBands=osaka?1:2;
  const packs=new Set(),drawn=new Set(),ground=new Set(),details=new Set();
  let priorDetails=new Set();
  let previous=new Set(),revision,stable=0,since=0,lastDraw=performance.now();
  let waitingSurface=false,failed=false,done=false,release,lastRequiredProgress=-Infinity;
  const revealed=new Promise(resolve=>{release=resolve});
  // Seoul splits the view within 2.28 km into four small, distance-sorted
  // packs. The outer ring and other cities keep streaming independently.
  const nearPacks=region==='seoul'?4:2;
  const enoughBuildings=()=>discovered.size>=3&&(osaka?!nearPending():packs.size>=nearPacks);
  return {
    revealed,nearPacks,
    noteRequiredProgress(bytes){if(osaka&&bytes>0)lastRequiredProgress=performance.now()},
    get progressing(){return osaka&&performance.now()-lastRequiredProgress<6000},
    release(){
      done=true;
      for(const [mesh,previous] of hooks)mesh.onAfterRender=previous;
      hooks.clear();discovered.clear();drawn.clear();previous.clear();
      release();
    },
    get pending(){return !failed&&(!enoughBuildings()||bands.size<requiredBands)},
    get phase(){return !enoughBuildings()?'街並みを読み込み中':'地面を読み込み中'},
    get failed(){return failed},
    // Keep rendering occasionally while network data arrives. A completed
    // foreground packet bypasses the throttle on the very next frame.
    shouldRender(now){
      if(this.pending&&now-lastDraw<650)return false;
      lastDraw=now;
      return true;
    },
    watch(mesh,layer,ready=()=>true,source=mesh,pack){
      if(done||hooks.has(mesh))return;
      if(layer==='buildings'){
        discovered.add(source);
        if(pack!=null)packs.add(pack);
      }else if(layer==='ground')bands.add(source);
      const before=mesh.onAfterRender;
      hooks.set(mesh,before);
      mesh.onAfterRender=function(renderer,scene,view,...args){
        before?.call(this,renderer,scene,view,...args);
        if(view!==camera)return;
        if(layer==='surface'){
          const state=mesh.material.userData.arrivalTexture;
          if(state==='failed')failed=true;
          if(state==='loading')waitingSurface=true;
        }else if(layer==='detail'){
          details.add(source);
        }else if(ready()){
          (layer==='ground'?ground:drawn).add(source);
        }
      };
    },
    fail(){failed=true},
    begin(){details.clear();drawn.clear();ground.clear();waitingSurface=false},
    finish(valid,now=performance.now(),visualRevision=0){
      if(failed)return 'error';
      const cityReady=enoughBuildings()&&drawn.size>=3;
      if(!valid||!cityReady||ground.size<requiredBands||(needsDetail()&&!details.size)||waitingSurface){
        stable=0;
        return !cityReady?'街並みを読み込み中':waitingSurface?'展望室を準備中':'地面を読み込み中';
      }
      // Compare actual model identities, including replacements with the
      // same total count. Small peripheral tile changes need not block entry.
      let changed=0;
      for(const id of drawn)if(!previous.has(id))changed++;
      for(const id of previous)if(!drawn.has(id))changed++;
      const terrainChanged=details.size!==priorDetails.size||[...details].some(id=>!priorDetails.has(id));
      priorDetails=new Set(details);
      if(terrainChanged||!stable||revision!==visualRevision||changed>previous.size*.15){
        since=now;stable=0;
      }
      previous=new Set(drawn);revision=visualRevision;stable++;
      return stable>=3&&(now-since>=100||stable>=6)?'ready':'描画を確認中';
    }
  };
}

// Let ready geometry finish rendering even if shader compilation occupied
// the main thread. Never shorten the asset deadline or renew the grace period.
export function arrivalDeadline(source,fail,onSlow){
  // Offer recovery without interrupting a slow but healthy transfer.
  const recovery=onSlow&&setTimeout(onSlow,8000);
  let elapsed=20000;
  function check(){
    const arrival=typeof source==='function'?source():source;
    if(!arrival||arrival.failed)return fail();
    if(!arrival.pending){timer=setTimeout(fail,5000);return}
    // Continue only on actual bytes of required Osaka tiles, never on
    // optional downloads, and keep a hard limit even on a trickle.
    if(arrival.progressing&&elapsed<90000){
      const interval=Math.min(5000,90000-elapsed);elapsed+=interval;
      timer=setTimeout(check,interval);return;
    }
    fail();
  }
  let timer=setTimeout(check,elapsed);
  return ()=>{clearTimeout(recovery);clearTimeout(timer)};
}
