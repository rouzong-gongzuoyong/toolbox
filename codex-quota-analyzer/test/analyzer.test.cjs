'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {test}=require('node:test'),{spawnSync}=require('node:child_process');
const {extract}=require('../extract.cjs'),{analyze}=require('../analyze.cjs'),{argumentsOf}=require('../run.cjs');
const base=Date.parse('2026-01-01T00:00:00Z'),ts=s=>new Date(base+s*1000).toISOString();
const reset=base/1000+18000,weekly=base/1000+604800;
function s(n,seconds,changes={}){return {session:'a',turn:'t',model:'model',effort:'high',ts:ts(seconds),limit_id:'codex',cum_input_tokens:n*1000,cum_cached_input_tokens:n*900,cum_output_tokens:n*100,cum_reasoning_output_tokens:n*25,cum_total_tokens:n*1100,primary_used:n,primary_reset:reset,primary_minutes:300,secondary_used:n,secondary_reset:weekly,secondary_minutes:10080,...changes};}
function data(rows,usage=[],turns=[]){return {format_version:1,rows,usage,turns,fileStats:[],coverage:{files:1}};}
function rawToken(n,seconds,changes={}){return {timestamp:ts(seconds),type:'event_msg',payload:{type:'token_count',info:{total_token_usage:{input_tokens:n*1000,cached_input_tokens:n*900,output_tokens:n*100,reasoning_output_tokens:n*25,total_tokens:n*1100},last_token_usage:{input_tokens:1000,cached_input_tokens:900,output_tokens:100,reasoning_output_tokens:25,total_tokens:1100}},rate_limits:{limit_id:'codex',primary:{used_percent:n,resets_at:reset,window_minutes:300},secondary:{used_percent:n,resets_at:weekly,window_minutes:10080}},...changes}};}
const request=(session,turn,seconds,resp='r')=>({session,turn,ts:ts(seconds),response:resp,model:'model',effort:'high',request_input_tokens:1000,request_cached_input_tokens:900,request_output_tokens:100,request_reasoning_output_tokens:25,request_total_tokens:1100});
test('adjacent cumulative counters, not totals; threshold and cache correctly computed',()=>{
 const a=analyze(data([s(2,0),s(4,5),s(6,10)]));
 assert.equal(a.intervals.length,2);assert.equal(a.blocks[0].input_tokens,4000);assert.equal(a.blocks[0].uncached_input,400);assert.equal(a.blocks[0].nonreason_output,300);
 assert.equal(a.blocks[0].primary_delta,4);assert.equal(a.blocks[0].status,'eligible_local_only');
 assert.equal(Object.values(a.summary.summaryGroups)[0].cache_pct,90);
});
test('quota resets, decreases, changed windows, missing counters and saturation excluded',()=>{
 for(const b of [s(4,5,{primary_reset:reset+500}),s(1,5),s(4,5,{primary_minutes:60}),s(4,5,{cum_cached_input_tokens:null}),s(4,5,{primary_used:100})]){
  const a=analyze(data([s(2,0),b]));assert.equal(a.blocks.length,0);assert.notEqual(a.intervals[0].status,'eligible');
 }
});
test('turn changes, gap, reasoning changes and phase boundary split observations',()=>{
 for(const [b,opt] of [[s(3,10,{turn:'new'}),{}],[s(3,200),{}],[s(3,10,{effort:'low'}),{}],[s(3,10),{boundaries:[{label:'after',at:ts(5)}]}]]){
  assert.equal(analyze(data([s(1,0),b]),opt).blocks.length,0);
 }
});
test('other session request excludes overlapping interval',()=>{
 const a=analyze(data([s(2,0),s(6,10)],[request('b','t2',4)]));
 assert.match(a.intervals[0].status,/other_local_overlap/);assert.equal(a.blocks.length,0);
});
test('duplicate and quota-only remain distinguished, zero-token block not eligible',()=>{
 const a=analyze(data([s(2,0),s(2,1),s(2,2,{primary_used:3})]));
 assert.equal(a.intervals[0].status,'duplicate');assert.equal(a.intervals[1].status,'quota_only');assert.equal(a.blocks[0].status,'zero_tokens');
});
test('primary-only opt-in supports missing secondary without inventing its delta',()=>{
 const b=s(6,10,{secondary_used:null,secondary_reset:null,secondary_minutes:null});
 assert.equal(analyze(data([s(2,0),b])).blocks.length,0);
 const a=analyze(data([s(2,0),b]),{primaryOnly:true});assert.equal(a.blocks[0].secondary_delta,null);
});
test('comparison matches same model/session/effort and keeps composition',()=>{
 const rows=[s(1,0),s(5,10),s(5,20,{turn:'b'}),s(9,30,{turn:'b'})];
 const a=analyze(data(rows),{boundaries:[{label:'after',at:ts(15)}],compare:['before','after']});
 assert.equal(a.pairs.length,1);assert.equal(a.summary.comparisons.median_ratio,1);
});
test('turn request totals include first request, strict excludes overlap but workflow permits review-only',()=>{
 const rows=[s(1,2),s(5,10)],usage=[request('a','t',1,'r1'),request('a','t',8,'r2'),{...request('b','r',4),model:'codex-auto-review'}];
 const a=analyze(data(rows,usage,[{session:'a',turn:'t',event:'start',ts:ts(0),model:'model',effort:'high'},{session:'a',turn:'t',event:'complete',ts:ts(11),model:'model',effort:'high'}]),{labels:[{session:'a',turn:'t',category:'implementation'}]});
 const t=a.turns[0];assert.equal(t.category,'implementation');assert.equal(t.input_tokens,2000);assert.equal(t.snapshot_input_delta,4000);assert.equal(t.primary_delta,4);assert.equal(t.quota_status,'other_local_request');assert.equal(t.workflow_quota_status,'observed_stable_including_possible_auto_review');
});
test('parser only emits allowlisted numerical metadata, never raw IDs, paths or text; rejects invalid lines',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'quota-fixture-'));
 try{
 const rows=[{type:'session_meta',timestamp:ts(0),payload:{id:'RAW_SESSION_ID',cwd:'PRIVATE_PATH',instructions:'PRIVATE_PROMPT'}},{type:'turn_context',timestamp:ts(1),payload:{model:'test-model',effort:'high',turn_id:'RAW_TURN_ID'}},{timestamp:ts(2),type:'response_item',payload:{type:'message',content:'DO_NOT_EXPORT_MESSAGE'}},rawToken(1,3),rawToken(5,5),{timestamp:ts(4),type:'token_usage_record',payload:{turn_id:'RAW_TURN_ID',response_id:'RAW_RESPONSE_ID',usage:{input_tokens:1000,cached_input_tokens:900,output_tokens:100,reasoning_output_tokens:25,total_tokens:1100}}}];
 fs.writeFileSync(path.join(dir,'PRIVATE_FILENAME.jsonl'),rows.map(x=>JSON.stringify(x)).join('\n')+'\n{bad json}\n');
 const d=await extract(dir);assert.equal(d.rows.length,2);assert.equal(d.usage.length,1);assert.equal(d.coverage.bad,1);
 const str=JSON.stringify(d);for(const marker of ['RAW_SESSION_ID','RAW_TURN_ID','RAW_RESPONSE_ID','PRIVATE_PATH','PRIVATE_PROMPT','PRIVATE_FILENAME','DO_NOT_EXPORT_MESSAGE','{bad json}'])assert.ok(!str.includes(marker));
 const cli=spawnSync(process.execPath,[path.resolve(__dirname,'../run.cjs'),'--sessions',dir,'--out',path.join(dir,'nested')],{encoding:'utf8'});assert.notEqual(cli.status,0);assert.match(cli.stderr,/Output must not be inside/);
 const out=dir+'-out';
 try {
  const good=spawnSync(process.execPath,[path.resolve(__dirname,'../run.cjs'),'--sessions',dir,'--out',out],{encoding:'utf8'});
  assert.equal(good.status,0,good.stderr);assert.equal(JSON.parse(fs.readFileSync(path.join(out,'analysis.json'),'utf8')).counts.snapshots,2);
  assert.ok(!fs.readFileSync(path.join(out,'extracted.json'),'utf8').includes('DO_NOT_EXPORT_MESSAGE'));
  const overwrite=spawnSync(process.execPath,[path.resolve(__dirname,'../run.cjs'),'--sessions',dir,'--out',out],{encoding:'utf8'});assert.notEqual(overwrite.status,0);
 }finally{fs.rmSync(out,{recursive:true,force:true});}
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('parameter boundaries require timezone and comparison labels must exist',()=>{
 assert.throws(()=>argumentsOf(['--out','tmp','--boundary','after=2026-01-01']));
 assert.throws(()=>argumentsOf(['--out','tmp','--compare','before,after']));
 const a=argumentsOf(['--out','tmp','--boundary','after=2026-01-01T00:00:00+08:00','--compare','before,after']);assert.equal(a.boundaries[0].at,'2025-12-31T16:00:00.000Z');
});
