#!/usr/bin/env python3
"""Rebuild offline evidence from the supplied read-only census; never connects to a DB."""
import argparse, collections, hashlib, json, pathlib, re, subprocess
OUT=pathlib.Path(__file__).resolve().parent
ROOT=OUT.parents[2]
def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def q(s): return "'"+str(s).replace("'","''")+"'"
def tokens(s):
    # Preserve strings and dollar bodies as single tokens; remove SQL comments.
    pat=r"--[^\n]*|/\*[\s\S]*?\*/|\$(?:[A-Za-z_][A-Za-z_0-9]*)?\$|'(?:''|[^'])*'|\"(?:\"\"|[^\"])*\"|;|[^\-$'/;\"]+|."
    out=[]; it=iter(re.finditer(pat,s))
    for m in it:
        t=m.group()
        if t.startswith('--') or t.startswith('/*'): out.append(' ');continue
        if t.startswith('$'):
            end=s.find(t,m.end())
            if end<0: raise ValueError('Unclosed dollar body')
            out.append(s[m.start():end+len(t)])
            for n in it:
                if n.start()>=end+len(t):
                    # Recurse over the remaining suffix, avoiding consuming its first token.
                    out.extend(tokens(s[n.start():])); return out
            return out
        out.append(t)
    return out
def statements(s):
    result=[];part=[]
    for t in tokens(s):
        if t==';':
            if ''.join(part).strip():result.append(''.join(part).strip())
            part=[]
        else:part.append(t)
    if ''.join(part).strip():result.append(''.join(part).strip())
    return result

def main():
    ap=argparse.ArgumentParser();ap.add_argument('--evidence-dir',type=pathlib.Path,required=True);a=ap.parse_args();base=a.evidence_dir.resolve()
    journal=json.loads((ROOT/'migrations/meta/_journal.json').read_text())['entries']; live=json.loads((base/'journal_a.json').read_text()); pairs={(r['n'],r['h']) for r in live}
    files={e['tag']:ROOT/'migrations'/f"{e['tag']}.sql" for e in journal}; expected={(e['when'],sha(files[e['tag']])) for e in journal}
    catalogs={k:json.loads((base/f'{k}_a.json').read_text()) for k in ['tables','columns','idx','cons','func','trig']}
    refs={k:json.loads((base/f'{k}_a.sql.ref').read_text()) for k in catalogs}
    entries=[]
    for e in journal:
        p=files[e['tag']];h=sha(p)
        if (e['when'],h) in pairs: continue
        ss=statements(p.read_text()); clean='\n'.join(ss); declarations=[]
        for kind,pat in [('tables',r'CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([a-z_][a-z_0-9]*)'),('idx',r'CREATE\s+(?:UNIQUE\s+)?INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+NOT\s+EXISTS\s+)?([a-z_][a-z_0-9]*)'),('func',r'CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+([a-z_][a-z_0-9]*)'),('trig',r'CREATE\s+(?:CONSTRAINT\s+)?TRIGGER\s+([a-z_][a-z_0-9]*)')]:
            for name in dict.fromkeys(re.findall(pat,clean,re.I)):
                key='t' if kind=='tables' else 'n';found=[r for r in catalogs[kind] if r[key]==name];reference=[r for r in refs[kind] if r[key]==name]
                declarations.append({'kind':kind,'name':name,'production':found,'reference':reference,'assessment':'name_present_definition_not_certified' if found else 'absent_or_later_superseded'})
        effects=[]
        for i,s in enumerate(ss):
            if re.match(r'(INSERT|UPDATE|DELETE|WITH)\b',s,re.I):effects.append({'statement':i+1,'kind':'migration_time_dml','sql':s})
            elif re.match(r'DO\b',s,re.I):effects.append({'statement':i+1,'kind':'anonymous_block_review','sql':s})
            elif re.search(r'\bUSING\b',s,re.I) and re.match(r'ALTER\b',s,re.I):effects.append({'statement':i+1,'kind':'type_conversion_review','sql':s})
        entries.append({'tag':e['tag'],'idx':e['idx'],'when':e['when'],'sha256':h,'ledger':'missing_exact_pair','historical_execution':'unproven_do_not_baseline','statement_count':len(ss),'declared_object_evidence':declarations,'data_effects':effects,'data_assessment':'requires_current_read_only_checks_and_historical_evidence' if effects else 'no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate','production_data_check':'not_executed_no_production_access','source_statements':ss})
    extra=[]
    for r in live:
        if (r['n'],r['h']) in expected: continue
        matches=[{'tag':e['tag'],'when':e['when'],'sha256':sha(files[e['tag']])} for e in journal if e['when']==r['n'] or sha(files[e['tag']])==r['h']]
        extra.append({**r,'current_journal_candidates':matches,'disposition':'retain; not evidence of corruption or authority to rewrite'})
    provenance={
        '5f52ff76038f26952e8d75db4661a8ca11b78f496cf2323762362dfe5e777dbb': {
            'classification':'current_file_hash_at_nonjournal_timestamp',
            'source':'migrations/0047_contacts_opted_out_email.sql',
            'note':'Exact current bytes, different timestamp. Timestamp origin and historical execution are not proven.'},
        '7d2d6e5d69b605b2c030339a644324760d4c620eff13e9911e5ccad0584a35ab': {
            'classification':'retained_historical_file_hash',
            'source':'migrations/0024_terminal_economics.sql',
            'historical_revision':'fc76470654229bcbc3eccc026ea453a80769ef45^',
            'note':'Exact file bytes before fc764706 changed the file. Current exact pair is also retained; neither row proves seed state.'},
        'ee2713fa04b589e8b9bc2ae76abda8e49bb886dfb46da1733e287c0c379f859b': {
            'classification':'intentional_guarded_out_of_journal_migration',
            'source':'migrations/guarded/0054_sla_task_stalling_unique_index.sql',
            'note':'server/db-migrate.ts PHASE3_INDEX_WHEN explicitly records this synthetic timestamp. Outside the 478-entry journal by design.'},
        'cb33749730d9c3e7a27a56068b3568b1cfce2e5a1e313e52591a0a734071faa5': {
            'classification':'retained_historical_file_hash',
            'source':'migrations/0109_fearless_starhawk.sql',
            'historical_revision':'973d4c841c7111128f4dc9b66242029f748415b8^',
            'note':'Exact snapshot bytes before 973d4c841 changed the file. Current exact pair is also retained; no execution inference.'},
        'ae663e73ec77c491416846a3a9b5b1002a2433482eabf10dcee522b0e2a12f86': {
            'classification':'current_file_hash_at_nonjournal_timestamp',
            'source':'migrations/0091_merchant_onboarding_stages.sql',
            'note':'Exact current bytes, different timestamp. Timestamp origin and historical execution are not proven.'},
    }
    for row in extra:
        row['provenance']=provenance[row['h']]
        proof=row['provenance']
        content=(subprocess.check_output(['git','show',proof['historical_revision']+':'+proof['source']],cwd=ROOT)
                 if 'historical_revision' in proof else (ROOT/proof['source']).read_bytes())
        assert hashlib.sha256(content).hexdigest()==row['h'],proof
    inputs={p.name:sha(p) for p in [base/'journal_a.json',*[base/f'{k}_a.json' for k in catalogs],*[base/f'{k}_a.sql.ref' for k in catalogs]]}
    manifest={'source_sha':subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip(),'journal_count':len(journal),'production_log_rows':len(live),'exact_pairs':len(expected & pairs),'missing_count':len(entries),'extra_count':len(extra),'input_sha256':inputs,'entries':entries,'extra_rows':extra}
    assert (len(journal),len(live),len(expected & pairs),len(entries),len(extra))==(478,318,313,165,5)
    contracts=[]
    for entry in entries:
        source='\n'.join(entry['source_statements'])
        touched_tables={d['name'] for d in entry['declared_object_evidence'] if d['kind']=='tables'}
        altered={}
        for statement in entry['source_statements']:
            m=re.match(r'ALTER\s+TABLE\s+(?:public\.)?([a-z_][a-z_0-9]*)',statement,re.I)
            if m: altered.setdefault(m[1],[]).append(statement)
        own=[]
        # Anonymous blocks can alter existing functions without a literal CREATE.
        dynamic_functions={
            '0325':['enforce_reviewed_contact_business_link'],
            '0330':['enforce_reviewed_contact_business_link'],
            '0349':['crm_automatic_relationship_reasons'],
        }.get(entry['tag'][:4],[])
        for kind, records in refs.items():
            for record in records:
                table=record.get('t','');name=record.get('n',table)
                relevant=(kind=='tables' and table in touched_tables) or (kind in ['columns','cons'] and table in touched_tables)
                if kind in ['idx','func','trig']:
                    relevant=any(d['kind']==kind and d['name']==name for d in entry['declared_object_evidence'])
                if kind=='func' and name in dynamic_functions: relevant=True
                if entry['tag'].startswith('0353') and kind=='columns' and table=='contacts' and name in ['readiness_updated_at','last_meaningful_contact_mutation_at']: relevant=True
                if entry['tag'].startswith('0389') and kind=='cons' and table in ['discovery_schedules','discovery_lane']: relevant=True
                if kind=='columns' and table in altered:
                    relevant |= any(re.search(r'\b(?:ADD\s+(?:COLUMN\s+)?(?:IF\s+NOT\s+EXISTS\s+)?|ALTER\s+(?:COLUMN\s+)?)'+re.escape(name)+r'\b',x,re.I) for x in altered[table])
                if kind=='cons' and re.search(r'\b'+re.escape(name)+r'\b',source): relevant=True
                if relevant:
                    own.append({'tag':entry['tag'],'kind':kind,'key':table+'.'+name if kind!='tables' else table,'expected':record})
        entry['final_reference_contract_count']=len(own)
        census_counts=collections.Counter()
        census_differences=[]
        for contract in own:
            kind=contract['kind']; expected_record=contract['expected']
            key_fields=['t'] if kind=='tables' else ['t','n']
            actual_record=next((r for r in catalogs[kind] if all(r.get(k)==expected_record.get(k) for k in key_fields)),None)
            status='absent' if actual_record is None else 'exact_reference' if actual_record==expected_record else 'different_requires_review'
            census_counts[status]+=1
            if status!='exact_reference':census_differences.append({'kind':kind,'key':contract['key'],'status':status,'expected':expected_record,'production':actual_record})
        entry['supplied_production_census_contract_counts']=dict(census_counts)
        entry['supplied_production_census_contract_differences']=census_differences
        entry['aggregate_check_ids']=list(dict.fromkeys(re.findall(r"'check','("+entry['tag'][:4]+r"_[^']+)'",(OUT/'data-checks.sql').read_text())))
        entry['final_reference_contract_assessment']='Final reference shape only; strict differences require interpretation, never imply replay. Removed objects intentionally excluded.'
        contracts.extend(own)
    (OUT/'contracts.json').write_text(json.dumps(contracts,indent=2)+'\n')
    queries={k:(base/f'{k}_a.sql').read_text().split('FROM (',1)[1].rsplit(') x',1)[0] for k in catalogs}
    # Metadata SQL is SELECT-only, from the supplied census query files.
    actual='\nUNION ALL\n'.join('SELECT '+q(k)+' kind, to_jsonb(catalog_row) value FROM ('+v+') catalog_row' for k,v in queries.items())
    contract_sql="-- Final-state reference contracts, not historical execution assertions.\nWITH expected AS (SELECT * FROM jsonb_to_recordset("+q(json.dumps(contracts,indent=1))+"::jsonb) AS x(tag text,kind text,key text,expected jsonb)), actual AS ("+actual+"\n)\n"
    contract_sql+="SELECT json_build_object('check','final_reference_contract','tag',e.tag,'kind',e.kind,'key',e.key,'status',CASE WHEN a.value IS NULL THEN 'absent' WHEN a.value=e.expected THEN 'exact_reference' ELSE 'different_requires_review' END,'expected',e.expected,'actual',a.value)::text FROM expected e LEFT JOIN actual a ON a.kind=e.kind AND (CASE WHEN e.kind='tables' THEN a.value->>'t' ELSE (a.value->>'t')||'.'||(a.value->>'n') END)=e.key ORDER BY e.tag,e.kind,e.key;\n"
    (OUT/'catalog-contracts.sql').write_text(contract_sql)
    (OUT/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
    (OUT/'expected-ledger.sql').write_text('-- SELECT-only complete journal contract; included by verify.sql.\nWITH expected(tag,created_at,hash) AS (VALUES\n'+',\n'.join(f"({q(e['tag'])},{e['when']}::bigint,{q(sha(files[e['tag']]))})" for e in journal)+'''
)
SELECT json_build_object('check','journal_pair','tag',e.tag,'created_at',e.created_at,'hash',e.hash,'matching_rows',count(d.id))::text
FROM expected e LEFT JOIN drizzle.__drizzle_migrations d ON d.created_at=e.created_at AND d.hash=e.hash
GROUP BY e.tag,e.created_at,e.hash ORDER BY e.created_at,e.tag;
''')
    expected_pairs='WITH expected(created_at,hash) AS (VALUES\n'+',\n'.join(f"({e['when']}::bigint,{q(sha(files[e['tag']]))})" for e in journal)+')\n'
    with (OUT/'expected-ledger.sql').open('a') as f:
        f.write(expected_pairs+"SELECT json_build_object('check','extra_ledger_row','created_at',d.created_at,'hash',d.hash,'disposition','retain; investigate provenance; never delete to match a count')::text FROM drizzle.__drizzle_migrations d WHERE NOT EXISTS(SELECT 1 FROM expected e WHERE e.created_at=d.created_at AND e.hash=d.hash) ORDER BY d.created_at,d.hash;\n")
    # Full individual source inventory is deliberately retained, rather than treating names as execution proof.
    text=['# Individual migration history review','', 'Source SHA: d829519de5152505d7eb053397c850cfcf8483e2. Production census is a supplied snapshot, not a new production query.', '', 'All 165 records remain historically unproven. A present name is only a catalog clue. Current data and definitions must be assessed independently. No entry is approved for ledger insertion.', '']
    for e in entries:
        text += [f"## {e['tag']}",'',f"Journal index {e['idx']}; timestamp {e['when']}; SHA-256 `{e['sha256']}`.",'',f"{e['statement_count']} top-level statements; {len(e['declared_object_evidence'])} named declarations; {len(e['data_effects'])} migration-time data/block/conversion items.",'']
        for d in e['declared_object_evidence']:text.append(f"- {d['kind']} `{d['name']}`: {d['assessment']}.")
        text += ['', 'Final-reference contracts against the supplied production census: '+json.dumps(e['supplied_production_census_contract_counts'],sort_keys=True)+'.',
                 'Aggregate checks: '+(', '.join(e['aggregate_check_ids']) or 'catalog contracts; no dedicated data aggregate')+'.',
                 'Data review: '+e['data_assessment']+'.', '']
        for d in e['data_effects']:text += [f"Statement {d['statement']} — {d['kind']}. Historical replay is not authorized.",'```sql',d['sql']+';','```','']
    (OUT/'individual-review.md').write_text('\n'.join(line.rstrip() for line in text).rstrip()+'\n')
    print(json.dumps({k:manifest[k] for k in ['journal_count','production_log_rows','exact_pairs','missing_count','extra_count']}));print('Data/block/conversion entries:',sum(bool(e['data_effects']) for e in entries))
if __name__=='__main__':main()
