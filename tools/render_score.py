"""Original score: Ventanas y andenes. Rebuild with Python + NumPy + ffmpeg."""
import io
import math
from pathlib import Path
import subprocess
import wave

import numpy as np

RATE = 32_000
TAU = math.tau
OUT = Path(__file__).resolve().parents[1] / "assets" / "score"
rng = np.random.default_rng(1284)


def clip(seconds):
    return np.zeros((round(RATE * seconds), 2), dtype=np.float64)


def voice(note, seconds, color):
    t = np.arange(round(seconds * RATE)) / RATE
    f = 440 * 2 ** ((note - 69) / 12)
    ph = TAU * f * t
    if color == "felt":
        sound = np.sin(ph) + .24 * np.exp(-5*t) * np.sin(2.015*ph) + .11*np.exp(-10*t)*np.sin(3.018*ph)
        shape = np.exp(-3.3*t) * np.minimum(1, t/.017)
    elif color == "bell":
        sound = .82*np.sin(ph) + .24*np.exp(-3*t)*np.sin(2.006*ph) + .08*np.exp(-7*t)*np.sin(3.97*ph)
        shape = np.exp(-2.60*t) * np.minimum(1, t/.033)
    elif color == "bass":
        sound = np.sin(ph) + .19*np.sin(2*ph)
        shape = np.exp(-2.5*t) * np.minimum(1, t/.039)
    else:
        phase = .21*np.sin(t*TAU*.6 + note*.08)
        sound = .68*np.sin(ph+phase) + .19*np.sin(.997*ph) + .08*np.sin(2.003*ph)
        shape = np.sin(np.pi*t/seconds)**1.5
    return sound*shape*np.minimum(1, (seconds-t)/.11)


def write(target, sound):
    # Tame peaks before encoding and keep all beds in a comparable level range.
    rms = max(float(np.sqrt(np.mean(sound**2))), .001)
    sound *= min(.093/rms,.54/max(float(np.max(abs(sound))),.001))
    wav = io.BytesIO()
    with wave.open(wav, "wb") as file:
        file.setparams((2, 2, RATE, 0, "NONE", "not compressed"))
        file.writeframes(np.rint(sound * 32767).astype("<i2").tobytes())
    subprocess.run(
        ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", "pipe:0",
         "-c:a", "libvorbis", "-q:a", "3", str(OUT / (target+".ogg"))],
        input=wav.getvalue(), check=True,
    )


def put(sound, at, tone, level, pan, echo=False):
    a = round(at * RATE)
    stereo = np.array([math.cos((pan+1)*math.pi/4), math.sin((pan+1)*math.pi/4)])
    xs = (a+np.arange(len(tone))) % len(sound)
    sound[xs] += tone[:,None] * stereo[None,:] * level
    if echo:
        for i in [1,2]:
            xs=(xs+round(.155*RATE))%len(sound)
            stereo=stereo[::-1]
            sound[xs] += tone[:,None]*stereo[None,:]*level*(.17**i)


# Start with the same four-note station motif, re-harmonized and voiced per weather.
# Pace, voicing, foreground melody and texture differ; all tone and rhythm sources are synthesized here.
def beds():
    sun = [(52,57,61,64),(54,57,61,64),(55,59,62,66),(52,56,59,64)]
    rain = [(50,57,60,64),(48,55,59,62),(46,53,57,60),(45,52,55,60)]
    snow = [(48,55,60,64),(45,52,59,64),(41,48,55,60),(43,50,57,62)]
    for name,bpm,progression,melodies in [
        ("sol",112,sun,[(69,73,76,71),(69,68,64,76),(71,74,78,73),(68,71,76,69)]),
        ("lluvia",94,rain,[(69,72,76,74),(67,71,74,72),(65,69,72,74),(67,64,72,69)]),
        ("nieve",76,snow,[(67,72,76,74),(64,69,71,76),(65,72,76,74),(67,74,81,76)]),
    ]:
        beat=60/bpm
        sound=clip(32*beat)
        for bar in range(8):
            start=bar*4*beat
            chord=progression[bar%4]
            melody=melodies[bar%4]
            for i,n in enumerate(chord):
                put(sound,start-.17+beat*(.06*i),voice(n,4.52*beat,"pad"),.21,.32*(-1)**i)
            for i,phase in enumerate([0,2.50] if name=="sol" else [0,2]):
                if name=="nieve" and i==1:
                    continue
                put(sound,start+beat*phase,voice(chord[0]-12,.98,"bass"),.18,0)
            order = [0,.83,1.67,2.59] if name=="sol" else [.50,1.23,2.55,3.35] if name=="lluvia" else [.35,1.48,2.65]
            for i,phase in enumerate(order):
                if bar%2==1 and i==len(order)-1:
                    continue
                note=melody[i]-(12 if name=="lluvia" and i==3 else 0)
                color="bell" if name=="nieve" or (name=="sol" and i==2) else "felt"
                put(sound,start+beat*phase,voice(note,1.75 if name=="nieve" else 1.22,color),.29 if i==0 else .19,(-1)**i*.26,True)
            if name=="sol" or name=="lluvia":
                for i,phase in enumerate(([.53,1.02,1.55,2.53,3.55] if name=="sol" else [.75,1.76,3.20])):
                    t=np.arange(round(RATE*.082))/RATE
                    noise=rng.normal(size=len(t))
                    brush=(noise-np.roll(noise,1))*.42*np.exp(-52*t)*np.minimum(1,t/.005)
                    put(sound,start+beat*phase,brush,.07 if name=="sol" else .042,(-1)**i*.46)
        write(name,sound)


def chimes():
    for name,motif in [
        ("paseo",(69,73,76)), ("ribera",(62,69,72)), ("cumbre",(67,74,81)),
    ]:
        sound=clip(1.48)
        for i,n in enumerate(motif):
            put(sound,i*.126,voice(n,.89,"bell"),.57/(1+.24*i),(-1)**i*.22,True)
        write(name,sound)


if __name__=="__main__":
    OUT.mkdir(exist_ok=True, parents=True)
    beds()
    chimes()
