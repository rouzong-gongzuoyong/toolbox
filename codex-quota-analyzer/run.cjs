#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path');
const {extract,defaultRoot}=require('./extract.cjs'),{analyze}=require('./analyze.cjs');
const HELP='Usage: node run.cjs --out NEW_DIRECTORY [--sessions SESSION_DIRECTORY | --input extracted.json] [--boundary label=ISO8601] [--compare before,after] [--session anonymized-id] [--model NAME] [--effort NAME] [--min-pp N] [--max-gap N] [--reset-drift N] [--primary-only] [--labels labels.json]\nSee README.md for examples. Outputs are local metadata; never share them without reviewing.';
function argumentsOf(argv) {
  const result={boundaries:[]};
  for(let i=0;i<argv.length;i++){
    const a=argv[i];
    if(a==='--help'||a==='-h'){result.help=true;continue;}
    if(a==='--primary-only'){result.primaryOnly=true;continue;}
    if(!['--sessions','--input','--out','--boundary','--compare','--session','--model','--effort','--min-pp','--max-gap','--reset-drift','--labels'].includes(a)||i+1>=argv.length||argv[i+1].startsWith('--'))throw Error('Invalid argument. '+HELP);
    const value=argv[++i];
    if(a==='--boundary'){
      const eq=value.indexOf('='),label=value.slice(0,eq),at=value.slice(eq+1);
      if(eq<1||!/^[-a-zA-Z0-9_]{1,40}$/.test(label)||label==='before'||!/(?:Z|[+-]\d\d:\d\d)$/.test(at)||!Number.isFinite(Date.parse(at)))throw Error('Boundary must be a unique label=ISO8601 with timezone.');
      result.boundaries.push({label,at:new Date(Date.parse(at)).toISOString()});continue;
    }
    const k={'--min-pp':'minPP','--max-gap':'maxGap','--reset-drift':'resetDrift'}[a]||a.slice(2);
    if(Object.hasOwn(result,k))throw Error('Duplicate option.');
    if(['minPP','maxGap','resetDrift'].includes(k)){
      const n=Number(value);if(!Number.isFinite(n)||n<0||(k==='maxGap'&&n===0))throw Error('Invalid numeric option.');result[k]=n;
    }else if(k==='compare'){
      result.compare=value.split(',');if(result.compare.length!==2||result.compare[0]===result.compare[1])throw Error('Compare requires two distinct phase labels.');
    }else result[k]=value;
  }
  result.boundaries.sort((a,b)=>a.at.localeCompare(b.at));
  if(new Set(result.boundaries.map(x=>x.label)).size!==result.boundaries.length||new Set(result.boundaries.map(x=>x.at)).size!==result.boundaries.length)throw Error('Duplicate boundaries.');
  if(result.compare&&!result.compare.every(x=>['before',...result.boundaries.map(b=>b.label)].includes(x)))throw Error('Comparison refers to an unknown phase.');
  if(!result.help&&(!result.out||(result.sessions&&result.input)))throw Error(HELP);
  return result;
}
function csv(file,rows) {
  const keys=[...new Set(rows.flatMap(Object.keys))];
  // Metadata output only. Guard spreadsheet formulas in any strings.
  const fmt=v=>v==null?'':typeof v==='number'||typeof v==='boolean'?String(v):'"'+(/^[=+@\-\t\r\n]/.test(String(v))?"'":"")+String(v).replaceAll('"','""')+'"';
  fs.writeFileSync(file,keys.length?[keys.join(','),...rows.map(r=>keys.map(k=>fmt(r[k])).join(','))].join('\r\n')+'\r\n':'',{flag:'wx'});
}
const within=(child,parent)=>{const rel=path.relative(parent,child);return rel===''||(!rel.startsWith('..'+path.sep)&&rel!=='..'&&!path.isAbsolute(rel));};
function realFuturePath(p){
  let current=path.resolve(p),suffix=[];
  while(!fs.existsSync(current)){suffix.unshift(path.basename(current));const next=path.dirname(current);if(next===current)throw Error('Cannot resolve output directory.');current=next;}
  return path.join(fs.realpathSync(current),...suffix);
}
async function run(argv) {
  const opt=argumentsOf(argv);if(opt.help){console.log(HELP);return;}
  const out=realFuturePath(opt.out);
  if(fs.existsSync(out))throw Error('Choose a new output directory; existing files will not be overwritten.');
  let data;
  if(opt.input) {
    data=JSON.parse(fs.readFileSync(opt.input,'utf8'));
    if(data?.format_version!==1||!Array.isArray(data.rows)||!Array.isArray(data.usage)||!Array.isArray(data.turns)||!Array.isArray(data.fileStats))throw Error('Input is not a supported extracted metadata file.');
  } else {
    const root=fs.realpathSync(opt.sessions||defaultRoot());
    if(within(out,root))throw Error('Output must not be inside the session log directory.');
    data=await extract(root);
    if(!data.rows.length&&!data.usage.length)throw Error('No recognized Codex token metadata; check log format and sessions directory.');
  }
  if(opt.labels){
    opt.labels=JSON.parse(fs.readFileSync(opt.labels,'utf8'));
    if(!Array.isArray(opt.labels)||opt.labels.some(x=>!x||typeof x.session!=='string'||typeof x.turn!=='string'||typeof x.category!=='string'||!/^[-a-zA-Z0-9_]{1,80}$/.test(x.category)))throw Error('Labels must be a JSON array of session, turn, category (simple ASCII identifier) objects.');
    if(new Set(opt.labels.map(x=>JSON.stringify([x.session,x.turn]))).size!==opt.labels.length)throw Error('Duplicate turn labels.');
  }
  const analysis=analyze(data,opt);
  fs.mkdirSync(out,{recursive:true});
  const json=(name,x)=>fs.writeFileSync(path.join(out,name),JSON.stringify(x,null,2)+'\n',{flag:'wx'});
  if(!opt.input)json('extracted.json',data);
  csv(path.join(out,'snapshots.csv'),data.rows);csv(path.join(out,'requests.csv'),data.usage);csv(path.join(out,'file-coverage.csv'),data.fileStats);
  csv(path.join(out,'intervals.csv'),analysis.intervals);csv(path.join(out,'blocks.csv'),analysis.blocks);csv(path.join(out,'turns.csv'),analysis.turns);
  json('analysis.json',analysis.summary);json('matched-pairs.json',analysis.pairs);
  console.log(JSON.stringify({coverage:analysis.summary.coverage,counts:analysis.summary.counts,comparison:analysis.summary.comparisons,warnings:analysis.summary.warnings},null,2));
}
if(require.main===module)run(process.argv.slice(2)).catch(e=>{const safe=typeof e?.message==='string'&&/^(Invalid argument|Boundary must|Duplicate|Invalid numeric|Compare requires|Comparison refers|Usage:|Cannot resolve|Choose a new|Input is not|Output must|No recognized|Labels must)/.test(e.message)?e.message:'Analysis failed. Check the input and output and your filesystem permissions.';console.error(safe);process.exitCode=1;});
module.exports={run,argumentsOf};
