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
    return pq.read_table(glob.glob(f'../geo/cache/{tipo}-{k}-'+'[0-9a-f]'*12+'.parquet')[0]).to_pylist()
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
   ('barcelona',2.1520,41.3840,'Hospital del Mar de Pimbo','Hospital'),('barcelona',2.1410,41.3790,'Estación Central de Pimbolandia','Estación'),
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
import shapely
from skimage.measure import find_contours
MAYORES={'motorway','trunk','primary','secondary','tertiary'}
MENORES={'unclassified','residential','living_street'}
ZONA_DE={('residential','residential'):'residencial',('developed','industrial'):'industrial',('developed','works'):'industrial',
         ('transportation','railway'):'industrial',('developed','commercial'):'comercial',('developed','retail'):'comercial'}
def tierra_v(xs,ys):
    xs=np.asarray(xs,float); ys=np.asarray(ys,float)
    return ndi.map_coordinates(CAMPO,[(HK-ys)/(KM/2),xs/(KM/2)],order=1)>0.5
def tierra_poligono(cx,cy,R):
    """Tierra (costa suavizada) alrededor de la ciudad, como polígono en km."""
    c0=max(0,int((cx-R)/(KM/2))); c1=int((cx+R)/(KM/2))+1
    r0=max(0,int((HK-cy-R)/(KM/2))); r1=int((HK-cy+R)/(KM/2))+1
    sub=np.pad(CAMPO[r0:r1,c0:c1],1,constant_values=0)
    polys=[]
    for cont in find_contours(sub,0.5):
        if len(cont)<4: continue
        pg=Polygon([((c0+c-1)*KM/2,HK-(r0+r-1)*KM/2) for r,c in cont]).buffer(0)
        if pg.area>0.01: polys.append(pg)
    # los contornos de islas dentro de lagos se restan por paridad
    polys.sort(key=lambda g:-g.area); out=None
    for g in polys:
        out=g if out is None else (out.difference(g) if out.contains(g.representative_point()) and out.contains(g) else out.union(g))
    return out if out is not None else Polygon()
def tramos(coords,etiquetas):
    """Corta una línea en tramos de etiqueta constante (None = descartar)."""
    out=[]; act=None; buf=[]
    for p,e in zip(coords,etiquetas):
        if e!=act:
            if act is not None and len(buf)>1: out.append((act,buf))
            buf=[buf[-1]] if (act is not None and e is not None and buf) else []
            act=e
        buf.append(p)
    if act is not None and len(buf)>1: out.append((act,buf))
    return out
def ciudad(cid):
    main,sec,dir_sec,sitios=CAPITALES[cid]
    cap=C[cid]; cx,cy=cap['x'],cap['y']
    mv=mar_nuestro(cx,cy)
    rv=mar_real(main)
    th=0.0
    if mv[2]>6 and rv[2]>6: th=math.atan2(mv[1],mv[0])-math.atan2(rv[1],rv[0])
    if dir_sec is None:
        dx,dy=(-mv[0],-mv[1]) if mv[2]>6 else (-1,-0.5)
    else: dx,dy=dir_sec
    L=math.hypot(dx,dy); dx,dy=dx/L,dy/L
    rM=URBES[main][2]; rS=URBES[sec][2]
    # Los centros de las piezas no cambian: solo crece el radio de recorte.
    piezas=[(main,cx,cy,rM,AMPLIO[main]),(sec,cx+dx*(rM*0.85+rS*0.8),cy+dy*(rM*0.85+rS*0.8),rS,AMPLIO[sec])]
    ct,st=math.cos(th),math.sin(th)
    rng=np.random.default_rng(sum(map(ord,cid)))
    nucleos=[]; anillos=[]
    for k,ox,oy,r,R in piezas:
        f=rng.uniform(0,6.3,5)
        nucleos.append(Polygon([(ox+r*(1+0.12*math.sin(3*a+f[0])+0.07*math.sin(7*a+f[1]))*math.cos(a),
                                 oy+r*(1+0.12*math.sin(3*a+f[0])+0.07*math.sin(7*a+f[1]))*math.sin(a)) for a in np.linspace(0,2*np.pi,90)]))
        # borde exterior irregular: las afueras crecen más a lo largo de unos ejes que de otros
        rr=lambda a: max(r*1.15,R*(0.8+0.16*math.sin(2*a+f[2])+0.1*math.sin(5*a+f[3])+0.05*math.sin(11*a+f[4])))
        anillos.append(Polygon([(ox+rr(a)*math.cos(a),oy+rr(a)*math.sin(a)) for a in np.linspace(0,2*np.pi,160)]))
    Rmax=max(math.hypot(o[1]-cx,o[2]-cy)+o[4]*1.2 for o in piezas)
    tierra=tierra_poligono(cx,cy,Rmax+1)
    def dueno(xs,ys):
        xs=np.asarray(xs,float); ys=np.asarray(ys,float)
        d=np.full(xs.shape,-1)
        en=[shapely.contains_xy(a,xs,ys) for a in anillos]
        rel=[np.hypot(xs-o[1],ys-o[2])/o[4] for o in piezas]
        mejor=np.where(rel[1]<rel[0],1,0)
        d=np.where(en[0]|en[1],np.where(en[0]&en[1],mejor,np.where(en[0],0,1)),-1)
        n0=shapely.contains_xy(nucleos[0],xs,ys); n1=shapely.contains_xy(nucleos[1],xs,ys)
        d=np.where(n0,0,d); d=np.where(n1,1,d)  # el núcleo secundario manda sobre el principal
        return d,n0|n1
    calles={k:[] for k in CALLES}; vias={k:[] for k in MAYORES}
    zonas={'residencial':[],'industrial':[],'comercial':[]}
    agua=[]; verdes=[]; plazas=[]; lugares=[]
    for i,(k,ox,oy,r,R) in enumerate(piezas):
        lon,lat,_=URBES[k]; P=proy(lon,lat)
        def T(x,y,z=None):
            x=np.asarray(x); y=np.asarray(y)
            return ox+x*ct-y*st, oy+x*st+y*ct
        def local(g): return transform(T,transform(P,g))  # noqa
        # barrios reales del anillo: donde haya calles de barrio
        res=[local(wkb.loads(w['geometry'])) for w in tabla_extra('land_use',k,'amplio') if (w['subtype'],w['class'])==('residential','residential')]
        barrios=unary_union([g.buffer(0.12) for g in res if g.geom_type in ('Polygon','MultiPolygon')]) if res else Polygon()
        # y donde las calles son densas (pueblos y urbanizaciones sin uso del suelo cartografiado)
        segs=[]
        for s_ in tabla_extra('segment',k,'todas'):
            if s_['class'] in MENORES or s_['class'] in MAYORES:
                g=local(wkb.loads(s_['geometry']))
                if g.geom_type=='LineString': segs.append((s_,g))
        GD=0.25; x0b,y0b=ox-R*1.3,oy-R*1.3; nb=int(R*2.6/GD)+1
        dens=np.zeros((nb,nb))
        for s_,g in segs:
            if s_['class'] not in MENORES: continue
            c=np.asarray(g.coords); m=(c[1:]+c[:-1])/2; w=np.hypot(*(c[1:]-c[:-1]).T)
            ix=((m[:,0]-x0b)/GD).astype(int); iy=((m[:,1]-y0b)/GD).astype(int)
            ok=(ix>=0)&(ix<nb)&(iy>=0)&(iy<nb)
            np.add.at(dens,(iy[ok],ix[ok]),w[ok])
        denso=ndi.binary_fill_holes(ndi.binary_dilation(ndi.binary_closing(dens>0.45,iterations=1),iterations=1))
        def en_barrio(xs,ys):
            ix=((np.asarray(xs)-x0b)/GD).astype(int); iy=((np.asarray(ys)-y0b)/GD).astype(int)
            ok=(ix>=0)&(ix<nb)&(iy>=0)&(iy<nb)
            out=np.zeros(len(ix),bool); out[ok]=denso[iy[ok],ix[ok]]
            return out|shapely.contains_xy(barrios,xs,ys)
        def anadir(dest,clase,g,tol):
            g=g.simplify(tol)
            pts=np.asarray(g.coords)
            ok=tierra_v(pts[:,0],pts[:,1])
            d,_=dueno(pts[:,0],pts[:,1])
            ok&=(d==i)
            for _,t in tramos([tuple(p) for p in pts],[True if o else None for o in ok]):
                dest[clase].append(enc_linea(t,cx,cy))
        # 1) núcleo: todas las calles (incluidas peatonales)
        nuc=nucleos[i]
        for s in tabla('segment',k):
            if s['class'] not in calles: continue
            g=local(wkb.loads(s['geometry']))
            if not g.intersects(nuc): continue
            g=g.intersection(nuc)
            for l in getattr(g,'geoms',[g]):
                if l.geom_type=='LineString' and l.length>=0.005: anadir(calles,s['class'],l,0.004)
        # 2) afueras: vías principales hasta el borde; calles de barrio solo en los barrios
        afuera=anillos[i].difference(nuc)
        for s,g in segs:
            cl=s['class']
            if not g.intersects(afuera): continue
            g=g.intersection(afuera)
            for l in getattr(g,'geoms',[g]):
                if l.geom_type!='LineString' or l.length<0.02: continue
                if cl in MAYORES:
                    pts=np.asarray(l.simplify(0.008).coords)
                    enb=en_barrio(pts[:,0],pts[:,1])
                    for e,t in tramos([tuple(p) for p in pts],['c' if b else 'v' for b in enb]):
                        anadir(calles if e=='c' else vias,cl,LineString(t),0.008)
                else:
                    pts=np.asarray(l.simplify(0.008).coords)
                    enb=en_barrio(pts[:,0],pts[:,1])
                    for _,t in tramos([tuple(p) for p in pts],[True if b else None for b in enb]):
                        if LineString(t).length>=0.03: anadir(calles,cl,LineString(t),0.008)
        # 3) zonas de uso del suelo (residencial, industrial, comercial)
        zona_i=anillos[i].intersection(tierra)
        for w in tabla_extra('land_use',k,'amplio'):
            z=ZONA_DE.get((w['subtype'],w['class']))
            if not z: continue
            g=local(wkb.loads(w['geometry']))
            if g.geom_type not in ('Polygon','MultiPolygon') or g.area<0.003: continue
            if not g.intersects(zona_i): continue
            g=g.intersection(zona_i).simplify(0.01)
            for q in getattr(g,'geoms',[g]):
                if q.geom_type!='Polygon' or q.area<0.003: continue
                c=q.representative_point()
                if dueno([c.x],[c.y])[0][0]!=i: continue
                zonas[z].append(enc_linea(list(q.exterior.coords),cx,cy))
        # 4) agua, parques y plazas del núcleo
        def poligonos(filas,cond,dest,minarea):
            for w in filas:
                if not cond(w): continue
                g=wkb.loads(w['geometry'])
                if g.geom_type not in ('Polygon','MultiPolygon'): continue
                g=local(g)
                if not g.intersects(nuc): continue
                g=g.intersection(nuc).intersection(tierra)
                if g.is_empty or g.area<minarea: continue
                g=g.simplify(0.006)
                for q in getattr(g,'geoms',[g]):
                    if q.geom_type!='Polygon' or q.area<minarea: continue
                    c=q.representative_point()
                    if dueno([c.x],[c.y])[0][0]!=i: continue
                    dest.append(enc_linea(list(q.exterior.coords),cx,cy))
        poligonos(tabla('water',k),lambda w: w['subtype'] in ('river','water','canal','reservoir','lake') and w['class'] not in ('wastewater','swimming_pool'),agua,0.002)
        poligonos(tabla('land_use',k),lambda w:(w['subtype'],w['class']) in {('park','park'),('managed','grass'),('recreation','pitch'),('golf','fairway'),('cemetery','grave_yard'),('cemetery','cemetery'),('horticulture','garden')} ,verdes,0.004)
        poligonos(tabla('land_use',k),lambda w:(w['subtype'],w['class']) in {('pedestrian','plaza'),('pedestrian','pedestrian')},plazas,0.0015)
        for (kk,lo,la,nombre,tipo) in sitios:
            if kk!=k: continue
            x,y=P(lo,la); X,Y=T(x,y)
            lugares.append(dict(name=nombre,kind=tipo,y=round(float(Y),3),x=round(float(X),3)))
    n=sum(len(v) for v in calles.values())
    return dict(id=cid,centro=[cy,cx],radio=round(Rmax,1),calles=calles,vias=vias,zonas=zonas,agua=agua,verdes=verdes,plazas=plazas,lugares=lugares,giro=round(math.degrees(th))),n
if __name__=='__main__':
    import os
    os.makedirs('ciudades',exist_ok=True)
    ids=sys.argv[1:] or list(CAPITALES)
    for cid in ids:
        d,n=ciudad(cid)
        s=json.dumps(d,separators=(',',':'))
        open(f'ciudades/{cid}.json','w').write(s)
        print(cid,'calles',n,'vías',sum(len(v) for v in d['vias'].values()),'zonas',{z:len(v) for z,v in d['zonas'].items()},'agua',len(d['agua']),'verdes',len(d['verdes']),'giro',d['giro'],'kB',len(s)//1024, [l['name'] for l in d['lugares']][:3])
