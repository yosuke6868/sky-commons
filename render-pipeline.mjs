import * as THREE from 'three';
import {floorHeight,ENTRY_FLOOR} from './layout.mjs';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {ShaderPass} from 'three/addons/postprocessing/ShaderPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';

// Single depth-buffer AO pass: no second city geometry render, no AO on the distant
// skyline, and transparent glazing does not write depth or occlude the scene.
class InteriorOcclusion extends ShaderPass {
  constructor(camera,quality){
    super({
      uniforms:{tDiffuse:{value:null},tDepth:{value:null},resolution:{value:new THREE.Vector2(1,1)},inverseProjection:{value:new THREE.Matrix4()},strength:{value:quality.name==='high'?.58:.42}},
      vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:`uniform sampler2D tDiffuse,tDepth;uniform vec2 resolution;uniform mat4 inverseProjection;uniform float strength;
      varying vec2 vUv;
      vec3 positionAt(vec2 uv){float depth=texture2D(tDepth,uv).r;vec4 v=inverseProjection*vec4(uv*2.-1.,depth*2.-1.,1.);return v.xyz/v.w;}
      void main(){vec4 color=texture2D(tDiffuse,vUv);vec3 p=positionAt(vUv);float dist=-p.z;
        if(dist>35.||dist<.1){gl_FragColor=color;return;}
        vec2 pixel=1./resolution;
        vec3 dx=positionAt(vUv+vec2(pixel.x,0.))-p,dx2=p-positionAt(vUv-vec2(pixel.x,0.));
        vec3 dy=positionAt(vUv+vec2(0.,pixel.y))-p,dy2=p-positionAt(vUv-vec2(0.,pixel.y));
        vec3 N=normalize(cross(abs(dx.z)<abs(dx2.z)?dx:dx2,abs(dy.z)<abs(dy2.z)?dy:dy2));if(N.z<0.)N=-N;
        float radius=clamp(.32*resolution.y/(max(dist,.5)*1.22),3.,30.);float ao=0.;
        for(int i=0;i<12;i++){float f=float(i);float angle=f*2.399963;vec2 delta=vec2(cos(angle),sin(angle))*sqrt((f+.5)/12.)*radius*pixel;
          vec2 uv=vUv+delta;if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))continue;
          vec3 d=positionAt(uv)-p;float len=length(d);
          if(len>.025&&len<1.1)ao+=max(0.,dot(N,d/len)-.09)*(1.-smoothstep(.1,1.1,len));
        }
        gl_FragColor=vec4(color.rgb*(1.-clamp(ao/12.*strength*2.2,0.,.50)),color.a);
      }`
    });
    this.camera=camera;
  }
  setSize(w,h){this.uniforms.resolution.value.set(w,h)}
  render(renderer,writeBuffer,readBuffer,dt,maskActive){
    this.uniforms.tDepth.value=readBuffer.depthTexture;
    this.uniforms.inverseProjection.value.copy(this.camera.projectionMatrixInverse);
    super.render(renderer,writeBuffer,readBuffer,dt,maskActive);
  }
}
export function createRenderPipeline(renderer,scene,camera,quality,light){
  // Mobile keeps the forward path, avoiding offscreen HDR buffers.
  if(quality.name==='low'||!renderer.extensions.has('EXT_color_buffer_float'))return {
    resize(w,h){renderer.setSize(w,h,false)},render(){renderer.render(scene,camera)},dispose(){}
  };
  const target=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,depthTexture:new THREE.DepthTexture(1,1,THREE.UnsignedIntType),samples:quality.name==='high'?4:0});
  const composer=new EffectComposer(renderer,target);
  composer.addPass(new RenderPass(scene,camera));
  composer.addPass(new InteriorOcclusion(camera,quality));
  const bloom=quality.name==='high'?new UnrealBloomPass(new THREE.Vector2(1,1),.18+.18*light.night,.35,1.30):null;if(bloom)composer.addPass(bloom);
  composer.addPass(new OutputPass());
  return {setPixelRatio(ratio){composer.setPixelRatio(ratio)},resize(w,h){renderer.setSize(w,h,false);composer.setSize(w,h)},render(dt){if(bloom)bloom.strength=.18+.18*light.night;composer.render(dt)},dispose(){for(const pass of composer.passes)pass.dispose?.();composer.dispose()}};
}

// One cached local reflection probe per occupied floor, only on the high tier.
// Captures actual architecture, sky and lighting instead of a generic showroom.
export function createReflectionProbes(renderer,scene,quality,world=null){
  if(quality.name!=='high'||!renderer.extensions.has('EXT_color_buffer_float'))return {select(){},update(){},invalidate(){}};
  const fallback=scene.environment,cache=new Map();
  const target=new THREE.WebGLCubeRenderTarget(256,{type:THREE.HalfFloatType});
  const cube=new THREE.CubeCamera(.12,32000,target),pmrem=new THREE.PMREMGenerator(renderer);
  let level=ENTRY_FLOOR,neededAt=performance.now()+120;
  return {
    dispose(){for(const entry of cache.values())if(entry.texture!==fallback)entry.dispose?.();cache.clear();target.dispose();pmrem.dispose()},
    invalidate(){for(const entry of cache.values())if(entry.texture!==fallback)entry.dispose?.();cache.clear();scene.environment=fallback;neededAt=performance.now()+650;},
    select(floor){level=floor;scene.environment=cache.get(floor)?.texture||fallback;neededAt=performance.now()+120;},
    update(now,prepare=false){
      if((world?world.isRoof(level):level===61)||cache.has(level)||(!prepare&&now<neededAt))return;
      const hidden=scene.children.filter(o=>o.name.startsWith('PLATEAU ')||o.name.startsWith('GSI ')||o.name.startsWith('Regional ')||o.name==='Osaka metro night radiance');
      const visibility=hidden.map(o=>o.visible),shadows=renderer.shadowMap.enabled;
      try{
        hidden.forEach(o=>o.visible=false);renderer.shadowMap.enabled=false;scene.environment=fallback;
        const p=world?.spawnPose(level);cube.position.set(p?.x??-10,(p?.y??floorHeight(level))+2.15,p?.z??-8.2);cube.update(renderer,scene);
        const probe=pmrem.fromCubemap(target.texture);cache.set(level,probe);scene.environment=probe.texture;
        return true;
      }catch(error){console.warn('Local reflection probe unavailable',error);cache.set(level,{texture:fallback});scene.environment=fallback;}
      finally{hidden.forEach((o,i)=>o.visible=visibility[i]);renderer.shadowMap.enabled=shadows;renderer.shadowMap.needsUpdate=true;}
    }
  };
}

// Upload buffers and sample materials around the spawn, one heading per RAF.
// A separate camera keeps these draws out of the entry-camera readiness counts.
export function createEntryPass(renderer,scene,camera){
  const view=new THREE.PerspectiveCamera(110,1,camera.near,camera.far);
  const gl=renderer.getContext();
  let target,heading=0,revision=-1,fence=null;
  function reset(){
    if(fence)gl.deleteSync(fence);
    fence=null;heading=0;target?.dispose();target=null;
  }
  return {
    reset,
    prepare(version){
      if(version!==revision){reset();revision=version}
      if(heading===4)return true;
      target??=new THREE.WebGLRenderTarget(96,96);
      const previous=renderer.getRenderTarget();
      view.position.copy(camera.position);
      view.rotation.set(-.42,heading*Math.PI/2,0,'YXZ');
      try{
        renderer.setRenderTarget(target);
        renderer.render(scene,view);
      }finally{renderer.setRenderTarget(previous)}
      if(++heading===4){target.dispose();target=null}
      return false;
    },
    submit(){
      if(fence)gl.deleteSync(fence);
      fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
      if(!fence)throw Error('Unable to confirm initial GPU work');
      gl.flush();
    },
    get submitted(){return !!fence},
    complete(){
      const result=gl.clientWaitSync(fence,0,0);
      if(result===gl.WAIT_FAILED)throw Error('Initial GPU work failed');
      return result===gl.CONDITION_SATISFIED||result===gl.ALREADY_SIGNALED;
    }
  };
}
