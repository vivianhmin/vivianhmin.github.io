import * as THREE from '../vendor/three.module.js';

// The sky itself belongs to CSS. These palettes light the same dimensional
// green globe as morning turns to evening. The camera supplies the light
// directions so the traveler stays clearly lit in every phase.
const PALETTES = {
  day: {
    colors: {
      sea: '#25b8d2', cloud: '#fffaf1', halo: '#b8f6f1',
      route: '#fff0ba', sun: '#fff6ed', fill: '#fffaf6',
      hemisphere: '#fff6e8', ground: '#d7c3b8'
    },
    values: {
      haloOpacity: .20, routeOpacity: .78,
      sunIntensity: 2.3, fillIntensity: 1.4, hemisphereIntensity: 1.85,
      exposure: 1.10
    }
  },
  sunset: {
    colors: {
      sea: '#6c9fb8', cloud: '#ffdfca', halo: '#ffc1ba',
      route: '#ffe2a6', sun: '#ffe6d1', fill: '#fff1f6',
      hemisphere: '#ffe9dc', ground: '#c6afb9'
    },
    values: {
      haloOpacity: .28, routeOpacity: .85,
      sunIntensity: 2.15, fillIntensity: 1.45, hemisphereIntensity: 1.65,
      exposure: 1.10
    }
  },
  night: {
    colors: {
      sea: '#284c83', cloud: '#c1cdea', halo: '#899fe6',
      route: '#ffe0a8', sun: '#f4f6ff', fill: '#e8eaff',
      hemisphere: '#e7e9f9', ground: '#9390ab'
    },
    values: {
      haloOpacity: .31, routeOpacity: .94,
      sunIntensity: 2.0, fillIntensity: 1.6, hemisphereIntensity: 1.55,
      exposure: 1.10
    }
  }
};

const DURATION = 1.1;
const COLOR_KEYS = Object.keys(PALETTES.day.colors);
const VALUE_KEYS = Object.keys(PALETTES.day.values);
const smoothstep = value => value * value * (3 - 2 * value);

function makeState(palette) {
  const colors = {};
  for (const key of COLOR_KEYS) colors[key] = new THREE.Color(palette.colors[key]);
  return {
    colors,
    values: { ...palette.values }
  };
}

function copyState(target, source) {
  for (const key of COLOR_KEYS) target.colors[key].copy(source.colors[key]);
  for (const key of VALUE_KEYS) target.values[key] = source.values[key];
}

/**
 * Link the supplied scene environment to the presentation's actual week.
 * setWeek(1..15, immediate=false) is the only method that changes sky datasets.
 * update(dt, time) takes seconds. It never infers a week from highlighted UI.
 */
export function createEnvironment({
  scene, renderer, seaMat, cloudMat, halo, sun, fill,
  hemisphere, routeMaterial
} = {}) {
  const stages = Object.fromEntries(Object.entries(PALETTES).map(([key, value]) => [key, makeState(value)]));
  const current = makeState(PALETTES.day);
  const from = makeState(PALETTES.day);
  let phase = 'day';
  let target = stages.day;
  let transitionTime = DURATION;
  // Also accept the game's original unnamed hemisphere light.
  const ambient = hemisphere || scene?.children.find(object => object.isHemisphereLight);
  const haloMaterial = halo?.material || halo;
  const body = typeof document !== 'undefined' ? document.body : null;

  const setMaterialColor = (material, color) => {
    if (Array.isArray(material)) {
      for (const part of material) part?.color?.copy(color);
    } else material?.color?.copy(color);
  };

  function apply() {
    const c = current.colors, v = current.values;
    setMaterialColor(seaMat, c.sea);
    setMaterialColor(cloudMat, c.cloud);
    setMaterialColor(haloMaterial, c.halo);
    setMaterialColor(routeMaterial, c.route);
    if (haloMaterial) haloMaterial.opacity = v.haloOpacity;
    if (routeMaterial) routeMaterial.opacity = v.routeOpacity;
    if (sun) {
      sun.color.copy(c.sun); sun.intensity = v.sunIntensity;
    }
    if (fill) {
      fill.color.copy(c.fill); fill.intensity = v.fillIntensity;
    }
    if (ambient) {
      ambient.color.copy(c.hemisphere); ambient.groundColor.copy(c.ground);
      ambient.intensity = v.hemisphereIntensity;
    }
    if (renderer) renderer.toneMappingExposure = v.exposure;
  }

  function setWeek(week, immediate = false) {
    const number = Number(week);
    const exactWeek = THREE.MathUtils.clamp(Number.isFinite(number) ? Math.round(number) : 1, 1, 15);
    const nextPhase = exactWeek <= 5 ? 'day' : exactWeek <= 10 ? 'sunset' : 'night';
    if (body) {
      body.dataset.sky = nextPhase;
      body.dataset.skyWeek = String(exactWeek);
    }
    if (immediate) {
      phase = nextPhase; target = stages[phase]; transitionTime = DURATION;
      copyState(current, target); copyState(from, target); apply();
      return;
    }
    // A second arrival call or another week within a phase must not restart
    // the same transition. Interruption starts from the exact displayed state.
    if (nextPhase === phase) return;
    copyState(from, current);
    phase = nextPhase; target = stages[phase]; transitionTime = 0;
  }

  function update(dt, _time) {
    if (transitionTime < DURATION) {
      const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;
      transitionTime = Math.min(DURATION, transitionTime + step);
      const blend = smoothstep(transitionTime / DURATION);
      for (const key of COLOR_KEYS) current.colors[key].lerpColors(from.colors[key], target.colors[key], blend);
      for (const key of VALUE_KEYS) current.values[key] = THREE.MathUtils.lerp(from.values[key], target.values[key], blend);
    }
    apply();
  }

  setWeek(1, true);
  return { setWeek, update };
}
