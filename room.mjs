import {randomUUID} from 'node:crypto';
import {validCell} from './presence.mjs';

import {getMap,DEFAULT_MAP,resolveMap,MAPS} from './maps.mjs';
const finite=(n,min,max)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
export function validPose(v,map=DEFAULT_MAP){
  return !!v&&map.levels.includes(v.floor)&&finite(v.x,-map.width/2,map.width/2)&&finite(v.z,-map.depth/2,map.depth/2)&&
    finite(v.y,map.floorHeight(v.floor)-.1,map.floorHeight(v.floor)+.1)&&finite(v.yaw,-10000,10000)&&
    (map.id===DEFAULT_MAP.id||map.walkable(v.floor,v.x,v.z));
}
export function createRoom({now=Date.now,makeId=randomUUID,ttlMs=60000}={}){
  const clients=new Map(),listeners=new Set();
  function snapshot(mapId){
    // Empty legacy field prevents cached older clients from crashing during rollout.
    // The room stores no mutable objects or item actions.
    const cells=new Map();
    for(const {cell,number} of [...clients.values()].sort((a,b)=>a.number-b.number)){
      if(!cell)continue;
      const key=cell.latCell+':'+cell.lonCell;
      if(!cells.has(key))cells.set(key,{...cell,names:[]});
      cells.get(key).names.push('player'+number);
    }
    const players=[...clients.values()].filter(c=>!mapId||c.mapId===mapId).map(({id,number,pose})=>({id,name:'player'+number,...pose}));
    return {players,items:{},count:players.length,locationCells:[...cells.values()],...(mapId?{mapId,total:clients.size,mapCounts:Object.fromEntries(MAPS.map(m=>[m.id,[...clients.values()].filter(c=>c.mapId===m.id).length]))}:{})};
  }
  function publish(){const s=snapshot();for(const listener of listeners)listener(s)}
  function join(mapId=DEFAULT_MAP.id){
    const map=resolveMap(mapId);
    const used=new Set([...clients.values()].map(client=>client.number));let number=1;while(used.has(number))number++;
    const id=makeId();clients.set(id,{id,number,seen:now(),mapId:map.id,pose:map.spawnPose(map.entryFloor)});publish();return id;
  }
  function leave(id){if(!clients.delete(id))return false;publish();return true}
  function touch(id){const client=clients.get(id);if(!client)return false;client.seen=now();return true}
  function pose(id,value){
    const client=clients.get(id),map=client&&getMap(value?.mapId??client.mapId);
    if(!map||!validPose(value,map)||!touch(id))return false;
    const {x,y,z,yaw,floor}=value;client.mapId=map.id;client.pose={x,y,z,yaw,floor};publish();return true;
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
  return {join,leave,touch,pose,location,update,sweep,snapshot,snapshotFor:id=>snapshot(clients.get(id)?.mapId??DEFAULT_MAP.id),subscribe};
}
