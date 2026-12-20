export const menuScoreKey = "gherkin-liza/menu-score-v1";
const initial = 0.16;
type Pref = { enabled: boolean; gain: number };
type Player = Pick<HTMLAudioElement, "loop" | "volume" | "paused" | "play" | "pause" | "addEventListener">;
type Options = {
  source: string;
  update?: () => void;
  make?: (source: string) => Player;
  store?: () => Pick<Storage, "getItem" | "setItem">;
};
const sane = (gain: number) => Number.isFinite(gain) ? Math.min(1, Math.max(0, gain)) : initial;

export function createMenuScore({source, update = () => {}, make = (url) => new Audio(url), store = () => localStorage}: Options) {
  let pref: Pref = {enabled: true, gain: initial};
  try {
    const saved = JSON.parse(store().getItem(menuScoreKey) ?? "null");
    if (typeof saved?.enabled === "boolean" && typeof saved.gain === "number")
      pref = {enabled: saved.enabled, gain: sane(saved.gain)};
  } catch { /* Missing or blocked preferences do not prevent play. */ }
  let track: Player | undefined;
  let active = false;
  function save() {
    try { store().setItem(menuScoreKey, JSON.stringify(pref)); } catch { /* private browsing */ }
  }
  function stop() {
    active = false;
    track?.pause();
    update();
  }
  function startFromGesture() {
    if (!pref.enabled) return;
    active = true;
    if (!pref.gain) return;
    if (!track) {
      track = make(source);
      track.loop = true;
      for (const event of ["play", "playing", "pause", "error"])
        track.addEventListener(event, update);
    }
    track.volume = pref.gain;
    void track.play().then(() => {
      // A late media start must not escape to a result, match, or spectator view.
      if (!active || !pref.gain) track?.pause();
      update();
    }, update);
    update();
  }
  function playing() {return active && track !== undefined && !track.paused;}
  function toggle() {
    if (playing()) {
      pref.enabled = false;
      stop();
    } else {
      pref.enabled = true;
      if (!pref.gain) pref.gain = initial;
      startFromGesture();
    }
    save();
  }
  function setGain(value: number) {
    pref.gain = sane(value);
    save();
    if (track) track.volume = pref.gain;
    if (!pref.gain) {
      // Keep listening intent when the slider, not the toggle, reaches zero.
      track?.pause();
      update();
    } else if (active && pref.enabled && (!track || track.paused)) {
      startFromGesture();
    } else update();
  }
  return {startFromGesture, stop, toggle, setGain, playing, gain: () => pref.gain};
}
