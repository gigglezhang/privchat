"use client";

let ctx: AudioContext | null = null;
let muted = false;

if (typeof window !== "undefined") {
  muted = window.localStorage.getItem("game-muted") === "1";
}

function ac(): AudioContext | null {
  try {
    if (!ctx) ctx = new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function beep(freq: number, dur: number, type: OscillatorType = "sine", gain = 0.06, delay = 0) {
  if (muted) return;
  const c = ac();
  if (!c) return;
  const t = c.currentTime + delay;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(c.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

export const sound = {
  unlock() {
    ac();
  },
  isMuted() {
    return muted;
  },
  setMuted(v: boolean) {
    muted = v;
    try {
      window.localStorage.setItem("game-muted", v ? "1" : "0");
    } catch {}
  },
  tick() {
    beep(880, 0.05, "square", 0.035);
  },
  ding() {
    beep(880, 0.1, "sine", 0.06);
    beep(1318, 0.16, "sine", 0.06, 0.08);
  },
  reveal() {
    beep(523, 0.12, "triangle", 0.06);
    beep(659, 0.12, "triangle", 0.06, 0.1);
    beep(784, 0.2, "triangle", 0.06, 0.2);
  },
  fanfare() {
    beep(523, 0.14, "triangle", 0.07);
    beep(659, 0.14, "triangle", 0.07, 0.12);
    beep(784, 0.14, "triangle", 0.07, 0.24);
    beep(1046, 0.3, "triangle", 0.08, 0.36);
  },
  pop() {
    beep(500, 0.05, "triangle", 0.04);
  },
};
