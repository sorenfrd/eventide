#!/bin/bash
set -e
cd ~/Desktop/eventide
echo "🔧 Applying final fixes..."

node << 'ENDSCRIPT'
const fs = require('fs');
const f = 'src/app/page.jsx';
let c = fs.readFileSync(f, 'utf8');

// ═══════════════════════════════════════
// FIX 1: Event persistence — use lazy initializer
// so useState reads from localStorage BEFORE first render.
// This prevents the useEffect from clobbering saved data.
// ═══════════════════════════════════════

// Replace eventsList and curEventId state init with lazy initializers
c = c.replace(
  "const[eventsList,setEventsList]=useState([{id:'ev-default',name:event.name,date:event.date,endDate:event.endDate,location:event.location,description:event.description}]);",
  "const[eventsList,setEventsList]=useState(()=>{try{const s=localStorage.getItem('ev_list');if(s){const p=JSON.parse(s);if(p.length)return p}}catch(e){}return[{id:'ev-default',name:'TechForward Summit 2026',date:'2026-03-15',endDate:'2026-03-15',location:'Austin Convention Center, TX',description:''}]});"
);

c = c.replace(
  "const[curEventId,setCurEventId]=useState('ev-default');",
  "const[curEventId,setCurEventId]=useState(()=>{try{return localStorage.getItem('ev_cur')||'ev-default'}catch(e){return'ev-default'}});"
);

// Remove the duplicate load in useEffect (the one that overwrites on init)
// This line was reading ev_list AFTER the useEffect persistence already ran
c = c.replace(
  "try{const el=localStorage.getItem('ev_list');if(el){const parsed=JSON.parse(el);if(parsed.length)setEventsList(parsed)};const ec=localStorage.getItem('ev_cur');if(ec)setCurEventId(ec)}catch(e){}\n    setLoaded(true);",
  "setLoaded(true);"
);

// Also cache the CURRENT event data on page unload so switching back works
// Add beforeunload handler
c = c.replace(
  "useEffect(()=>{try{localStorage.setItem('ev_cur',curEventId)}catch(e){}},[curEventId]);",
  `useEffect(()=>{try{localStorage.setItem('ev_cur',curEventId)}catch(e){}},[curEventId]);
  useEffect(()=>{const save=()=>{try{const cache=JSON.parse(localStorage.getItem('ev_cache')||'{}');cache[curEventId]={event,speakers,sessions,attendees,announcements,documents,sTypes,tags,aC,aL,aF};localStorage.setItem('ev_cache',JSON.stringify(cache))}catch(e){}};window.addEventListener('beforeunload',save);return()=>window.removeEventListener('beforeunload',save)});`
);

// On init, restore cached data for current event
c = c.replace(
  "setLoaded(true);\n  })()},[]);",
  `try{const ec=localStorage.getItem('ev_cur');const cache=JSON.parse(localStorage.getItem('ev_cache')||'{}');if(ec&&cache[ec]){const cd=cache[ec];if(cd.event)setEvent(cd.event);if(cd.speakers?.length)setSpeakers(cd.speakers);if(cd.sessions?.length)setSessions(cd.sessions);if(cd.attendees?.length)setAttendees(cd.attendees);if(cd.announcements)setAnnouncements(cd.announcements);if(cd.documents)setDocuments(cd.documents);if(cd.sTypes?.length)setSTypes(cd.sTypes);if(cd.tags?.length)setTags(cd.tags);if(cd.aC)setAC(cd.aC);if(cd.aL)setAL(cd.aL);if(cd.aF)setAF(cd.aF)}}catch(e){}
    setLoaded(true);
  })()},[]);`
);

// ═══════════════════════════════════════
// FIX 2: Button placement — Sessions and Speakers headers
// Move add buttons to same row as title (right side)
// ═══════════════════════════════════════

// SPEAKERS: Move button from below search to the header row
c = c.replace(
  `return <div><div className="ph"><div><div className="pt">Speakers</div><div className="ps">{speakers.length} registered</div></div>
    <div style={{display:'flex',gap:10,alignItems:'center',flexWrap:'wrap'}}><div className="sbar">{I.search}<input placeholder="Search..." value={search} onChange={e=>setSearch(e.target.value)}/></div><div className="tabs" style={{marginBottom:0}}><div className={\`tab\${view==='grid'?' act':''}\`} onClick={()=>setView('grid')}>{I.grid}</div><div className={\`tab\${view==='list'?' act':''}\`} onClick={()=>setView('list')}>{I.list}</div></div><button className="btn btn-p" onClick={()=>setModal(true)}>{I.plus} Add</button></div></div>`,
  `return <div><div className="ph"><div><div className="pt">Speakers</div><div className="ps">{speakers.length} registered</div></div><div style={{display:'flex',gap:10,alignItems:'center'}}><div className="sbar">{I.search}<input placeholder="Search..." value={search} onChange={e=>setSearch(e.target.value)}/></div><button className="btn btn-p" onClick={()=>setModal(true)}>{I.plus} Add</button></div></div>
    <div style={{display:'flex',gap:8,marginBottom:16}}><div className="tabs"><div className={\`tab\${view==='grid'?' act':''}\`} onClick={()=>setView('grid')}>{I.grid}</div><div className={\`tab\${view==='list'?' act':''}\`} onClick={()=>setView('list')}>{I.list}</div></div></div>`
);

// SESSIONS: Move button to header row, keep filters below
c = c.replace(
  `return <div><div className="ph"><div><div className="pt">Sessions</div><div className="ps">{sessions.length} session{sessions.length!==1?'s':''}</div></div>
    <div style={{display:'flex',gap:10,alignItems:'center',flexWrap:'wrap'}}><div className="sbar">{I.search}<input placeholder="Search sessions..." value={search} onChange={e=>setSearch(e.target.value)}/></div><button className="btn btn-p" onClick={()=>setModal(true)}>{I.plus} New</button></div></div>`,
  `return <div><div className="ph"><div><div className="pt">Sessions</div><div className="ps">{sessions.length} session{sessions.length!==1?'s':''}</div></div><div style={{display:'flex',gap:10,alignItems:'center'}}><div className="sbar">{I.search}<input placeholder="Search sessions..." value={search} onChange={e=>setSearch(e.target.value)}/></div><button className="btn btn-p" onClick={()=>setModal(true)}>{I.plus} New</button></div></div>`
);

// LABELS: Nothing to move — the add buttons are per-subsection which makes sense.
// Just keep the header clean as is.

// ═══════════════════════════════════════
// FIX 3: Session docs — add to SessionForm
// (only if not already added by previous patch)
// ═══════════════════════════════════════

if (!c.includes('Session Documents')) {
  // Add documents props to SessionForm
  c = c.replace(
    'function SessionForm({session,speakers,sTypes,tags,onSave,onClose}){',
    'function SessionForm({session,speakers,sTypes,tags,onSave,onClose,documents,setDocuments,doSave}){'
  );

  // Add docs section before save buttons
  const oldSaveBtn = `    <div className="factions"><button className="btn btn-s" onClick={onClose}>Cancel</button><button className="btn btn-p" onClick={()=>{if(f.title)onSave({...f,id:f.id||` + '`ss-${uid()}`' + `,signups:f.signups||[]})}}>{session?'Update':'Create'}</button></div></>;\n}`;
  const newSaveBtn = `    {session&&documents&&<div style={{marginTop:8,paddingTop:12,borderTop:'1px solid var(--b1)'}}>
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
  c = c.replace(oldSaveBtn, newSaveBtn);

  // Pass docs to SessionForm calls
  c = c.replace(
    '<SessionForm session={modal===true?null:modal} speakers={speakers} sTypes={sTypes} tags={tags} onSave={save} onClose={()=>setModal(null)}/>',
    '<SessionForm session={modal===true?null:modal} speakers={speakers} sTypes={sTypes} tags={tags} onSave={save} onClose={()=>setModal(null)} documents={documents} setDocuments={setDocuments} doSave={doSave}/>'
  );
  
  c = c.replace(
    'function SessionsPage({sessions,speakers,setSessions,sTypes,tags,doSave}){',
    'function SessionsPage({sessions,speakers,setSessions,sTypes,tags,doSave,documents,setDocuments}){'
  );
  
  c = c.replace(
    "{page==='sessions'&&<SessionsPage sessions={sessions} speakers={speakers} setSessions={setSessions} sTypes={sTypes} tags={tags} doSave={doSave}/>}",
    "{page==='sessions'&&<SessionsPage sessions={sessions} speakers={speakers} setSessions={setSessions} sTypes={sTypes} tags={tags} doSave={doSave} documents={documents} setDocuments={setDocuments}/>}"
  );
}

// Write
fs.writeFileSync(f, c, 'utf8');

// Verify
const out = fs.readFileSync(f, 'utf8');
const checks = [
  ["localStorage.getItem('ev_list')", 'Lazy init eventsList'],
  ["localStorage.getItem('ev_cur')", 'Lazy init curEventId'],
  ['beforeunload', 'Save on page close'],
  ['ev_cache', 'Cache restore on init'],
  ['Session Documents', 'Session docs in form'],
  ['Attach File', 'Attach file button'],
];
let ok = true;
for (const [s,l] of checks) {
  const found = out.includes(s);
  console.log((found ? '✓' : '❌') + ' ' + l);
  if (!found) ok = false;
}

// Check button placement
const spkHeader = out.includes('Speakers</div><div className="ps">{speakers.length} registered</div></div><div style={{display:\'flex\',gap:10');
const sesHeader = out.includes('Sessions</div><div className="ps">{sessions.length}');
console.log((spkHeader ? '✓' : '❌') + ' Speakers button in header row');
console.log((sesHeader ? '✓' : '❌') + ' Sessions header exists');

const ob = (out.match(/{/g)||[]).length;
const cb = (out.match(/}/g)||[]).length;
console.log('\nBraces: ' + ob + '/' + cb + ' diff=' + (ob-cb));
console.log(ok && ob===cb ? '✅ ALL FIXES APPLIED' : '⚠️ CHECK ABOVE');
ENDSCRIPT

echo ""
echo "Deploy:"
echo "  git add . && git commit -m 'Fix event persist, buttons, session docs' && git push"
