import numpy as np
from scipy import ndimage as ndi
KM=0.5                     # km por celda
W,H=2200,1520              # 1100 x 760 km
rng=np.random.default_rng(42)
yy,xx=np.mgrid[0:H,0:W].astype(np.float32)
X=xx*KM; Y=(H-1-yy)*KM     # km, y hacia arriba
def fbm(oct=7, base=4, pers=0.5, seed=0):
    r=np.random.default_rng(seed); out=np.zeros((H,W),np.float32); amp=1; tot=0
    for o in range(oct):
        n=base*2**o; g=r.standard_normal((int(n*H/W)+3,n+3)).astype(np.float32)
        z=ndi.zoom(g,(H/(g.shape[0]-3),W/(g.shape[1]-3)),order=3)[:H,:W]
        out+=amp*z; tot+=amp; amp*=pers
    return out/tot
def blob(cx,cy,rx,ry,ang=0):
    a=np.radians(ang); dx=X-cx; dy=Y-cy
    u=(dx*np.cos(a)+dy*np.sin(a))/rx; v=(-dx*np.sin(a)+dy*np.cos(a))/ry
    return np.exp(-(u*u+v*v)**1.3)
def ridge(pts,width,height):
    """Cordillera a lo largo de una polilínea (km)."""
    d=np.full((H,W),1e9,np.float32)
    for (x0,y0),(x1,y1) in zip(pts[:-1],pts[1:]):
        vx,vy=x1-x0,y1-y0; L2=vx*vx+vy*vy
        t=np.clip(((X-x0)*vx+(Y-y0)*vy)/L2,0,1)
        d=np.minimum(d,np.hypot(X-(x0+t*vx),Y-(y0+t*vy)))
    return height*np.exp(-(d/width)**2)

def ridged(oct=8,base=6,seed=0,gain=2.0):
    r=np.random.default_rng(seed); out=np.zeros((H,W),np.float32); w=np.ones((H,W),np.float32); amp=1; tot=0
    for o in range(oct):
        n=base*2**o; g=r.standard_normal((int(n*H/W)+3,n+3)).astype(np.float32)
        z=ndi.zoom(g,(H/(g.shape[0]-3),W/(g.shape[1]-3)),order=3)[:H,:W]
        z=(1-np.abs(z/1.2)); z=np.clip(z,0,1)**2*w
        w=np.clip(z*gain,0,1); out+=amp*z; tot+=amp; amp*=0.5
    return out/tot
def warp_multi(a):
    dx=fbm(5,2,0.5,11)*35+fbm(6,10,0.55,12)*22+fbm(4,40,0.5,13)*5
    dy=fbm(5,2,0.5,14)*35+fbm(6,10,0.55,15)*22+fbm(4,40,0.5,16)*5
    return ndi.map_coordinates(a,[np.clip(yy+dy/KM,0,H-1),np.clip(xx+dx/KM,0,W-1)],order=1),(dx,dy)
forma=np.maximum.reduce([
  blob(400,420,290,165,8), blob(240,370,130,100,-20), blob(420,560,180,90,5),
  blob(600,370,90,130,-25), blob(390,260,130,75,0),
  blob(860,560,125,70,25),
  blob(738,440,22,17), blob(800,420,28,22,30), blob(872,405,20,16), blob(945,440,30,11,60), blob(990,500,10,28,10), blob(770,470,9,8),
  blob(820,170,110,150,-15), blob(905,60,60,22,-10),
])
huecos=np.maximum.reduce([
  blob(560,560,70,45,-30),     # golfo nordeste (entre Pretzel y Pimbo)
  blob(110,420,55,22,-10),     # ría de Croissant
  blob(330,210,60,35,10),      # golfo sur
  blob(250,560,45,40,0),       # bahía noroeste
  blob(895,190,75,26,-35),     # estuario de Pan Plano
  blob(840,25,70,10,-5),       # canal del sur de Pan Plano
  blob(820,500,25,30,0)*0.8,
])
forma=forma-1.1*huecos
f,(dx,dy)=warp_multi(forma)
c=f+0.22*fbm(8,6,0.6,17)+0.07*fbm(5,50,0.6,30)-0.5
tierra=c>0
dist=ndi.distance_transform_edt(tierra)*KM
distm=ndi.distance_transform_edt(~tierra)*KM
def wr(a): return ndi.map_coordinates(a,[np.clip(yy+dy/KM,0,H-1),np.clip(xx+dx/KM,0,W-1)],order=1)
llan=0.03+0.3*np.tanh(dist/70)*np.clip(0.5+fbm(6,4,0.5,18),0.05,1.5)+0.18*ridged(7,14,19)*np.tanh(dist/20)
env=wr(ridge([(170,330),(260,300),(360,300)],45,2.9)
      +ridge([(300,470),(430,455),(520,470)],40,1.9)
      +ridge([(570,290),(610,400),(575,500)],30,1.3)
      +ridge([(400,610),(480,595)],40,1.6)
      +ridge([(790,560),(870,585),(925,555)],38,2.0)
      +ridge([(735,300),(760,180),(772,60)],32,3.6))
volc=0
for cx,cy,r,h in [(800,420,9,3.7),(738,440,7,2.4),(872,405,6,1.9),(945,440,6,1.0),(770,470,4,0.8)]:
    volc+=h*np.exp(-((X-cx)**2+(Y-cy)**2)/(2*r*r))
cre=ridged(8,8,20); cre=np.clip((cre-np.percentile(cre,5))/(np.percentile(cre,99)-np.percentile(cre,5)),0,1)
mont=env*(0.12+1.3*cre**1.6)
alt=np.where(tierra, llan+mont*np.clip(dist/6,0,1), -np.clip(distm/80,0.02,1)*(0.6+0.4*fbm(5,4,0.5,21)))
alt=alt+np.where(tierra,0.035*fbm(7,20,0.6,41)+0.015*fbm(5,80,0.6,42)+0.0006*dist,0)
alt=alt+np.where(tierra,wr(volc)*(0.85+0.3*cre),0)
alt=ndi.gaussian_filter(alt,0.8)
alt=np.where(tierra,np.maximum(alt,0.002),np.minimum(alt,-0.001))
print('tierra %.0f%%'%(100*tierra.mean()), alt.max())

import heapq
def flujo(a):
    h,w=a.shape; filled=a.copy(); vis=np.zeros_like(a,bool); pq=[]
    borde=(a<=0)
    for y,x in zip(*np.nonzero(borde)): vis[y,x]=True
    # sembrar solo tierra que toca el mar
    land=a>0
    cost=ndi.binary_dilation(borde)&land
    for y,x in zip(*np.nonzero(cost)): heapq.heappush(pq,(a[y,x],y,x)); vis[y,x]=True
    rec=np.full((h,w,2),-1,np.int32)
    order=[]
    N=[(-1,-1),(-1,0),(-1,1),(0,-1),(0,1),(1,-1),(1,0),(1,1)]
    while pq:
        z,y,x=heapq.heappop(pq); order.append((y,x))
        for dy_,dx_ in N:
            ny,nx=y+dy_,x+dx_
            if 0<=ny<h and 0<=nx<w and not vis[ny,nx]:
                vis[ny,nx]=True; nz=max(a[ny,nx],z+1e-5); filled[ny,nx]=nz
                rec[ny,nx]=(y,x); heapq.heappush(pq,(nz,ny,nx))
    acc=np.where(land,1.0,0.0)
    for y,x in reversed(order):
        ry,rx=rec[y,x]
        if ry>=0: acc[ry,rx]+=acc[y,x]
    return filled,acc,rec,order
if __name__=='__main__':
    a2=alt[::2,::2].copy(); pass
    filled,acc,rec,order=flujo(a2)
    carve=np.sqrt(acc)*0.006
    carve=ndi.zoom(ndi.gaussian_filter(carve,1.0),2,order=1)[:H,:W]
    alt2=np.where(alt>0,np.maximum(alt-np.minimum(carve,alt*0.6),0.002),alt)
    np.save('alt.npy',alt2.astype(np.float32)); np.save('acc.npy',acc.astype(np.float32)); np.save('rec.npy',rec)
