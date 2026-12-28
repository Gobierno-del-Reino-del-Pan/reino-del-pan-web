import numpy as np, json
from shapely.geometry import Polygon, MultiPolygon, LineString
from shapely.ops import unary_union, linemerge
from scipy import ndimage as ndi
from skimage.feature import peak_local_max
from base import *
reg=json.load(open('regiones.json'))
def geo(k):
    return unary_union([Polygon([(x,y) for y,x in p[0]],[[(x,y) for y,x in h] for h in p[1:]]) for p in reg[k]])
G={k:geo(k).buffer(0) for k in reg}
lineas=[]
ks=list(G)
for i,a in enumerate(ks):
    for b in ks[i+1:]:
        l=G[a].boundary.intersection(G[b].buffer(0.8))
        if l.is_empty: continue
        l=linemerge(l) if l.geom_type=='MultiLineString' else l
        for s in getattr(l,'geoms',[l]):
            if s.geom_type=='LineString' and s.length>3:
                s=s.simplify(0.3); lineas.append([[round(y,2),round(x,2)] for x,y in s.coords])
print('fronteras',len(lineas))
A=np.load('A.npy'); R=np.load('R2.npy')
pk=peak_local_max(np.where(A>0,A,0),min_distance=40,threshold_abs=0.9,num_peaks=40)
picos=[]
for r,c in pk:
    x,y=a_km(r,c); picos.append(dict(x=round(x,1),y=round(y,1),m=int(A[r,c]*1000),region=REGIONES[R[r,c]]))
picos.sort(key=lambda p:-p['m'])
for p in picos[:20]: print(p)
json.dump(dict(fronteras=lineas,picos=picos),open('fronteras.json','w'))
