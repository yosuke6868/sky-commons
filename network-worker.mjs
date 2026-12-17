export function connectRoom({onSnapshot=()=>{},onStatus=()=>{}}={}){
  const invite=new URL(location.href).searchParams.get('invite');
  let id=null,ws=null,closed=false,timer=null,lastPose=null,pendingItem=new Map(),lastSent=0;
  const url=new URL('/api/socket',location.href);url.protocol=url.protocol==='https:'?'wss:':'ws:';if(invite)url.searchParams.set('invite',invite);
  const send=(type,value,itemId)=>{if(ws?.readyState!==WebSocket.OPEN||!id||ws.bufferedAmount>65536)return false;try{ws.send(JSON.stringify({type,value,itemId}));return true}catch{return false}};
  function open(){if(closed)return;if(!invite){onStatus('invite');return}onStatus(id?'reconnecting':'connecting');ws=new WebSocket(url);ws.addEventListener('message',e=>{let message;try{message=JSON.parse(e.data)}catch{return}if(message.type==='welcome'){id=message.value.id;onStatus('connected')}else if(message.type==='snapshot'){onSnapshot(message.value)}});ws.addEventListener('close',()=>{id=null;pendingItem.clear();if(!closed){onStatus('reconnecting');timer=setTimeout(open,2500)}});ws.addEventListener('error',()=>onStatus('error'))}
  const flush=setInterval(()=>{if(lastPose&&Date.now()-lastSent>=90&&send('pose',lastPose)){lastSent=Date.now();lastPose=null}for(const [itemId,value] of pendingItem)if(send('item',value,itemId))pendingItem.delete(itemId)},50);
  const heartbeat=setInterval(()=>send('ping'),12000);
  function close(){if(closed)return;send('leave');closed=true;clearTimeout(timer);clearInterval(flush);clearInterval(heartbeat);if(ws)ws.close();id=null;globalThis.removeEventListener?.('pagehide',close);onStatus('closed')}
  addEventListener('pagehide',close);open();return {get id(){return id},sendPose(value){lastPose={...value}},sendItem(itemId,value){if(send('item',value,itemId))return true;pendingItem.set(itemId,{...value});return false},close};
}
