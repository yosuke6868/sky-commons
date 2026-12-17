export function connectRoom({onSnapshot=()=>{},onStatus=()=>{}}={}){
  let id=null,ws=null,closed=false,timer=null,lastPose=null,pendingItem=new Map(),lastSent=0,requestNo=0;const pendingActions=new Map();
  function settleActions(){for(const finish of pendingActions.values())finish(false);pendingActions.clear()}
  const url=new URL('/api/socket',location.href);url.protocol=url.protocol==='https:'?'wss:':'ws:';
  const send=(type,value,itemId)=>{if(ws?.readyState!==WebSocket.OPEN||!id||ws.bufferedAmount>65536)return false;try{ws.send(JSON.stringify({type,value,itemId}));return true}catch{return false}};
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
        if(message.type==='welcome'){id=message.value.id;attempts=0;everConnected=true;onStatus('connected')}
        else if(message.type==='snapshot'){onSnapshot(message.value)}
        else if(message.type==='actionResult'){pendingActions.get(message.value?.requestId)?.(message.value.ok===true)}
      });
      ws.addEventListener('close',()=>{id=null;pendingItem.clear();settleActions();retry()});
    }catch{retry()}
  }
  const flush=setInterval(()=>{if(lastPose&&Date.now()-lastSent>=90&&send('pose',lastPose)){lastSent=Date.now();lastPose=null}for(const [itemId,value] of pendingItem)if(send('item',value,itemId))pendingItem.delete(itemId)},50);
  const heartbeat=setInterval(()=>send('ping'),12000);
  function close(){if(closed)return;send('leave');closed=true;clearTimeout(timer);clearInterval(flush);clearInterval(heartbeat);settleActions();if(ws)ws.close();id=null;globalThis.removeEventListener?.('pagehide',close);onStatus('closed')}
  addEventListener('pagehide',close);open();return {get id(){return id},sendPose(value){lastPose={...value}},sendAction(value,pose){if(pose&&!send('pose',pose))return Promise.resolve(false);return new Promise(resolve=>{const requestId=++requestNo;const finish=ok=>{clearTimeout(timeout);pendingActions.delete(requestId);resolve(ok)};const timeout=setTimeout(()=>finish(false),2500);pendingActions.set(requestId,finish);if(!send('action',{...value,requestId}))finish(false)})},sendItem(itemId,value){if(send('item',value,itemId))return true;pendingItem.set(itemId,{...value});return false},close};
}
