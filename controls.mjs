export function createControls(canvas, stick, knob, {onAction,isActive}) {
  const keys=new Set(); let yaw=0,pitch=0,axisX=0,axisY=0,lookId=null,stickId=null,lastX=0,lastY=0;
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  function look(dx,dy){yaw-=dx*.003;pitch=clamp(pitch-dy*.003,-Math.PI/2+.04,Math.PI/2-.04)}
  const reset=()=>{keys.clear();axisX=axisY=0;knob.style.transform='';stickId=lookId=null};
  addEventListener('keydown',e=>{if(!isActive()||e.target?.matches?.('button,input,textarea'))return;if(e.code==='KeyE'&&!e.repeat){e.preventDefault();onAction();return}if(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)){e.preventDefault();keys.add(e.code)}});
  addEventListener('keyup',e=>keys.delete(e.code));addEventListener('blur',reset);document.addEventListener('visibilitychange',()=>{if(document.hidden)reset()});
  document.addEventListener('mousemove',e=>{if(document.pointerLockElement===canvas&&isActive())look(e.movementX,e.movementY)});
  canvas.addEventListener('pointerdown',e=>{if(!isActive()||e.button!==0)return;if(e.pointerType==='mouse'&&canvas.requestPointerLock){try{const p=canvas.requestPointerLock();p?.catch?.(()=>{})}catch{} }lookId=e.pointerId;lastX=e.clientX;lastY=e.clientY;try{canvas.setPointerCapture?.(e.pointerId)}catch{}});
  canvas.addEventListener('pointermove',e=>{if(lookId!==e.pointerId||document.pointerLockElement===canvas||!isActive())return;look(e.clientX-lastX,e.clientY-lastY);lastX=e.clientX;lastY=e.clientY});
  for(const evt of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(evt,e=>{if(lookId===e.pointerId)lookId=null});
  function moveStick(e){const b=stick.getBoundingClientRect(),max=b.width*.34;const dx=e.clientX-b.left-b.width/2,dy=e.clientY-b.top-b.height/2,d=Math.max(max,Math.hypot(dx,dy));axisX=dx/d;axisY=-dy/d;knob.style.transform=`translate(${axisX*max}px,${-axisY*max}px)`}
  stick.addEventListener('pointerdown',e=>{if(!isActive())return;stickId=e.pointerId;try{stick.setPointerCapture(e.pointerId)}catch{};moveStick(e)});stick.addEventListener('pointermove',e=>{if(e.pointerId===stickId)moveStick(e)});for(const evt of ['pointerup','pointercancel','lostpointercapture'])stick.addEventListener(evt,e=>{if(stickId!==e.pointerId)return;stickId=null;axisX=axisY=0;knob.style.transform='' });
  return {get yaw(){return yaw},get pitch(){return pitch},get move(){return {x:clamp(axisX+Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft')),-1,1),z:clamp(axisY+Number(keys.has('KeyW')||keys.has('ArrowUp'))-Number(keys.has('KeyS')||keys.has('ArrowDown')),-1,1)}},reset, setView(y,p=0){yaw=y;pitch=p}};
}
