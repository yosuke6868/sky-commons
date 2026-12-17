// Shared virtual-object registry and game-only physics. No real-world fire model.
const floorY=f=>(f-58)*5;
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const props=[];
for(const [i,x] of [-11.6,-8.8,8.8,11.6].entries())props.push({id:'cup-cafe-'+i,type:'cup',floor:58,x:x+.18,y:.8,z:8.18,r:.15});
for(const [i,x] of [-11.8,11.8].entries())props.push({id:'cup-lounge-'+i,type:'cup',floor:59,x:x+.18,y:5.8,z:7.58,r:.15});
// Coffee comes from actual seating tables or the café counter, never a throw-only display.
props.push({id:'cup-observatory-0',type:'cup',floor:60,x:-8.24,y:10.8,z:-9.45,r:.15});
for(let i=0;i<16;i++)props.push({id:'cup-order-'+i,type:'cup',floor:58,x:9.7,y:1.25,z:-9.4,r:.15,order:true});
export const PROPS=Object.freeze(props.map(Object.freeze));
export const PROP_BY_ID=new Map(PROPS.map(p=>[p.id,p]));
export const GESTURES=new Set(['idle','walk','turn','sit','stand','reach','hold','release','throw','drink','effect']);
export function initialProp(p){return {x:p.x,y:p.y,z:p.z,floor:p.floor,yaw:0,roll:0,broken:false,owner:null,moving:false,effect:false,inactive:!!p.order,drunk:false,revision:0}}
const validPitch=p=>Number.isFinite(p)?clamp(p,-1.25,1.25):0;
export function handPose(pose){
  const a=pose.yaw,b=validPitch(pose.pitch),dist=.83;
  return {x:pose.x-Math.sin(a)*dist+Math.cos(a)*.13,y:floorY(pose.floor)+ (pose.seated? .92:1.30)+Math.sin(b)*.62,z:pose.z-Math.cos(a)*dist-Math.sin(a)*.13};
}
function inBounds(p,r){return Math.abs(p.x)<=15.6-r&&Math.abs(p.z)<=12.6-r&&(p.floor===58||Math.abs(p.x)>=7.1+r||Math.abs(p.z)>=5.1+r)}
function keepInside(p,prev,r){
  const x=clamp(p.x,-15.6+r,15.6-r),z=clamp(p.z,-12.6+r,12.6-r);
  if(x!==p.x)p.vx*=-.45;if(z!==p.z)p.vz*=-.45;p.x=x;p.z=z;
  if(!inBounds(p,r)){p.x=prev.x;p.z=prev.z;p.vx*=-.4;p.vz*=-.4}
}
function support(p){
  let y=floorY(p.floor)+.025;
  for(const q of PROPS){
    if(q.floor!==p.floor||q.order)continue;
    // Small movable props rest on their virtual display/table surface.
    if(Math.hypot(p.x-q.x,p.z-q.z)<(q.type==='cup'?.48:.27)&&p.y>=q.y-.20)y=Math.max(y,q.y);
  }
  return y;
}
export function createSandbox({now=Date.now}={}){
  const items=new Map(),held=new Map(),lastAct=new Map();
  const read=id=>items.get(id)||initialProp(PROP_BY_ID.get(id));
  const store=(id,s)=>{items.set(id,s);return s};
  function updateHeld(id,pose){
    const key=held.get(id);if(!key)return false;
    const s=items.get(key);if(!s||!pose)return false;
    if(s.floor!==pose.floor){drop(id);return true}
    const h=handPose(pose);if(!inBounds({...h,floor:pose.floor},PROP_BY_ID.get(key).r))return false;
    Object.assign(s,h,{yaw:pose.yaw,roll:0});return true;
  }
  function drop(id,pose,thrown=false){
    const key=held.get(id);if(!key)return false;
    const s=items.get(key);held.delete(id);s.owner=null;s.moving=true;s.revision++;
    const pitch=validPitch(pose?.pitch),yaw=pose?.yaw||0;
    const power=thrown?5.6:0;
    Object.assign(s,{vx:-Math.sin(yaw)*Math.cos(pitch)*power,vy:thrown?1+Math.sin(pitch)*power:0,vz:-Math.cos(yaw)*Math.cos(pitch)*power,spin:thrown?5:0,age:0});
    return true;
  }
  function action(id,pose,command){
    if(!pose||!command||!['take','place','throw','order','drink'].includes(command.kind)||pose.seated)return false;
    const t=now();if(t-(lastAct.get(id)??-Infinity)<100)return false;
    if(command.kind==='order'){
      if(held.has(id)||pose.floor!==58||Math.abs(pose.x-9.7)>4.0||Math.abs(pose.z+9.4)>2.6)return false;
      const p=PROPS.find(q=>q.order&&(read(q.id).inactive||read(q.id).broken));if(!p)return false;
      store(p.id,{...initialProp(p),inactive:false,owner:id,revision:read(p.id).revision+1});
      held.set(id,p.id);updateHeld(id,pose);lastAct.set(id,t);return true;
    }
    const key=command.itemId,p=PROP_BY_ID.get(key);if(!p)return false;
    const s=read(key);if(s.inactive)return false;
    if(command.kind==='take'){
      if(held.has(id)||s.owner||s.moving||s.broken||s.floor!==pose.floor||Math.hypot(s.x-pose.x,s.z-pose.z)>3.3||Math.abs(s.y-(floorY(pose.floor)+1.4))>2)return false;
      store(key,{...s,owner:id,moving:false,revision:s.revision+1});held.set(id,key);updateHeld(id,pose);
    }else{
      if(held.get(id)!==key||s.owner!==id)return false;
      if(command.kind==='drink'){
        if(s.drunk)return false;
        s.drunk=true;s.revision++;
      }else if(command.kind==='place'){
        held.delete(id);Object.assign(s,{owner:null,moving:false,y:support(s),roll:0,vx:0,vy:0,vz:0,spin:0,age:0,revision:s.revision+1});
      }else drop(id,pose,true);
    }
    lastAct.set(id,t);return true;
  }
  function step(dt){
    let changed=false;
    for(const [key,s] of items){
      if(!s.moving)continue;
      const p=PROP_BY_ID.get(key),prev={x:s.x,z:s.z};s.age+=dt;s.vy-=9.8*dt;
      s.x+=s.vx*dt;s.z+=s.vz*dt;s.y+=s.vy*dt;s.roll+=s.spin*dt;keepInside(s,prev,p.r);
      const ground=support(s);
      // Bounded cartoon collision: no characters, no structural simulation.
      for(const other of PROPS){
        const otherKey=other.id,o=read(otherKey);
        if(otherKey===key||o.inactive||o.owner||o.broken||o.floor!==s.floor||o.moving)continue;
        const rr=p.r+PROP_BY_ID.get(otherKey).r,dx=s.x-o.x,dz=s.z-o.z,d=Math.hypot(dx,dz);
        if(d<rr&&Math.abs(s.y-o.y)<rr&&Math.hypot(s.vx,s.vz)>1.2){s.x=prev.x;s.z=prev.z;s.vx*=-.45;s.vz*=-.45;break}
      }
      if(s.y<=ground){
        const impact=Math.hypot(s.vy,s.vx*.4,s.vz*.4);s.y=ground;
        if(impact>3.8){s.broken=true;s.moving=false;s.vx=s.vy=s.vz=0;s.revision++;changed=true;continue}
        s.vy=Math.abs(s.vy)*.30;s.vx*=.48;s.vz*=.48;s.spin*=.35;
        if(Math.hypot(s.vx,s.vy,s.vz)<.7||s.age>5){s.moving=false;s.roll=Math.PI/2;s.revision++}
      }
      if(s.age>7){s.moving=false;s.y=Math.max(ground,floorY(s.floor));s.revision++}
      changed=true;
    }
    return changed;
  }
  function snapshot(){return Object.fromEntries([...items].map(([id,s])=>{const {vx,vy,vz,spin,age,...state}=s;return [id,{...state}]}))}
  function remove(id){drop(id);lastAct.delete(id)}
  function clear(){items.clear();held.clear();lastAct.clear()}
  return {action,updateHeld,step,snapshot,remove,clear,held};
}
