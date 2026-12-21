import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';
const request=(method,params={},user=true)=>worker.fetch(new Request('https://locally.test/mcp',{method:'POST',headers:user?{'oai-authenticated-user-id':'test-owner'}:{},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})}));
const invoke=async (name,args,user=true)=>await request('tools/call',{name,arguments:args},user);
const data=async r=>JSON.parse((await r.json()).result.content[0].text);
test('discover has a stable catalog; tool annotations separate read from write',async()=>{
 assert.deepEqual((await (await request('server/discover')).json()).result.supportedVersions,['2026-07-28']);
 const t=(await (await request('tools/list')).json()).result.tools;
 assert.deepEqual(t.map(x=>x.name),['bridge_status','graphql_query','graphql_schema','search','graphql_mutation','patch_text']);
 assert.ok(t.find(x=>x.name==='graphql_schema').inputSchema.properties.kind.enum.includes('mutation'));
 assert.ok(t.slice(0,4).every(x=>x.annotations.readOnlyHint));
 assert.ok(t.slice(4).every(x=>!x.annotations.readOnlyHint));
});
test('no forwarded identity: tools/call denied',async()=>assert.equal((await invoke('bridge_status',{},false)).status,403));
test('synthetic query returns only requested fields and schema can be searched',async()=>{
 assert.deepEqual((await data(await invoke('graphql_query',{query:'{ issue(identifier:"DEMO-1"){identifier comments(first:1){id}} }'}))).data,
 {issue:{identifier:'DEMO-1',comments:[{id:'demo-comment-1'}]}});
 const s=await data(await invoke('graphql_schema',{kind:'query',search:'issue'}));
 assert.equal(s.items[0].name,'issue');
});
test('mutation sent through query is blocked and no Linear connection is configured',async()=>{
 assert.equal((await data(await invoke('graphql_query',{query:'mutation { issue }'}))).code,'OPERATION_NOT_ALLOWED');
 assert.equal((await data(await invoke('bridge_status',{}))).linearConnected,false);
});
test('malformed or oversize JSON is rejected',async()=>{
 const post=body=>worker.fetch(new Request('https://locally.test/mcp',{method:'POST',body}));
 assert.equal((await post('{')).status,400);
 assert.equal((await post(' '.repeat(129*1024))).status,413);
});

test('live mode uses fixed upstream, minimizes requested fields and does not fall back or leak key', async()=>{
 const prev=globalThis.fetch; const secret='local-fixture-read-key';
 const env={LINEAR_API_KEY:secret}; const hits=[];
 globalThis.fetch=async function(url,init){
  assert.equal(this,globalThis);
  hits.push({url,operation:JSON.parse(init.body),authorization:init.headers.Authorization});
  return Response.json({errors:[{message:'invalid '+secret}]},{status:401});
 };
 const call=(name,args,user=true)=>worker.fetch(new Request('https://locally.test/mcp',{method:'POST',headers:user?{'oai-authenticated-user-id':'test-owner'}:{},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})}),env);
 try{
  assert.equal((await data(await call('bridge_status',{}))).mode,'linear-readonly');
  assert.equal((await call('graphql_query',{query:'{ issue { id } }'},false)).status,403);
  assert.equal((await data(await call('graphql_query',{query:'mutation { issue }'}))).code,'OPERATION_NOT_ALLOWED');
  assert.equal(hits.length,0);
  const out=await data(await call('graphql_query',{query:'{ issue(id:"DEMO-3") { id title comments(first:2) { nodes { id } } } }'}));
  assert.equal(out.ok,false);
  assert.equal(out.status,401);
  assert.ok(!JSON.stringify(out).includes(secret));
  assert.equal(hits.length,1);
  assert.equal(hits[0].url,'https://api.linear.app/graphql');
  assert.equal(hits[0].authorization,secret);
  assert.ok(!hits[0].operation.query.includes('body'));
 }finally{ globalThis.fetch=prev; }
});

test('oversize synthetic result returns diagnostics without forwarding bodies',async()=>{
 const o=await data(await invoke('graphql_query',{query:'{ issue(identifier:"DEMO-LIMIT"){comments(first:1){body}} }'}));
 assert.equal(o.code,'RESULT_TOO_LARGE');
 assert.equal(o.operationState,'read_completed');
 assert.ok(o.resultUtf16>1000000);
 assert.ok(!Object.hasOwn(o,'data'));
});

test('redirect is never followed and its Location is not emitted',async()=>{
 const {createBridge}=await import('../src/core.mjs');
 const {parse}=await import('graphql');
 let n=0;
 const b=createBridge({apiKey:'fake',parse,fetchImpl:async(_url,{redirect})=>{
  ++n; assert.equal(redirect,'manual');
  return new Response(null,{status:307,headers:{Location:'https://example.invalid/redacted'}});
 }});
 const x=await b.query({query:'{ __typename }'});
 assert.equal(n,1);assert.equal(x.code,'UPSTREAM_REDIRECT');
 assert.ok(!JSON.stringify(x).includes('example.invalid'));
});

test('explicit write gate protects both paths; authorized mock patch reads, writes once and verifies 100k CJK characters',async()=>{
 const originalFetch=globalThis.fetch;const secret='mock-only-fixture';
 const rowId='00000000-0000-4000-8000-000000000001';
 let body='中文字'+ '甲'.repeat(99997), writes=0, reads=0;
 globalThis.fetch=async function(url,init){
  assert.equal(url,'https://api.linear.app/graphql');
  assert.equal(init.headers.Authorization,secret);
  const p=JSON.parse(init.body);
  if(p.operationName==='PatchRead'){
   reads++;
   return Response.json({data:{comment:{id:rowId,updatedAt:'2026-01-01T00:00:00Z',body}}});
  }
  assert.equal(p.operationName,'PatchWrite'); writes++;
  assert.equal(p.variables.id,rowId); body=p.variables.input.body;
  return Response.json({data:{commentUpdate:{success:true}}});
 };
 const req=(method,params,gate)=>worker.fetch(new Request('https://locally.test/mcp',{
  method:'POST',headers:{'oai-authenticated-user-id':'test-owner'},
  body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})
 }),{LINEAR_API_KEY:secret,...(gate?{LINEAR_ENABLE_WRITES:'true'}:{})});
 try{
  const args={name:'patch_text',arguments:{kind:'comment',id:rowId,patch:[{op:'replace',old_string:'中文字',new_string:'新文字'}]}};
  assert.equal((await data(await req('tools/call',args,false))).code,'MUTATIONS_DISABLED');
  assert.equal((await data(await req('tools/call',{name:'graphql_mutation',arguments:{query:'mutation { x }'}},false))).code,'MUTATIONS_DISABLED');
  assert.equal(reads+writes,0);
  const list=(await (await req('tools/list',{},true)).json()).result.tools;
  assert.equal(list.length,6);
  const out=await data(await req('tools/call',args,true));
  assert.equal(out.operationState,'write_verified');
  assert.equal(out.newUtf16,100000);
  assert.ok(body.startsWith('新文字'));
  assert.ok(JSON.stringify(out).length<350);
  assert.equal(reads,3); assert.equal(writes,1);
 }finally{globalThis.fetch=originalFetch}
});

test('Mutation schema search and field detail are read-only even with writes disabled',async()=>{
 const original=globalThis.fetch;const seen=[];
 globalThis.fetch=async function(url,init){
  assert.equal(url,'https://api.linear.app/graphql');
  const {query,variables}=JSON.parse(init.body);seen.push(query);
  assert.match(query,/^query/);
  if(query.startsWith('query BridgeRootIndex'))return Response.json({data:{__schema:{mutationType:{name:'Mutation',fields:[{name:'commentUpdate',isDeprecated:false}]}}}});
  if(query.startsWith('query BridgeSchemaIndex'))return Response.json({data:{__schema:{mutationType:{name:'Mutation'},types:[]}}});
  assert.deepEqual(variables,{name:'Mutation'});
  return Response.json({data:{__type:{name:'Mutation',fields:[{name:'commentUpdate',args:[{name:'id'}]}]}}});
 };
 const call=async args=>data(await worker.fetch(new Request('https://locally.test/mcp',{method:'POST',headers:{'oai-authenticated-user-id':'test-owner'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'graphql_schema',arguments:args}})}),{LINEAR_API_KEY:'local-schema-only-fixture'}));
 try{
  assert.equal((await call({kind:'mutation',search:'comment'})).items[0].name,'commentUpdate');
  assert.equal((await call({kind:'mutation',mode:'detail',name:'commentUpdate'})).field.args[0].name,'id');
  assert.equal(seen.length,3);
 }finally{globalThis.fetch=original}
});
