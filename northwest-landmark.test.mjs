import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createNorthwestLandmark,LANDMARK} from './northwest-landmark.mjs';
import {osakaLight} from './graphics.mjs';
import {readFileSync} from 'node:fs';
test('northwest landmark is world-anchored and initially hidden pending verified survey tile',()=>{
 const model=createNorthwestLandmark(osakaLight(new Date(),'day'));
 assert.equal(model.visible,false);assert.ok(model.position.x<-600&&model.position.z<-600);
 model.updateMatrixWorld(true);const bounds=new THREE.Box3().setFromObject(model);
 assert.ok(Math.abs(bounds.max.y-model.position.y-LANDMARK.height)<.01);
 const src=JSON.parse(readFileSync(new URL('./assets/osaka-mobile-tiles.json',import.meta.url)));
 const tile=src.root.children.find(t=>t.content.uri.includes(LANDMARK.sourceTile));
 assert.ok(tile);assert.ok(tile.boundingVolume.region[5]<LANDMARK.groundEllipsoid+LANDMARK.height-40);
});
