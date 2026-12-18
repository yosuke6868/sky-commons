// An asset load can finish after the tower that requested it has been removed.
// Dispose late assets immediately so retired scenes cannot acquire GPU resources.
export function createResourceScope(){
 const resources=new Set();let closed=false;
 return {
  get closed(){return closed},
  own(value){if(!value)return value;if(closed)value.dispose?.();else resources.add(value);return value},
  dispose(){if(closed)return;closed=true;for(const value of resources)value.dispose?.();resources.clear()}
 };
}
