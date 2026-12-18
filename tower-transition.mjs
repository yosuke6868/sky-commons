// Resource-constrained devices should never allocate two complete city scenes.
// A synchronous swap permits the old resources to be freed before allocation;
// restore a fresh previous context if the destination cannot be constructed.
export function replaceTowerContext({previous,target,capture,dispose,create,restore}){
  const checkpoint=capture(previous);
  dispose(previous);
  try{return {context:create(target),restored:false}}
  catch(error){
    const context=create(checkpoint.target);
    try{restore(context,checkpoint)}catch(restoreError){dispose(context);throw restoreError}
    return {context,restored:true,error};
  }
}
