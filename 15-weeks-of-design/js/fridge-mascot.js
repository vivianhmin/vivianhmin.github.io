import * as THREE from '../vendor/three.module.js';
import { createTraveler } from './models.js';

// The same traveler used on the planet, with local, temporary reactions.
// The outer group belongs to the scene; animation never changes its placement.
export function createFridgeMascot() {
  const root = new THREE.Group();
  root.name = 'Vivian fridge companion';
  const traveler = createTraveler();
  root.add(traveler);

  const rig = traveler.userData.body;
  const originalAnimate = traveler.userData.animate;
  const originalMouth = traveler.getObjectByName('Small pink closed smile');
  const eyes = [
    traveler.getObjectByName('Vivian left eye'),
    traveler.getObjectByName('Vivian right eye')
  ];
  const head = originalMouth?.parent;
  const arms = rig.children.filter(part => part.isGroup && Math.abs(part.position.y - .571) < .001);
  const ink = new THREE.MeshBasicMaterial({ color: 0x20202b, side: THREE.DoubleSide, toneMapped: false });
  const pink = new THREE.MeshBasicMaterial({ color: 0xf68fa4, side: THREE.DoubleSide, toneMapped: false });
  const white = new THREE.MeshBasicMaterial({ color: 0xfffbef, side: THREE.DoubleSide, toneMapped: false });
  const blue = new THREE.MeshBasicMaterial({ color: 0x53c7f5, side: THREE.DoubleSide, toneMapped: false });
  const tearLight = new THREE.MeshBasicMaterial({ color: 0xc4f3ff, side: THREE.DoubleSide, toneMapped: false });
  const faceZ = (x, y) => .058 + .190 * Math.sqrt(Math.max(.01, 1 - (x / .227) ** 2 - ((y + .012) / .229) ** 2));

  const joy = new THREE.Group();
  joy.name = 'Joyful drawn expression';
  const sadness = new THREE.Group();
  sadness.name = 'Tearful drawn expression';
  head.add(joy, sadness);
  joy.visible = sadness.visible = false;

  // Flat ribbons sit on the curved face rather than adding raised eyeballs.
  function faceStroke(parent, points, width, material = ink, offset = .030) {
    const curve = new THREE.CatmullRomCurve3(points.map(([x, y]) => new THREE.Vector3(x, y, 0)));
    const samples = curve.getPoints(24), positions = [], indices = [];
    for (let i = 0; i < samples.length; i++) {
      const prev = samples[Math.max(0, i - 1)], next = samples[Math.min(samples.length - 1, i + 1)];
      const tangent = next.clone().sub(prev).normalize();
      const nx = -tangent.y * width / 2, ny = tangent.x * width / 2;
      for (const s of [-1, 1]) {
        const x = samples[i].x + nx * s, y = samples[i].y + ny * s;
        positions.push(x, y, faceZ(x, y) + offset);
      }
      if (i < samples.length - 1) {
        const j = i * 2;
        indices.push(j, j + 2, j + 1, j + 1, j + 2, j + 3);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices); geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = false;
    parent.add(mesh);
    return mesh;
  }

  function faceShape(parent, shape, material, offset = .033) {
    const geometry = new THREE.ShapeGeometry(shape, 12);
    const positions = geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      positions.setZ(i, faceZ(positions.getX(i), positions.getY(i)) + offset);
    }
    positions.needsUpdate = true; geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = false;
    parent.add(mesh);
    return mesh;
  }

  for (const sign of [-1, 1]) {
    const x = sign * .086;
    faceStroke(joy, [[x - .046, -.005], [x - .025, .024], [x, .035], [x + .026, .024], [x + .046, -.005]], .0075);
    // Keep a lifted outer lash from Vivian's illustration when the eyes smile.
    faceStroke(joy, [[x + sign * .035, .012], [x + sign * .059, .028]], .005);
    faceStroke(sadness, [[x - .045, .027], [x - .019, .002], [x + .010, -.006], [x + .044, .015]], .0068);
    faceStroke(sadness, [[x - sign * .045, .069], [x - sign * .015, .084], [x + sign * .018, .075]], .0052);
    // Blue streams run below the closed crying eyes.
    faceStroke(sadness, [[x + sign * .020, -.018], [x + sign * .026, -.052], [x + sign * .031, -.085]], .013, blue, .035);
    faceStroke(sadness, [[x + sign * .018, -.020], [x + sign * .022, -.052], [x + sign * .027, -.075]], .0035, tearLight, .036);
    const drop = new THREE.Shape();
    const dx = x + sign * .031, dy = -.091;
    drop.moveTo(dx, dy + .016);
    drop.bezierCurveTo(dx - .008, dy + .003, dx - .014, dy - .006, dx - .009, dy - .015);
    drop.bezierCurveTo(dx - .004, dy - .024, dx + .011, dy - .022, dx + .012, dy - .011);
    drop.bezierCurveTo(dx + .012, dy - .003, dx + .005, dy + .009, dx, dy + .016);
    faceShape(sadness, drop, blue, .036);
  }

  const smile = new THREE.Shape();
  smile.moveTo(-.043, -.102);
  smile.quadraticCurveTo(0, -.122, .043, -.102);
  smile.bezierCurveTo(.040, -.143, .025, -.161, 0, -.160);
  smile.bezierCurveTo(-.027, -.160, -.039, -.140, -.043, -.102);
  faceShape(joy, smile, ink, .037);
  const teeth = new THREE.Shape();
  teeth.moveTo(-.033, -.111); teeth.quadraticCurveTo(0, -.124, .033, -.111);
  teeth.lineTo(.027, -.123); teeth.quadraticCurveTo(0, -.132, -.027, -.123); teeth.closePath();
  faceShape(joy, teeth, white, .038);
  const tongue = new THREE.Shape();
  tongue.moveTo(-.021, -.151); tongue.quadraticCurveTo(0, -.134, .021, -.151);
  tongue.quadraticCurveTo(0, -.162, -.021, -.151);
  faceShape(joy, tongue, pink, .039);
  faceStroke(sadness, [[-.032, -.133], [-.016, -.114], [.008, -.111], [.032, -.129]], .006);
  faceStroke(sadness, [[-.014, -.141], [.001, -.145], [.015, -.140]], .0045, pink, .032);

  let reaction = 'idle', startedAt = null, currentTime = 0;
  const lengths = { happy: 1.65, sad: 1.45, complete: 3.8 };
  function expression(next) {
    const pleased = next === 'happy' || next === 'complete' || next === 'happy-idle';
    const crying = next === 'sad';
    joy.visible = pleased; sadness.visible = crying;
    originalMouth.visible = !pleased && !crying;
    for (const eye of eyes) eye.visible = !pleased && !crying;
  }
  root.userData.setReaction = kind => {
    reaction = ['idle', 'happy', 'sad', 'complete'].includes(kind) ? kind : 'idle';
    startedAt = null;
    root.userData.reaction = reaction;
    expression(reaction);
  };
  root.userData.update = (t, dt = 0) => {
    currentTime = Number.isFinite(t) ? t : currentTime + Math.max(0, dt);
    if (startedAt === null) startedAt = currentTime;
    let age = Math.max(0, currentTime - startedAt);
    if (lengths[reaction] && age >= lengths[reaction]) {
      reaction = reaction === 'complete' ? 'happy-idle' : 'idle';
      root.userData.reaction = reaction; expression(reaction);
      startedAt = currentTime; age = 0;
    }
    const celebrating = reaction === 'happy' || reaction === 'complete';
    const cheerful = celebrating || reaction === 'happy-idle';
    const crying = reaction === 'sad';
    const ramp = celebrating ? Math.min(1, age / .12) : 0;
    originalAnimate(currentTime, false, ramp, cheerful);
    traveler.position.set(0, 0, 0); traveler.rotation.set(0, 0, 0);
    rig.rotation.set(0, 0, 0); head.rotation.x = 0;
    if (celebrating) {
      const bounce = Math.abs(Math.sin(age * (reaction === 'complete' ? 9.4 : 7.8)));
      traveler.position.y = bounce * .095 * ramp;
      traveler.rotation.z = Math.sin(age * 8) * .028;
    } else if (crying) {
      const rampSad = Math.min(1, age / .12);
      traveler.position.y = -.022 * rampSad;
      rig.rotation.x = .055 * rampSad;
      head.rotation.x = .09 * rampSad;
      head.rotation.z = Math.sin(age * 18) * .045;
      traveler.rotation.y = Math.sin(age * 20) * .035;
      for (const arm of arms) {
        arm.rotation.z = Math.sign(arm.position.x) * .035;
        arm.rotation.x = -.02;
      }
      sadness.scale.y = 1 + Math.sin(age * 13) * .025;
    } else {
      // Subtle breathing; keep the planet avatar's recognizable resting pose.
      traveler.position.y = Math.sin(currentTime * 2.3) * .006;
      sadness.scale.y = 1;
      if (reaction === 'happy-idle' && arms[1]) {
        arms[1].rotation.z = 1.05 + Math.sin(currentTime * 4) * .13;
      }
    }
  };
  root.userData.height = traveler.userData.height;
  root.userData.faceHeight = traveler.userData.faceHeight;
  root.userData.traveler = traveler;
  root.userData.reaction = 'idle';
  return root;
}
