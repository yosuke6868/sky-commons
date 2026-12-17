// Only playable, released maps belong here. The order is the tower-button cycle.
import {LEVELS,ENTRY_FLOOR,WIDTH,DEPTH,floorHeight,spawnPose,viewForFloor,walkable} from './layout.mjs';
const osaka=Object.freeze({
  id:'osaka',name:'大阪ハルカス',site:Object.freeze({lat:34.6462,lon:135.5135,height:350}),
  levels:LEVELS,entryFloor:ENTRY_FLOOR,width:WIDTH,depth:DEPTH,
  floorHeight,spawnPose,viewForFloor,walkable,label:floor=>floor===61?'屋上':floor+'F',isRoof:floor=>floor===61
});
// Geographic origins are approximate WGS84 ellipsoid heights; the levels
// retain the design's nominal above-ground viewing heights.
export const TOKYO_SITE=Object.freeze({lat:35.65861,lon:139.74556,height:208,ground:58});
export const AZABUDAI_SITE=Object.freeze({lat:35.660855,lon:139.740606,height:212,ground:62});
function deckMap({id,name,site,entryFloor,decks}){
  const levels=Object.freeze(decks.map(d=>d.floor)),byFloor=Object.fromEntries(decks.map(d=>[d.floor,Object.freeze(d)]));
  const deck=floor=>byFloor[floor]||byFloor[entryFloor];
  const floorHeight=floor=>deck(floor).y;
  const viewForFloor=floor=>({yaw:deck(floor).yaw,pitch:deck(floor).pitch??-.10});
  function walkable(floor,x,z){
    if(!levels.includes(floor)||!Number.isFinite(x)||!Number.isFinite(z))return false;
    const d=deck(floor),a=Math.abs(x),b=Math.abs(z),w=d.width/2-.35,h=d.depth/2-.35;
    return a<=w&&b<=h&&(!d.chamfer||a+b<=w+h-d.chamfer);
  }
  return Object.freeze({id,name,site,entryFloor,levels,deck,
    width:Math.max(...decks.map(d=>d.width)),depth:Math.max(...decks.map(d=>d.depth)),
    floorHeight,viewForFloor,walkable,isRoof:()=>false,label:floor=>deck(floor).label,
    spawnPose(floor=entryFloor){const d=deck(floor);return {x:d.spawn[0],z:d.spawn[1],y:d.y,yaw:d.yaw,floor:d.floor}}});
}
const tokyo=deckMap({id:'tokyo-tower',name:'東京タワー',site:TOKYO_SITE,entryFloor:150,decks:[
  {floor:150,label:'メインデッキ 150m',y:0,width:24,depth:24,chamfer:2.4,spawn:[-9.4,-8.5],yaw:1.06,pitch:-.20},
  {floor:250,label:'トップデッキ 250m',y:100,width:13,depth:13,chamfer:2.2,spawn:[-4.4,-3.9],yaw:1.06,pitch:-.28}
]});
const azabudai=deckMap({id:'azabudai',name:'麻布台ヒルズ',site:AZABUDAI_SITE,entryFloor:33,decks:[
  {floor:33,label:'33F',y:0,width:37,depth:26,chamfer:2,spawn:[15,9.5],yaw:-2.10,pitch:.03},
  {floor:34,label:'34F',y:5,width:37,depth:26,chamfer:2,spawn:[15,9.5],yaw:-2.10,pitch:.03}
]});
export const MAPS=Object.freeze([osaka,tokyo,azabudai]);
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
