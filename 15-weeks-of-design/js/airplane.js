import * as THREE from '../vendor/three.module.js';

// A small open-cockpit toy airplane. Local +Z is the nose, +Y is up, and
// the three wheels meet Y=0. All animation stays inside the returned Group.
const COLORS = {
  pink: 0xe990ad, rose: 0xc8668d, mint: 0x83cdb8, mintDark: 0x4b9e91,
  cream: 0xffefcf, gold: 0xe9bd5b, plum: 0x624473, lilac: 0xb3a0d2,
  tire: 0x303040, inside: 0x59455c
};
const materials = new Map();
const sphereGeometry = new THREE.SphereGeometry(1, 16, 10);
const UP = new THREE.Vector3(0, 1, 0);

function material(color) {
  if (!materials.has(color)) materials.set(color, new THREE.MeshStandardMaterial({ color, roughness: .77, metalness: .025 }));
  return materials.get(color);
}

function mesh(parent, geometry, color, x = 0, y = 0, z = 0) {
  const object = new THREE.Mesh(geometry, material(color));
  object.position.set(x, y, z); object.castShadow = true; object.receiveShadow = true;
  parent.add(object); return object;
}

function ball(parent, position, scale, color) {
  const object = mesh(parent, sphereGeometry, color, ...position);
  object.scale.set(...scale); return object;
}

function cylinder(parent, radius, length, color, position, segments = 16) {
  return mesh(parent, new THREE.CylinderGeometry(radius, radius, length, segments), color, ...position);
}

function rod(parent, a, b, radius, color) {
  const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b);
  const direction = end.clone().sub(start);
  const object = cylinder(parent, radius, direction.length(), color, start.clone().add(end).multiplyScalar(.5).toArray(), 10);
  object.quaternion.setFromUnitVectors(UP, direction.normalize()); return object;
}

function roundedPrism(parent, shape, depth, color) {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelSize: .009, bevelThickness: .008,
    bevelSegments: 2, steps: 1, curveSegments: 5
  });
  geometry.translate(0, 0, -depth / 2);
  return mesh(parent, geometry, color);
}

function makeFuselage(parent) {
  // z / horizontal radius / vertical radius. The omitted upper faces form a
  // real opening; a solid oval body would cover the seated avatar's torso.
  const sections = [
    [-.82,.025,.047], [-.66,.089,.116], [-.47,.155,.174],
    [-.28,.202,.205], [-.04,.242,.240], [.20,.250,.250],
    [.38,.237,.238], [.61,.205,.212], [.74,.165,.178]
  ];
  const segments = 24, positions = [], indices = [];
  for (const [z, rx, ry] of sections) {
    for (let j = 0; j <= segments; j++) {
      const a = j / segments * Math.PI * 2;
      positions.push(Math.sin(a) * rx, .49 + Math.cos(a) * ry, z);
    }
  }
  for (let row = 0; row < sections.length - 1; row++) {
    for (let j = 0; j < segments; j++) {
      if ((row === 3 || row === 4) && (j < 3 || j >= 21)) continue;
      const a = row * (segments + 1) + j, b = a + segments + 1;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  mesh(parent, geometry, COLORS.pink).name = 'Rounded open cockpit fuselage';
  ball(parent, [0,.49,-.82], [.027,.049,.032], COLORS.rose);

  const rim = [], angle = Math.PI / 4;
  const sectionPoint = ([z, rx, ry], a) => new THREE.Vector3(Math.sin(a) * rx, .49 + Math.cos(a) * ry, z);
  // Rear arch, right rail, front arch, left rail.
  for (let i = 0; i <= 8; i++) rim.push(sectionPoint(sections[3], -angle + i / 8 * angle * 2));
  rim.push(sectionPoint(sections[4], angle), sectionPoint(sections[5], angle));
  for (let i = 1; i <= 8; i++) rim.push(sectionPoint(sections[5], angle - i / 8 * angle * 2));
  rim.push(sectionPoint(sections[4], -angle));
  const curve = new THREE.CatmullRomCurve3(rim, true, 'centripetal');
  mesh(parent, new THREE.TubeGeometry(curve, 48, .012, 6, true), COLORS.cream).name = 'Cockpit rim';

  mesh(parent, new THREE.BoxGeometry(.29,.035,.42), COLORS.inside, 0,.427,-.035);
  ball(parent, [0,.457,-.07], [.128,.028,.151], COLORS.plum);
  ball(parent, [0,.564,-.258], [.123,.114,.031], COLORS.plum);
  // A small opaque instrument panel sits below the pilot's line of sight.
  ball(parent, [0,.598,.170], [.124,.060,.024], COLORS.inside);
}

function makeWing(parent) {
  const shape = new THREE.Shape();
  shape.moveTo(-1.025,-.05);
  shape.quadraticCurveTo(-1.055,.075,-.96,.14);
  shape.lineTo(-.24,.25); shape.lineTo(.24,.25); shape.lineTo(.96,.14);
  shape.quadraticCurveTo(1.055,.075,1.025,-.05);
  shape.lineTo(.96,-.20); shape.lineTo(.22,-.27); shape.lineTo(-.22,-.27); shape.lineTo(-.96,-.20);
  shape.quadraticCurveTo(-1.03,-.16,-1.025,-.05);
  const wing = roundedPrism(parent, shape, .038, COLORS.mint);
  wing.rotation.x = Math.PI / 2; wing.position.set(0,.443,.015); wing.name = 'Broad rounded mint wings';
  for (const sign of [-1, 1]) {
    cylinder(parent, .079, .006, COLORS.cream, [sign*.72,.475,-.023], 20);
    cylinder(parent, .044, .008, COLORS.gold, [sign*.72,.480,-.023], 16);
    // Short cream tip marks keep the silhouette graphic at presentation size.
    const stripe = mesh(parent, new THREE.BoxGeometry(.030,.007,.220), COLORS.cream, sign*.916,.477,-.020);
    stripe.rotation.y = -sign*.12;
  }
}

function makeTail(parent) {
  const horizontal = new THREE.Shape();
  horizontal.moveTo(-.365,-.10);
  horizontal.quadraticCurveTo(-.415,.015,-.338,.086);
  horizontal.lineTo(0,.133); horizontal.lineTo(.338,.086);
  horizontal.quadraticCurveTo(.415,.015,.365,-.10);
  horizontal.quadraticCurveTo(0,-.153,-.365,-.10);
  const stabilizer = roundedPrism(parent, horizontal, .026, COLORS.lilac);
  stabilizer.rotation.x = Math.PI / 2; stabilizer.position.set(0,.555,-.630);
  stabilizer.name = 'Horizontal tail';

  const vertical = new THREE.Shape();
  vertical.moveTo(-.185,0); vertical.lineTo(.135,0);
  vertical.quadraticCurveTo(.055,.058,.027,.138);
  vertical.lineTo(-.020,.286);
  vertical.quadraticCurveTo(-.080,.385,-.151,.316);
  vertical.quadraticCurveTo(-.190,.223,-.185,0);
  const fin = roundedPrism(parent, vertical, .033, COLORS.mint);
  fin.rotation.y = -Math.PI / 2; fin.position.set(0,.545,-.630); fin.name = 'Rounded tail fin';
  // Golden fin badge is a dimensional disc, without any texture dependency.
  for (const sign of [-1,1]) {
    const badge = cylinder(parent,.044,.006,COLORS.gold,[sign*.027,.750,-.702],16);
    badge.rotation.z = Math.PI / 2;
  }
}

function makeGear(parent) {
  for (const sign of [-1,1]) {
    rod(parent,[sign*.155,.357,.150],[sign*.287,.100,.256],.014,COLORS.gold);
    const tire = cylinder(parent,.100,.075,COLORS.tire,[sign*.290,.100,.260],20);
    tire.rotation.z = Math.PI / 2;
    const hub = cylinder(parent,.043,.081,COLORS.gold,[sign*.290,.100,.260],16);
    hub.rotation.z = Math.PI / 2;
  }
  rod(parent,[0,.385,-.584],[0,.055,-.680],.010,COLORS.gold);
  const wheel = cylinder(parent,.055,.050,COLORS.tire,[0,.055,-.680],16);
  wheel.rotation.z = Math.PI / 2;
}

/**
 * Returns an airplane whose wheels touch local ground Y=0.
 * Board with seat.add(traveler), traveler.position.set(0,0,0),
 * traveler.quaternion.identity(), and traveler.scale.setScalar(1).
 * The seat already supplies the .55 avatar scale. Restore the original parent
 * and transforms when unboarding; root flight/bank transforms remain yours.
 */
export function createAirplane() {
  const plane = new THREE.Group(); plane.name = 'Vivian souvenir airplane';
  makeFuselage(plane); makeWing(plane); makeTail(plane); makeGear(plane);

  const cowl = cylinder(plane,.184,.127,COLORS.cream,[0,.490,.744],24);
  cowl.rotation.x = Math.PI / 2;
  const band = cylinder(plane,.186,.021,COLORS.gold,[0,.490,.799],24);
  band.rotation.x = Math.PI / 2;
  const propeller = new THREE.Group(); propeller.position.set(0,.490,.854);
  propeller.name = 'Spinning nose propeller'; plane.add(propeller);
  for (let i=0;i<3;i++) {
    const blade = new THREE.Group(); blade.rotation.z = i/3*Math.PI*2; propeller.add(blade);
    ball(blade,[0,.149,0],[.035,.132,.015],COLORS.plum);
    ball(blade,[0,.246,.001],[.033,.032,.016],COLORS.gold);
  }
  ball(propeller,[0,0,.019],[.070,.070,.085],COLORS.rose);

  const seat = new THREE.Group(); seat.name = 'Vivian pilot seat';
  seat.position.set(0,.460,-.045); seat.scale.setScalar(.55); plane.add(seat);
  plane.userData.seat = seat;
  plane.userData.seatPosition = seat.position.clone();
  plane.userData.seatScale = .55;
  plane.userData.propeller = propeller;
  plane.userData.forward = new THREE.Vector3(0,0,1);
  let previousTime = null;
  plane.userData.animate = (t, flying = true) => {
    const flight = typeof flying === 'number' ? THREE.MathUtils.clamp(flying,0,1) : flying ? 1 : 0;
    const dt = previousTime === null ? 0 : THREE.MathUtils.clamp(t-previousTime,0,.1);
    previousTime = t;
    propeller.rotation.z = (propeller.rotation.z + dt*(7+flight*50)) % (Math.PI*2);
  };
  plane.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(plane), size = bounds.getSize(new THREE.Vector3());
  plane.userData.dimensions = { wingspan:size.x, length:size.z, height:size.y };
  plane.userData.groundOffset = -bounds.min.y;
  return plane;
}
