import * as THREE from '../vendor/three.module.js';

const UP = new THREE.Vector3(0, 1, 0);
const clamp = THREE.MathUtils.clamp;

function frame(normal) {
  const east = new THREE.Vector3().crossVectors(UP, normal);
  if (east.lengthSq() < .01) east.set(1, 0, 0).projectOnPlane(normal);
  east.normalize();
  return { normal, east, front: new THREE.Vector3().crossVectors(east, normal).normalize() };
}

/**
 * Five broad, rounded landmasses on a blue globe. The fifteen destinations
 * keep their original positions, but neighboring stops can share a mainland.
 * A smooth field gives the coastline a few bays and peninsulas, with no
 * country-sized tiles, fine geographical noise, or decorative border stroke.
 */
export function createCountryTerrains(normals, radius, { software = false } = {}) {
  const frames = normals.map(frame);
  const groups = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [9, 10, 11], [12, 13, 14]];
  const widths = [.290, .307, .274, .280, .305, .286, .269, .314, .281, .276, .308, .287, .298, .315, .279];
  const field = point => {
    const values = normals.map((normal, i) => {
      const angle = Math.acos(clamp(normal.dot(point), -1, 1));
      if (angle > 1.35) return 0;
      const direction = Math.atan2(point.dot(frames[i].front), point.dot(frames[i].east));
      const phase = i * 1.73;
      const width = widths[i] * (1 + .12 * Math.cos(direction * 2 + phase) + .07 * Math.sin(direction * 3 - phase));
      return 1.90 * Math.exp(-angle * angle / (2 * width * width));
    });
    return Math.max(...groups.map(group => group.reduce((sum, i) => sum + values[i], 0))) - 1;
  };
  const elevation = point => {
    const nearest = Math.max(...normals.map(n => n.dot(point)));
    const angle = Math.acos(clamp(nearest, -1, 1));
    return .048 + .092 * Math.exp(-angle * angle / .030);
  };

  const sphere = new THREE.SphereGeometry(1, software ? 144 : 208, software ? 96 : 144);
  const p = sphere.attributes.position, index = sphere.index;
  const vertices = Array.from({ length: p.count }, (_, i) => {
    const direction = new THREE.Vector3().fromBufferAttribute(p, i).normalize();
    return { direction, value: field(direction) };
  });
  const buckets = normals.map(() => ({ positions: [], normals: [] }));

  function shoreIntersection(a, b) {
    const t = a.value / (a.value - b.value);
    return { direction: a.direction.clone().lerp(b.direction, t).normalize(), value: 0 };
  }

  function addTriangle(a, b, c) {
    const center = a.clone().add(b).add(c).normalize();
    let owner = 0, nearest = -Infinity;
    normals.forEach((normal, i) => {
      const distance = normal.dot(center);
      if (distance > nearest) { nearest = distance; owner = i; }
    });
    const basis = frames[owner], bucket = buckets[owner];
    for (const direction of [a, b, c]) {
      const r = radius + elevation(direction);
      const x = direction.dot(basis.east), y = direction.dot(basis.normal), z = direction.dot(basis.front);
      bucket.positions.push(x * r, y * r - radius, z * r);
      // Shared radial normals keep the green surface smooth across the
      // invisible picking regions, including when the globe is rotated.
      bucket.normals.push(x, y, z);
    }
  }

  for (let i = 0; i < index.count; i += 3) {
    const triangle = [0, 1, 2].map(k => vertices[index.getX(i + k)]), clipped = [];
    for (let k = 0; k < 3; k++) {
      const a = triangle[k], b = triangle[(k + 1) % 3];
      if (a.value >= 0) clipped.push(a);
      if ((a.value >= 0) !== (b.value >= 0)) clipped.push(shoreIntersection(a, b));
    }
    for (let k = 1; k + 1 < clipped.length; k++) addTriangle(clipped[0].direction, clipped[k].direction, clipped[k + 1].direction);
  }
  sphere.dispose();
  return buckets.map(bucket => {
    const land = new THREE.BufferGeometry();
    land.setAttribute('position', new THREE.Float32BufferAttribute(bucket.positions, 3));
    land.setAttribute('normal', new THREE.Float32BufferAttribute(bucket.normals, 3));
    land.computeBoundingSphere();
    return { land };
  });
}
