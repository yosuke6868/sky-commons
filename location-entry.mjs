import {locationCell} from './presence.mjs';

// Consent is an entry concern, independent of THREE/WebGL and room startup.
// Buffer ONLY the rounded cell until the room's transport becomes ready.
const consent=document.getElementById('location-consent');
const share=document.getElementById('share-location');
const locationStatus=document.getElementById('location-status');
// Ignore shortcuts when a keyboard event belongs to an editor or system chord.
export function isSkyShortcut(event,code){
  if(event.code!==code||event.defaultPrevented||event.repeat||event.isComposing||
    event.ctrlKey||event.altKey||event.metaKey||event.shiftKey)return false;
  const path=event.composedPath?.()??[event.target];
  return !path.some(node=>node?.isContentEditable||node?.matches?.('input, textarea, select, [role="textbox"]'));
}
export function labelDesktopShortcut(button,desktop,label,key){
  const show=desktop.matches;
  button.textContent=label+(show?' ['+key+']':'');
  if(show)button.setAttribute('aria-keyshortcuts',key);
  else button.removeAttribute('aria-keyshortcuts');
}
const desktop=matchMedia('(pointer:fine) and (hover:hover)');
let sharing=false,watch=null,epoch=0,decided=false,cell=null,sender=null;
function status(message=''){
  locationStatus.textContent=message;locationStatus.hidden=!message;
}
function updateCell(value){
  cell=value;sender?.(cell);
}
export function attachLocationSender(send){
  sender=send;sender?.(cell);
}
export function stopLocationSharing(message=''){
  sharing=false;epoch++;
  if(watch!==null)navigator.geolocation?.clearWatch(watch);
  watch=null;updateCell(null);share.hidden=true;status(message);
}
function decide(allow){
  if(decided)return;decided=true;
  document.dispatchEvent(new Event('sky-entry-look'));
  if(consent.open)consent.close();
  // A required tile can fail while the consent dialog is still open.
  if(document.getElementById('trip')?.dataset?.failed==='true')return;
  // Use the consent gesture itself, before geolocation can open a browser prompt.
  // The view exists even if the renderer has not finished loading.
  if(desktop.matches){
    try{document.getElementById('view').requestPointerLock?.()?.catch?.(()=>{})}catch{}
  }
  if(!allow)return;
  // This explicit public-sharing consent is separate from the OS permission,
  // even if the browser has already granted access to location.
  if(!navigator.geolocation){status('位置情報利用不可');return}
  sharing=true;const generation=++epoch;share.hidden=false;status('位置取得中…');
  try{
    watch=navigator.geolocation.watchPosition(position=>{
      if(!sharing||generation!==epoch)return;
      const next=locationCell(position.coords.latitude,position.coords.longitude);
      if(next){updateCell(next);status()}
    },()=>{if(generation===epoch)stopLocationSharing('位置情報は未共有')},
    {enableHighAccuracy:false,maximumAge:60000,timeout:15000});
  }catch{stopLocationSharing('位置情報利用不可')}
}
document.getElementById('location-accept').addEventListener('click',()=>decide(true));
document.getElementById('location-decline').addEventListener('click',()=>decide(false));
consent.addEventListener('cancel',event=>{event.preventDefault();decide(false)});
const labelShare=()=>labelDesktopShortcut(share,desktop,'共有停止','G');
labelShare();
desktop.addEventListener?.('change',labelShare);
share.addEventListener('click',()=>stopLocationSharing());
addEventListener('keydown',event=>{
  if(!desktop.matches||!sharing||consent.open||!isSkyShortcut(event,'KeyG'))return;
  event.preventDefault();
  stopLocationSharing();
});
addEventListener('pagehide',()=>stopLocationSharing());

// The markup is already open, making the prompt visible even if main.mjs
// has not downloaded. Upgrade to a modal for keyboard/touch accessibility.
if(typeof consent.showModal==='function'){
  if(consent.open)consent.close();
  consent.showModal();
}else consent.setAttribute('open','');
