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

// Only main-camera draws count. Reflection probes and distant survey packs
// must never satisfy arrival, even when the renderer reports many calls.
export function createArrival(camera,minimum=1){
  const buildings=new Set();
  let ground=false,stable=0,failed=false;
  const layers=new Set(),hooks=new Map();
  let release,done=false;
  const revealed=new Promise(resolve=>{release=resolve});
  return {
    revealed,
    release(){
      done=true;
      for(const [mesh,previous] of hooks)mesh.onAfterRender=previous;
      hooks.clear();
      release();
    },
    get pending(){return !failed&&layers.size<2},
    get phase(){return layers.has('buildings')?'地面を読み込み中':'街並みを読み込み中'},
    get failed(){return failed},
    watch(mesh,layer,ready=()=>true,source=mesh){
      if(done||hooks.has(mesh))return;
      layers.add(layer);
      const previous=mesh.onAfterRender;
      hooks.set(mesh,previous);
      mesh.onAfterRender=function(renderer,scene,view,...args){
        previous?.call(this,renderer,scene,view,...args);
        if(view!==camera||!ready())return;
        if(layer==='ground')ground=true;
        else buildings.add(source);
      };
    },
    fail(){failed=true},
    begin(){buildings.clear();ground=false},
    finish(valid){
      if(failed)return 'error';
      if(valid&&buildings.size>=minimum&&ground)return ++stable>=2?'ready':'描画を確認中';
      stable=0;
      return buildings.size<minimum?'街並みを読み込み中':'地面を読み込み中';
    }
  };
}

// Let ready geometry finish rendering even if shader compilation occupied
// the main thread. Never shorten the asset deadline or renew the grace period.
export function arrivalDeadline(arrival,fail){
  let timer=setTimeout(()=>{
    if(arrival.failed||arrival.pending)return fail();
    timer=setTimeout(fail,5000);
  },20000);
  return ()=>clearTimeout(timer);
}
