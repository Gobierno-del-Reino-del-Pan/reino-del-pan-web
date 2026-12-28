import sys, json, math, glob, numpy as np
sys.path.insert(0,'../geo')
import pyarrow.parquet as pq
from shapely import wkb
from shapely.geometry import Point, Polygon, LineString, MultiPolygon, box
from shapely.ops import unary_union, transform
from shapely.prepared import prep
from pyproj import Transformer
from scipy import ndimage as ndi
from base import *
from urbes import URBES
A=np.load('A.npy')
# Misma costa suavizada que ajustes.py y el relieve (0,25 km): las calles casan con ella.
CAMPO=ndi.zoom(ndi.gaussian_filter((A>0).astype(np.float32),0.9),2,order=3)
def tierra_en(x,y):
    r=(HK-y)/(KM/2); c=x/(KM/2)
    return ndi.map_coordinates(CAMPO,[[r],[c]],order=1)[0]>0.5
# Radio del anillo exterior (afueras): calles reales que se van aclarando hacia el campo.
AMPLIO={'madrid':10,'sevilla':5,'barcelona':9,'tarragona':4.5,'burdeos':9,'bayona':4.5,'nuevayork':9,'salamanca':4.5,'sapporo':9,'tokio':5.5,'buenosaires':10,'ushuaia':4}
ZONAS={('developed','industrial'):'industrial',('developed','commercial'):'comercial',('developed','retail'):'comercial',
       ('transportation','railway'):'industrial',('developed','brownfield'):'industrial',('transportation','aerodrome'):'industrial'}
def alt_en(x,y):
    r=(HK-y)/KM; c=x/KM
    return ndi.map_coordinates(A,[[r],[c]],order=1)[0]
def tabla(tipo,k):
    return pq.read_table(glob.glob(f'../geo/cache/{tipo}-{k}-[0-9a-f]*.parquet')[0]).to_pylist()
def tabla_extra(tipo,k,etiqueta):
    f=glob.glob(f'../geo/cache/{tipo}-{k}-{etiqueta}-*.parquet')
    return pq.read_table(f[0]).to_pylist() if f else []
CALLES=['motorway','trunk','primary','secondary','tertiary','unclassified','residential','living_street','pedestrian']
AGUA={'river','water','canal','reservoir','pond','lake','lagoon','ocean','physical'}
C={c['id']:c for c in json.load(open('ciudades.json'))}
CAPITALES={
 'pantopia':('madrid','sevilla',(-1,-0.6),[
   ('madrid',-3.7038,40.4168,'Plaza del Sol','Plaza'),('madrid',-3.7143,40.4180,'Palacio del Estado','Instituciones · sede del Gobierno'),
   ('madrid',-3.6887,40.4200,'Puerta de la Miga','Monumento'),('madrid',-3.6823,40.4153,'Parque del Buen Horno','Parque urbano'),
   ('madrid',-3.7074,40.4155,'Plaza Mayor de Pantopía','Plaza'),('madrid',-3.6883,40.4531,'Estadio Martini City','Estadio · Martini City FC'),
   ('madrid',-3.6931,40.4193,'Fuente de la Espiga','Monumento'),('madrid',-3.6895,40.4065,'Hospital General de Pantopía','Hospital'),
   ('madrid',-3.6910,40.4066,'Estación Central de Pantopía','Estación'),
   ('sevilla',-5.9931,37.3861,'Torre de la Gavilla','Monumento'),('sevilla',-5.9963,37.3824,'Torre de la Corteza','Monumento'),
   ('sevilla',-5.9869,37.3772,'Plaza de las Regiones','Plaza')]),
 'pimbolandia':('barcelona','tarragona',None,[
   ('barcelona',2.1744,41.4036,'Templo de la Masa Madre','Monumento'),('barcelona',2.1527,41.4145,'Parque del Mosaico','Parque urbano'),
   ('barcelona',2.1700,41.3870,'Plaza de Pimbo','Plaza'),('barcelona',2.1890,41.3780,'Puerto de Pimbolandia','Puerto'),
   ('barcelona',2.1520,41.3840,'Hospital del Mar de Pimbo','Hospital'),('barcelona',2.1410,41.3790,'Estación de Sants Panet','Estación'),
   ('tarragona',1.2594,41.1147,'Anfiteatro Antiguo','Monumento')]),
 'vila-croissant':('burdeos','bayona',None,[
   ('burdeos',-0.5700,44.8413,'Plaza del Espejo de Agua','Plaza'),('burdeos',-0.5779,44.8378,'Catedral de Santa Hojaldra','Monumento'),
   ('burdeos',-0.5627,44.8382,'Puente de Piedra','Monumento'),('burdeos',-0.5560,44.8260,'Estación de Vila-Croissant','Estación'),
   ('burdeos',-0.6050,44.8270,'Hospital de Vila-Croissant','Hospital'),
   ('bayona',-1.4757,43.4904,'Catedral Vieja','Monumento')]),
 'pretzelopolis':('nuevayork','salamanca',None,[
   ('nuevayork',-73.9855,40.7580,'Plaza de las Luces','Plaza'),('nuevayork',-73.9654,40.7829,'Gran Parque Central','Parque urbano'),
   ('nuevayork',-73.9857,40.7484,'Torre del Estado','Monumento'),('nuevayork',-73.9772,40.7527,'Estación Gran Central','Estación'),
   ('nuevayork',-73.9730,40.7390,'Hospital de Pretzelópolis','Hospital'),
   ('salamanca',-5.6640,40.9650,'Plaza Mayor Dorada','Plaza'),('salamanca',-5.6669,40.9615,'Universidad de Pretzel','Instituciones'),
   ('salamanca',-5.6660,40.9604,'Catedral Nueva','Monumento')]),
 'chinpan':('sapporo','tokio',None,[
   ('sapporo',141.3536,43.0625,'Torre del Reloj','Monumento'),('sapporo',141.3500,43.0600,'Parque Avenida','Parque urbano'),
   ('sapporo',141.3564,43.0610,'Torre Mirador','Monumento'),('sapporo',141.3510,43.0687,'Estación de ChinPan','Estación'),
   ('sapporo',141.3270,43.0560,'Hospital de ChinPan','Hospital'),
   ('tokio',139.7528,35.6852,'Palacio de los Jardines','Instituciones'),('tokio',139.7454,35.6586,'Torre de ChinPan','Monumento'),
   ('tokio',139.7671,35.6812,'Estación Central del Sur','Estación')]),
 'arepa':('buenosaires','ushuaia',None,[
   ('buenosaires',-58.3816,-34.6037,'Obelisco de Arepa','Monumento'),('buenosaires',-58.3703,-34.6081,'Casa Dorada','Instituciones · gobierno regional'),
   ('buenosaires',-58.3831,-34.6011,'Gran Teatro','Monumento'),('buenosaires',-58.3926,-34.6098,'Parlamento Regional','Instituciones'),
   ('buenosaires',-58.3648,-34.6356,'Estadio del Puerto','Estadio'),('buenosaires',-58.3740,-34.5910,'Estación Retiro de Arepa','Estación'),
   ('buenosaires',-58.4020,-34.5990,'Hospital de Arepa','Hospital'),
   ('ushuaia',-68.3030,-54.8070,'Muelle del Fin del Mundo','Puerto')]),
}
def proy(lon,lat): return Transformer.from_crs('EPSG:4326',f'+proj=aeqd +lat_0={lat} +lon_0={lon} +units=km',always_xy=True).transform
def mar_real(k):
    lon,lat,r=URBES[k]; P=proy(lon,lat)
    polys=[transform(P,wkb.loads(w['geometry'])) for w in tabla('water',k) if w['subtype'] in ('ocean',) or w['class'] in ('bay','ocean','sea','strait')]
    polys=[p for p in polys if p.geom_type in ('Polygon','MultiPolygon')]
    # tierra real: si la tierra no cubre el círculo, el resto es mar
    tierra=unary_union([transform(P,wkb.loads(l['geometry'])) for l in tabla('land',k) if l['subtype'] in ('land','island') or l['class'] in ('land','island','islet')])
    vx=vy=n=0
    for ang in np.linspace(0,2*np.pi,72,endpoint=False):
        for d in (r*0.5,r*0.8,r):
            p=Point(d*math.cos(ang),d*math.sin(ang))
            if any(q.contains(p) for q in polys) or (tierra.area>1 and not tierra.contains(p) and False):
                vx+=p.x; vy+=p.y; n+=1
    return (vx,vy,n)
def mar_nuestro(x,y,r=8):
    vx=vy=n=0
    for ang in np.linspace(0,2*np.pi,72,endpoint=False):
        for d in (r*0.4,r*0.7,r):
            px,py=x+d*math.cos(ang),y+d*math.sin(ang)
            if alt_en(px,py)<=0: vx+=d*math.cos(ang); vy+=d*math.sin(ang); n+=1
    return (vx,vy,n)
def enc_linea(coords,cx,cy):
    out=[]; px=py=0
    for x,y in coords:
        X=int(round((x-cx)*1000)); Y=int(round((y-cy)*1000))
        out+= [X-px,Y-py]; px,py=X,Y
    return out
def ciudad(cid):
    main,sec,dir_sec,sitios=CAPITALES[cid]
    cap=C[cid]; cx,cy=cap['x'],cap['y']
    mv=mar_nuestro(cx,cy)
    rv=mar_real(main)
    th=0.0
    if mv[2]>6 and rv[2]>6: th=math.atan2(mv[1],mv[0])-math.atan2(rv[1],rv[0])
    elif mv[2]>6: th=0.0
    # dirección del barrio secundario: hacia el interior
    if dir_sec is None:
        dx,dy=(-mv[0],-mv[1]) if mv[2]>6 else (-1,-0.5)
    else: dx,dy=dir_sec
    L=math.hypot(dx,dy); dx,dy=dx/L,dy/L
    rM=URBES[main][2]; rS=URBES[sec][2]
    piezas=[(main,cx,cy,th,rM),(sec,cx+dx*(rM*0.85+rS*0.8),cy+dy*(rM*0.85+rS*0.8),th,rS)]
    calles={k:[] for k in CALLES}; agua=[]; verdes=[]; plazas=[]; lugares=[]
    rng=np.random.default_rng(sum(map(ord,cid)))
    excl=None
    for k,ox,oy,t,r in reversed(piezas):
        lon,lat,_=URBES[k]; P=proy(lon,lat)
        ct,st=math.cos(t),math.sin(t)
        def T(x,y,z=None):
            x=np.asarray(x); y=np.asarray(y)
            return ox+x*ct-y*st, oy+x*st+y*ct
        fase=rng.uniform(0,6.3,3)
        borde=Polygon([( (r*(1+0.12*math.sin(3*a+fase[0])+0.07*math.sin(7*a+fase[1])))*math.cos(a),(r*(1+0.12*math.sin(3*a+fase[0])+0.07*math.sin(7*a+fase[1])))*math.sin(a)) for a in np.linspace(0,2*np.pi,90)])
        bp=prep(borde)
        borde_final=transform(T,borde)
        fuera=excl
        def en_tierra(p):
            return alt_en(*p)>0 and (fuera is None or not fuera.contains(Point(p)))
        for s in tabla('segment',k):
            if s['class'] not in calles: continue
            g=transform(P,wkb.loads(s['geometry']))
            if not bp.intersects(g): continue
            g=g.intersection(borde)
            for l in getattr(g,'geoms',[g]):
                if l.geom_type!='LineString' or l.length<0.005: continue
                l=transform(T,l).simplify(0.004)
                # recorta a nuestra tierra
                pts=list(l.coords); tramo=[]
                for p in pts:
                    if en_tierra(p): tramo.append(p)
                    else:
                        if len(tramo)>1: calles[s['class']].append(enc_linea(tramo,cx,cy))
                        tramo=[]
                if len(tramo)>1: calles[s['class']].append(enc_linea(tramo,cx,cy))
        def poligonos(filas,cond,dest,minarea):
            for w in filas:
                if not cond(w): continue
                g=wkb.loads(w['geometry'])
                if g.geom_type not in ('Polygon','MultiPolygon'): continue
                g=transform(P,g)
                if not bp.intersects(g): continue
                g=g.intersection(borde)
                if g.is_empty or g.area<minarea: continue
                g=transform(T,g).simplify(0.006)
                for q in getattr(g,'geoms',[g]):
                    if q.geom_type!='Polygon' or q.area<minarea: continue
                    c=q.representative_point()
                    if not en_tierra((c.x,c.y)): continue
                    dest.append(enc_linea(list(q.exterior.coords),cx,cy))
        poligonos(tabla('water',k),lambda w: w['subtype'] in ('river','water','canal','reservoir','lake') and w['class'] not in ('wastewater','swimming_pool'),agua,0.002)
        poligonos(tabla('land_use',k),lambda w:(w['subtype'],w['class']) in {('park','park'),('managed','grass'),('recreation','pitch'),('golf','fairway'),('cemetery','grave_yard'),('cemetery','cemetery'),('horticulture','garden')} ,verdes,0.004)
        poligonos(tabla('land_use',k),lambda w:(w['subtype'],w['class']) in {('pedestrian','plaza'),('pedestrian','pedestrian')},plazas,0.0015)
        excl=prep(borde_final.buffer(0.15)) if excl is None else excl
        for (kk,lo,la,nombre,tipo) in sitios:
            if kk!=k: continue
            x,y=P(lo,la); X,Y=T(x,y)
            lugares.append(dict(name=nombre,kind=tipo,y=round(float(Y),3),x=round(float(X),3)))
    n=sum(len(v) for v in calles.values())
    return dict(id=cid,centro=[cy,cx],calles=calles,agua=agua,verdes=verdes,plazas=plazas,lugares=lugares,giro=round(math.degrees(th))),n
if __name__=='__main__':
    import os
    os.makedirs('ciudades',exist_ok=True)
    ids=sys.argv[1:] or list(CAPITALES)
    for cid in ids:
        d,n=ciudad(cid)
        s=json.dumps(d,separators=(',',':'))
        open(f'ciudades/{cid}.json','w').write(s)
        print(cid,'calles',n,'agua',len(d['agua']),'verdes',len(d['verdes']),'giro',d['giro'],'kB',len(s)//1024, [l['name'] for l in d['lugares']][:3])
