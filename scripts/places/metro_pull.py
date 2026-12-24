"""Downloads everything metro.py needs into ./raw, all free and without a key. Run from an empty folder, one line each
(they can run side by side; places takes about ten minutes):
  python metro_pull.py places | towns | wikidata | openstreetmap | counties
On a Mac, python.org's Python may need SSL_CERT_FILE=/etc/ssl/cert.pem."""
import json, os, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor as T
AGENT = {'User-Agent': 'city-guide-data-build/1.0'}
os.makedirs('raw', exist_ok=True)

def overture(kind):
    import pyarrow as pa, pyarrow.compute as pc, pyarrow.parquet as pq, pyarrow.fs as fs
    s = fs.S3FileSystem(anonymous=True, region='us-west-2'); BASE = 'overturemaps-us-west-2/release/2026-12-16.0/'
    s=fs.S3FileSystem(anonymous=True,region='us-west-2');BASE='overturemaps-us-west-2/release/2026-12-16.0/'
    B=(-74.30,40.47,-71.80,41.40);t0=time.time()
    P={'pl':('theme=places/type=place',['id','names','taxonomy','basic_category','confidence','bbox','websites','socials','brand','operating_status','addresses']),
    'div':('theme=divisions/type=division',['id','country','subtype','class','names','region','population','bbox','hierarchies','wikidata']),
    'area':('theme=divisions/type=division_area',['division_id','subtype','class','country','region','is_land','names','geometry','bbox'])}[kind]
    files=[x.path for x in s.get_file_info(fs.FileSelector(BASE+P[0])) if x.is_file]
    def meta(f):
        m=pq.ParquetFile(s.open_input_file(f)).metadata;ix={m.schema.column(i).path:i for i in range(len(m.schema))};o=[]
        for g in range(m.num_row_groups):
            r=m.row_group(g);st=lambda k:r.column(ix['bbox.'+k]).statistics
            if st('xmin').min<=B[2] and st('xmax').max>=B[0] and st('ymin').min<=B[3] and st('ymax').max>=B[1]:o.append((f,g))
        return o
    with T(24) as e:G=[x for y in e.map(meta,files) for x in y]
    print(kind,len(files),'files',len(G),'groups',round(time.time()-t0),flush=True)
    def get(a):
        for k in range(4):
            try:t=pq.ParquetFile(s.open_input_file(a[0])).read_row_group(a[1],columns=P[1],use_threads=False);break
            except Exception as x:err=x;time.sleep(1)
        else:raise err
        b=t['bbox'].combine_chunks();x=b.field('xmin');y=b.field('ymin');X=b.field('xmax');Y=b.field('ymax')
        return t.filter(pc.and_(pc.and_(pc.greater_equal(X,B[0]),pc.less_equal(x,B[2])),pc.and_(pc.greater_equal(Y,B[1]),pc.less_equal(y,B[3]))))
    with T(12) as e:t=pa.concat_tables(list(e.map(get,G)),promote_options='permissive')
    pq.write_table(t,f'raw/{kind}.parquet');print(kind,t.num_rows,round(time.time()-t0),flush=True)

def wikidata():
    def q(s):
        for k in range(5):
            try:
                r=urllib.request.Request('https://query.wikidata.org/sparql',data=urllib.parse.urlencode({'query':s}).encode(),headers={'Accept':'application/json',**AGENT})
                return json.load(urllib.request.urlopen(r,timeout=70))['results']['bindings']
            except Exception as e: err=e;time.sleep(4+6*k)
        print('FAILED',err,file=sys.stderr);raise err
    Q='''SELECT ?i ?iLabel ?c ?n (GROUP_CONCAT(DISTINCT ?t;separator="|") AS ?ty) (SAMPLE(?e) AS ?end) (SAMPLE(?w) AS ?web) (SAMPLE(?a) AS ?addr) (SAMPLE(?en) AS ?wiki) WHERE {
    SERVICE wikibase:box {?i wdt:P625 ?c. bd:serviceParam wikibase:cornerSouthWest "Point(%f %f)"^^geo:wktLiteral. bd:serviceParam wikibase:cornerNorthEast "Point(%f %f)"^^geo:wktLiteral.}
    ?i wikibase:sitelinks ?n. FILTER(?n>=1) ?en schema:about ?i; schema:isPartOf <https://en.wikipedia.org/>.
    ?i wdt:P31 ?t. OPTIONAL{?i wdt:P576|wdt:P3999|wdt:P582 ?e} OPTIONAL{?i wdt:P856 ?w} OPTIONAL{?i wdt:P6375 ?a}
    SERVICE wikibase:label {bd:serviceParam wikibase:language "en".}} GROUP BY ?i ?iLabel ?c ?n'''
    B=[(-74.06,40.69,-73.985,40.745),(-73.985,40.69,-73.90,40.745),(-74.06,40.745,-73.965,40.83),(-73.965,40.745,-73.87,40.83),(-74.27,40.48,-74.04,40.66),(-74.04,40.54,-73.70,40.69),(-73.90,40.69,-73.70,40.745),(-73.87,40.745,-73.70,40.90),(-73.99,40.83,-73.87,40.95),(-73.99,40.95,-73.45,41.38),(-73.87,40.90,-73.45,40.95),(-73.70,40.56,-73.30,40.95),(-73.30,40.58,-72.60,41.02),(-72.60,40.75,-71.83,41.32)]
    with T(4) as e: R=list(e.map(lambda b:q(Q%b),B))
    rows={}
    for r in R:
        for x in r:
            g=lambda k:x.get(k,{}).get('value')
            rows[g('i').split('/')[-1]]=dict(n=g('iLabel'),c=g('c'),s=int(g('n')),t=[z.split('/')[-1] for z in g('ty').split('|')],end=g('end'),web=g('web'),addr=g('addr'),wiki=urllib.parse.unquote(g('wiki').split('/wiki/')[1]))
    ts=sorted({t for r in rows.values() for t in r['t']});L={}
    def lab(c): return q('SELECT ?t ?tLabel WHERE {VALUES ?t {%s} SERVICE wikibase:label {bd:serviceParam wikibase:language "en".}}'%' '.join('wd:'+x for x in c))
    with T(4) as e:
        for r in e.map(lab,[ts[i:i+300] for i in range(0,len(ts),300)]):
            for x in r:L[x['t']['value'].split('/')[-1]]=x['tLabel']['value']
    for r in rows.values(): r['t']=[L.get(t,t) for t in r['t']]
    json.dump(rows,open('raw/wd.json','w'));print([len(r) for r in R],len(rows),len(ts))

def openstreetmap():
    S={'nyc_w':(40.49,-74.26,40.70,-73.95),'nyc_m':(40.70,-74.03,40.88,-73.93),'nyc_e':(40.53,-73.95,40.92,-73.70),'wch':(40.88,-73.98,41.37,-73.48),'nas':(40.53,-73.70,40.92,-73.42),'suf':(40.60,-73.42,41.17,-71.83)}
    Q='''[out:json][timeout:120][bbox:%s];(
    nwr["amenity"~"^(restaurant|cafe|bar|pub|ice_cream|cinema|theatre|arts_centre|nightclub|marketplace|food_court|biergarten|music_venue)$"]["name"];
    nwr["tourism"~"^(museum|gallery|attraction|zoo|aquarium|viewpoint|theme_park)$"]["name"];
    nwr["shop"~"^(books|bakery|pastry|chocolate|music|antiques|second_hand|mall|department_store|confectionery|deli|cheese)$"]["name"];
    nwr["leisure"~"^(park|garden|nature_reserve|beach_resort|marina)$"]["name"];nwr["natural"="beach"]["name"];nwr["historic"]["name"]["historic"!~"district"];nwr["craft"~"^(brewery|winery|distillery)$"]["name"];
    );out tags center;'''
    def go(a):
        k,b=a
        for n in range(5):
            for u in ('https://overpass-api.de/api/interpreter',):
                try:
                    r=urllib.request.Request(u,data=urllib.parse.urlencode({'data':Q%','.join(map(str,b))}).encode(),headers=AGENT)
                    d=json.load(urllib.request.urlopen(r,timeout=130))['elements'];json.dump(d,open(f'raw/osm_{k}.json','w'));print(k,len(d),flush=True);return
                except Exception as e: print(k,'retry',e,flush=True);time.sleep(6*(n+1))
    with T(2) as e:list(e.map(go,S.items()))

def counties():
    r = urllib.request.Request('https://cdn.jsdelivr.net/npm/us-atlas@3/counties-10m.json', headers=AGENT)
    open('raw/counties.json', 'wb').write(urllib.request.urlopen(r, timeout=60).read())

{'places': lambda: overture('pl'), 'towns': lambda: overture('div'), 'wikidata': wikidata, 'openstreetmap': openstreetmap, 'counties': counties}[sys.argv[1]]()
