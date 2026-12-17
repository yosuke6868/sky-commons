import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {atlasUv,NIGHT_BUILDINGS_GLSL} from './night-city.mjs';
import {SITE,tileX,tileY} from './geo.mjs';

test('night radiance atlases contain the actual Harukas site at correctly nested Mercator coordinates',async()=>{
  const specs=JSON.parse(await readFile(new URL('./assets/osaka-night-atlas.json',import.meta.url)));
  assert.deepEqual(specs.map(s=>s.z),[12,14,16]);
  for(const spec of specs){
    const [u,v]=atlasUv(tileX(SITE.lon,18),tileY(SITE.lat,18),18,spec);
    assert.ok(u>.15&&u<.85&&v>.15&&v<.85);
    const tile=await readFile(new URL('./assets/osaka-night-'+spec.z+'.webp',import.meta.url));
    assert.equal(tile.toString('ascii',0,4),'RIFF');assert.equal(tile.toString('ascii',8,12),'WEBP');
    assert.deepEqual(atlasUv(spec.x,spec.y,spec.z,spec),[0,0]);
    assert.deepEqual(atlasUv(spec.x+spec.side,spec.y+spec.side,spec.z,spec),[1,1]);
  }
});
test('night facade radiance is independent of glTF emissive support and uses filtered apertures',()=>{
  assert.match(NIGHT_BUILDINGS_GLSL,/cross\(dFdx\(p\),dFdy\(p\)\)/);
  assert.match(NIGHT_BUILDINGS_GLSL,/pulseCoverage/);
  assert.doesNotMatch(NIGHT_BUILDINGS_GLSL,/totalEmissiveRadiance/);
});

test('cached night overview roots retain original PLATEAU child URLs and valid local binary geometry',async()=>{
  const map=JSON.parse(await readFile(new URL('./assets/night-overview/index.json',import.meta.url)));
  assert.equal(Object.keys(map).length,7);
  const skyline=JSON.parse(await readFile(new URL('./assets/night-overview/skyline.json',import.meta.url)));
  assert.equal(skyline.root.children.length,7);
  assert.ok(skyline.root.children.every(n=>n.geometricError===0&&!n.children&&n.content.uri.endsWith('.b3dm')));
  for(const [source,local] of Object.entries(map)){
    assert.match(source,/^https:\/\/assets\.cms\.plateau\.reearth\.io\//);
    const data=JSON.parse(await readFile(new URL('.'+local,import.meta.url)));
    const root=data.root,model=await readFile(new URL('.'+root.content.uri,import.meta.url));
    assert.equal(model.toString('ascii',0,4),'b3dm');assert.equal(model.readUInt32LE(8),model.length);
    const visit=n=>{assert.match(n.content.uri,/^https:\/\/assets\.cms\.plateau\.reearth\.io\//);for(const child of n.children||[])visit(child);};
    for(const child of root.children||[])visit(child);
  }
});
