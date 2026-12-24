"""Reads the common shapes of OpenStreetMap's opening_hours. Anything it isn't sure about returns None."""
import re
from collections import Counter
DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
def days(s):
    out = []
    for part in s.split(','):
        a, _, b = part.strip().partition('-')
        if a not in DAYS or b and b not in DAYS: return None
        i, j = DAYS.index(a), DAYS.index(b or a); out += [(i + k) % 7 for k in range((j - i) % 7 + 1)]
    return out
def parse(s):
    """[opens, closes, [closed weekdays, Sunday = 0]] in minutes. The app keeps one opening time, so days that differ use the
    latest opening and the earliest closing of the week: a plan built on it never arrives at a locked door."""
    if not isinstance(s, str): return None
    s = s.strip().rstrip(';')
    if s == '24/7': return [0, 1440, []]
    week = {}
    for rule in re.split(r';\s*', s):
        rule = re.sub(r'\bPH\b.*$', '', rule).strip().rstrip(',').strip()
        if not rule: continue
        m = re.fullmatch(r'((?:(?:Su|Mo|Tu|We|Th|Fr|Sa)[-, ]*)+)?\s*(off|closed|\d{1,2}:\d\d\s*-\s*\d{1,2}:\d\d(?:\s*,\s*\d{1,2}:\d\d\s*-\s*\d{1,2}:\d\d)*)', rule)
        if not m: return None
        ds = days(m[1].replace(' ', '').rstrip(',')) if m[1] else list(range(7))
        if ds is None: return None
        if m[2] in ('off', 'closed'):
            for d in ds: week.pop(d, None)
            continue
        spans = [[int(h) * 60 + int(n) for h, n in re.findall(r'(\d{1,2}):(\d\d)', x)] for x in m[2].split(',')]
        spans = [[a, b if b > a else b + 1440] for a, b in spans]
        if spans[0][1] > 1440 + 360 and spans[0] != [0, 1440]: return None  # nobody closes in the afternoon of the next day: a typo
        if len(spans) > 1: return None  # shut in the middle of the day: too much for one opening time
        for d in ds: week[d] = spans[0]
    if not week: return None
    a, b = max(v[0] for v in week.values()), min(v[1] for v in week.values())
    if b - a < 180:  # one odd day would squeeze the week to nothing, so go by the usual day and drop the odd ones
        (a, b), n = Counter(map(tuple, week.values())).most_common(1)[0]
        week = {d: v for d, v in week.items() if v[0] <= a and v[1] >= b}
        if b - a < 60: return None
    return [a, b, sorted(set(range(7)) - set(week))]
