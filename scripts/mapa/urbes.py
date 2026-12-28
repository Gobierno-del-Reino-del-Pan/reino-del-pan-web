import math, pyarrow.dataset as ds
from ov import query
URBES={
 'madrid':(-3.7038,40.4168,5.5),'sevilla':(-5.9930,37.3891,3),
 'barcelona':(2.1700,41.3870,5.5),'tarragona':(1.2490,41.1170,2.5),
 'burdeos':(-0.5750,44.8400,5),'bayona':(-1.4750,43.4930,2.5),
 'nuevayork':(-73.9855,40.7580,5.5),'salamanca':(-5.6635,40.9650,2.5),
 'sapporo':(141.3545,43.0618,5),'tokio':(139.7670,35.6812,3.5),
 'buenosaires':(-58.3816,-34.6037,5.5),'ushuaia':(-68.3030,-54.8019,2.5),
}
def bbox(lon,lat,r):
    dy=r/111.0; dx=r/(111.0*math.cos(math.radians(lat)))
    return [lon-dx,lat-dy,lon+dx,lat+dy]
if __name__=='__main__':
    import time
    for k,(lon,lat,r) in URBES.items():
        t=time.time(); b=bbox(lon,lat,r*1.05)
        s=query('transportation','segment',b,['id','geometry','class','subtype','names'],ds.field('subtype')=='road',k)
        w=query('base','water',b,['id','geometry','class','subtype','names'],None,k)
        u=query('base','land_use',b,['id','geometry','class','subtype','names'],None,k)
        l=query('base','land',b,['id','geometry','class','subtype'],None,k)
        print(k,s.num_rows,w.num_rows,u.num_rows,l.num_rows,round(time.time()-t))
