"""Base común: relieve ampliado a 1152 x 768 km, regiones y utilidades."""
import numpy as np
from scipy import ndimage as ndi
KM=0.5; WK,HK=1152,768
W,H=int(WK/KM),int(HK/KM)
def cargar():
    a=np.load('alt.npy'); acc=np.load('acc.npy'); reg=np.load('reg.npy')
    h,w=a.shape
    A=np.full((H,W),-1.0,np.float32); A[H-h:,:w]=a
    # mar profundo suave en el relleno
    mar=A<=0; d=ndi.distance_transform_edt(~mar)*KM
    A=np.where(mar,np.minimum(A,-np.clip(d/80,0.02,1)),A)
    R=np.zeros((H,W),np.uint8); R[H-h:,:w]=reg
    acc2=np.zeros((H//2,W//2),np.float32); acc2[(H-h)//2:,:w//2]=acc
    return A,R,acc2
def a_px(x,y,k=KM):   # km -> índice (fila, col) en una malla de k km
    return int(round((HK-y)/k)), int(round(x/k))
def a_km(r,c,k=KM): return (c*k, HK-r*k)
REGIONES=['','pretzel','croissant','baguette','pimbo','sin-gluten','pan-plano-arepa']
