import {initializeApp} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {getAuth,signInWithEmailAndPassword,onAuthStateChanged,signOut} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {getFirestore,collection,getDocs,doc,getDoc,setDoc,deleteDoc,writeBatch} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import {firebaseConfig,isFirebaseConfigured} from './firebase-config.js';
const $=id=>document.getElementById(id), lines=['O','P','Q','R','S','T','U','V','W','X','Y','Z','Z1','Z2','Sewing'], months=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
let auth,db,workers=[],records=[],tokenData=[],tokenPage=0,historyPage=0,settings={tokensPerPage:16,tokensPerRow:2};
const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const key=s=>encodeURIComponent(String(s||'').trim().toUpperCase());
const today=()=>{let d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
function toast(s){$('toast').textContent=s;$('toast').classList.add('show');setTimeout(()=>$('toast').classList.remove('show'),2600)}
function loadSettings(){settings={tokensPerPage:Math.max(1,Math.min(100,Number(localStorage.getItem('pd-tokens-per-page'))||16)),tokensPerRow:Math.max(1,Math.min(6,Number(localStorage.getItem('pd-tokens-per-row'))||2))};$('tokens-per-page').value=settings.tokensPerPage;$('tokens-per-row').value=settings.tokensPerRow;$('company-name').value=localStorage.getItem('pd-company')||''}
function options(el){el.innerHTML='<option value="">Select Line</option>'+lines.map(x=>`<option>${x}</option>`).join('')}
options($('worker-line'));options($('leave-line'));
function switchPage(p){if(!$('app').dataset.ready)return;document.querySelectorAll('.page').forEach(x=>x.hidden=x.id!=='page-'+p);document.querySelectorAll('.nav').forEach(x=>x.classList.toggle('active',x.dataset.page===p));let title={dashboard:'Dashboard',workers:'Worker',status:'Status',tokens:'Leave Token',history:'History',settings:'Settings'}[p];$('page-title').textContent=title;$('page-name').textContent=title.toUpperCase();if(p==='history')renderHistory();if(p==='workers')renderWorkers();if(p==='tokens')prepareTokens()}
document.querySelectorAll('.nav').forEach(b=>b.onclick=()=>switchPage(b.dataset.page));document.querySelectorAll('[data-goto]').forEach(b=>b.onclick=()=>switchPage(b.dataset.goto));
function findWorker(c){return workers.find(w=>w.card.toUpperCase()===String(c||'').trim().toUpperCase())}
function days(a,b){if(!a||!b)return 1;return Math.max(1,Math.round((new Date(b+'T00:00:00')-new Date(a+'T00:00:00'))/86400000)+1)}
function isSwing(section){return ['সুইং','swing','sewing'].includes(String(section||'').trim().toLowerCase())}
function updateLine(section,select,wrap){const active=isSwing(section);wrap.hidden=!active;select.required=active;if(!active)select.value=''}
$('worker-section').oninput=()=>updateLine($('worker-section').value,$('worker-line'),$('worker-line-wrap'));
$('leave-section').oninput=()=>updateLine($('leave-section').value,$('leave-line'),$('leave-line-wrap'));
// Enforce uppercase in every field where a Card Number can be entered.
// Search fields also accept names; uppercasing is harmless because matching is case-insensitive.
function bindUppercase(id){
  const el=$(id); if(!el)return;
  el.style.textTransform='uppercase';
  el.addEventListener('input',()=>{
    const start=el.selectionStart,end=el.selectionEnd;
    const upper=el.value.toUpperCase();
    if(el.value!==upper){el.value=upper;try{el.setSelectionRange(start,end)}catch{}}
  });
  el.addEventListener('change',()=>{el.value=el.value.toUpperCase()});
  el.value=el.value.toUpperCase();
}
['worker-card','leave-card','token-search','worker-search','history-search'].forEach(bindUppercase);
// Remove the old saved token heading so it cannot reappear from browser settings/cache.
try{localStorage.removeItem('pd-token-title')}catch{}
$('leave-card').onchange=()=>{let w=findWorker($('leave-card').value);if(w){$('leave-name').value=w.name;$('leave-designation').value=w.designation;$('leave-section').value=w.section;$('leave-line').value=w.line;updateLine(w.section,$('leave-line'),$('leave-line-wrap'))}};
$('leave-card').onblur=$('leave-card').onchange;
$('leave-start').onchange=$('leave-end').onchange=()=> $('leave-total').value=days($('leave-start').value,$('leave-end').value);
async function purgePreviousCalendarYears(){
  const currentYear=new Date().getFullYear();
  const yearStart=`${currentYear}-01-01`;
  const snap=await getDocs(collection(db,'leaveEntries'));
  const removals=[],trims=[];
  snap.docs.forEach(d=>{
    const r=d.data();
    const start=String(r.startDate||'');
    const end=String(r.endDate||r.startDate||'');
    if(!/^\\d{4}-\\d{2}-\\d{2}$/.test(start)||!/^\\d{4}-\\d{2}-\\d{2}$/.test(end))return;
    if(end<yearStart)removals.push(d.ref);
    else if(start<yearStart&&end>=yearStart){
      trims.push({ref:d.ref,data:{startDate:yearStart,totalDays:days(yearStart,end),updatedAt:new Date().toISOString()}});
    }
  });
  // Firestore batches are limited to 500 writes; keep each commit below that limit.
  const operations=[...removals.map(ref=>({type:'delete',ref})),...trims.map(x=>({type:'trim',...x}))];
  for(let i=0;i<operations.length;i+=450){
    const batch=writeBatch(db);
    operations.slice(i,i+450).forEach(op=>{
      if(op.type==='delete')batch.delete(op.ref);
      else batch.set(op.ref,op.data,{merge:true});
    });
    await batch.commit();
  }
  return removals.length;
}
async function reload(){
  const deletedOld=await purgePreviousCalendarYears();
  let [w,r]=await Promise.all([getDocs(collection(db,'employees')),getDocs(collection(db,'leaveEntries'))]);
  workers=w.docs.map(d=>({id:d.id,...d.data(),card:d.data().employeeCode||d.data().cardNumber||d.id,name:d.data().name||d.data().employeeName||'',designation:d.data().designation||'',section:d.data().section||'',line:d.data().line||'',joinDate:d.data().joinDate||''}));
  records=r.docs.map(d=>({...d.data(),id:d.id}));
  renderAll();
  if(deletedOld)toast(`${deletedOld}টি আগের বছরের Leave History স্বয়ংক্রিয়ভাবে মুছে ফেলা হয়েছে`);
}
function renderAll(){renderWorkers();renderHistory();renderDashboard();$('worker-cards').innerHTML=workers.map(w=>`<option value="${safe(String(w.card||'').toUpperCase())}">`).join('')}
function renderWorkers(){let q=($('worker-search').value||'').toLowerCase();$('worker-list').innerHTML=workers.filter(w=>(w.card+' '+w.name).toLowerCase().includes(q)).map(w=>`<tr><td><strong>${safe(w.card)}</strong></td><td>${safe(w.name)}</td><td>${safe(w.designation)}</td><td>${safe(w.section)}</td><td>${safe(w.line)}</td><td>${safe(w.joinDate)}</td><td class="action-cell"><button class="btn small edit-worker" data-id="${safe(w.id)}">Edit</button><button class="btn small danger delete-worker" data-id="${safe(w.id)}">Delete</button></td></tr>`).join('')||'<tr><td colspan="7">No workers found</td></tr>';document.querySelectorAll('.edit-worker').forEach(b=>b.onclick=()=>openWorker(workers.find(w=>w.id===b.dataset.id)));document.querySelectorAll('.delete-worker').forEach(b=>b.onclick=()=>deleteWorker(b.dataset.id))}
async function deleteWorker(id){
  const w=workers.find(x=>x.id===id); if(!w)return;
  const card=String(w.card||'').trim().toUpperCase();
  const related=records.filter(r=>{
    const recordCard=String(r.employeeCode||r.cardNumber||r.employeeCard||r.card||'').trim().toUpperCase();
    return recordCard===card;
  });
  if(!confirm(`আপনি কি ${w.name} (${card}) Worker-টি স্থায়ীভাবে Delete করতে চান?\nএর সঙ্গে সম্পর্কিত ${related.length}টি Leave History-ও স্থায়ীভাবে Delete হবে। এই কাজটি ফিরিয়ে আনা যাবে না।`))return;
  try{
    // Firestore batches are limited to 500 writes; keep a safety margin.
    for(let i=0;i<related.length;i+=450){
      const batch=writeBatch(db);
      related.slice(i,i+450).forEach(r=>batch.delete(doc(db,'leaveEntries',r.id)));
      await batch.commit();
    }
    await deleteDoc(doc(db,'employees',id));
    await reload(); toast(`Worker এবং ${related.length}টি Leave History Delete হয়েছে`);
  }catch(e){
    toast('Delete সম্পূর্ণ হয়নি: '+e.message);
    try{await reload()}catch{}
  }
}
function renderDashboard(){let t=today(),todayRows=records.filter(r=>r.startDate<=t&&(r.endDate||r.startDate)>=t);$('stat-workers').textContent=workers.length;$('stat-leave').textContent=todayRows.filter(r=>r.code==='CL'||r.code==='SL').length;$('stat-absent').textContent=todayRows.filter(r=>r.code==='A').length;$('recent-list').innerHTML=records.slice().sort((a,b)=>(b.startDate||'').localeCompare(a.startDate||'')).slice(0,8).map(r=>`<tr><td>${safe(r.employeeCode)}</td><td>${safe(r.employeeName)}</td><td>${safe(r.code)}</td><td>${safe(r.startDate)}</td><td>${safe(r.totalDays||1)}</td></tr>`).join('')||'<tr><td colspan="5">No records yet</td></tr>'}
function openWorker(w=null){$('worker-form').reset();$('worker-error').textContent='';$('worker-edit-id').value=w?.id||'';$('worker-modal-title').textContent=w?'Edit Worker':'Add Worker';if(w){$('worker-name').value=w.name;$('worker-card').value=String(w.card||'').toUpperCase();$('worker-designation').value=w.designation;$('worker-section').value=w.section;$('worker-line').value=w.line;$('worker-join').value=w.joinDate}updateLine($('worker-section').value,$('worker-line'),$('worker-line-wrap'));$('worker-modal').hidden=false}
$('add-worker').onclick=()=>openWorker();$('close-worker').onclick=()=>$('worker-modal').hidden=true;
$('worker-form').onsubmit=async e=>{e.preventDefault();$('worker-error').textContent='';let card=$('worker-card').value.trim().toUpperCase(),section=$('worker-section').value,line=$('worker-line').value,editId=$('worker-edit-id').value;if(isSwing(section)&&!line){$('worker-error').textContent='Swing হলে Line দিতে হবে';return}let duplicate=workers.find(w=>w.card.toUpperCase()===card&&w.id!==editId);if(duplicate){$('worker-error').textContent=`এই Card Number (${card}) দিয়ে Worker আগে থেকেই আছে।`;return}let data={employeeCode:card,name:$('worker-name').value.trim(),designation:$('worker-designation').value.trim(),section,line:isSwing(section)?line:'',joinDate:$('worker-join').value,active:true};try{let newId=key(card);await setDoc(doc(db,'employees',newId),data);if(editId&&editId!==newId)await deleteDoc(doc(db,'employees',editId));$('worker-modal').hidden=true;await reload();toast('Worker saved')}catch(e){$('worker-error').textContent='Save failed: '+e.message}};

function dateList(start,end){
 const out=[];let d=new Date(start+'T00:00:00Z'),last=new Date((end||start)+'T00:00:00Z');
 for(;d<=last;d.setUTCDate(d.getUTCDate()+1))out.push(d.toISOString().slice(0,10));
 return out;
}
function groupDates(dates){
 const sorted=[...new Set(dates)].sort(),groups=[];
 for(const date of sorted){
  const last=groups[groups.length-1];
  if(last){
   const next=new Date(last.end+'T00:00:00Z');next.setUTCDate(next.getUTCDate()+1);
   if(next.toISOString().slice(0,10)===date){last.end=date;continue}
  }
  groups.push({start:date,end:date});
 }
 return groups;
}
async function saveStatusWithoutDuplicate(payload,editId){
 const card=String(payload.employeeCode||'').trim().toUpperCase();
 const incomingDays=dateList(payload.startDate,payload.endDate);
 const employeeRecords=records.filter(r=>r.id!==editId&&recordCard(r)===card);
 const isLeave=payload.code==='CL'||payload.code==='SL';
 const absentRecords=new Map();
 const accepted=[];
 for(const date of incomingDays){
  const sameDay=employeeRecords.filter(r=>{
   const from=String(r.startDate||'');
   const to=String(r.endDate||r.startDate||'');
   return from&&date>=from&&date<=to;
  });
  if(sameDay.length===0){accepted.push(date);continue}
  // An approved leave replaces A only when every existing status on
  // that date is A. Existing CL/SL (or any other status) blocks duplicates.
  if(isLeave&&sameDay.every(r=>r.code==='A')){
   accepted.push(date);
   sameDay.forEach(r=>{
    if(!absentRecords.has(r.id))absentRecords.set(r.id,{record:r,replaced:new Set()});
    absentRecords.get(r.id).replaced.add(date);
   });
  }
 }
 const operations=[];
 // Editing a history row replaces that row; when it was an A row, the
 // remaining dates are rebuilt below from the original record.
 if(editId)operations.push({type:'delete',id:editId});
 for(const [oldId,item] of absentRecords){
  const old=item.record;
  operations.push({type:'delete',id:oldId});
  const remaining=dateList(old.startDate,old.endDate).filter(d=>!item.replaced.has(d));
  // If every absent date was approved, remaining is empty: the A history
  // document is deleted and no replacement A history is created.
  for(const range of groupDates(remaining)){
   const newId=doc(collection(db,'leaveEntries')).id;
   const {id:oldDocumentId,...oldData}=old;
   operations.push({type:'set',id:newId,data:{
    ...oldData,
    startDate:range.start,
    endDate:range.end===range.start?'':range.end,
    totalDays:days(range.start,range.end),
    updatedAt:new Date().toISOString()
   }});
  }
 }
 for(const range of groupDates(accepted)){
  const newId=doc(collection(db,'leaveEntries')).id;
  operations.push({type:'set',id:newId,data:{
   ...payload,
   startDate:range.start,
   endDate:range.end===range.start?'':range.end,
   totalDays:days(range.start,range.end)
  }});
 }
 // Delete old A history and write the replacement leave / remaining A
 // records in the same Firestore batch sequence.
 for(let i=0;i<operations.length;i+=450){
  const batch=writeBatch(db);
  operations.slice(i,i+450).forEach(op=>{
   const ref=doc(db,'leaveEntries',op.id);
   if(op.type==='delete')batch.delete(ref);
   else batch.set(ref,op.data);
  });
  await batch.commit();
 }
 return accepted.length;
}
$('leave-form').onsubmit=async e=>{
 e.preventDefault();$('form-error').textContent='';
 let card=$('leave-card').value.trim().toUpperCase(),w=findWorker(card),
 start=$('leave-start').value,end=$('leave-end').value,
 section=$('leave-section').value,line=$('leave-line').value;
 if(end&&end<start){$('form-error').textContent='End Date must be after Start Date';return}
 if(isSwing(section)&&!line){$('form-error').textContent='Swing হলে Line দিতে হবে';return}
 let editId=$('edit-id').value;
 let payload={
  employeeCode:card,employeeName:$('leave-name').value.trim(),
  designation:$('leave-designation').value.trim(),code:$('leave-code').value,
  startDate:start,endDate:end,totalDays:days(start,end),section,
  line:isSwing(section)?line:'',updatedAt:new Date().toISOString()
 };
 try{
  if(!w)await setDoc(doc(db,'employees',key(card)),{
   employeeCode:card,name:payload.employeeName,designation:payload.designation,
   section,line:payload.line,active:true
  },{merge:true});
  const savedDays=await saveStatusWithoutDuplicate(payload,editId);
  e.target.reset();$('edit-id').value='';$('leave-total').value=1;
  await reload();
  if(savedDays===0)toast('এই তারিখগুলোতে আগে থেকেই Status আছে; নতুন এন্ট্রি করা হয়নি');
  else toast(`${savedDays} দিনের Status সংরক্ষণ/আপডেট হয়েছে`);
 }catch(err){$('form-error').textContent='সংরক্ষণ করা যায়নি: '+err.message}
};
function editRecord(r){switchPage('status');$('edit-id').value=r.id;$('leave-card').value=String(r.employeeCode||r.cardNumber||'').toUpperCase();$('leave-name').value=r.employeeName;$('leave-designation').value=r.designation||'';$('leave-code').value=r.code;$('leave-start').value=r.startDate;$('leave-end').value=r.endDate||'';$('leave-total').value=r.totalDays||1;$('leave-section').value=r.section;$('leave-line').value=r.line||'';updateLine(r.section,$('leave-line'),$('leave-line-wrap'))}
async function deleteHistoryRecord(id){
 const record=records.find(r=>r.id===id);
 if(!record)return;
 // Always use the Firestore document id, never an id copied into record data.
 const documentId=record.id;
 if(!documentId){toast('এই History রেকর্ডের Document ID পাওয়া যায়নি');return}
 if(!confirm(`আপনি কি ${record.employeeName||record.employeeCode} এর ${record.code||''} তারিখ ${record.startDate||''} Leave History স্থায়ীভাবে Delete করতে চান?\nএই কাজটি ফিরিয়ে আনা যাবে না।`))return;
 try{await deleteDoc(doc(db,'leaveEntries',documentId));await reload();toast('Leave History Delete হয়েছে')}
 catch(e){toast('Delete সম্পূর্ণ হয়নি: '+e.message)}
}
function renderHistory(){let q=($('history-search').value||'').toLowerCase(),typ=$('history-type').value;let rows=records.filter(r=>(r.employeeCode+' '+r.employeeName).toLowerCase().includes(q)&&(!typ||r.code===typ)).sort((a,b)=>(b.startDate||'').localeCompare(a.startDate||''));let pages=Math.max(1,Math.ceil(rows.length/20));historyPage=Math.min(historyPage,pages-1);$('history-list').innerHTML=rows.slice(historyPage*20,historyPage*20+20).map(r=>`<tr><td>${safe(r.employeeCode)}</td><td>${safe(r.employeeName)}</td><td><b class="tag ${r.code}">${safe(r.code)}</b></td><td>${safe(r.startDate)}</td><td>${safe(r.endDate||'—')}</td><td>${safe(r.totalDays||1)}</td><td class="action-cell"><button class="btn small edit-history" data-id="${safe(r.id)}">Edit</button><button class="btn small danger delete-history" data-id="${safe(r.id)}">Delete</button></td></tr>`).join('')||'<tr><td colspan="7">No history found</td></tr>';$('history-pagination').innerHTML=`<button class="btn small" id="hist-prev" ${historyPage===0?'disabled':''}>Previous</button><span>Page ${historyPage+1} / ${pages}</span><button class="btn small" id="hist-next" ${historyPage>=pages-1?'disabled':''}>Next</button>`;document.querySelectorAll('.edit-history').forEach(b=>b.onclick=()=>editRecord(records.find(r=>r.id===b.dataset.id)));document.querySelectorAll('.delete-history').forEach(b=>b.onclick=()=>deleteHistoryRecord(b.dataset.id));$('hist-prev').onclick=()=>{historyPage--;renderHistory()};$('hist-next').onclick=()=>{historyPage++;renderHistory()}}
$('history-search').oninput=()=>{historyPage=0;renderHistory()};$('history-type').onchange=renderHistory;$('worker-search').oninput=renderWorkers;
function recordCard(r){return String(r.employeeCode||r.cardNumber||r.card||'').trim().toUpperCase()}
function aggregate(w,year){let m=Array.from({length:12},()=>({CL:0,SL:0,A:0}));records.filter(r=>recordCard(r)===String(w.card||'').trim().toUpperCase()).forEach(r=>{if(!r.startDate)return;let d=new Date(r.startDate+'T00:00:00'),end=new Date((r.endDate||r.startDate)+'T00:00:00');for(;d<=end;d.setDate(d.getDate()+1))if(d.getFullYear()===year&&m[d.getMonth()][r.code]!==undefined)m[d.getMonth()][r.code]++});return m}
function makeToken(w,year){
 let m=aggregate(w,year),sum=k=>m.reduce((s,x)=>s+x[k],0);
 const section=String(w.section||'').trim(),line=String(w.line||'').trim();
 const heading=/^quality$/i.test(section)?'QUALITY':(line?`Line-${line}`:section.toUpperCase());
 return `<article class="token"><header class="token-heading"><b class="token-card">${safe(w.card)}</b><b class="token-line">${safe(heading)}</b><b class="token-garments">${isSwing(section)?'GARMENTS<br>DIVISION':'GARMENTS<br>(UNIT-4)'}</b></header><table class="token-table"><colgroup><col class="month-col"><col><col><col></colgroup><thead><tr><th>Month</th><th>CL</th><th>SL</th><th>A</th></tr></thead><tbody>${months.map((x,i)=>`<tr><td>${x}-${year}</td><td>${m[i].CL}</td><td>${m[i].SL}</td><td>${m[i].A}</td></tr>`).join('')}<tr class="total"><td>Total:</td><td>${sum('CL')}</td><td>${sum('SL')}</td><td>${sum('A')}</td></tr></tbody></table></article>`
}
function prepareTokens(){
 tokenData=[];
 tokenPage=0;
 $('token-search').value='';
 $('token-current-year').textContent=`Calendar Year: ${new Date().getFullYear()}`;
 $('token-info').textContent='টোকেন দেখতে Card Number লিখে Search Token চাপুন।';
 renderTokenPage();
}
function searchTokens(){
 const codes=[...new Set($('token-search').value.split(/[\s,;]+/).map(x=>x.trim().toUpperCase()).filter(Boolean))];
 tokenData=codes.length?codes.map(findWorker).filter(Boolean):[];
 const missing=codes.filter(c=>!findWorker(c));
 tokenPage=0;
 $('token-current-year').textContent=`Calendar Year: ${new Date().getFullYear()}`;
 $('token-info').textContent=codes.length?`${tokenData.length} worker found${missing.length?' | Not found: '+missing.join(', '):''}`:'প্রথমে Card Number লিখুন।';
 renderTokenPage();
}
function renderTokenPage(){
 const perPageLimit=Math.min(settings.tokensPerPage,8);
 const pages=Math.ceil(tokenData.length/perPageLimit);
 if(!tokenData.length){
  $('token-pages').innerHTML='';
  $('token-pagination').innerHTML='';
  return;
 }
 let perPage=perPageLimit,columns=settings.tokensPerRow,year=new Date().getFullYear();
 tokenPage=Math.min(tokenPage,pages-1);
 let pageHtml=Array.from({length:pages},(_,p)=>{
  let subset=tokenData.slice(p*perPage,(p+1)*perPage);
  return `<section class="token-sheet ${p===tokenPage?'active-sheet':''}" style="--token-cols:${columns}"><div class="print-company">${safe(localStorage.getItem('pd-company')||'')}</div><div class="token-grid">${subset.map(w=>makeToken(w,year)).join('')}</div></section>`;
 }).join('');
 $('token-pages').innerHTML=pageHtml;
 let sheets=$('token-pages').querySelectorAll('.token-sheet');
 sheets.forEach((sheet,i)=>sheet.style.display=i===tokenPage?'block':'none');
 $('token-pagination').innerHTML=`<button class="btn small" id="tok-prev" ${tokenPage===0?'disabled':''}>Previous</button><span>Page ${tokenPage+1} / ${pages}</span><button class="btn small" id="tok-next" ${tokenPage>=pages-1?'disabled':''}>Next</button>`;
 $('tok-prev').onclick=()=>{tokenPage--;renderTokenPage()};
 $('tok-next').onclick=()=>{tokenPage++;renderTokenPage()};
}
$('find-tokens').onclick=searchTokens;$('print-tokens').onclick=()=>{if(!tokenData.length){toast('আগে Card Number দিয়ে Search করুন');return}document.querySelectorAll('.token-sheet').forEach(s=>s.style.display='block');window.print();setTimeout(renderTokenPage,300)};
$('settings-form').onsubmit=e=>{e.preventDefault();settings.tokensPerPage=Math.max(1,Math.min(100,Number($('tokens-per-page').value)||16));settings.tokensPerRow=Math.max(1,Math.min(6,Number($('tokens-per-row').value)||2));localStorage.setItem('pd-company',$('company-name').value.trim());localStorage.setItem('pd-tokens-per-page',settings.tokensPerPage);localStorage.setItem('pd-tokens-per-row',settings.tokensPerRow);tokenPage=0;renderTokenPage();toast('Settings saved')};
function maskEmail(email){if(!email)return '';let [name,domain='']=email.split('@');if(!domain)return email;let shown=name.length<=2?name[0]||'*':name.slice(0,2);return `${shown}${'*'.repeat(Math.max(2,Math.min(6,name.length-2)))}@${domain}`}
try{if(!isFirebaseConfigured)throw new Error('Firebase config is missing');let firebaseApp=initializeApp(firebaseConfig);auth=getAuth(firebaseApp);db=getFirestore(firebaseApp)}catch(err){$('login-error').textContent='Firebase চালু করা যায়নি: '+err.message}
$('login-form').onsubmit=async e=>{e.preventDefault();$('login-error').textContent='';try{await signInWithEmailAndPassword(auth,$('email').value.trim(),$('password').value)}catch(err){$('login-error').textContent=err.message}};
$('logout').onclick=()=>signOut(auth);
if(auth)onAuthStateChanged(auth,async user=>{if(!user){$('login-view').hidden=false;$('app').hidden=true;$('app').dataset.ready='';return}try{let a=await getDoc(doc(db,'admins',user.uid));if(!a.exists()||a.data().role!=='admin'||a.data().enabled!==true){await signOut(auth);$('login-error').textContent='Admin permission is missing';return}$('login-view').hidden=true;$('app').hidden=false;$('app').dataset.ready='1';$('user-label').textContent=maskEmail(user.email);$('today-label').textContent=today();loadSettings();await reload()}catch(e){toast('Data load failed: '+e.message)}});
switchPage('dashboard');
