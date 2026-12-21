'use strict';
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const crypto = require('node:crypto'), readline = require('node:readline');

const TOKEN_FIELDS = ['input_tokens','cached_input_tokens','output_tokens','reasoning_output_tokens','total_tokens','cache_write_input_tokens'];
const finite = x => typeof x === 'number' && Number.isFinite(x) ? x : null;
const safeLabel = x => typeof x === 'string' && /^[a-zA-Z0-9_.:-]{1,100}$/.test(x) ? x : null;
const timestamp = x => typeof x === 'string' && Number.isFinite(Date.parse(x)) ? new Date(Date.parse(x)).toISOString() : null;
const tokens = (x,prefix) => Object.fromEntries(TOKEN_FIELDS.map(k=>[prefix+k,finite(x?.[k])]));
const limits = (x,prefix) => ({[prefix+'_used']:finite(x?.used_percent),[prefix+'_reset']:finite(x?.resets_at),[prefix+'_minutes']:finite(x?.window_minutes)});
const defaultRoot = () => path.join(process.env.CODEX_HOME || path.join(os.homedir(),'.codex'),'sessions');

function listFiles(root,files=[]) {
  for(const e of fs.readdirSync(root,{withFileTypes:true})) {
    const p=path.join(root,e.name);
    if(e.isSymbolicLink()) continue;
    if(e.isDirectory()) listFiles(p,files);
    else if(e.isFile()&&e.name.endsWith('.jsonl')) files.push(p);
  }
  return files.sort();
}
async function extract(root=defaultRoot()) {
  // A fresh random HMAC key per extraction; raw identifiers and the key are never exported.
  const key=crypto.randomBytes(32);
  const pseudonym=x=>crypto.createHmac('sha256',key).update(String(x)).digest('hex').slice(0,24);
  const rows=[],turns=[],usage=[],fileStats=[];
  let bad=0,invalidTimestamp=0,empty=0,failed=0;
  const files=listFiles(root);
  for(const file of files) {
    let id=pseudonym(path.relative(root,file)),model=null,effort=null,turn=null,seen=0,first=null,last=null,size=null;
    const lr=[],lt=[],lu=[];
    try {
      size=fs.statSync(file).size;
      if(!size){empty++;continue;}
      // Freeze the initial byte boundary; active sessions may append during the read.
      const stream=fs.createReadStream(file,{end:size-1});
      for await(const line of readline.createInterface({input:stream,crlfDelay:Infinity})) {
        if(!line.trim()) continue;
        let r;try{r=JSON.parse(line);}catch{bad++;continue;}
        const p=r?.payload;if(!p||typeof p!=='object') continue;
        if(r.type==='session_meta'){const raw=p.id||p.session_id;if(typeof raw==='string') id=pseudonym(raw);}
        const ts=timestamp(r.timestamp);
        if(!ts){invalidTimestamp++;continue;}
        if(r.type==='turn_context') {
          model=safeLabel(p.model);effort=safeLabel(p.effort??p.reasoning_effort);
          if(typeof p.turn_id==='string') turn=pseudonym(p.turn_id);
        }
        if(p.type==='thread_settings_applied') {
          const t=p.thread_settings||{};
          if(Object.hasOwn(t,'model')) model=safeLabel(t.model);
          if(Object.hasOwn(t,'reasoning_effort'))effort=safeLabel(t.reasoning_effort);
        }
        if(p.type==='task_started') {
          turn=typeof p.turn_id==='string'?pseudonym(p.turn_id):null;
          lt.push({turn,ts,event:'start',model,effort});
        }
        if(p.type==='task_complete'||p.type==='turn_aborted') {
          lt.push({turn:typeof p.turn_id==='string'?pseudonym(p.turn_id):turn,ts,event:p.type==='task_complete'?'complete':'aborted',model,effort});
        }
        if(r.type==='token_usage_record') {
          lu.push({turn:typeof p.turn_id==='string'?pseudonym(p.turn_id):turn,ts,model:safeLabel(p.model)||model,effort:safeLabel(p.effort)||effort,response:typeof p.response_id==='string'?pseudonym(p.response_id):null,...tokens(p.usage,'request_')});
        }
        if(p.type==='token_count') {
          const i=p.info||{},rate=p.rate_limits||{};
          lr.push({turn,ts,model,effort,...tokens(i.total_token_usage,'cum_'),...tokens(i.last_token_usage,'last_'),
            includes_reasoning:typeof i.last_usage_includes_reasoning==='boolean'?i.last_usage_includes_reasoning:null,
            context_window:finite(i.model_context_window),...limits(rate.primary,'primary'),...limits(rate.secondary,'secondary'),
            limit_id:safeLabel(rate.limit_id)});
          seen++;first??=ts;last=ts;
        }
      }
      for(const r of lr)rows.push({...r,session:id});for(const r of lt)turns.push({...r,session:id});for(const r of lu)usage.push({...r,session:id});
      fileStats.push({session:id,bytes:size,events:seen,first,last,changed_during_read:fs.statSync(file).size!==size});
    } catch { failed++; } // Do not echo file names or parse contents.
  }
  const sorted=a=>a.sort((a,b)=>a.ts.localeCompare(b.ts));
  const unique=(a,fn)=>{const m=new Map();for(const r of a){const k=fn(r);if(k===null||!m.has(k))m.set(k??Symbol(),r);}return [...m.values()];};
  const snapshotKey=r=>JSON.stringify([r.session,r.turn,r.ts,r.model,r.effort,r.limit_id,...TOKEN_FIELDS.map(k=>r['cum_'+k]),r.primary_used,r.primary_reset,r.primary_minutes,r.secondary_used,r.secondary_reset,r.secondary_minutes]);
  const cleanRows=unique(sorted(rows),snapshotKey);
  const cleanTurns=unique(sorted(turns),r=>JSON.stringify([r.session,r.turn,r.ts,r.event]));
  const cleanUsage=unique(sorted(usage),r=>r.response===null?null:JSON.stringify([r.session,r.response]));
  return {format_version:1,rows:cleanRows,turns:cleanTurns,usage:cleanUsage,fileStats,coverage:{files:files.length,empty,failed,bad,invalidTimestamp,duplicateSnapshots:rows.length-cleanRows.length,duplicateRequests:usage.length-cleanUsage.length}};
}
module.exports={extract,defaultRoot,TOKEN_FIELDS};
