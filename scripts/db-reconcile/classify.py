"""Compare a supplied production census to final-state contracts, never write Drizzle."""
import collections, hashlib, json, pathlib, sys
here=pathlib.Path(__file__).parent
data=pathlib.Path(sys.argv[1])
audit=json.loads((here/'history/manifest.json').read_text())
contracts=json.loads((here/'history/contracts.json').read_text())
def load(name):
 p=data/(name+'_a.json')
 assert hashlib.sha256(p.read_bytes()).hexdigest()==audit['input_sha256'][p.name], name
 return json.loads(p.read_text())
def signature(r):
 return json.dumps(r,sort_keys=True)
actual={k:{signature(r) for r in load(k)} for k in {c['kind'] for c in contracts}}
ledger=sorted(str(r['n'])+'/'+r['h'] for r in load('journal'))
rows=[]
for entry in audit['entries']:
 tag=entry['tag']
 relevant=[c for c in contracts if c['tag']==tag]
 missing=[c['kind']+':'+c['key'] for c in relevant if signature(c['expected']) not in actual[c['kind']]]
 status=('catalog_difference' if missing else 'no_final_contract' if not relevant else 'data_review' if entry['data_effects'] else 'catalog_match')
 rows.append(dict(tag=tag,pair=str(entry['when'])+'/'+entry['sha256'],status=status,checks=len(relevant),differences=missing,data_review=bool(entry['data_effects'])))
assert len(rows)==len(set(r['pair'] for r in rows))==165
assert not set(ledger).intersection(r['pair'] for r in rows)
print(collections.Counter(r['status'] for r in rows))
print('Data review:',sum(r['data_review'] for r in rows))
print('No contract:',[r['tag'] for r in rows if not r['checks']])
print('Differences:',[r['tag'] for r in rows if r['differences']])
(here/'census.json').write_text(json.dumps(dict(ledger=hashlib.sha256(json.dumps(ledger,separators=(',',':')).encode()).hexdigest(),records=rows),indent=2)+'\n')
