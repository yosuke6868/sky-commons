import {createRoom} from './room.mjs';
import {getMap} from './maps.mjs';

export function createSocketRoom({room=createRoom(),now=Date.now}={}){
  const sockets=new Map();
  const send=(socket,type,value)=>{try{socket.send(JSON.stringify({type,value}));return true}catch{return false}};
  function disconnect(socket){const session=sockets.get(socket);if(!session)return;sockets.delete(socket);room.leave(session.id);}
  room.subscribe(()=>{for(const [socket,session] of sockets)if(!send(socket,'snapshot',room.snapshotFor(session.id)))queueMicrotask(()=>disconnect(socket))});
  function attach(socket,mapId){
    const id=room.join(mapId);sockets.set(socket,{id,last:now()});
    socket.addEventListener('message',event=>{
      const session=sockets.get(socket);if(!session||typeof event.data!=='string'||event.data.length>8192)return;
      let message;try{message=JSON.parse(event.data)}catch{return}if(!message||typeof message!=='object')return;
      session.last=now();
      switch(message.type){case 'action':send(socket,'actionResult',{requestId:message.value?.requestId,ok:false});break;case 'leave':disconnect(socket);try{socket.close(1000,'left')}catch{}break;default:room.update(id,message.type,message.value)}
    });
    socket.addEventListener('close',()=>disconnect(socket));socket.addEventListener('error',()=>disconnect(socket));
    send(socket,'welcome',{id});send(socket,'snapshot',room.snapshotFor(id));
  }
  function sweep(){for(const [socket,session] of sockets)if(now()-session.last>60000){disconnect(socket);try{socket.close(1000,'expired')}catch{}}}
  return {attach,sweep,snapshot:room.snapshot,get count(){return sockets.size}};
}

export class SkyRoom {
  constructor(){this.bridge=createSocketRoom();this.timer=null}
  async fetch(request){
    if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return new Response('WebSocket required',{status:426});
    if(this.bridge.count>=30)return new Response('Room full',{status:503});
    const pair=new WebSocketPair();const [client,server]=Object.values(pair);server.accept();this.bridge.attach(server,new URL(request.url).searchParams.get('map'));
    const stopIfEmpty=()=>{if(!this.bridge.count&&this.timer){clearInterval(this.timer);this.timer=null}};
    server.addEventListener('close',stopIfEmpty);server.addEventListener('error',stopIfEmpty);
    if(!this.timer){this.timer=setInterval(()=>{this.bridge.sweep();stopIfEmpty()},5000)}
    return new Response(null,{status:101,webSocket:client});
  }
}

export default {async fetch(request,env){
  const url=new URL(request.url);
  if(url.pathname==='/api/socket'||url.pathname==='/api/check'){
    const check=url.pathname==='/api/check',origin=request.headers.get('Origin');
    const reply=(message,status)=>new Response(message,{status,headers:{'Cache-Control':'no-store'}});
    if((!check||origin)&&origin!==url.origin)return reply('Forbidden origin',403);
    if(check)return reply('OK',200);
    // Do not forward arbitrary query parameters to room state.
    const target=new URL(request.url),map=getMap(target.searchParams.get('map'));target.search='';if(map&&map.id!=='osaka')target.searchParams.set('map',map.id);
    return env.ROOM.get(env.ROOM.idFromName('commons')).fetch(new Request(target,request));
  }
  if(url.pathname==='/api/events'||url.pathname==='/api/update')return new Response('Not found',{status:404});
  return env.ASSETS.fetch(request);
}};
