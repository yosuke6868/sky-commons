// Only playable, released maps belong here. The order is the tower-button cycle.
import {LEVELS,ENTRY_FLOOR,WIDTH,DEPTH,floorHeight,spawnPose,viewForFloor,walkable} from './layout.mjs';
const osaka=Object.freeze({
  id:'osaka',name:'大阪ハルカス',site:Object.freeze({lat:34.6462,lon:135.5135,height:350}),
  levels:LEVELS,entryFloor:ENTRY_FLOOR,width:WIDTH,depth:DEPTH,
  floorHeight,spawnPose,viewForFloor,walkable,label:floor=>floor===61?'屋上':floor+'F',isRoof:floor=>floor===61
});
export const MAPS=Object.freeze([osaka]);
export const DEFAULT_MAP=MAPS[0];
export const getMap=id=>MAPS.find(m=>m.id===id);
export const resolveMap=id=>getMap(id)||DEFAULT_MAP;
export const nextMap=id=>MAPS[(MAPS.findIndex(m=>m.id===id)+1)%MAPS.length];
export function initialMap(params,storage){
  const explicit=getMap(params.get('map'));
  if(explicit)return explicit;
  try{return resolveMap(storage?.getItem('commons-map'))}catch{return DEFAULT_MAP}
}
export function rememberMap(id,storage){if(getMap(id))try{storage?.setItem('commons-map',id)}catch{}}
