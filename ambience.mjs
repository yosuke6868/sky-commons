// Procedural stereo ambience: no remote assets or microphone access.
// Each filter uses a long crossfaded noise bed, without hard loop joins.
export function configurePlayback(navigator=globalThis.navigator){
  // On supporting platforms (including newer Safari), choose media playback
  // instead of the silent-switch-sensitive ambient category.
  try{if(navigator?.audioSession)navigator.audioSession.type='playback'}catch{}
}
// Indoor acoustic exposure rises near the perimeter, never transmitting
// microphone or exact location. Roofs retain full outdoor ambience.
export function ambienceExposure({roof=false,x=0,z=0,width=32,depth=26,round=false}={}){
  if(roof)return 1;
  const nx=Math.abs(x)/Math.max(1,width/2),nz=Math.abs(z)/Math.max(1,depth/2);
  const proximity=round?Math.hypot(nx,nz):Math.max(nx,nz);
  return Math.max(0,Math.min(.34,(proximity-.48)*.65));
}
export function createAmbience(){
  let ctx,master,windGain,cityGain,roomGain,trainGain;
  const audioClass=globalThis.AudioContext||globalThis.webkitAudioContext;
  function start(){
    if(!audioClass)return;
    configurePlayback();
    try{
      if(!ctx){
        ctx=new audioClass();master=ctx.createGain();master.gain.value=0;master.connect(ctx.destination);
        const buffer=ctx.createBuffer(2,ctx.sampleRate*12,ctx.sampleRate);
        for(let c=0;c<2;c++){const data=buffer.getChannelData(c);let brown=0;for(let i=0;i<data.length;i++){brown=(brown+.025*(Math.random()*2-1))*.975;data[i]=brown*3;}const n=ctx.sampleRate*.5;for(let i=0;i<n;i++){const k=i/n;data[i]*=k;data[data.length-1-i]*=k}}
        function layer(freq,q){
          const source=ctx.createBufferSource();source.buffer=buffer;source.loop=true;
          const filter=ctx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=freq;filter.Q.value=q;
          const gain=ctx.createGain();gain.gain.value=0;source.connect(filter);filter.connect(gain);gain.connect(master);source.start(0,Math.random()*8);return gain;
        }
        windGain=layer(620,.45);cityGain=layer(180,.6);roomGain=layer(850,.35);trainGain=layer(340,.7);
      }
      if(ctx.state!=='running')void ctx.resume().catch(()=>{});master.gain.setTargetAtTime(.35,ctx.currentTime,.3);
    }catch{}
  }
  function update(floor,daylight,seconds,exposure=0){
    if(!ctx)return;
    const t=ctx.currentTime,roof=floor===61,e=roof?1:Math.max(0,Math.min(.34,exposure));
    windGain.gain.setTargetAtTime(roof?.23+.09*Math.sin(seconds*.25):.012+e*.075,t,.5);
    cityGain.gain.setTargetAtTime((roof?.22:.035+e*.14)*(.55+.45*daylight)*(.85+.15*Math.sin(seconds*.19)),t,.5);
    // A distant rolling train fades in/out periodically, with subdued track rhythm.
    const phase=(seconds%53)/53,pass=Math.exp(-Math.pow((phase-.4)/.10,2)),rhythm=.7+.3*Math.sin(seconds*11);
    trainGain.gain.setTargetAtTime((roof?.12:.016+e*.045)*pass*rhythm,t,.35);
    roomGain.gain.setTargetAtTime(roof?0:.055*(1-e*.7),t,.5);
  }
  function close(){if(ctx)void ctx.close().catch(()=>{})}
  return {start,update,close,get running(){return ctx?.state==='running'}};
}
