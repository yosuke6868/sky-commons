import * as THREE from 'three';

export function seededRandom(seed = 300) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function texture(paint, size = 256, repeat = 1) {
  if (!globalThis.document) return undefined;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  paint(ctx, size);
  const image = new THREE.CanvasTexture(canvas);
  image.colorSpace = THREE.SRGBColorSpace;
  image.wrapS = image.wrapT = THREE.RepeatWrapping;
  image.repeat.set(repeat, repeat);
  image.anisotropy = 8;
  return image;
}

export function attachBox(parent, mat, x, y, z, width, height, depth, rotation = 0) {
  const geo = new THREE.BoxGeometry(width, height, depth);
  // Texture scale follows metres, not the size of each slab or furniture face.
  if(mat.map || mat.normalMap){
    const uv=geo.attributes.uv, normal=geo.attributes.normal, pos=geo.attributes.position;
    for(let i=0;i<uv.count;i++){
      if(Math.abs(normal.getY(i))>.5)uv.setXY(i,(pos.getX(i)+x)/3.2,(pos.getZ(i)+z)/3.2);
      else if(Math.abs(normal.getX(i))>.5)uv.setXY(i,(pos.getZ(i)+z)/3.2,(pos.getY(i)+y)/3.2);
      else uv.setXY(i,(pos.getX(i)+x)/3.2,(pos.getY(i)+y)/3.2);
    }
  }
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z); mesh.rotation.y = rotation;
  parent.add(mesh);
  return mesh;
}

export function cylinder(parent, mat, x, y, z, radius, height, radius2 = radius, segments = 20) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius2, height, segments), mat);
  mesh.position.set(x, y, z); parent.add(mesh); return mesh;
}

export function signage(parent, text, x, y, z, width, height, rotation = 0) {
  const tex = texture((ctx, size) => {
    ctx.fillStyle = '#1b252d'; ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#e1e6e1'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 'bold 34px sans-serif';
    const lines = text.split('\n');
    lines.forEach((line, index) => ctx.fillText(line, size / 2, size / 2 + (index - (lines.length - 1) / 2) * 39, size - 20));
  });
  if (!tex) return;
  const material = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  mesh.position.set(x, y, z); mesh.rotation.y = rotation; parent.add(mesh);
}

