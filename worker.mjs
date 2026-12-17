import {createRoom} from './room.mjs';

export function createSocketRoom({room=createRoom({legacyItems:false}),now=Date.now}={}){
  const sockets=new Map();
  const send=(socket,type,value)=>{try{socket.send(JSON.stringify({type,value}));return true}catch{return false}};
  function disconnect(socket){const session=sockets.get(socket);if(!session)return;sockets.delete(socket);room.leave(session.id);}
  room.subscribe(snapshot=>{for(const socket of sockets.keys())if(!send(socket,'snapshot',snapshot))queueMicrotask(()=>disconnect(socket))});
  function attach(socket){
    const id=room.join();sockets.set(socket,{id,last:now()});
    socket.addEventListener('message',event=>{
      const session=sockets.get(socket);if(!session||typeof event.data!=='string'||event.data.length>8192)return;
      let message;try{message=JSON.parse(event.data)}catch{return}if(!message||typeof message!=='object')return;
      session.last=now();
      switch(message.type){case 'pose':room.pose(id,message.value);break;case 'item':room.item(id,message.itemId,message.value);break;case 'action':{const ok=room.action(id,message.value);send(socket,'actionResult',{requestId:message.value?.requestId,ok});break;}case 'ping':room.touch(id);break;case 'leave':disconnect(socket);try{socket.close(1000,'left')}catch{}break}
    });
    socket.addEventListener('close',()=>disconnect(socket));socket.addEventListener('error',()=>disconnect(socket));
    send(socket,'welcome',{id});send(socket,'snapshot',room.snapshot());
  }
  function sweep(){for(const [socket,session] of sockets)if(now()-session.last>60000){disconnect(socket);try{socket.close(1000,'expired')}catch{}}}
  return {attach,sweep,step:room.step,snapshot:room.snapshot,get count(){return sockets.size}};
}

export class SkyRoom {
  constructor(){this.bridge=createSocketRoom();this.timer=null;this.physicsTimer=null}
  async fetch(request){
    if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return new Response('WebSocket required',{status:426});
    if(this.bridge.count>=30)return new Response('Room full',{status:503});
    const pair=new WebSocketPair();const [client,server]=Object.values(pair);server.accept();this.bridge.attach(server);
    const stopIfEmpty=()=>{if(!this.bridge.count&&this.timer){clearInterval(this.timer);clearInterval(this.physicsTimer);this.timer=null;this.physicsTimer=null}};
    server.addEventListener('close',stopIfEmpty);server.addEventListener('error',stopIfEmpty);
    if(!this.timer){this.timer=setInterval(()=>{this.bridge.sweep();stopIfEmpty()},5000);this.physicsTimer=setInterval(()=>this.bridge.step(.05),50)}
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
    const target=new URL(request.url);target.search='';
    return env.ROOM.get(env.ROOM.idFromName('commons')).fetch(new Request(target,request));
  }
  if(url.pathname==='/api/events'||url.pathname==='/api/update')return new Response('Not found',{status:404});
  return env.ASSETS.fetch(request);
}};
