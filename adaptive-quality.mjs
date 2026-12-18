// Resolution changes only: geometry, shadows, controls and network stay intact.
// Explicit quality presets are deterministic and never adapt.
export function createAdaptiveQuality({maximum=1,minimum=Math.min(.65,maximum),enabled=true}={}){
  const ceiling=maximum,floor=Math.min(minimum,ceiling);
  let ratio=ceiling,last=null,elapsed=0,frames=0,fastWindows=0;
  function reset(){last=null;elapsed=0;frames=0;fastWindows=0}
  function sample(now){
    if(!enabled)return null;
    if(last===null){last=now;return null}
    const dt=now-last;last=now;
    // Tab suspension and transition pauses are not sustained rendering load.
    if(dt<=0||dt>500){reset();last=now;return null}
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
