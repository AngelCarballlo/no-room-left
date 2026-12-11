from PIL import Image,ImageDraw,ImageFont,ImageFilter
from pathlib import Path
import math,random
import os
B=Path(os.environ.get('TRAIN_OUTPUT','.design-renders'))
OUT=Path(os.environ.get('TRAIN_MEDIA','media'));OUT.mkdir(parents=True,exist_ok=True)
s=3; W,H=390*s,844*s
PALS={'sun':{'bg':'#F9EFDA','ink':'#302E26','muted':'#5E5948','line':'#D9C3A4','active':'#BB4C38','white':'#FFF9E8','green':'#546636','lime':'#D5E1AF','gold':'#E3AC4C','blue':'#598F89','rust':'#71473B','moss':'#737E43'},
'rain':{'bg':'#EDF0DF','ink':'#252F29','muted':'#526455','line':'#C3D0C2','active':'#B94D38','white':'#F5F7E5','green':'#4F6941','lime':'#CBD8AB','gold':'#E3AC4C','blue':'#598F89','rust':'#71473B','moss':'#737E43'},
'snow':{'bg':'#E7F0F0','ink':'#243134','muted':'#4A6169','line':'#B9D2D1','active':'#AD4D3D','white':'#F2F9F5','green':'#41685B','lime':'#CEDDCB','gold':'#E3AC4C','blue':'#598F89','rust':'#71473B','moss':'#737E43'}}
def sc(v):return round(v*s)
def xx(vals):return tuple(map(sc,vals))
def rect(x,y,w,h,r,fill,outline=None,wd=1):
 return d.rounded_rectangle(xx((x,y,x+w,y+h)),radius=sc(r),fill=fill,outline=outline,width=sc(wd))
def circ(x,y,r,fill,outline=None,wd=1):return d.ellipse(xx((x-r,y-r,x+r,y+r)),fill=fill,outline=outline,width=sc(wd))
def ln(points,fill,wd=1):return d.line([xx(p) for p in points],fill=fill,width=sc(wd),joint='curve')
def poly(points,fill,outline=None,wd=1):return d.polygon([xx(p) for p in points],fill=fill,outline=outline,width=sc(wd))
def f(pt,weight):return ImageFont.truetype(str(Path(os.environ.get('TRAIN_FONT_DIR',''))/('DejaVuSans'+('-Bold' if weight else '')+'.ttf')),sc(pt))
def tx(x,y,txt,pt=15,fg='ink',weight=False,anchor='lt'):d.text(xx((x,y)),txt,fill=PAL[fg],font=f(pt,weight),anchor=anchor)
def shape(x,y,t,col,r=5):
 c=PAL[col]
 if t=='o':circ(x,y,r,c)
 else:poly([(x,y-r),(x+r,y+r),(x-r,y+r)] if t=='t' else [(x,y-r),(x+r,y),(x,y+r),(x-r,y)] if t=='d' else [(x-r,y-r),(x+r,y-r),(x+r,y+r),(x-r,y+r)],c)
def render(mode): 
 p=Image.open(B/(mode+'.png')).convert('RGBA')
 return p.crop(p.getbbox())
def basefor(mode):
 global PAL,base,d
 PAL=PALS[mode]
 base=Image.new('RGBA',(W,H),PAL['bg']);d=ImageDraw.Draw(base)
def button(txt):
 rect(25,747,340,54,10,PAL['line']);rect(25,743,340,54,10,PAL['green'])
 tx(195,762,txt,17,'white',True,'mt')
def save(n):
 p=OUT/(n+'.png')
 im=base.convert('RGB')
 q=im.quantize(colors=176,method=Image.Quantize.MEDIANCUT,dither=Image.Dither.NONE)
 q.save(p,optimize=True)
 print(n,p.stat().st_size)
def underlay(mode):
 if mode=='sun': 
  circ(316,258,41,'#F1D38A')
  for i in range(10):
   th=i*math.tau/10
   c,ss=math.cos(th),math.sin(th)
   ln([(316+c*46,258+ss*46),(316+c*52,258+ss*52)],'#E8C770',1.5)
 elif mode=='rain':
  r=random.Random(44)
  for i in range(100):
   x=r.randint(0,390);y=r.randint(228,652)
   if (46<x<343 and 287<y<585) and i%4!=0:continue
   n=r.randrange(8,15);ln([(x,y),(x-4,y+n)],'#CBDBD3',1)
 else:
  r=random.Random(45)
  for i in range(104):
   x=r.randint(0,390);y=r.randint(228,655)
   circ(x,y,r.uniform(.5,2.4),'#FAFDFB')
def overlay(mode):
 global d
 d=ImageDraw.Draw(base)
 if mode=='rain':
  for (x,y) in [(306,426),(246,585),(86,427),(85,362),(319,348),(56,513),(295,551),(146,336),(61,585)]:
   ln([(x,y),(x-4,y+11)],'#CADFDB',.85)
 if mode=='snow':
  r=random.Random(50)
  for i in range(34):
   x=r.randint(15,370);y=r.randint(274,642)
   circ(x,y,r.uniform(.5,1.8),'#F8FDFB')
def hud(stop,title,status,symbol,ids):
 tx(25,57,f'Parada {stop} de 8',13,'muted',True)
 tx(22,80,title,29 if len(title)>14 else 35,'ink',True)
 circ(339,85,23,PAL['white'],PAL['line'],1.2)
 rect(332,77,5,16,2,PAL['ink']);rect(341,77,5,16,2,PAL['ink'])
 xs=[30,77,124,170,219,266,314,359]
 ln([(30,145),(359,145)],PAL['line'],4);ln([(30,145),(xs[stop-1],145)],PAL['active'],4)
 for i,x in enumerate(xs,1):
  if i==stop:circ(x,145,10,PAL['active']);circ(x,145,4,PAL['white'])
  elif i<stop:circ(x,145,4,PAL['active'])
  elif i in ids:
   t,c=ids[i];shape(x,145,t,c,6)
  else:circ(x,145,4,PAL['white'],PAL['line'],1.4)
 for j,(t,c) in enumerate(symbol):shape(32+j*17,184,t,c,6)
 tx(45+max(0,len(symbol)-1)*17,177,status,15,'ink',True)
def game(mode,stop,title,status,symbol,goal,hint,cta,name):
 basefor(mode)
 underlay(mode); hud(stop,title,status,symbol,{3:('o','active'),5:('t','moss'),6:('s','blue'),8:('d','gold')})
 r=render(mode);r.thumbnail((sc(377),sc(468)),Image.Resampling.LANCZOS)
 x=(W-r.width)//2;y=sc(207)+(sc(462)-r.height)//2
 base.alpha_composite(r,(x,y));overlay(mode)
 tx(195,681,goal,19,'ink',True,'mt')
 tx(195,709,hint,12,'muted',False,'mt')
 button(cta);save(name)
game('sun',2,'Paseo del Sol','Suben dos',[('o','active'),('s','blue')],'Embarque','Toca un asiento libre para sentarlos.','Cerrar puertas','01-sol')
game('rain',3,'Mercado','Bajan dos',[('o','active')],'Despeja el pasillo','Mueve al pasajero al asiento verde.','Mover pasajero','02-lluvia')
game('snow',6,'Estación Nevada','Vía libre',[('s','blue')],'Todos han bajado','Cierra las puertas para seguir la ruta.','Continuar','03-nieve')
# Distinct route preview: spatial map and hand-painted-feeling scene thumbnails, no stats/cards.
basefor('sun')
tx(25,57,'Línea 8',13,'muted',True)
tx(22,81,'Próxima parada',32,'ink',True)
tx(25,131,'Sal de la ciudad y sube a la nieve.',13,'muted')
# Irregular horizontal zone lines drift into the surrounding spot illustrations.
ln([(74,233),(74,340),(120,380),(120,496),(70,549),(70,665)],'#DCC397',8)
for y,t,c,bg,title in [(250,'o','active','#F1D39B','Paseo del Sol'),(428,'o','active','#DDE5BA','Mercado'),(607,'s','blue','#D2E3E4','Estación Nevada')]:
 circ(74 if y!=428 else 120,y,14,bg,PAL['muted'],1)
 x=74 if y!=428 else 120
 shape(x,y,t,c,7)
 tx(x-21,y+53,title,14,'ink',True)
# Crop-outs from actual 3D terrain mockups keep map an illustration rather than a dashboard.
for mode,x,y,maxw,maxh in [('sun',157,193,201,139),('rain',180,354,180,158),('snow',161,520,187,154)]:
 r=render(mode);r.thumbnail((sc(maxw),sc(maxh)),Image.Resampling.LANCZOS);base.alpha_composite(r,(sc(x),sc(y)))
d=ImageDraw.Draw(base)
button('Volver a la partida');save('04-ruta')
# App icon candidate: clean, opaque and square.
icon=Image.open(B/'icon.png').convert('RGB').resize((1024,1024),Image.Resampling.LANCZOS)
icon=icon.filter(ImageFilter.GaussianBlur(radius=.65))
icon.quantize(colors=144,method=Image.Quantize.MEDIANCUT,dither=Image.Dither.NONE).save(OUT/'cover.png',optimize=True)
# Compact QA proof with all four thumbs.
sheet=Image.new('RGB',(1010,570),'#F4F3E9')
for i,name in enumerate(['01-sol','02-lluvia','03-nieve','04-ruta','cover']):
 im=Image.open(OUT/(name+'.png')).convert('RGB');im.thumbnail((188,445));sheet.paste(im,(i*199+10,20))
sheet.save(B/'review.png')

