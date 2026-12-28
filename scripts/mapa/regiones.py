import numpy as np
from scipy import ndimage as ndi
from relieve import fbm, X, Y, H, W, KM, yy, xx
alt=np.load('alt.npy'); tierra=alt>0
semillas={'pretzel':[(380,610),(470,590)],'croissant':[(190,390),(140,340)],'baguette':[(380,330),(330,420),(430,280)],'pimbo':[(590,400),(560,300),(600,480)]}
dx=fbm(6,6,0.55,60)*30; dy=fbm(6,6,0.55,61)*30
Xw,Yw=X+dx,Y+dy
d={k:np.min([np.hypot(Xw-x,Yw-y) for x,y in v],axis=0) for k,v in semillas.items()}
ks=list(d); idx=np.argmin(np.stack([d[k] for k in ks]),0)
reg=np.zeros((H,W),np.uint8)
lab,n=ndi.label(tierra)
mayor=lab==np.bincount(lab.ravel())[1:].argmax()+1
reg[mayor]=idx[mayor]+1
reg[tierra&~mayor&(X>650)&(Y>300)]=5   # Sin Gluten
reg[tierra&~mayor&(X>620)&(Y<=300)]=6  # Pan Plano
reg[tierra&(reg==0)]=np.argmin(np.stack([d[k] for k in ks]),0)[tierra&(reg==0)]+1
NOMBRES=['','pretzel','croissant','baguette','pimbo','singluten','panplano']
np.save('reg.npy',reg)
