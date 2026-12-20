"""Original 8-bar arena menu dance in 6/8. Needs numpy + ffmpeg, not required for normal builds."""
import numpy as np, math,subprocess,pathlib
out=pathlib.Path(__file__).resolve().parents[2]/'public/art/arena-theme.ogg'
sr=24000;beat=.265;measures=8;duration=measures*6*beat;N=round(sr*duration);mix=np.zeros((N,2));rng=np.random.default_rng(108)
def put(t,v,pan):
 start=round(t*sr)%N;n=len(v);pan=(math.cos((pan+1)*math.pi/4),math.sin((pan+1)*math.pi/4));v=v[:,None]*pan
 if start+n<=N:mix[start:start+n]+=v
 else:mix[start:]+=v[:N-start];mix[:n+start-N]+=v[N-start:]
def note(t,midi,level,voice,pan,hold=1):
 f=440*2**((midi-69)/12);d={'lute':.62,'glass':1.26,'bow':1.4,'bass':.81}[voice]*hold;u=np.arange(round(d*sr))/sr;phase=2*np.pi*f*u
 if voice=='lute':
  raw=sum(np.sin(phase*k)*np.exp(-u*(5+3*k))/k**.85 for k in range(1,7));env=(1-np.exp(-u*340))
 elif voice=='glass':
  raw=np.sin(phase)*np.exp(-u*3.1)+.33*np.sin(phase*2.71)*np.exp(-u*5.7)+.13*np.sin(phase*3.98)*np.exp(-u*7.7);env=1-np.exp(-u*145)
 elif voice=='bow':
  raw=sum(np.sin(phase*k+.018*np.sin(2*np.pi*4.6*u)*k)/k**1.8 for k in range(1,5));env=(1-np.exp(-u*9))*np.exp(-u*2)*np.minimum(1,np.maximum(0,(d-u)*5))
 else:
  raw=np.sin(phase)+.28*np.sin(2*phase);env=(1-np.exp(-u*75))*np.exp(-u*5.2)
 raw*=np.minimum(1,(d-u)*32)*env*level
 put(t,raw,pan)
def tap(t,l,high):
 d=.08 if high else .20;u=np.arange(round(sr*d))/sr
 x=rng.normal(size=len(u));noise=(x-np.roll(x,1))*.13
 v=(noise+np.sin(2*np.pi*(122*u+9*(1-np.exp(-u*18))))*.11 if high else .8*np.sin(2*np.pi*(67*u+2.7*(1-np.exp(-u*25))))+.1*noise)
 v*=np.exp(-u*(47 if high else 23))*np.minimum(1,u*1000)*np.minimum(1,(d-u)*60)*l;put(t,v,.24 if high else -.04)
chords=[(50,57,62,65),(48,55,60,64),(46,53,58,62),(45,52,57,64),(50,57,62,65),(53,60,65,69),(48,55,60,64),(45,52,57,61)]
mel=[(69,72,74),(72,69,67),(65,67,70),(69,64,67),(69,74,77),(76,72,69),(67,72,71),(69,67,64)]
for bar,(root,*ch) in enumerate(chords):
 t=bar*6*beat
 note(t,root-12,.32,'bass',-.06);note(t+3*beat,root-5,.20,'bass',-.04)
 for step,n in enumerate([ch[0],ch[1],ch[2],ch[0],ch[2],ch[1]]):
  note(t+(step+.028*(step%2))*beat,n,.19 if step in (0,3) else .14,'lute',-.38)
 for step,n in zip([0,2.4,4],mel[bar]):
  note(t+step*beat,n,.13 if step else .17,'glass',.34);note(t+(step+.05)*beat,n-12,.064,'bow',.04)
 tap(t,.26,False);tap(t+3*beat,.20,False)
 for step in (1,2.58,4,5):tap(t+step*beat,.18 if step in [2.58,5] else .10,True)
 dry=mix.copy() if bar==7 else None
for lag,amp in [(.082,.13),(.136,.09),(.212,.055)]:mix+=np.roll(dry[:,::-1],round(sr*lag),axis=0)*amp
mix=np.tanh(mix*1.35);mix*=.63/np.max(np.abs(mix));pcm=np.asarray(mix*32767,dtype='<i2').tobytes()
subprocess.run(['ffmpeg','-loglevel','error','-y','-f','s16le','-ar',str(sr),'-ac','2','-i','pipe:','-c:a','libvorbis','-q:a','4',str(out)],input=pcm,check=True)
print('loop',duration,'seconds; peak',round(20*np.log10(abs(mix).max()),2),'dBFS;',out.stat().st_size,'bytes')
