export function connectRoom({onSnapshot=()=>{},onStatus=()=>{},mapId='osaka'}={}){
  let id=null,ws=null,closed=false,timer=null,lastPose=null,lastSent=0,locationCell=null,locationDirty=false;
  const url=new URL('/api/socket',location.href);url.searchParams.set('map',mapId);url.protocol=url.protocol==='https:'?'wss:':'ws:';
  const send=(type,value)=>{if(ws?.readyState!==WebSocket.OPEN||!id||ws.bufferedAmount>65536)return false;try{ws.send(JSON.stringify({type,value}));return true}catch{return false}};
  let attempts=0,everConnected=false;
  const retry=()=>{if(closed)return;attempts++;if(attempts>5){onStatus('error');return}onStatus(everConnected?'reconnecting':'connecting');timer=setTimeout(open,Math.min(1000*2**attempts,10000))};
  async function open(){
    if(closed)return;
    onStatus(everConnected?'reconnecting':'connecting');
    const check=new URL('/api/check',location.href);
    try {
      const response=await fetch(check,{cache:'no-store',signal:AbortSignal.timeout(8000)});
      if(closed)return;
      if(!response.ok){retry();return}
      ws=new WebSocket(url);
      ws.addEventListener('message',e=>{let message;try{message=JSON.parse(e.data)}catch{return}
        if(message.type==='welcome'){id=message.value.id;attempts=0;everConnected=true;locationDirty=true;onStatus('connected')}
        else if(message.type==='snapshot'){onSnapshot(message.value)}
      });
      ws.addEventListener('close',()=>{id=null;retry()});
    }catch{retry()}
  }
  const flush=setInterval(()=>{if(locationDirty&&send('location',locationCell))locationDirty=false;if(lastPose&&Date.now()-lastSent>=90&&send('pose',lastPose)){lastSent=Date.now();lastPose=null}},50);
  const heartbeat=setInterval(()=>send('ping'),12000);
  function close(){if(closed)return;send('leave');closed=true;clearTimeout(timer);clearInterval(flush);clearInterval(heartbeat);if(ws)ws.close();id=null;globalThis.removeEventListener?.('pagehide',close);onStatus('closed')}
  addEventListener('pagehide',close);open();return {get id(){return id},sendPose(value){lastPose={...value};if(value.mapId)url.searchParams.set('map',value.mapId)},sendLocation(value){locationCell=value;locationDirty=true},close};
}
