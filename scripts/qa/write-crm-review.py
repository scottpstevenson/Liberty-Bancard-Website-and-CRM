"""Serialize individually adjudicated review evidence; never infer verdicts from source tokens."""
import csv
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'docs/crm-completion/qa'
SHA = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip()
local = json.loads((OUT/'runtime-results.json').read_text())
assert local['sha'] == SHA, 'Rerun independent acceptance at current source first'
assert all(r['verdict'] == 'PASS' for r in local['results']), 'Inspect failures before adjudicating'
adjudications = json.loads((OUT/'adjudication.json').read_text())
rows = []
for filename, key in [('findings.csv', 'ID'), ('acceptance.csv', 'Case')]:
    with (ROOT/'docs/crm-completion'/filename).open() as source:
        for item in csv.DictReader(source):
            ident = item[key]
            review = adjudications[ident]
            status = review['local_verdict']
            assert status in ['PASS', 'PARTIAL', 'PENDING']
            rows.append(dict(ID=ident, title=item.get('Title') or item.get('Fixture'),
                verdict='LOCAL_SATISFIED_EXTERNAL_PENDING' if status == 'PASS' else 'LOCAL_GAPS' if status == 'PARTIAL' else 'LOCAL_NOT_EXECUTED',
                local_verdict=status, evidence=review['evidence'],
                remaining=review['local_remaining'], production_historical_verdict=review['production_historical_verdict'],
                production_historical_remaining=review['production_historical_remaining'],
                sha=SHA, original_criterion=item.get('Criteria') or item.get('Pass condition'),
                gap_type=review.get('gap_type','none' if status=='PASS' else 'scenario_or_coverage'),
                evidence_boundary=review.get('evidence_boundary','Independent executions: Q01-Q11/SDK/communications/operations/saved-view. Coordinator logs/captures separately inspected; see evidence-manifest.json.'),
                scoped_local_verdict=review.get('scoped_local_verdict',status),
                scope_exception=review.get('scope_exception','NONE')))
assert len(rows) == 85 and {r['ID'] for r in rows} == set(adjudications)
with (OUT/'independent-review.csv').open('w', newline='') as target:
    writer=csv.DictWriter(target, fieldnames=list(rows[0]), lineterminator='\n')
    writer.writeheader(); writer.writerows(rows)
print(json.dumps({'sha': SHA, 'IDs': len(rows), 'local': {s: sum(r['local_verdict']==s for r in rows) for s in ['PASS','PARTIAL','PENDING']}}))
