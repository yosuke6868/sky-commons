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
function deckMap({id,name,site,entryFloor,decks,region=null,profile=null}){
  const levels=Object.freeze(decks.map(d=>d.floor)),byFloor=Object.fromEntries(decks.map(d=>[d.floor,Object.freeze(d)]));
  const deck=floor=>byFloor[floor]||byFloor[entryFloor];
  const floorHeight=floor=>deck(floor).y;
  const viewForFloor=floor=>({yaw:deck(floor).yaw,pitch:deck(floor).pitch??-.10});
  function walkable(floor,x,z){
    if(!levels.includes(floor)||!Number.isFinite(x)||!Number.isFinite(z))return false;
    const d=deck(floor),a=Math.abs(x),b=Math.abs(z),w=d.width/2-.35,h=d.depth/2-.35;
    return d.shape==="round"?(a/w)**2+(b/h)**2<=1:a<=w&&b<=h&&(!d.chamfer||a+b<=w+h-d.chamfer);
  }
  return Object.freeze({id,name,site,entryFloor,levels,deck,region,profile,
    width:Math.max(...decks.map(d=>d.width)),depth:Math.max(...decks.map(d=>d.depth)),
    floorHeight,viewForFloor,walkable,isRoof:()=>false,label:floor=>deck(floor).label,
    spawnPose(floor=entryFloor){const d=deck(floor);return {x:d.spawn[0],z:d.spawn[1],y:d.y,yaw:d.yaw,floor:d.floor}}});
}
const tokyo=deckMap({id:'tokyo-tower',name:'東京タワー',site:TOKYO_SITE,entryFloor:150,decks:[
  {floor:150,label:'メインデッキ 150m',y:0,width:24,depth:24,chamfer:2.4,spawn:[-7,-6.5],yaw:1.06,pitch:-.04},
  {floor:250,label:'トップデッキ 250m',y:100,width:13,depth:13,chamfer:2.2,spawn:[-3.4,-3.1],yaw:1.06,pitch:-.04}
]});
const azabudai=deckMap({id:'azabudai',name:'麻布台ヒルズ',site:AZABUDAI_SITE,entryFloor:33,decks:[
  {floor:33,label:'33F',y:0,width:37,depth:26,chamfer:2,spawn:[10,6],yaw:-2.10,pitch:-.04},
  {floor:34,label:'34F',y:5,width:37,depth:26,chamfer:2,spawn:[10,6],yaw:-2.10,pitch:-.04}
]});
// Survey origins and nominal deck heights. The interior is an original
// virtual interpretation, not an operator's architectural plan.
export const REGION_SITES=Object.freeze({
  yokohama:Object.freeze({lat:35.45495,lon:139.63139,height:315,ground:42}),
  shinyokohama:Object.freeze({lat:35.5099852,lon:139.6195259,height:188,ground:46}),
  ikebukuro:Object.freeze({lat:35.729383,lon:139.718153,height:289,ground:65}),
  seoul:Object.freeze({lat:37.5125,lon:127.1025,height:524,ground:46})
});
const landmark=deckMap({id:'landmark-tower',name:'横浜ランドマークタワー',region:'yokohama',profile:'landmark',site:REGION_SITES.yokohama,entryFloor:69,decks:[
  {floor:69,label:'69F スカイガーデン',y:0,width:39,depth:39,chamfer:4,height:4.7,spawn:[9,-9],yaw:-1.04,pitch:-.09},
  {floor:70,label:'70F スカイラウンジ',y:5.4,width:36,depth:36,chamfer:4,height:4.5,spawn:[8,-8],yaw:-1.04,pitch:-.09}
]});
const prince=deckMap({id:'shinyokohama-prince',name:'新横浜プリンスホテル',region:'shinyokohama',profile:'hotel',site:REGION_SITES.shinyokohama,entryFloor:42,decks:[
  {floor:41,label:'41F ラウンジ',y:-4.7,width:31,depth:31,shape:'round',chamfer:0,height:4.2,spawn:[5,8],yaw:2.95,pitch:-.07},
  {floor:42,label:'42F トップ オブ ヨコハマ',y:0,width:31,depth:31,shape:'round',chamfer:0,height:4.2,spawn:[5,8],yaw:2.95,pitch:-.07}
]});
const sunshine=deckMap({id:'sunshine60',name:'池袋サンシャイン60',region:'ikebukuro',profile:'garden',site:REGION_SITES.ikebukuro,entryFloor:60,decks:[
  {floor:59,label:'59F ラウンジ',y:-4.5,width:42,depth:35,chamfer:3,height:4.1,spawn:[10,9],yaw:-2.10,pitch:-.08},
  {floor:60,label:'60F てんぼうパーク',y:0,width:42,depth:35,chamfer:3,height:4.4,spawn:[10,9],yaw:-2.10,pitch:-.08}
]});
const lotte=deckMap({id:'lotte-world-tower',name:'ロッテワールドタワー',region:'seoul',profile:'seoul',site:REGION_SITES.seoul,entryFloor:117,decks:[
  {floor:117,label:'117F SEOUL SKY',y:0,width:30,depth:30,shape:'round',height:4.6,spawn:[6,7],yaw:-2.1,pitch:-.12},
  {floor:123,label:'123F スカイラウンジ',y:24,width:24,depth:24,shape:'round',height:4.3,spawn:[5,6],yaw:-2.1,pitch:-.12}
]});
export const MAPS=Object.freeze([osaka,tokyo,lotte,azabudai,landmark,prince,sunshine]);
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
