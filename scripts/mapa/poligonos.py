import numpy as np, json
from scipy import ndimage as ndi
from shapely.geometry import Polygon, MultiPolygon
from shapely.ops import unary_union
from skimage import measure
from base import *
A=np.load('A.npy'); R=np.load('R.npy')
R=np.where(A>0,R,0)
# rellenar tierra sin región
falta=(A>0)&(R==0)
if falta.any():
    idx=ndi.distance_transform_edt(R==0,return_distances=False,return_indices=True)
    R=np.where(falta,R[idx[0],idx[1]],R)
def poligonos(mask,tol=0.25,minarea=0.8):
    m=np.pad(mask,1).astype(float); m=ndi.gaussian_filter(m,0.6)
    polys=[]
    for cs in measure.find_contours(m,0.5):
        if len(cs)<6: continue
        p=Polygon([a_km(r-1,c-1) for r,c in cs]).buffer(0)
        if p.area>=minarea: polys.append(p)
    # anillos dentro de otros = huecos (lagos)
    polys.sort(key=lambda p:-p.area); out=[]
    for p in polys:
        for i,q in enumerate(out):
            if q.contains(p.representative_point()): out[i]=q.difference(p); break
        else: out.append(p)
    g=unary_union(out).simplify(tol)
    return [g] if g.geom_type=='Polygon' else list(g.geoms)
def enc(g): return [[[round(y,2),round(x,2)] for x,y in g.exterior.coords]]+[[[round(y,2),round(x,2)] for x,y in i.coords] for i in g.interiors]
regiones={}
for i,k in enumerate(REGIONES):
    if not k: continue
    ps=poligonos(R==i)
    regiones[k]=[enc(p) for p in ps]
    print(k,len(ps),sum(len(r) for p in ps for r in [p.exterior.coords]))
json.dump(regiones,open('regiones.json','w'))
np.save('R2.npy',R)
