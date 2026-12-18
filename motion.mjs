// Existing player gait only: no first-person hands or item/seat actions.
const rigs=new WeakMap();
const smooth=(a,b,dt)=>a+(b-a)*(1-Math.exp(-Math.max(dt,0)*14));
export function animatePerson(person,speed=0,dt=.016){
  let r=rigs.get(person);
  if(!r){r={phase:0,walk:0,joints:Object.fromEntries(['armL','armR','elbowL','elbowR','legL','legR','kneeL','kneeR'].map(n=>[n,person.getObjectByName(n)]))};rigs.set(person,r)}
  r.phase=(r.phase+dt*Math.max(0,Math.min(speed,4))*3.1)%(Math.PI*2);
  r.walk=smooth(r.walk,Math.max(0,Math.min(speed/2.2,1)),dt);
  const s=Math.sin(r.phase)*r.walk;
  const swingL=Math.max(0,-Math.sin(r.phase+.35))*r.walk,swingR=Math.max(0,Math.sin(r.phase+.35))*r.walk;
  const targets={armL:-s*.58,armR:s*.58,elbowL:-.10-.16*Math.max(0,s),elbowR:-.10-.16*Math.max(0,-s),legL:s*.57,legR:-s*.57,kneeL:swingL*.65,kneeR:swingR*.65};
  for(const [n,v] of Object.entries(targets))if(r.joints[n])r.joints[n].rotation.x=smooth(r.joints[n].rotation.x,v,dt);
  return (1-Math.cos(r.phase*2))*.011*r.walk;
}
