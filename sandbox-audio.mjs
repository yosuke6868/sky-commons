// Small original game sound cues, generated at runtime; no external recording.
export function createSandboxAudio(){
  let ctx,noise=null;
  function start(){
    try{const AC=globalThis.AudioContext||globalThis.webkitAudioContext;if(!AC)return;
      if(!ctx){ctx=new AC();noise=ctx.createBuffer(1,Math.floor(ctx.sampleRate*.22),ctx.sampleRate);const data=noise.getChannelData(0);let seed=871;for(let i=0;i<data.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;data[i]=(seed/4294967296*2-1)*(1-i/data.length)}}
      ctx.resume().catch(()=>{});
    }catch{}
  }
  function play(kind,distance){
    if(!ctx||ctx.state!=='running'||distance>12)return;
    try{
      const t=ctx.currentTime,volume=.07/(1+Math.max(0,distance-1)*.45),gain=ctx.createGain();
      gain.gain.setValueAtTime(.0001,t);gain.gain.exponentialRampToValueAtTime(Math.max(.0002,volume),t+.012);gain.gain.exponentialRampToValueAtTime(.0001,t+.16);gain.connect(ctx.destination);
      if(kind==='effect'){
        const o=ctx.createOscillator();o.type='sine';o.frequency.setValueAtTime(410,t);o.frequency.exponentialRampToValueAtTime(630,t+.14);o.connect(gain);o.start(t);o.stop(t+.18);
      }else{
        const src=ctx.createBufferSource();src.buffer=noise;const filter=ctx.createBiquadFilter();filter.type='bandpass';filter.frequency.value=kind==='break'?2100:kind==='throw'?550:420;filter.Q.value=kind==='break'?.7:1.1;src.connect(filter).connect(gain);src.start(t);src.stop(t+.22);
      }
    }catch{}
  }
  return {start,play};
}
