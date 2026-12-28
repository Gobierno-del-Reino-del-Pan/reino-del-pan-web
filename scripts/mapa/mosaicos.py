import numpy as np, os
from PIL import Image
from scipy import ndimage as ndi
from base import *
A0=np.load('A.npy')
F=2                      # 0.25 km por píxel
A=ndi.zoom(A0,F,order=3).astype(np.float32); h,w=A.shape
rng=np.random.default_rng(5)
def ruido(escala,seed):
    r=np.random.default_rng(seed); g=r.standard_normal((h//escala+3,w//escala+3)).astype(np.float32)
    return ndi.zoom(g,escala,order=3)[:h,:w]
campo=ndi.zoom(ndi.gaussian_filter((A0>0).astype(np.float32),0.9),F,order=3)
tierra=campo>0.5
alfa_costa=np.clip((campo-0.5)*5+0.5,0,1)[...,None]
A=np.where(tierra,np.maximum(A,0.002),np.minimum(A,-0.002))
# detalle fino en tierra
A=np.where(tierra,A+ (0.004*ruido(6,1)+0.0012*ruido(2,2))*np.clip(A*4,0.2,1.5),A)
A=np.where(tierra,np.maximum(A,0.001),A)
m=np.clip(A,0,None)*1000
gy,gx=np.gradient(m,250.0)
az,el=np.radians(315),np.radians(42)
sl=np.arctan(np.hypot(gx,gy)*5); asp=np.arctan2(-gx,gy)
hs=np.clip(np.sin(el)*np.cos(sl)+np.cos(el)*np.sin(sl)*np.cos(az-asp),0,1)
pend=np.hypot(gx,gy)
def ramp(v,stops):
    xs=[s[0] for s in stops]; out=np.zeros(v.shape+(3,),np.float32)
    for ch in range(3): out[...,ch]=np.interp(v,xs,[s[1][ch] for s in stops])
    return out
humedad=ruido(64,3)+0.5*ruido(16,4)
# relieve con tintes hipsométricos realistas
base=ramp(m,[(0,(160,196,132)),(80,(170,200,138)),(300,(182,204,144)),(700,(206,204,156)),(1200,(196,174,138)),(1900,(165,150,135)),(2600,(196,192,188)),(3200,(244,244,246))])
# más seco al sur, más verde al norte
Ykm=(HK-np.arange(h)[:,None]*0.25)
seco=np.clip((300-Ykm)/300,0,1)*0.5+np.clip(-humedad*0.3,0,0.4)
base=base*(1-seco[...,None]*0.25)+np.array([214,200,150])*(seco[...,None]*0.25)
# bosques
dens=humedad*0.8+np.clip(pend*3,0,0.6)+np.clip((m-150)/900,0,0.5)-0.55+0.35*ruido(3,9)
dens=np.where((m>20)&(m<2000),dens,-1)
fbm_=np.clip(dens*2.2,0,1)
bosque=fbm_>0.5
tex=np.clip(0.5+0.5*ruido(1,6),0,1)
verde=np.array([92,132,84])*(0.88+0.22*tex[...,None])
fb=(ndi.gaussian_filter(fbm_,1.0)*0.7)[...,None]
# parcelas agrícolas en llanuras
from scipy.spatial import cKDTree
pts=np.random.default_rng(11).uniform([0,0],[h,w],(60000,2))
_,ci=cKDTree(pts).query(np.stack(np.mgrid[0:h:1,0:w:1],-1).reshape(-1,2).astype(np.float32),workers=-1)
tono=np.random.default_rng(12).uniform(-1,1,len(pts))[ci].reshape(h,w)
campo=np.clip((400-m)/300,0,1)*(1-fbm_)*tierra
base=base*(1+0.07*tono*campo)[...,None]
base=base*(1-fb)+verde*fb
# roca en pendientes fuertes, nieve en cumbres orientadas al norte
roca=np.clip((pend-0.55)*2,0,0.7)[...,None]
base=base*(1-roca)+np.array([150,140,130])*roca
nieve=np.clip((m-2300+np.where(asp>0,0,250))/400,0,1)[...,None]
base=base*(1-nieve)+np.array([248,249,252])*nieve
# playas
dist_mar=ndi.distance_transform_edt(tierra)*0.25
playa=(tierra&(dist_mar<0.6)&(m<15)&(ruido(8,7)>0.2))[...,None]*0.8
base=base*(1-playa)+np.array([232,220,178])*playa
sombra=(0.62+0.55*hs)[...,None]
img_t=base*sombra
# mar: plataforma clara y fondo oscuro
dmar=ndi.distance_transform_edt(~tierra)*0.25
prof=np.clip(-A,0,1)
somero=np.exp(-dmar/6)[...,None]
mar=ramp(prof,[(0,(160,207,224)),(0.15,(132,186,214)),(0.5,(104,160,200)),(1,(86,140,186))])
mar=mar*(1-somero*0.5)+np.array([176,222,226])*(somero*0.5)
mar=mar*(1+0.025*ruido(32,8)[...,None])
img=img_t*alfa_costa+mar*(1-alfa_costa)
# fundido a un azul fijo en los bordes del plano
FONDO=np.array([84,137,182],np.float32)
yy_,xx_=np.mgrid[0:h,0:w]
borde_d=np.minimum.reduce([yy_,xx_,h-1-yy_,w-1-xx_]).astype(np.float32)*0.25
fade=np.clip(borde_d/60,0,1)[...,None]
img=img*fade+FONDO*(1-fade)
# costa: línea fina
linea=np.clip(1-np.abs(campo-0.5)*9,0,1)[...,None]*0.22
img=img*(1-linea)+np.array([60,70,60])*linea
img=np.clip(img,0,255).astype(np.uint8)
Image.fromarray(img).save('relieve_full.png')
im=Image.fromarray(img)
out='tiles'
for z,f in [(2,1),(1,2),(0,4)]:
    I=im if f==1 else im.resize((w//f,h//f),Image.LANCZOS)
    for ty in range(0,(I.height+255)//256):
        for tx in range(0,(I.width+255)//256):
            t=Image.new('RGB',(256,256),(84,137,182)); t.paste(I.crop((tx*256,ty*256,min(I.width,tx*256+256),min(I.height,ty*256+256))),(0,0))
            d=f'{out}/{z}/{tx}'; os.makedirs(d,exist_ok=True); t.save(f'{d}/{ty}.webp',quality=82,method=6)
    print(z,I.size)
np.save('bosque.npy',bosque[::4,::4])
