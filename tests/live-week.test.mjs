import {test} from 'node:test';
import assert from 'node:assert/strict';
import runtime from '../scripts/live-week-runtime.cjs';
import parser from '../shared/live-week.cjs';
import health from '../shared/collection-health.cjs';
test('transient reads retry at 2, 5, 15 minutes, then succeed',async()=>{
 const waits=[];let calls=0;
 const html=await runtime.retrieve({url:'https://example.com',fetcher:async()=>++calls<4?new Response('down',{status:503}):new Response('ok'),sleep:async ms=>waits.push(ms),now:()=>0});
 assert.equal(html,'ok');assert.deepEqual(waits,[120000,300000,900000]);assert.equal(calls,4);
});
test('access denial is not retried; Retry-After is respected and long delays carried forward',async()=>{
 let calls=0;await assert.rejects(runtime.retrieve({url:'https://example.com',fetcher:async()=>{calls++;return new Response('',{status:403})}}),/403/);assert.equal(calls,1);
 const waits=[];calls=0;await runtime.retrieve({url:'https://example.com',now:()=>0,sleep:async ms=>waits.push(ms),fetcher:async()=>++calls===1?new Response('',{status:429,headers:{'Retry-After':'300'}}):new Response('ok')});assert.deepEqual(waits,[300000]);
 await assert.rejects(runtime.retrieve({url:'https://example.com',now:()=>0,fetcher:async()=>new Response('',{status:429,headers:{'Retry-After':'7200'}})}),e=>e.retryAt==='1970-01-01T02:00:00.000Z');
});
test('weekly dates respect year rollover, weekday evidence, and never invent free admission',()=>{
 const html='<h3 class="day">FRIDAY - JAN 1</h3><div><a href="https://venue.test">Venue</a> - Band (7pm)</div>';
 const e=parser.parseLiveWeek(html,'2026-12-30')[0];assert.equal(e.date_start,'2027-01-01');assert.equal(e.cost,null);assert.equal(e.time,'7pm');assert.equal(parser.parseLiveWeek(html,'2027-01-02').length,0);
 assert.throws(()=>parser.parseLiveWeek(html.replace('FRIDAY','SATURDAY'),'2026-12-30'),/weekday/);
});
test('fresh failed retrieval cannot hide stale last-success timestamp',()=>{
 const now=Date.parse('2026-12-02T12:00:00Z');assert.match(health.jobHealth({id:'smtx-live-week-scraper'},[{status:'error',finished_at:new Date(now).toISOString(),meta:{last_retrieval_at:'2026-11-30T12:00:00Z'}}],now),/overdue/);
});
test('network failures exhaust four attempts and never continue indefinitely',async()=>{
 let count=0;const waits=[];
 await assert.rejects(runtime.retrieve({url:'https://example.com',fetcher:async()=>{count++;throw Error('timeout')},sleep:async ms=>waits.push(ms),now:()=>0}),/timeout/);
 assert.equal(count,4);assert.deepEqual(waits,[120000,300000,900000]);
});
