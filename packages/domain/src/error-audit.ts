export function sanitizeAuditMessage(value:unknown,max=1200):string {
 const text=typeof value==='string'?value:value instanceof Error?value.message:'An error occurred';
 return text.replace(/(?:postgres(?:ql)?|redis):\/\/[^\s]+/gi,'[connection redacted]')
 .replace(/(https?:\/\/)[^/\s@]+@/gi,'$1[credentials redacted]@')
 .replace(/Bearer\s+[^\s,;]+/gi,'Bearer [redacted]')
 .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g,'[token redacted]')
 .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,'[reference redacted]')
 .replace(/\b(password|passwd|pwd|token|secret|api[_ -]?key|authorization|cookie|otp|pin|account(?:[_ -]?number)?|iban|gstin)["']?\s*[:=]\s*(?:"[^"\n]*"|'[^'\n]*'|[^\s,;]+)/gi,'$1=[redacted]')
 .replace(/\b(?:sk-[A-Za-z0-9_-]{10,}|(?:AKIA|ASIA)[A-Z0-9]{16})\b/g,'[key redacted]')
 .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,'[email redacted]')
 .replace(/\b\d{2}[A-Z]{5}\d{4}[A-Z]\d[A-Z][A-Z0-9]\b/gi,'[GSTIN redacted]')
 .replace(/\b[A-Z]{5}\d{4}[A-Z]\b/gi,'[PAN redacted]')
 .replace(/(?:\+?91[ -]?)?\b\d[\d -]{8,}\d\b/g,'[number redacted]')
 .replace(/(https?:\/\/[^\s?]+)\?[^\s]*/gi,'$1?[query redacted]')
 .replace(/[\r\n]+/g,' ').slice(0,max);
}
export function sanitizeAuditPath(value:unknown):string {
 if(typeof value!=='string')return '';
 let path=value.split('?')[0].split('#')[0];
 if(/^https?:\/\//i.test(path)){try{path=new URL(path).pathname;}catch{return '';}}
 if(!path.startsWith('/'))return '';
 return path.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi,':id').replace(/\b(?:SO|SCART|SRT|PO|LOT|WAD|SRL)-[A-Za-z0-9-]+/gi,':id').replace(/\b\d{5,}\b/g,':id').slice(0,200);
}
