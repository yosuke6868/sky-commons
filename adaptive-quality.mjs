// Resolution changes only: geometry, shadows, controls and network stay intact.
// Explicit quality presets are deterministic and never adapt.
export function createAdaptiveQuality({maximum=1,minimum=Math.min(.65,maximum),enabled=true,touch=false}={}){
  const ceiling=maximum,floor=Math.min(minimum,ceiling);
  let slow=0,ratio=ceiling,last=null,elapsed=0,frames=0,fastWindows=0;
  function reset(){slow=0;last=null;elapsed=0;frames=0;fastWindows=0}
  function sample(now){
    if(!enabled)return null;
    if(last===null){last=now;return null}
    const dt=now-last;last=now;
    // Repeated very slow frames can otherwise keep resetting the
    // 1.8 s window, leaving no headroom for the next touch.
    if(touch){
      slow=dt>=100?slow+1:0;
      if(slow>=3&&ratio>floor){
        ratio=Math.max(floor,ratio*.8);
        reset();last=now;
        return ratio;
      }
    }
    // Tab suspension and transition pauses are not sustained rendering load.
    if(dt<=0||dt>500){
      elapsed=frames=fastWindows=0;
      return null;
    }
    elapsed+=dt;frames++;
    if(elapsed<1800)return null;
    const fps=frames*1000/elapsed;elapsed=0;frames=0;
    let next=ratio;
    if(fps<43){fastWindows=0;next=Math.max(floor,ratio*.85)}
    else if(fps>=57){if(++fastWindows>=3){next=Math.min(ceiling,ratio*1.10);fastWindows=0}}
    else fastWindows=0;
    if(Math.abs(next-ratio)<.025)return null;
    ratio=next;return ratio;
  }
  return {sample,reset,get ratio(){return ratio}};
}

// Keep at most one unfinished scene on touch devices. Poll once per RAF,
// never wait synchronously. The timeout makes a stuck fence fail open.
export function createFramePacer(gl){
  let fence=null,started=0;
  function clear(){
    if(fence)gl.deleteSync(fence);
    fence=null;
  }
  function busy(now){
    if(!fence)return false;
    if(now-started<1200&&gl.clientWaitSync(fence,0,0)===gl.TIMEOUT_EXPIRED)return true;
    clear();
    return false;
  }
  function submitted(now){
    clear();
    fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
    started=now;
  }
  return {busy,submitted,clear};
}
