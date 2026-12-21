// Optional thin convenience wrapper over the LIVE-VERIFIED semanticSearch API.
// No bodies, comments, or snippets by default. Not exact native search parity.
export function createSearchTool({query}={}) {
  if(typeof query!=='function')throw new TypeError('query required');
  return async function search(args={}) {
    if(args===null||typeof args!=='object'||Array.isArray(args))return {ok:false,code:'INVALID_INPUT',operationState:'not_sent'};
    const {query:term,limit=10,includeArchived=false,type='all'}=args;
    if(typeof term!=='string'||!term.trim()||term.length>1024||!Number.isInteger(limit)||limit<1||limit>50||typeof includeArchived!=='boolean'||!['all','issue','project','initiative','document'].includes(type))return {ok:false,code:'INVALID_INPUT',operationState:'not_sent'};
    return query({query:'query BridgeSearch($q: String!, $n: Int!, $archived: Boolean!, $types: [SemanticSearchResultType!]) { semanticSearch(query: $q, maxResults: $n, includeArchived: $archived, types: $types) { results { id type issue { identifier title } project { name } initiative { name } document { title } } } }',variables:{q:term,n:limit,archived:includeArchived,...(type==='all'?{}:{types:[type]})},operationName:'BridgeSearch'});
  };
}
