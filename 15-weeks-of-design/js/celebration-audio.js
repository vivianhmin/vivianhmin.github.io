// Arrival uses Vivian's supplied recording at its original pitch and speed.
// The ending retains its local applause, crowd whoops, and bell fanfare.
export const CELEBRATION_DURATIONS = Object.freeze({ yahoo: 1.296, complete: 5.3 });
const SAMPLE_RATE = 24000;
const TWO_PI = Math.PI * 2;
let preparedCompletion;

function randomSequence(seed) {
  let x = seed >>> 0;
  return () => {
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    return (x >>> 0) / 4294967296;
  };
}
function stereo(duration) {
  const length = Math.round(duration * SAMPLE_RATE);
  return [new Float32Array(length), new Float32Array(length)];
}
function panGains(pan) {
  const angle = (Math.max(-1, Math.min(1, pan)) + 1) * Math.PI / 4;
  return [Math.cos(angle), Math.sin(angle)];
}
function addSample(track, index, value, gains) {
  if (index < 0 || index >= track[0].length) return;
  track[0][index] += value * gains[0];
  track[1][index] += value * gains[1];
}
function bell(track, offset, frequency, duration, level, pan = 0) {
  const gains = panGains(pan), first = Math.round(offset * SAMPLE_RATE);
  for (let i = 0; i < duration * SAMPLE_RATE; i++) {
    const t = i / SAMPLE_RATE;
    const attack = Math.min(1, t / .006);
    const envelope = attack * Math.exp(-t * 7.5) * Math.min(1, (duration - t) / .05);
    const sample = Math.sin(TWO_PI * frequency * t)
      + .22 * Math.sin(TWO_PI * frequency * 2.01 * t) * Math.exp(-t * 8);
    addSample(track, first + i, sample * envelope * level, gains);
  }
}
function whoop(track, offset, duration, pitch, level, pan, seed, syllable = 'woo') {
  const first = Math.round(offset * SAMPLE_RATE), gains = panGains(pan);
  const random = randomSequence(seed), initialPhase = random() * TWO_PI;
  let phase = initialPhase;
  const harmonics = new Float64Array(15);
  for (let i = 0; i < duration * SAMPLE_RATE; i++) {
    const t = i / SAMPLE_RATE, u = t / duration;
    // A fast scoop, a high held vowel, then a smiling fall.
    const contour = u < .28 ? .72 + 1.5 * u : 1.14 - .34 * (u - .28) / .72;
    const fundamental = pitch * contour * (1 + .012 * Math.sin(TWO_PI * 6.2 * t));
    phase += TWO_PI * fundamental / SAMPLE_RATE;
    if (i % 32 === 0) {
      const opening = syllable === 'yeah' ? Math.sin(Math.min(1, u / .42) * Math.PI / 2) : 0;
      const f1 = 430 + 510 * opening, f2 = 970 + 730 * opening, f3 = 2700 + 300 * opening;
      for (let h = 1; h < harmonics.length; h++) {
        const frequency = fundamental * h;
        const formant = .07 + .95 / (1 + ((frequency - f1) / 170) ** 2)
          + .62 / (1 + ((frequency - f2) / 245) ** 2)
          + .21 / (1 + ((frequency - f3) / 380) ** 2);
        harmonics[h] = formant / Math.pow(h, 1.14);
      }
    }
    let sample = 0;
    for (let h = 1; h < harmonics.length; h++) sample += Math.sin(phase * h) * harmonics[h];
    const envelope = Math.pow(Math.sin(Math.PI * u), .7)
      * Math.min(1, t / .025) * Math.min(1, (duration - t) / .06);
    // A little unvoiced air gives the whoop a softer vocal edge.
    sample += (random() * 2 - 1) * .022;
    addSample(track, first + i, sample * envelope * level, gains);
  }
}
function applause(track) {
  const random = randomSequence(0x15d3516e);
  // Individual clap trains are deliberately asynchronous, with different
  // positions, rates, attack clusters, and air/room tails.
  for (let person = 0; person < 14; person++) {
    const pan = - .93 + person / 13 * 1.86, gains = panGains(pan);
    const interval = .27 + random() * .23;
    let at = .07 + random() * .35;
    while (at < 4.82) {
      const level = (.15 + random() * .14) * Math.min(1, at / .35)
        * Math.min(1, (5.1 - at) / .9);
      const first = Math.round(at * SAMPLE_RATE);
      const tail = .10 + random() * .08;
      const damping = .32 + random() * .35;
      let previousNoise = 0, high = 0, low = 0;
      for (let i = 0; i < tail * SAMPLE_RATE; i++) {
        const t = i / SAMPLE_RATE, noise = random() * 2 - 1;
        high = .84 * (high + noise - previousNoise); previousNoise = noise;
        low += damping * (high - low);
        const a = Math.exp(-t * 62);
        const b = t > .009 ? .62 * Math.exp(-(t - .009) * 86) : 0;
        const c = t > .022 ? .31 * Math.exp(-(t - .022) * 65) : 0;
        const envelope = Math.min(1, t / .001) * (a + b + c + .13 * Math.exp(-t * 22))
          * Math.min(1, (tail - t) / .012);
        const sample = low * envelope * level;
        addSample(track, first + i, sample, gains);
        addSample(track, first + i + 809, sample * .18, [gains[1], gains[0]]);
        addSample(track, first + i + 1741, sample * .09, gains);
      }
      at += interval * (.83 + random() * .34);
    }
  }
}
function finishWave(track) {
  let peak = 0;
  const length = track[0].length;
  for (let i = 0; i < length; i++) {
    const fade = Math.min(1, i / (SAMPLE_RATE * .004), (length - 1 - i) / (SAMPLE_RATE * .08));
    track[0][i] *= fade; track[1][i] *= fade;
    peak = Math.max(peak, Math.abs(track[0][i]), Math.abs(track[1][i]));
  }
  // Preserve headroom for the looping soundtrack; never boost a quiet tail.
  const scale = peak > .76 ? .76 / peak : 1;
  if (scale < 1) for (const channel of track) for (let i = 0; i < length; i++) channel[i] *= scale;
  return track;
}
function makeCompletionCue() {
  if (preparedCompletion) return preparedCompletion;
  const track = stereo(CELEBRATION_DURATIONS.complete);
  applause(track);
  const cheers = [
    [.10,.92,390,.22,-.68,'yeah'], [.63,1.05,510,.23,.73,'woo'],
    [1.24,.83,660,.20,-.38,'woo'], [1.78,1.12,340,.24,.34,'yeah'],
    [2.61,.91,540,.23,-.78,'woo'], [3.08,.96,720,.19,.70,'woo'],
    [3.66,.84,430,.20,-.11,'yeah'], [4.03,.80,590,.15,.46,'woo'],
  ];
  cheers.forEach((c, i) => whoop(track, ...c.slice(0,5), 143 + i * 17, c[5]));
  [523.25,659.25,783.99,1046.5].forEach((frequency, i) =>
    bell(track, .035 + i * .14, frequency, .92, .041, (i - 1.5) * .25));
  bell(track, 1.02, 1318.5, .70, .028, -.4);
  bell(track, 1.17, 1568, .74, .026, .4);
  preparedCompletion = finishWave(track);
  return preparedCompletion;
}

/**
 * getContext returns the already user-unlocked AudioContext owned by the game.
 * yahoo()/complete() replace the previous cue and request playback.
 * stop() immediately silences both the recording and the generated ending cue.
 * Music playback and AudioContext lifetime remain under the caller's control.
 */
export function createCelebrationAudio({ getContext = () => null, isEnabled = () => true } = {}) {
  const buffers = new WeakMap();
  const arrival = new Audio(new URL('../assets/sfx/yay.mp3', import.meta.url).href);
  arrival.id = 'arrival-cheer';
  arrival.preload = 'auto';
  arrival.loop = false;
  arrival.playbackRate = 1;
  arrival.volume = .84;
  arrival.hidden = true;
  document.body.append(arrival);
  let active = null;
  function enabled() { try { return Boolean(isEnabled()); } catch { return false; } }
  function stop() {
    arrival.pause();
    try { arrival.currentTime = 0; } catch {}
    if (active) {
      const current = active; active = null;
      try { current.gain.gain.value = 0; } catch {}
      try { current.source.stop(); } catch {}
      for (const node of current.nodes) try { node.disconnect(); } catch {}
    }
  }
  function yahoo() {
    stop();
    if (!enabled()) return false;
    try {
      arrival.play().catch(() => {});
      return true;
    } catch { return false; }
  }
  function complete() {
    stop();
    if (!enabled()) return false;
    let context;
    try { context = getContext(); } catch { return false; }
    if (!context || context.state === 'closed') return false;
    try {
      if (context.state === 'suspended' && typeof context.resume === 'function') {
        const resumed = context.resume();
        resumed?.catch?.(() => {});
      }
      let buffer = buffers.get(context);
      if (!buffer) {
        const channels = makeCompletionCue();
        buffer = context.createBuffer(2, channels[0].length, SAMPLE_RATE);
        channels.forEach((samples, channel) => buffer.getChannelData(channel).set(samples));
        buffers.set(context, buffer);
      }
      const source = context.createBufferSource(), gain = context.createGain();
      source.buffer = buffer; gain.gain.value = .84;
      source.connect(gain); gain.connect(context.destination);
      const cue = { source, gain, nodes: [source, gain] };
      active = cue;
      source.onended = () => {
        for (const node of cue.nodes) try { node.disconnect(); } catch {}
        if (active === cue) active = null;
      };
      source.start(context.currentTime + .012);
      return true;
    } catch { stop(); return false; }
  }
  return Object.freeze({ yahoo, complete, stop });
}
