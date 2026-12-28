import numpy as np, json
from scipy import ndimage as ndi
from skimage.graph import route_through_array
from base import *
A=np.load('A.npy')[::2,::2]        # malla de 1 km
K=1.0
tierra=A>0
gy,gx=np.gradient(A*1000,1000.0)
pend=np.hypot(gx,gy)
coste=np.where(tierra,1+pend*40+np.clip(A-0.6,0,None)*6,1e6)
coste=np.where(ndi.binary_erosion(tierra,iterations=1)|~tierra,coste,coste+2)
C={c['id']:c for c in json.load(open('ciudades.json'))}
def px(c): return a_px(c['x'],c['y'],K)
usado=np.zeros_like(A)
# (clase, ref, origen, destino[, intermedios])
RED=[
 ('AP','AP-1','pantopia','pumpernickel'),('AP','AP-1','pumpernickel','pretzelopolis'),
 ('AP','AP-2','pantopia','vilamoll'),('AP','AP-2','vilamoll','pimbolandia'),
 ('AP','AP-3','pantopia','torrehogaza'),('AP','AP-3','torrehogaza','puerto-candeal'),
 ('AP','AP-6','pantopia','vila-croissant'),
 ('AP','AP-10','chinpan','mochimachi'),
 ('AP','AP-20','arepa','villa-chipa'),
 ('SV','SV-1','pretzelopolis','new-bagel'),('SV','SV-1','new-bagel','sant-panet'),('SV','SV-1','sant-panet','pimbolandia'),
 ('SV','SV-2','vila-croissant','beurre-les-bains'),('SV','SV-2','beurre-les-bains','rye-harbor'),
 ('N4','N4-51','pimbolandia','torre-coca'),('N4','N4-52','arepa','cachapa'),('N4','N4-52','cachapa','puerto-fueguino'),
 ('N','N-401','pantopia','villamiga'),('N','N-401','villamiga','alcala-masa'),('N','N-402','alcala-masa','torre-coca'),
 ('N','N-501','vila-croissant','saint-brioche'),('N','N-502','saint-brioche','mendibollo'),('N','N-502','mendibollo','torrehogaza'),
 ('N','N-601','rye-harbor','pumpernickel'),('N','N-601','pumpernickel','new-bagel'),
 ('N','N-801','mochimachi','yuzuhama'),('N','N-801','yuzuhama','chinpan'),
 ('N','N-901','villa-chipa','casabito'),('N','N-901','casabito','arepa'),
 ('CL','CL-12','puerto-candeal','alcala-masa'),('CL','CL-14','vilamoll','sant-panet'),('CL','CL-21','mendibollo','puerto-candeal'),
 ('CL','CL-31','puerto-fueguino','san-casabe'),('CL','CL-33','villa-chipa','cachapa'),
 ('SA','SA-5','torrehogaza','villamiga'),('SA','SA-7','beurre-les-bains','pantopia'),('SA','SA-9','rye-harbor','pantopia'),
 ('C','C-15','vilamoll','alcala-masa'),('C','C-22','pumpernickel','vilamoll'),('C','C-40','yuzuhama','mochimachi'),
]
rutas=[]
for cls,ref,a,b in RED:
    p,_=route_through_array(coste,px(C[a]),px(C[b]),fully_connected=True,geometric=True)
    p=np.array(p)
    pts=[a_km(r,c,K) for r,c in p]
    rutas.append(dict(clase=cls,ref=ref,desde=a,hasta=b,pts=pts))
    # caminos ya hechos abaratan los siguientes un poco (se juntan sin calcarse)
    coste[p[:,0],p[:,1]]*=0.75
# islas volcánicas: carretera de circunvalación local
def anillo(cid,ref):
    c=C[cid]; r0,c0=px(c)
    lab,_=ndi.label(tierra); isla=lab==lab[r0,c0]
    borde=isla&~ndi.binary_erosion(isla,iterations=3)
    rr,cc=np.nonzero(borde); ang=np.arctan2(rr-rr.mean(),cc-cc.mean()); o=np.argsort(ang)
    pts=[a_km(rr[i],cc[i],K) for i in o[::2]]; pts.append(pts[0])
    rutas.append(dict(clase='C',ref=ref,desde=cid,hasta=cid,pts=pts))
for cid,ref in [('puerto-arroz','C-71'),('tapioca','C-72'),('quinoa','C-73')]: anillo(cid,ref)
# M-: circunvalaciones de capitales
for cid,ref,rad in [('pantopia','M-30',7),('pimbolandia','M-40',5),('pretzelopolis','M-50',5),('vila-croissant','M-60',5),('chinpan','M-70',4),('arepa','M-80',5)]:
    c=C[cid]; pts=[]
    for t in np.linspace(0,2*np.pi,49):
        rr=rad*(1+0.12*np.sin(3*t+1)); x=c['x']+rr*np.cos(t); y=c['y']+rr*np.sin(t)
        r,cc=a_px(x,y,0.5)
        if A[min(r//2,A.shape[0]-1),min(cc//2,A.shape[1]-1)]>0: pts.append((x,y))
        elif pts: rutas.append(dict(clase='M',ref=ref,desde=cid,hasta=cid,pts=pts)); pts=[]
    if len(pts)>1: rutas.append(dict(clase='M',ref=ref,desde=cid,hasta=cid,pts=pts))
# suavizado (Chaikin) y simplificación
def chaikin(p,n=2):
    p=np.array(p,float)
    for _ in range(n):
        q=0.75*p[:-1]+0.25*p[1:]; r=0.25*p[:-1]+0.75*p[1:]
        p=np.vstack([p[:1],np.column_stack([q,r]).reshape(-1,2),p[-1:]])
    return p
from shapely.geometry import LineString
for r in rutas:
    if r['clase']!='M': r['pts']=chaikin(r['pts'][::2] if len(r['pts'])>6 else r['pts'])
    l=LineString(r['pts']).simplify(0.15)
    r['pts']=[[round(y,2),round(x,2)] for x,y in l.coords]   # [y,x] como Leaflet
json.dump(rutas,open('carreteras.json','w'))
print(len(rutas), sum(len(r['pts']) for r in rutas))
