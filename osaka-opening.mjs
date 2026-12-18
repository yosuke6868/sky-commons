export const OPENING_MAX_WAIT_MS=4000;
export const OPENING_TOTAL_LIMIT_MS=7500;
const OPENING_DRAW_INTERVAL_MS=100;
const FIRST_DRAW_MAX_PREP_MS=2000;

// Begin counting only after the renderer returns its first frame. There is
// no minimum delay; the matching scene can become visible in that frame.
export function createOpeningReveal({onReveal,now=()=>performance.now(),setTimer=setTimeout,clearTimer=clearTimeout}){
  const started=now();
  let pending=true,sawFrame=false,timer,overall,lastDraw=-Infinity;
  function reveal(reason){
    if(!pending)return false;
    pending=false;
    if(timer!==undefined)clearTimer(timer);
    if(overall!==undefined)clearTimer(overall);
    onReveal(reason);
    return true;
  }
  overall=setTimer(()=>reveal(sawFrame?'fallback':'error'),OPENING_TOTAL_LIMIT_MS);
  return {
    get pending(){return pending},
    shouldDraw(now,mayBeReady){
      if(!pending)return true;
      if(sawFrame&&(!mayBeReady||now-lastDraw<OPENING_DRAW_INTERVAL_MS))return false;
      // Let tile jobs run during boot instead of blocking them behind the
      // first expensive hidden submission; never wait indefinitely for them.
      if(!sawFrame&&!mayBeReady&&now-started<FIRST_DRAW_MAX_PREP_MS)return false;
      lastDraw=now;
      return true;
    },
    afterRender(ready){
      if(!pending)return false;
      sawFrame=true;
      if(ready)return reveal('ready');
      if(timer===undefined)timer=setTimer(()=>reveal('fallback'),OPENING_MAX_WAIT_MS);
      return false;
    },
    fail(){return reveal('error')},
    cancel(){return reveal('skipped')},
  };
}

// A download or a panorama elsewhere in a tile cache is not scene evidence.
// Require both resources to submit geometry from the real viewing camera
// in the same frame; probes and unrelated cameras do not count.
export function createOpeningDrawWitness(camera){
  let watching=true,buildings=false,surface=false;
  const attached=new Map();
  function watch(object,kind,qualifies=()=>true){
    if(!watching||attached.has(object))return;
    const original=object.onAfterRender;
    const handler=function(renderer,scene,drawCamera,...args){
      original?.call(this,renderer,scene,drawCamera,...args);
      if(!watching||drawCamera!==camera||!qualifies())return;
      if(kind==='buildings')buildings=true;else surface=true;
    };
    attached.set(object,[original,handler]);object.onAfterRender=handler;
  }
  return {
    watch,
    reset(){buildings=surface=false},
    get ready(){return watching&&buildings&&surface},
    stop(){
      watching=false;
      for(const [object,[original,handler]] of attached)if(object.onAfterRender===handler)object.onAfterRender=original;
      attached.clear();
    },
  };
}
