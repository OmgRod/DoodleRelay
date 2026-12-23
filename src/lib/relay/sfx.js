// Tiny synthesized sound effects using the browser Web Audio API (no asset files).

let audioCtx = null;
let lastScribble = 0;

function loadEnabled() {
  try {
    return window.localStorage.getItem("doodlerelay_sfx") !== "off";
  } catch {
    return true;
  }
}

let enabled = typeof window === "undefined" ? true : loadEnabled();

function ctx() {
  if (typeof window === "undefined") return null;
  if (!audioCtx) {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    try {
      audioCtx = new Ctor();
    } catch {
      audioCtx = null;
      return null;
    }
  }
  if (audioCtx && audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
  return audioCtx;
}

function tone(freq, duration = 0.12, type = "sine", volume = 0.07, slideTo = null) {
  if (!enabled) return;
  const ac = ctx();
  if (!ac) return;
  try {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ac.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ac.currentTime + duration);
    gain.gain.setValueAtTime(volume, ac.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + duration);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start();
    osc.stop(ac.currentTime + duration + 0.02);
  } catch {
    /* audio is optional */
  }
}

export const sfx = {
  isEnabled: () => enabled,
  setEnabled(next) {
    enabled = Boolean(next);
    try {
      window.localStorage.setItem("doodlerelay_sfx", enabled ? "on" : "off");
    } catch { /* ignore */ }
  },
  pop() {
    tone(520, 0.12, "sine", 0.08, 760);
  },
  tick() {
    tone(880, 0.05, "square", 0.035);
  },
  win() {
    tone(660, 0.12, "triangle", 0.07, 990);
    setTimeout(() => tone(880, 0.18, "triangle", 0.07, 1320), 110);
  },
  scribble() {
    if (!enabled) return;
    const now = Date.now();
    if (now - lastScribble < 70) return;
    lastScribble = now;
    const freq = 180 + Math.random() * 160;
    tone(freq, 0.045, "sawtooth", 0.025, freq + 70);
  },
};
