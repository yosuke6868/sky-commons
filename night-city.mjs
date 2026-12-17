// Night scenery has its own radiance model. PLATEAU LOD1/LOD2 can be unlit:
// do not rely on PBR lamps or emissiveMap to darken imported diffuse materials.
export const NIGHT_BUILDINGS_GLSL = `
float nightHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float pulseIntegral(float x,float a,float b){
  return floor(x)*(b-a)+clamp(fract(x)-a,0.,b-a);
}
float pulseCoverage(float x,float w,float a,float b){
  w=max(w,.006);
  return clamp((pulseIntegral(x+w*.5,a,b)-pulseIntegral(x-w*.5,a,b))/w,0.,1.);
}
vec3 nightBuildingRadiance(vec3 p,vec3 albedo,float id){
  // The geometric normal is derived from real world coordinates; works for
  // both KHR_materials_unlit and standard / textured GLTF materials.
  vec3 n=normalize(cross(dFdx(p),dFdy(p)));
  float wall=1.-smoothstep(.24,.74,abs(n.y));
  float b=nightHash(vec2(id, floor(p.y/90.)));
  float type=nightHash(vec2(id+19.,floor(p.y/150.)));
  float luma=dot(albedo,vec3(.2126,.7152,.0722));
  vec3 masonry=mix(vec3(.018,.023,.032),vec3(.039,.031,.024),b);
  masonry*= (.52+.62*sqrt(clamp(luma,0.,1.)))*(.8+.2*abs(n.z));
  vec3 roof=mix(vec3(.012,.018,.026),vec3(.025,.022,.020),b)*(.65+.45*sqrt(clamp(luma,0.,1.)));
  float u=abs(n.x)>abs(n.z)?p.z:p.x;
  vec2 grid=vec2(u/mix(2.0,4.1,type),(p.y+350.)/mix(2.8,3.9,b));
  vec2 footprint=max(fwidth(grid),vec2(.008));
  float width=type<.25?.32:.22;
  float coverage=pulseCoverage(grid.x,footprint.x,width,1.-width)*pulseCoverage(grid.y,footprint.y,.28,.74);
  float detail=1.-smoothstep(.35,1.35,max(footprint.x,footprint.y));
  float useRate=mix(.13,.39,nightHash(vec2(id+73.,floor(p.y/45.))));
  float occupancy=nightHash(floor(grid)+vec2(id,id*.73));
  float lit=mix(useRate*.70,step(1.-useRate,occupancy),detail);
  float hue=nightHash(floor(grid)+vec2(id+11.,42.));
  vec3 lamp=mix(vec3(1.0,.40,.10),vec3(.70,.85,1.0),smoothstep(.70,.95,hue));
  lamp=mix(vec3(.95,.58,.25),lamp,detail);
  float intensity=mix(.64,2.0,nightHash(floor(grid)+vec2(17.,id)));
  intensity=mix(1.03,intensity,detail);
  // Dark glass stays dark; only occupied rectangular apertures emit light.
  vec3 streetGlow=vec3(.025,.014,.006)*exp(-max(0.,p.y+306.)/22.);
  vec3 facade=mix(masonry,vec3(.008,.012,.018),coverage*.68)+lamp*lit*coverage*intensity+streetGlow;
  return mix(roof,facade,wall);
}
vec3 nightHaze(vec3 radiance,vec3 p){
  float d=length(cameraPosition-p);
  return mix(radiance,vec3(.035,.030,.039),smoothstep(1500.,28000.,d)*.72);
}
`;

// Normalized Web Mercator atlas coordinates. y follows the source image top-down.
export function atlasUv(x,y,z,spec){
  const scale=2**(spec.z-z);
  return [(x*scale-spec.x)/spec.side,(y*scale-spec.y)/spec.side];
}
export const NIGHT_ATLAS_GLSL=`
uniform sampler2D nightFar,nightNear,nightDetail;
uniform vec4 farRect,nearRect,detailRect;
uniform float nightFarReady,nightNearReady,nightDetailReady;
varying vec2 vNightMercator;
vec4 nightSample(){
  vec2 farUV=(vNightMercator-farRect.xy)*farRect.zw;
  vec2 nearUV=(vNightMercator-nearRect.xy)*nearRect.zw;
  vec2 detailUV=(vNightMercator-detailRect.xy)*detailRect.zw;
  float farEdge=min(min(farUV.x,1.-farUV.x),min(farUV.y,1.-farUV.y));
  float nearEdge=min(min(nearUV.x,1.-nearUV.x),min(nearUV.y,1.-nearUV.y));
  float detailEdge=min(min(detailUV.x,1.-detailUV.x),min(detailUV.y,1.-detailUV.y));
  vec3 fallback=vec3(.008,.013,.021);
  vec3 farColor=texture2D(nightFar,clamp(farUV,0.,1.)).rgb;
  vec3 nearColor=texture2D(nightNear,clamp(nearUV,0.,1.)).rgb;
  vec3 detailColor=texture2D(nightDetail,clamp(detailUV,0.,1.)).rgb;
  float f=smoothstep(0.,.045,farEdge)*nightFarReady;
  float n=smoothstep(0.,.04,nearEdge)*nightNearReady;
  float s=smoothstep(0.,.06,detailEdge)*nightDetailReady;
  return vec4(mix(mix(mix(fallback,farColor*.57,f),nearColor*.76,n),detailColor,s),max(max(f,n),s));
}
`;
