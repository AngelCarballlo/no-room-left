import type { ArtHero } from "./index";
import type { CombatConfirm } from "./combat-confirm";

export type Cue = "attack" | "q" | "w" | "e" | "r" | "hit";
type Synth = {
  tone: (at: number, f: number, end: number, length: number, level: number, type?: OscillatorType) => void;
  grain: (at: number, f: number, end: number, length: number, level: number, q: number) => void;
};
let context: AudioContext | undefined;
let bus: DynamicsCompressorNode | undefined;
let master: GainNode | undefined;
let dust: AudioBuffer | undefined;
let muted = false;
const playing = new Set<AudioScheduledSourceNode>();

// Explicit opt-in under a click/tap. No audio device is opened on page load.
export async function unlockArtAudio(): Promise<void> {
  if (typeof AudioContext === "undefined") return;
  if (!context) {
    context = new AudioContext();
    bus = context.createDynamicsCompressor();
    bus.threshold.value = -14;
    bus.ratio.value = 7;
    bus.attack.value = .006;
    bus.release.value = .13;
    master = context.createGain();
    master.gain.value = muted ? 0 : 1;
    bus.connect(master);
    master.connect(context.destination);
    dust = context.createBuffer(1, Math.ceil(context.sampleRate * .35), context.sampleRate);
    // Deterministic short noise grain through per-cue filtered envelopes; no third-party recordings.
    let seed = 824;
    const out = dust.getChannelData(0);
    for (let i = 0; i < out.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
      out[i] = seed / 2147483648;
    }
  }
  if (context.state === "suspended") await context.resume();
}

export function setCombatMuted(value: boolean) {
  if (muted === value) return;
  muted = value;
  if (!master || !context) return;
  const now = context.currentTime;
  try {
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(value ? 0 : 1, now, .006);
    if (value) for (const source of playing) {
      try { source.stop(now + .025); } catch { /* Device already stopped the voice. */ }
    }
  } catch { /* Audio availability never stops gameplay. */ }
}

function paint(volume: number, draw: (s: Synth) => void) {
  const a = context, mix = bus, noise = dust;
  if (!a || !mix || !noise || a.state !== "running" || muted || !Number.isFinite(volume) || volume <= 0) return;
  const now = a.currentTime, vol = Math.min(1, volume) * .105;
  function schedule(source: AudioScheduledSourceNode, start: number, length: number, tail: AudioNode[]) {
    source.start(start);
    source.stop(start + length + .01);
    playing.add(source);
    source.onended = () => {
      playing.delete(source);
      source.disconnect();
      for (const n of tail) n.disconnect();
    };
  }
  function tone(at: number, f: number, end: number, length: number, level: number, type: OscillatorType = "sine") {
    const start = now + at;
    const source = a!.createOscillator(), gain = a!.createGain();
    source.type = type;
    source.frequency.setValueAtTime(f, start);
    source.frequency.exponentialRampToValueAtTime(Math.max(28, end), start + length);
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(.00011, vol * level), start + Math.min(.012, length * .12));
    gain.gain.exponentialRampToValueAtTime(.0001, start + length);
    source.connect(gain); gain.connect(mix!);
    schedule(source, start, length, [gain]);
  }
  function grain(at: number, f: number, end: number, length: number, level: number, q: number) {
    const start = now + at;
    const source = a!.createBufferSource(), filter = a!.createBiquadFilter(), gain = a!.createGain();
    source.buffer = noise!; filter.type = "bandpass"; filter.Q.value = q;
    filter.frequency.setValueAtTime(f, start);
    filter.frequency.exponentialRampToValueAtTime(end, start + length);
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.linearRampToValueAtTime(vol * level, start + .009);
    gain.gain.exponentialRampToValueAtTime(.0001, start + length);
    source.connect(filter); filter.connect(gain); gain.connect(mix!);
    schedule(source, start, length, [filter, gain]);
  }
  try { draw({tone, grain}); } catch { /* Audio availability never stops gameplay. */ }
}

const motif: Record<ArtHero, [number, number, number]> = {
  roller:[107,67,228], boar:[153,78,194], scout:[742,526,991],
  smith:[316,728,1098], tide:[382,573,765], spark:[617,925,1225],
};
const phrase: Record<Cue, number[]> = {
  attack:[1], q:[.77,1.14], w:[1,1.25,1.5], e:[1.32,.81], r:[.75,1,1.33,1.5], hit:[.63],
};

export function playCue(id: ArtHero, action: Cue, volume = .55) {
  if (!motif[id] || !phrase[action]) return;
  paint(volume, ({tone, grain}) => {
    // Primary casting families: rolling armor, a dry jaw draw, a breath dart, forged metal.
    // These are starts, not promises of a collision or damage.
    if (id === "roller" && (action === "q" || action === "r")) {
      tone(0, 105, 154, .22, .82, "triangle");
      const n = action === "r" ? 5 : 4;
      for (let i = 0; i < n; i++)
        grain(.018 + i * (.061 - .003 * i), 300 + 115 * i, 350 + 76 * i, .044, 1.24, 1);
      return;
    }
    if (id === "boar" && (action === "q" || action === "r")) {
      grain(0, 310, 640, .13, 1.23, .79);
      tone(.017, 116, 72, .19, .74, "triangle");
      grain(.088, 1250, 490, .073, 1.6, .69);
      if (action === "r") tone(.142, 78, 64, .21, .53, "triangle");
      return;
    }
    if (id === "scout" && action === "q") {
      grain(0, 1050, 4870, .084, 2.10, .73);
      tone(.021, 1150, 2460, .083, .51);
      return;
    }
    if (id === "smith" && (action === "q" || action === "w")) {
      grain(0, 4400, 790, .043, 1.66, .72);
      tone(.005, 613, 548, .13, .72, "triangle");
      tone(.019, 1387, 1363, .225, .49);
      return;
    }
    if (action === "hit") grain(0, 1100, 310, .08, .91, .7);
    else if (id === "roller") {
      for (const d of [0, .044]) grain(d, 380 + d * 1200, 170, .061, .9, .8);
    } else if (id === "boar") grain(0, 590, 129, .17, 1.52, 1.15);
    else if (id === "scout") grain(0, 1070, 3280, .13, 1.2, .62);
    else if (id === "smith") {
      grain(0, 2300, 760, .042, 1.42, .66);
      tone(.012, 1977, 1947, .19, .24);
    } else if (id === "tide") grain(0, 640, 1530, .20, .74, .92);
    else for (const d of [0,.072,.126]) grain(d, 2460, 890, .042, .72, 1.2);
    phrase[action].forEach((ratio, i) => {
      const start = i * (action === "r" ? .085 : .053), [lo, hi, over] = motif[id];
      const dur = action === "hit" ? .092 : action === "r" ? .30 : .19;
      tone(start, lo * ratio, hi * ratio, dur, 1, id === "boar" ? "triangle" : "sine");
      tone(start + .007, over * ratio, over * ratio * (id === "smith" ? .996 : .68), dur * (id === "smith" ? 1.5 : .66), .48, id === "scout" ? "sine" : "triangle");
    });
  });
}

export function playConfirmedCue(mark: CombatConfirm, volume: number) {
  paint(volume, ({tone, grain}) => {
    switch (mark) {
      case "collision":
        grain(0, 850, 170, .15, 2.35, .76);
        tone(0, 148, 48, .24, 1.78, "triangle");
        grain(.053, 470, 160, .095, .92, .63);
        break;
      case "wave":
        // The ultimate can end without touching anyone. Give the release air, not a hit thump.
        grain(0, 440, 2350, .20, 1.64, .54);
        grain(.071, 1730, 500, .20, 1.19, .62);
        tone(.027, 273, 168, .18, .34);
        break;
      case "contact":
        grain(0, 2850, 1050, .062, 1.67, .81);
        tone(.004, 550, 265, .099, .79, "triangle");
        break;
      case "guard":
        grain(0, 3800, 1300, .067, 1.40, 1.06);
        tone(.009, 940, 921, .169, 1.12);
        tone(.031, 1934, 1870, .109, .51);
        break;
      case "hurt":
        grain(0, 390, 105, .122, 1.42, .72);
        tone(.003, 169, 72, .125, 1.62, "triangle");
        break;
    }
  });
}
