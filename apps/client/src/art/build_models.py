"""Generate original rigid-skinned, vertex-painted GLBs. Python stdlib only. Run from anywhere."""
import json, math, struct, pathlib
from math import sin,cos,pi
from collections import defaultdict
OUT=pathlib.Path(__file__).resolve().parents[2]/'public/art'
COL=dict(ink='263044',navy='273f58',iron='557085',steel='a8c5c6',mint='8bd3b9',sea='327f83',deep='205863',gold='dab070',light='ffe0a2',red='ac4953',coral='e56d56',plum='774756',rose='d68a85',pink='eda19a',skin='c78a65',face='e8b692',bone='fff2cc',brown='744840',hide='a86a46',cream='eed5a9',leaf='4d9269',lime='b1ce78',copper='aa684e',ember='ff9e59',soot='394051',white='fff4dd')
def add(a,b):return tuple(x+y for x,y in zip(a,b))
def sub(a,b):return tuple(x-y for x,y in zip(a,b))
def mul(a,k):return tuple(x*k for x in a)
def length(a):return sum(x*x for x in a)**.5
def norm(a):return mul(a,1/(length(a) or 1))
def cross(a,b):return (a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0])
def rgb(c,k):
 h=COL.get(c,c);return [round(255*min(1,((int(h[i:i+2],16)/255+.055)/1.055)**2.4*k)) for i in [0,2,4]]+[255]
class Sculpt:
 def __init__(s,id):s.id=id;s.j=[];s.pos=[];s.parent=[];s.v=[];s.n=[];s.c=[];s.w=[];s.f=[];s.keys={}
 def bone(s,name,at,parent=None):
  s.keys[name]=len(s.j);s.j.append(name);s.pos.append(at);s.parent.append(parent)
 def shell(s,j,c,rings,cap=True):
  # Rings ordered around the axis; choose outward winding analytically.
  joint=s.keys[j];m=len(rings[0]);idx=len(s.v);points=sum(rings,[]);faces=[]
  for a in range(len(rings)-1):
   for b in range(m):
    i=a*m+b;k=a*m+(b+1)%m;faces += [(i,k,i+m),(k,k+m,i+m)]
  if cap:
   for row in [0,len(rings)-1]:
    a=row*m;center=mul(tuple(map(sum,zip(*rings[row]))),1/m);i=len(points);points.append(center)
    for b in range(m):
     faces.append((i,a+(b+1)%m,a+b) if row==0 else (i,a+b,a+(b+1)%m))
  # Determine orientation by signed volume. Shared sides make organic profiles read sculpted.
  vol=sum(sum(x*y for x,y in zip(points[i],cross(points[k],points[l]))) for i,k,l in faces)
  if vol<0:faces=[(i,l,k) for i,k,l in faces]
  ns=[(0,0,0)]*len(points)
  for i,k,l in faces:
   n=cross(sub(points[k],points[i]),sub(points[l],points[i]))
   for a in (i,k,l):ns[a]=add(ns[a],n)
   s.f.extend((i+idx,k+idx,l+idx))
  for p,n in zip(points,ns):
   s.v.append(p);s.n.append(norm(n));s.c.append(rgb(c,.93+.07*max(-1,min(1,norm(n)[1]))));s.w.append((joint,0,0,0))
 def lat(s,j,c,profiles,n=12):
  s.shell(j,c,[[(x+rx*cos(t*2*pi/n),y,z+rz*sin(t*2*pi/n)) for t in range(n)] for x,y,z,rx,rz in profiles])
 def egg(s,j,c,xyz,r,n=14):
  x,y,z=xyz;a,b,d=r;s.lat(j,c,[(x,y+b*sin(t),z,a*cos(t),d*cos(t)) for t in (-1.53,-1.02,-.52,0,.52,1.02,1.53)],n)
 def tube(s,j,c,pts,widths,n=9):
  rings=[]
  for i,(p,w) in enumerate(zip(pts,widths)):
   dr=norm(sub(pts[min(i+1,len(pts)-1)],pts[max(i-1,0)]));u=norm(cross(dr,(1,0,0) if abs(dr[0])<.87 else (0,0,1)));v=cross(dr,u)
   if not isinstance(w,tuple):w=(w,w)
   rings.append([add(p,add(mul(u,w[0]*cos(a*2*pi/n)),mul(v,w[1]*sin(a*2*pi/n)))) for a in range(n)])
  s.shell(j,c,rings)
 def slab(s,j,c,pts,depth):
  # Extruded cut-metal / leather silhouette in the XY plane.
  s.shell(j,c,[[(x,y,z+d) for x,y,z in pts] for d in (-depth/2,depth/2)])
def make(id):
 s=Sculpt(id);E,T,L,S=s.egg,s.tube,s.lat,s.slab
 data={'roller':(.67,1.32,1.75,.43,.27),'boar':(.79,1.58,1.99,.53,.30),'scout':(.84,1.56,1.93,.32,.21),'smith':(.85,1.55,1.93,.43,.24),'tide':(.70,1.26,1.62,.36,.19),'spark':(.81,1.44,1.80,.28,.16)}
 hip,sh,head,wide,leg=data[id];s.bone('body',(0,hip,0));s.bone('head',(0,head,0),'body')
 for side,i in [('L',-1),('R',1)]:
  s.bone('arm'+side,(i*wide,sh,0),'body');s.bone('leg'+side,(i*leg,hip,0),'body')
 s.bone('tail',(0,hip,-.18),'body')
 def pair():
  for j,i in [('L',-1),('R',1)]:yield j,i,'arm'+j,'leg'+j
 if id=='boar':s.bone('jaw',(0,1.825,.323),'head')
 coat={'roller':'deep','boar':'plum','scout':'leaf','smith':'soot','tide':'deep','spark':'navy'}[id]
 trim={'roller':'gold','boar':'steel','scout':'light','smith':'copper','tide':'mint','spark':'gold'}[id]
 flesh={'roller':'skin','boar':'rose','scout':'brown','smith':'skin','tide':'sea','spark':'hide'}[id]
 for j,i,a,l in pair():
  x=i*leg;T(l,coat,[(x,hip,0),(x*1.1,hip*.60,.035),(x*1.18,.19,-.02)],[.18 if id!='scout' else .115,.16 if id!='scout' else .09,.11])
  L(l,'hide' if id=='scout' else 'ink',[(x*1.18,.025,.07,.155,.235),(x*1.18,.1,.085,.17,.245),(x*1.18,.17,.03,.15,.17),(x*1.18,.26,0,.123,.13)])
  L(l,trim,[(x*1.18,.225,0,.135,.145),(x*1.18,.265,0,.14,.15)])
  if id in ['roller','smith']:E(l,'steel',(x*1.16,.34,.105),(.115,.12,.064))
 def eye(i,x,y,z,rad=.08):
  E('head','ink',(i*x,y,z),(rad*1.12,rad*.96,rad*.56));E('head','bone',(i*x,y,z+.016),(rad,rad*.77,rad*.56));E('head','ink',(i*(x-.012),y+.002,z+rad*.58),(rad*.39,rad*.60,rad*.20))
 def brow(i,x,y,z,c):
  T('head',c,[(i*(x+.085),y+.04,z-.015),(i*x,y+.028,z+.02),(i*(x-.07),y-.012,z+.025)],[.026,.041,.018],7)
 if id=='roller':
  L('body','sea',[(0,.62,0,.36,.33),(0,.75,0,.52,.45),(0,.98,0,.64,.55),(0,1.25,0,.64,.54),(0,1.43,0,.54,.42),(0,1.50,0,.35,.30)],24)
  for y,x,z in [(.78,.546,.47),(1.24,.654,.553),(1.43,.555,.437)]:
   L('body','gold',[(0,y-.026,0,x,z),(0,y+.024,0,x,z)],24)
  for i in [-1,1]:
   T('body','deep',[(i*.29,.78,.39),(i*.35,1.03,.47),(i*.35,1.25,.45),(i*.3,1.42,.34)],[.045,.07,.063,.04])
   for y,z in [(.86,.43),(1.13,.495),(1.37,.39)]:E('body','light',(i*.34,y,z),(.033,.035,.025),8)
  E('body','deep',(0,1.09,.49),(.215,.20,.085));E('body','gold',(0,1.09,.556),(.139,.134,.034));S('body','sea',[(-.06,1.09,.6),(0,1.16,.6),(.06,1.09,.6),(0,1.02,.6)],.013)
  E('head','face',(0,1.68,.04),(.289,.265,.255));E('head','brown',(0,1.55,.18),(.255,.119,.14));E('head','face',(0,1.66,.294),(.096,.076,.073))
  for i in [-1,1]:
   eye(i,.110,1.735,.254,.052);brow(i,.111,1.77,.25,'brown')
   T('head','brown',[(i*.015,1.615,.329),(i*.085,1.62,.32),(i*.182,1.633,.282)],[.027,.049,.015])
  L('head','deep',[(0,1.79,-.015,.30,.275),(0,1.88,-.02,.294,.265),(0,2,-.038,.246,.235),(0,2.06,-.045,.09,.10)],18)
  L('head','gold',[(0,1.79,-.005,.31,.285),(0,1.83,-.005,.313,.288)],18)
  T('head','coral',[(0,2.00,-.05),(0,2.135,-.105),(0,2.22,-.215),(0,2.20,-.35)],[(.055,.084),(.065,.098),(.052,.073),.008])
  for j,i,a,l in pair():
   E(a,'deep',(i*.565,1.335,0),(.235,.22,.24));E(a,'gold',(i*.60,1.39,.015),(.224,.14,.243))
   T(a,'navy',[(i*.60,1.35,0),(i*.73,1.14,.02),(i*.69,.99,.14)],[.14,.135,.105]);E(a,'sea',(i*.70,1.015,.14),(.166,.175,.176));E(a,'hide',(i*.7,.889,.19),(.127,.125,.14))
 if id=='boar':
  L('body','plum',[(0,.64,-.05,.29,.26),(0,.94,-.04,.39,.33),(0,1.24,-.04,.49,.39),(0,1.52,-.04,.57,.37),(0,1.65,-.04,.39,.29)],16)
  for i in [-1,1]:E('body','rose',(i*.23,1.45,.07),(.31,.238,.29))
  L('body','brown',[(0,.71,0,.405,.32),(0,.87,0,.435,.352)],14);E('body','gold',(0,.8,.344),(.13,.10,.045))
  S('body','hide',[(-.18,.75,.32),(.19,.75,.32),(.135,.46,.32),(-.07,.38,.32),(-.16,.54,.32)],.04)
  T('body','hide',[(-.48,1.61,.14),(-.32,1.49,.29),(0,1.26,.375),(.32,1.02,.25)],[.10,.10,.092,.075],8)
  E('head','rose',(0,1.91,.115),(.38,.337,.33));E('jaw','plum',(0,1.76,.352),(.320,.122,.195));E('jaw','ink',(0,1.826,.420),(.214,.045,.112));E('jaw','rose',(0,1.726,.41),(.188,.054,.096))
  E('head','pink',(0,1.89,.433),(.211,.143,.129))
  for i in [-1,1]:
   E('head','plum',(i*.086,1.905,.553),(.043,.051,.011));eye(i,.178,2.035,.379,.059);brow(i,.18,2.08,.354,'plum')
   S('head','rose',[(i*.205,2.10,.07),(i*.44,2.23,.035),(i*.397,2.02,.098),(i*.286,1.99,.125)],.065)
   S('head','plum',[(i*.264,2.092,.116),(i*.39,2.17,.102),(i*.363,2.047,.139)],.012)
   T('jaw','bone',[(i*.260,1.733,.38),(i*.304,1.774,.477),(i*.328,1.85,.515),(i*.314,1.964,.503)],[.080,.072,.052,.006],10)
  for k in range(5):T('head','plum',[(0,2.17-k*.011,.17-k*.077),(0,2.31-k*.015,.105-k*.09),(0,2.34-k*.018,.028-k*.09)],[.094,.055,.006])
  for j,i,a,l in pair():
   T(a,'rose',[(i*.45,1.52,0),(i*.64,1.36,-.005),(i*.71,1.16,.096),(i*.68,1.00,.20)],[.21,.246,.16,.122])
   T(a,'navy',[(i*.70,1.20,.078),(i*.72,1.14,.118),(i*.69,1.04,.184)],[.165,.178,.147]);E(a,'rose',(i*.68,.95,.225),(.155,.153,.143))
   if i==-1:
    E(a,'iron',(i*.545,1.584,0),(.3,.17,.289))
    for k in range(3):T(a,'bone',[(i*(.43+.094*k),1.68,.002),(i*(.45+.127*k),1.83+.024*(1-k),-.03)],[.076,.005])
   else:T(a,'hide',[(i*.6,1.41,.006),(i*.645,1.345,.023)],[.24,.241])
 if id=='scout':
  L('body','leaf',[(0,.78,-.03,.21,.18),(0,.99,-.04,.19,.175),(0,1.24,-.03,.214,.195),(0,1.51,-.015,.293,.206),(0,1.62,-.016,.226,.17)])
  L('body','gold',[(0,.99,-.04,.214,.192),(0,1.048,-.04,.218,.193)])
  E('head','brown',(0,1.90,.008),(.26,.26,.23));E('head','cream',(0,1.89,.174),(.203,.149,.106));E('head','hide',(0,1.819,.218),(.148,.089,.092))
  for i in [-1,1]:
   E('head','brown',(i*.257,1.925,.003),(.118,.136,.075));E('head','face',(i*.294,1.927,.05),(.068,.086,.04))
   eye(i,.084,1.936,.256,.052);brow(i,.087,1.983,.238,'brown')
  L('head','red',[(0,2.015,-.006,.255,.221),(0,2.073,-.015,.243,.21)],16)
  for i in [-1,1]:T('head','lime',[(i*.115,2.053,-.119),(i*.19,2.17,-.16),(i*.23,2.228,-.21)],[.049,.057,.003])
  L('body','coral',[(0,1.53,.014,.249,.194),(0,1.606,.002,.237,.189),(0,1.662,.017,.19,.16)])
  S('tail','coral',[(.08,1.58,-.16),(.38,1.58,-.29),(.68,1.68,-.38),(.62,1.52,-.41),(.31,1.46,-.27)],.039)
  T('tail','brown',[(0,.89,-.14),(.06,.68,-.32),(.25,.58,-.40),(.43,.64,-.415),(.54,.84,-.39),(.49,.982,-.36),(.365,.99,-.35)],[.092,.083,.073,.065,.059,.048,.03],10)
  for j,i,a,l in pair():
   T(a,'brown',[(i*.27,1.48,.006),(i*.375,1.27,-.016),(i*.425,1.20,.107),(i*.42,1.18,.24)],[.111,.095,.073,.065])
   T(a,'cream',[(i*.411,1.22,.075),(i*.422,1.19,.176)],[.088,.084]);E(a,'hide',(i*.421,1.177,.227),(.075,.075,.09))
  T('armR','gold',[(.42,1.107,-.035),(.42,1.20,.23),(.42,1.38,.88)],[.045,.051,.049],10)
  for f in [0,.5,.9]:T('armR','deep',[(.42,1.195+.17*f,.22+.65*f),(.42,1.21+.17*f,.273+.65*f)],[.06,.06],10)
  for k in range(3):T('body','gold',[(.16+.056*k,1.04,-.15),(.20+.056*k,1.50,-.24)],[.024,.027])
 if id=='smith':
  L('body','soot',[(0,.70,0,.28,.234),(0,1.05,0,.32,.26),(0,1.43,-.01,.385,.27),(0,1.61,0,.36,.225)])
  S('body','hide',[(-.26,1.49,.23),(.26,1.49,.23),(.305,.78,.242),(.22,.485,.221),(-.09,.53,.221),(-.285,.64,.221)],.07)
  for i in [-1,1]:
   T('body','copper',[(i*.23,1.40,.26),(i*.238,1.54,.20),(i*.23,1.61,.065)],[.041,.048,.048])
   E('body','light',(i*.22,1.43,.275),(.029,.03,.015),8)
  S('body','brown',[(-.14,1.06,.283),(.15,1.06,.283),(.137,.895,.283),(-.02,.83,.283),(-.13,.89,.283)],.018)
  L('head','copper',[(0,1.65,0,.174,.15),(0,1.73,0,.215,.181),(0,1.785,0,.20,.16)])
  anvil=[(-.51,2.05),(-.29,1.94),(-.13,1.90),(-.14,1.79),(-.245,1.755),(-.26,1.696),(.28,1.696),(.26,1.77),(.15,1.81),(.15,1.905),(.374,1.955),(.374,2.155),(-.25,2.155),(-.285,2.10),(-.57,2.083)]
  S('head','iron',[(x,y,0) for x,y in anvil],.355)
  S('head','steel',[(-.55,2.075,.002),(-.278,2.11,.002),(-.25,2.167,.002),(.385,2.167,.002),(.385,2.101,.002),(-.24,2.101,.002),(-.292,2.055,.002)],.375)
  for i in [-1,1]:S('head','ember',[(i*.026,2.00,.183),(i*.19,2.035,.183),(i*.176,1.986,.183),(i*.045,1.968,.183)],.012)
  for j,i,a,l in pair():
   T(a,'skin',[(i*.357,1.52,.012),(i*.477,1.39,-.017),(i*.54,1.22,.037),(i*.536,1.03,.16)],[.15,.17,.128,.10])
   E(a,'navy',(i*.375,1.52,.01),(.175,.154,.183));T(a,'iron',[(i*.535,1.26,.026),(i*.55,1.19,.055),(i*.54,1.02,.17)],[.135,.162,.126])
   for k in [0,1]:T(a,'copper',[(i*.54,1.215-k*.15,.051+k*.095),(i*.54,1.185-k*.15,.071+k*.095)],[.166-k*.031,.164-k*.031])
   E(a,'soot',(i*.532,.97,.20),(.121,.112,.128))

 if id=='roller':
  for i in [-1,1]:
   # rivets and scalloped ears attached to his shell
   E('head','gold',(i*.285,1.79,-.025),(.045,.072,.076));E('head','deep',(i*.317,1.79,-.025),(.018,.035,.038))
   for k in range(3):E('arm'+('L' if i<0 else 'R'),'brown',(i*(.616+.064*k),.86,.261),(.036,.064,.043),9)
 if id=='boar':
  # three anti-glare stripes, ear cuff, ragged pelt and hand knuckles
  T('head','gold',[(-.386,2.073,.108),(-.415,2.034,.137),(-.398,1.999,.143),(-.365,2.005,.136),(-.361,2.034,.12)],[.016]*5,7)
  for i in [-1,1]:
   for k in range(3):E('arm'+('L' if i<0 else 'R'),'pink',(i*(.595+.071*k),.924,.33),(.04,.052,.041),9)
  for k in range(4):T('body','bone',[(.26+.034*k,1.41-.041*k,.343),(.35+.03*k,1.42-.042*k,.321)],[.017,.005],7)
 if id=='scout':
  # Wider crest and pale tool tip survive downsampling at match scale.
  for i in [-1,1]:
   T('head','lime',[(i*.115,2.053,-.119),(i*.242,2.195,-.167),(i*.255,2.259,-.215)],[.05,.072,.004],8)
  T('armR','cream',[(.42,1.365,.824),(.42,1.383,.883),(.42,1.393,.913)],[.062,.065,.044],9)
  E('armR','deep',(.42,1.394,.911),(.031,.029,.010),9)
  T('body','brown',[(-.20,1.51,.115),(-.12,1.40,.17),(.03,1.24,.185),(.178,1.09,.106)],[.049,.055,.051,.035])
  E('body','gold',(-.08,1.36,.196),(.046,.044,.022));E('body','hide',(.214,1.033,.09),(.084,.09,.07))
  for i in [-1,1]:
   for k in range(2):T('leg'+('L' if i<0 else 'R'),'cream',[(i*.227,.36+.084*k,.002),(i*.22,.40+.084*k,.004)],[.123,.125],8)
 if id=='smith':
  for k in range(3):S('body','copper',[(-.12+k*.067,1.22,.274),(-.088+k*.067,1.32,.274),(-.068+k*.067,1.30,.274),(-.098+k*.067,1.216,.274)],.012)
  for i in [-1,1]:
   for k in range(3):E('arm'+('L' if i<0 else 'R'),'iron',(i*(.465+.055*k),.948,.291),(.032,.036,.027),8)
 if id in ['tide','spark']:
  cool=id=='tide'
  L('body','sea' if cool else 'navy',[(0,hip-.075,0,.33 if cool else .225,.225),(0,hip+.10,-.01,.305 if cool else .192,.192),(0,sh-.12,-.03,.22,.174),(0,sh,0,.305,.184)])
  L('body','cream' if cool else 'copper',[(0,hip+.12,0,.290 if cool else .204,.193),(0,hip+.177,0,.272 if cool else .207,.189)])
  for j,i,a,l in pair():
   T(a,'deep' if cool else 'soot',[(i*wide,sh,0),(i*(wide+.06),sh-.18,-.045),(i*(wide+.09),sh-.35,.16)],[.141,.107,.079])
   T(a,trim,[(i*(wide+.084),sh-.29,.09),(i*(wide+.09),sh-.337,.15)],[.096,.092]);E(a,flesh,(i*(wide+.093),sh-.382,.188),(.090,.088,.083))
  if cool:
   E('head','deep',(0,1.52,-.014),(.285,.256,.215));E('head','mint',(0,1.52,.118),(.221,.130,.138))
   for i in [-1,1]:
    E('head','sea',(i*.133,1.636,.097),(.10,.112,.091));eye(i,.133,1.65,.18,.062)
   # Wide conical rain hat of hand-laid rushes, broken stepping brim.
   L('head','gold',[(0,1.715,-.015,.405,.327),(0,1.756,-.015,.424,.339),(0,1.82,-.036,.32,.28),(0,1.97,-.057,.115,.12),(0,2.03,-.065,.022,.031)],13)
   L('head','deep',[(0,1.747,-.015,.43,.343),(0,1.77,-.015,.409,.337)],13)
   for k in range(6):
    a=2*pi*k/6;T('head','cream',[(.355*cos(a),1.79,-.03+.295*sin(a)),(.175*cos(a),1.915,-.05+.162*sin(a)),(.045*cos(a),2.005,-.06+.045*sin(a))],[.012,.011,.006],6)
   # Round reed mantle with five scallops in front.
   for i in range(-2,3):
    x=i*.112
    S('body','leaf' if i%2 else 'sea',[(x-.082,1.314,.15-abs(x)*.25),(x+.081,1.316,.15-abs(x)*.25),(x+.065,1.16,.22-abs(x)*.3),(x,1.073+.07*abs(i),.214-abs(x)*.3),(x-.065,1.16,.22-abs(x)*.3)],.037)
   T('armR','hide',[(.447,.568,.22),(.448,1.10,.22),(.487,1.61,.18),(.547,1.767,.177),(.626,1.78,.179)],[.031,.034,.028,.022,.015])
   T('armR','gold',[(.61,1.77,.18),(.627,1.675,.18)],[.012,.012])
   L('armR','gold',[(.626,1.45,.18,.094,.084),(.626,1.495,.18,.084,.085),(.626,1.586,.18,.049,.048),(.626,1.654,.18,.036,.034)],10)
   E('armR','mint',(.626,1.445,.18),(.04,.039,.037))
  else:
   E('head','ink',(0,1.80,-.006),(.233,.211,.202));E('head','copper',(0,1.75,.115),(.17,.13,.114))
   for i in [-1,1]:
    E('head','gold',(i*.102,1.845,.167),(.095,.095,.055));E('head','deep',(i*.101,1.848,.203),(.074,.073,.043));E('head','mint',(i*.084,1.872,.237),(.025,.022,.009))
    T('head','navy',[(i*.12,1.956,-.01),(i*.165,2.081,-.035),(i*.225,2.15,-.06)],[.038,.023,.016]);E('head','ember',(i*.227,2.155,-.062),(.041,.045,.04))
    for k in range(2):
     x=.315+.14*k;y=1.36+.20*k
     S('body','gold' if k else 'copper',[(i*.09,1.40,-.12),(i*x,y+.23,-.27),(i*(x+.092),y+.21,-.292),(i*(x+.125),y+.09,-.322),(i*(x-.02),y-.07,-.29),(i*.09,1.28,-.175)],.037)
     T('body','cream',[(i*.13,1.38,-.16),(i*(x+.07),y+.155,-.257)],[.013,.009],6)
   L('body','red',[(0,1.30,0,.257,.206),(0,1.4,0,.271,.205)])
   S('tail','coral',[(.09,1.33,-.125),(.21,1.27,-.245),(.45,1.12,-.29),(.53,1.14,-.27),(.40,.98,-.28),(.17,1.16,-.22)],.036)
   E('tail','gold',(0,1.016,-.206),(.135,.196,.16));E('tail','ember',(0,.983,-.295),(.111,.145,.096))

 if id=='roller':
  # Two articulated poses, skinned into the same draw: his lid closes around his body.
  # The spinning hull pivots through its center rather than driving his face into the terrain.
  s.bone('standing',(0,hip,0),'body');standing=s.keys['standing']
  for j in range(1,standing):
   if s.parent[j]=='body':s.parent[j]='standing'
  s.w=[(standing,0,0,0) if w[0]==0 else w for w in s.w]
  center=(0,.675,0);s.bone('shell',center,'body')
  E('shell','sea',center,(.63,.66,.63),20)
  for yy in [-.31,0,.31]:
   y=.675+yy;radius=.63*(1-(yy/.66)**2)**.5+.013
   L('shell','gold',[(0,y-.025,0,radius,radius),(0,y+.024,0,radius,radius)],20)
  for k in range(8):
   angle=k*pi/4;pts=[]
   for dy in [-.56,-.39,-.14,.11,.38,.56]:
    rr=.63*(1-(dy/.66)**2)**.5+.005
    pts.append((rr*cos(angle),.675+dy,rr*sin(angle)))
   T('shell','deep',pts,[.038,.052,.054,.054,.052,.038],7)
  E('shell','gold',(0,1.316,0),(.188,.052,.188),12);E('shell','gold',(0,.038,0),(.17,.04,.17),12)
  for i in [-1,1]:
   S('shell','light',[(-.123,.677,.633*i),(0,.814,.628*i),(.123,.677,.633*i),(0,.54,.633*i)],.036)
  for k in range(8):
   angle=k*pi/4;rr=.548
   E('shell','mint',(rr*cos(angle),1.019,rr*sin(angle)),(.045,.037,.045),8)
 return s
def quat(x,y,z):
 a,b,c=x/2,y/2,z/2
 return (sin(a)*cos(b)*cos(c)-cos(a)*sin(b)*sin(c),cos(a)*sin(b)*cos(c)+sin(a)*cos(b)*sin(c),cos(a)*cos(b)*sin(c)-sin(a)*sin(b)*cos(c),cos(a)*cos(b)*cos(c)+sin(a)*sin(b)*sin(c))
def export(s):
 buf=bytearray();views=[];acc=[];nodes=[];skins=[];clips=[]
 def arr(rows,fmt,typ,component,normalized=False,bounds=False):
  size=len(rows[0]);start=len(buf);buf.extend(b''.join(struct.pack('<'+fmt*size,*row) for row in rows));ln=len(buf)-start;buf.extend(b'\0'*(-len(buf)%4));views.append(dict(buffer=0,byteOffset=start,byteLength=ln));a=dict(bufferView=len(views)-1,componentType=component,count=len(rows),type=typ)
  if normalized:a['normalized']=True
  if bounds:a.update(min=list(map(min,zip(*rows))),max=list(map(max,zip(*rows))))
  acc.append(a);return len(acc)-1
 for name,position,p in zip(s.j,s.pos,s.parent):
  n=dict(name=name,translation=list(sub(position,s.pos[s.keys[p]]) if p else position))
  ch=[i for i,t in enumerate(s.parent) if t==name]
  if name=='shell':n['scale']=[.001]*3
  if ch:n['children']=ch
  nodes.append(n)
 indices=arr([(i,) for i in s.f],'H','SCALAR',5123);attrs=dict(POSITION=arr(s.v,'f','VEC3',5126,bounds=True),NORMAL=arr(s.n,'f','VEC3',5126),COLOR_0=arr(s.c,'B','VEC4',5121,True),JOINTS_0=arr(s.w,'B','VEC4',5121),WEIGHTS_0=arr([(255,0,0,0)]*len(s.v),'B','VEC4',5121,True))
 inverse=arr([(1,0,0,0,0,1,0,0,0,0,1,0,-x,-y,-z,1) for x,y,z in s.pos],'f','MAT4',5126)
 body=s.pos[0][1]
 durations=dict(idle=2.3,walk=.84,run=.56,attack=.43,q=.70,w=.78,e=.86,r=1.15,hit=.26,stun=.77,death=.85,respawn=.89,celebrate=1.3,dance=1.1,taunt=1.1)
 if s.id=='roller':durations.update(q=1.05,r=1.45)
 if s.id=='boar':durations.update(r=1.05)
 for clip,duration in durations.items():
  K=13;times=[i/(K-1) for i in range(K)];input_=arr([(t*duration,) for t in times],'f','SCALAR',5126,bounds=True);sam=[];ch=[]
  def channel(j,path,rows):
   if all(row==rows[0] for row in rows[1:]) and ((path=='rotation' and rows[0]==(0,0,0,1)) or (path=='translation' and rows[0]==(0,body,0)) or (path=='scale' and rows[0]==(1,1,1))):return
   out=arr(rows,'f','VEC4' if path=='rotation' else 'VEC3',5126);ch.append(dict(sampler=len(sam),target=dict(node=j,path=path)));sam.append(dict(input=input_,output=out,interpolation='LINEAR'))
  rot=[[] for _ in s.j];move=[];scale=[];closed=[];standing=[]
  for t in times:
   a=sin(2*pi*t);b=sin(pi*t);k=max(0,min(1,t*3-0.7));strike=sin(pi*k) if k<1 else .27*sin(pi*t);R={n:[0,0,0] for n in s.j};Y=0;Z=0;sz=1
   if clip=='idle':
    Y=.017*(1-cos(2*pi*t));R['head'][1]=.055*a;R['armL'][2]=.04*a;R['tail'][1]=.095*a
   elif clip in ['walk','run']:
    speed=1 if clip=='run' else .67;Y=.055*abs(a);R['body'][0]=.08*speed+.035*a
    for side,i in [('L',-1),('R',1)]:
     R['leg'+side][0]=a*i*.64*speed;R['arm'+side][0]=-a*i*.57*speed
    R['head'][1]=.08*a;R['tail'][1]=.24*a
   elif clip=='hit':
    R['body'][0]=-.23*b;R['head'][0]=-.18*b;Z=-.10*b
   elif clip=='stun':
    R['head'][2]=.18*a;R['body'][2]=.09*a;R['armR'][2]=.12*b
   elif clip=='death':
    fall=t*t*(3-2*t);R['body'][2]=1.57*fall;R['armR'][2]=-.42*fall;Y=-.31*fall
   elif clip=='respawn':
    sz=.2+.8*t+.12*b;Y=.28*b
   elif clip in ['dance','celebrate','taunt']:
    Y=.12*abs(a) if clip!='taunt' else 0;R['body'][2]=a*(.18 if clip=='dance' else .085);R['armR'][2]=2.1*b;R['armL'][2]=-2.05*b if clip=='celebrate' else -.54*b;R['head'][1]=.51*a;R['legR'][0]=.62*a if clip=='dance' else .12*b
   elif s.id=='roller' and clip in ['q','r']:
    R['shell'][0]=2*pi*t*(2 if clip=='r' else 1);Y=.04*b;sz=1+.35*b if clip=='r' else 1;R['legL'][0]=R['legR'][0]=-.9*b;R['armL'][2]=.45*b;R['armR'][2]=-.45*b;R['head'][0]=.42*b
   elif s.id=='roller' and clip=='e':
    Y=.56*b;R['body'][0]=.28*a;R['legL'][0]=R['legR'][0]=-.69*b
   elif s.id=='scout' and clip in ['w','r']:
    Y=(.56 if clip=='w' else .38)*b;R['body'][1]=(1.85*a if clip=='w' else .5*a);R['armL'][2]=-2.2*b;R['armR'][0]=-1.12*b;R['legL'][0]=-.82*b;R['tail'][2]=.52*a
   elif s.id=='boar' and clip in ['q','e','r']:
    jaw={'q':.45,'e':.8,'r':1.05}[clip]
    if clip=='r':
     intake=max(0,1-abs(t-.18)/.18);chew=max(0,sin(pi*min(1,max(0,(t-.23)/.61))));spit=max(0,1-abs(t-.88)/.12)
     R['jaw'][0]=.78*intake+.25*chew*(.55+.45*sin(20*pi*t))+.58*spit
     R['body'][0]=-.30*intake+.34*spit;R['head'][0]=-.52*intake-.17*chew+.43*spit
     R['armL'][2]=-.43*intake-.32*chew+.45*spit;R['armR'][2]=.43*intake+.32*chew-.45*spit
     Z=-.16*intake+.23*spit
    else:
     R['jaw'][0]=.34*b+.35*strike
     R['body'][0]=-.16*b+.48*strike;R['head'][0]=-jaw*b+.74*strike;R['armL'][2]=-.69*b+.46*strike;R['armR'][2]=.69*b-.46*strike;Z=.24*strike
   elif s.id=='smith' and clip in ['w','e','r']:
    R['body'][2]=-.20*a;R['armL'][2]=-1.7*b;R['armR'][2]=2.1*b;R['head'][1]=.42*a;Y=.17*b if clip=='r' else 0
   else:
    mult={'attack':1,'q':1.25,'w':.68,'e':1.04,'r':1.45}[clip];R['armR'][0]=(-1.25*b+.95*strike)*mult;R['armL'][0]=-.47*b;R['body'][1]=(.39*a-.16*b)*mult;R['head'][0]=-.14*b;Z=.11*strike
   for j,name in enumerate(s.j):rot[j].append(quat(*R[name]))
   move.append((0,body+Y+(sz-1)*body,Z));scale.append((sz,sz,sz))
   morph=min(1.,t/.105,(1-t)/.115) if clip in ('q','r') and s.id=='roller' else 0
   closed.append((.001+.999*morph,)*3);standing.append((1-.999*morph,)*3)
  for j,rows in enumerate(rot):channel(j,'rotation',rows)
  channel(0,'translation',move);channel(0,'scale',scale)
  if s.id=='roller' and clip in ('q','r'):
   channel(s.keys['shell'],'scale',closed);channel(s.keys['standing'],'scale',standing)
  clips.append(dict(name=clip,samplers=sam,channels=ch))
 nodes.append(dict(name=s.id+'-paint',mesh=0,skin=0));meshidx=len(nodes)-1
 gltf=dict(asset=dict(version='2.0',generator='Gherkin Atelier · vertex sculpture v1'),scene=0,scenes=[dict(nodes=[0,meshidx])],nodes=nodes,meshes=[dict(name=s.id,primitives=[dict(attributes=attrs,indices=indices,material=0)])],materials=[dict(name='Painted enamel',doubleSided=True,pbrMetallicRoughness=dict(metallicFactor=.06,roughnessFactor=.80))],skins=[dict(skeleton=0,joints=list(range(meshidx)),inverseBindMatrices=inverse)],animations=clips,accessors=acc,bufferViews=views,buffers=[dict(byteLength=len(buf))])
 js=json.dumps(gltf,separators=(',',':'),ensure_ascii=False).encode();js+=b' '*(-len(js)%4);out=struct.pack('<4sII',b'glTF',2,28+len(js)+len(buf))+struct.pack('<I4s',len(js),b'JSON')+js+struct.pack('<I4s',len(buf),b'BIN\x00')+buf
 path=OUT/(s.id+'.glb');path.write_bytes(out);print(s.id,len(s.v),'vertices',len(s.f)//3,'triangles',len(out),'bytes')
if __name__=='__main__':
 OUT.mkdir(exist_ok=True,parents=True)
 for id in ('roller','boar','scout','smith','tide','spark'):export(make(id))
