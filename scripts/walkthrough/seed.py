# Turns the demo rows in db/05-demo-reset.sql into JSON for the recording mock.
# Usage: python3 scripts/walkthrough/seed.py > <out>/seed.json
# Read-only: it only reads the SQL file. The sign-up spread is reproduced with a
# deterministic hash, so counts are close to, not identical to, the live demo.
import json, re, sys, hashlib, datetime, pathlib

sql = (pathlib.Path(__file__).resolve().parents[2] / 'db' / '05-demo-reset.sql').read_text()
body = sql[sql.index('create or replace function private.reset_demo()'):sql.index('end $$;')]
body = re.sub(r'^\s*--.*$', '', body, flags=re.M)
CONST = {'acct': 'acct-demo', 'ev': 'ev-acct-demo'}
NOW = datetime.datetime.now(datetime.timezone.utc)

def tokens(s):
    i, n = 0, len(s)
    while i < n:
        c = s[i]
        if c.isspace() or c == ',': i += 1; continue
        if c in '()': yield c; i += 1; continue
        if c == "'":
            j = i + 1; out = []
            while True:
                if s[j] == "'" and s[j+1:j+2] == "'": out.append("'"); j += 2
                elif s[j] == "'": break
                else: out.append(s[j]); j += 1
            yield ('str', ''.join(out)); i = j + 1; continue
        m = re.match(r"now\(\)\s*-\s*interval\s*'([^']*)'", s[i:])
        if m:
            num, unit = m.group(1).split(); unit = unit.rstrip('s')
            d = NOW - datetime.timedelta(**{unit + 's': int(num)})
            yield ('val', d.isoformat()); i += m.end(); continue
        m = re.match(r'[A-Za-z_]\w*|-?\d+(\.\d+)?', s[i:])
        w = m.group(0); i += m.end()
        if w == 'null': yield ('val', None)
        elif w in ('true', 'false'): yield ('val', w == 'true')
        elif w in CONST: yield ('val', CONST[w])
        elif re.match(r'-?\d', w): yield ('val', float(w) if '.' in w else int(w))
        else: yield ('word', w)

def conv(col, v):
    if isinstance(v, str) and col in ('ticket_types', 'tracks'): return json.loads(v)
    if isinstance(v, str) and col.endswith('_ids'): return [x for x in v.strip('{}').split(',') if x]
    return v

tables = {}
for m in re.finditer(r'insert into public\.(\w+)\s*\(([^)]*)\)\s*values\s*(.*?);', body, flags=re.S):
    table, cols, vals = m.group(1), [c.strip() for c in m.group(2).split(',')], m.group(3)
    rows, cur = [], None
    for t in tokens(vals):
        if t == '(': cur = []
        elif t == ')': rows.append({c: conv(c, v) for c, v in zip(cols, cur)}); cur = None
        elif cur is not None and isinstance(t, tuple): cur.append(t[1])
        elif t == ('word', 'on'): break
    tables.setdefault(table, []).extend(rows)

# Sign-up spread: about a third of non-break sessions per attendee, except the demo attendee.
sess = tables['sessions']; att = tables['attendees']
spread = [{'attendee_id': a['id'], 'session_id': s['id'], 'account_id': 'acct-demo'}
          for a in att for s in sess if s['type'] != 'break' and a['id'] != 'a6'
          and int(hashlib.md5(f"{a['id']}:{s['id']}".encode()).hexdigest(), 16) % 100 < 34]
seen = {(r['attendee_id'], r['session_id']) for r in spread}
tables['session_signups'] = spread + [r for r in tables['session_signups'] if (r['attendee_id'], r['session_id']) not in seen]
count = lambda sid: sum(1 for r in tables['session_signups'] if r['session_id'] == sid)
for s in sess:
    s['capacity'] = count('ss3') if s['id'] == 'ss3' else count(s['id']) + 2 if s['id'] in ('ss7', 'ss14') else 40 if s['id'] == 'ss19' else 0
    s['photo'] = None
for i, r in enumerate(tables['session_types']): r['id'] = f'st{i+1}'
for r in tables['speakers']: r.setdefault('photo', None); r.setdefault('social', {})
for r in tables['agenda_settings']: r.update({'colors': None, 'layout': None, 'features': None})
for r in tables['events']: r['version'] = 1
json.dump(tables, sys.stdout)
