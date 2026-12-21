// Host-independent prototype. No HTTP listener, no caller authentication here.
// Install only behind verified owner authentication. No automatic retries.
const ENDPOINT = 'https://api.linear.app/graphql';
const encoder = new TextEncoder();
const bytes = s => encoder.encode(s).length;
const typeRef = n => `kind name${n ? ` ofType { ${typeRef(n-1)} }` : ''}`;
const arg = `name description defaultValue type { ${typeRef(8)} }`;
const field = `name description isDeprecated deprecationReason args { ${arg} } type { ${typeRef(8)} }`;
const schemaIndex = `query BridgeSchemaIndex { __schema { queryType { name } mutationType { name } types { name kind } } }`;
const rootIndex = kind => `query BridgeRootIndex { __schema { ${kind}Type { name fields(includeDeprecated:true) { name isDeprecated } } } }`;
const details = `query BridgeType($name:String!) { __type(name:$name) { kind name description fields(includeDeprecated:true) { ${field} } inputFields { ${arg} } enumValues(includeDeprecated:true) { name description isDeprecated deprecationReason } interfaces { name kind } possibleTypes { name kind } } }`;
const limits = ['x-ratelimit-requests-limit','x-ratelimit-requests-remaining','x-ratelimit-requests-reset','x-complexity','x-ratelimit-complexity-limit','x-ratelimit-complexity-remaining','x-ratelimit-complexity-reset','x-ratelimit-endpoint-requests-limit','x-ratelimit-endpoint-requests-remaining','x-ratelimit-endpoint-requests-reset','x-ratelimit-endpoint-name','retry-after'];
function fault(code, message, extra={}) { return {ok:false,code,message,...extra}; }
function plain(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function positive(n,name) { if(!Number.isSafeInteger(n)||n<=0) throw new Error(`Invalid ${name}`); }
function replaceSecret(value,key) {
  if(typeof value==='string') return value.split(key).join('[REDACTED]');
  if(Array.isArray(value)) return value.map(v=>replaceSecret(v,key));
  if(plain(value)) return Object.fromEntries(Object.entries(value).map(([k,v])=>[k.split(key).join('[REDACTED]'),replaceSecret(v,key)]));
  return value;
}

// Parser must be graphql-js parse (adapter below); injecting it enables offline tests.
export function createBridge({apiKey,parse,fetchImpl=(...args)=>globalThis.fetch(...args),allowMutations=false,
  timeoutMs=20000, maxUpstreamBytes=8*1024*1024, maxResultBytes=256*1024,
  maxRequestBytes=512*1024, maxInternalRequestBytes=maxRequestBytes, now=Date.now}={}) {
  if(typeof apiKey!=='string'||!apiKey.trim()||/[\r\n]/.test(apiKey)) throw new Error('LINEAR_API_KEY missing or invalid');
  if(typeof parse!=='function'||typeof fetchImpl!=='function') throw new Error('Parser/fetch required');
  for(const [v,n] of [[timeoutMs,'timeoutMs'],[maxUpstreamBytes,'maxUpstreamBytes'],[maxResultBytes,'maxResultBytes'],[maxRequestBytes,'maxRequestBytes'],[maxInternalRequestBytes,'maxInternalRequestBytes']]) positive(v,n);
  if(maxResultBytes<2048) throw new Error('maxResultBytes must be >=2048');
  const safe = value => replaceSecret(value,apiKey);
  function bounded(result, kind) {
    const sanitized=safe(result);
    const size=bytes(JSON.stringify(sanitized));
    return size<=maxResultBytes?sanitized:fault('RESULT_TOO_LARGE','Narrow selected fields or page size. Do not retry a mutation without checking its state.',{resultBytes:size,maxResultBytes,operationState:kind==='mutation'?'possibly_applied':'read_completed',...(kind==='mutation'?{retrySafe:false}:{})});
  }
  async function request(input, kind, requestBudget=maxRequestBytes) {
    const state=kind==='mutation'?'possibly_applied':'read_failed';
    const unknown={operationState:state,...(kind==='mutation'?{retrySafe:false}:{})};
    let body;
    try { body=JSON.stringify(input); } catch { return fault('INVALID_INPUT','Variables must be JSON serializable.',{operationState:'not_sent'}); }
    if(bytes(body)>requestBudget) return fault('REQUEST_TOO_LARGE','Reduce request size.',{operationState:'not_sent'});
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),timeoutMs);
    let status,rate={};
    try {
      const response=await fetchImpl(ENDPOINT,{method:'POST',redirect:'manual',headers:{'Content-Type':'application/json',Authorization:apiKey},body,signal:controller.signal});
      status=response.status;
      // Refuse redirect responses without forwarding the secret or exposing Location.
      if(status>=300&&status<400) {
        await response.body?.cancel();
        return fault('UPSTREAM_REDIRECT','The fixed Linear API endpoint returned a redirect; not followed.',{status,...unknown});
      }
      rate=Object.fromEntries(limits.flatMap(k=>{const v=response.headers.get(k);return v===null?[]:[[k,v]];}));
      if(!response.body) return fault('EMPTY_RESPONSE','No response body.',{status,rate,...unknown});
      const reader=response.body.getReader(); let count=0; const decoder=new TextDecoder('utf-8',{fatal:true}); let text='';
      try {
        while(true){const {done,value}=await reader.read();if(done)break;count+=value.byteLength;if(count>maxUpstreamBytes){controller.abort();return fault('UPSTREAM_TOO_LARGE','Upstream response exceeds internal read budget.',{maxUpstreamBytes,status,rate,...unknown});}text+=decoder.decode(value,{stream:true});}
        text+=decoder.decode();
      } finally {reader.releaseLock();}
      let payload; try {payload=JSON.parse(text);} catch {return fault('INVALID_RESPONSE','Upstream returned invalid JSON.',{status,rate,...unknown});}
      if(!plain(payload)||(!Object.hasOwn(payload,'data')&&!Array.isArray(payload.errors))) return fault('INVALID_RESPONSE','Unexpected GraphQL envelope.',{status,rate,...unknown});
      const errors=Array.isArray(payload.errors)?payload.errors:[];
      const limited=status===429||errors.some(e=>e?.extensions?.code==='RATELIMITED');
      if(limited||!response.ok||errors.length) return {ok:false,code:limited?'RATE_LIMITED':errors.length?'GRAPHQL_ERRORS':'HTTP_ERROR',status,rate,data:payload.data??null,errors,...unknown};
      // Transport success is not the same as domain-specific mutation success.
      return {ok:true,status,rate,data:payload.data,operationState:kind==='mutation'?'response_received':'read_completed',...(kind==='mutation'?{retrySafe:false}:{})};
    } catch (err) {
      const message=typeof err?.message==='string'?err.message:'';
      // Return only an allowlisted category, never raw error messages or headers.
      const reason=/illegal invocation|incompatible receiver/i.test(message)?'fetch_receiver'
        :/network.*not allowed|egress|outbound|blocked|disallowed|permission denied/i.test(message)?'network_policy'
        :/cannot resolve|enotfound|dns/i.test(message)?'dns'
        :/certificate|\btls\b/i.test(message)?'tls'
        :/redirect/i.test(message)?'redirect'
        :'unclassified';
      return fault(controller.signal.aborted?'TIMEOUT_OR_ABORT':'TRANSPORT_ERROR','Upstream operation did not return a usable response.',{status,rate,reason,...unknown});
    }
    finally {clearTimeout(timer);}
  }
  function validate(input,kind) {
    if(!plain(input)||typeof input.query!=='string'||!input.query.trim()||(input.variables!==undefined&&!plain(input.variables))||(input.operationName!==undefined&&typeof input.operationName!=='string'))return fault('INVALID_INPUT','Provide query and optional JSON object variables / operationName.',{operationState:'not_sent'});
    if(kind==='mutation'&&!allowMutations)return fault('MUTATIONS_DISABLED','Mutation execution disabled on server.',{operationState:'not_sent'});
    if(bytes(input.query)>maxRequestBytes)return fault('REQUEST_TOO_LARGE','Reduce operation size.',{operationState:'not_sent'});
    try {
      const doc=parse(input.query);const ops=doc.definitions.filter(d=>d.kind==='OperationDefinition');
      // Explicit contract: one operation plus fragments; no mixed documents.
      if(ops.length!==1||ops[0].operation!==kind||doc.definitions.some(d=>!['OperationDefinition','FragmentDefinition'].includes(d.kind)))return fault('OPERATION_NOT_ALLOWED',`Exactly one ${kind} operation (plus fragments) is required.`,{operationState:'not_sent'});
      if(input.operationName!==undefined&&ops[0].name?.value!==input.operationName)return fault('OPERATION_NAME_MISMATCH','operationName does not match the document.',{operationState:'not_sent'});
    }catch{return fault('INVALID_GRAPHQL','GraphQL parse failed.',{operationState:'not_sent'});}
    return null;
  }
  async function run(input,kind){const err=validate(input,kind);if(err)return err;const {query,variables,operationName}=input;return bounded(await request({query,variables,operationName},kind),kind);}
  // Cache only small metadata indexes in this instance, never workspace bodies.
  const cache=new Map();
  async function index(key,query){const hit=cache.get(key);if(hit&&now()-hit.time<300000)return hit.result;const result=await request({query},'query');if(result.ok)cache.set(key,{time:now(),result});return result;}
  async function schema(input={}){
    if(!plain(input))return fault('INVALID_INPUT','Expected object.');
    const {mode='search',kind='type',search='',name,offset=0,limit=50}=input;
    if(!['search','detail'].includes(mode)||!['type','query','mutation'].includes(kind)||typeof search!=='string'||search.length>200||!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>100)return fault('INVALID_INPUT','Invalid schema mode, kind, search, offset or limit.');
    if(mode==='search'){
      const result=await index(kind,kind==='type'?schemaIndex:rootIndex(kind));if(!result.ok)return bounded(result,'query');
      const sc=result.data?.__schema;if(!sc)return fault('SCHEMA_UNAVAILABLE','Introspection schema not returned.');
      const all=kind==='type'?sc.types:sc[`${kind}Type`]?.fields;
      if(!Array.isArray(all))return fault('SCHEMA_UNAVAILABLE','Requested schema index unavailable.');
      const matches=all.filter(x=>typeof x.name==='string'&&x.name.toLowerCase().includes(search.toLowerCase())).sort((a,b)=>a.name.localeCompare(b.name));
      return bounded({ok:true,kind,total:matches.length,offset,nextOffset:offset+limit<matches.length?offset+limit:null,items:matches.slice(offset,offset+limit),rate:result.rate},'query');
    }
    if(typeof name!=='string'||!/^[_A-Za-z][_0-9A-Za-z]*$/.test(name))return fault('INVALID_INPUT','Provide an exact GraphQL type or root field name.');
    let typeName=name;
    if(kind!=='type'){const result=await index('type',schemaIndex);if(!result.ok)return bounded(result,'query');typeName=result.data?.__schema?.[`${kind}Type`]?.name;if(!typeName)return fault('SCHEMA_UNAVAILABLE','Root type unavailable.');}
    const result=await request({query:details,variables:{name:typeName}},'query');if(!result.ok)return bounded(result,'query');const type=result.data?.__type;if(!type)return fault('NOT_FOUND','Type not found.');
    if(kind!=='type'){const found=type.fields?.find(x=>x.name===name);return found?bounded({ok:true,kind,rootType:typeName,field:found,rate:result.rate},'query'):fault('NOT_FOUND','Field not found.');}
    // Page top-level arrays independently; deeply nested reference wrappers capped at 8.
    const {fields,inputFields,enumValues,interfaces,possibleTypes,...meta}=type;
    const sections=Object.fromEntries(Object.entries({fields,inputFields,enumValues,interfaces,possibleTypes}).filter(([,v])=>Array.isArray(v)).map(([k,v])=>[k,{total:v.length,nextOffset:offset+limit<v.length?offset+limit:null,items:v.slice(offset,offset+limit)}]));
    return bounded({ok:true,kind,meta,offset,sections,rate:result.rate},'query');
  }
  // Internal only: use the same AST and mutation gate, but not the output cap.
  const internalRequest=(kind,input)=>{
    const err=validate(input,kind);
    if(err) return err;
    const {query,variables,operationName}=input;
    return request({query,variables,operationName},kind,maxInternalRequestBytes);
  };
  return {query:input=>run(input,'query'),mutation:input=>run(input,'mutation'),schema,internalRequest};
}
