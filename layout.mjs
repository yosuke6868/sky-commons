// Shared geometry and initial pose contract: browser, local server and Worker.
export const LEVELS = Object.freeze([58,59,60,61]);
export const ENTRY_FLOOR = 60;
export const FLOOR_STEP = 5;
export const WIDTH = 32, DEPTH = 26, VOID_X = 7, VOID_Z = 5;
export const floorHeight = floor => (floor - LEVELS[0]) * FLOOR_STEP;
export const validFloor = floor => LEVELS.includes(floor);
export function viewForFloor(floor){
  return {yaw:({58:-2.12,59:-1.64,60:-1.18,61:2.95})[floor]??-1.18,pitch:floor===61?-.22:-.09};
}
export function spawnPose(floor=ENTRY_FLOOR){
  const safeFloor=validFloor(floor)?floor:ENTRY_FLOOR;
  return {x:-10,y:floorHeight(safeFloor),z:-8.4,yaw:viewForFloor(safeFloor).yaw,floor:safeFloor};
}
export function walkable(floor,x,z){
  if(!validFloor(floor)||!Number.isFinite(x)||!Number.isFinite(z))return false;
  if(Math.abs(x)>WIDTH/2-.30||Math.abs(z)>DEPTH/2-.30)return false;
  return floor===LEVELS[0]||Math.abs(x)>=VOID_X+.27||Math.abs(z)>=VOID_Z+.27;
}
