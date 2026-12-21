'use strict';
const CORE=['input_tokens','cached_input_tokens','output_tokens','reasoning_output_tokens','total_tokens'];
const ms=x=>Date.parse(x);
const num=x=>typeof x==='number'&&Number.isFinite(x);
const sum=(a,k)=>a.reduce((v,r)=>v+(num(r[k])?r[k]:0),0);
const div=(a,b,m=1)=>num(a)&&num(b)&&b>0?m*a/b:null;
const median=a=>{const x=a.filter(num).sort((a,b)=>a-b);return x.length?(x[(x.length-1)>>1]+x[x.length>>1])/2:null};
const key=(...x)=>JSON.stringify(x);
const group=(rows,fn)=>{let m=new Map();for(const r of rows){const k=fn(r);if(!m.has(k))m.set(k,[]);m.get(k).push(r);}return m;};
const counts=a=>Object.fromEntries([...group(a,x=>x)].map(([k,v])=>[k,v.length]));
function phaseAt(ts,boundaries) {
  const t=ms(ts);for(let i=boundaries.length-1;i>=0;i--) if(t>=ms(boundaries[i].at))return boundaries[i].label;return boundaries.length?'before':'all';
}
function sameWindow(a,b,k,drift=120) {
  const ar=a[k+'_reset'],br=b[k+'_reset'],au=a[k+'_used'],bu=b[k+'_used'],am=a[k+'_minutes'],bm=b[k+'_minutes'];
  return [ar,br,au,bu,am,bm].every(num)&&am>0&&am===bm&&a.limit_id===b.limit_id&&
    au>=0&&au<=100&&bu>=au&&bu<=100&&Math.abs(ar-br)<=drift&&ms(b.ts)<Math.max(ar,br)*1000+1000;
}
function counterDelta(a,b) {return Object.fromEntries(CORE.map(k=>[k,num(a['cum_'+k])&&num(b['cum_'+k])?b['cum_'+k]-a['cum_'+k]:null]));}
function validCounters(c) {return CORE.every(k=>num(c[k])&&c[k]>=0)&&c.cached_input_tokens<=c.input_tokens&&c.reasoning_output_tokens<=c.output_tokens&&c.total_tokens===c.input_tokens+c.output_tokens;}
function saturated(r,windows) {return windows.some(k=>r[k+'_used']>=100);}
function localRequests(usage,start,end,session,includeStart=false) {
  const a=ms(start),b=ms(end);
  let lo=0,hi=usage.length;
  while(lo<hi){const mid=(lo+hi)>>1,t=ms(usage[mid].ts);if(t<a||(!includeStart&&t===a))lo=mid+1;else hi=mid;}
  const out=[];for(let i=lo;i<usage.length&&ms(usage[i].ts)<=b;i++){const r=usage[i];if(r.session!==session&&r.request_input_tokens>0)out.push(r);}
  return out;
}
function snapshotSpan(a,b,opt,usage) {
  const d=counterDelta(a,b);
  return {session:a.session,turn:a.turn,model:a.model,effort:a.effort,phase:phaseAt(a.ts,opt.boundaries),limit_id:a.limit_id,
    start:a.ts,end:b.ts,seconds:(ms(b.ts)-ms(a.ts))/1000,...d,
    uncached_input:num(d.input_tokens)&&num(d.cached_input_tokens)?d.input_tokens-d.cached_input_tokens:null,
    nonreason_output:num(d.output_tokens)&&num(d.reasoning_output_tokens)?d.output_tokens-d.reasoning_output_tokens:null,
    primary_minutes:a.primary_minutes,secondary_minutes:a.secondary_minutes,
    primary_delta:num(a.primary_used)&&num(b.primary_used)?b.primary_used-a.primary_used:null,
    secondary_delta:sameWindow(a,b,'secondary',opt.resetDrift)?b.secondary_used-a.secondary_used:null,
    overlap_other_local:localRequests(usage,a.ts,b.ts,a.session).length>0};
}
function summarize(a) {
  const out={n:a.length};
  for(const k of ['primary_delta','input_tokens','cached_input_tokens','uncached_input','output_tokens','nonreason_output','reasoning_output_tokens','seconds'])out[k]=sum(a,k);
  const sec=a.filter(x=>num(x.secondary_delta));
  out.secondary_n=sec.length;out.secondary_delta=sec.length?sum(sec,'secondary_delta'):null;
  out.cache_pct=div(out.cached_input_tokens,out.input_tokens,100);
  out.primary_pp_per_m_input=div(out.primary_delta,out.input_tokens,1e6);
  out.secondary_pp_per_m_input=sec.length?div(out.secondary_delta,sum(sec,'input_tokens'),1e6):null;
  return out;
}
function matchBlocks(base,other) {
  const v=r=>[r.cached_input_tokens,r.uncached_input,r.nonreason_output,r.reasoning_output_tokens];
  const compatible=(a,b)=>a.session===b.session&&a.model===b.model&&a.effort===b.effort&&a.limit_id===b.limit_id&&a.primary_minutes===b.primary_minutes&&a.secondary_minutes===b.secondary_minutes;
  let result=[];
  for(const b of other) {
    const cand=base.filter(a=>compatible(a,b)).map(a=>{const ratios=v(a).map((x,i)=>(v(b)[i]+1)/(x+1));return {a,ratios,dist:Math.sqrt(ratios.reduce((s,r)=>s+Math.log(r)**2,0))};}).filter(x=>x.ratios.every(r=>r>=0.5&&r<=2)).sort((a,b)=>a.dist-b.dist);
    if(cand.length){const {a,ratios,dist}=cand[0];result.push({old:a,new:b,ratios,distance:dist,pp_ratio:div(b.primary_delta,a.primary_delta),per_input_ratio:div(div(b.primary_delta,b.input_tokens),div(a.primary_delta,a.input_tokens))});}
  }
  return result;
}
function analyze(data,opts={}) {
  const opt={boundaries:[],minPP:3,maxGap:180,resetDrift:120,primaryOnly:false,...opts};
  const windows=opt.primaryOnly?['primary']:['primary','secondary'];
  const usage=[...(data.usage||[])].sort((a,b)=>ms(a.ts)-ms(b.ts)),rows=data.rows||[],turnEvents=data.turns||[];
  const intervals=[],blocks=[],exclude={};
  for(const [,rs] of group(rows,r=>r.session)) {
    rs.sort((a,b)=>ms(a.ts)-ms(b.ts));
    let begin=null,end=null,n=0;
    function flush(){
      if(begin&&end&&n){const span=snapshotSpan(begin,end,opt,usage);span.events=n+1;span.status=span.total_tokens<=0?'zero_tokens':span.overlap_other_local?'other_local_overlap':span.primary_delta<opt.minPP?'below_threshold':'eligible_local_only';blocks.push(span);}
      begin=end=null;n=0;
    }
    for(let i=1;i<rs.length;i++){
      const a=rs[i-1],b=rs[i],d=counterDelta(a,b);
      const why=[];
      if(!a.turn||a.turn!==b.turn)why.push('cross_turn');
      if(!a.model||!a.effort||a.model!==b.model||a.effort!==b.effort)why.push('model_effort_change');
      if(phaseAt(a.ts,opt.boundaries)!==phaseAt(b.ts,opt.boundaries))why.push('phase_boundary');
      if(!windows.every(k=>sameWindow(a,b,k,opt.resetDrift)))why.push('rate_reset_or_invalid');
      if(saturated(a,windows)||saturated(b,windows))why.push('saturated');
      if(!validCounters(d))why.push('counter_invalid');
      if(ms(b.ts)-ms(a.ts)>opt.maxGap*1000||ms(b.ts)<ms(a.ts))why.push('gap');
      const r=snapshotSpan(a,b,opt,usage);
      if(r.overlap_other_local)why.push('other_local_overlap');
      if(why.length){r.status=why.join(';');for(const w of why)exclude[w]=(exclude[w]||0)+1;flush();}
      else {
        r.status=d.total_tokens===0?(r.primary_delta===0&&(!num(r.secondary_delta)||r.secondary_delta===0)?'duplicate':'quota_only'):'eligible';
        if(!begin)begin=a;end=b;n++;
      }
      intervals.push(r);
    }
    flush();
  }
  // Same turn/request details are useful even when an account-level quota delta is not attributable.
  const labeled=new Map((opt.labels||[]).map(r=>[key(r.session,r.turn),r.category]));
  const snapshotGroups=group(rows,r=>key(r.session,r.turn)),requestGroups=group(usage,r=>key(r.session,r.turn));
  const turns=[];
  for(const [k,ev] of group(turnEvents.filter(r=>r.turn),r=>key(r.session,r.turn))) {
    const start=ev.find(r=>r.event==='start'),end=[...ev].reverse().find(r=>r.event==='complete'||r.event==='aborted');
    if(!start)continue;
    const [session,turn]=JSON.parse(k);
    const sr=(snapshotGroups.get(k)||[]).filter(r=>ms(r.ts)>=ms(start.ts)&&(!end||ms(r.ts)<=ms(end.ts))).sort((a,b)=>ms(a.ts)-ms(b.ts));
    const pr=(requestGroups.get(k)||[]).filter(r=>ms(r.ts)>=ms(start.ts)&&(!end||ms(r.ts)<=ms(end.ts)));
    const a=sr[0],b=sr.at(-1);
    const model=pr[0]?.model??start.model,effort=pr[0]?.effort??start.effort;
    const other=localRequests(usage,start.ts,end?.ts??b?.ts??start.ts,session,true),review=other.filter(r=>r.model==='codex-auto-review');
    const t={session,turn,category:labeled.get(k)||'unclassified',phase:phaseAt(start.ts,opt.boundaries),
      start:start.ts,end:end?.ts??null,state:end?.event??'unknown',model,effort,requests:pr.length,snapshots:sr.length,
      primary_minutes:a?.primary_minutes??null,secondary_minutes:a?.secondary_minutes??null,limit_id:a?.limit_id??null,
      other_local_requests:other.length,auto_review_requests:review.length,other_nonreview_requests:other.length-review.length};
    for(const f of CORE){t[f]=pr.length&&pr.every(r=>num(r['request_'+f]))?sum(pr,'request_'+f):null;t['auto_review_'+f]=review.length&&review.every(r=>num(r['request_'+f]))?sum(review,'request_'+f):review.length?null:0;}
    t.uncached_input=num(t.input_tokens)&&num(t.cached_input_tokens)?t.input_tokens-t.cached_input_tokens:null;
    t.nonreason_output=num(t.output_tokens)&&num(t.reasoning_output_tokens)?t.output_tokens-t.reasoning_output_tokens:null;
    t.cache_pct=div(t.cached_input_tokens,t.input_tokens,100);
    t.input_per_request=div(t.input_tokens,t.requests);
    t.reason_per_request=div(t.reasoning_output_tokens,t.requests);
    t.primary_delta=a&&b&&a!==b&&num(a.primary_used)&&num(b.primary_used)?b.primary_used-a.primary_used:null;
    t.secondary_delta=a&&b&&a!==b&&sameWindow(a,b,'secondary',opt.resetDrift)?b.secondary_used-a.secondary_used:null;
    t.snapshot_input_delta=a&&b?counterDelta(a,b).input_tokens:null;
    let reasons=[];
    if(sr.length<2)reasons.push('insufficient_snapshots');
    if(!pr.length||!validCounters(t))reasons.push('missing_or_invalid_request_usage');
    if(!model||!effort||pr.some(r=>r.model!==model||r.effort!==effort)||sr.some(r=>r.model!==model||r.effort!==effort))reasons.push('mixed_or_unknown_model_effort');
    if(sr.some((r,i)=>i>0&&!windows.every(w=>sameWindow(sr[i-1],r,w,opt.resetDrift))))reasons.push('window_change');
    if(sr.some(r=>saturated(r,windows)))reasons.push('saturated');
    if(sr.some((r,i)=>i>0&&!validCounters(counterDelta(sr[i-1],r))))reasons.push('counter_invalid');
    if(end?.event!=='complete')reasons.push('not_complete');
    if(end&&phaseAt(end.ts,opt.boundaries)!==t.phase)reasons.push('phase_boundary');
    if(other.length)reasons.push('other_local_request');
    t.quota_status=reasons.join(';')||'candidate_no_known_local_overlap';
    t.workflow_quota_status=reasons.filter(x=>x!=='other_local_request'||t.other_nonreview_requests>0).join(';')||'observed_stable_including_possible_auto_review';
    turns.push(t);
  }
  const selected=x=>(!opt.session||x.session===opt.session)&&(!opt.model||x.model===opt.model)&&(!opt.effort||x.effort===opt.effort);
  const eligible=blocks.filter(x=>x.status==='eligible_local_only'&&selected(x));
  const groupKey=r=>key(r.phase,r.model,r.effort,r.limit_id,r.primary_minutes,r.secondary_minutes);
  const summaryGroups=Object.fromEntries([...group(eligible,groupKey)].map(([k,v])=>[k,summarize(v)]));
  const sensitivity=[0,1,3,5,10].map(min=>({minPP:min,groups:Object.fromEntries([...group(blocks.filter(x=>selected(x)&&x.total_tokens>0&&!x.overlap_other_local&&x.primary_delta>=min),groupKey)].map(([k,v])=>[k,summarize(v)]))}));
  const turnGroups=Object.fromEntries([...group(turns.filter(selected),r=>key(r.category,r.phase,r.model,r.effort,r.limit_id,r.primary_minutes,r.secondary_minutes))].map(([k,v])=>{
    const workflow=v.filter(r=>r.workflow_quota_status==='observed_stable_including_possible_auto_review');
    const strict=v.filter(r=>r.quota_status==='candidate_no_known_local_overlap');
    return [k,{n:v.length,workflow_n:workflow.length,strict_n:strict.length,requests_median:median(workflow.map(r=>r.requests)),input_median:median(workflow.map(r=>r.input_tokens)),uncached_median:median(workflow.map(r=>r.uncached_input)),reasoning_median:median(workflow.map(r=>r.reasoning_output_tokens)),workflow_primary_pp_median:median(workflow.map(r=>r.primary_delta)),strict_primary_pp_median:median(strict.map(r=>r.primary_delta)),auto_review_requests_median:median(workflow.map(r=>r.auto_review_requests))}];
  }));
  const pairs=opt.compare?matchBlocks(eligible.filter(r=>r.phase===opt.compare[0]),eligible.filter(r=>r.phase===opt.compare[1])):[];
  const ratio=pairs.map(r=>r.per_input_ratio).filter(num);
  const summary={format_version:1,coverage:data.coverage,settings:{boundaries:opt.boundaries,minPP:opt.minPP,maxGap:opt.maxGap,resetDrift:opt.resetDrift,primaryOnly:opt.primaryOnly,session:opt.session??null,model:opt.model??null,effort:opt.effort??null,compare:opt.compare??null},counts:{snapshots:rows.length,requests:usage.length,turnEvents:turnEvents.length,intervals:intervals.length,interval_status:counts(intervals.map(r=>r.status)),block_status:counts(blocks.map(r=>r.status)),exclude},sessions:[...group(rows,r=>r.session)].map(([id,v])=>({id,snapshots:v.length,first:v[0]?.ts,last:v.at(-1)?.ts})),summaryGroups,sensitivity,turnGroups,comparisons:{matches:pairs.length,median_ratio:median(ratio),min:ratio.length?Math.min(...ratio):null,max:ratio.length?Math.max(...ratio):null},warnings:['Quota changes are account-level observations, not individual request prices. No detected local overlap does not prove account isolation.','Primary/secondary window durations are measured, not assumed to be 5 hours/week. Missing required windows are excluded.','Partial reads, recording gaps, unknown log formats, delayed/rounded quota and shared-device use limit attribution.','Turn request totals include the first request; first-to-last quota snapshots may exclude some of that charge.','Output tokens include reasoning in the analyzed schema; do not add reasoning again.','Matched samples may reuse a baseline and are not independent or randomized.']};
  if(!usage.length)summary.warnings.push('No request-usage records found; overlap and per-turn request analysis may be incomplete.');
  return {summary,intervals,blocks,turns,pairs};
}
module.exports={analyze,sameWindow,counterDelta,validCounters};
