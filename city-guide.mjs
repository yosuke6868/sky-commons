// Central reference points (approximate WGS84). No user location is used.
export const DOMESTIC_CITIES=Object.freeze([
  ['東京',35.68,139.76],['大阪',34.69,135.50],['札幌',43.06,141.35],
  ['福岡',33.59,130.40],['那覇',26.21,127.68],['金沢',36.56,136.66],
  ['名古屋',35.17,136.91],['広島',34.39,132.46],['横浜',35.44,139.64],
  ['仙台',38.27,140.87]
].map(([name,lat,lon])=>Object.freeze([name,lat,lon,'domestic'])));
const OVERSEAS_CITIES=Object.freeze([
  ['ソウル',37.57,126.98],['北京',39.90,116.41],
  ['上海',31.23,121.47],['台北',25.04,121.57],['香港',22.32,114.17],
  ['シンガポール',1.29,103.85],['ニューデリー',28.61,77.21],['ドバイ',25.20,55.27],
  ['シドニー',-33.87,151.21],['ホノルル',21.31,-157.86],['ロサンゼルス',34.05,-118.24],
  ['ニューヨーク',40.71,-74.01],['ロンドン',51.51,-.13],['パリ',48.86,2.35],
  ['カイロ',30.04,31.24],['ケープタウン',-33.92,18.42],['サンパウロ',-23.55,-46.63]
].map(([name,lat,lon])=>Object.freeze([name,lat,lon,'overseas'])));
export const KOREAN_CITIES=Object.freeze([
  ['釜山',35.18,129.08],['大邱',35.87,128.60],['大田',36.35,127.38],['光州',35.16,126.85],['済州（チェジュ）',33.50,126.53]
].map(([name,lat,lon])=>Object.freeze([name,lat,lon,'korea'])));
const SEOUL_TOWER_CITIES=Object.freeze([...DOMESTIC_CITIES,...KOREAN_CITIES,...OVERSEAS_CITIES]);
export const MAJOR_CITIES=Object.freeze([...DOMESTIC_CITIES,...OVERSEAS_CITIES]);
const RAD=Math.PI/180, R=6371008.8;
const compassPoints=['北','北東','東','南東','南','南西','西','北西'];
export const wrapDegrees=value=>((value%360)+360)%360;
export function compassHeading(yaw){
  // The camera looks down -Z at zero yaw. Positive yaw rotates toward -X.
  const heading=Math.round(wrapDegrees(-yaw/RAD))%360;
  return {degrees:heading,cardinal:compassPoints[Math.floor((heading+22.5)/45)%8]};
}
export function cityDirections(site,cities=MAJOR_CITIES){
  const origin=site.lat*RAD;
  return cities.map(([name,lat,lon,region='overseas'])=>{
    const p=lat*RAD,delta=(lon-site.lon)*RAD;
    const east=Math.cos(p)*Math.sin(delta);
    const north=Math.cos(origin)*Math.sin(p)-Math.sin(origin)*Math.cos(p)*Math.cos(delta);
    const dot=Math.sin(origin)*Math.sin(p)+Math.cos(origin)*Math.cos(p)*Math.cos(delta);
    const bearing=Math.atan2(east,north);
    const distanceKm=R*Math.atan2(Math.hypot(east,north),dot)/1000;
    // Indicators sit at the horizon on the correct bearing, not at actual scale.
    const radius=24900;
    return {name,region,bearing,distanceKm,x:radius*Math.sin(bearing),z:-radius*Math.cos(bearing),base:-site.height-radius**2/(2*R)};
  });
}


// Exact tower membership avoids dropping nearby but different cities.
const LOCAL_CITY_BY_TOWER=new Map([
  ['osaka','大阪'],
  ['lotte-world-tower','ソウル'],
  ['tokyo-tower','東京'],['azabudai','東京'],['sunshine60','東京'],
  ['landmark-tower','横浜'],['shinyokohama-prince','横浜'],
]);
export function towerCityDirections(map){
  const own=LOCAL_CITY_BY_TOWER.get(map.id);
  const cities=map.id==='lotte-world-tower'?SEOUL_TOWER_CITIES:MAJOR_CITIES;
  return cityDirections(map.site,cities.filter(city=>city[0]!==own));
}

// Signed turn from the view heading to the closest city bearing.
export function nearestCityInHeading(cities,yaw){
  let nearest=null;
  for(const city of cities){
    const delta=Math.atan2(Math.sin(city.bearing+yaw),Math.cos(city.bearing+yaw));
    if(!nearest||Math.abs(delta)<Math.abs(nearest.delta))nearest={city,delta};
  }
  return nearest;
}
