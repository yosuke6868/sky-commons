// The public room receives only grid cells, never GPS coordinates or accuracy.
// 0.02 degrees is roughly 1.8–2.2 km in Osaka. Cells are anonymous and ephemeral.
export const CELL_DEGREES=.02;
export function locationCell(lat,lon){
  if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)return null;
  return {latCell:Math.min(8999,Math.floor((lat+90)/CELL_DEGREES)),lonCell:Math.min(17999,Math.floor((lon+180)/CELL_DEGREES))};
}
export function validCell(v){
  return !!v&&Number.isInteger(v.latCell)&&v.latCell>=0&&v.latCell<9000&&Number.isInteger(v.lonCell)&&v.lonCell>=0&&v.lonCell<18000;
}
export function cellCenter(v){
  if(!validCell(v))return null;
  return {lat:(v.latCell+.5)*CELL_DEGREES-90,lon:(v.lonCell+.5)*CELL_DEGREES-180};
}
