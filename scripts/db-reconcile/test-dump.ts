import { strict as assert } from 'node:assert';
import { buildDumpUrl,runPgDumpStreaming } from '../../server/services/db-backup';
import { mkdtempSync,statSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
const source='postgresql://127.0.0.1:55973/liberty_integrated_1227_test?sslmode=disable';
const url=buildDumpUrl(source);
assert(url.includes('options=-c%20statement_timeout%3D0'));
assert.equal(buildDumpUrl(url),url);
const opt=buildDumpUrl(source+'&options=-c%20application_name%3Drestore%2Bprobe');
assert.equal(new URL(opt).searchParams.get('options'),'-c application_name=restore+probe -c statement_timeout=0');
const dir=mkdtempSync(join(tmpdir(),'liberty-backup-check-'));
const file=join(dir,'backup.sql.gz');
const target='liberty_restore_'+randomBytes(8).toString('hex')+'_test';
const args=['-h','127.0.0.1','-p','55973'];
const run=(command:string,argv:string[])=>execFileSync(command,argv,{encoding:'utf8',maxBuffer:64*1024*1024}).trim();
try {
  await runPgDumpStreaming(source,file);
  assert.equal(statSync(file).mode&0o777,0o600);
  run('gzip',['-t',file]);
  run('createdb',[...args,target]);
  try {
    const sql=run('gzip',['-dc',file]);
    execFileSync('psql',[...args,'-Xq','-v','ON_ERROR_STOP=1','-d',target],{input:sql});
    const test="SELECT count(*), md5(string_agg(hash||created_at::text,',' ORDER BY id)),to_regclass('public.meta_crm_feedback') IS NULL FROM drizzle.__drizzle_migrations";
    const get=(name:string)=>run('psql',[...args,'-XAt','-d',name,'-c',test]);
    assert.equal(get(target),get('liberty_integrated_1227_test'));
    console.log('Restored disposable gap fixture and verified migration history',statSync(file).size);
  } finally { run('dropdb',[...args,target]); }
} finally { rmSync(dir,{recursive:true}); }
