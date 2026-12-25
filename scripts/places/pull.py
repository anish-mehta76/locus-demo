import sys,time,pyarrow as pa,pyarrow.compute as pc
from concurrent.futures import ThreadPoolExecutor as T
from overture import *
s=FS();BOX=[(-125.1,24.3,-66.8,49.5),(-161,18.8,-154.7,22.4),(-180,54,-129,71.5),(121.1,30.9,121.9,31.5)]
kind=sys.argv[1]
if len(sys.argv)>2: import json;BOX=[tuple(b) for b in json.load(open(sys.argv[2]))]  # only these places
if kind=='div':
    F=[BASE+'theme=divisions/type=division'];cols=['id','country','subtype','class','names.primary','region','population','bbox.xmin','bbox.ymin','parent_division_id','hierarchies']
else:
    F=[BASE+'theme=places/type=place'];cols=['names.primary','taxonomy.primary','basic_category','id','confidence','bbox.xmin','bbox.ymin','websites','socials','brand.names.primary','operating_status','addresses.list.element.freeform','addresses.list.element.country']
files=[x.path for d in F for x in s.get_file_info(fs.FileSelector(d)) if x.is_file]
def meta(f):
    p=pq.ParquetFile(s.open_input_file(f));m=p.metadata;out=[]
    ix={m.schema.column(i).path:i for i in range(len(m.schema))}
    if f==files[0]: print([k for k in ix if any(k.startswith(c.split('.')[0]) for c in cols)][:60],flush=True)
    x0,y0,x1,y1=(ix['bbox.'+k] for k in('xmin','ymin','xmax','ymax'))
    for g in range(m.num_row_groups):
        r=m.row_group(g);a=r.column(x0).statistics;b=r.column(y0).statistics;c=r.column(x1).statistics;d=r.column(y1).statistics
        if any(a.min<=B[2] and c.max>=B[0] and b.min<=B[3] and d.max>=B[1] for B in BOX): out.append((f,g))
    return out
t0=time.time()
with T(16) as ex: G=[x for y in ex.map(meta,files) for x in y]
print(len(G),'groups',time.time()-t0,flush=True)
def get(a):
    f,g=a
    for k in range(4):
        try:
            t=pq.ParquetFile(s.open_input_file(f)).read_row_group(g,columns=cols,use_threads=False);break
        except Exception as e: err=e;time.sleep(1+k)
    else: raise err
    t=t.flatten().flatten().flatten()
    x=t['bbox.xmin'];y=t['bbox.ymin'];m=None
    for B in BOX:
        q=pc.and_(pc.and_(pc.greater_equal(x,B[0]),pc.less_equal(x,B[2])),pc.and_(pc.greater_equal(y,B[1]),pc.less_equal(y,B[3])))
        m=q if m is None else pc.or_(m,q)
    if kind=='pl':
        m=pc.and_(m,pc.greater_equal(t['confidence'],0.75));bad=pc.match_substring_regex(pc.fill_null(t['basic_category'],'zz'),'service|professional|^zz$|doctor|dental|health|repair|real_estate|automotive|school|bank|church|place_of_worship|beauty|salon|contractor|lawyer|insurance');m=pc.and_(m,pc.invert(bad))
    return t.filter(m)
n=0;out=[]
with T(40) as ex:
    for t in ex.map(get,G):
        out.append(t);n+=1
        if n%100==0: print(n,round(time.time()-t0),flush=True)
t=pa.concat_tables(out,promote_options='permissive');pq.write_table(t,f'raw/{kind}.parquet');print(t.num_rows,t.schema.names,time.time()-t0)
