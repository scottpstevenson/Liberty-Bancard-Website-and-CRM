import {directoryFixture} from "./crm-directory-fixture";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import pg from "pg";
import {saveDirectory} from "../../server/services/crm-directory";

const host = process.argv[2];
assert.match(host,/^\/tmp\/libpriority\.[a-zA-Z0-9]+$/);
const pool = new pg.Pool({max:1,host,port:55368,database:"postgres",user:process.env.USER});
const load=(path:string)=>readFileSync(new URL(path,import.meta.url),"utf8");
const report=load("../reports/crm-contact-priority.sql");
const detail=report.slice(0,report.indexOf(", summary AS"))+"SELECT * FROM report ORDER BY id";
try {
  await pool.query(directoryFixture);
  await pool.query(`
    alter table businesses add status text;
    create table outbound_send_log(contact_id int,to_address text,sent_at timestamp);
    create table sequence_enrollments(contact_id int,status text);
    insert into businesses(id,website_domain,canonical_name,state,street_address,city,vertical)
    values (10,'repair.test','Repair Center','FL','100 Main','Miami','Auto Repair'),
           (11,'repair.test','Repair Center','FL','200 Main','Miami','Auto Repair');
    insert into contacts(id,business_id,website,company_name,email,title,state,first_name,last_name,address,city,vertical)
    select n,case when n=12 then 11 else 10 end,'repair.test','Repair Center','alex'||n||'@repair.test',
      'Owner','FL','Alex','Smith'||n,case when n=12 then '200 Main' else '100 Main' end,'Miami','Auto Repair'
    from generate_series(10,19) n;
    update contacts set monthly_volume='100000',do_not_contact=true where id=13;
    update contacts set effective_vertical_status='mapped',effective_vertical_id='dental' where id=14;
    update businesses set effective_vertical_status='mapped',effective_vertical_id='auto' where id=10;
  `);
  assert(await saveDirectory(pool));
  await pool.query(`
    insert into outbound_send_log values(null,'ALEX15@repair.test',now());
    insert into sequence_enrollments values(16,'paused');
    update contacts set updated_at=now()+interval '1 second' where id=17;
    insert into consent_subjects values(22,'alex18@repair.test');
    insert into consent_subject_global_suppressions values(22,true);
    insert into deals values(19,'open');
    insert into contacts(id) values(20);
  `);
  await pool.query("BEGIN READ ONLY");
  const rows=(await pool.query(detail)).rows;
  const bucket=(id:number)=>rows.find(r=>r.id===id).bucket;
  for (const [id,expected] of Object.entries({5:'excluded',10:'preferred',11:'alternate',12:'preferred',
    13:'suppressed',14:'industry conflict',15:'prior contact',16:'enrolled',17:'refresh needed',
    18:'suppressed',19:'relationship or restricted',20:'missing snapshot'}))
    assert.equal(bucket(Number(id)),expected,'contact '+id);
  // A suppressed six-figure volume must never outrank another contact.
  assert.equal(rows.find(r=>r.id===13).score,0);
  assert.equal(rows.find(r=>r.id===10).score,60);
  assert.deepEqual((await pool.query("select action,pick from merchant_opportunities_v2 where kind='contact' and source_id=13")).rows,[{action:'hold',pick:false}]);
  assert(![2,3].some(id=>bucket(id)==='preferred'));
  const summary=(await pool.query(report)).rows.flatMap(({dimension,counts}) =>
    counts.split('; ').map((entry:string)=>{
      const [label,n,scored,preferred,last]=entry.split('|');
      return {dimension,label,n,scored,preferred,last};
    }));
  assert.equal(summary.find(r=>r.dimension==='totals').last,'17');
  assert(summary.some(r=>r.dimension==='merchant' && r.label==='unscored'));
  for (const dim of ['bucket','affiliation','industry','state','volume','validation','merchant','identity']){
    const grouped=summary.filter(r=>r.dimension===dim);
    assert.equal(grouped.reduce((n,r)=>n+Number(r.n),0),17,dim);
    assert.equal(grouped.reduce((n,r)=>n+Number(r.preferred),0),rows.filter(r=>r.bucket==='preferred').length,dim);
  }
  assert.equal(Number(summary.find(r=>r.dimension==='businesses').n),5);
  await pool.query("ROLLBACK");
  console.log("Contact priority fixtures passed with 17 contacts and 5 distinct businesses.");
} finally {await pool.end()}
