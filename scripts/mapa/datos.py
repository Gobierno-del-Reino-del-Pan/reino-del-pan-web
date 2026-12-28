import json, math, numpy as np
from scipy import ndimage as ndi
from skimage.graph import route_through_array
from shapely.geometry import LineString
from base import *
A=np.load('A.npy'); R=np.load('R2.npy')
ciudades=json.load(open('ciudades.json')); C={c['id']:c for c in ciudades}
fr=json.load(open('fronteras.json')); agua=json.load(open('agua.json'))
def reg_en(x,y):
    r,c=a_px(x,y); return REGIONES[R[min(max(r,0),H-1),min(max(c,0),W-1)]]
def alt(x,y):
    r,c=a_px(x,y); return float(A[min(max(r,0),H-1),min(max(c,0),W-1)])
gy,gx=np.gradient(A); pend=np.hypot(gx,gy)
def llano_cerca(x,y,dmin,dmax):
    best=None
    for ang in np.linspace(0,2*np.pi,48,endpoint=False):
        for d in np.linspace(dmin,dmax,6):
            px,py=x+d*math.cos(ang),y+d*math.sin(ang); r,c=a_px(px,py)
            if not(0<=r<H and 0<=c<W) or A[r,c]<=0.01: continue
            v=pend[r,c]*50+A[r,c]+(0 if ndi.binary_erosion(A[r-6:r+7,c-6:c+7]>0).all() else 5)
            if best is None or v<best[0]: best=(v,px,py)
    return best[1],best[2]
def costa_cerca(x,y):
    r0,c0=a_px(x,y); best=None
    for dr in range(-30,31):
        for dc in range(-30,31):
            r,c=r0+dr,c0+dc
            if A[r,c]>0 and (A[r-1:r+2,c-1:c+2]<=0).any():
                d=dr*dr+dc*dc
                if best is None or d<best[0]: best=(d,r,c)
    return a_km(best[1],best[2])
lugares=[]
def add(id_,name,kind,x,y,region=None):
    lugares.append(dict(id=id_,name=name,kind=kind,position=[round(y,2),round(x,2)],regionId=region or reg_en(x,y)))
AEROP=[('pantopia','Aeropuerto Internacional de Pantopía',12,20),('pimbolandia','Aeropuerto de Pimbolandia',8,15),
       ('vila-croissant','Aeropuerto de Vila-Croissant',9,16),('pretzelopolis','Aeropuerto de Pretzelópolis',9,16),
       ('chinpan','Aeropuerto de ChinPan',8,14),('arepa','Aeropuerto de Arepa',9,16),
       ('puerto-arroz','Aeródromo de Puerto Arroz',3,7),('puerto-fueguino','Aeropuerto de Puerto Fueguino',4,9),('torrehogaza','Aeródromo de Torrehogaza',4,8)]
for cid,n,a,b in AEROP:
    x,y=llano_cerca(C[cid]['x'],C[cid]['y'],a,b); add('aero-'+cid,n,'Aeropuerto',x,y)
PUERTOS=[('vila-croissant','Puerto de Vila-Croissant'),('pretzelopolis','Puerto de Pretzelópolis'),('chinpan','Puerto de ChinPan'),
         ('puerto-candeal','Puerto de Candeal'),('saint-brioche','Puerto pesquero de Saint-Brioche'),('rye-harbor','Puerto de Rye Harbor'),
         ('puerto-arroz','Puerto de Puerto Arroz'),('tapioca','Puerto de Tapioca'),('quinoa','Puerto de Quinoa'),('puerto-fueguino','Puerto de Puerto Fueguino'),
         ('torre-coca','Puerto de Torre de la Coca'),('mochimachi','Puerto de Mochimachi')]
pp={}
for cid,n in PUERTOS:
    x,y=costa_cerca(C[cid]['x'],C[cid]['y']); add('puerto-'+cid,n,'Puerto',x,y); pp[cid]=(x,y)
# puertos ya definidos en las calles reales
for cid in ['pimbolandia','arepa']:
    d=json.load(open(f'ciudades/{cid}.json'))
    for l in d['lugares']:
        if l['kind']=='Puerto': pp.setdefault(cid,costa_cerca(l['x'],l['y']))
# lugares de ciudad (monumentos, estaciones, hospitales…)
for cid in ['pantopia','pimbolandia','vila-croissant','pretzelopolis','chinpan','arepa']:
    d=json.load(open(f'ciudades/{cid}.json'))
    for i,l in enumerate(d['lugares']):
        x,y=l['x'],l['y']
        if alt(x,y)<=0: x,y=costa_cerca(x,y)
        add(f'{cid}-{i}',l['name'],l['kind'],x,y,C[cid]['region'])
# picos y naturaleza
NP=['Volcán Arrocero','Pico de la Espiga','Monte Tapioca','Caldera Blanca','Pic de la Brioche','Sierra de la Hogaza','Cerro del Fin del Mundo','Cordón de la Chipa','Pico Quinoa','Monte Yuzu']
picos=[]
for n,p in zip(NP,fr['picos']):
    picos.append(dict(name=n,m=p['m'],position=[p['y'],p['x']]))
pk={p['name']:p for p in picos}
NAT=[('pn-arrocero','Parque Nacional del Volcán Arrocero','Parque nacional','Volcán Arrocero'),
     ('pn-espiga','Parque Nacional de la Espiga','Parque nacional','Pico de la Espiga'),
     ('pn-brioche','Reserva de la Brioche','Reserva natural','Pic de la Brioche'),
     ('mirador-fin','Mirador del Fin del Mundo','Mirador','Cerro del Fin del Mundo'),
     ('mirador-caldera','Mirador de la Caldera Blanca','Mirador','Caldera Blanca')]
for id_,n,k,pico in NAT:
    y,x=pk[pico]['position']; add(id_,n,k,x+3,y-3)
# lago mayor
from shapely.geometry import Polygon
lagos=sorted(agua['lagos'],key=lambda p:-Polygon([(x,y) for y,x in p]).area)
if lagos:
    c=Polygon([(x,y) for y,x in lagos[0]]).centroid; add('lago-horno','Lago del Horno','Reserva natural · lago',c.x,c.y)
add('bosque-pimbo','Bosque de Pimbo','Parque natural',575,395)
add('humedales-arepa','Humedales de Arepa','Reserva natural',C['arepa']['x']-12,C['arepa']['y']+10)
# ríos con nombre: los tramos más caudalosos de cuencas distintas
NR=['Río Trigo','Río Centeno','Río Avena','Río Cebada','Río Mijo','Río Espelta','Río Sorgo','Río Alforfón']
rs=sorted(agua['rios'],key=lambda r:-r['w']*LineString([(x,y) for y,x in r['pts']]).length)
nombres=[]; usados=[]
for r in rs:
    l=LineString([(x,y) for y,x in r['pts']]); m=l.interpolate(0.5,normalized=True)
    if l.length<15 or any(m.distance(u)<60 for u in usados): continue
    usados.append(m); r['name']=NR[len(nombres)]; nombres.append(r['name'])
    if len(nombres)==len(NR): break
# rutas marítimas por agua
A1=A[::2,::2]; costo=np.where(A1<=0,1.0,1e6)
costo=np.where(ndi.binary_dilation(A1>0,iterations=2)&(A1<=0),3.0,costo)
def ruta(a,b,ref):
    pa=a_px(*pp[a],1.0); pb=a_px(*pp[b],1.0)
    def agua_cerca(p):
        r,c=p
        rr,cc=np.nonzero(A1[r-6:r+7,c-6:c+7]<=0); i=np.argmin((rr-6)**2+(cc-6)**2); return (r-6+rr[i],c-6+cc[i])
    p,_=route_through_array(costo,agua_cerca(pa),agua_cerca(pb),fully_connected=True,geometric=True)
    l=LineString([a_km(r,c,1.0) for r,c in p]).simplify(1.2)
    return dict(name=ref,pts=[[round(y,2),round(x,2)] for x,y in [pp[a]]+list(l.coords)+[pp[b]]])
FERRIS=[('pimbolandia','puerto-arroz','Ferri Pimbolandia – Puerto Arroz'),('puerto-arroz','chinpan','Ferri Puerto Arroz – ChinPan'),
        ('tapioca','puerto-arroz','Ferri Tapioca – Puerto Arroz'),('chinpan','quinoa','Ferri ChinPan – Quinoa'),
        ('torre-coca','arepa','Ferri Torre de la Coca – Arepa'),('puerto-candeal','arepa','Línea Sur Candeal – Arepa'),
        ('pretzelopolis','mochimachi','Ferri del Norte Pretzelópolis – Mochimachi')]
rutas=[ruta(a,b,n) for a,b,n in FERRIS]
mares=[dict(name='Océano Paniense',position=[420,60]),dict(name='Mar de la Masa',position=[300,690]),dict(name='Mar del Norte Paniense',position=[700,600]),
       dict(name='Golfo de Pimbo',position=[560,600]),dict(name='Mar del Sur',position=[120,480]),dict(name='Estrecho de Arroz',position=[470,700])]
json.dump(dict(lugares=lugares,picos=picos,rutas=rutas,mares=mares,rios=agua['rios'],lagos=agua['lagos'],fronteras=fr['fronteras']),open('extra.json','w'),ensure_ascii=False)
print(len(lugares),'lugares',nombres, len(rutas))
