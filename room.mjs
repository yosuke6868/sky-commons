import {randomUUID} from 'node:crypto';
import {validCell} from './presence.mjs';

import {validFloor,floorHeight,spawnPose,WIDTH,DEPTH} from './layout.mjs';
const finite=(n,min,max)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
export function validPose(v){
  return !!v&&validFloor(v.floor)&&finite(v.x,-WIDTH/2,WIDTH/2)&&finite(v.z,-DEPTH/2,DEPTH/2)&&
    finite(v.y,floorHeight(v.floor)-.1,floorHeight(v.floor)+.1)&&finite(v.yaw,-10000,10000);
}
export function createRoom({now=Date.now,makeId=randomUUID,ttlMs=60000}={}){
  const clients=new Map(),listeners=new Set();
  function snapshot(){
    // Empty legacy field prevents cached older clients from crashing during rollout.
    // The room stores no mutable objects or item actions.
    const cells=new Map();
    for(const {cell,number} of [...clients.values()].sort((a,b)=>a.number-b.number)){
      if(!cell)continue;
      const key=cell.latCell+':'+cell.lonCell;
      if(!cells.has(key))cells.set(key,{...cell,names:[]});
      cells.get(key).names.push('player'+number);
    }
    return {players:[...clients.values()].map(({id,number,pose})=>({id,name:'player'+number,...pose})),items:{},count:clients.size,locationCells:[...cells.values()]};
  }
  function publish(){const s=snapshot();for(const listener of listeners)listener(s)}
  function join(){
    const used=new Set([...clients.values()].map(client=>client.number));let number=1;while(used.has(number))number++;
    const id=makeId();clients.set(id,{id,number,seen:now(),pose:spawnPose()});publish();return id;
  }
  function leave(id){if(!clients.delete(id))return false;publish();return true}
  function touch(id){const client=clients.get(id);if(!client)return false;client.seen=now();return true}
  function pose(id,value){
    if(!validPose(value)||!touch(id))return false;
    const {x,y,z,yaw,floor}=value;clients.get(id).pose={x,y,z,yaw,floor};publish();return true;
  }
  function location(id,value){
    if(value!==null&&!validCell(value)||!touch(id))return false;
    const c=clients.get(id),cell=value===null?null:{latCell:value.latCell,lonCell:value.lonCell};
    if((c.cell??null)===cell||(c.cell&&cell&&c.cell.latCell===cell.latCell&&c.cell.lonCell===cell.lonCell))return true;c.cell=cell;publish();return true;
  }
  function sweep(){
    const cutoff=now()-ttlMs,expired=[];
    for(const [id,client] of clients)if(client.seen<=cutoff){clients.delete(id);expired.push(id)}
    if(expired.length)publish();
    return expired;
  }
  function update(id,type,value){
    switch(type){
      case 'pose':return pose(id,value);
      case 'location':return location(id,value);
      case 'ping':return touch(id);
      case 'leave':return leave(id);
      default:return false;
    }
  }
  function subscribe(listener){listeners.add(listener);return()=>listeners.delete(listener)}
  return {join,leave,touch,pose,location,update,sweep,snapshot,subscribe};
}
