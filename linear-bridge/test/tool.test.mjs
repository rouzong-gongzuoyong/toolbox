import test from 'node:test';
import assert from 'node:assert/strict';
import { createPatchTool } from '../src/patch-tool.mjs';
import { createSearchTool } from '../src/search-tool.mjs';
import { boundToolResult, MAX_RESULT_UTF16 } from '../src/response-budget.mjs';
const ID='22222222-2222-4222-8222-222222222222', OTHER='11111111-1111-4111-8111-111111111111';
const fields={issue:'description',project:'content',document:'content',comment:'body'};
const replace={op:'replace',old_string:'OLD',new_string:'NEW'};
const args=(kind='issue',patch=[replace],id=ID)=>({kind,id,patch});
function fixture({kind='issue',text='OLD',enabled=true,hook}={}) {
  let body=text,stamp='t1',reads=0,writes=0;
  const calls=[];
  const internalRequest=async(mode,input)=>{
    calls.push({mode,...input}); const field=fields[kind];
    if(mode==='query')reads++;else writes++;
    const overridden=await hook?.({mode,input,reads,writes,body,stamp,setBody:(b,t=stamp)=>{body=b;stamp=t;}});
    if(overridden!==undefined)return overridden;
    if(mode==='query')return {ok:true,data:{[kind]:{id:ID,updatedAt:stamp,[field]:body}}};
    body=input.variables.input[field];stamp='t2';return {ok:true,data:{[`${kind}Update`]:{success:true}}};
  };
  return {run:createPatchTool({internalRequest,allowMutations:enabled}),calls,counts:()=>({reads,writes}),body:()=>body};
}
for(const kind of Object.keys(fields))test(`${kind}: route correct field, write minimal receipt, verify`,async()=>{
  const f=fixture({kind});const r=await f.run(args(kind));assert.equal(r.ok,true);assert.equal(r.operationState,'write_verified');assert.equal(f.body(),'NEW');assert.deepEqual(f.counts(),{reads:3,writes:1});const w=f.calls[2];assert.equal(w.mode,'mutation');assert.deepEqual(w.variables,{id:ID,input:{[fields[kind]]:'NEW'}});assert.match(w.query,new RegExp(`${kind}Update\\(id:`));assert.doesNotMatch(JSON.stringify(r),/OLD|NEW/);
});
test('identifier resolved to canonical UUID before mutation',async()=>{const f=fixture();assert.equal((await f.run(args('issue',[replace],'DEMO-3'))).ok,true);assert.equal(f.calls[2].variables.id,ID)});
test('comment requires UUID; readonly gate rejects before all I/O',async()=>{const f=fixture({enabled:false});assert.equal((await f.run(args())).code,'MUTATIONS_DISABLED');assert.equal(f.calls.length,0);const g=fixture({kind:'comment'});assert.equal((await g.run(args('comment',[replace],'DEMO-3'))).code,'INVALID_INPUT');assert.equal(g.calls.length,0)});
test('invalid patch rejected before I/O',async()=>{const f=fixture();assert.equal((await f.run(args('issue',[]))).code,'INVALID_PATCH');assert.equal(f.calls.length,0)});
test('later patch failure never writes partial changes',async()=>{const f=fixture();const r=await f.run(args('issue',[replace,{op:'replace',old_string:'ABSENT',new_string:'x'}]));assert.equal(r.code,'ANCHOR_NOT_FOUND');assert.equal(r.operationIndex,1);assert.equal(f.body(),'OLD');assert.deepEqual(f.counts(),{reads:1,writes:0})});
test('no-op skips writes',async()=>{const f=fixture();const r=await f.run(args('issue',[{...replace,new_string:'OLD'}]));assert.equal(r.changed,false);assert.deepEqual(f.counts(),{reads:1,writes:0})});
test('project/document empty replacement unsupported; no write',async()=>{for(const kind of ['project','document']){const f=fixture({kind});assert.equal((await f.run(args(kind,[{...replace,new_string:''}]))).code,'EMPTY_CONTENT_UNSUPPORTED');assert.equal(f.counts().writes,0)}});
test('issue/comment empty replacement supported by observed schema',async()=>{for(const kind of ['issue','comment']){const f=fixture({kind});assert.equal((await f.run(args(kind,[{...replace,new_string:''}]))).ok,true);assert.equal(f.body(),'')}});
test('nullable initial body can be appended',async()=>{const f=fixture({text:null});const r=await f.run(args('issue',[{op:'append',text:'first'}]));assert.equal(r.ok,true);assert.equal(r.oldUtf16,0);assert.equal(f.body(),'first')});
test('target UUID mismatch fails closed',async()=>{const f=fixture();assert.equal((await f.run(args('issue',[replace],OTHER))).code,'TARGET_MISMATCH');assert.equal(f.counts().writes,0)});
test('preflight detects timestamp change',async()=>{const f=fixture({hook:({reads,mode,setBody})=>{if(mode==='query'&&reads===2)setBody('OLD','t-changed')}});assert.equal((await f.run(args())).code,'CONTENT_CHANGED');assert.equal(f.counts().writes,0)});
test('preflight detects text change even with same timestamp',async()=>{const f=fixture({hook:({reads,mode,setBody})=>{if(mode==='query'&&reads===2)setBody('OLD external edit')}});assert.equal((await f.run(args())).code,'CONTENT_CHANGED');assert.equal(f.counts().writes,0)});
test('first read failure is not sent',async()=>{const f=fixture({hook:()=>{throw new Error('SECRET BODY')}});const r=await f.run(args());assert.equal(r.code,'TARGET_READ_FAILED');assert.equal(r.operationState,'not_sent');assert.doesNotMatch(JSON.stringify(r),/SECRET/);assert.equal(f.counts().writes,0)});
test('prewrite read failure is not sent',async()=>{const f=fixture({hook:({reads})=>reads===2?{ok:false}:undefined});assert.equal((await f.run(args())).code,'PREWRITE_READ_FAILED');assert.equal(f.counts().writes,0)});
test('mutation explicitly not sent',async()=>{const f=fixture({hook:({mode})=>mode==='mutation'?{ok:false,operationState:'not_sent'}:undefined});const r=await f.run(args());assert.equal(r.operationState,'not_sent');assert.equal(f.counts().writes,1)});
test('mutation timeout never auto-retries',async()=>{const f=fixture({hook:({mode,setBody})=>{if(mode==='mutation'){setBody('NEW');throw new Error('timeout')}}});const r=await f.run(args());assert.equal(r.operationState,'possibly_applied');assert.equal(r.retrySafe,false);assert.equal(f.counts().writes,1)});
test('domain success false is not treated as success',async()=>{const f=fixture({hook:({mode})=>mode==='mutation'?{ok:true,data:{issueUpdate:{success:false}}}:undefined});const r=await f.run(args());assert.equal(r.code,'WRITE_NOT_CONFIRMED');assert.equal(r.retrySafe,false);assert.equal(f.counts().writes,1)});
test('acknowledged but verification unavailable',async()=>{const f=fixture({hook:({mode,reads})=>mode==='query'&&reads===3?{ok:false}:undefined});const r=await f.run(args());assert.equal(r.operationState,'write_acknowledged');assert.equal(r.verified,false);assert.equal(r.retrySafe,false);assert.equal(f.body(),'NEW')});
test('acknowledged but readback differs: no repeat write',async()=>{const f=fixture({hook:({mode,reads,setBody})=>{if(mode==='query'&&reads===3)setBody('NEW normalized','t3')}});const r=await f.run(args());assert.equal(r.code,'WRITE_VERIFICATION_MISMATCH');assert.equal(r.retrySafe,false);assert.equal(f.counts().writes,1);assert.doesNotMatch(JSON.stringify(r),/normalized/)});
test('100000 UTF16 comment changes internally and receipt tiny',async()=>{const f=fixture({kind:'comment',text:'甲'.repeat(99997)+'OLD'});const r=await f.run(args('comment'));assert.equal(r.ok,true);assert.equal(r.newUtf16,100000);assert.ok(JSON.stringify(r).length<1000);assert.equal(f.body(),'甲'.repeat(99997)+'NEW')});
test('budget exact boundary and one unit above',()=>{const head=JSON.stringify({data:''}).length;const a={data:'a'.repeat(MAX_RESULT_UTF16-head)};assert.equal(JSON.stringify(a).length,MAX_RESULT_UTF16);assert.equal(boundToolResult(a),a);const r=boundToolResult({data:a.data+'a',operationState:'read_completed'});assert.equal(r.code,'RESULT_TOO_LARGE');assert.equal(r.operationState,'read_completed');assert.equal(r.maxResultUtf16,MAX_RESULT_UTF16);assert.ok(JSON.stringify(r).length<1024)});
test('budget counts serialized UTF16, including escapes and surrogate pairs',()=>{const a={data:'甲😀\n"'.repeat(200)};const r=boundToolResult(a,{maxUtf16:1024});assert.equal(r.resultUtf16,JSON.stringify(a).length);assert.equal(r.code,'RESULT_TOO_LARGE')});
test('budget refuses oversized mutation without changing outcome or echoing body',()=>{for(const state of ['not_sent','possibly_applied','write_verified','write_acknowledged']){const r=boundToolResult({operationState:state,data:'x'.repeat(2000)},{kind:'mutation',maxUtf16:1024});assert.equal(r.operationState,state);assert.equal(r.retrySafe,false);assert.equal(r.data,undefined)}});
test('optional search forwards safe metadata selection and type',async()=>{let sent;const search=createSearchTool({query:async x=>(sent=x,{ok:true})});assert.equal((await search({query:'abc',type:'issue',limit:5})).ok,true);assert.deepEqual(sent.variables,{q:'abc',n:5,archived:false,types:['issue']});assert.doesNotMatch(sent.query,/\b(body|comments|description|content)\b/);assert.equal((await search(null)).code,'INVALID_INPUT')});
