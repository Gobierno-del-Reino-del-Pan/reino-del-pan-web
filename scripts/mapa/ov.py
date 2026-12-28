import pyarrow.fs as fs, pyarrow.dataset as ds, pyarrow.parquet as pq, os, hashlib, json
S3=fs.S3FileSystem(anonymous=True, region='us-west-2', proxy_options=os.environ.get('HTTPS_PROXY'), tls_ca_file_path='/root/.ccr/ca-bundle.crt')
R='overturemaps-us-west-2/release/2026-12-16.0'
CACHE=os.path.join(os.path.dirname(__file__),'cache')
def query(theme, typ, bbox, columns, filt=None, tag=''):
    key=hashlib.md5(json.dumps([theme,typ,bbox,columns,str(filt),tag]).encode()).hexdigest()[:12]
    out=os.path.join(CACHE,f'{typ}-{tag}-{key}.parquet')
    if os.path.exists(out): return pq.read_table(out)
    d=ds.dataset(f'{R}/theme={theme}/type={typ}/',filesystem=S3,format='parquet')
    x0,y0,x1,y1=bbox
    f=(ds.field('bbox','xmin')<=x1)&(ds.field('bbox','xmax')>=x0)&(ds.field('bbox','ymin')<=y1)&(ds.field('bbox','ymax')>=y0)
    if filt is not None: f=f&filt
    t=d.to_table(columns=columns,filter=f)
    pq.write_table(t,out); return t
