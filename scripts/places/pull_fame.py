"""Which neighborhoods are widely known: has a Wikidata entry, and how many languages name it."""
from concurrent.futures import ThreadPoolExecutor
import pyarrow as pa, pyarrow.compute as pc
from overture import *
s = FS()
def groups(path):
    p = pq.ParquetFile(s.open_input_file(path)); m = p.metadata; ix = {m.schema.column(i).path: i for i in range(len(m.schema))}['country']; out = []
    for g in range(m.num_row_groups):
        st = m.row_group(g).column(ix).statistics
        if not st or st.min <= 'US' <= st.max: out.append((path, g))
    return out
def read(a):
    t = pq.ParquetFile(s.open_input_file(a[0])).read_row_group(a[1], columns=['id', 'country', 'subtype', 'wikidata', 'names.common', 'cartography.prominence'], use_threads=False).flatten()
    t = t.filter(pc.and_(pc.equal(t['country'], 'US'), pc.is_in(t['subtype'], pa.array(['neighborhood', 'microhood', 'macrohood']))))
    langs = [len(x or []) for x in t['names.common'].to_pylist()] if 'names.common' in t.schema.names else [0] * t.num_rows
    return pa.table({'id': t['id'], 'wiki': pc.is_valid(t['wikidata']), 'langs': pa.array(langs, pa.int64()), 'prom': t['cartography.prominence']})
files = [f.path for f in s.get_file_info(fs.FileSelector(BASE + 'theme=divisions/type=division')) if f.is_file]
with ThreadPoolExecutor(16) as e:
    G = [x for y in e.map(groups, files) for x in y]; print(len(G), 'row groups', flush=True)
    pq.write_table(pa.concat_tables(list(e.map(read, G)), promote_options='permissive'), 'raw/fame.parquet')
