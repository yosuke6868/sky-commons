// Pure screen geometry shared by the city and player overlay labels.
// Points enter as normalized device coordinates; bounds are CSS pixels.
const CITY_OFFSETS=[0,-25,-50];
const PLAYER_OFFSETS=[0,-25,25,-50,50,-75,75,-100,100];

export function guidePixels({x,y,z},width,height){
  if(z<-1||z>1||Math.abs(x)>.97||Math.abs(y)>.83)return null;
  return {x:(.5+x/2)*width,y:(.5-y/2)*height};
}

export function placeGuideLabels(candidates,width,height){
  const ordered=[...candidates].sort((a,b)=>Number(a.player)-Number(b.player)||Math.abs(a.x-width/2)-Math.abs(b.x-width/2));
  const placed=[];
  let cityVisible=false;
  for(const {marker,player,x,y,half,height:labelHeight} of ordered){
    if(x<half+4||x>width-half-4)continue;
    for(const offset of player?PLAYER_OFFSETS:CITY_OFFSETS){
      const bottom=y+offset,top=bottom-labelHeight;
      if(top<108||bottom>=height-55||placed.some(p=>p.top<bottom+5&&p.bottom>top-5&&Math.abs(p.x-x)<p.half+half+5))continue;
      placed.push({marker,x,top,bottom,half});
      if(!player)cityVisible=true;
      break;
    }
  }
  return {placed,cityVisible};
}

export function guideHintArrow({delta,elevation,pitch,fov,aspect}){
  const halfFov=fov*Math.PI/360,horizontal=Math.atan(Math.tan(halfFov)*aspect);
  const vertical=Math.abs(elevation-pitch)>halfFov*.68;
  return Math.abs(delta)<horizontal*.65&&vertical?(elevation>pitch?'↑':'↓'):(delta<0?'←':'→');
}
