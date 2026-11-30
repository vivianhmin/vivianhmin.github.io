// A local, softly filtered airplane pass. No speech, recording, or remote asset.
// The caller owns the AudioContext and stops this cue on mute/restart/visibility.
export const FLIGHT_AUDIO_DURATION = Object.freeze({ default: 2.8, min: .65, max: 7 });

function durationOf(value) {
  let duration;
  try { duration = Number(value); } catch { duration = NaN; }
  if (!Number.isFinite(duration)) duration = FLIGHT_AUDIO_DURATION.default;
  return Math.min(FLIGHT_AUDIO_DURATION.max, Math.max(FLIGHT_AUDIO_DURATION.min, duration));
}

function noiseBuffer(context) {
  // A deterministic two-second noise loop is long enough to avoid a buzz.
  // Filtering and the envelope hide its seam; it is never played unfiltered.
  const sampleRate = 24000;
  const buffer = context.createBuffer(1, sampleRate * 2, sampleRate);
  const samples = buffer.getChannelData(0);
  let state = 0x15f117;
  for (let i = 0; i < samples.length; i++) {
    state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
    samples[i] = ((state >>> 0) / 4294967296 * 2 - 1) * .8;
  }
  return buffer;
}

function envelope(peak, roundedness) {
  const curve = new Float32Array(160);
  for (let i = 1; i < curve.length - 1; i++) {
    const progress = i / (curve.length - 1);
    curve[i] = peak * Math.pow(Math.sin(Math.PI * progress), roundedness);
  }
  return curve;
}

const AIR_ENVELOPE = envelope(.46, 1.25);
const LOW_ENVELOPE = envelope(.15, 1.65);

/**
 * play(seconds=2.8) replaces any active pass and returns whether it was scheduled.
 * Durations are clamped to 0.65–7 seconds. stop() silences every owned node.
 * No AudioContext is created here: use the game's already unlocked context.
 */
export function createFlightAudio({ getContext = () => null, isEnabled = () => true } = {}) {
  const noise = new WeakMap();
  let active = null;

  function enabled() {
    try { return Boolean(isEnabled()); } catch { return false; }
  }

  function release(cue, stopSource) {
    if (!cue || cue.released) return;
    cue.released = true;
    if (cue.timeout !== null) clearTimeout(cue.timeout);
    if (active === cue) active = null;
    // The master gain has no automation, so zeroing it is immediate.
    try { if (cue.master) cue.master.gain.value = 0; } catch {}
    if (stopSource) try { cue.source?.stop(); } catch {}
    for (const node of cue.nodes) try { node.disconnect(); } catch {}
  }

  function stop() {
    release(active, true);
  }

  function play(durationSeconds = FLIGHT_AUDIO_DURATION.default) {
    stop();
    if (!enabled()) return false;
    let context;
    try { context = getContext(); } catch { return false; }
    if (!context || context.state === 'closed') return false;
    const duration = durationOf(durationSeconds);
    const cue = { source: null, master: null, nodes: [], timeout: null, released: false };
    const keep = node => { cue.nodes.push(node); return node; };
    try {
      let buffer = noise.get(context);
      if (!buffer) { buffer = noiseBuffer(context); noise.set(context, buffer); }
      const source = keep(context.createBufferSource()); cue.source = source;
      source.buffer = buffer; source.loop = true;

      // Remove sub-bass first, then give the air a soft moving midrange peak.
      const highpass = keep(context.createBiquadFilter());
      highpass.type = 'highpass'; highpass.frequency.value = 95; highpass.Q.value = .55;
      const air = keep(context.createBiquadFilter());
      air.type = 'bandpass'; air.Q.value = .55;
      const softTop = keep(context.createBiquadFilter());
      softTop.type = 'lowpass'; softTop.frequency.value = 3400; softTop.Q.value = .55;
      const airGain = keep(context.createGain());

      // A quiet, low airflow layer supplies body without a note or engine beep.
      const low = keep(context.createBiquadFilter());
      low.type = 'lowpass'; low.Q.value = .55;
      const lowGain = keep(context.createGain());
      const master = keep(context.createGain()); cue.master = master;
      master.gain.value = .80;
      let output = master;
      let pan = null;
      if (typeof context.createStereoPanner === 'function') {
        pan = keep(context.createStereoPanner()); master.connect(pan); output = pan;
      }
      output.connect(context.destination);
      source.connect(highpass);
      highpass.connect(air); air.connect(softTop); softTop.connect(airGain); airGain.connect(master);
      highpass.connect(low); low.connect(lowGain); lowGain.connect(master);

      const at = context.currentTime + .012;
      air.frequency.setValueAtTime(430, at);
      air.frequency.exponentialRampToValueAtTime(2350, at + duration * .43);
      air.frequency.exponentialRampToValueAtTime(710, at + duration * .79);
      air.frequency.exponentialRampToValueAtTime(330, at + duration);
      low.frequency.setValueAtTime(185, at);
      low.frequency.linearRampToValueAtTime(270, at + duration * .42);
      low.frequency.linearRampToValueAtTime(150, at + duration);
      airGain.gain.setValueCurveAtTime(AIR_ENVELOPE, at, duration);
      lowGain.gain.setValueCurveAtTime(LOW_ENVELOPE, at, duration);
      if (pan) {
        pan.pan.setValueAtTime(-.72, at);
        pan.pan.linearRampToValueAtTime(-.20, at + duration * .32);
        pan.pan.linearRampToValueAtTime(.68, at + duration * .76);
        pan.pan.linearRampToValueAtTime(.82, at + duration);
      }

      active = cue;
      source.onended = () => release(cue, false);
      source.start(at); source.stop(at + duration + .025);
      // A context that stays suspended must not play a stale pass much later.
      cue.timeout = setTimeout(() => release(cue, true), (duration + .18) * 1000);
      if (context.state === 'suspended' && typeof context.resume === 'function') {
        const requestTime = Date.now();
        Promise.resolve(context.resume()).then(() => {
          if (cue.released) return;
          if (!enabled() || Date.now() - requestTime > 300 || context.state === 'closed') release(cue, true);
        }, () => release(cue, true));
      }
      return true;
    } catch {
      release(cue, true);
      return false;
    }
  }

  return Object.freeze({ play, stop });
}
