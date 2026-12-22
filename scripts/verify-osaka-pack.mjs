// CI check for the actual build output, not generated fixture tiles.
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {validB3dm,entryCandidates} from './pack-osaka-entry.mjs';
const root='dist/assets/osaka-entry';
const manifests=await Promise.all(['near','mobile'].map(kind=>readFile('assets/osaka-'+kind+'-tiles.json','utf8').then(JSON.parse)));
const names=await readdir(root);
assert.equal(names.length,entryCandidates(manifests).length,'Every entry candidate should be available in a verification build');
let transfer=0,source=0;
for(const name of names){
  assert.match(name,/^[a-f0-9]{64}\.b3dm(?:\.gz)?$/);
  const packed=await readFile(join(root,name)),bytes=name.endsWith('.gz')?gunzipSync(packed,{maxOutputLength:24*1024*1024}):packed;
  assert.ok(validB3dm(bytes),name);transfer+=packed.length;source+=bytes.length;
}
assert.ok(transfer<source*.95,'Expected lossless transport savings');
console.log({tiles:names.length,sourceBytes:source,transferBytes:transfer});
