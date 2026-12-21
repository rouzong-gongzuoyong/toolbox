// Independent patch core for the existing authenticated Sites Bridge.
// Pure text operations: no network, no Markdown reformatting, no persistence.
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const record = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const nonempty = x => typeof x === 'string' && x.length > 0;
const specs = Object.freeze({
  replace: {required:['old_string','new_string'], optional:['replace_all']},
  replace_range: {required:['from','to','new_string'], optional:[]},
  insert_before: {required:['anchor','text'], optional:[]},
  insert_after: {required:['anchor','text'], optional:[]},
  prepend: {required:['text'], optional:[]},
  append: {required:['text'], optional:[]},
});
export class PatchError extends Error {
  constructor(code, operationIndex = null) {
    super(code); this.name = 'PatchError'; this.code = code; this.operationIndex = operationIndex;
  }
}
export function validatePatch(patch) {
  if (!Array.isArray(patch) || patch.length < 1 || patch.length > 50) throw new PatchError('INVALID_PATCH');
  for (const [i, op] of patch.entries()) {
    if (!record(op) || typeof op.op !== 'string' || !own(specs,op.op)) throw new PatchError('INVALID_OPERATION',i);
    const {required,optional} = specs[op.op];
    if (Object.keys(op).some(k=>!['op',...required,...optional].includes(k)) ||
        required.some(k=>!own(op,k) || (k==='new_string' ? typeof op[k]!=='string' : !nonempty(op[k]))) ||
        (own(op,'replace_all') && typeof op.replace_all!=='boolean')) throw new PatchError('INVALID_OPERATION',i);
  }
}
// Detect overlapping duplicate anchors too; never silently choose an occurrence.
function uniqueAt(text, needle, start, i) {
  const first=text.indexOf(needle,start);
  if(first===-1) throw new PatchError('ANCHOR_NOT_FOUND',i);
  if(text.indexOf(needle,first+1)!==-1) throw new PatchError('ANCHOR_AMBIGUOUS',i);
  return first;
}
function replaceAt(text, pos, length, replacement) {
  return text.slice(0,pos)+replacement+text.slice(pos+length);
}
export function applyPatch(original, patch) {
  if(typeof original!=='string') throw new PatchError('INVALID_CONTENT');
  validatePatch(patch);
  let text=original;
  for(const [i, op] of patch.entries()) {
    switch(op.op) {
      case 'replace': {
        if(op.replace_all===true) {
          // Explicit all-occurrences mode follows ordinary non-overlapping literal replacement.
          if(!text.includes(op.old_string)) throw new PatchError('ANCHOR_NOT_FOUND',i);
          text=text.replaceAll(op.old_string,()=>op.new_string);
        } else text=replaceAt(text,uniqueAt(text,op.old_string,0,i),op.old_string.length,op.new_string);
        break;
      }
      case 'replace_range': {
        const start=uniqueAt(text,op.from,0,i);
        const end=uniqueAt(text,op.to,start+op.from.length,i);
        text=replaceAt(text,start,end-start,op.new_string); break;
      }
      case 'insert_before': text=replaceAt(text,uniqueAt(text,op.anchor,0,i),0,op.text); break;
      case 'insert_after': text=replaceAt(text,uniqueAt(text,op.anchor,0,i)+op.anchor.length,0,op.text); break;
      case 'prepend': text=op.text+text; break;
      case 'append': text+=op.text; break;
    }
  }
  return text;
}
