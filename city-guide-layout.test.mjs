import test from 'node:test';
import assert from 'node:assert/strict';
import {guidePixels,placeGuideLabels,guideHintArrow} from './city-guide-layout.mjs';

test('projection clips offscreen and behind while retaining the exact cutoff',()=>{
  assert.deepEqual(guidePixels({x:0,y:0,z:1},390,844),{x:195,y:422});
  assert.notEqual(guidePixels({x:.97,y:-.83,z:-1},390,844),null);
  for(const p of [{x:.971,y:0,z:0},{x:0,y:.831,z:0},{x:0,y:0,z:-1.001},{x:0,y:0,z:1.001}])
    assert.equal(guidePixels(p,390,844),null);
});

const label=(marker,x,y,player=false,half=36,height=20)=>({marker,player,x,y,half,height});
test('city labels take priority and a shared cell still fits below a crowded bearing',()=>{
  const labels=[label('shared',195,300,true),label('Tokyo',195,300),label('Yokohama',195,300),label('Nagoya',195,300)];
  const result=placeGuideLabels(labels,390,844);
  assert.equal(result.cityVisible,true);
  assert.deepEqual(result.placed.map(x=>[x.marker,x.bottom]),[['Tokyo',300],['Yokohama',275],['Nagoya',250],['shared',325]]);
  assert.equal(labels[0].marker,'shared','the input order is unchanged');
});

test('player-only label does not hide city cue and never clips top or horizontal edge',()=>{
  const result=placeGuideLabels([label('edge',20,340,true),label('tall',195,108,true,40,150),label('shared',195,320,true)],390,650);
  assert.equal(result.cityVisible,false);
  assert.deepEqual(result.placed.map(x=>x.marker),['shared']);
});

test('hint uses all four directions and portrait FOV threshold',()=>{
  const camera={pitch:0,fov:62,aspect:390/844};
  const arrow=(delta,elevation)=>guideHintArrow({...camera,delta,elevation});
  assert.equal(arrow(.02,.55),'↑');assert.equal(arrow(-.02,-.55),'↓');
  assert.equal(arrow(-.5,.55),'←');assert.equal(arrow(.5,.55),'→');
  assert.equal(arrow(.02,.1),'→');assert.equal(arrow(.3,.55),'→');
});
