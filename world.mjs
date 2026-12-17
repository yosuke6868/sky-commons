import * as THREE from 'three';

const WIDTH = 32, DEPTH = 26, VOID_X = 7, VOID_Z = 5;
const LEVELS = [58, 59, 60, 61];
const FLOOR_STEP = 5;
export const floorHeight = floor => (floor - 58) * FLOOR_STEP;

function seededRandom(seed = 300) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function texture(paint, size = 256, repeat = 1) {
  if (!globalThis.document) return undefined;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  paint(ctx, size);
  const image = new THREE.CanvasTexture(canvas);
  image.colorSpace = THREE.SRGBColorSpace;
  image.wrapS = image.wrapT = THREE.RepeatWrapping;
  image.repeat.set(repeat, repeat);
  image.anisotropy = 4;
  return image;
}

function materials() {
  const rand = seededRandom();
  const stone = texture((ctx, n) => {
    ctx.fillStyle = '#5f666a'; ctx.fillRect(0, 0, n, n);
    for (let i = 0; i < 2600; i++) {
      const shade = 79 + Math.floor(rand() * 45);
      ctx.fillStyle = `rgba(${shade},${shade + 3},${shade + 5},.18)`;
      ctx.fillRect(rand() * n, rand() * n, 1 + rand() * 6, 1 + rand() * 3);
    }
    ctx.strokeStyle = '#42484d'; ctx.lineWidth = 1.3;
    for (let i = 0; i < n; i += 64) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, n); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(n, i); ctx.stroke();
    }
  }, 256, 5);
  const wood = texture((ctx, n) => {
    ctx.fillStyle = '#85705c'; ctx.fillRect(0, 0, n, n);
    for (let x = 0; x < n; x += 24) {
      ctx.fillStyle = `rgba(48,26,12,${rand() * .20})`; ctx.fillRect(x, 0, 23, n);
      ctx.strokeStyle = '#53483f'; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, n); ctx.stroke();
      for (let i = 0; i < 15; i++) {
        ctx.strokeStyle = `rgba(60,33,12,${rand() * .11})`;
        const w = x + rand() * 22;
        ctx.beginPath(); ctx.moveTo(w, 0); ctx.lineTo(w + rand() * 4, n); ctx.stroke();
      }
    }
  }, 256, 4);
  const m = (color, roughness = .65, metalness = 0, other = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...other });
  return {
    stone: m(stone ? 0xffffff : 0x70787c, .4, .16, stone ? { map: stone } : {}),
    deck: m(wood ? 0xffffff : 0x8e6d53, .67, .02, wood ? { map: wood } : {}),
    concrete: m(0xb3aaa0, .85), ceiling: m(0x777a7b, .76),
    metal: m(0x42474b, .3, .65), trim: m(0x141b21, .35, .5),
    cream: m(0xb6b3ae, .72), fabric: m(0x806b60, .95),
    leather: m(0x454141, .55), timber: m(0x9d7654, .65),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x8fbfcd, transparent: true, opacity: .11,
      roughness: .13, metalness: .05, side: THREE.DoubleSide, depthWrite: false }),
    glassFloor: new THREE.MeshPhysicalMaterial({ color: 0x7ba6b4, transparent: true, opacity: .28,
      roughness: .12, metalness: .15, side: THREE.DoubleSide, depthWrite: false }),
    lamp: m(0xe7d6ae, .5, 0, { emissive: 0xffd7a3, emissiveIntensity: 1.7 }),
    sign: m(0x86bfcb, .6, 0, { emissive: 0x337e91, emissiveIntensity: .65 }),
    dark: m(0x192027, .4), leaf: m(0x2c503f, .88),
    pot: m(0x4e514f, .85), ceramic: m(0xe8dfd0, .27),
    coffee: m(0x4b2d1a, .3), skin: m(0xc79882, .8)
  };
}

function attachBox(parent, mat, x, y, z, width, height, depth, rotation = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), mat);
  mesh.position.set(x, y, z); mesh.rotation.y = rotation;
  parent.add(mesh);
  return mesh;
}

function cylinder(parent, mat, x, y, z, radius, height, radius2 = radius, segments = 20) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius2, height, segments), mat);
  mesh.position.set(x, y, z); parent.add(mesh); return mesh;
}

function signage(parent, text, x, y, z, width, height, rotation = 0) {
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

function landscape(scene) {
  const rand = seededRandom(813);
  scene.background = new THREE.Color(0x172638);
  scene.fog = new THREE.FogExp2(0x26364a, .00053);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(2300, 48, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { low: { value: new THREE.Color(0x536272) }, high: { value: new THREE.Color(0x091426) } },
    vertexShader: 'varying vec3 direction;void main(){direction=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: 'uniform vec3 low;uniform vec3 high;varying vec3 direction;void main(){float a=smoothstep(-.05,.65,direction.y);gl_FragColor=vec4(mix(low,high,a),1.0);}'
  }));
  sky.renderOrder = -100; scene.add(sky);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(4400, 4400), new THREE.MeshStandardMaterial({ color: 0x232d39, roughness: 1 }));
  ground.position.y = -285; ground.rotation.x = -Math.PI / 2; scene.add(ground);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(1700, 3900), new THREE.MeshStandardMaterial({ color: 0x102e42, roughness: .46, metalness: .4 }));
  sea.rotation.x = -Math.PI / 2; sea.position.set(-1670, -284.8, 0); scene.add(sea);

  const facade = texture((ctx, n) => {
    ctx.fillStyle = '#37414a'; ctx.fillRect(0, 0, n, n);
    for (let y = 4; y < n; y += 12)
      for (let x = 3; x < n; x += 11) {
        ctx.fillStyle = rand() < .28 ? (rand() < .5 ? '#8e7756' : '#b0c4c8') : '#1d2935';
        ctx.fillRect(x, y, 6, 7);
      }
  });
  const windows = texture((ctx, n) => {
    ctx.fillStyle = '#05080b'; ctx.fillRect(0, 0, n, n);
    for (let y = 4; y < n; y += 12)
      for (let x = 3; x < n; x += 11) {
        if (rand() < .28) { ctx.fillStyle = rand() < .45 ? '#d4a36e' : '#d7e9f0'; ctx.fillRect(x, y, 6, 7); }
      }
  });
  const cityMat = new THREE.MeshStandardMaterial({
    color: 0x8993a4, roughness: .87,
    ...(facade ? { map: facade } : {}), ...(windows ? { emissiveMap: windows } : {}),
    emissive: 0xb6bbbc, emissiveIntensity: windows ? .4 : .05
  });
  const cells = [];
  // Entire city is generated in one 360-degree coordinate system, not four images.
  for (let x = -1900; x <= 1900; x += 48) {
    for (let z = -1900; z <= 1900; z += 48) {
      if (x < -840 || x * x + z * z > 1900 * 1900 || (Math.abs(x) < 45 && Math.abs(z) < 43) || rand() < .14) continue;
      const bx = x + (rand() - .5) * 24, bz = z + (rand() - .5) * 24;
      const centralNorth = Math.exp(-((bx - 30) ** 2 / 140000 + (bz + 650) ** 2 / 220000));
      const height = 12 + rand() ** 2 * 76 + centralNorth * rand() ** 3 * 150;
      cells.push({ x: bx, z: bz, w: 11 + rand() * 28, d: 12 + rand() * 28, h: height });
    }
  }
  // Landmarks are conceptual silhouettes, not surveyed Osaka buildings.
  cells.push({ x: -130, z: -100, w: 12, d: 12, h: 110 },
    { x: 215, z: -380, w: 40, d: 37, h: 185 },
    { x: -70, z: -650, w: 42, d: 32, h: 220 },
    { x: -155, z: -690, w: 26, d: 45, h: 210 });
  const city = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), cityMat, cells.length);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  cells.forEach((cell, i) => {
    dummy.position.set(cell.x, -285 + cell.h / 2, cell.z);
    dummy.scale.set(cell.w, cell.h, cell.d); dummy.updateMatrix(); city.setMatrixAt(i, dummy.matrix);
    color.setHSL(.55 + rand() * .07, .04 + rand() * .12, .47 + rand() * .26); city.setColorAt(i, color);
  });
  city.computeBoundingSphere(); scene.add(city);
  const tower = new THREE.Group();
  attachBox(tower, new THREE.MeshStandardMaterial({ color: 0x343c48, metalness: .3, roughness: .5 }), 0, -142, 0, WIDTH, 284, DEPTH);
  scene.add(tower);

  // Distant eastern terrain is intentionally schematic until real geographic data is imported.
  const ridgeMat = new THREE.MeshBasicMaterial({ color: 0x253748 });
  for (let i = 0; i < 11; i++) {
    const ridge = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8), ridgeMat);
    ridge.scale.set(170 + rand() * 150, 75 + rand() * 95, 220 + rand() * 150);
    ridge.position.set(1740 + rand() * 100, -260, -1500 + i * 295); scene.add(ridge);
  }
}

export function createWorld(scene) {
  const mat = materials(), interactables = [], colliders = [], objects = new Map();
  const root = new THREE.Group(); root.name = 'commons-architecture'; scene.add(root);
  landscape(scene);
  scene.add(new THREE.HemisphereLight(0xaac2ee, 0x57504b, 2.2));
  const moon = new THREE.DirectionalLight(0xa9bddc, 1.5); moon.position.set(-40, 75, -45); scene.add(moon);
  const fill = new THREE.DirectionalLight(0xffe4c5, .75); fill.position.set(20, 15, 30); scene.add(fill);

  function solid(floor, x, z, w, d) {
    colliders.push({ floor, minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
  }

  function interactive(group, { id, kind, label, floor, x, z, y = floorHeight(floor), ...extra }) {
    group.position.set(x, y, z);
    group.name = id; root.add(group);
    group.userData.interactable = id;
    const record = { id, kind, label, mesh: group, position: group.position, floor, ...extra };
    interactables.push(record); objects.set(id, record);
    return record;
  }

  function floorSlab(floor) {
    const y = floorHeight(floor);
    if (floor === 58) {
      attachBox(root, mat.stone, 0, y - .26, 0, WIDTH, .50, DEPTH);
      attachBox(root, mat.deck, 0, y + .003, 0, VOID_X * 2, .026, VOID_Z * 2);
    } else {
      const longWidth = WIDTH, strip = (DEPTH - VOID_Z * 2) / 2;
      const side = (WIDTH - VOID_X * 2) / 2;
      attachBox(root, mat.stone, 0, y - .26, -VOID_Z - strip / 2, longWidth, .5, strip);
      attachBox(root, mat.stone, 0, y - .26, VOID_Z + strip / 2, longWidth, .5, strip);
      attachBox(root, mat.stone, -VOID_X - side / 2, y - .26, 0, side, .5, VOID_Z * 2);
      attachBox(root, mat.stone, VOID_X + side / 2, y - .26, 0, side, .5, VOID_Z * 2);
      // Inner glass railing with brushed metal edges.
      for (const z of [-VOID_Z, VOID_Z]) {
        attachBox(root, mat.glass, 0, y + .58, z, VOID_X * 2, 1.12, .045);
        attachBox(root, mat.metal, 0, y + 1.15, z, VOID_X * 2, .065, .085);
        for (let x = -VOID_X; x <= VOID_X; x += 2.8) attachBox(root, mat.trim, x, y + .58, z, .038, 1.16, .065);
      }
      for (const x of [-VOID_X, VOID_X]) {
        attachBox(root, mat.glass, x, y + .58, 0, .045, 1.12, VOID_Z * 2);
        attachBox(root, mat.metal, x, y + 1.15, 0, .085, .065, VOID_Z * 2);
        for (let z = -VOID_Z; z <= VOID_Z; z += 2) attachBox(root, mat.trim, x, y + .58, z, .065, 1.16, .038);
      }
    }
    const wallH = floor === 61 ? 1.35 : 4.68;
    for (const z of [-DEPTH / 2, DEPTH / 2]) {
      attachBox(root, mat.glass, 0, y + wallH / 2, z, WIDTH - .2, wallH, .055);
      attachBox(root, mat.trim, 0, y + wallH, z, WIDTH, .085, .14);
      for (let x = -WIDTH / 2; x <= WIDTH / 2; x += WIDTH / 8)
        attachBox(root, mat.metal, x, y + wallH / 2, z, .09, wallH, .13);
    }
    for (const x of [-WIDTH / 2, WIDTH / 2]) {
      attachBox(root, mat.glass, x, y + wallH / 2, 0, .055, wallH, DEPTH - .2);
      attachBox(root, mat.trim, x, y + wallH, 0, .14, .085, DEPTH);
      for (let z = -DEPTH / 2; z <= DEPTH / 2; z += DEPTH / 6)
        attachBox(root, mat.metal, x, y + wallH / 2, z, .13, wallH, .09);
    }
    if (floor < 61) {
      // Ceiling soffits, structural pillars, and continuous illuminated circulation.
      for (const z of [-10.4, 10.4]) {
        attachBox(root, mat.ceiling, 0, y + 4.56, z, WIDTH - .4, .22, 4.5);
        for (let x = -12; x <= 12; x += 4) {
          attachBox(root, mat.trim, x, y + 4.43, z, 3.8, .06, .09);
          attachBox(root, mat.lamp, x, y + 4.39, z - .6, 2.1, .05, .13);
        }
        for (const x of [-14, -5.4, 5.4, 14]) {
          const columnZ = z > 0 ? 12.22 : -12.22;
          attachBox(root, mat.concrete, x, y + 2.24, columnZ, .72, 4.48, .72);
          attachBox(root, mat.metal, x, y + .11, columnZ, .78, .22, .78);
          solid(floor, x, columnZ, .72, .72);
        }
      }
      for (const x of [-13, 13]) attachBox(root, mat.ceiling, x, y + 4.56, 0, 5.5, .22, 16.3);
      for (const z of [-6.0,6.0]) attachBox(root, mat.timber, 0, y+.008,z, 30.5,.022,.35);
      // Indirect lighting at outer ceiling perimeter, open atrium in the middle.
      for (const z of [-11.8, 11.8]) attachBox(root, mat.lamp, 0, y + 4.60, z, 30.8, .07, .16);
      for (const x of [-14.7, 14.7]) attachBox(root, mat.lamp, x, y + 4.6, 0, .16, .07, 23.8);
    }
  }

  LEVELS.forEach(floorSlab);

  // Tall core stays aligned vertically across the building.
  for (const floor of LEVELS) {
    const y = floorHeight(floor);
    const core = new THREE.Group();
    attachBox(core, mat.concrete, 0, 2.1, .49, 3.8, 4.2, 1.0);
    attachBox(core, mat.trim, 0, 1.24, -.04, 2.45, 2.48, .10);
    attachBox(core, mat.metal, -.61, 1.18, -.13, 1.12, 2.28, .08);
    attachBox(core, mat.metal, .61, 1.18, -.13, 1.12, 2.28, .08);
    attachBox(core, mat.sign, 1.44, 1.25, -.17, .17, .37, .07);
    signage(core, floor === 61 ? 'ROOF' : `${floor}F`, 0, 2.75, -.17, 1.9, .50);
    interactive(core, { id: `lift-${floor}`, kind: 'lift', label: 'エレベーター', floor, x: 0, z: -10.5, y });
    solid(floor, 0, -10.0, 3.8, .9);
    const point = new THREE.PointLight(0xffd9b1, 20, 12, 2);
    point.position.set(-5, y + 3.7, floor === 61 ? 9 : -8); root.add(point);
  }

  function chair(floor, id, x, z, yaw = 0) {
    const group = new THREE.Group(); group.rotation.y = yaw;
    attachBox(group, mat.fabric, 0, .49, 0, .58, .12, .55);
    attachBox(group, mat.fabric, 0, .83, .25, .58, .55, .10);
    for (const dx of [-.22, .22]) for (const dz of [-.20, .20])
      attachBox(group, mat.metal, dx, .22, dz, .06, .44, .06);
    interactive(group, { id, kind: 'seat', label: '椅子', floor, x, z, seatHeight: .55 });
    solid(floor, x, z, .55, .55);
  }
  function bench(floor, id, x, z, yaw = 0) {
    const g = new THREE.Group(); g.rotation.y = yaw;
    attachBox(g, mat.fabric, 0, .50, 0, 1.85, .19, .68);
    attachBox(g, mat.fabric, 0, .79, .31, 1.87, .53, .12);
    attachBox(g, mat.trim, 0, .15, 0, 1.72, .27, .54);
    interactive(g, { id, kind: 'seat', label: 'ベンチ', floor, x, z, seatHeight: .58 });
    solid(floor, x, z, 1.8, .65);
  }
  function table(floor, id, x, z) {
    const g = new THREE.Group();
    cylinder(g, mat.timber, 0, .75, 0, .68, .075);
    cylinder(g, mat.metal, 0, .38, 0, .055, .72);
    cylinder(g, mat.trim, 0, .045, 0, .34, .075);
    g.position.set(x, floorHeight(floor), z); root.add(g);
    solid(floor, x, z, 1.16, 1.16);
    const mug = new THREE.Group();
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(.10, .08, .14, 20, 1, true), mat.ceramic);
    cup.position.y = .08; mug.add(cup);
    cylinder(mug, mat.coffee, 0, .13, 0, .082, .01);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(.051, .014, 8, 16), mat.ceramic);
    handle.position.set(.12, .08, 0); mug.add(handle);
    interactive(mug, { id: `cup-${id}`, kind: 'item', label: 'コーヒーカップ', floor, x: x + .18, z: z + .08, y: floorHeight(floor) + .80 });
  }
  function plant(floor, x, z) {
    const g = new THREE.Group(), rnd = seededRandom(Math.round((x + 30) * 120 + z * 23 + floor));
    cylinder(g, mat.pot, 0, .25, 0, .28, .50, .22);
    cylinder(g, mat.timber, 0, .86, 0, .035, 1.18);
    for (let i = 0; i < 9; i++) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(.28 + rnd() * .18, 10, 6), mat.leaf);
      leaf.scale.set(1, .52, .80);
      leaf.position.set((rnd() - .5) * .70, 1.1 + rnd() * .65, (rnd() - .5) * .70);
      g.add(leaf);
    }
    g.position.set(x, floorHeight(floor), z); root.add(g); solid(floor, x, z, .48, .48);
  }
  for (const z of [-3.4, 3.4]) for (const x of [-5.5, 5.5]) plant(58, x, z);
  for (const [i, x] of [-11.6, -8.8, 8.8, 11.6].entries()) {
    table(58, `cafe-${i}`, x, 8.1);
    chair(58, `cafe-chair-${i}a`, x, 6.9);
    chair(58, `cafe-chair-${i}b`, x, 9.3, Math.PI);
  }
  for (const floor of [59, 60, 61]) {
    for (const [i, x] of [-10.5, 0, 10.5].entries())
      bench(floor, `window-bench-${floor}-${i}`, x, 10.6, Math.PI);
    for (const [i, x] of [-11.8, 11.8].entries()) {
      plant(floor, x, -7.1);
      if (floor === 59) {
        table(floor, `lounge-${i}`, x, 7.5); chair(floor, `lounge-chair-${i}`, x, 6.13);
      }
    }
  }
  const cafe = new THREE.Group();
  attachBox(cafe, mat.timber, 0, .60, 0, 5.9, 1.1, 1.0);
  attachBox(cafe, mat.cream, 0, 1.18, 0, 6.1, .11, 1.18);
  attachBox(cafe, mat.dark, 1.9, 1.47, .1, .75, .45, .56);
  attachBox(cafe, mat.metal, -1.8, 1.40, .08, .70, .40, .52);
  signage(cafe, 'SKY CAFE', 0, 2.23, .24, 2.7, .65);
  interactive(cafe, { id: 'cafe-counter', kind: 'cafe', label: 'カフェ', floor: 58, x: 9.7, z: -9.4 });
  solid(58, 9.7, -9.4, 5.9, 1.0);
  const staff = new THREE.Group();
  cylinder(staff, mat.trim, 0, .54, 0, .16, .95);
  attachBox(staff, mat.cream, 0, 1.18, 0, .46, .56, .25);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.15, 16, 12), mat.skin); head.position.y = 1.65; staff.add(head);
  staff.position.set(9.4, 0, -10.6); root.add(staff);

  // A viewing panel and a compact retail counter suggest their actual room functions.
  const shop = new THREE.Group(); attachBox(shop, mat.timber, 0, .6, 0, 4.4, 1.15, .85);
  attachBox(shop, mat.cream, 0, 1.2, 0, 4.5, .09, .95);
  signage(shop, 'SHOP', 0, 2.0, .2, 1.65, .51);
  shop.position.set(9.5, floorHeight(59), -9.5); root.add(shop); solid(59, 9.5, -9.5, 4.4, .85);

  const observatory = new THREE.Group();
  attachBox(observatory, mat.trim, 0, .59, 0, 2.6, 1.10, .8);
  attachBox(observatory, mat.cream, 0, 1.17, 0, 2.75, .085, .87);
  signage(observatory, 'OBSERVATORY', 0, 2, .17, 2.35, .55);
  observatory.position.set(9.5, floorHeight(60), -9.5); root.add(observatory);
  solid(60, 9.5, -9.5, 2.6, .8);

  function walkable(floor, x, z) {
    if (!LEVELS.includes(floor) || !Number.isFinite(x) || !Number.isFinite(z)) return false;
    if (Math.abs(x) > WIDTH / 2 - .30 || Math.abs(z) > DEPTH / 2 - .30) return false;
    return floor === 58 || Math.abs(x) >= VOID_X + .27 || Math.abs(z) >= VOID_Z + .27;
  }
  function spawn(floor) {
    const safeFloor = LEVELS.includes(floor) ? floor : 60;
    return new THREE.Vector3(-10, floorHeight(safeFloor), -8.4);
  }
  function setItem(id, state) {
    const object = objects.get(id);
    if (!object || !state || object.kind !== 'item') return;
    if ([state.x, state.y, state.z].every(Number.isFinite)) {
      object.mesh.position.set(state.x, state.y, state.z);
      // Geometry identity remains stable; subsequent interactions follow the moved object.
      const floor = Math.floor((state.y + .15) / FLOOR_STEP) + 58;
      object.floor = Math.min(61, Math.max(58, floor));
    }
    if (Number.isFinite(state.yaw)) object.mesh.rotation.y = state.yaw;
    if (typeof state.broken === 'boolean') object.mesh.visible = !state.broken;
  }

  return { interactables, colliders, floorHeight, spawn, spawnYaw: -Math.PI/2, spawnPitch: -.15, walkable, update() {}, setItem };
}
