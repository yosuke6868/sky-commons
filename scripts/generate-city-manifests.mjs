// Rebuild the local-detail manifests from the official PLATEAU dataset URLs
// already pinned in assets/osaka-tiles.json. No synthetic building coordinates.
import {readFile,writeFile} from 'node:fs/promises';
const base=JSON.parse(await readFile(new URL('../assets/osaka-tiles.json',import.meta.url)));
const names=['abeno-ku','tennoji-ku','naniwa-ku','nishinari-ku','ikuno-ku','higashisumiyoshi-ku','sumiyoshi-ku','chuo-ku'];
const highNames=[...names,'nishi-ku','taisho-ku','higashinari-ku','hirano-ku','kita-ku','fukushima-ku','joto-ku','suminoe-ku','minato-ku'];
const nearby=new Map();
await Promise.all(base.root.children.map(async district=>{
 const url=district.content.uri;
 if(!url.includes('/27100_')||!highNames.some(n=>url.includes('_'+n+'_')))return;
 const res=await fetch(url,{signal:AbortSignal.timeout(45000)});
 if(!res.ok)throw Error(url+' '+res.status);
 const {root}=await res.json();
 const validate=n=>{if(n.transform)throw Error('Unexpected local transform: '+url);if(n.children?.length){for(const c of n.children)validate(c)}else if(!n.content)throw Error('Missing leaf content: '+url)};
 if(root.refine!=='REPLACE')throw Error('Cannot flatten additive tiles: '+url);
 validate(root);
 const absolutize=n=>({...n,...(n.content?{content:{...n.content,uri:new URL(n.content.uri,url).href}}:{}),...(n.children?{children:n.children.map(absolutize)}:{})});
 nearby.set(url,absolutize(root));
}));
if(nearby.size!==highNames.length)throw Error('Missing nearby district');
const R=6378137,lat=34.6462*Math.PI/180,lon=135.5135*Math.PI/180;
function distance(node){const [w,s,e,n]=node.boundingVolume.region;return Math.hypot(Math.max(w-lon,lon-e,0)*R*Math.cos(lat),Math.max(s-lat,lat-n,0)*R);}
function split(node,r){return node.children?.length&&distance(node)<r?node.children.flatMap(c=>split(c,r)):[node]}
for(const [radius,suffix] of [[1800,'near'],[850,'mobile'],[3600,'high']]){
 const children=base.root.children.flatMap(d=>nearby.has(d.content.uri)&&(suffix==='high'||names.some(n=>d.content.uri.includes('_'+n+'_')))?split(nearby.get(d.content.uri),radius):[d]);
 const manifest={...base,root:{...base.root,children}};
 await writeFile(new URL('../assets/osaka-'+suffix+'-tiles.json',import.meta.url),JSON.stringify(manifest));
 console.log(suffix,children.length);
}
