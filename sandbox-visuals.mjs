import * as THREE from 'three';
import {PROPS} from './sandbox.mjs';
// Local, bounded visual dressings of authoritative state. No propagation,
// physical combustion, damage to people, or destruction of building elements.
export function createSandboxVisuals(scene,quality){
  const count=quality.name==='low'?5:9;
  const dummy=new THREE.Object3D(),color=new THREE.Color();
  const fragments=new THREE.InstancedMesh(new THREE.TetrahedronGeometry(.085),new THREE.MeshStandardMaterial({color:0xd7d7cc,roughness:.7}),PROPS.length*6);
  const billboardVertex=`
    varying vec2 vUv; varying float vPhase;
    void main(){
      vUv=uv;
      vec4 c=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
      vPhase=dot(instanceMatrix[3].xz,vec2(1.13,.83));
      vec2 scale=vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz));
      c.xy+=position.xy*scale;
      gl_Position=projectionMatrix*c;
    }`;
  const flameMat=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,toneMapped:false,
    uniforms:{uTime:{value:0}},vertexShader:billboardVertex,
    fragmentShader:`
      uniform float uTime;varying vec2 vUv;varying float vPhase;
      void main(){
        float y=vUv.y;float flicker=sin(y*9.-uTime*11.+vPhase*4.)*.13+sin(y*19.+uTime*7.+vPhase)*.045;
        float x=abs(vUv.x*2.-1.+flicker*y);
        float width=(.80*pow(max(0.,1.-y),.65)+.09);
        float edge=1.-smoothstep(width*.42,width,x);
        float a=edge*smoothstep(0.,.20,y)*(1.-smoothstep(.70,1.,y))*.64;
        vec3 c=mix(vec3(.86,.12,.018),vec3(1.,.74,.19),pow(max(0.,1.-y),2.5));
        c=mix(c,vec3(1.,.94,.67),pow(max(0.,1.-x/width),3.)*(1.-y)*.42);
        gl_FragColor=vec4(c,a);
      }`
  });
  const smokeMat=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,side:THREE.DoubleSide,toneMapped:false,
    uniforms:{uTime:{value:0}},vertexShader:billboardVertex,
    fragmentShader:`
      uniform float uTime;varying vec2 vUv;varying float vPhase;
      void main(){
        vec2 p=(vUv-.5)*2.;
        float wave=sin(p.x*7.+p.y*9.+vPhase-uTime*1.4)*.09+sin(p.x*13.-p.y*11.+uTime)*.05;
        float d=length(p)+wave;float a=(1.-smoothstep(.16,1.,d))*.16;
        gl_FragColor=vec4(.25,.27,.30,a);
      }`
  });
  const flames=new THREE.InstancedMesh(new THREE.PlaneGeometry(2,2),flameMat,4*count);
  const smoke=new THREE.InstancedMesh(new THREE.PlaneGeometry(2,2),smokeMat,4*count);
  for(const mesh of [fragments,flames,smoke]){mesh.frustumCulled=false;mesh.count=0;mesh.name='sandbox-'+(mesh===fragments?'fragments':mesh===flames?'flames':'smoke');scene.add(mesh)}
  function update(states,time){
    let n=0,f=0,m=0;flameMat.uniforms.uTime.value=time;smokeMat.uniforms.uTime.value=time;
    for(const [i,p] of PROPS.entries()){
      const s=states[p.id];if(!s)continue;
      if(s.broken){
        for(let j=0;j<6;j++){const a=j*2.399+i;dummy.position.set(s.x+Math.cos(a)*(.08+.026*j),s.y+.035,s.z+Math.sin(a)*(.08+.026*j));dummy.rotation.set(a,.3*j,j);dummy.scale.set(p.type==='stool'?1.7:1,.65,p.type==='stool'?1.6:.9);dummy.updateMatrix();fragments.setMatrixAt(n,dummy.matrix);fragments.setColorAt(n++,color.set(p.type==='stool'?0x967d62:0xe0ddd4))}
      }
      if(s.effect&&p.type==='orb'){
        for(let j=0;j<count;j++){
          const t=(time*.85+j/count)%1,a=j*2.399;
          dummy.position.set(s.x+Math.cos(a+time*3)*(.07+.1*t),s.y+.23+t*.28,s.z+Math.sin(a+time*3)*(.07+.1*t));dummy.rotation.set(0,0,Math.sin(a+time*5)*.22);dummy.scale.set(.095*(1-t*.6),.15*(1-t*.4),.095*(1-t*.6));dummy.updateMatrix();flames.setMatrixAt(f++,dummy.matrix);
          dummy.position.set(s.x+.13*Math.sin(a+time),s.y+.43+t*.48,s.z+.13*Math.cos(a+time));dummy.rotation.set(0,0,0);dummy.scale.setScalar(.075+t*.1);dummy.updateMatrix();smoke.setMatrixAt(m++,dummy.matrix);
        }
      }
    }
    fragments.count=n;flames.count=f;smoke.count=m;
    for(const obj of [fragments,flames,smoke])obj.instanceMatrix.needsUpdate=true;
    if(fragments.instanceColor)fragments.instanceColor.needsUpdate=true;

  }
  return {update};
}
