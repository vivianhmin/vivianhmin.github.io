import * as THREE from '../vendor/three.module.js';

// A small, deliberately scoped Canvas 2D renderer for the same Three scene.
// Geometry remains in 3D: projection, normal lighting, visibility and painter
// ordering are recalculated from the live scene/camera on each rendered frame.
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const TAU = Math.PI * 2;
const v3 = () => new THREE.Vector3();

export class SoftwareRenderer {
  constructor({ canvas, alpha = true } = {}) {
    this.domElement = canvas || document.createElement('canvas');
    this.context = this.domElement.getContext('2d', { alpha, desynchronized: true });
    if (!this.context) throw new Error('Canvas 2D is not available.');
    this.isSoftwareRenderer = true;
    this.shadowMap = { enabled: false, type: null };
    this.capabilities = { getMaxAnisotropy: () => 1, isWebGL2: false };
    this.outputColorSpace = THREE.SRGBColorSpace;
    this.toneMapping = THREE.NoToneMapping;
    this.toneMappingExposure = 1;
    this.info = { render: { calls: 0, triangles: 0, points: 0, lines: 0 }, memory: { geometries: 0, textures: 0 } };
    this.maxFPS = 30;
    this._lastRender = -Infinity;
    this._width = canvas?.clientWidth || canvas?.width || 1;
    this._height = canvas?.clientHeight || canvas?.height || 1;
    this._pixelRatio = 1;
    this._clearColor = new THREE.Color(0xffffff);
    this._clearAlpha = alpha ? 0 : 1;
    this._geometries = new WeakMap();
    this._objectBuffers = new WeakMap();
    this._colors = new WeakMap();
    this._view = new THREE.Matrix4();
    this._vp = new THREE.Matrix4();
    this._modelView = new THREE.Matrix4();
    this._normalMatrix = new THREE.Matrix3();
    this._cameraPosition = v3();
    this._center = v3();
    this._vector = v3();
    this._items = [];
    this._lights = [];
    this._occluder = null;
    this._objectSerial = 0;
  }

  setPixelRatio(value) {
    // A capped backing resolution keeps the classroom fallback responsive.
    this._pixelRatio = clamp(Number(value) || 1, .5, 1.35);
    this.setSize(this._width, this._height, false);
  }
  getPixelRatio() { return this._pixelRatio; }
  setSize(width, height, updateStyle = true) {
    this._width = Math.max(1, Math.round(width)); this._height = Math.max(1, Math.round(height));
    this.domElement.width = Math.round(this._width * this._pixelRatio);
    this.domElement.height = Math.round(this._height * this._pixelRatio);
    if (updateStyle && this.domElement.style) {
      this.domElement.style.width = this._width + 'px'; this.domElement.style.height = this._height + 'px';
    }
    this._lastRender = -Infinity;
  }
  getSize(target) { return target.set(this._width, this._height); }
  setClearColor(color, alpha = 1) { this._clearColor.set(color); this._clearAlpha = alpha; }
  setClearAlpha(alpha) { this._clearAlpha = alpha; }
  getContext() { return this.context; }
  dispose() { this._items.length = 0; this._geometries = new WeakMap(); this._objectBuffers = new WeakMap(); }

  _project(x, y, z) {
    const e = this._vp.elements, v = this._view.elements;
    const w = e[3] * x + e[7] * y + e[11] * z + e[15];
    return [
      ((e[0] * x + e[4] * y + e[8] * z + e[12]) / w * .5 + .5) * this._width,
      (-(e[1] * x + e[5] * y + e[9] * z + e[13]) / w * .5 + .5) * this._height,
      v[2] * x + v[6] * y + v[10] * z + v[14], w
    ];
  }

  _color(material, brightness = 1) {
    const c = material.color || this._clearColor;
    let cached = this._colors.get(material);
    if (!cached || cached.r !== c.r || cached.g !== c.g || cached.b !== c.b) {
      const srgb = c.clone().convertLinearToSRGB();
      cached = { r: c.r, g: c.g, b: c.b, rgb: [srgb.r * 255, srgb.g * 255, srgb.b * 255], shades: new Map() };
      this._colors.set(material, cached);
    }
    const step = Math.round(clamp(brightness, .32, 1.38) * 32);
    if (!cached.shades.has(step)) {
      const f = step / 32;
      const rgb = cached.rgb.map(x => Math.round(clamp(f > 1 ? x + (255 - x) * (f - 1) * .52 : x * f, 0, 255)));
      cached.shades.set(step, 'rgb(' + rgb.join(',') + ')');
    }
    return cached.shades.get(step);
  }

  _shade(material, nx, ny, nz) {
    if (material.isMeshBasicMaterial || material.isSpriteMaterial) return 1;
    let light = .66 + Math.max(0, ny) * .055;
    for (const l of this._lights) light += Math.max(0, nx * l.x + ny * l.y + nz * l.z) * l.strength;
    return clamp(light, .54, 1.18);
  }

  _geometry(source) {
    let result = this._geometries.get(source);
    if (result) return result;
    const p = source.parameters || {};
    let geo = source;
    // Cache reduced primitive tessellation without modifying the live scene.
    try {
      if (source.type === 'TorusGeometry') geo = new THREE.TorusGeometry(p.radius, p.tube, Math.min(6, p.radialSegments || 8), Math.min(20, p.tubularSegments || 48), p.arc);
      else if (source.type === 'CylinderGeometry') geo = new THREE.CylinderGeometry(p.radiusTop, p.radiusBottom, p.height, Math.min(12, p.radialSegments || 24), 1, p.openEnded, p.thetaStart, p.thetaLength);
      else if (source.type === 'ConeGeometry') geo = new THREE.ConeGeometry(p.radius, p.height, Math.min(12, p.radialSegments || 16), 1, p.openEnded, p.thetaStart, p.thetaLength);
      else if (source.type === 'RingGeometry') geo = new THREE.RingGeometry(p.innerRadius, p.outerRadius, Math.min(36, p.thetaSegments || 32), 1, p.thetaStart, p.thetaLength);
      else if (source.type === 'LatheGeometry') geo = new THREE.LatheGeometry(p.points, Math.min(16, p.segments || 24), p.phiStart, p.phiLength);
      // Extruded shapes often contain deliberate translations. Keep their exact geometry.
    } catch { geo = source; }
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    const a = geo.attributes, count = geo.index ? geo.index.count : a.position.count;
    const materials = new Uint16Array(Math.ceil(count / 3));
    for (const group of geo.groups || []) {
      const from = Math.floor(group.start / 3), to = Math.min(materials.length, Math.ceil((group.start + group.count) / 3));
      for (let i = from; i < to; i++) materials[i] = group.materialIndex || 0;
    }
    result = { geo, p: a.position.array, n: a.normal?.array, uv: a.uv?.array, index: geo.index?.array, count, materials, sphere: geo.boundingSphere };
    this._geometries.set(source, result); this.info.memory.geometries++;
    return result;
  }

  _bound(object, cache) {
    const m = object.matrixWorld.elements, c = cache.sphere.center;
    const center = this._center.set(
      m[0] * c.x + m[4] * c.y + m[8] * c.z + m[12],
      m[1] * c.x + m[5] * c.y + m[9] * c.z + m[13],
      m[2] * c.x + m[6] * c.y + m[10] * c.z + m[14]
    );
    const scale = Math.max(Math.hypot(m[0], m[1], m[2]), Math.hypot(m[4], m[5], m[6]), Math.hypot(m[8], m[9], m[10]));
    const radius = cache.sphere.radius * scale;
    return { x: center.x, y: center.y, z: center.z, radius };
  }

  _hidden(bound, object) {
    const o = this._occluder;
    if (!o || o.object === object || bound.radius > o.radius * .8) return false;
    const qx = bound.x - this._cameraPosition.x, qy = bound.y - this._cameraPosition.y, qz = bound.z - this._cameraPosition.z;
    const d = Math.hypot(qx, qy, qz);
    if (d <= bound.radius || d < o.distance - o.radius) return false;
    const dot = (qx * o.dx + qy * o.dy + qz * o.dz) / d;
    const angle = Math.acos(clamp(dot / o.distance, -1, 1));
    if (angle + Math.asin(clamp(bound.radius / d, 0, 1)) >= o.angle - .003) return false;
    const perpendicular2 = o.distance * o.distance - dot * dot;
    if (perpendicular2 >= o.radius * o.radius) return false;
    const near = dot - Math.sqrt(o.radius * o.radius - perpendicular2);
    return near < d - bound.radius - .015;
  }

  _sphere(object, material, radius) {
    if (material.side === THREE.BackSide) return; // Do not paint the atmospheric back shell over the world.
    this._modelView.multiplyMatrices(this._view, object.matrixWorld);
    const m = this._modelView.elements, depth = -m[14];
    if (depth <= this._near) return;
    // The dual of a perspective-projected ellipsoid gives its exact silhouette.
    // Projecting the three endpoints alone undersizes the globe and exposes a
    // small gap beneath land near the horizon.
    let sxx = 0, syy = 0, szz = 0, sxy = 0, sxz = 0, syz = 0;
    for (const k of [0, 4, 8]) {
      const x = m[k] * radius, y = m[k + 1] * radius, z = m[k + 2] * radius;
      sxx += x * x; syy += y * y; szz += z * z;
      sxy += x * y; sxz += x * z; syz += y * z;
    }
    const denominator = depth * depth - szz;
    if (denominator <= .0001) return;
    const u = (m[12] * depth + sxz) / denominator, v = (m[13] * depth + syz) / denominator;
    const px = this._width * .5 * this._projection[0], py = this._height * .5 * this._projection[5];
    const xx = (u * u - (m[12] * m[12] - sxx) / denominator) * px * px;
    const yy = (v * v - (m[13] * m[13] - syy) / denominator) * py * py;
    const xy = -(u * v - (m[12] * m[13] - sxy) / denominator) * px * py;
    const cx = this._width * .5 * (1 - this._projection[8]) + px * u;
    const cy = this._height * .5 * (1 + this._projection[9]) - py * v;
    const half = (xx + yy) / 2, delta = Math.sqrt(Math.max(0, (xx - yy) ** 2 / 4 + xy * xy));
    const rx = Math.sqrt(Math.max(.04, half + delta)), ry = Math.sqrt(Math.max(.04, half - delta));
    if (rx < .22 || cx + rx < 0 || cx - rx > this._width || cy + rx < 0 || cy - rx > this._height) return;
    this._items.push({ kind: 'sphere', depth: -depth, x: cx, y: cy, rx, ry, angle: .5 * Math.atan2(2 * xy, xx - yy), material, opacity: material.opacity ?? 1, order: object.renderOrder || 0 });
  }

  _cloud(object, material) {
    // Preserve the sculpted 3D outline while shading it as one soft volume.
    // Drawing hundreds of individually shaded Canvas triangles would reveal
    // facets that do not appear with the WebGL mesh's smooth vertex normals.
    const m = object.matrixWorld.elements, points = [];
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    let depth = 0;
    for (const [x, y, z] of object.geometry.userData.cloudOutline) {
      const q = this._project(
        m[0] * x + m[4] * y + m[8] * z + m[12],
        m[1] * x + m[5] * y + m[9] * z + m[13],
        m[2] * x + m[6] * y + m[10] * z + m[14]
      );
      if (q[2] >= -this._near) return;
      points.push([q[0], q[1]]); depth += q[2];
      left = Math.min(left, q[0]); right = Math.max(right, q[0]);
      top = Math.min(top, q[1]); bottom = Math.max(bottom, q[1]);
    }
    if (!points.length || right < 0 || left > this._width || bottom < 0 || top > this._height) return;
    this._items.push({ kind: 'cloud', points, left, top, right, bottom, depth: depth / points.length, material, opacity: material.opacity ?? 1, order: object.renderOrder || 0 });
  }

  _paintedFace(object, material) {
    // Paint a small curved warp as one depth-sorted item. This preserves the
    // head surface in profile without interleaving hundreds of alpha edges.
    const image = material.map?.image || material.map?.source?.data;
    if (!image?.width || !image?.height) return;
    const face = object.userData.paintedFace, m = object.matrixWorld.elements;
    const localPoint = (x, y) => {
      const z = face.z;
      return [m[0]*x+m[4]*y+m[8]*z+m[12], m[1]*x+m[5]*y+m[9]*z+m[13], m[2]*x+m[6]*y+m[10]*z+m[14]];
    };
    const center = localPoint((face.xMin+face.xMax)*.5,(face.yMin+face.yMax)*.5);
    const facing = m[8]*(this._cameraPosition.x-center[0])+m[9]*(this._cameraPosition.y-center[1])+m[10]*(this._cameraPosition.z-center[2]);
    if (facing <= 0) return;
    const p=object.geometry.attributes.position, uv=object.geometry.attributes.uv;
    const vertices=[];
    for(let row=0;row<=4;row++) for(let column=0;column<=4;column++) {
      const index=Math.round(row*face.rows/4)*(face.columns+1)+Math.round(column*face.columns/4);
      const x=p.getX(index),y=p.getY(index),z=p.getZ(index);
      const q=this._project(m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]);
      vertices.push({q,u:uv.getX(index),v:uv.getY(index)});
    }
    const triangles=[];
    for(let row=0;row<4;row++) for(let column=0;column<4;column++) {
      const index=row*5+column;
      for(const corners of [[index,index+5,index+1],[index+1,index+5,index+6]]) {
        const [a,b,c]=corners.map(i=>vertices[i]);
        if(Math.max(a.q[2],b.q[2],c.q[2])>=-this._near)continue;
        const area=(b.q[0]-a.q[0])*(c.q[1]-a.q[1])-(b.q[1]-a.q[1])*(c.q[0]-a.q[0]);
        if(area>=0)continue;
        triangles.push({x1:a.q[0],y1:a.q[1],x2:b.q[0],y2:b.q[1],x3:c.q[0],y3:c.q[1],uv:[a.u,a.v,b.u,b.v,c.u,c.v],texture:material.map,image,opacity:material.opacity??1,textureOverlap:.85});
      }
    }
    this._items.push({kind:'painted-face',triangles,depth:this._project(...center)[2]+.001,opacity:material.opacity??1,order:object.renderOrder||0});
  }

  _tube(object, material) {
    const p = object.geometry.parameters, path = p.path;
    if (!path) return false;
    let cache = this._geometries.get(object.geometry);
    if (!cache?.tubePoints) {
      const points = path.getPoints(Math.min(16, p.tubularSegments || 16));
      cache = { tubePoints: points }; this._geometries.set(object.geometry, cache);
    }
    const m = object.matrixWorld.elements, scale = Math.max(Math.hypot(m[0], m[1], m[2]), Math.hypot(m[4], m[5], m[6]), Math.hypot(m[8], m[9], m[10]));
    let previous = null;
    for (const v of cache.tubePoints) {
      const x = m[0] * v.x + m[4] * v.y + m[8] * v.z + m[12], y = m[1] * v.x + m[5] * v.y + m[9] * v.z + m[13], z = m[2] * v.x + m[6] * v.y + m[10] * v.z + m[14];
      const q = this._project(x, y, z);
      if (previous && q[2] < -this._near && previous[2] < -this._near) {
        const depth = (q[2] + previous[2]) * .5;
        const width = Math.max(.45, p.radius * scale * this._focal / -depth * 2);
        if (!(q[0] < -width && previous[0] < -width || q[0] > this._width + width && previous[0] > this._width + width || q[1] < -width && previous[1] < -width || q[1] > this._height + width && previous[1] > this._height + width)) {
          this._items.push({ kind: 'line', depth, x1: previous[0], y1: previous[1], x2: q[0], y2: q[1], width, material, color: this._color(material, 1.01), opacity: material.opacity ?? 1, order: object.renderOrder || 0 });
        }
      }
      previous = q;
    }
    return true;
  }

  _sprite(object) {
    const material = object.material;
    if (!material || material.visible === false || material.opacity <= 0) return;
    const m = object.matrixWorld.elements, q = this._project(m[12], m[13], m[14]);
    if (q[2] >= -this._near || q[3] <= 0) return;
    const sx = Math.hypot(m[0], m[1], m[2]), sy = Math.hypot(m[4], m[5], m[6]);
    const w = sx * this._focal / -q[2], h = sy * this._focal / -q[2];
    if (this._hidden({ x: m[12], y: m[13], z: m[14], radius: Math.max(sx, sy) * .55 }, object)) return;
    if (q[0] + w < 0 || q[0] - w > this._width || q[1] + h < 0 || q[1] - h > this._height) return;
    this._items.push({ kind: 'sprite', depth: q[2], x: q[0], y: q[1], w, h, cx: object.center?.x ?? .5, cy: object.center?.y ?? .5, material, image: material.map?.image || material.map?.source?.data, opacity: material.opacity ?? 1, order: object.renderOrder || 0 });
  }

  _mesh(object) {
    if (!object.geometry?.attributes?.position) return;
    const mats = Array.isArray(object.material) ? object.material : [object.material];
    const primary = mats[0];
    if (!primary || primary.visible === false || primary.opacity <= .001) return;
    const source = object.geometry;
    // Use the source bound even for analytic sphere/tube rendering.
    if (!source.boundingSphere) source.computeBoundingSphere();
    const bound = this._bound(object, { sphere: source.boundingSphere });
    if (this._hidden(bound, object)) return;
    const q = this._project(bound.x, bound.y, bound.z);
    const projectedRadius = bound.radius * this._focal / Math.max(this._near, -q[2] - bound.radius);
    if (q[2] - bound.radius > -this._near || q[0] + projectedRadius < -2 || q[0] - projectedRadius > this._width + 2 || q[1] + projectedRadius < -2 || q[1] - projectedRadius > this._height + 2) return;
    if (object.userData.paintedFace) { this._paintedFace(object,primary); return; }
    if (source.userData.cloudOutline && !primary.map) { this._cloud(object, primary); return; }
    if (source.type === 'SphereGeometry' && (source.parameters.phiLength ?? TAU) > 6.27 && (source.parameters.thetaLength ?? Math.PI) > 3.13 && !primary.map) {
      this._sphere(object, primary, source.parameters.radius ?? 1); return;
    }
    if (source.type === 'TubeGeometry' && !primary.map && this._tube(object, primary)) return;
    const cache = this._geometry(source), p = cache.p, count = p.length / 3;
    let projected = this._objectBuffers.get(object);
    if (!projected || projected.length !== p.length) { projected = new Float32Array(p.length); this._objectBuffers.set(object, projected); }
    this._modelView.multiplyMatrices(this._view, object.matrixWorld);
    const mv = this._modelView.elements, projection = this._projection;
    for (let i = 0; i < count; i++) {
      const k = i * 3, x = p[k], y = p[k + 1], z = p[k + 2];
      const vx = mv[0] * x + mv[4] * y + mv[8] * z + mv[12], vy = mv[1] * x + mv[5] * y + mv[9] * z + mv[13], vz = mv[2] * x + mv[6] * y + mv[10] * z + mv[14];
      const cw = projection[3] * vx + projection[7] * vy + projection[11] * vz + projection[15];
      projected[k] = ((projection[0] * vx + projection[4] * vy + projection[8] * vz + projection[12]) / cw * .5 + .5) * this._width;
      projected[k + 1] = (-(projection[1] * vx + projection[5] * vy + projection[9] * vz + projection[13]) / cw * .5 + .5) * this._height;
      projected[k + 2] = vz;
    }
    this._normalMatrix.getNormalMatrix(object.matrixWorld); const nm = this._normalMatrix.elements;
    for (let i = 0, face = 0; i < cache.count; i += 3, face++) {
      const ai = cache.index ? cache.index[i] : i, bi = cache.index ? cache.index[i + 1] : i + 1, ci = cache.index ? cache.index[i + 2] : i + 2;
      const a = ai * 3, b = bi * 3, c = ci * 3;
      const z1 = projected[a + 2], z2 = projected[b + 2], z3 = projected[c + 2];
      if (z1 >= -this._near || z2 >= -this._near || z3 >= -this._near) continue;
      const x1 = projected[a], y1 = projected[a + 1], x2 = projected[b], y2 = projected[b + 1], x3 = projected[c], y3 = projected[c + 1];
      if (Math.max(x1, x2, x3) < 0 || Math.min(x1, x2, x3) > this._width || Math.max(y1, y2, y3) < 0 || Math.min(y1, y2, y3) > this._height) continue;
      const area = (x2 - x1) * (y3 - y1) - (y2 - y1) * (x3 - x1);
      if (!Number.isFinite(area) || Math.abs(area) < .045) continue;
      const material = mats[cache.materials[face]] || primary;
      if (!material || material.visible === false || material.opacity <= .001) continue;
      if (material.side !== THREE.DoubleSide && (material.side === THREE.BackSide ? area <= 0 : area >= 0)) continue;
      let nx, ny, nz;
      if (cache.n) { nx = cache.n[a] + cache.n[b] + cache.n[c]; ny = cache.n[a + 1] + cache.n[b + 1] + cache.n[c + 1]; nz = cache.n[a + 2] + cache.n[b + 2] + cache.n[c + 2]; }
      else { const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2]; nx = uy * vz - uz * vy; ny = uz * vx - ux * vz; nz = ux * vy - uy * vx; }
      const wx = nm[0] * nx + nm[3] * ny + nm[6] * nz, wy = nm[1] * nx + nm[4] * ny + nm[7] * nz, wz = nm[2] * nx + nm[5] * ny + nm[8] * nz;
      const inv = (area > 0 ? -1 : 1) / (Math.hypot(wx, wy, wz) || 1);
      const brightness = this._shade(material, wx * inv, wy * inv, wz * inv);
      const item = { kind: 'triangle', depth: (z1 + z2 + z3) / 3, x1, y1, x2, y2, x3, y3, material, color: this._color(material, brightness), opacity: material.opacity ?? 1, order: object.renderOrder || 0 };
      if (material.map && cache.uv) {
        const image = material.map.image || material.map.source?.data;
        if (image && (image.width || image.videoWidth) && (image.height || image.videoHeight)) {
          item.image = image; item.texture = material.map;
          // Printed decals sit only millimeters above their book or board.
          // Mean-depth sorting needs a small bias to keep both halves visible.
          item.depth += object.userData.textureDepthBias ?? .30;
          item.uv = [cache.uv[ai * 2], cache.uv[ai * 2 + 1], cache.uv[bi * 2], cache.uv[bi * 2 + 1], cache.uv[ci * 2], cache.uv[ci * 2 + 1]];
        }
      }
      this._items.push(item);
    }
  }

  _pathTriangle(t, expand = false) {
    const ctx = this.context;
    let { x1, y1, x2, y2, x3, y3 } = t;
    if (expand) {
      const cx = (x1 + x2 + x3) / 3, cy = (y1 + y2 + y3) / 3;
      const amount=typeof expand==='number'?expand:.28;
      const ex = (x, y) => { const r = Math.hypot(x - cx, y - cy) || 1; return [x + (x - cx) / r * amount, y + (y - cy) / r * amount]; };
      [x1, y1] = ex(x1, y1); [x2, y2] = ex(x2, y2); [x3, y3] = ex(x3, y3);
    }
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.closePath();
  }

  _textureTriangle(t) {
    const ctx = this.context, texture = t.texture;
    if (texture.matrixAutoUpdate) texture.updateMatrix();
    const e = texture.matrix.elements, iw = t.image.width || t.image.videoWidth, ih = t.image.height || t.image.videoHeight;
    const uv = [];
    for (let i = 0; i < 6; i += 2) {
      const a = t.uv[i], b = t.uv[i + 1], u = e[0] * a + e[3] * b + e[6], v = e[1] * a + e[4] * b + e[7];
      uv.push(u * iw, (texture.flipY === false ? v : 1 - v) * ih);
    }
    const [u1, v1, u2, v2, u3, v3] = uv;
    const det = u1 * (v2 - v3) + u2 * (v3 - v1) + u3 * (v1 - v2);
    if (Math.abs(det) < .00001) { this._pathTriangle(t, t.opacity > .99); ctx.fillStyle = t.color; ctx.fill(); return; }
    const a = (t.x1 * (v2 - v3) + t.x2 * (v3 - v1) + t.x3 * (v1 - v2)) / det;
    const c = (t.x1 * (u3 - u2) + t.x2 * (u1 - u3) + t.x3 * (u2 - u1)) / det;
    const fX = (t.x1 * (u2 * v3 - u3 * v2) + t.x2 * (u3 * v1 - u1 * v3) + t.x3 * (u1 * v2 - u2 * v1)) / det;
    const b = (t.y1 * (v2 - v3) + t.y2 * (v3 - v1) + t.y3 * (v1 - v2)) / det;
    const d = (t.y1 * (u3 - u2) + t.y2 * (u1 - u3) + t.y3 * (u2 - u1)) / det;
    const fY = (t.y1 * (u2 * v3 - u3 * v2) + t.y2 * (u3 * v1 - u1 * v3) + t.y3 * (u1 * v2 - u2 * v1)) / det;
    ctx.save(); this._pathTriangle(t, t.textureOverlap ?? true); ctx.clip(); ctx.transform(a, b, c, d, fX, fY);
    try { ctx.drawImage(t.image, 0, 0); } catch { /* An unloaded texture is simply retried on the next frame. */ }
    ctx.restore();
  }

  _draw(item) {
    const ctx = this.context;
    ctx.globalAlpha = clamp(item.opacity, 0, 1);
    if (item.kind === 'triangle') {
      if (item.image) this._textureTriangle(item);
      else {
        const opaque = item.opacity > .99 && !item.material.transparent;
        this._pathTriangle(item, item.opacity > .99);
        ctx.fillStyle = item.color; ctx.fill();
        // Canvas antialiases each face independently. A subpixel seam overlap
        // keeps the coast below from showing through skinny island triangles.
        if (opaque) {
          ctx.strokeStyle = item.color; ctx.lineWidth = .6;
          ctx.lineJoin = 'round'; ctx.stroke();
        }
      }
      this.info.render.triangles++;
    } else if (item.kind === 'line') {
      ctx.beginPath(); ctx.moveTo(item.x1, item.y1); ctx.lineTo(item.x2, item.y2); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = item.width; ctx.strokeStyle = item.color; ctx.stroke(); this.info.render.lines++;
    } else if (item.kind === 'painted-face') {
      ctx.save();ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
      for(const triangle of item.triangles)this._textureTriangle(triangle);
      ctx.restore();this.info.render.points++;
    } else if (item.kind === 'cloud') {
      const points = item.points, last = points[points.length - 1];
      ctx.beginPath(); ctx.moveTo((last[0] + points[0][0]) * .5, (last[1] + points[0][1]) * .5);
      for (let i = 0; i < points.length; i++) {
        const a = points[i], b = points[(i + 1) % points.length];
        ctx.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) * .5, (a[1] + b[1]) * .5);
      }
      ctx.closePath();
      const x = (item.left + item.right) * .5;
      const gradient = ctx.createLinearGradient(x, item.top, x, item.bottom);
      gradient.addColorStop(0, this._color(item.material, 1.14));
      gradient.addColorStop(.52, this._color(item.material, 1.07));
      gradient.addColorStop(.76, this._color(item.material, .99));
      gradient.addColorStop(1, this._color(item.material, .78));
      ctx.fillStyle = gradient; ctx.fill(); this.info.render.points++;
    } else if (item.kind === 'sphere') {
      ctx.save(); ctx.translate(item.x, item.y); ctx.rotate(item.angle); ctx.scale(item.rx, item.ry);
      ctx.beginPath(); ctx.arc(0, 0, 1, 0, TAU);
      if (item.material.isMeshBasicMaterial || item.rx < 2.5) ctx.fillStyle = this._color(item.material, 1);
      else {
        const ca = Math.cos(item.angle), sa = Math.sin(item.angle);
        const lx = this._lightScreen.x * ca + this._lightScreen.y * sa, ly = -this._lightScreen.x * sa + this._lightScreen.y * ca;
        const gradient = ctx.createRadialGradient(lx * .37, ly * .37, .06, -.04, .03, 1.14);
        gradient.addColorStop(0, this._color(item.material, 1.17)); gradient.addColorStop(.42, this._color(item.material, 1.02)); gradient.addColorStop(.82, this._color(item.material, .83)); gradient.addColorStop(1, this._color(item.material, .64));
        ctx.fillStyle = gradient;
      }
      ctx.fill(); ctx.restore(); this.info.render.points++;
    } else if (item.kind === 'sprite') {
      ctx.save(); ctx.translate(item.x, item.y); ctx.rotate(-item.material.rotation || 0);
      if (item.image) { try { ctx.drawImage(item.image, -item.w * item.cx, -item.h * (1 - item.cy), item.w, item.h); } catch {} }
      else { ctx.fillStyle = this._color(item.material, 1); ctx.fillRect(-item.w * item.cx, -item.h * (1 - item.cy), item.w, item.h); }
      ctx.restore();
    }
    this.info.render.calls++;
  }

  render(scene, camera) {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - this._lastRender < 1000 / this.maxFPS) return;
    this._lastRender = now;
    scene.updateMatrixWorld(); camera.updateMatrixWorld();
    this._view.copy(camera.matrixWorldInverse); this._vp.multiplyMatrices(camera.projectionMatrix, this._view);
    this._projection = camera.projectionMatrix.elements; this._near = Math.max(.001, camera.near || .05);
    this._focal = this._height * .5 * this._projection[5]; this._cameraPosition.setFromMatrixPosition(camera.matrixWorld);
    this._items.length = 0; this._lights.length = 0; this._occluder = null;
    scene.traverseVisible(o => {
      if (o.isDirectionalLight) {
        const direction = o.getWorldPosition(v3()).sub(o.target.getWorldPosition(v3())).normalize();
        this._lights.push({ x: direction.x, y: direction.y, z: direction.z, strength: .30 * o.intensity / (1 + o.intensity * .40) });
      }
      if (o.isMesh && o.geometry?.type === 'SphereGeometry' && (o.geometry.parameters.radius || 0) >= 2 && !Array.isArray(o.material) && !o.material.transparent && o.material.opacity >= .99) {
        const center = o.getWorldPosition(v3()), scale = o.getWorldScale(v3());
        const radius = o.geometry.parameters.radius * Math.min(scale.x, scale.y, scale.z);
        const direction = center.clone().sub(this._cameraPosition), distance = direction.length();
        if (distance > radius && (!this._occluder || radius > this._occluder.radius)) this._occluder = { object: o, center, radius, dx: direction.x, dy: direction.y, dz: direction.z, distance, angle: Math.asin(radius / distance) };
      }
    });
    const main = this._lights[0] || { x: -.5, y: .8, z: .5 }, ve = this._view.elements;
    let lx = ve[0] * main.x + ve[4] * main.y + ve[8] * main.z, ly = -(ve[1] * main.x + ve[5] * main.y + ve[9] * main.z);
    const ll = Math.hypot(lx, ly) || 1; this._lightScreen = { x: lx / ll, y: ly / ll };
    scene.traverseVisible(object => {
      if (object.layers && camera.layers && !object.layers.test(camera.layers)) return;
      if (object.isSprite) this._sprite(object); else if (object.isMesh) this._mesh(object);
    });
    this._items.sort((a, b) => (a.order - b.order) || (a.depth - b.depth));
    const ctx = this.context, ratio = this._pixelRatio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0); ctx.globalAlpha = 1; ctx.clearRect(0, 0, this._width, this._height);
    if (scene.background?.isColor) { ctx.fillStyle = scene.background.getStyle(); ctx.fillRect(0, 0, this._width, this._height); }
    else if (this._clearAlpha > 0) { ctx.globalAlpha = this._clearAlpha; ctx.fillStyle = this._clearColor.getStyle(); ctx.fillRect(0, 0, this._width, this._height); }
    this.info.render.calls = this.info.render.triangles = this.info.render.lines = this.info.render.points = 0;
    for (const item of this._items) this._draw(item);
    ctx.globalAlpha = 1;
  }
}
