import numpy as np, json
from scipy import ndimage as ndi
from shapely.geometry import LineString, shape, Polygon, MultiPolygon
from shapely.ops import unary_union
from skimage import measure
from base import *
A=np.load('A.npy'); R=np.load('R.npy'); A1=A[::2,::2]
# recalcular flujo en la malla rellenada de 1 km
import importlib.util,sys
from relieve import flujo
filled,acc,rec,order=flujo(A1.copy())
UM=120
rio=(acc>=UM)&(A1>0)
tramos=[]; visto=np.zeros_like(rio)
# fuentes: celdas de río sin afluente de río
aguas_arriba=np.zeros_like(rio)
for y,x in zip(*np.nonzero(rio)):
    ry,rx=rec[y,x]
    if ry>=0 and rio[ry,rx]: aguas_arriba[ry,rx]=True
fuentes=list(zip(*np.nonzero(rio&~aguas_arriba)))
for y,x in fuentes:
    pts=[]; caudal=[]
    while True:
        pts.append(a_km(y,x,1.0)); caudal.append(acc[y,x])
        if visto[y,x]: break
        visto[y,x]=True
        ry,rx=rec[y,x]
        if ry<0 or A1[ry,rx]<=0: 
            if ry>=0: pts.append(a_km(ry,rx,1.0))
            break
        y,x=ry,rx
    if len(pts)>=3: tramos.append((pts,float(max(caudal))))
def chaikin(p,n=2):
    p=np.array(p,float)
    for _ in range(n):
        q=0.75*p[:-1]+0.25*p[1:]; r=0.25*p[:-1]+0.75*p[1:]
        p=np.vstack([p[:1],np.column_stack([q,r]).reshape(-1,2),p[-1:]])
    return p
rios=[]
for pts,q in tramos:
    l=LineString(chaikin(pts)).simplify(0.2)
    rios.append(dict(w=round(min(1+np.log(q/UM)*0.9,5),2),pts=[[round(b,2),round(a,2)] for a,b in l.coords]))
# lagos: agua interior no conectada al mar abierto
agua=A<=0; lab,n=ndi.label(agua); mar=lab==lab[0,0]
lagos_m=agua&~mar
lagos=[]
for cs in measure.find_contours(lagos_m.astype(float),0.5):
    if len(cs)<8: continue
    p=Polygon([a_km(r,c) for r,c in cs]).simplify(0.2)
    if p.area>2: lagos.append([[round(y,2),round(x,2)] for x,y in p.exterior.coords])
json.dump(dict(rios=rios,lagos=lagos),open('agua.json','w'))
np.save('acc1.npy',acc)
print(len(rios),len(lagos), sum(len(r['pts']) for r in rios))
