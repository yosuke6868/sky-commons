import test from 'node:test';
import assert from 'node:assert/strict';
import {cityDirections,compassHeading,MAJOR_CITIES} from './city-guide.mjs';
import {DEFAULT_MAP} from './maps.mjs';
import {STATIC_FILES} from './static-files.mjs';
test('compass follows east +X and north -Z, including wraparound',()=>{
  const expected=['北','北東','東','南東','南','南西','西','北西'];
  expected.forEach((cardinal,i)=>assert.deepEqual(compassHeading(-Math.PI*i/4),{degrees:i*45,cardinal}));
  assert.deepEqual(compassHeading(.001),{degrees:0,cardinal:'北'});
});
test('Osaka city beacons use initial shortest-route bearing and geographic distance',()=>{
  const cities=cityDirections(DEFAULT_MAP.site),byName=Object.fromEntries(cities.map(c=>[c.name,c]));
  assert.equal(cities.length,18);
  assert.equal(new Set(MAJOR_CITIES.map(c=>c[0])).size,cities.length);
  assert.ok(byName.東京.x>0&&byName.東京.z<0&&byName.東京.distanceKm>390&&byName.東京.distanceKm<430);
  assert.ok(byName.ソウル.x<0&&byName.ソウル.z<0);
  assert.ok(byName.シドニー.x>0&&byName.シドニー.z>0);
  assert.ok(byName.ニューヨーク.x>0&&byName.ニューヨーク.z<0,'short route heads northeast over the Pacific');
  assert.ok(byName.サンパウロ.distanceKm>17500);
  assert.ok(cities.every(c=>Math.abs(Math.hypot(c.x,c.z)-24900)<1e-8));
});
test('both city-guide modules are included in the browser distribution',()=>{
  assert.ok(STATIC_FILES.includes('city-guide.mjs'));
  assert.ok(STATIC_FILES.includes('city-guide-view.mjs'));
});
