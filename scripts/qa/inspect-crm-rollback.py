"""Read supplied rollback artifacts only. Never connect to a DB or mutate originals."""
import json
import re
import subprocess
import argparse
from pathlib import Path

root=Path(__file__).resolve().parents[2]
# Keep historical evidence reproducible and review later supplied artifacts separately.
parser=argparse.ArgumentParser()
parser.add_argument('--revision',default='f075f01')
parser.add_argument('--output',default='docs/crm-completion/qa/critical/rollback-review.json')
parser.add_argument('--evidence',type=Path,required=True,help='Directory containing the supplied before/after and rollback artifacts')
args=parser.parse_args()
evidence=args.evidence.resolve()
pre=(evidence/'pre').read_bytes()
post=(evidence/'post').read_bytes()
log=(evidence/'revert-log').read_text()
sql=(evidence/'revert.sql').read_text()

source_revision=args.revision
read_source=lambda path:subprocess.check_output(['git','show',f'{source_revision}:{path}'],cwd=root,text=True)
entries=json.loads(read_source('migrations/meta/_journal.json'))['entries']
coverage=[]
for entry in entries:
    tag=entry['tag']
    if int(tag.split('_')[0]) < 412:
        continue
    source=read_source(f'migrations/{tag}.sql')
    # Supplied script concatenates migration sources, removing Drizzle breakpoints.
    normalize=lambda s:re.sub(r'\s+', ' ', s.replace('--> statement-breakpoint','')).strip()
    coverage.append({'migration':tag,'source_body_present':normalize(source) in normalize(sql)})
summary={
    'qa_sha':subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip(),
    'application_candidate':source_revision,
    'migration_source_revision':source_revision,
    'read_only_sources':[str(evidence/n) for n in ['pre','post','revert-log','revert.sql']],
    'pre_bytes':len(pre),'post_bytes':len(post),'pre_post_byte_identical':pre==post,
    'log_begins_transaction':log.splitlines()[0]=='BEGIN',
    'log_finishes_rollback':log.splitlines()[-1]=='ROLLBACK',
    'log_error_lines':[line for line in log.splitlines() if re.search(r'ERROR|FATAL|PANIC',line)],
    'copy_data_sections':len(re.findall(rb'^COPY ',pre,re.M)),
    'migration_coverage':coverage,
    'proven':'Supplied pre/post dump bytes are identical after a logged explicit precommit transaction rollback of the included DDL.',
    'not_proven':'No post-commit rollback, production cutover, retained data ID/balance/history equality, interrupted backfill recovery, later-edit preservation or deployed native-object reconciliation follows from this schema-only evidence.',
}
assert summary['pre_post_byte_identical']
assert summary['log_begins_transaction'] and summary['log_finishes_rollback']
assert not summary['log_error_lines']
assert coverage and all(item['source_body_present'] for item in coverage)
out=root/args.output
out.parent.mkdir(parents=True,exist_ok=True)
out.write_text(json.dumps(summary,indent=2)+'\n')
print(json.dumps({k:v for k,v in summary.items() if k not in ['migration_coverage','read_only_sources']}))
print('Migration source bodies present:',sum(item['source_body_present'] for item in coverage),'of',len(coverage))
