"""The ids the app gives places and neighborhoods, worked out the same way in Python."""
import math, re, unicodedata

def hash01(s):  # same as src/data/hash.ts
    u, b, M = 2166136261, s.encode('utf-16-le'), 0xffffffff
    for i in range(0, len(b), 2): u = ((u ^ (b[i] | b[i + 1] << 8)) * 16777619) & M
    u = ((u ^ (u >> 15)) * 2246822507) & M
    u = ((u ^ (u >> 13)) * 3266489909) & M
    return (u ^ (u >> 16)) / 4294967296
def num(x): return str(int(x)) if x == int(x) else repr(x)
def base36(n):
    s = ''
    while n: s, n = '0123456789abcdefghijklmnopqrstuvwxyz'[n % 36] + s, n // 36
    return s or '0'
def pid(c, p): return f'{c}~{base36(math.floor(hash01(p[0] + num(p[2]) + num(p[3])) * 36 ** 6))}'
def slug(s):
    s = re.sub(r'[\u0300-\u036f’\']', '', unicodedata.normalize('NFD', s.lower()))
    return re.sub(r'^-|-$', '', re.sub(r'[^a-z0-9]+', '-', s))
def hoods(c, f):
    taken, out = set(), []
    for h in f['h']:
        k = slug(h[0])
        if k in taken: k += '-' + slug(h[3] or 'b')
        taken.add(k); out.append((f'{c}:{k}', h[1], h[2]))
    return out
