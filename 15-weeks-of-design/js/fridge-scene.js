import * as THREE from '../vendor/three.module.js';
import { createFridgeMascot } from './fridge-mascot.js';

// The refrigerator follows Vivian's physical board: 3 / 4 / 3 / 3 / 2 magnets.
// All artwork is the same texture used for the fifteen planet souvenirs.
const C = {
  wall: 0xf1b8ce, wallLow: 0xe49bb7, pink: 0xe78ead, rose: 0xc26a92,
  blue: 0xa9d8ef, blueEdge: 0x78b3d1, blueShadow: 0x5796b6,
  cream: 0xfff4df, tile: 0xeec3d2, white: 0xfffcf3, ink: 0x20355f,
  chrome: 0xc5d4dc, gold: 0xe8bf71, yellow: 0xffd944, mint: 0x90d4bd
};
const clamp = THREE.MathUtils.clamp;
const up = new THREE.Vector3(0, 1, 0);
const frontZ = .79;
const rows = [
  { y: 5.10, x: [-1.03, 0, 1.03], size: .80 },
  { y: 3.38, x: [-1.30, -.435, .435, 1.30], size: .74 },
  { y: 2.44, x: [-.99, .02, 1.03], size: .78 },
  { y: 1.49, x: [-1.03, 0, 1.03], size: .78 },
  { y: .56, x: [-.53, .53], size: .77 }
];

function roundedShape(w, h, radius) {
  const r = Math.min(radius, w / 2, h / 2), x = -w / 2, y = -h / 2;
  const s = new THREE.Shape();
  s.moveTo(x + r, y); s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function material(color, options = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: .55, metalness: .03, ...options });
}

function addMesh(parent, geometry, mat, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true;
  parent.add(mesh); return mesh;
}

function slab(parent, width, height, depth, radius, mat, x, y, z, bevel = .025, curves = 6) {
  const geometry = new THREE.ExtrudeGeometry(roundedShape(width, height, radius), {
    depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel,
    bevelSegments: bevel > .05 ? 3 : 2, steps: 1, curveSegments: curves
  });
  geometry.translate(0, 0, -depth / 2);
  return addMesh(parent, geometry, mat, x, y, z);
}

function box(parent, w, h, d, mat, x, y, z) {
  return addMesh(parent, new THREE.BoxGeometry(w, h, d), mat, x, y, z);
}

function ball(parent, x, y, z, sx, sy, sz, mat) {
  const m = addMesh(parent, new THREE.SphereGeometry(1, 16, 12), mat, x, y, z);
  m.scale.set(sx, sy, sz); return m;
}

function tube(parent, points, radius, mat) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  return addMesh(parent, new THREE.TubeGeometry(curve, 20, radius, 8, false), mat);
}

function texturePlane(parent, width, height, texture, x, y, z, options = {}) {
  const mat = new THREE.MeshBasicMaterial({ map: texture, transparent: true, toneMapped: false, ...options });
  const m = addMesh(parent, new THREE.PlaneGeometry(width, height), mat, x, y, z);
  m.castShadow = false; m.receiveShadow = false; return m;
}

function textTexture(text, { width = 512, height = 128, color = '#587d97', size = 76, spacing = 0, stroke = null } = {}) {
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.font = `500 ${size}px "Fredoka", Arial, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; }
  if (spacing) {
    const chars = [...text], widths = chars.map(c => ctx.measureText(c).width);
    let cursor = (width - widths.reduce((a, b) => a + b, 0) - spacing * (chars.length - 1)) / 2;
    chars.forEach((c, i) => {
      const x = cursor + widths[i] / 2;
      if (stroke) ctx.strokeText(c, x, height * .52);
      ctx.fillText(c, x, height * .52); cursor += widths[i] + spacing;
    });
  } else {
    if (stroke) ctx.strokeText(text, width / 2, height / 2);
    ctx.fillText(text, width / 2, height / 2);
  }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function roundedRing(size, radius, thickness) {
  const outer = roundedShape(size, size, radius);
  const inner = roundedShape(size - thickness * 2, size - thickness * 2, Math.max(.02, radius - thickness));
  const hole = new THREE.Path();
  // ShapeGeometry accepts the inner contour as a path and reverses the winding.
  hole.curves = inner.curves; hole.currentPoint.copy(inner.currentPoint); outer.holes.push(hole);
  return new THREE.ShapeGeometry(outer, 6);
}

function makeMagnet(parent, index, texture, size) {
  const group = new THREE.Group(); group.name = `Week ${index + 1} magnet`; parent.add(group);
  const edge = material(0xd5e8ee, { roughness: .28, metalness: .10 });
  const back = slab(group, size, size, .075, .045, edge, 0, 0, 0, .014);
  back.name = `Week ${index + 1} rounded magnet edge`;
  const geometry = new THREE.ShapeGeometry(roundedShape(size - .012, size - .012, .04), 6);
  const positions = geometry.attributes.position;
  const uv = new Float32Array(positions.count * 2);
  for (let i = 0; i < positions.count; i++) {
    uv[i * 2] = positions.getX(i) / (size - .012) + .5;
    uv[i * 2 + 1] = positions.getY(i) / (size - .012) + .5;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const face = addMesh(group, geometry, new THREE.MeshBasicMaterial({
    map: texture || null, color: texture ? 0xffffff : C.cream, toneMapped: false
  }), 0, 0, .055);
  face.castShadow = false; face.receiveShadow = false;
  face.name = `Week ${index + 1} original souvenir art`;
  face.userData.textureDepthBias = .035;
  return group;
}

function buildKitchen(scene, software) {
  const kitchen = new THREE.Group(); kitchen.name = 'Pastel pink kitchen'; scene.add(kitchen);
  const wall = material(C.wall, { roughness: .97 });
  const lower = material(C.wallLow, { roughness: .9 });
  box(kitchen, 40, 18, .2, wall, 0, 7.5, -3.1);
  box(kitchen, 40, 2.55, .08, lower, 0, 1.25, -2.94);
  box(kitchen, 40, .08, .15, material(C.cream), 0, 2.55, -2.87);
  box(kitchen, 40, .13, .17, material(C.cream), 0, .04, -2.84);
  const floorBase = addMesh(kitchen, new THREE.PlaneGeometry(40, 30), material(C.cream), 0, -.075, 7);
  floorBase.rotation.x = -Math.PI / 2; floorBase.castShadow = false;
  const tileMat = material(C.tile, { roughness: .92 });
  const tileGeo = new THREE.PlaneGeometry(1.45, 1.45);
  for (let x = -9; x <= 9; x++) for (let z = -3; z < 10; z++) {
    if ((x + z) % 2) continue;
    const tile = addMesh(kitchen, tileGeo, tileMat, x * 1.5, -.067, z * 1.5);
    tile.rotation.x = -Math.PI / 2; tile.castShadow = false;
  }
  const cabinetMat = material(C.pink), insetMat = material(0xf0a6c2), counterMat = material(C.white, { roughness: .45 });
  const knobMat = material(C.gold, { roughness: .3, metalness: .25 });
  for (const sign of [-1, 1]) {
    const cabinet = new THREE.Group(); cabinet.name = sign < 0 ? 'Left pink cupboards' : 'Right pink cupboards';
    cabinet.position.set(sign * 4.65, 0, -1.75); kitchen.add(cabinet);
    slab(cabinet, 3.9, 2.02, 1.28, .08, cabinetMat, 0, 1.12, 0, .025);
    slab(cabinet, 4.1, .17, 1.52, .06, counterMat, 0, 2.22, .03, .02);
    for (const x of [-1.30, 0, 1.30]) {
      slab(cabinet, 1.15, 1.72, .055, .045, insetMat, x, 1.15, .68, .008);
      slab(cabinet, .95, 1.50, .014, .025, cabinetMat, x, 1.15, .72, .005);
      ball(cabinet, x + .37, 1.66, .79, .045, .045, .055, knobMat);
    }
    box(cabinet, 3.65, .14, .85, material(C.rose), 0, .12, -.06);
  }
  // A simple high window and soft curtains give the pink room a welcoming kitchen scale.
  const window = new THREE.Group(); window.name = 'Kitchen window'; window.position.set(-4.60, 4.65, -2.90); kitchen.add(window);
  slab(window, 2.75, 2.60, .08, .07, material(C.cream), 0, 0, 0, .02);
  slab(window, 2.48, 2.33, .03, .015, new THREE.MeshBasicMaterial({ color: 0xb6e7f2 }), 0, 0, .07, 0);
  box(window, .07, 2.38, .04, material(C.white), 0, 0, .13);
  box(window, 2.51, .07, .04, material(C.white), 0, 0, .13);
  const curtainMat = material(0xe88fb2, { roughness: .94 });
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const panel = slab(window, .19, 2.70, .12, .07, curtainMat, sign * (1.23 + i * .12), -.01, .23, .014);
      panel.rotation.z = -sign * .025;
    }
  }
  tube(window, [[-1.72, 1.48, .20], [0, 1.48, .20], [1.72, 1.48, .20]], .025, material(C.gold));
  // A few quiet sculpted utensils; they stay outside the fridge's interactive face.
  const mint = material(C.mint, { roughness: .4 });
  const kettle = new THREE.Group(); kettle.name = 'Mint kettle'; kettle.position.set(-4.9, 2.42, -.94); kitchen.add(kettle);
  ball(kettle, 0, .22, 0, .31, .30, .27, mint);
  addMesh(kettle, new THREE.CylinderGeometry(.24, .26, .05, 20), material(C.cream), 0, .48, 0);
  ball(kettle, 0, .54, 0, .06, .055, .06, knobMat);
  tube(kettle, [[-.18, .30, 0], [-.44, .34, 0], [-.42, .65, 0], [0, .74, 0], [.26, .54, 0]], .035, knobMat);
  tube(kettle, [[.17, .20, 0], [.37, .29, 0], [.43, .43, 0]], .055, mint);
  const cupMat = material(0xffd97d);
  addMesh(kitchen, new THREE.CylinderGeometry(.18, .14, .35, 18), cupMat, -3.72, 2.50, -.99);
  tube(kitchen, [[-3.57, 2.60, -.99], [-3.42, 2.60, -.99], [-3.41, 2.42, -.99], [-3.57, 2.40, -.99]], .025, cupMat);
  if (!software) {
    const warm = new THREE.PointLight(0xffe8cf, .8, 11); warm.position.set(-4.2, 5.1, 2); scene.add(warm);
  }
  return kitchen;
}

export function createFridgeScene({ textures = [], software = false } = {}) {
  const scene = new THREE.Scene(); scene.name = 'Fridge souvenir mini-game'; scene.background = new THREE.Color(C.wall);
  const camera = new THREE.PerspectiveCamera(34, 1, .1, 150); camera.name = 'Fridge game camera';
  scene.add(new THREE.HemisphereLight(0xfffaf5, 0xc4a4b4, 2.3));
  const key = new THREE.DirectionalLight(0xfff5e7, 2.7); key.position.set(-5, 10, 12); key.castShadow = !software;
  key.shadow.mapSize.set(1024, 1024); key.shadow.camera.left = -8; key.shadow.camera.right = 8;
  key.shadow.camera.top = 9; key.shadow.camera.bottom = -5; key.shadow.camera.near = 1; key.shadow.camera.far = 35;
  key.shadow.bias = -.0003; key.shadow.normalBias = .025; scene.add(key, key.target);
  key.target.position.set(0, 3.0, 0);
  const fill = new THREE.DirectionalLight(0xe6f7ff, 1.25); fill.position.set(7, 5, 10); scene.add(fill);
  buildKitchen(scene, software);

  const fridge = new THREE.Group(); fridge.name = 'Sky blue SMEG refrigerator'; scene.add(fridge);
  const casingMat = material(C.blueEdge, { roughness: .33, metalness: .12 });
  const doorMat = material(C.blue, { roughness: .34, metalness: .04 });
  const chrome = material(C.chrome, { roughness: .22, metalness: .55 });
  const seamMat = material(C.blueShadow, { roughness: .65 });
  slab(fridge, 3.75, 6.50, 1.16, .34, casingMat, 0, 3.35, -.10, .08, 9).name = 'Rounded refrigerator shell';
  const upperDoor = slab(fridge, 3.62, 2.23, .17, .27, doorMat, 0, 5.40, .59, .09, 9);
  upperDoor.name = 'Freezer door';
  const lowerDoor = slab(fridge, 3.62, 4.04, .17, .17, doorMat, 0, 2.195, .59, .08, 9);
  lowerDoor.name = 'Main refrigerator door';
  slab(fridge, 3.58, .033, .08, .015, chrome, 0, 4.243, .692, .005);
  slab(fridge, 3.57, .038, .06, .015, seamMat, 0, 4.212, .688, .005);
  for (const sign of [-1, 1]) {
    ball(fridge, sign * 1.38, .10, -.12, .21, .14, .30, chrome);
    for (const yy of [2.04, 5.40]) {
      slab(fridge, .06, .31, .15, .025, chrome, sign * 1.875, yy, .37, .01);
    }
  }
  for (let j = 0; j < 5; j++) {
    slab(fridge, 3.48, .022, .055, .01, chrome, 0, .19 + j * .047, .735, .004);
  }
  // The photographed horizontal handles straddle the two-door seam.
  for (const yy of [4.48, 3.99]) {
    for (const xx of [-1.34, -.21]) slab(fridge, .15, .14, .12, .04, chrome, xx, yy, .79, .018);
    tube(fridge, [[-1.36, yy, .87], [-1.18, yy + .045, 1.0], [-.38, yy + .045, 1.0], [-.18, yy, .87]], .055, chrome);
    tube(fridge, [[-1.29, yy + .033, 1.01], [-.93, yy + .067, 1.04], [-.37, yy + .041, 1.01]], .012, material(0xf5fcff, { metalness: .35, roughness: .2 }));
  }
  // Native canvas lettering makes the silver logo crisp in both renderers.
  const logo = textTexture('SMEG', { width: 768, height: 128, size: 86, spacing: 48, color: '#7b8fa0', stroke: '#dcecf2' });
  texturePlane(fridge, 1.61, .265, logo, 0, 6.055, .79);

  const magnets = [], slots = [], positions = [];
  const activeColor = new THREE.Color(C.yellow), quietColor = new THREE.Color(0x74a8c3);
  let index = 0;
  for (const row of rows) for (const x of row.x) {
    const i = index++, size = row.size;
    const position = new THREE.Vector3(x, row.y, frontZ + .065);
    const magnet = makeMagnet(fridge, i, textures[i], size);
    magnet.position.copy(position); magnet.rotation.z = [0, -.016, .018, -.027, .01, -.017, .018, .012, -.015, .016, -.018, .014, -.022, -.025, .014][i];
    magnet.visible = false; magnets.push(magnet); positions.push(position);
    const slot = new THREE.Group(); slot.name = `Week ${i + 1} placement slot`; slot.position.copy(position); slot.position.z -= .035; fridge.add(slot);
    const outline = addMesh(slot, roundedRing(size + .035, .055, .018), new THREE.MeshBasicMaterial({
      color: quietColor, transparent: true, opacity: .22, depthWrite: false, toneMapped: false
    })); outline.castShadow = false; outline.receiveShadow = false;
    const label = texturePlane(slot, .30, .30, textTexture(String(i + 1).padStart(2, '0'), {
      width: 128, height: 128, size: 70, color: '#487b9d'
    }), 0, 0, .003, { opacity: .28, depthWrite: false });
    slots.push({ group: slot, outline, label, size });
  }
  const mascotAnchor = new THREE.Group(); mascotAnchor.name = 'Lower left Vivian mascot anchor'; scene.add(mascotAnchor);
  const mascot = createFridgeMascot(); mascotAnchor.add(mascot);
  const mascotHeight = mascot.userData.height || new THREE.Box3().setFromObject(mascot).getSize(new THREE.Vector3()).y || 1.175;
  // A soft oval under the mascot remains visible with the Canvas fallback, too.
  const mascotShadow = addMesh(mascotAnchor, new THREE.CircleGeometry(.36, 32), new THREE.MeshBasicMaterial({
    color: 0xc76c9e, opacity: .18, transparent: true, depthWrite: false
  }), 0, .014, -.01);
  mascotShadow.rotation.x = -Math.PI / 2; mascotShadow.scale.set(1.1, .6, 1); mascotShadow.castShadow = false;

  let placed = 0, viewportWidth = 1, viewportHeight = 1, time = 0, snap = null;
  const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2();
  const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  function screenWorld(x, y, z) {
    const ndc = new THREE.Vector3(x / viewportWidth * 2 - 1, 1 - y / viewportHeight * 2, .5).unproject(camera);
    const direction = ndc.sub(camera.position).normalize();
    return camera.position.clone().addScaledVector(direction, (z - camera.position.z) / direction.z);
  }

  function resize(width, height) {
    viewportWidth = Math.max(1, width); viewportHeight = Math.max(1, height);
    const mobile = width < 760;
    const tray = mobile ? clamp(height * .29, 220, 270) + 12 : clamp(width * .22, 300, 360) + 48;
    const top = mobile ? 90 : 100;
    const bottom = mobile ? height - tray - 7 : height - 22;
    const availableWidth = mobile ? width - 18 : width - tray - 28;
    const availableHeight = Math.max(180, bottom - top);
    const targetX = mobile ? width * .5 : (width - tray) * .5;
    const targetY = (top + bottom) * .5;
    const viewHeight = Math.max(6.95 * height / availableHeight, 4.1 * height / availableWidth);
    camera.aspect = width / height;
    const distance = viewHeight / (2 * tan) + frontZ;
    camera.position.set((.5 - targetX / width) * viewHeight * camera.aspect, 3.33 + (targetY / height - .5) * viewHeight, distance);
    camera.lookAt(camera.position.x, camera.position.y, 0);
    camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
    const mascotPixels = mobile ? Math.min(105, availableHeight * .27) : Math.min(155, availableHeight * .21);
    const mascotZ = 2.0;
    const mascotScale = (2 * (camera.position.z - mascotZ) * tan * mascotPixels / height) / mascotHeight;
    mascotAnchor.scale.setScalar(mascotScale);
    const mascotX = mobile ? Math.max(35, width * .09) : Math.max(72, Math.min(122, (width - tray) * .105));
    const mascotPoint = screenWorld(mascotX, bottom - 2, mascotZ);
    mascotAnchor.position.copy(mascotPoint);
    mascotAnchor.rotation.y = mobile ? .10 : .13;
    scene.updateMatrixWorld(true);
  }

  function setProgress(count, animateIndex = -1) {
    placed = clamp(Math.trunc(Number(count) || 0), 0, 15);
    scene.userData.fridgeCount = placed;
    for (let i = 0; i < 15; i++) {
      magnets[i].visible = i < placed;
      magnets[i].position.copy(positions[i]); magnets[i].scale.setScalar(1);
      slots[i].group.visible = i >= placed;
      slots[i].outline.material.color.copy(i === placed ? activeColor : quietColor);
      slots[i].outline.material.opacity = i === placed ? .92 : .19;
      slots[i].label.material.opacity = i === placed ? .90 : .28;
    }
    snap = animateIndex >= 0 && animateIndex < placed ? { index: animateIndex, at: time } : null;
    if (snap) {
      magnets[snap.index].position.z += .48;
      magnets[snap.index].scale.setScalar(.70);
    }
  }

  function setReaction(kind) { mascot.userData.setReaction?.(kind); scene.userData.reaction = kind; }
  function reset() { snap = null; setProgress(0); setReaction('idle'); }

  function update(dt, t) {
    time = t;
    mascot.userData.update?.(t, dt);
    if (placed < 15) {
      const active = slots[placed], pulse = .5 + Math.sin(t * 3.7) * .5;
      active.outline.material.opacity = .66 + pulse * .29;
      active.outline.scale.setScalar(1.01 + pulse * .025);
    }
    if (snap) {
      const p = clamp((t - snap.at) / .56, 0, 1), eased = 1 - Math.pow(1 - p, 3);
      const magnet = magnets[snap.index];
      magnet.position.copy(positions[snap.index]);
      magnet.position.z += (1 - eased) * .48;
      const scale = .70 + eased * .30 + Math.sin(p * Math.PI) * .075;
      magnet.scale.setScalar(scale);
      if (p >= 1) { magnet.scale.setScalar(1); snap = null; }
    }
  }

  function getSlotScreenRect(index, width = viewportWidth, height = viewportHeight) {
    if (!positions[index]) return null;
    scene.updateMatrixWorld(true); camera.updateMatrixWorld(true);
    const p = positions[index], s = slots[index].size / 2;
    const points = [[-s, -s], [-s, s], [s, -s], [s, s]].map(([x, y]) => new THREE.Vector3(p.x + x, p.y + y, p.z + .06).applyMatrix4(fridge.matrixWorld).project(camera));
    const xs = points.map(v => (v.x * .5 + .5) * width), ys = points.map(v => (.5 - v.y * .5) * height);
    const left = Math.min(...xs), top = Math.min(...ys), right = Math.max(...xs), bottom = Math.max(...ys);
    return { x: left, y: top, left, top, right, bottom, width: right - left, height: bottom - top, cx: (left + right) / 2, cy: (top + bottom) / 2 };
  }

  function containsDrop(clientX, clientY, width = viewportWidth, height = viewportHeight) {
    pointer.set(clientX / width * 2 - 1, 1 - clientY / height * 2);
    camera.updateMatrixWorld(true); scene.updateMatrixWorld(true);
    raycaster.setFromCamera(pointer, camera);
    return raycaster.intersectObjects([upperDoor, lowerDoor], false).length > 0;
  }

  resize(typeof innerWidth === 'number' ? innerWidth : 1280, typeof innerHeight === 'number' ? innerHeight : 800);
  reset();
  return { scene, camera, resize, update, setProgress, setReaction, reset, getSlotScreenRect, containsDrop };
}
