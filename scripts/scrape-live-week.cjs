const fs=require('node:fs');
const {retrieve}=require('./live-week-runtime.cjs');
const {parseLiveWeek,LISTEN_SM_URL}=require('../shared/live-week.cjs');
const {sourceHealth,assertImportResponse}=require('../shared/collection-health.cjs');
const base='https://sm-tx.com/api',job='smtx-live-week-scraper',key=process.env.SM_TX_API_KEY;
const dry=process.argv.includes('--dry-run'),started=new Date().toISOString();
const report={started_at:started,status:'error',meta:{attempts:[],inserted:0,skipped:0,retrieval_status:'not_attempted',import_status:'not_attempted'}};
async function api(path,body){
 const response=await fetch(base+path,{method:body?'POST':'GET',signal:AbortSignal.timeout(30000),headers:{'Content-Type':'application/json','X-SM-TX-Key':key},body:body?JSON.stringify(body):undefined});
 if(!response.ok)throw Error(`SM-TX ${path}: HTTP ${response.status}`);
 return {status:response.status,body:await response.json()};
}
async function main(){
 if(!key&&!dry)throw Error('Missing SM_TX_API_KEY');
 if(!dry){
  const prior=(await api(`/admin/jobs/${job}/runs?limit=1`)).body[0];
  const meta=prior?.meta?JSON.parse(prior.meta):{};
  for(const field of ['last_retrieval_at','last_import_at','next_attempt_not_before'])report.meta[field]=meta[field]||null;
  if(Date.parse(meta.next_attempt_not_before)>Date.now())throw Error('Waiting for source Retry-After until '+meta.next_attempt_not_before);
 }
 const html=await retrieve({url:LISTEN_SM_URL,onAttempt:attempt=>{report.meta.attempts.push(attempt);console.log('Retrieval attempt',attempt);}});
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Chicago'}).format(new Date());
 const events=parseLiveWeek(html,today);
 if(!/\b(?:MON|TUES|WEDNES|THURS|FRI|SATUR|SUN)DAY\s*[-–]/i.test(html))throw Error('Page loaded but expected schedule headings are missing');
 report.meta.last_retrieval_at=new Date().toISOString();report.meta.retrieval_status='success';report.meta.next_attempt_not_before=null;
 report.meta.sources=[sourceHealth('Visit San Marcos Live Music',events)];
 report.meta.covered_dates=[...new Set(events.map(e=>e.date_start))].sort();
 if(!events.length)throw Error('Page retrieved but no current listings found; existing events retained');
 if(dry){report.status='success';console.log('Dry run:',events.length,'events');return;}
 report.meta.import_status='in_progress';
 for(let i=0;i<events.length;i+=20){
  // Never blindly retry a write: a timeout may have occurred after it committed.
  const result=await api('/admin/import',{events:events.slice(i,i+20)});assertImportResponse(result);
  report.meta.inserted+=result.body.inserted;report.meta.skipped+=result.body.skipped;
  const problematic=(result.body.details?.skipped||[]).filter(e=>!['duplicate','editor-reviewed record protected'].includes(e.reason));
  if(problematic.length){report.meta.import_reviews=problematic;throw Error('Import requires review; see report');}
 }
 report.meta.last_import_at=new Date().toISOString();report.meta.import_status='success';report.status='success';
}
main().catch(e=>{report.error_message=e.message;if(e.retryAt)report.meta.next_attempt_not_before=e.retryAt;if(report.meta.retrieval_status==='not_attempted')report.meta.retrieval_status='failed';if(report.meta.import_status==='in_progress')report.meta.import_status='failed';process.exitCode=1;}).finally(async()=>{
 report.finished_at=new Date().toISOString();
 report.meta.retrieval_overdue=!report.meta.last_retrieval_at||Date.now()-Date.parse(report.meta.last_retrieval_at)>86400000;
 if(report.meta.retrieval_overdue)console.error('::warning::Live This Week has no successful retrieval in the past 24 hours.');
 if(process.env.SM_TX_REPORT_PATH)fs.writeFileSync(process.env.SM_TX_REPORT_PATH,JSON.stringify(report,null,2));
 if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,`## Live This Week\n\nRetrieval: ${report.meta.retrieval_status}\n\nImport: ${report.meta.import_status}\n\nInserted: ${report.meta.inserted}; skipped: ${report.meta.skipped}\n\nLast successful retrieval: ${report.meta.last_retrieval_at||'none'}\n\nLast successful import: ${report.meta.last_import_at||'none'}\n\nOver 24 hours without retrieval: ${report.meta.retrieval_overdue}\n`);
 console.log(JSON.stringify(report,null,2));
 if(!dry&&key)try{await api(`/admin/jobs/${job}/runs`,report);}catch(e){console.error(e.message);process.exitCode=1;}
});
