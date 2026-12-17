export function createControls(canvas, stick, knob, {onAction,isActive,onLockChange=()=>{},lockTarget=canvas,autoLookOnEntry=false}) {
  const keys=new Set();
  let autoLook=autoLookOnEntry,hadLock=document.pointerLockElement===lockTarget;
  const movementKeys=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']);
  let yaw=0,pitch=0,axisX=0,axisY=0,lookId=null,stickId=null,lastX=0,lastY=0;
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const capture=(element,id)=>{try{element.setPointerCapture?.(id)}catch{}};
  const release=(element,id)=>{try{if(id!==null&&element.hasPointerCapture?.(id))element.releasePointerCapture(id)}catch{}};
  function look(dx,dy){yaw-=dx*.003;pitch=clamp(pitch-dy*.003,-Math.PI/2+.04,Math.PI/2-.04)}
  function endLook(){const id=lookId;lookId=null;canvas.classList.remove('dragging');release(canvas,id)}
  function endStick(){const id=stickId;stickId=null;axisX=axisY=0;knob.style.transform='';release(stick,id)}
  function reset(){keys.clear();endLook();endStick()}
  function lock(){
    if(!isActive()||document.pointerLockElement===lockTarget||!lockTarget.requestPointerLock)return;
    try{lockTarget.requestPointerLock()?.catch?.(()=>{})}catch{}
  }
  function unlock(){
    if(document.pointerLockElement===lockTarget)document.exitPointerLock?.();
  }
  document.addEventListener('pointerlockchange',()=>{
    reset();const locked=document.pointerLockElement===lockTarget;
    if(hadLock&&!locked)autoLook=false;hadLock=locked;onLockChange(locked);
    // A lock request can finish just as a modal opens.
    if(!isActive())unlock();
  });
  document.addEventListener('mousemove',e=>{
    if(!isActive())return;
    // Chromium can report a cursor-recentering warp on pointer lock. A single
    // enormous event is not a real continuous look gesture.
    if(Math.abs(e.movementX)>260||Math.abs(e.movementY)>260)return;
    if(document.pointerLockElement===lockTarget||(autoLook&&lookId===null&&e.target===canvas))look(e.movementX,e.movementY);
  });
  addEventListener('keydown',e=>{
    if(e.code==='Escape'){autoLook=false;if(document.pointerLockElement===lockTarget){unlock();reset();return}}
    if(!isActive()||e.ctrlKey||e.metaKey||e.altKey||e.target?.isContentEditable||e.target?.matches?.('input,textarea,select'))return;
    if(e.code==='KeyE'&&!e.repeat){e.preventDefault();onAction();return}
    if(movementKeys.has(e.code)){e.preventDefault();keys.add(e.code)}
  });
  addEventListener('keyup',e=>keys.delete(e.code));
  addEventListener('blur',reset);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)reset()});
  // Mouse look is automatic while locked. Touch and denied lock requests
  // retain the drag fallback; Escape unlocks for normal HUD clicks.
  canvas.addEventListener('pointerdown',e=>{
    if(!isActive()||e.button!==0||lookId!==null||document.pointerLockElement===lockTarget)return;
    if(e.pointerType==='mouse')lock();
    lookId=e.pointerId;lastX=e.clientX;lastY=e.clientY;
    canvas.classList.add('dragging');capture(canvas,e.pointerId);
  });
  canvas.addEventListener('pointermove',e=>{
    if(lookId!==e.pointerId||!isActive()||document.pointerLockElement===lockTarget)return;
    if(e.pointerType==='mouse'&&!(e.buttons&1)){endLook();return}
    look(e.clientX-lastX,e.clientY-lastY);lastX=e.clientX;lastY=e.clientY;
  });
  for(const evt of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(evt,e=>{if(lookId===e.pointerId)endLook()});
  function moveStick(e){const b=stick.getBoundingClientRect(),max=b.width*.34;const dx=e.clientX-b.left-b.width/2,dy=e.clientY-b.top-b.height/2,d=Math.max(max,Math.hypot(dx,dy));axisX=dx/d;axisY=-dy/d;knob.style.transform=`translate(${axisX*max}px,${-axisY*max}px)`}
  stick.addEventListener('pointerdown',e=>{if(!isActive()||e.button!==0||stickId!==null)return;stickId=e.pointerId;capture(stick,e.pointerId);moveStick(e)});
  stick.addEventListener('pointermove',e=>{if(e.pointerId===stickId&&isActive())moveStick(e)});
  for(const evt of ['pointerup','pointercancel','lostpointercapture'])stick.addEventListener(evt,e=>{if(stickId===e.pointerId)endStick()});
  return {get yaw(){return yaw},get pitch(){return pitch},get move(){return {x:clamp(axisX+Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft')),-1,1),z:clamp(axisY+Number(keys.has('KeyW')||keys.has('ArrowUp'))-Number(keys.has('KeyS')||keys.has('ArrowDown')),-1,1)}},reset,lock,unlock,setView(y,p=0){yaw=y;pitch=p}};
}
