import {DownloadPriorityQueue} from '3d-tiles-renderer/core';

// The renderer queues downloads by the URL's origin, before invoking the
// fetch plugin. A local mirror must not wait behind stalled PLATEAU requests.
// Only group the job by the real first-hop origin; the callback and tile URL
// remain the original URL, preserving glTF relative-resource semantics.
export class OsakaDownloadQueue extends DownloadPriorityQueue {
  constructor(index,origin=globalThis.location?.origin){
    super();this.index=index;this.localOrigin=origin;
  }
  add(url,item,callback,signal=null){
    const entry=this.index[url];
    const usable=entry&&this.localOrigin&&
      (entry.encoding!=='gzip'||typeof DecompressionStream==='function');
    const routed=usable?new URL(entry.path,this.localOrigin).href:url;
    return super.add(routed,item,callback,signal);
  }
}
