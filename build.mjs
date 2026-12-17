import {mkdir,rm,cp} from 'node:fs/promises';
const root=new URL('./',import.meta.url);const dir=new URL('dist/',root);
await rm(dir,{recursive:true,force:true});await mkdir(dir,{recursive:true});
for(const name of ['index.html','style.css','main.mjs','controls.mjs','world.mjs'])await cp(new URL(name,root),new URL(name,dir));
await cp(new URL('network-worker.mjs',root),new URL('network.mjs',dir));
await mkdir(new URL('vendor/three/build/',dir),{recursive:true});
for(const name of ['three.module.js','three.core.js'])await cp(new URL('node_modules/three/build/'+name,root),new URL('vendor/three/build/'+name,dir));
console.log('Static assets ready: dist/');
