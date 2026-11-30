import * as THREE from '../vendor/three.module.js';

// All models use +Y as up, +Z as front, and a ground-level origin.
const C = {
  mint: 0x78c9b1, sea: 0x52b8c7, teal: 0x227a78, pink: 0xf3a0b7,
  coral: 0xf14854, orange: 0xf39139, yellow: 0xf4d04a, cream: 0xfff1db,
  purple: 0x8961ad, plum: 0x62408c, blue: 0x405bc2, ink: 0x20202b,
  hair: 0x17191b, skin: 0xffdfc7, sand: 0xf7c749, white: 0xfffaf0
};
const materials = new Map();
const ballGeo = new THREE.SphereGeometry(1, 20, 14);
const yAxis = new THREE.Vector3(0, 1, 0);
function mat(color, extra = null) {
  if (extra) return new THREE.MeshStandardMaterial({ color, roughness: .8, metalness: .015, ...extra });
  if (!materials.has(color)) materials.set(color, new THREE.MeshStandardMaterial({ color, roughness: .8, metalness: .015 }));
  return materials.get(color);
}
function mesh(group, geo, color, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, color?.isMaterial ? color : mat(color));
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; group.add(m); return m;
}
function ball(group, x, y, z, sx, sy, sz, color) {
  const m = mesh(group, ballGeo, color, x, y, z); m.scale.set(sx, sy, sz); return m;
}
function box(group, w, h, d, color, x = 0, y = 0, z = 0) {
  return mesh(group, new THREE.BoxGeometry(w, h, d), color, x, y, z);
}
function cylinder(group, rt, rb, h, color, x = 0, y = 0, z = 0, segments = 24) {
  return mesh(group, new THREE.CylinderGeometry(rt, rb, h, segments), color, x, y, z);
}
function cone(group, r, h, color, x = 0, y = 0, z = 0, segments = 16) {
  return mesh(group, new THREE.ConeGeometry(r, h, segments), color, x, y, z);
}
function torus(group, radius, thickness, color, x = 0, y = 0, z = 0, arc = Math.PI * 2) {
  return mesh(group, new THREE.TorusGeometry(radius, thickness, 8, 48, arc), color, x, y, z);
}
function link(group, a, b, radius, color) {
  const av = new THREE.Vector3(...a), bv = new THREE.Vector3(...b), delta = bv.clone().sub(av);
  const m = cylinder(group, radius, radius, delta.length(), color);
  m.position.copy(av.add(bv).multiplyScalar(.5)); m.quaternion.setFromUnitVectors(yAxis, delta.normalize()); return m;
}
function line(group, points, radius, color, closed = false) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), closed, 'centripetal');
  return mesh(group, new THREE.TubeGeometry(curve, Math.max(16, points.length * 5), radius, 6, closed), color);
}
function roundedShape(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s;
}
function slab(group, w, h, d, r, color, x = 0, y = 0, z = 0) {
  const geo = new THREE.ExtrudeGeometry(roundedShape(w, h, r), { depth: d, bevelEnabled: true, bevelThickness: .007, bevelSize: .007, bevelSegments: 2, steps: 1, curveSegments: 5 });
  geo.translate(0, 0, -d / 2); return mesh(group, geo, color, x, y, z);
}
function triangle(group, points, depth, color) {
  const shape = new THREE.Shape(); points.forEach((p, i) => i ? shape.lineTo(...p) : shape.moveTo(...p)); shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }); g.translate(0, 0, -depth / 2); return mesh(group, g, color);
}
function texturedPlane(group, w, h, texture, x, y, z, crop = [0, 0, 1, 1]) {
  const geo = new THREE.PlaneGeometry(w, h), uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, crop[0] + uv.getX(i) * (crop[2] - crop[0]), crop[1] + uv.getY(i) * (crop[3] - crop[1]));
  uv.needsUpdate = true;
  return mesh(group, geo, new THREE.MeshStandardMaterial({ map: texture, roughness: .9, metalness: 0 }), x, y, z);
}

export function createTraveler() {
  const root = new THREE.Group(); root.name = 'Vivian traveler';
  const peachSkin = mat(0xffd9c3, { roughness: .82, metalness: 0 });
  const glossyEye = mat(0x09090b, { roughness: .22, metalness: 0 });
  const catchlightWhite = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const softReflection = new THREE.MeshBasicMaterial({ color: 0x9a9b98 });
  const rosyCheek = mat(0xff9eaa, { roughness: .86, metalness: 0 });
  const pinkLip = mat(0xf78f9e, { roughness: .68, metalness: 0 });
  const explorer = {
    shirt: 0xe5c995, collar: 0xf1dbaf, seam: 0xc4a373, shorts: 0xc2a274,
    hat: 0xddbb80, hatEdge: 0xba925c, leather: 0x805636,
    boot: 0x845338, sole: 0x533b2d, sock: 0xeee0bb, buckle: 0xe4bd63
  };
  const rig = new THREE.Group(); root.add(rig);
  const leftLeg = new THREE.Group(), rightLeg = new THREE.Group();
  const shortsGeo = new THREE.LatheGeometry([
    [0,-.075],[.050,-.075],[.070,-.068],[.075,-.045],
    [.076,.030],[.065,.059],[0,.063]
  ].map(p => new THREE.Vector2(...p)), 16);
  for (const [leg, sign] of [[leftLeg, -1], [rightLeg, 1]]) {
    leg.position.set(sign * .105, .30, 0); rig.add(leg);
    const shorts = mesh(leg, shortsGeo, explorer.shorts, 0, -.055, 0);
    shorts.scale.z = .95; shorts.name = 'Rounded khaki shorts';
    const cuff = cylinder(leg, .073, .073, .014, explorer.seam, 0, -.120, 0, 16); cuff.scale.z = .95;
    ball(leg, 0, -.146, .005, .047, .040, .045, peachSkin).name = 'Visible knee';
    cylinder(leg, .046, .046, .038, explorer.sock, 0, -.189, .005, 16);
    cylinder(leg, .061, .059, .064, explorer.boot, 0, -.221, .025, 16);
    ball(leg, 0, -.25, .055, .092, .059, .145, explorer.boot).name = 'Rounded brown boot';
    ball(leg, 0, -.291, .055, .094, .017, .146, explorer.sole);
    for (const y of [-.215,-.230]) line(leg, [[-.025,y,.153],[0,y+.003,.160],[.025,y,.153]], .0028, explorer.collar);
  }
  ball(rig, 0, .443, -.005, .178, .205, .135, explorer.shirt).name = 'Rounded explorer shirt';
  // A soft same-color hip bridge tucks the rounded shirt into the pants.
  // Its lower front recedes behind the pant fronts instead of flaring outward.
  ball(rig, 0, .305, -.002, .150, .065, .102, explorer.shirt).name = 'Rounded shirt-to-pants join';
  cylinder(rig, .059, .065, .085, peachSkin, 0, .654, .015, 16);
  const leftCollar = triangle(rig, [[-.010,.552],[-.090,.572],[-.067,.495]], .010, explorer.collar); leftCollar.position.z = .139;
  const rightCollar = triangle(rig, [[.010,.552],[.067,.495],[.090,.572]], .010, explorer.collar); rightCollar.position.z = .139;
  line(rig, [[0,.535,.133],[0,.443,.133],[0,.359,.124]], .0027, explorer.seam);
  for (const sign of [-1,1]) {
    slab(rig, .075, .074, .009, .012, explorer.seam, sign*.085, .464, .116).name = 'Explorer shirt pocket';
    slab(rig, .080, .029, .007, .008, explorer.shirt, sign*.085, .487, .131);
    ball(rig, sign*.085, .477, .146, .0048, .0048, .0025, explorer.leather);
  }
  for (const y of [.524,.443,.371]) ball(rig, .004, y, .139, .006, .006, .003, explorer.leather);
  const belt = cylinder(rig, .150, .150, .024, explorer.leather, 0, .323, -.002, 24); belt.scale.z = .70;
  box(rig, .044, .031, .008, explorer.buckle, 0, .323, .111);
  box(rig, .027, .015, .009, explorer.leather, 0, .323, .117);
  // One flat leather shoulder strap follows the shirt, rather than suspenders.
  const strapPositions = [], strapIndices = [], strapSteps = 12;
  const strapStart = new THREE.Vector2(-.137,.614), strapEnd = new THREE.Vector2(.210,.336);
  const across = new THREE.Vector2(-(strapEnd.y-strapStart.y),strapEnd.x-strapStart.x).normalize().multiplyScalar(.016);
  for (let i=0;i<=strapSteps;i++) {
    const p = new THREE.Vector2().lerpVectors(strapStart,strapEnd,i/strapSteps);
    for (const side of [-1,1]) {
      const x=p.x+across.x*side,y=p.y+across.y*side;
      const z=-.005+.135*Math.sqrt(Math.max(.04,1-(x/.178)**2-((y-.443)/.205)**2))+.023;
      strapPositions.push(x,y,z);
    }
    if(i<strapSteps) { const j=i*2; strapIndices.push(j,j+2,j+1,j+1,j+2,j+3); }
  }
  const strapGeo = new THREE.BufferGeometry(); strapGeo.setAttribute('position',new THREE.Float32BufferAttribute(strapPositions,3));
  strapGeo.setIndex(strapIndices); strapGeo.computeVertexNormals();
  mesh(rig,strapGeo,mat(explorer.leather,{roughness:.85,metalness:0,side:THREE.DoubleSide})).name = 'Diagonal leather shoulder strap';
  line(rig,[[-.137,.614,-.075],[-.10,.54,-.142],[.045,.422,-.142],[.185,.347,-.035]],.012,explorer.leather);
  const satchel = new THREE.Group(); satchel.name = 'Small explorer satchel'; satchel.position.set(.209,.347,.018); rig.add(satchel);
  ball(satchel,0,0,0,.080,.095,.055,explorer.leather);
  slab(satchel,.140,.073,.010,.018,explorer.boot,0,.047,.046);
  slab(satchel,.024,.044,.008,.004,explorer.buckle,0,.012,.064);
  link(rig,[.245,.374,.075],[.264,.331,.080],.004,explorer.buckle);
  const charm = new THREE.Group(); charm.position.set(.264,.300,.080); charm.scale.setScalar(.62); rig.add(charm);
  ball(charm, 0, 0, 0, .057, .06, .014, C.yellow);
  ball(charm, -.021, .014, .014, .006, .007, .006, C.ink); ball(charm, .021, .014, .014, .006, .007, .006, C.ink);
  line(charm, [[-.025, -.01, .016], [0, -.026, .018], [.025, -.01, .016]], .0045, C.ink);
  // Short sleeves reveal small forearms while retaining the original arm rig.
  const leftArm = new THREE.Group(), rightArm = new THREE.Group();
  const sleeveGeo = new THREE.LatheGeometry([[0,-.110],[.060,-.110],[.066,-.100],[.075,-.055],[.073,-.020],[.055,.015],[0,.020]].map(p=>new THREE.Vector2(...p)),16);
  for (const [arm, sign] of [[leftArm, -1], [rightArm, 1]]) {
    arm.position.set(sign * .164, .571, .01); rig.add(arm);
    const sleeve = mesh(arm,sleeveGeo,explorer.shirt,sign*.018,0,.015); sleeve.scale.z=.94;
    const cuff = cylinder(arm,.067,.067,.016,explorer.seam,sign*.018,-.107,.015,16); cuff.scale.z=.94;
    ball(arm,sign*.015,-.143,.043,.046,.058,.045,peachSkin);
    ball(arm, sign * .012, -.18, .07, .057, .063, .052, peachSkin);
    arm.rotation.z = sign * .08;
  }
  const head = new THREE.Group(); head.position.set(0, .78, .01); rig.add(head);
  ball(head, 0, .04, -.076, .251, .264, .225, C.hair);
  ball(head, 0, -.012, .058, .227, .229, .190, peachSkin).name = 'Rounded peach face';
  // The black crown remains continuous behind the straight fringe, including
  // when the camera looks down at the forehead.
  const hairCap = mesh(head, new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), C.hair, 0, .135, .015);
  hairCap.name = 'Continuous black hair cap';
  hairCap.scale.set(.229, .172, .206);
  const faceZ = (x, y) => .058 + .190 * Math.sqrt(Math.max(.01, 1 - (x / .227) ** 2 - ((y + .012) / .229) ** 2));
  const facePoint = (x, y, offset = .007) => [x, y, faceZ(x, y) + offset];
  const onFace = (x, y, offset = .003) => {
    const z = faceZ(x, y), group = new THREE.Group();
    group.position.set(x, y, z + offset);
    const normal = new THREE.Vector3(x / (.227 ** 2), (y + .012) / (.229 ** 2), (z - .058) / (.190 ** 2)).normalize();
    group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    head.add(group); return group;
  };
  for (const sign of [-1, 1]) {
    ball(head, sign * .221, -.025, .043, .045, .063, .037, peachSkin);
    line(head, [[sign * .218, -.044, .076], [sign * .219, -.023, .083], [sign * .230, -.013, .081], [sign * .240, -.026, .074]], .003, C.hair);
    // Vivian's drawn eyes: broad dark ovals, a narrow lower light crescent,
    // and a few lifted lashes. Each shallow eye follows the curved face.
    const eye = onFace(sign * .086, .012);
    eye.name = sign < 0 ? 'Vivian left eye' : 'Vivian right eye';
    ball(eye, 0, 0, 0, .061, .064, .014, C.hair);
    ball(eye, 0, 0, .003, .0575, .0605, .014, C.white);
    const pupil = ball(eye, sign * .004, .011, .016, .0505, .051, .0125, glossyEye);
    pupil.name = 'Large dark pupil';
    // Actual shallow white meshes keep the portrait's catchlights visible in
    // the game closeup, including the software renderer and night lighting.
    const catchlight = ball(eye, sign * .004 - .016, .032, .0285, .0085, .0095, .0032, catchlightWhite);
    catchlight.name = 'White eye catchlight';
    const reflection = ball(eye, sign * .041, .012, .025, .003, .010, .002, softReflection);
    reflection.name = 'Soft eye reflection';
    line(eye, [[sign * .049, .037, .014], [sign * .068, .049, .012], [sign * .079, .062, .008]], .0036, C.hair);
    line(eye, [[sign * .032, .056, .014], [sign * .042, .069, .013], [sign * .046, .080, .010]], .0034, C.hair);
    line(eye, [[sign * .007, .062, .014], [sign * .010, .074, .012], [sign * .009, .081, .009]], .0031, C.hair);
    line(eye, [[sign * .054, .007, .012], [sign * .066, .012, .011], [sign * .074, .021, .008]], .003, C.hair);
    line(eye, [[sign * .025, -.055, .009], [sign * .029, -.067, .008]], .0026, C.hair);
    line(eye, [[sign * .045, -.043, .009], [sign * .052, -.053, .007]], .0025, C.hair);
    const cheek = onFace(sign * .143, -.083, .003);
    const blush = ball(cheek, 0, 0, 0, .042, .025, .0045, rosyCheek);
    blush.rotation.z = sign * .27; blush.name = 'Rosy oval cheek';
  }
  // A small hooked nose and closed smile echo the portrait's simple strokes.
  ball(head, -.002, -.047, faceZ(-.002, -.047) - .001, .009, .023, .007, peachSkin);
  line(head, [facePoint(.004, -.019, .008), facePoint(.008, -.043, .010), facePoint(-.008, -.048, .010), facePoint(-.014, -.061, .009), facePoint(-.008, -.073, .007)], .0032, C.hair);
  const mouth = onFace(0, -.117, .004); mouth.name = 'Small pink closed smile';
  ball(mouth, -.012, .004, 0, .019, .009, .003, pinkLip);
  ball(mouth, .012, .006, 0, .019, .009, .003, pinkLip);
  ball(mouth, 0, -.008, .001, .027, .010, .0035, pinkLip);
  line(mouth, [[-.033, .005, .005], [-.010, -.007, .006], [.012, -.006, .006], [.034, .010, .004]], .0032, C.hair);
  ball(mouth, .005, -.013, .005, .007, .0018, .001, new THREE.MeshBasicMaterial({ color: 0xffdfdb }));
  line(head, [facePoint(-.010, -.144, .005), facePoint(0, -.146, .005), facePoint(.009, -.144, .005)], .0022, C.hair);
  // One solid curved ribbon gives the fringe a single horizontal hem. The
  // slight rounding is confined to its ends; there is no center part or V.
  const fringeShape = new THREE.Shape();
  fringeShape.moveTo(-.178, .105); fringeShape.lineTo(.178, .105);
  fringeShape.quadraticCurveTo(.207, .105, .213, .129);
  fringeShape.lineTo(.217, .181);
  fringeShape.quadraticCurveTo(.214, .223, .179, .241);
  fringeShape.quadraticCurveTo(0, .286, -.179, .241);
  fringeShape.quadraticCurveTo(-.214, .223, -.217, .181);
  fringeShape.lineTo(-.213, .129);
  fringeShape.quadraticCurveTo(-.207, .105, -.178, .105);
  const fringeGeo = new THREE.ExtrudeGeometry(fringeShape, { depth: .035, bevelEnabled: true, bevelSize: .004, bevelThickness: .004, bevelSegments: 2, curveSegments: 7, steps: 1 });
  const fringePositions = fringeGeo.attributes.position;
  for (let i = 0; i < fringePositions.count; i++) {
    const x = fringePositions.getX(i), y = fringePositions.getY(i);
    const surface = .027 + .206 * Math.sqrt(Math.max(.04, 1 - (x / .229) ** 2 - ((y - .135) / .172) ** 2));
    fringePositions.setZ(i, surface + fringePositions.getZ(i) - .035);
  }
  fringePositions.needsUpdate = true; fringeGeo.computeVertexNormals();
  mesh(head, fringeGeo, C.hair).name = 'Straight horizontal fringe';
  ball(head, 0, .175, -.245, .105, .086, .096, C.hair).name = 'Black bun tucked behind safari hat';
  const hat = new THREE.Group(); hat.name = 'Tan safari hat'; hat.position.set(0,.282,-.014); hat.rotation.z=-.055; hat.rotation.x=-.04; head.add(hat);
  ball(hat,0,0,0,.338,.019,.286,explorer.hat).name = 'Broad rounded safari brim';
  const brimEdge = torus(hat,.329,.005,explorer.hatEdge,0,-.005,0); brimEdge.rotation.x=Math.PI/2; brimEdge.scale.y=.86;
  const crownGeo = new THREE.LatheGeometry([[0,-.003],[.178,-.003],[.194,.012],[.197,.047],[.187,.082],[.162,.117],[.118,.139],[0,.148]].map(p=>new THREE.Vector2(...p)),24);
  const crown=mesh(hat,crownGeo,explorer.hat); crown.scale.z=.92;
  const band=cylinder(hat,.199,.199,.028,explorer.leather,0,.035,0,24); band.scale.z=.92;
  rig.scale.setScalar(.95);
  root.userData.animate = (t, walking = false, cheering = false, happy = cheering) => {
    const speed = typeof walking === 'number' ? THREE.MathUtils.clamp(walking, 0, 1) : walking ? 1 : 0;
    const cheer = typeof cheering === 'number' ? THREE.MathUtils.clamp(cheering, 0, 1) : cheering ? 1 : 0;
    const joy = typeof happy === 'number' ? THREE.MathUtils.clamp(happy, 0, 1) : happy ? 1 : 0;
    mouth.scale.set(1 + joy * .10, 1 + joy * .08, 1);
    const stride = Math.sin(t * 12) * .58 * speed * (1 - cheer);
    leftLeg.rotation.x = stride; rightLeg.rotation.x = -stride;
    rig.position.y = Math.abs(Math.sin(t * 12)) * .018 * speed + Math.sin(t * 14) * .014 * cheer;
    leftArm.rotation.x = -stride * .5 + .18; rightArm.rotation.x = stride * .5 + .18;
    leftArm.rotation.z = -.08 - cheer * (2.25 + Math.sin(t * 15) * .11);
    rightArm.rotation.z = .08 + cheer * (2.25 + Math.sin(t * 15 + .5) * .11);
    head.rotation.z = Math.sin(t * 2.2) * .025 + Math.sin(t * 11) * .065 * cheer;
    charm.rotation.z = Math.sin(t * 10) * .15 * speed;
  };
  root.updateMatrixWorld(true);
  root.userData.height = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3()).y;
  root.userData.faceHeight = (head.position.y + .012) * rig.scale.y;
  root.userData.body = rig;
  return root;
}

function globe(group) {
  const center = new THREE.Group(); center.position.y = .48; group.add(center);
  ball(center, 0, 0, 0, .355, .355, .355, C.sea);
  const regions = [
    [[-150, 60], [-126, 73], [-74, 60], [-56, 40], [-85, 22], [-106, 22], [-125, 40]],
    [[-82, 10], [-48, 5], [-35, -10], [-52, -30], [-71, -53], [-77, -24]],
    [[-18, 33], [18, 37], [46, 14], [31, -29], [17, -35], [-5, -5]],
    [[-7, 37], [6, 61], [32, 70], [80, 63], [150, 52], [129, 21], [106, 5], [75, 24], [45, 32]],
    [[113, -11], [144, -13], [151, -34], [128, -39], [114, -27]],
    [[-52, 60], [-26, 73], [-44, 82], [-65, 73]]
  ];
  const normal = ([lon, lat], r) => { const a = (lon + 35) * Math.PI / 180, b = lat * Math.PI / 180; return new THREE.Vector3(r * Math.sin(a) * Math.cos(b), r * Math.sin(b), r * Math.cos(a) * Math.cos(b)); };
  for (const region of regions) {
    const coords = region.map(p => normal(p, .361));
    const c = coords.reduce((a, b) => a.add(b), new THREE.Vector3()).normalize().multiplyScalar(.363);
    const vertices = [];
    for (let i = 0; i < coords.length; i++) vertices.push(...c.toArray(), ...coords[i].toArray(), ...coords[(i + 1) % coords.length].toArray());
    const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3)); geometry.computeVertexNormals();
    mesh(center, geometry, mat(C.orange, { side: THREE.DoubleSide }));
  }
  cylinder(group, .075, .12, .12, C.yellow, 0, .075, 0); cylinder(group, .21, .23, .035, C.cream, 0, .018, 0);
  const axis = torus(center, .383, .017, C.yellow); axis.rotation.y = .45; axis.rotation.z = -.20;
}
function gear(group) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 32; i++) { const a = (i / 32) * Math.PI * 2, r = i % 4 === 1 || i % 4 === 2 ? .39 : .29; const x = Math.sin(a) * r, y = Math.cos(a) * r; i ? shape.lineTo(x, y) : shape.moveTo(x, y); }
  shape.closePath(); const hole = new THREE.Path(); hole.absarc(0, 0, .13, 0, Math.PI * 2, true); shape.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: .13, bevelEnabled: true, bevelThickness: .017, bevelSize: .013, bevelSegments: 2, curveSegments: 24 }); geo.translate(0, 0, -.065);
  mesh(group, geo, C.orange, 0, .43, 0); torus(group, .19, .012, C.cream, 0, .43, .083);
  cylinder(group, .18, .21, .055, C.pink, 0, .03, 0);
}
function sketchbook(group, texture) {
  const book = new THREE.Group(); book.position.set(-.10, .39, 0); book.rotation.z = -.065; book.rotation.y = -.09; group.add(book);
  slab(book, .50, .65, .09, .025, C.blue); slab(book, .448, .572, .018, .015, C.cream, .008, -.009, .056);
  if (texture) {
    // Reuse the original drawn portrait, with its crop's exact aspect ratio.
    // The beveled paper reaches Z=.072, so its printed face must sit above it.
    const portrait = texturedPlane(book, .39, .39 * .54 / .46, texture, .007, -.025, .080, [.19, .205, .65, .745]);
    portrait.name = 'Vivian original drawing on sketchbook';
    portrait.castShadow = false; portrait.receiveShadow = false;
  }
  else { torus(book, .105, .008, C.orange, 0, -.015, .07); ball(book, .033, .124, .07, .043, .032, .004, C.orange); }
  for (const x of [-.17, -.055, .055, .17]) { const loop = torus(book, .035, .010, C.blue, x, .327, .025); loop.rotation.y = Math.PI / 2; }
  const pencil = new THREE.Group(); pencil.position.set(.29, 0, .035); pencil.rotation.z = -.12; group.add(pencil);
  cylinder(pencil, .034, .034, .59, C.yellow, 0, .40, 0, 6); cylinder(pencil, .035, .035, .065, C.pink, 0, .741, 0, 12);
  cylinder(pencil, .035, .035, .05, C.cream, 0, .685, 0, 12); const tip = cone(pencil, .034, .095, 0xecc394, 0, .058, 0, 6); tip.rotation.z = Math.PI;
  const point = cone(pencil, .014, .04, C.ink, 0, .018, 0, 6); point.rotation.z = Math.PI;
}
function blueBook(group) {
  const b = new THREE.Group(); b.position.y = .37; b.rotation.set(-.20, -.64, -.07); group.add(b);
  // Separate thin covers leave the cream paper visible along every free edge.
  box(b, .452, .608, .174, C.cream, .014, 0, 0).name = 'Inset cream pages';
  slab(b, .51, .67, .016, .025, C.blue, 0, 0, .109).name = 'Thin blue front cover';
  slab(b, .51, .67, .016, .025, C.blue, 0, 0, -.109).name = 'Thin blue back cover';
  const spine = cylinder(b, 1, 1, .67, 0x284f91, -.232, 0, 0, 24);
  spine.scale.set(.045, 1, .122); spine.name = 'Rounded bound spine';
  for (const z of [-.049, 0, .049]) {
    line(b, [[.242, -.290, z], [.242, 0, z], [.242, .290, z]], .0015, 0xd5c3a5).castShadow = false;
    for (const y of [-.306, .306]) {
      line(b, [[-.190, y, z], [.020, y, z], [.235, y, z]], .0013, 0xd5c3a5).castShadow = false;
    }
  }
  // One printed globe avoids intersecting relief lines on the angled cover.
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 512;
    const ctx = canvas.getContext('2d'); ctx.strokeStyle = '#fff1db'; ctx.lineCap = 'round';
    ctx.lineWidth = 21; ctx.beginPath(); ctx.arc(256, 256, 190, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 17; ctx.beginPath(); ctx.ellipse(256, 256, 80, 190, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(66, 256); ctx.lineTo(446, 256); ctx.stroke();
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    const emblem = mesh(b, new THREE.PlaneGeometry(.315, .315), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false }), .025, .028, .140);
    emblem.name = 'Cream globe printed on front cover'; emblem.castShadow = false; emblem.userData.textureDepthBias = .08;
  } else {
    torus(b, .117, .007, C.cream, .025, .028, .145);
    const meridian = torus(b, .117, .005, C.cream, .025, .028, .148); meridian.scale.x = .43;
    line(b, [[-.092, .028, .151], [.025, .028, .151], [.142, .028, .151]], .005, C.cream);
  }
}
function measuringTape(group) {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-.12, .73, .04), new THREE.Vector3(-.34, .68, -.02), new THREE.Vector3(-.24, .51, -.08),
    new THREE.Vector3(.10, .51, -.08), new THREE.Vector3(.23, .65, -.025), new THREE.Vector3(.10, .76, .035),
    new THREE.Vector3(-.15, .68, .085), new THREE.Vector3(-.20, .49, .12), new THREE.Vector3(.15, .32, .09), new THREE.Vector3(.25, .10, .13)
  ]);
  const positions = [], indices = [], n = 90, width = .098;
  for (let i = 0; i <= n; i++) { const t = i / n, p = curve.getPoint(t), v = curve.getTangent(t); const side = new THREE.Vector3(-v.y, v.x, 0).normalize().multiplyScalar(width / 2); positions.push(...p.clone().add(side).toArray(), ...p.clone().sub(side).toArray()); if (i < n) { const a = i * 2; indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); geo.setIndex(indices); geo.computeVertexNormals();
  mesh(group, geo, mat(C.yellow, { side: THREE.DoubleSide }));
  for (let i = 1; i < 35; i++) { const t = i / 36, p = curve.getPoint(t), v = curve.getTangent(t); const side = new THREE.Vector3(-v.y, v.x, 0).normalize().multiplyScalar(i % 3 === 0 ? .036 : .022); p.z += .004; link(group, p.clone().sub(side).toArray(), p.clone().add(side).toArray(), .004, C.cream); }
  slab(group, .10, .052, .014, .012, C.cream, .25, .083, .137);
  ball(group, .255, .082, .148, .009, .01, .002, C.teal);
}
function scotty(group) {
  ball(group, .03, .29, 0, .29, .17, .155, C.hair);
  for (const x of [-.18, .22]) for (const z of [-.10, .10]) { ball(group, x, .12, z, .064, .12, .066, C.hair); ball(group, x - .012, .047, z + .024, .087, .047, .082, C.hair); }
  ball(group, -.23, .47, 0, .167, .178, .142, C.hair); ball(group, -.365, .44, .015, .14, .095, .10, C.hair);
  for (const z of [-.09, .09]) { const ear = cone(group, .072, .20, C.hair, -.23, .664, z, 4); ear.rotation.z = -.08; }
  ball(group, -.29, .502, .136, .022, .025, .009, C.cream); ball(group, -.295, .503, .144, .013, .017, .004, C.ink);
  ball(group, -.471, .467, .025, .035, .031, .062, C.ink);
  for (const x of [-.41, -.36, -.31]) cone(group, .042, .12, C.hair, x, .335, .07, 5).rotation.z = Math.PI;
  const tail = cone(group, .047, .22, C.hair, .326, .431, -.025, 12); tail.rotation.z = -.45;
  const scarf = cylinder(group, .137, .14, .054, C.coral, -.192, .348, 0); scarf.rotation.z = .29;
  const kerchief = triangle(group, [[-.12, .02], [.10, .02], [.015, -.16]], .012, C.coral); kerchief.position.set(-.17, .335, .15);
  line(group, [[-.275, .325, .16], [-.13, .295, .168]], .007, C.cream);
}
function activityRings(group) {
  const rings = new THREE.Group(); rings.position.y = .43; rings.rotation.z = .42; group.add(rings);
  for (const [r, col, arc, rot] of [[.34, 0xf64e87, 5.45, 0], [.237, 0xbed940, 5.65, -.13], [.135, 0x4dd1df, 5.3, .18]]) {
    const ring = new THREE.Group(); ring.rotation.z = rot; rings.add(ring); torus(ring, r, .033, col, 0, 0, 0, arc);
    for (const a of [0, arc]) ball(ring, Math.cos(a) * r, Math.sin(a) * r, 0, .033, .033, .033, col);
  }
  slab(group, .30, .055, .20, .02, C.cream, 0, .035, -.02);
}
function liberty(group) {
  box(group, .34, .09, .29, C.cream, 0, .045, 0); box(group, .27, .065, .23, C.yellow, 0, .12, 0);
  cylinder(group, .094, .18, .49, C.mint, 0, .39, 0, 12); ball(group, 0, .65, 0, .115, .103, .09, C.mint);
  ball(group, 0, .768, .005, .082, .104, .07, C.mint);
  for (let i = 0; i < 7; i++) { const a = (-Math.PI / 2) + i * Math.PI / 6, d = new THREE.Vector3(Math.sin(a), Math.cos(a), 0), p = new THREE.Vector3(0, .802, 0).addScaledVector(d, .121); const ray = cone(group, .016, .132, C.mint, ...p.toArray(), 7); ray.quaternion.setFromUnitVectors(yAxis, d); }
  link(group, [-.085, .648, 0], [-.214, .978, .02], .032, C.mint); ball(group, -.218, .976, .02, .038, .048, .032, C.mint);
  cylinder(group, .025, .018, .116, C.yellow, -.217, 1.035, .02, 12); cylinder(group, .058, .031, .058, C.yellow, -.217, 1.105, .02, 12);
  const flame = ball(group, -.217, 1.189, .02, .041, .077, .035, C.orange); flame.rotation.z = -.15;
  ball(group, -.23, 1.17, .041, .024, .050, .016, C.yellow);
  const tablet = slab(group, .145, .225, .037, .008, C.teal, .15, .56, .08); tablet.rotation.z = -.16;
  link(group, [.078, .648, 0], [.207, .55, .08], .032, C.mint); link(group, [.207, .55, .08], [.15, .52, .12], .028, C.mint);
  for (const x of [-.09, -.02, .07]) line(group, [[x * .5, .61, .091], [x, .36, .13], [x * 1.35, .16, .16]], .008, C.cream);
  ball(group, -.027, .785, .071, .008, .009, .003, C.teal); ball(group, .027, .785, .071, .008, .009, .003, C.teal);
}
function polaroid(group) {
  const photo = new THREE.Group(); photo.position.y = .38; photo.rotation.z = -.09; group.add(photo);
  slab(photo, .55, .70, .06, .012, C.cream); box(photo, .465, .46, .012, C.pink, 0, .065, .039);
  const hill1 = triangle(photo, [[-.232, -.165], [-.232, .04], [-.08, .15], [.232, -.02], [.232, -.165]], .004, C.blue); hill1.position.z = .049;
  const hill2 = triangle(photo, [[-.232, -.165], [-.08, -.03], [.232, .045], [.232, -.165]], .004, C.mint); hill2.position.z = .055;
  ball(photo, .125, .18, .052, .045, .045, .006, C.yellow);
}
function camera(group) {
  slab(group, .70, .43, .23, .045, C.ink, 0, .29, 0); slab(group, .225, .115, .18, .025, C.ink, -.015, .55, -.012);
  slab(group, .12, .055, .009, .012, C.cream, -.015, .557, .087); cylinder(group, .037, .037, .035, C.yellow, .25, .523, 0, 16);
  const lens = cylinder(group, .189, .189, .22, C.ink, 0, .29, .185); lens.rotation.x = Math.PI / 2;
  torus(group, .177, .017, C.cream, 0, .29, .302); torus(group, .136, .012, C.blue, 0, .29, .314);
  const glass = cylinder(group, .127, .127, .013, C.teal, 0, .29, .315); glass.rotation.x = Math.PI / 2;
  torus(group, .087, .008, C.cream, 0, .29, .327, 1.4).rotation.z = .4;
  box(group, .10, .025, .008, C.pink, .255, .408, .125);
}
function serviceMap(group) {
  slab(group, .69, .68, .045, .045, C.cream, 0, .37, 0);
  link(group, [-.06, .57, .039], [.07, .57, .039], .011, C.blue); link(group, [.18, .44, .039], [.035, .30, .039], .011, C.blue);
  for (const [x, y, color] of [[-.18, .57, C.pink], [.18, .57, C.orange], [0, .20, C.mint]]) {
    const disk = cylinder(group, .127, .127, .035, color, x, y, .05); disk.rotation.x = Math.PI / 2;
  }
  ball(group, -.18, .611, .079, .036, .037, .012, C.cream); ball(group, -.18, .533, .079, .065, .042, .012, C.cream);
  slab(group, .158, .105, .014, .041, C.cream, .18, .58, .079);
  triangle(group, [[.12, .55], [.12, .51], [.16, .55]], .01, C.cream).position.z = .082;
  for (const x of [.14, .18, .22]) ball(group, x, .581, .09, .009, .009, .003, C.orange);
  line(group, [[-.063, .195, .083], [-.017, .15, .083], [.07, .244, .083]], .016, C.cream);
}
function hourglass(group) {
  cylinder(group, .252, .265, .07, C.orange, 0, .06, 0); cylinder(group, .265, .252, .07, C.orange, 0, .91, 0);
  for (const x of [-.21, .21]) { cylinder(group, .018, .018, .79, C.yellow, x, .485, 0, 12); ball(group, x, .485, 0, .027, .047, .027, C.orange); }
  const profile = [[.155, .12], [.183, .24], [.151, .34], [.026, .482], [.151, .63], [.183, .74], [.155, .85]].map(v => new THREE.Vector2(...v));
  mesh(group, new THREE.LatheGeometry(profile, 32), mat(C.white, { transparent: true, opacity: .22, side: THREE.DoubleSide, depthWrite: false }));
  for (const sign of [-1, 1]) line(group, [[sign * .155, .12, .025], [sign * .18, .25, .025], [sign * .12, .37, .025], [sign * .026, .485, .025], [sign * .12, .60, .025], [sign * .18, .74, .025], [sign * .155, .85, .025]], .008, C.cream);
  cone(group, .146, .19, C.sand, 0, .207, 0, 28);
  const upper = cone(group, .13, .135, C.sand, 0, .635, 0, 28); upper.rotation.z = Math.PI;
  cylinder(group, .007, .007, .30, C.sand, 0, .45, 0, 8);
}
function lifeCurve(group) {
  const z = .025;
  link(group, [-.32, .08, z], [-.32, .78, z], .018, C.cream); link(group, [-.32, .08, z], [.35, .08, z], .018, C.cream);
  line(group, [[-.30, .18, z], [-.19, .36, z], [-.10, .60, z], [.035, .29, z], [.17, .48, z], [.27, .42, z], [.35, .56, z]], .026, C.orange);
  slab(group, .76, .055, .25, .025, C.pink, 0, .026, 0);
}
function pumpkinPie(group) {
  const outline = new THREE.Shape(); outline.moveTo(0, -.37); outline.lineTo(-.32, .19); outline.quadraticCurveTo(0, .29, .32, .19); outline.closePath();
  const baseGeo = new THREE.ExtrudeGeometry(outline, { depth: .053, bevelEnabled: true, bevelSize: .008, bevelThickness: .007, bevelSegments: 2, curveSegments: 14 });
  const crust = mesh(group, baseGeo, C.yellow); crust.rotation.x = -Math.PI / 2; crust.position.y = .012;
  const fillingGeo = new THREE.ExtrudeGeometry(outline, { depth: .175, bevelEnabled: true, bevelSize: .01, bevelThickness: .01, bevelSegments: 2, curveSegments: 14 });
  const filling = mesh(group, fillingGeo, C.orange); filling.rotation.x = -Math.PI / 2; filling.position.y = .073; filling.scale.set(.965, .965, 1);
  const ridge = []; for (let i = 0; i <= 16; i++) { const x = -.31 + i * .62 / 16, z = -.19 - .08 * (1 - (x / .31) ** 2); ridge.push([x, .259 + (i % 2) * .012, z]); } line(group, ridge, .031, C.yellow);
  for (const [y, r] of [[.275, .075], [.318, .062], [.356, .045], [.387, .023]]) ball(group, -.025, y, -.045, r, r * .61, r, C.cream);
  cone(group, .022, .050, C.cream, -.012, .417, -.045, 14).rotation.z = -.35;
}
function presentation(group) {
  cylinder(group, .018, .018, .44, C.teal, 0, .25, 0, 12);
  for (const angle of [0, Math.PI * 2 / 3, Math.PI * 4 / 3]) link(group, [0, .18, 0], [Math.sin(angle) * .245, .025, Math.cos(angle) * .245], .017, C.teal);
  slab(group, .77, .53, .035, .008, C.cream, 0, .665, .01);
  for (const y of [.39, .94]) { const bar = cylinder(group, .022, .022, .83, C.teal, 0, y, .01, 16); bar.rotation.z = Math.PI / 2; }
  const disk = cylinder(group, .115, .115, .013, C.orange, -.19, .68, .037); disk.rotation.x = Math.PI / 2;
  for (const y of [.77, .67]) slab(group, .235, .037, .013, .006, C.blue, .17, y, .039);
  slab(group, .16, .06, .013, .005, C.pink, .133, .557, .039);
}

export function createLandmark(weekNumber, textureOrNull = null) {
  const root = new THREE.Group(), content = new THREE.Group(); root.add(content); root.name = 'Week ' + weekNumber + ' landmark';
  const factories = [globe, gear, sketchbook, blueBook, measuringTape, scotty, activityRings, liberty, polaroid, camera, serviceMap, hourglass, lifeCurve, pumpkinPie, presentation];
  const index = Math.max(0, Math.min(14, Math.round(weekNumber) - 1)); factories[index](content, textureOrNull);
  const bounds = new THREE.Box3().setFromObject(content), size = bounds.getSize(new THREE.Vector3());
  const factor = Math.min(1, .86 / Math.max(size.x, .001), 1.04 / Math.max(size.y, .001), .81 / Math.max(size.z, .001));
  content.scale.setScalar(factor); content.position.y = -bounds.min.y * factor;
  root.userData.weekNumber = index + 1; root.userData.content = content; root.userData.height = size.y * factor;
  return root;
}

export function createFlag(weekNumber) {
  const root = new THREE.Group(); root.name = 'Week ' + weekNumber + ' flag';
  cylinder(root, .012, .015, .67, C.yellow, 0, .335, 0, 12); ball(root, 0, .688, 0, .025, .025, .025, C.yellow);
  cylinder(root, .055, .075, .025, C.coral, 0, .0125, 0, 16);
  let clothMaterial = mat(C.mint, { side: THREE.DoubleSide });
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 160;
    const ctx = canvas.getContext('2d'); ctx.fillStyle = '#78c9b1'; ctx.fillRect(0, 0, 256, 160);
    ctx.fillStyle = '#fff1db'; ctx.fillRect(0, 0, 256, 13); ctx.fillRect(0, 147, 256, 13);
    ctx.fillStyle = '#193b68'; ctx.font = '700 96px "Fredoka", Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(weekNumber).padStart(2, '0'), 130, 85);
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    clothMaterial = new THREE.MeshStandardMaterial({ map: texture, side: THREE.DoubleSide, roughness: .9 });
  }
  const geo = new THREE.PlaneGeometry(.31, .19, 12, 4), cloth = mesh(root, geo, clothMaterial, .163, .555, 0);
  const original = Float32Array.from(geo.attributes.position.array);
  root.userData.animate = t => {
    const a = geo.attributes.position;
    for (let i = 0; i < a.count; i++) { const x = original[i * 3]; a.setZ(i, Math.sin((x + .155) * 21 - t * 4) * .016 * ((x + .155) / .31)); }
    a.needsUpdate = true; geo.computeVertexNormals();
  };
  root.userData.setRaised = raised => { root.visible = Boolean(raised); };
  root.visible = false; return root;
}
