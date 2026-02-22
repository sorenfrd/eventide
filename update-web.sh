#!/bin/bash
set -e
cd ~/Desktop/eventide
echo "🔧 Applying updates..."

node << 'ENDSCRIPT'
const fs = require('fs');
const f = 'src/app/page.jsx';
let c = fs.readFileSync(f, 'utf8');

// ═══════════════════════════════════════
// 1. EDITABLE ANNOUNCEMENTS
// ═══════════════════════════════════════
const annStart = c.indexOf("// ═══ ACTIVITY FEED ═══");
const annEnd = c.indexOf("// ═══ DOCUMENTS ═══");
if (annStart!==-1 && annEnd!==-1) {
  c = c.substring(0, annStart) + `// ═══ ACTIVITY FEED ═══
function AnnouncementsPage({announcements,setAnnouncements,doSave,curUser,isAdmin}){
  const[modal,setModal]=useState(null);const[title,setTitle]=useState('');const[body,setBody]=useState('');const[editId,setEditId]=useState(null);
  const save=()=>{if(!title)return;if(editId){setAnnouncements(p=>p.map(a=>a.id===editId?{...a,title,body}:a));setEditId(null)}else{setAnnouncements(p=>[{id:'ann-'+uid(),title,body,author:curUser.name,createdAt:new Date().toISOString(),pinned:false},...p])}setTitle('');setBody('');setModal(null);doSave()};
  const del=id=>{setAnnouncements(p=>p.filter(x=>x.id!==id));doSave()};
  const pin=id=>{setAnnouncements(p=>p.map(x=>x.id===id?{...x,pinned:!x.pinned}:x));doSave()};
  const edit=a=>{setTitle(a.title);setBody(a.body||'');setEditId(a.id);setModal(true)};
  const fmtD=d=>{try{const dt=new Date(d),now=new Date(),diff=now-dt;if(diff<3600000)return Math.max(1,Math.floor(diff/60000))+'m ago';if(diff<86400000)return Math.floor(diff/3600000)+'h ago';return dt.toLocaleDateString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}catch(e){return''}};
  const sorted=[...announcements.filter(a=>a.pinned),...announcements.filter(a=>!a.pinned)];
  return <div><div className="ph"><div><div className="pt">Activity Feed</div><div className="ps">{announcements.length} update{announcements.length!==1?'s':''}</div></div>{isAdmin&&<button className="btn btn-p" onClick={()=>{setEditId(null);setTitle('');setBody('');setModal(true)}}>{I.plus} Post Update</button>}</div>
    {sorted.length===0&&<div style={{textAlign:'center',padding:60,color:'var(--t3)'}}><div style={{fontSize:36,opacity:.3,marginBottom:8}}>📢</div><div style={{fontSize:14}}>No announcements yet</div></div>}
    {sorted.map(a=><div key={a.id} className="card" style={{marginBottom:10,borderLeft:a.pinned?'3px solid var(--acc)':'3px solid transparent'}}>
      <div style={{display:'flex',alignItems:'flex-start',gap:12}}>
        <div style={{width:36,height:36,borderRadius:10,background:a.pinned?'rgba(0,190,153,.12)':'var(--s2)',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0,fontSize:14}}>{a.pinned?'📌':'📢'}</div>
        <div style={{flex:1,minWidth:0}}>
          <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:4}}><span style={{fontFamily:'var(--fontD)',fontSize:15,fontWeight:700}}>{a.title}</span>{a.pinned&&<span className="tag" style={{background:'rgba(0,190,153,.12)',color:'var(--acc)',fontSize:8}}>Pinned</span>}</div>
          {a.body&&<div style={{fontSize:13,color:'var(--t2)',lineHeight:1.6,whiteSpace:'pre-wrap'}}>{a.body}</div>}
          <div style={{display:'flex',alignItems:'center',gap:8,marginTop:8,fontSize:11,color:'var(--t3)'}}><span>{a.author}</span><span>·</span><span>{fmtD(a.createdAt)}</span></div>
        </div>
        {isAdmin&&<div style={{display:'flex',gap:3,flexShrink:0}}><button className="btn btn-g btn-sm" onClick={()=>edit(a)}>{I.edit}</button><button className="btn btn-g btn-sm" onClick={()=>pin(a.id)}>{a.pinned?'📌':'📍'}</button><button className="btn btn-g btn-sm" style={{color:'var(--err)'}} onClick={()=>del(a.id)}>{I.trash}</button></div>}
      </div>
    </div>)}
    {modal&&<Modal title={editId?'Edit Announcement':'Post Announcement'} onClose={()=>{setModal(null);setEditId(null);setTitle('');setBody('')}}>
      <div className="fg"><label className="fl">Title *</label><input className="fi" value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. Schedule Update"/></div>
      <div className="fg"><label className="fl">Message</label><textarea className="fta" value={body} onChange={e=>setBody(e.target.value)} placeholder="Share details, updates, or reminders..." style={{minHeight:100}}/></div>
      <div className="factions"><button className="btn btn-s" onClick={()=>{setModal(null);setEditId(null)}}>Cancel</button><button className="btn btn-p" onClick={save}>{editId?'Update':'Post'}</button></div>
    </Modal>}
  </div>;
}

` + c.substring(annEnd);
}

// ═══════════════════════════════════════
// 2. DASHBOARD — KPI only for admin/owner, no schedule
// ═══════════════════════════════════════
const dashStart = c.indexOf("function DashboardPage(");
const dashEnd = c.indexOf("\nfunction SpeakersPage(");
if (dashStart!==-1 && dashEnd!==-1) {
  c = c.substring(0, dashStart) + `function DashboardPage({speakers,sessions,attendees,sTypes}){
  const ck=attendees.filter(a=>a.checkedIn).length;
  const tracks=[...new Set(sessions.map(s=>s.track))];
  const totalSignups=attendees.reduce((s,a)=>s+(a.signups||[]).length,0);
  return <div><div className="ph"><div><div className="pt">Dashboard</div></div></div>
    <div className="sgrid">
      <div className="sc" style={{borderTop:'2px solid var(--acc)'}}><div className="sl">Sessions</div><div className="sv" style={{color:'var(--acc)'}}>{sessions.length}</div><div className="ss2">{tracks.length} track{tracks.length!==1?'s':''}</div></div>
      <div className="sc" style={{borderTop:'2px solid var(--acc2)'}}><div className="sl">Speakers</div><div className="sv" style={{color:'var(--acc2)'}}>{speakers.length}</div></div>
      <div className="sc" style={{borderTop:'2px solid var(--acc3)'}}><div className="sl">Attendees</div><div className="sv" style={{color:'var(--acc3)'}}>{attendees.length}</div><div className="ss2">{ck} checked in</div></div>
      <div className="sc" style={{borderTop:'2px solid var(--ok)'}}><div className="sl">Check-in Rate</div><div className="sv" style={{color:'var(--ok)'}}>{attendees.length?Math.round(ck/attendees.length*100):0}%</div></div>
      <div className="sc" style={{borderTop:'2px solid #F77F00'}}><div className="sl">Registrations</div><div className="sv" style={{color:'#F77F00'}}>{totalSignups}</div><div className="ss2">{sessions.length?Math.round(totalSignups/sessions.length*10)/10:0} avg/session</div></div>
    </div>
    {sessions.length===0&&<div style={{textAlign:'center',padding:'40px 20px',color:'var(--t3)'}}><div style={{fontSize:40,marginBottom:12,opacity:.3}}>🚀</div><div style={{fontSize:14,fontWeight:600,color:'var(--t2)',marginBottom:4}}>Welcome to Eventide</div><div style={{fontSize:12,lineHeight:1.6}}>Get started by adding sessions, speakers, and attendees via the sidebar.</div></div>}
  </div>;
}
` + c.substring(dashEnd);
}

// ═══════════════════════════════════════
// 3. SPEAKER NAV — add browse sessions, my schedule, same as attendee + editing
// ═══════════════════════════════════════
c = c.replace(
  "{section:'My Event'},{id:'speaker-sessions',label:'My Sessions',icon:I.layers},{id:'announcements',label:'Updates',icon:I.megaphone},{id:'documents',label:'Documents',icon:I.folder},{id:'speaker-profile',label:'My Profile',icon:I.user},",
  "{section:'My Event'},{id:'my-schedule',label:'My Schedule',icon:I.dashboard},{id:'browse',label:'Browse Sessions',icon:I.layers},{id:'speaker-sessions',label:'Edit My Sessions',icon:I.edit},{id:'announcements',label:'Updates',icon:I.megaphone},{id:'documents',label:'Documents',icon:I.folder},{id:'speaker-profile',label:'My Profile',icon:I.user},"
);

// Speaker landing page should be my-schedule
c = c.replace(
  "setPage(user.role==='attendee'?'my-schedule':user.role==='speaker'?'speaker-sessions':'dashboard')",
  "setPage(user.role==='attendee'?'my-schedule':user.role==='speaker'?'my-schedule':'dashboard')"
);
// Do it for both occurrences
c = c.replace(
  "setPage(user.role==='attendee'?'my-schedule':user.role==='speaker'?'speaker-sessions':'dashboard')",
  "setPage(user.role==='attendee'?'my-schedule':user.role==='speaker'?'my-schedule':'dashboard')"
);

// Make my-schedule and browse available for speakers too
c = c.replace(
  "{page==='my-schedule'&&<AttendeeSchedulePage sessions={sessions} speakers={speakers} sTypes={sTypes} tags={tags} event={event} curUser={curUser} attendees={attendees} setAttendees={setAttendees} doSave={doSave}/>}",
  "{(page==='my-schedule')&&<AttendeeSchedulePage sessions={sessions} speakers={speakers} sTypes={sTypes} tags={tags} event={event} curUser={curUser} attendees={attendees} setAttendees={setAttendees} doSave={doSave}/>}"
);
c = c.replace(
  "{page==='browse'&&<AttendeeBrowsePage sessions={sessions} speakers={speakers} sTypes={sTypes} tags={tags} curUser={curUser} attendees={attendees} setAttendees={setAttendees} doSave={doSave}/>}",
  "{(page==='browse')&&<AttendeeBrowsePage sessions={sessions} speakers={speakers} sTypes={sTypes} tags={tags} curUser={curUser} attendees={attendees} setAttendees={setAttendees} doSave={doSave}/>}"
);

// ═══════════════════════════════════════
// 4. SESSION REGISTRATION LIMITS — add capacity to SessionForm + enforce in browse
// ═══════════════════════════════════════

// Add capacity field to SessionForm (after breakout # field)
c = c.replace(
  `<div className="fg"><label className="fl">Breakout #</label><input className="fi" type="number" min="0" value={f.breakoutNum} onChange={e=>set('breakoutNum',parseInt(e.target.value)||0)}/></div></div>`,
  `<div className="fg"><label className="fl">Breakout #</label><input className="fi" type="number" min="0" value={f.breakoutNum} onChange={e=>set('breakoutNum',parseInt(e.target.value)||0)}/></div><div className="fg"><label className="fl">Registration Limit</label><input className="fi" type="number" min="0" value={f.capacity||0} onChange={e=>set('capacity',parseInt(e.target.value)||0)} placeholder="0 = unlimited"/><div style={{fontSize:10,color:'var(--t3)',marginTop:3}}>Set to 0 for unlimited registrations</div></div></div>`
);

// Update AttendeeBrowsePage to show limits and enforce them
const browseSignupOld = `<button className={\`btn btn-sm \${isSignedUp?'btn-s':'btn-p'}\`} onClick={()=>isSignedUp?unsignup(s.id):signup(s.id)}>{isSignedUp?'✓ Registered':'Sign Up'}</button>`;
const regCount = `{const regCount=attendees.filter(a=>(a.signups||[]).includes(s.id)).length;const isFull=s.capacity>0&&regCount>=s.capacity;return <div style={{display:'flex',flexDirection:'column',alignItems:'flex-end',gap:3,flexShrink:0}}>{s.capacity>0&&<span style={{fontSize:10,color:isFull?'var(--err)':'var(--t3)'}}>{regCount}/{s.capacity}</span>}<button className={\`btn btn-sm \${isSignedUp?'btn-s':isFull?'btn-s':'btn-p'}\`} onClick={()=>isSignedUp?unsignup(s.id):(!isFull&&signup(s.id))} disabled={!isSignedUp&&isFull}>{isSignedUp?'✓ Registered':isFull?'Full':'Sign Up'}</button></div>}`;
c = c.replace(browseSignupOld, regCount);

// ═══════════════════════════════════════
// 5. SHOW REGISTERED ATTENDEES — in session rows for admin/speaker
// Update SessionsPage to accept attendees prop and show reg count
// ═══════════════════════════════════════
c = c.replace(
  'function SessionsPage({sessions,speakers,setSessions,sTypes,tags,doSave,documents,setDocuments}){',
  'function SessionsPage({sessions,speakers,setSessions,sTypes,tags,doSave,documents,setDocuments,attendees}){'
);
c = c.replace(
  "{page==='sessions'&&<SessionsPage sessions={sessions} speakers={speakers} setSessions={setSessions} sTypes={sTypes} tags={tags} doSave={doSave} documents={documents} setDocuments={setDocuments}/>}",
  "{page==='sessions'&&<SessionsPage sessions={sessions} speakers={speakers} setSessions={setSessions} sTypes={sTypes} tags={tags} doSave={doSave} documents={documents} setDocuments={setDocuments} attendees={attendees}/>}"
);

// Add registered count + expand to session rows
// Find the session row and add reg count after speakers
const oldSessionRow = `{spks.length>0&&<span style={{fontSize:10,color:'var(--t3)'}}>· {spks.map(x=>x.name).join(', ')}</span>}`;
const newSessionRow = `{spks.length>0&&<span style={{fontSize:10,color:'var(--t3)'}}>· {spks.map(x=>x.name).join(', ')}</span>}
                {(()=>{const rc=attendees?attendees.filter(a=>(a.signups||[]).includes(s.id)).length:0;return rc>0?<span style={{fontSize:10,color:'var(--acc)'}}>· {rc} registered{s.capacity>0?' / '+s.capacity:''}</span>:s.capacity>0?<span style={{fontSize:10,color:'var(--t3)'}}>· 0/{s.capacity} registered</span>:null})()}`;
c = c.replace(oldSessionRow, newSessionRow);

// ═══════════════════════════════════════
// 6. ADD EDIT ICON to session rows
// ═══════════════════════════════════════
c = c.replace(
  `<button className="btn btn-g btn-sm" title="Duplicate" onClick={()=>dup(s)}>{I.copy}</button>`,
  `<button className="btn btn-g btn-sm" title="Edit" onClick={()=>setModal(s)}>{I.edit}</button><button className="btn btn-g btn-sm" title="Duplicate" onClick={()=>dup(s)}>{I.copy}</button>`
);

// ═══════════════════════════════════════
// 7. SPEAKER SESSIONS — show registered attendees per session
// ═══════════════════════════════════════
const spkSessStart = c.indexOf("function SpeakerSessionsPage(");
const spkSessEnd = c.indexOf("\n\n// ═══ ACTIVITY FEED ═══");
if (spkSessStart!==-1 && spkSessEnd!==-1) {
  c = c.substring(0, spkSessStart) + `function SpeakerSessionsPage({sessions,speakers,setSessions,sTypes,tags,doSave,curUser,attendees,documents,setDocuments}){
  const speakerId=curUser.speakerId;
  const mySessions=speakerId?sessions.filter(s=>(s.speakers||[]).includes(speakerId)):[];
  const[modal,setModal]=useState(null);const[showReg,setShowReg]=useState(null);
  const save=s=>{setSessions(p=>p.map(x=>x.id===s.id?s:x));setModal(null);doSave()};
  return <div><div className="ph"><div><div className="pt">Edit My Sessions</div><div className="ps">{mySessions.length} session{mySessions.length!==1?'s':''} assigned to you</div></div></div>
    {!speakerId&&<div className="card" style={{textAlign:'center',padding:40,color:'var(--t3)'}}><div style={{fontSize:14,marginBottom:8}}>Your account is not linked to a speaker profile.</div><div style={{fontSize:12}}>Ask an admin to link your user account to your speaker profile in Team settings.</div></div>}
    {speakerId&&mySessions.length===0&&<div className="card" style={{textAlign:'center',padding:40,color:'var(--t3)'}}><div style={{fontSize:14}}>No sessions assigned to you yet.</div></div>}
    {mySessions.map(s=>{const tc=(sTypes||[]).find(x=>x.value===s.type)?.color||'var(--acc)';const regs=attendees?attendees.filter(a=>(a.signups||[]).includes(s.id)):[];
      return <div key={s.id} className="card" style={{marginBottom:8,padding:0,overflow:'hidden'}}>
        <div style={{display:'flex'}}>
          <div style={{width:3,background:tc,flexShrink:0}}/>
          <div style={{padding:'12px 16px',flex:1}}>
            <div style={{display:'flex',alignItems:'center',gap:12,flexWrap:'wrap'}}>
              <div style={{minWidth:55,flexShrink:0}}><div style={{fontSize:13,fontWeight:700}}>{fmt12(s.startTime)}</div><div style={{fontSize:10,color:'var(--t3)'}}>{fmt12(s.endTime)}</div></div>
              <div style={{flex:1,minWidth:160}}><div style={{fontSize:13,fontWeight:600}}>{s.title}</div><div style={{display:'flex',alignItems:'center',gap:6,marginTop:2}}><STag type={s.type} types={sTypes}/>{s.track&&<span style={{fontSize:10,color:'var(--t3)'}}>{s.track}</span>}{s.room&&<span style={{fontSize:10,color:'var(--t3)'}}>· {s.room}</span>}</div></div>
              <div style={{display:'flex',gap:4,flexShrink:0}}>
                <button className="btn btn-s btn-sm" onClick={()=>setShowReg(showReg===s.id?null:s.id)}>{regs.length} registered</button>
                <button className="btn btn-p btn-sm" onClick={()=>setModal(s)}>{I.edit} Edit</button>
              </div>
            </div>
            {showReg===s.id&&<div style={{marginTop:10,paddingTop:10,borderTop:'1px solid var(--b1)'}}>
              {regs.length===0?<div style={{fontSize:12,color:'var(--t3)'}}>No one registered yet</div>:
              regs.map(a=><div key={a.id} style={{display:'flex',alignItems:'center',gap:8,padding:'4px 0',fontSize:12}}><div className="pav" style={{width:24,height:24,minWidth:24,background:'var(--s3)',fontSize:9}}>{a.name?.split(' ').map(w=>w[0]).join('').slice(0,2)}</div><span>{a.name}</span><span style={{color:'var(--t3)'}}>{a.email}</span></div>)}
            </div>}
          </div>
        </div>
      </div>})}
    {modal&&<Modal title="Edit Session" onClose={()=>setModal(null)} wide><SessionForm session={modal} speakers={speakers} sTypes={sTypes} tags={tags} onSave={save} onClose={()=>setModal(null)} documents={documents} setDocuments={setDocuments} doSave={doSave}/></Modal>}
  </div>;
}
` + c.substring(spkSessEnd);
}

// Pass attendees to SpeakerSessionsPage
c = c.replace(
  "{page==='speaker-sessions'&&<SpeakerSessionsPage sessions={sessions} speakers={speakers} setSessions={setSessions} sTypes={sTypes} tags={tags} doSave={doSave} curUser={curUser}/>}",
  "{page==='speaker-sessions'&&<SpeakerSessionsPage sessions={sessions} speakers={speakers} setSessions={setSessions} sTypes={sTypes} tags={tags} doSave={doSave} curUser={curUser} attendees={attendees} documents={documents} setDocuments={setDocuments}/>}"
);

// Write
fs.writeFileSync(f, c, 'utf8');
const out = fs.readFileSync(f, 'utf8');
const checks = [
  ['editId', 'Editable announcements'],
  ['totalSignups', 'Dashboard KPI only'],
  ['Edit My Sessions', 'Speaker session editing'],
  ['Registration Limit', 'Capacity in form'],
  ['isFull', 'Registration enforcement'],
  ['registered{s.capacity', 'Reg count in session rows'],
  ['title="Edit"', 'Edit icon on sessions'],
  ['showReg', 'Registered attendees for speaker'],
  ['Browse Sessions', 'Speaker can browse'],
];
let ok = true;
for (const [s,l] of checks) { const f2=out.includes(s); console.log((f2?'✓':'❌')+' '+l); if(!f2)ok=false; }
const ob=(out.match(/{/g)||[]).length,cb=(out.match(/}/g)||[]).length;
console.log('Braces: '+ob+'/'+cb+' diff='+(ob-cb));
console.log(ok&&ob===cb ? '\n✅ ALL UPDATES APPLIED' : '\n⚠️ CHECK ABOVE');
ENDSCRIPT

echo ""
echo "Deploy:"
echo "  git add . && git commit -m 'Editable announcements, KPI dashboard, speaker portal, reg limits, edit icons' && git push"
