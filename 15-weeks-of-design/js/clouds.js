import * as THREE from '../vendor/three.module.js';

// Each cloud is one closed, inflated silhouette. There are no intersecting
// primitives, internal sphere surfaces, transparent layers, or shader effects.
const OUTLINE_SEGMENTS = 64;
const DEPTH_RINGS = 7;
const PROFILES = [
  {
    depth: .29,
    points: [
      [-.66, -.19], [-.36, -.26], [.04, -.25], [.43, -.25],
      [.67, -.16], [.75, .01], [.66, .17], [.49, .23],
      [.34, .19], [.23, .37], [.00, .44], [-.21, .35],
      [-.31, .18], [-.49, .23], [-.67, .13], [-.74, -.03]
    ]
  },
  {
    depth: .27,
    points: [
      [-.74, -.17], [-.40, -.24], [.03, -.23], [.44, -.23],
      [.72, -.13], [.80, .02], [.70, .18], [.53, .24],
      [.36, .19], [.18, .35], [-.04, .39], [-.26, .32],
      [-.37, .16], [-.57, .20], [-.73, .10], [-.80, -.04]
    ]
  },
  {
    depth: .31,
    points: [
      [-.65, -.19], [-.35, -.27], [.04, -.26], [.40, -.24],
      [.65, -.15], [.72, .01], [.64, .17], [.45, .22],
      [.29, .18], [.18, .39], [-.04, .48], [-.25, .36],
      [-.34, .18], [-.51, .22], [-.67, .12], [-.73, -.04]
    ]
  }
];

function makeOutline(profile) {
  const points = profile.points.map(([x, y]) => new THREE.Vector2(x, y));
  const path = new THREE.CurvePath();
  const count = points.length;

  // A closed cubic spline supplies matching tangents at every join. The small
  // upper valleys soften the scallops; the lower anchors form a flowing base.
  for (let i = 0; i < count; i++) {
    const previous = points[(i + count - 1) % count];
    const current = points[i];
    const next = points[(i + 1) % count];
    const following = points[(i + 2) % count];
    const first = current.clone().addScaledVector(next.clone().sub(previous), .16);
    const second = next.clone().addScaledVector(current.clone().sub(following), .16);
    path.add(new THREE.CubicBezierCurve(current, first, second, next));
  }

  // The final sample duplicates the first; remove it so the seam shares actual
  // vertices, which lets computed normals stay smooth all the way around.
  return path.getSpacedPoints(OUTLINE_SEGMENTS).slice(0, OUTLINE_SEGMENTS);
}

/**
 * One rounded volumetric cloud, +Y up and +Z front, centered at its bounds.
 * Variants 0–2 repeat for larger indices. Every variant has 450 shared vertices
 * and 896 triangles, compatible with both WebGL and the Canvas 3D fallback.
 * Approximate unscaled bounds: 1.5–1.6 wide × .65–.76 high × .54–.62 deep.
 */
export function createCloudGeometry(variant = 0) {
  const value = Number.isFinite(variant) ? Math.trunc(variant) : 0;
  const profileIndex = ((value % PROFILES.length) + PROFILES.length) % PROFILES.length;
  const profile = PROFILES[profileIndex];
  const outline = makeOutline(profile);
  const positions = [0, .015, profile.depth];
  const indices = [];

  // Contract the same outline toward each tip, with a rounded depth profile.
  // A single equator ring keeps the front and back part of the same surface.
  for (let ring = 1; ring <= DEPTH_RINGS; ring++) {
    const angle = Math.PI * ring / (DEPTH_RINGS + 1);
    const radius = Math.sin(angle);
    const z = Math.cos(angle) * profile.depth;
    for (const point of outline) {
      positions.push(point.x * radius, .015 + (point.y - .015) * radius, z);
    }
  }

  const rearTip = positions.length / 3;
  positions.push(0, .015, -profile.depth);

  for (let i = 0; i < OUTLINE_SEGMENTS; i++) {
    const next = (i + 1) % OUTLINE_SEGMENTS;
    indices.push(0, 1 + i, 1 + next);

    for (let ring = 0; ring < DEPTH_RINGS - 1; ring++) {
      const front = 1 + ring * OUTLINE_SEGMENTS;
      const rear = front + OUTLINE_SEGMENTS;
      indices.push(front + i, rear + i, front + next);
      indices.push(front + next, rear + i, rear + next);
    }

    const finalRing = 1 + (DEPTH_RINGS - 1) * OUTLINE_SEGMENTS;
    indices.push(rearTip, finalRing + next, finalRing + i);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.name = `coherent-cloud-${profileIndex + 1}`;
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  const center = geometry.boundingBox.getCenter(new THREE.Vector3());
  geometry.translate(-center.x, -center.y, -center.z);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  geometry.userData.cloudVariant = profileIndex;
  geometry.userData.cloudOutline = outline.map(point => [point.x - center.x, point.y - center.y, -center.z]);
  return geometry;
}

/** Use the caller's shared material so the day/night lighting stays in sync. */
export function createCloud(material, variant = 0) {
  const cloud = new THREE.Mesh(createCloudGeometry(variant), material);
  cloud.name = `coherent-cloud-${cloud.geometry.userData.cloudVariant + 1}`;
  return cloud;
}
