import { buildSchema, graphql } from "graphql";
import { createBridge } from "../src/core.mjs";
import { parse } from "graphql";
import { createPatchTool } from "../src/patch-tool.mjs";
import { createSearchTool } from "../src/search-tool.mjs";
import { boundToolResult, MAX_RESULT_UTF16 } from "../src/response-budget.mjs";

// Without the runtime secret only the local fixture is available.
const schema = buildSchema(`
 type Query { issue(identifier: String!): Issue }
 type Issue { identifier: String!, title: String!, comments(first: Int = 5): [Comment!]! }
 type Comment { id: ID!, body: String! }
`);
const example = {identifier:"DEMO-1",title:"Synthetic issue",comments:({first})=>[
  {id:"demo-comment-1",body:"Synthetic comment. No Linear data."},
  {id:"demo-comment-2",body:"Synthetic follow-up."}
].slice(0, Math.max(0, Math.min(first ?? 5, 20)))};
const syntheticBridge = createBridge({
  apiKey:"synthetic-fixture-only", parse, maxResultBytes:8*1024*1024, allowMutations:false,
  fetchImpl:async (_url, init) => {
    const {query:source,variables:variableValues,operationName} = JSON.parse(init.body);
    return Response.json(await graphql({schema,source,variableValues,operationName,rootValue:{
      issue:({identifier})=>identifier===example.identifier?example:identifier==="DEMO-LIMIT"?{identifier,title:"Synthetic response budget fixture",comments:[{id:"demo-large",body:"x".repeat(1_050_000)}]}:null
    }}));
  }
});
// Secret values are only fed to the fixed-upstream bridge. Never return or log them.
let liveCache;
function selectedBridge(env) {
  const key=env?.LINEAR_API_KEY;
  if(key===undefined || key==="") return {mode:"synthetic",keyConfigured:false,bridge:syntheticBridge};
  if (typeof key!=="string" || !key.trim() || /\s/.test(key))
    return {mode:"configuration-error",keyConfigured:true,bridge:null};
  const allowMutations=env.LINEAR_ENABLE_WRITES==="true";
  if(liveCache?.key!==key || liveCache?.allowMutations!==allowMutations) {
    const bridge=createBridge({apiKey:key,parse,allowMutations,maxResultBytes:8*1024*1024,
      maxUpstreamBytes:8*1024*1024,maxRequestBytes:128*1024,maxInternalRequestBytes:8*1024*1024});
    liveCache={key,allowMutations,bridge,search:createSearchTool({query:bridge.query}),
      patch:createPatchTool({internalRequest:bridge.internalRequest,allowMutations})};
  }
  const {bridge,search,patch}=liveCache;
  return {mode:allowMutations?"linear-readwrite":"linear-readonly",keyConfigured:true,allowMutations,bridge,search,patch};
}
const toolList=[
  {name:"bridge_status",description:"Inspect configured bridge mode without making a Linear API call.",inputSchema:{type:"object",properties:{},additionalProperties:false}},
  {name:"graphql_query",description:"Execute one GraphQL Query without changing data. In synthetic mode try issue(identifier: \"DEMO-1\"). Use `variables` with named GraphQL variables. Quick recipes (id is `DEMO-42` or issue UUID; variables e.g. {\"id\":\"DEMO-42\"}): `query Q($id:String!){issue(id:$id){id identifier title description state{id name} url}}` (omit description unless needed); `query Q($id:String!,$after:String){issue(id:$id){comments(first:10,after:$after){nodes{id createdAt url user{name}} pageInfo{hasNextPage endCursor}}}}` (after:null initially; no body by default); `query Q($id:String!){comment(id:$id){id body updatedAt url}}` (id is comment UUID).",inputSchema:{type:"object",properties:{query:{type:"string"},variables:{type:"object"},operationName:{type:"string"}},required:["query"],additionalProperties:false}},
  {name:"graphql_schema",description:"Search or inspect Query, Mutation, and type definitions. This does not execute operations. Example: `{\"mode\":\"detail\",\"kind\":\"mutation\",\"name\":\"commentCreate\"}` inspects one exact mutation and its arguments; it does not run it.",inputSchema:{type:"object",properties:{mode:{enum:["search","detail"]},kind:{enum:["type","query","mutation"]},search:{type:"string"},name:{type:"string"},offset:{type:"integer"},limit:{type:"integer"}},additionalProperties:false}},
  {name:"search",description:"Search Linear metadata across issues, projects, initiatives, and documents. Does not request bodies. Example: `{\"query\":\"Restore\",\"type\":\"issue\",\"limit\":5}`. Use search when the issue identifier is unknown. If you already have an identifier like DEMO-42, use graphql_query with issue(id: \"DEMO-42\") instead.",inputSchema:{type:"object",required:["query"],properties:{query:{type:"string"},limit:{type:"integer",minimum:1,maximum:50},includeArchived:{type:"boolean"},type:{enum:["all","issue","project","initiative","document"]}},additionalProperties:false}},
].map(t=>({...t,annotations:{readOnlyHint:true}}));
const writeTools=[
  {name:"graphql_mutation",description:"Execute one Linear GraphQL Mutation after user authorization. Do not blindly retry. Quick recipes: `mutation M($input:CommentCreateInput!){commentCreate(input:$input){success comment{id url}}}` with variables `{\"input\":{\"issueId\":\"<issue UUID>\",\"body\":\"<handoff>\"}}`; `mutation M($id:String!,$input:IssueUpdateInput!){issueUpdate(id:$id,input:$input){success issue{id state{id name}}}}` with `{\"id\":\"<issue UUID>\",\"input\":{\"stateId\":\"<team state UUID>\"}}`. Confirm success and read back by returned ID; if outcome is uncertain, check before retrying.",inputSchema:{...toolList[1].inputSchema}},
  {name:"patch_text",description:"Apply exact text edits to one Linear record. Verify saved text server-side; does not return full bodies. Not atomic under external concurrent edits. Quick recipes: `{\"kind\":\"issue\",\"id\":\"<issue UUID>\",\"patch\":[{\"op\":\"replace\",\"old_string\":\"<unique old text>\",\"new_string\":\"<new text>\"}]}`; `{\"kind\":\"comment\",\"id\":\"<comment UUID>\",\"patch\":[{\"op\":\"append\",\"text\":\"\\n\\n<new note>\"}]}` (use replace for an existing sentence). `WRITE_VERIFICATION_MISMATCH` does not mean no write: read the same entity, check intended changes and link destinations (Linear may normalize Markdown), and do not blindly retry.",
    inputSchema:{type:"object",required:["kind","id","patch"],properties:{kind:{enum:["issue","project","document","comment"]},id:{type:"string"},patch:{type:"array",minItems:1,maxItems:50,items:{type:"object",required:["op"],properties:{op:{enum:["replace","replace_range","insert_before","insert_after","prepend","append"]},old_string:{type:"string"},new_string:{type:"string"},from:{type:"string"},to:{type:"string"},anchor:{type:"string"},replace_all:{type:"boolean"},text:{type:"string"}}}}},additionalProperties:false}},
].map(t=>({...t,annotations:{readOnlyHint:false,destructiveHint:true,idempotentHint:false}}));
const headers={"cache-control":"no-store","x-content-type-options":"nosniff"};
const json=(b,status=200)=>Response.json(b,{status,headers});
const result=(id,value)=>json({jsonrpc:"2.0",id,result:value});
const error=(id,code,message,status=200)=>json({jsonrpc:"2.0",id,error:{code,message}},status);
const byteLimit=128*1024;
async function body(req){
  const reader=req.body?.getReader();
  if(!reader) throw Error("Empty");
  const d=new TextDecoder("utf-8",{fatal:true}); let n=0,s="";
  try{
    for(;;){const x=await reader.read();if(x.done)break;n+=x.value.byteLength;
      if(n>byteLimit){await reader.cancel();throw new RangeError("Too large");}
      s+=d.decode(x.value,{stream:true});
    }
    return JSON.parse(s+d.decode());
  } finally {reader.releaseLock();}
}
const html=`<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Linear GraphQL Bridge</title><style>body{margin:0;background:#edf2f7;color:#192b40;font:1rem/1.65 system-ui,sans-serif}main{max-width:39rem;margin:9vh auto;padding:1.5rem}h1{font-size:clamp(2rem,6vw,3rem);line-height:1.15}section{background:white;border:1px solid #bdcfe0;border-radius:1rem;padding:1.5rem}code{overflow-wrap:anywhere}</style><main><p>私人唯讀連線 · P1</p><h1>Linear GraphQL Bridge</h1><section><strong>唯讀 GraphQL</strong><p>用私人外掛呼叫 <code>bridge_status</code> 確認模式。未設定伺服端 Secret 時只讀合成資料（例：<code>DEMO-1</code>），不會連 Linear。寫入須另外啟用，未啟用時所有修改均被拒絕。</p></section></main></html>`;
export default {async fetch(req,env){
  const url=new URL(req.url);
  if(url.pathname==="/"&&req.method==="GET")return new Response(html,{headers:{...headers,"content-type":"text/html; charset=utf-8"}});
  if(url.pathname!=="/mcp")return new Response("Not found",{status:404,headers});
  if(req.method!=="POST")return new Response("Method not allowed",{status:405,headers:{...headers,allow:"POST"}});
  let p;
  try {p=await body(req);}catch(e){return error(null,-32700,e instanceof RangeError?"Request too large":"Invalid JSON", e instanceof RangeError?413:400);}
  if(!p||Array.isArray(p)||p.jsonrpc!=="2.0"||typeof p.method!=="string")return error(null,-32600,"Invalid request",400);
  const id=p.id??null;
  if(p.method==="server/discover")return result(id,{supportedVersions:["2026-07-28"],capabilities:{tools:{}},serverInfo:{name:"linear-graphql-bridge",version:"0.3.0"}});
  // Discovery has a stable schema even if the provisioning request does not carry runtime settings.
  if(p.method==="tools/list")return result(id,{tools:[...toolList,...writeTools]});
  if(p.method!=="tools/call")return error(id,-32601,"Method not found");
  // Sites authentication is the outer boundary. Fail closed for every tool if no forwarded user identity.
  if(!req.headers.get("oai-authenticated-user-id"))return error(id,-32001,"Authenticated Site user required",403);
  const name=p.params?.name; const args=p.params?.arguments??{};
  if(!args||typeof args!=="object"||Array.isArray(args))return error(id,-32602,"Invalid tool arguments");
  const {mode,keyConfigured,bridge,allowMutations=false,patch,search}=selectedBridge(env);
  const kind={bridge_status:"status",graphql_query:"query",graphql_schema:"schema",graphql_mutation:"mutation",patch_text:"patch",search:"search"}[name];
  if(!kind||!Object.hasOwn({bridge_status:1,graphql_query:1,graphql_schema:1,graphql_mutation:1,patch_text:1,search:1},name))return error(id,-32602,"Unknown tool");
  let data=kind==="status"
    ? {ok:mode!=="configuration-error",mode,keyConfigured,linearConnected:keyConfigured?null:false,mutationEnabled:allowMutations}
    : !bridge?{ok:false,code:"INVALID_SECRET_CONFIGURATION",operationState:"not_sent"}
    : kind==="query"?await bridge.query(args)
    : kind==="schema"?await bridge.schema(args)
    : kind==="search"?(search?await search(args):{ok:false,code:"SYNTHETIC_MODE",operationState:"not_sent"})
    : !allowMutations?{ok:false,code:"MUTATIONS_DISABLED",operationState:"not_sent"}
    : kind==="mutation"?await bridge.mutation(args):await patch(args);
  const envelope=d=>({content:[{type:"text",text:JSON.stringify(d)}],isError:!d.ok});
  const out=envelope(data);
  const resultUtf16=JSON.stringify(out).length;
  if(resultUtf16>MAX_RESULT_UTF16){
    const bounded=boundToolResult({...data,_envelopeBudgetExceeded:true},{kind,maxUtf16:MAX_RESULT_UTF16});
    data=bounded.code==="RESULT_TOO_LARGE"&&bounded!==data?{...bounded,resultUtf16}
      :{ok:false,code:"RESULT_TOO_LARGE",resultUtf16,maxResultUtf16:MAX_RESULT_UTF16,
        operationState:data.operationState??(kind==="mutation"||kind==="patch"?"possibly_applied":"read_failed"),
        ...(kind==="mutation"||kind==="patch"?{retrySafe:false}:{})};
    return result(id,envelope(data));
  }
  return result(id,out);
}};
