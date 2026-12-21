import { applyPatch, validatePatch, PatchError } from './patch.mjs';
// Confirmed read fields and update input types from live schema. Update root
// signatures are conventional Linear public API signatures; verify on deployed
// schema before enabling writes. Do not expose this internal adapter as a tool.
const targets=Object.freeze({
  issue: {field:'description', input:'IssueUpdateInput'},
  project: {field:'content', input:'ProjectUpdateInput'},
  document: {field:'content', input:'DocumentUpdateInput'},
  comment: {field:'body', input:'CommentUpdateInput'},
});
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail=(code,operationState='not_sent',extra={})=>({ok:false,code,operationState,...extra});
const uncertain=(code,extra={})=>fail(code,'possibly_applied',{retrySafe:false,...extra});
const cleanId=x=>typeof x==='string'&&uuid.test(x);
const metadata=(kind,id,oldText,newText,extra={})=>({kind,id,oldUtf16:oldText.length,newUtf16:newText.length,...extra});
// internalRequest(kind, {query,variables,operationName}) -> normalized upstream
// envelope {ok, data, operationState}. Must use existing fixed-endpoint,
// auth, timeout, upstream byte limits and write gate. It must NOT invoke a
// public MCP handler, apply the tool-output cap to internal reads, or log bodies.
// Mutation errors are never retried. All outward values are metadata only.
export function createPatchTool({internalRequest,allowMutations=false}={}) {
  if(typeof internalRequest!=='function') throw new TypeError('internalRequest required');
  async function read(kind,id) {
    const {field}=targets[kind];
    const idType=kind==='comment'?'String':'String!';
    const result=await internalRequest('query',{
      query:`query PatchRead($id: ${idType}) { ${kind}(id: $id) { id updatedAt ${field} } }`,
      variables:{id},operationName:'PatchRead'});
    if(!result?.ok) return null;
    const data=result.data?.[kind];
    if(!data||!cleanId(data.id)||typeof data.updatedAt!=='string'||!(typeof data[field]==='string'||data[field]===null)) return null;
    return {id:data.id,updatedAt:data.updatedAt,raw:data[field],text:data[field]??''};
  }
  async function safeRead(kind,id) {try{return await read(kind,id);}catch{return null;}}
  return async function patchText(args) {
    // Gate first; never turn the patch helper into a write path around readonly mode.
    if(!allowMutations) return fail('MUTATIONS_DISABLED');
    if(!record(args)||Object.keys(args).some(k=>!['kind','id','patch'].includes(k))||typeof args.kind!=='string'||!own(targets,args.kind)||typeof args.id!=='string'||!args.id.trim()||(args.kind==='comment'&&!cleanId(args.id))) return fail('INVALID_INPUT');
    const {kind,id,patch}=args;
    try{validatePatch(patch);}catch(e){return fail(e instanceof PatchError?e.code:'INVALID_PATCH','not_sent',{operationIndex:e.operationIndex??null});}
    const before=await safeRead(kind,id);
    if(!before) return fail('TARGET_READ_FAILED');
    if(cleanId(id)&&id.toLowerCase()!==before.id.toLowerCase()) return fail('TARGET_MISMATCH');
    let desired;
    try{desired=applyPatch(before.text,patch);}catch(e){return fail(e instanceof PatchError?e.code:'PATCH_FAILED','not_sent',{operationIndex:e.operationIndex??null});}
    const info=metadata(kind,before.id,before.text,desired,{operations:patch.length});
    if(desired===before.text) return {ok:true,operationState:'not_sent',changed:false,verified:true,...info};
    // Live ProjectUpdateInput.content and DocumentUpdateInput.content ignore empty strings/null.
    if(['project','document'].includes(kind)&&desired==='') return fail('EMPTY_CONTENT_UNSUPPORTED','not_sent',info);
    // Optimistic preflight: detects an intervening observable change, NOT an
    // atomic CAS. External clients may still write between check and mutation.
    const current=await safeRead(kind,before.id);
    if(!current) return fail('PREWRITE_READ_FAILED','not_sent',info);
    if(current.id!==before.id||current.updatedAt!==before.updatedAt||current.raw!==before.raw) return fail('CONTENT_CHANGED','not_sent',info);
    const {field,input}=targets[kind]; const mutation=`${kind}Update`;
    let result;
    try{result=await internalRequest('mutation',{
      query:`mutation PatchWrite($id: String!, $input: ${input}!) { ${mutation}(id: $id, input: $input) { success } }`,
      variables:{id:before.id,input:{[field]:desired}},operationName:'PatchWrite'});
    }catch{return uncertain('WRITE_RESPONSE_UNKNOWN',info);}
    if(!result?.ok) return result?.operationState==='not_sent'?fail('WRITE_NOT_SENT','not_sent',info):uncertain('WRITE_RESPONSE_UNKNOWN',info);
    if(result.data?.[mutation]?.success!==true) return uncertain('WRITE_NOT_CONFIRMED',info);
    // Verify actual persisted text internally; do not ship old/new bodies to chat.
    const after=await safeRead(kind,before.id);
    if(!after||after.id!==before.id) return fail('WRITE_VERIFICATION_UNAVAILABLE','write_acknowledged',{...info,retrySafe:false,verified:false});
    if(after.text!==desired) return fail('WRITE_VERIFICATION_MISMATCH','write_acknowledged',{...info,retrySafe:false,verified:false,actualUtf16:after.text.length,updatedAt:after.updatedAt});
    return {ok:true,operationState:'write_verified',changed:true,verified:true,...info,updatedAt:after.updatedAt};
  };
}
