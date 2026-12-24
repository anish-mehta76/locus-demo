import time,pyarrow as pa,pyarrow.compute as pc
from concurrent.futures import ThreadPoolExecutor as T
from overture import *
s=FS();t0=time.time();cols=['division_id','subtype','class','country','region','is_land','names.primary','geometry','bbox.xmin','bbox.ymin']
files=[x.path for x in s.get_file_info(fs.FileSelector(BASE+'theme=divisions/type=division_area')) if x.is_file]
B=[(-125.1,24.3,-66.8,49.5),(-161,18.8,-154.7,22.4),(-180,54,-129,71.5)]
def meta(f):
    m=pq.ParquetFile(s.open_input_file(f)).metadata;ix={m.schema.column(i).path:i for i in range(len(m.schema))};o=[]
    for g in range(m.num_row_groups):
        r=m.row_group(g);st=lambda k:r.column(ix['bbox.'+k]).statistics;c=r.column(ix['country']).statistics
        if (not c or (c.min<='US'<=c.max)) and any(st('xmin').min<=b[2] and st('xmax').max>=b[0] and st('ymin').min<=b[3] and st('ymax').max>=b[1] for b in B): o.append((f,g))
    return o
with T(8) as e: G=[x for y in e.map(meta,files) for x in y]
print(len(G),'groups',flush=True)
def get(a):
    for k in range(4):
        try:
            t=pq.ParquetFile(s.open_input_file(a[0])).read_row_group(a[1],columns=cols,use_threads=False).flatten();break
        except Exception as x: err=x;time.sleep(1)
    else: raise err
    return t.filter(pc.and_(pc.equal(t['country'],'US'),pc.is_in(t['subtype'],pa.array(['locality','neighborhood','macrohood']))))
with T(16) as e: t=pa.concat_tables(list(e.map(get,G)),promote_options='permissive')
pq.write_table(t,'raw/area.parquet');print(t.num_rows,time.time()-t0,t.schema.names)
