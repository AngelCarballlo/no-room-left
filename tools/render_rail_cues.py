"""Write the original small railway cue samples (stdlib only)."""
from math import exp, sin, tau
from pathlib import Path
from random import Random
import struct
import wave

RATE = 16000
OUT = Path(__file__).resolve().parents[1] / "assets" / "cues"


def ring(t, hz, decay):
    return sin(tau * hz * t) * exp(-decay * t) * min(1., t * 1600)


def impulse(t, noise, decay=38):
    return noise * exp(-decay * t) * min(1., t * 2200)


def delayed(t, delay, hz, decay):
    return ring(t - delay, hz, decay) if t >= delay else 0.


def signal(kind, t, noise):
    if kind == "seat":
        return .25 * ring(t, 290, 40) + .13 * ring(t, 475, 61) + .14 * impulse(t, noise, 70)
    if kind == "blocked":
        return .24 * ring(t, 147, 55) + .07 * impulse(t, noise, 48)
    if kind == "doors":
        return (.11 * impulse(t, noise, 15) + .27 * delayed(t, .082, 220, 48)
                + .10 * delayed(t, .088, 540, 52))
    return (.23 * ring(t, 660, 9) + .09 * ring(t, 994, 11)
            + .18 * delayed(t, .117, 881, 8) + .07 * delayed(t, .117, 1320, 10))


def main():
    OUT.mkdir(exist_ok=True)
    for cue, length in {"seat": .12, "blocked": .11, "doors": .26, "arrive": .48}.items():
        noise = Random(cue)
        samples = []
        for i in range(round(length * RATE)):
            t = i / RATE
            fade = max(0., min(1., (length - t) / .012))
            samples.append(round(32767 * signal(cue, t, noise.uniform(-1, 1)) * fade))
        with wave.open(str(OUT / (cue + ".wav")), "wb") as file:
            file.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
            file.writeframes(struct.pack(f"<{len(samples)}h", *samples))


if __name__ == "__main__":
    main()
