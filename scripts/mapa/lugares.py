import numpy as np
from scipy import ndimage as ndi
from base import *
A=np.load('A.npy'); R=np.load('R.npy')
tierra=A>0
costa=tierra&ndi.binary_dilation(~tierra,iterations=2)
def snap(x,y,costera=False,max_alt=0.45):
    r,c=a_px(x,y)
    ok=(costa if costera else (tierra&~costa&(A<max_alt)))
    rr,cc=np.nonzero(ok[max(0,r-200):r+200,max(0,c-200):c+200])
    rr=rr+max(0,r-200); cc=cc+max(0,c-200)
    i=np.argmin((rr-r)**2+(cc-c)**2)
    x2,y2=a_km(rr[i],cc[i])
    return round(x2,1),round(y2,1),REGIONES[R[rr[i],cc[i]]]
# (id, nombre, x, y, costera, capital, tamaño)
CIUDADES=[
 ('pantopia','Pantopía',400,420,False,True,3),
 ('pimbolandia','Pimbolandia',630,380,True,True,3),
 ('vila-croissant','Vila-Croissant',225,425,True,True,3),
 ('pretzelopolis','Pretzelópolis',430,612,True,True,3),
 ('chinpan','ChinPan',890,498,True,True,3),
 ('arepa','Arepa',820,200,True,True,3),
 ('torrehogaza','Torrehogaza',330,290,False,False,2),
 ('alcala-masa','Alcalá de la Masa',470,260,False,False,1),
 ('villamiga','Villamiga',455,345,False,False,1),
 ('puerto-candeal','Puerto Candeal',420,215,True,False,2),
 ('sant-panet','Sant Panet',600,465,True,False,2),
 ('torre-coca','Torre de la Coca',612,275,True,False,2),
 ('vilamoll','Vilamoll',540,350,False,False,1),
 ('saint-brioche','Saint-Brioche',160,340,True,False,2),
 ('mendibollo','Mendibollo',275,300,False,False,1),
 ('beurre-les-bains','Beurre-les-Bains',225,480,True,False,1),
 ('rye-harbor','Rye Harbor',315,570,True,False,2),
 ('new-bagel','New Bagel',490,590,True,False,2),
 ('pumpernickel','Pumpernickel Falls',400,535,False,False,1),
 ('mochimachi','Mochimachi',760,530,True,False,2),
 ('yuzuhama','Yuzuhama',840,565,False,False,1),
 ('puerto-arroz','Puerto Arroz',785,410,True,False,1),
 ('tapioca','Tapioca',720,438,True,False,1),
 ('quinoa','Quinoa',920,438,True,False,1),
 ('villa-chipa','Villa Chipa',715,160,True,False,2),
 ('cachapa','Cachapa',770,115,False,False,1),
 ('puerto-fueguino','Puerto Fueguino',800,62,True,False,2),
 ('san-casabe','San Casabe',905,48,True,False,1),
 ('casabito','Casabito',760,230,False,False,1),
]
out=[]
for id_,n,x,y,cos,cap,t in CIUDADES:
    x2,y2,reg=snap(x,y,cos)
    out.append(dict(id=id_,name=n,x=x2,y=y2,region=reg,capital=cap,size=t,coastal=cos))
    print(f'{n:22s} {reg:16s} ({x},{y})->({x2},{y2})')
import json; json.dump(out,open('ciudades.json','w'),ensure_ascii=False,indent=0)
