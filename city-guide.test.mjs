import test from 'node:test';
import assert from 'node:assert/strict';
import {cityDirections,towerCityDirections,compassHeading,DOMESTIC_CITIES,KOREAN_CITIES,MAJOR_CITIES} from './city-guide.mjs';
import {DEFAULT_MAP,MAPS} from './maps.mjs';
import {STATIC_FILES} from './static-files.mjs';
test('compass follows east +X and north -Z, including wraparound',()=>{
  const expected=['北','北東','東','南東','南','南西','西','北西'];
  expected.forEach((cardinal,i)=>assert.deepEqual(compassHeading(-Math.PI*i/4),{degrees:i*45,cardinal}));
  assert.deepEqual(compassHeading(.001),{degrees:0,cardinal:'北'});
});
test('Osaka city beacons use initial shortest-route bearing and geographic distance',()=>{
  const cities=cityDirections(DEFAULT_MAP.site),byName=Object.fromEntries(cities.map(c=>[c.name,c]));
  assert.equal(cities.length,27);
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

test('all seven towers have city directions calculated from their own site',()=>{
  const catalogs=MAPS.map(map=>[map,cityDirections(map.site)]);
  assert.equal(catalogs.length,7);
  const osakaDistances=catalogs.map(([,cities])=>cities.find(city=>city.name==='大阪')?.distanceKm);
  assert.ok(osakaDistances[0]>4&&osakaDistances[0]<6);
  assert.ok(osakaDistances.slice(1).every(distance=>distance>380));
  assert.equal(new Set(osakaDistances.slice(1)).size,6);
  for(const [map,cities] of catalogs){
    assert.equal(cities.length,27,map.name);
    assert.ok(cities.every(city=>Number.isFinite(city.bearing)&&city.distanceKm>0),map.name);
  }
  const catalogue=id=>catalogs.find(([m])=>m.id===id)[1];
  assert.ok(catalogue('tokyo-tower').find(city=>city.name==='東京').distanceKm<4);
  assert.ok(catalogue('lotte-world-tower').find(city=>city.name==='ソウル').distanceKm<15);
  assert.ok(catalogue('landmark-tower').some(city=>city.name==='東京'));
});

test('domestic and overseas points carry separate render categories at every tower',()=>{
  assert.deepEqual(DOMESTIC_CITIES.map(c=>c[0]),['東京','大阪','札幌','福岡','那覇','金沢','名古屋','広島','横浜','仙台']);
  for(const map of MAPS){
    const cities=cityDirections(map.site);
    assert.equal(cities.find(city=>city.name==='札幌').region,'domestic');
    assert.equal(cities.find(city=>city.name==='ロンドン').region,'overseas');
    assert.ok(cities.every(c=>c.region==='domestic'||c.region==='overseas'));
  }
});

test('each requested home city is omitted only on its own towers',()=>{
  const omit={
    osaka:'大阪','tokyo-tower':'東京',azabudai:'東京',sunshine60:'東京',
    'lotte-world-tower':'ソウル',
    'landmark-tower':'横浜','shinyokohama-prince':'横浜',
  };
  for(const map of MAPS){
    const all=cityDirections(map.site);
    const visible=towerCityDirections(map);
    assert.deepEqual(visible.filter(city=>city.region!=='korea'),all.filter(city=>city.name!==omit[map.id]),map.id);
    assert.equal(visible.length,map.id==='lotte-world-tower'?31:26,map.id);
    for(const city of ['大阪','東京','横浜','ソウル'])assert.equal(visible.some(c=>c.name===city),city!==omit[map.id],map.id+': '+city);
  }
});

test('the Seoul tower alone presents the five Korean regional markers',()=>{
  const names=['釜山','大邱','大田','光州','済州（チェジュ）'];
  assert.deepEqual(KOREAN_CITIES.map(city=>city[0]),names);
  for(const map of MAPS){
    const cities=towerCityDirections(map);
    const local=cities.filter(city=>city.region==='korea');
    const seoul=map.id==='lotte-world-tower';
    assert.deepEqual(local.map(city=>city.name),seoul?names:[],map.id);
    assert.ok(local.every(city=>Number.isFinite(city.bearing)&&city.distanceKm>100&&city.distanceKm<500));
    assert.equal(cities.find(city=>city.name==='札幌')?.region,'domestic',map.id);
    assert.equal(cities.find(city=>city.name==='北京')?.region,'overseas',map.id);
  }
});

test('an empty portrait direction has a correct turn hint and wrap-around keeps the turn short',async()=>{
 const {nearestCityInHeading,towerCityDirections}=await import('./city-guide.mjs');
 const p=towerCityDirections(DEFAULT_MAP);
 const hint=nearestCityInHeading(p,-126*Math.PI/180);
 assert.equal(hint.city.name,'シドニー');
 assert.ok(hint.delta>0&&hint.delta<Math.PI/3);
 const wrap=nearestCityInHeading([{name:'near east of north',bearing:3*Math.PI/180},{name:'far',bearing:Math.PI}],-357*Math.PI/180);
 assert.equal(wrap.city.name,'near east of north');
 assert.ok(Math.abs(wrap.delta-6*Math.PI/180)<1e-10);
});
