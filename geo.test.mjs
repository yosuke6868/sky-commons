import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SITE,earthToLocal,ecef,tileX,tileY,tileLat,tileLon} from './geo.mjs';
test('surveyed buildings and aerial tiles share true east/north and metre scale',()=>{
 const m=earthToLocal(),site=ecef(SITE.lat,SITE.lon,SITE.height).applyMatrix4(m);
 assert.ok(site.length()<1e-6);
 const north=ecef(SITE.lat+.01,SITE.lon,SITE.height).applyMatrix4(m),east=ecef(SITE.lat,SITE.lon+.01,SITE.height).applyMatrix4(m);
 assert.ok(north.z<-1100&&Math.abs(north.x)<1);assert.ok(east.x>900&&Math.abs(east.z)<1);
 assert.ok(Math.abs(tileLat(tileY(SITE.lat,13),13)-SITE.lat)<1e-9);assert.ok(Math.abs(tileLon(tileX(SITE.lon,13),13)-SITE.lon)<1e-9);
});
test('official Osaka manifest supplies all compass directions and Abeno',()=>{
 const data=JSON.parse(readFileSync(new URL('./assets/osaka-tiles.json',import.meta.url)));
 const children=data.root.children;assert.ok(children.length>=30);
 const urls=children.map(c=>c.content.uri);
 assert.ok(urls.every(u=>u.startsWith('https://assets.cms.plateau.reearth.io/')));
 for(const label of ['abeno-ku','tennoji-ku','chuo-ku','nishinari-ku','ikuno-ku','sumiyoshi-ku'])assert.ok(urls.some(u=>u.includes(label)));
});
