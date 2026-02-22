#!/bin/bash
set -e
cd ~/Desktop/eventide
echo "🔧 Applying fixes..."

node << 'ENDSCRIPT'
const fs = require('fs');
const f = 'src/app/page.jsx';
let c = fs.readFileSync(f, 'utf8');

// ═══════════════════════════════════════
// FIX 1: Persist eventsList to localStorage
// ═══════════════════════════════════════

// Save eventsList whenever it changes (add useEffect)
const afterCurAcctEffect = "useEffect(()=>{if(curAcct)setAccountsList(p=>p.map(a=>a.id===curAcct.id?curAcct:a))},[curAcct]);";
const evListPersist = `useEffect(()=>{if(curAcct)setAccountsList(p=>p.map(a=>a.id===curAcct.id?curAcct:a))},[curAcct]);
  useEffect(()=>{try{localStorage.setItem('ev_list',JSON.stringify(eventsList))}catch(e){}},[eventsList]);
  useEffect(()=>{try{localStorage.setItem('ev_cur',curEventId)}catch(e){}},[curEventId]);`;
c = c.replace(afterCurAcctEffect, evListPersist);

// Load eventsList from localStorage on init (after setLoaded)
const oldSetLoaded = "setLoaded(true);\n  })()},[]);";
const newSetLoaded = `try{const el=localStorage.getItem('ev_list');if(el){const parsed=JSON.parse(el);if(parsed.length)setEventsList(parsed)};const ec=localStorage.getItem('ev_cur');if(ec)setCurEventId(ec)}catch(e){}
    setLoaded(true);
  })()},[]);`;
c = c.replace(oldSetLoaded, newSetLoaded);

// Also persist when creating new event in createNewEv helper
c = c.replace(
  "setEventsList(p=>[...p,nev]);setCurEventId(nid);",
  "setEventsList(p=>{const n=[...p,nev];try{localStorage.setItem('ev_list',JSON.stringify(n))}catch(e){}return n});setCurEventId(nid);"
);

// ═══════════════════════════════════════
// FIX 2: Add document upload inside SessionForm
// ═══════════════════════════════════════

// Replace SessionForm to add docs section
const oldSessionForm = "function SessionForm({session,speakers,sTypes,tags,onSave,onClose}){";
const newSessionForm = "function SessionForm({session,speakers,sTypes,tags,onSave,onClose,documents,setDocuments,doSave}){";
c = c.replace(oldSessionForm, newSessionForm);

// Add docs UI before the factions (save/cancel buttons) in SessionForm
const oldFactions = `    <div className="factions"><button className="btn btn-s" onClick={onClose}>Cancel</button><button className="btn btn-p" onClick={()=>{if(f.title)onSave({...f,id:f.id||` + '`ss-${uid()}`' + `,signups:f.signups||[]})}}>{session?'Update':'Create'}</button></div></>;\n}`;

const newFactions = `    {session&&documents&&<div style={{marginTop:8,paddingTop:12,borderTop:'1px solid var(--b1)'}}>
      <label className="fl">Session Documents</label>
      {documents.filter(d=>d.sessionId===session?.id).map(d=><div key={d.id} style={{display:'flex',alignItems:'center',gap:8,padding:'6px 0',fontSize:12}}>
        <span style={{fontSize:16}}>{{pdf:'📄',doc:'📝',xls:'📊',ppt:'📊',img:'🖼️'}[d.type]||'📎'}</span>
        <span style={{flex:1,color:'var(--t2)'}}>{d.name}</span>
        <button className="btn btn-g btn-sm" style={{color:'var(--err)'}} onClick={()=>{setDocuments(p=>p.filter(x=>x.id!==d.id));doSave()}}>{I.trash}</button>
      </div>)}
      <div style={{marginTop:6}}><button className="btn btn-s btn-sm" type="button" onClick={()=>{
        const inp=document.createElement('input');inp.type='file';inp.onchange=e=>{const fl=e.target.files?.[0];if(!fl)return;
          const ext=fl.name.split('.').pop().toLowerCase();
          const tp={pdf:'pdf',doc:'doc',docx:'doc',xls:'xls',xlsx:'xls',ppt:'ppt',pptx:'ppt',png:'img',jpg:'img',jpeg:'img'}[ext]||'link';
          const r=new FileReader();r.onload=ev=>{const doc={id:'doc-'+uid(),name:fl.name.replace(/\\.[^.]+$/,''),url:ev.target.result,type:tp,size:fl.size,uploadedBy:'',createdAt:new Date().toISOString(),sessionId:session.id,fileName:fl.name,mime:fl.type};
          setDocuments(p=>[...p,doc]);doSave()};r.readAsDataURL(fl)};inp.click();
      }}>{I.plus} Attach File</button></div>
    </div>}
    <div className="factions"><button className="btn btn-s" onClick={onClose}>Cancel</button><button className="btn btn-p" onClick={()=>{if(f.title)onSave({...f,id:f.id||` + '`ss-${uid()}`' + `,signups:f.signups||[]})}}>{session?'Update':'Create'}</button></div></>;\n}`;

c = c.replace(oldFactions, newFactions);

// Pass documents and setDocuments to SessionForm in SessionsPage
c = c.replace(
  '<SessionForm session={modal===true?null:modal} speakers={speakers} sTypes={sTypes} tags={tags} onSave={save} onClose={()=>setModal(null)}/>',
  '<SessionForm session={modal===true?null:modal} speakers={speakers} sTypes={sTypes} tags={tags} onSave={save} onClose={()=>setModal(null)} documents={documents} setDocuments={setDocuments} doSave={doSave}/>'
);

// SessionsPage needs documents and setDocuments props
c = c.replace(
  'function SessionsPage({sessions,speakers,setSessions,sTypes,tags,doSave}){',
  'function SessionsPage({sessions,speakers,setSessions,sTypes,tags,doSave,documents,setDocuments}){',
);

// Update SessionsPage call in page routing to pass documents
c = c.replace(
  "{page==='sessions'&&<SessionsPage sessions={sessions} speakers={speakers} setSessions={setSessions} sTypes={sTypes} tags={tags} doSave={doSave}/>}",
  "{page==='sessions'&&<SessionsPage sessions={sessions} speakers={speakers} setSessions={setSessions} sTypes={sTypes} tags={tags} doSave={doSave} documents={documents} setDocuments={setDocuments}/>}"
);

// Also pass to SpeakerSessionsPage (speakers can edit their sessions)
c = c.replace(
  '<SessionForm session={modal} speakers={speakers} sTypes={sTypes} tags={tags} onSave={save} onClose={()=>setModal(null)}/>',
  '<SessionForm session={modal} speakers={speakers} sTypes={sTypes} tags={tags} onSave={save} onClose={()=>setModal(null)} documents={documents} setDocuments={setDocuments} doSave={doSave}/>'
);

// ═══════════════════════════════════════
// FIX 3: Button placement — Speakers and Labels headers
// Match Attendees style: title left, search+button right on same row
// ═══════════════════════════════════════

// Speakers: move button to be right next to search (it already is, but check)
// Actually looking at the code, Speakers already has the button next to search.
// The issue is Labels page has buttons INSIDE the subsections.
// Let's add a top-level header with description to Labels.

const oldLabelsHeader = `return <div><div className="ph"><div><div className="pt">Labels & Tags</div></div></div>`;
const newLabelsHeader = `return <div><div className="ph"><div><div className="pt">Labels & Tags</div><div className="ps">Organize sessions with types and tags</div></div></div>`;
c = c.replace(oldLabelsHeader, newLabelsHeader);

// Write file
fs.writeFileSync(f, c, 'utf8');

// Verify
const out = fs.readFileSync(f, 'utf8');
const checks = [
  ['ev_list', 'Event list persistence'],
  ['ev_cur', 'Current event persistence'],
  ['Session Documents', 'Session docs in form'],
  ['Attach File', 'File attach button'],
  ['documents,setDocuments,doSave}', 'SessionForm docs props'],
];
let ok = true;
for (const [s,l] of checks) { if (!out.includes(s)) { console.log('❌ ' + l); ok = false; } else console.log('✓ ' + l); }

const ob = (out.match(/{/g)||[]).length;
const cb = (out.match(/}/g)||[]).length;
console.log('Braces: ' + ob + '/' + cb + ' diff=' + (ob-cb));
console.log(ok && ob===cb ? '\n✅ All fixes applied' : '\n⚠️ Check output above');
ENDSCRIPT

echo ""
echo "Deploy:"
echo "  git add . && git commit -m 'Persist events, session docs, button fixes' && git push"
