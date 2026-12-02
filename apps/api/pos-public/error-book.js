(function(){
 let sending=false,lastReport='',lastAt=0;
 async function report(message,source='Frontend',category='Runtime'){
  if(!token||sending||!message)return;const now=Date.now();if(message===lastReport&&now-lastAt<15000)return;lastReport=message;lastAt=now;sending=true;
  try{await fetch('/pos/api/error-log',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({message:String(message).slice(0,1500),source,category,path:location.pathname})})}catch{}finally{sending=false}
 }
 window.addEventListener('error',event=>report(event.message));
 window.addEventListener('unhandledrejection',event=>report(event.reason?.message||String(event.reason)));
 window.addEventListener('pos-error',event=>report(event.detail?.message,event.detail?.category==='Printer'?'Printer':'Frontend',event.detail?.category));
 async function logBook(q='',review='open'){
  if($('#modal').open)$('#modal').close();const data=await api('error-log?'+new URLSearchParams({q,review}));
  modal(`<h2>Error log book</h2><form id="errorSearch" class="row"><input name="q" placeholder="Reference, error, cashier or terminal" value="${esc(q)}" aria-label="Search errors"><select name="review"><option value="open" ${review==='open'?'selected':''}>Open errors</option><option value="all" ${review==='all'?'selected':''}>All errors</option></select><button>Search</button></form><p>${data.total} matching · Latest ${data.items.length} shown</p><div class="stack">${data.items.map(e=>`<article class="ops-card"><strong>${esc(e.source)} · ${esc(e.category)}</strong><small>${opsDate(e.at)} · ${esc(e.cashier||'Not signed in')} · ${esc(e.terminal)}</small><p style="white-space:pre-wrap">${esc(e.message)}</p><small>${esc(e.path)} ${e.status||''}<br>Ref: ${esc(e.id)}</small>${e.reviewedAt?`<p>Reviewed by ${esc(e.reviewedBy)}<br>${esc(e.note)}</p>`:`<button data-error-review="${e.id}">Add review note & resolve</button>`}</article>`).join('')||'<p>No matching errors.</p>'}</div>`);
  $('#errorSearch').onsubmit=guard(async e=>{e.preventDefault();const data=new FormData(e.target);await logBook(data.get('q'),data.get('review'))});
  document.querySelectorAll('[data-error-review]').forEach(button=>button.onclick=()=>opsForm('Review error','<label>Resolution / investigation note<textarea name="note" required></textarea></label>',async data=>{await api('error-log/review',{id:button.dataset.errorReview,note:data.note});toast('Error reviewed')}));
 }
 const more=opsMore;opsMore=function(){more();const tools=$('.counter-tools');tools.insertAdjacentHTML('beforeend',`<button id="reportPosError">${dockIcon('bill')}<span>Report error<small>Save an issue note</small></span></button>${admin()?`<button id="viewPosErrors">${dockIcon('session')}<span>Error log<small>Review recorded issues</small></span></button>`:''}`);$('#reportPosError').onclick=()=>opsForm('Note an error','<label>What happened?<textarea name="message" required maxlength="1500"></textarea></label><small>Describe the action and error. Do not enter PINs or passwords.</small>',async data=>{const result=await api('error-log',{message:data.message,source:'Manual',category:'Operator note',path:location.pathname});toast('Error noted · '+result.id.slice(0,8))});$('#viewPosErrors')?.addEventListener('click',guard(()=>logBook()))};
})();
