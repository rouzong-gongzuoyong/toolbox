// Apply after redaction to EVERY outgoing tool envelope, including errors.
// Count serialized UTF-16 code units, not bytes, code points, or tokens.
export const MAX_RESULT_UTF16=1_000_000;
export function boundToolResult(result,{kind='query',maxUtf16=MAX_RESULT_UTF16}={}) {
  if(!Number.isSafeInteger(maxUtf16)||maxUtf16<1024) throw new TypeError('Invalid maxUtf16');
  if(!['query','schema','mutation','patch','status','search'].includes(kind)) throw new TypeError('Invalid kind');
  let serialized;
  try {serialized=JSON.stringify(result);if(typeof serialized!=='string')throw new Error();}
  catch {return {ok:false,code:'RESULT_SERIALIZATION_FAILED',operationState:['mutation','patch'].includes(kind)?'possibly_applied':'read_failed',...(['mutation','patch'].includes(kind)?{retrySafe:false}:{})};}
  if(serialized.length<=maxUtf16)return result;
  const writing=['mutation','patch'].includes(kind);
  // Never obscure an explicit not-sent or completed/verified state; unknown
  // mutation outcomes remain possibly_applied and must never be auto-retried.
  const known=result?.operationState;
  const state=writing?(known==='not_sent'?'not_sent':known==='write_verified'?'write_verified':known==='write_acknowledged'?'write_acknowledged':'possibly_applied'):(known==='read_completed'?'read_completed':known==='not_sent'?'not_sent':'read_failed');
  return {ok:false,code:'RESULT_TOO_LARGE',resultUtf16:serialized.length,maxResultUtf16:maxUtf16,operationState:state,...(writing?{retrySafe:false}:{})};
}
