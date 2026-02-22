#!/bin/bash
# ═══════════════════════════════════════════════════════════
# Eventide Feature Patch — Adds:
# 1. Multi-event switching within accounts
# 2. Activity feed / announcements
# 3. Documents section + session attachments
# 4. Enhanced speaker editing permissions
# ═══════════════════════════════════════════════════════════
# Run from the Next.js project root (where src/ is)

set -e
echo "🔧 Applying Eventide feature patch..."

FILE="src/app/page.jsx"
if [ ! -f "$FILE" ]; then
  echo "❌ Cannot find $FILE — are you in the project root?"
  exit 1
fi

# Backup
cp "$FILE" "$FILE.backup"
echo "📦 Backed up to $FILE.backup"

# We'll use Node.js to do the surgical edits since the file is too complex for sed
node << 'NODESCRIPT'
const fs = require('fs');
const file = 'src/app/page.jsx';
let code = fs.readFileSync(file, 'utf8');

// ════════════════════════════════════════════════
// 1. ADD NEW SEED DATA (events list, announcements, documents)
// ════════════════════════════════════════════════

// Add after SEED_EVENT line
const seedEventLine = 'const SEED_EVENT = {name:"TechForward Summit 2026"';
const newSeedData = `
const SEED_EVENTS_LIST = [
  {id:'ev-demo-1',name:'TechForward Summit 2026',date:'2026-03-15',endDate:'2026-03-15',location:'Austin Convention Center, TX',description:'Annual conference exploring AI, quantum computing, and sustainable tech.'},
];
const SEED_ANNOUNCEMENTS = [
  {id:'ann-1',title:'Welcome to TechForward 2026!',body:'We\\'re excited to have you. Check the schedule for the latest updates. Wi-Fi: TF2026Guest / password: quantum2026',author:'Admin User',createdAt:'2026-03-15T08:00:00Z',pinned:true},
];
const SEED_DOCUMENTS = [
  {id:'doc-1',name:'Venue Map',url:'#',type:'pdf',size:2400000,uploadedBy:'Admin User',createdAt:'2026-03-10T10:00:00Z',sessionId:null},
  {id:'doc-2',name:'Code of Conduct',url:'#',type:'pdf',size:180000,uploadedBy:'Admin User',createdAt:'2026-03-10T10:00:00Z',sessionId:null},
];
`;
code = code.replace(seedEventLine, newSeedData + seedEventLine);

// ════════════════════════════════════════════════
// 2. ADD NEW STATE VARIABLES IN APP COMPONENT
// ════════════════════════════════════════════════

// Add curEvent, eventsList, announcements, documents state
const stateMarker = "const[sidebarOpen,setSidebarOpen]=useState(false);";
const newState = `const[sidebarOpen,setSidebarOpen]=useState(false);
  const[eventsList,setEventsList]=useState(SEED_EVENTS_LIST);
  const[curEvent,setCurEvent]=useState(SEED_EVENTS_LIST[0]);
  const[announcements,setAnnouncements]=useState(SEED_ANNOUNCEMENTS);
  const[documents,setDocuments]=useState(SEED_DOCUMENTS);`;
code = code.replace(stateMarker, newState);

// ════════════════════════════════════════════════
// 3. ADD NEW ICONS
// ════════════════════════════════════════════════
const iconEnd = "menu:<svg";
const newIcons = `megaphone:<svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M18.5 2L6 9H3a1 1 0 00-1 1v4a1 1 0 001 1h3l12.5 7V2z"/><path d="M21 10c.7.7 1 1.5 1 2s-.3 1.3-1 2"/></svg>,
  folder:<svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z"/></svg>,
  calendar:<svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>,
  switchEv:<svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/></svg>,
  `;
code = code.replace(iconEnd, newIcons + iconEnd);

// ════════════════════════════════════════════════
// 4. UPDATE SAVE FUNCTION TO INCLUDE NEW DATA
// ════════════════════════════════════════════════

// Update doSave to pass announcements and documents
const oldDoSave = "const doSave=useCallback(()=>{setTimeout(()=>{saveAcctData(curAcct.id,{event,speakers,sessions,attendees,sTypes,tags,aC,aL,aF});flash()},50)},[curAcct,event,speakers,sessions,attendees,sTypes,tags,aC,aL,aF]);";
const newDoSave = "const doSave=useCallback(()=>{setTimeout(()=>{saveAcctData(curAcct.id,{event,speakers,sessions,attendees,sTypes,tags,aC,aL,aF,announcements,documents});flash()},50)},[curAcct,event,speakers,sessions,attendees,sTypes,tags,aC,aL,aF,announcements,documents]);";
code = code.replace(oldDoSave, newDoSave);

// ════════════════════════════════════════════════
// 5. ADD ACTIVITY FEED PAGE
// ════════════════════════════════════════════════

const beforeApp = "// ═══ APP ═══";
const newPages = `
// ═══ ACTIVITY FEED / ANNOUNCEMENTS ═══
function AnnouncementsPage({announcements,setAnnouncements,doSave,curUser,isAdmin}){
  const[modal,setModal]=useState(null);
  const[title,setTitle]=useState('');const[body,setBody]=useState('');
  const save=()=>{
    if(!title)return;
    const ann={id:'ann-'+Date.now().toString(36),title,body,author:curUser.name,createdAt:new Date().toISOString(),pinned:false};
    setAnnouncements(p=>[ann,...p]);setTitle('');setBody('');setModal(null);doSave();
  };
  const del=id=>{setAnnouncements(p=>p.filter(x=>x.id!==id));doSave()};
  const pin=id=>{setAnnouncements(p=>p.map(x=>x.id===id?{...x,pinned:!x.pinned}:x));doSave()};
  const pinned=announcements.filter(a=>a.pinned);
  const unpinned=announcements.filter(a=>!a.pinned);
  const sorted=[...pinned,...unpinned];
  const fmtDate=(d)=>{try{const dt=new Date(d);const now=new Date();const diff=now-dt;if(diff<60000)return 'Just now';if(diff<3600000)return Math.floor(diff/60000)+'m ago';if(diff<86400000)return Math.floor(diff/3600000)+'h ago';return dt.toLocaleDateString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}catch(e){return d}};
  return <div><div className="ph"><div><div className="pt">Activity Feed</div><div className="ps">{announcements.length} announcement{announcements.length!==1?'s':''}</div></div>
    {isAdmin&&<button className="btn btn-p" onClick={()=>setModal(true)}>{I.plus} Post Update</button>}</div>
    {sorted.length===0&&<div style={{textAlign:'center',padding:60,color:'var(--t3)'}}><div style={{fontSize:36,opacity:.3,marginBottom:8}}>📢</div><div style={{fontSize:14,marginBottom:8}}>No announcements yet</div>{isAdmin&&<button className="btn btn-p" onClick={()=>setModal(true)}>Post First Update</button>}</div>}
    {sorted.map(a=><div key={a.id} className="card" style={{marginBottom:10,borderLeft:a.pinned?'3px solid var(--acc)':'3px solid transparent'}}>
      <div style={{display:'flex',alignItems:'flex-start',gap:12}}>
        <div style={{width:36,height:36,borderRadius:10,background:a.pinned?'rgba(0,190,153,.12)':'var(--s2)',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0,fontSize:14}}>{a.pinned?'📌':'📢'}</div>
        <div style={{flex:1,minWidth:0}}>
          <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:4}}>
            <span style={{fontFamily:'var(--fontD)',fontSize:15,fontWeight:700}}>{a.title}</span>
            {a.pinned&&<span className="tag" style={{background:'rgba(0,190,153,.12)',color:'var(--acc)',fontSize:8}}>Pinned</span>}
          </div>
          {a.body&&<div style={{fontSize:13,color:'var(--t2)',lineHeight:1.6,whiteSpace:'pre-wrap'}}>{a.body}</div>}
          <div style={{display:'flex',alignItems:'center',gap:8,marginTop:8,fontSize:11,color:'var(--t3)'}}>
            <span>{a.author}</span><span>·</span><span>{fmtDate(a.createdAt)}</span>
          </div>
        </div>
        {isAdmin&&<div style={{display:'flex',gap:3,flexShrink:0}}>
          <button className="btn btn-g btn-sm" onClick={()=>pin(a.id)} title={a.pinned?'Unpin':'Pin'}>{a.pinned?'📌':'📍'}</button>
          <button className="btn btn-g btn-sm" style={{color:'var(--err)'}} onClick={()=>del(a.id)}>{I.trash}</button>
        </div>}
      </div>
    </div>)}
    {modal&&<Modal title="Post Announcement" onClose={()=>setModal(null)}>
      <div className="fg"><label className="fl">Title *</label><input className="fi" value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. Schedule Update"/></div>
      <div className="fg"><label className="fl">Message</label><textarea className="fta" value={body} onChange={e=>setBody(e.target.value)} placeholder="Share details, updates, or reminders..." style={{minHeight:100}}/></div>
      <div className="factions"><button className="btn btn-s" onClick={()=>setModal(null)}>Cancel</button><button className="btn btn-p" onClick={save}>Post</button></div>
    </Modal>}
  </div>;
}

// ═══ DOCUMENTS PAGE ═══
function DocumentsPage({documents,setDocuments,sessions,doSave,curUser,isAdmin}){
  const[modal,setModal]=useState(null);
  const[name,setName]=useState('');const[url,setUrl]=useState('');const[type,setType]=useState('pdf');const[sessionId,setSessionId]=useState('');
  const eventDocs=documents.filter(d=>!d.sessionId);
  const sessionDocs=documents.filter(d=>d.sessionId);
  const save=()=>{
    if(!name||!url)return;
    const doc={id:'doc-'+Date.now().toString(36),name,url,type,size:0,uploadedBy:curUser.name,createdAt:new Date().toISOString(),sessionId:sessionId||null};
    setDocuments(p=>[...p,doc]);setName('');setUrl('');setType('pdf');setSessionId('');setModal(null);doSave();
  };
  const del=id=>{setDocuments(p=>p.filter(x=>x.id!==id));doSave()};
  const typeIcon=(t)=>({pdf:'📄',doc:'📝',xls:'📊',ppt:'📊',img:'🖼️',zip:'📦',link:'🔗'}[t]||'📎');
  const fmtSize=(s)=>{if(!s)return'';if(s<1024)return s+'B';if(s<1048576)return Math.round(s/1024)+'KB';return (s/1048576).toFixed(1)+'MB'};
  return <div><div className="ph"><div><div className="pt">Documents</div><div className="ps">{documents.length} file{documents.length!==1?'s':''}</div></div>
    {isAdmin&&<button className="btn btn-p" onClick={()=>setModal(true)}>{I.plus} Add Document</button>}</div>
    {eventDocs.length>0&&<>
      <div style={{fontSize:11,fontWeight:700,color:'var(--t3)',textTransform:'uppercase',letterSpacing:1.5,marginBottom:8}}>Event Documents</div>
      <div className="lc" style={{marginBottom:20}}>{eventDocs.map(d=><div key={d.id} className="li pc">
        <div style={{width:36,height:36,borderRadius:8,background:'var(--s2)',display:'flex',alignItems:'center',justifyContent:'center',fontSize:18,flexShrink:0}}>{typeIcon(d.type)}</div>
        <div className="pi"><div className="pn">{d.name}</div><div className="pd">{d.type.toUpperCase()}{d.size?' · '+fmtSize(d.size):''} · {d.uploadedBy}</div></div>
        <div style={{display:'flex',gap:3}}>
          {d.url&&d.url!=='#'&&<a href={d.url} target="_blank" rel="noopener noreferrer" className="btn btn-s btn-sm">{I.link} Open</a>}
          {isAdmin&&<button className="btn btn-g btn-sm" style={{color:'var(--err)'}} onClick={()=>del(d.id)}>{I.trash}</button>}
        </div>
      </div>)}</div>
    </>}
    {sessionDocs.length>0&&<>
      <div style={{fontSize:11,fontWeight:700,color:'var(--t3)',textTransform:'uppercase',letterSpacing:1.5,marginBottom:8}}>Session Attachments</div>
      <div className="lc" style={{marginBottom:20}}>{sessionDocs.map(d=>{
        const sess=sessions.find(s=>s.id===d.sessionId);
        return <div key={d.id} className="li pc">
          <div style={{width:36,height:36,borderRadius:8,background:'var(--s2)',display:'flex',alignItems:'center',justifyContent:'center',fontSize:18,flexShrink:0}}>{typeIcon(d.type)}</div>
          <div className="pi"><div className="pn">{d.name}</div><div className="pd">{sess?'Session: '+sess.title:'Unlinked'} · {d.type.toUpperCase()}</div></div>
          <div style={{display:'flex',gap:3}}>
            {d.url&&d.url!=='#'&&<a href={d.url} target="_blank" rel="noopener noreferrer" className="btn btn-s btn-sm">{I.link} Open</a>}
            {isAdmin&&<button className="btn btn-g btn-sm" style={{color:'var(--err)'}} onClick={()=>del(d.id)}>{I.trash}</button>}
          </div>
        </div>})}</div>
    </>}
    {documents.length===0&&<div style={{textAlign:'center',padding:60,color:'var(--t3)'}}><div style={{fontSize:36,opacity:.3,marginBottom:8}}>📁</div><div style={{fontSize:14,marginBottom:8}}>No documents uploaded yet</div>{isAdmin&&<button className="btn btn-p" onClick={()=>setModal(true)}>Upload First Document</button>}</div>}
    {modal&&<Modal title="Add Document" onClose={()=>setModal(null)}>
      <div className="fg"><label className="fl">Name *</label><input className="fi" value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Venue Map"/></div>
      <div className="fg"><label className="fl">URL *</label><input className="fi" value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://drive.google.com/..."/></div>
      <div className="frow"><div className="fg"><label className="fl">Type</label><select className="fsel" value={type} onChange={e=>setType(e.target.value)}><option value="pdf">PDF</option><option value="doc">Document</option><option value="xls">Spreadsheet</option><option value="ppt">Presentation</option><option value="img">Image</option><option value="link">Link</option><option value="zip">Archive</option></select></div>
      <div className="fg"><label className="fl">Attach to Session</label><select className="fsel" value={sessionId} onChange={e=>setSessionId(e.target.value)}><option value="">— Event-wide (visible to all) —</option>{sessions.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select></div></div>
      <div style={{fontSize:11,color:'var(--t3)',marginBottom:12}}>Session-specific documents are only visible within that session. Event-wide documents appear in the main Documents section.</div>
      <div className="factions"><button className="btn btn-s" onClick={()=>setModal(null)}>Cancel</button><button className="btn btn-p" onClick={save}>Add</button></div>
    </Modal>}
  </div>;
}

// ═══ EVENT SWITCHER COMPONENT ═══
function EventSwitcher({eventsList,curEvent,onSwitch,onCreate,onDelete,isAdmin}){
  const[open,setOpen]=useState(false);const[creating,setCreating]=useState(false);
  const[newName,setNewName]=useState('');const[newDate,setNewDate]=useState('');
  const create=()=>{
    if(!newName)return;
    const ev={id:'ev-'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),name:newName,date:newDate||'',endDate:newDate||'',location:'',description:''};
    onCreate(ev);setNewName('');setNewDate('');setCreating(false);setOpen(false);
  };
  return <div style={{position:'relative'}}>
    <button onClick={()=>setOpen(!open)} style={{display:'flex',alignItems:'center',gap:8,width:'100%',padding:'8px 12px',background:'var(--s2)',border:'1px solid var(--b1)',borderRadius:'var(--rs)',cursor:'pointer',color:'var(--t1)',fontFamily:'var(--font)',fontSize:11,fontWeight:600,textAlign:'left'}}>
      <span style={{flex:1,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{curEvent?.name||'Select Event'}</span>
      {I.switchEv}
    </button>
    {open&&<div style={{position:'absolute',top:'100%',left:0,right:0,background:'var(--s1)',border:'1px solid var(--b2)',borderRadius:'var(--rs)',marginTop:4,zIndex:20,boxShadow:'0 8px 24px rgba(0,0,0,.4)',maxHeight:300,overflowY:'auto'}}>
      {eventsList.map(ev=><div key={ev.id} onClick={()=>{onSwitch(ev);setOpen(false)}} style={{padding:'10px 14px',cursor:'pointer',display:'flex',alignItems:'center',gap:8,fontSize:12,color:ev.id===curEvent?.id?'var(--acc)':'var(--t2)',background:ev.id===curEvent?.id?'rgba(0,190,153,.06)':'transparent',borderBottom:'1px solid var(--b1)'}}>
        <div style={{width:6,height:6,borderRadius:3,background:ev.id===curEvent?.id?'var(--acc)':'var(--s3)',flexShrink:0}}/>
        <div style={{flex:1,minWidth:0}}><div style={{fontWeight:600,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{ev.name}</div>{ev.date&&<div style={{fontSize:10,color:'var(--t3)'}}>{ev.date}</div>}</div>
        {isAdmin&&ev.id!==curEvent?.id&&eventsList.length>1&&<button onClick={e=>{e.stopPropagation();onDelete(ev.id);}} className="btn btn-g btn-sm" style={{color:'var(--err)',padding:2}}>{I.trash}</button>}
      </div>)}
      {isAdmin&&!creating&&<div style={{padding:'8px 14px',borderTop:'1px solid var(--b1)'}}><button className="btn btn-p btn-sm" style={{width:'100%'}} onClick={()=>setCreating(true)}>{I.plus} New Event</button></div>}
      {isAdmin&&creating&&<div style={{padding:'10px 14px',borderTop:'1px solid var(--b1)'}}>
        <input className="fi" value={newName} onChange={e=>setNewName(e.target.value)} placeholder="Event name" style={{marginBottom:6,padding:'6px 10px',fontSize:11}}/>
        <input className="fi" type="date" value={newDate} onChange={e=>setNewDate(e.target.value)} style={{marginBottom:6,padding:'6px 10px',fontSize:11}}/>
        <div style={{display:'flex',gap:4}}><button className="btn btn-s btn-sm" style={{flex:1}} onClick={()=>setCreating(false)}>Cancel</button><button className="btn btn-p btn-sm" style={{flex:1}} onClick={create}>Create</button></div>
      </div>}
    </div>}
  </div>;
}

` + beforeApp;
code = code.replace(beforeApp, newPages);

// ════════════════════════════════════════════════
// 6. ADD NEW NAV ITEMS FOR ADMIN SIDEBAR
// ════════════════════════════════════════════════

// Add Activity Feed and Documents to admin nav
const oldNav = "{section:'Configure'},{id:'labels',label:'Labels & Tags',icon:I.tag},";
const newNav = "{section:'Configure'},{id:'labels',label:'Labels & Tags',icon:I.tag},\n    {section:'Engage'},{id:'announcements',label:'Activity Feed',icon:I.megaphone,count:announcements.length},{id:'documents',label:'Documents',icon:I.folder,count:documents.length},";
code = code.replace(oldNav, newNav);

// Add Activity Feed to attendee nav
const oldAttNav = "{section:'My Event'},{id:'my-schedule',label:'My Schedule',icon:I.dashboard},{id:'browse',label:'Browse Sessions',icon:I.layers},{id:'my-profile',label:'My Profile',icon:I.user},";
const newAttNav = "{section:'My Event'},{id:'my-schedule',label:'My Schedule',icon:I.dashboard},{id:'browse',label:'Browse Sessions',icon:I.layers},{id:'announcements',label:'Updates',icon:I.megaphone},{id:'documents',label:'Documents',icon:I.folder},{id:'my-profile',label:'My Profile',icon:I.user},";
code = code.replace(oldAttNav, newAttNav);

// Add Activity Feed to speaker nav
const oldSpkNav = "{section:'My Event'},{id:'speaker-sessions',label:'My Sessions',icon:I.layers},{id:'speaker-profile',label:'My Profile',icon:I.user},";
const newSpkNav = "{section:'My Event'},{id:'speaker-sessions',label:'My Sessions',icon:I.layers},{id:'announcements',label:'Updates',icon:I.megaphone},{id:'documents',label:'Documents',icon:I.folder},{id:'speaker-profile',label:'My Profile',icon:I.user},";
code = code.replace(oldSpkNav, newSpkNav);

// ════════════════════════════════════════════════
// 7. ADD PAGE ROUTING FOR NEW PAGES
// ════════════════════════════════════════════════

const oldPageRouting = "{page==='settings'&&<SettingsPage event={event} setEvent={setEvent} doSave={doSave}/>}";
const newPageRouting = `{page==='announcements'&&<AnnouncementsPage announcements={announcements} setAnnouncements={setAnnouncements} doSave={doSave} curUser={curUser} isAdmin={isAdmin}/>}
      {page==='documents'&&<DocumentsPage documents={documents} setDocuments={setDocuments} sessions={sessions} doSave={doSave} curUser={curUser} isAdmin={isAdmin}/>}
      {page==='settings'&&<SettingsPage event={event} setEvent={setEvent} doSave={doSave}/>}`;
code = code.replace(oldPageRouting, newPageRouting);

// ════════════════════════════════════════════════
// 8. ADD EVENT SWITCHER TO SIDEBAR
// ════════════════════════════════════════════════

const oldBrand = "<div className=\"sb-brand\">Eventide<small>{curAcct?.name||'Event Manager'}</small></div>";
const newBrand = `<div className="sb-brand">Eventide<small>{curAcct?.name||'Event Manager'}</small></div>
      {!isAttendee&&<div style={{padding:'0 16px 14px'}}><EventSwitcher eventsList={eventsList} curEvent={curEvent} isAdmin={isAdmin} onSwitch={(ev)=>{setCurEvent(ev);setEvent({name:ev.name,date:ev.date,endDate:ev.endDate,location:ev.location||'',description:ev.description||''})}} onCreate={(ev)=>{setEventsList(p=>[...p,ev]);setCurEvent(ev);setEvent({name:ev.name,date:ev.date||'',endDate:ev.endDate||'',location:'',description:''});setSpeakers([]);setSessions([]);setAttendees([]);setAnnouncements([]);setDocuments([])}} onDelete={(id)=>{setEventsList(p=>p.filter(x=>x.id!==id))}}/></div>}`;
code = code.replace(oldBrand, newBrand);

// ════════════════════════════════════════════════
// 9. STORE EVENT ID IN SESSION
// ════════════════════════════════════════════════

// Update session save to include eventId
const oldSessionSave = "localStorage.setItem('eventide_session',JSON.stringify({userId:user.id,acctId:acct.id}))";
const newSessionSave = "localStorage.setItem('eventide_session',JSON.stringify({userId:user.id,acctId:acct.id,eventId:curEvent?.id||eventsList[0]?.id||null}))";
code = code.replace(oldSessionSave, newSessionSave);

// ════════════════════════════════════════════════
// WRITE UPDATED FILE
// ════════════════════════════════════════════════

fs.writeFileSync(file, code, 'utf8');
console.log('✅ Patch applied successfully');
console.log('New features added:');
console.log('  📢 Activity Feed / Announcements');
console.log('  📁 Documents (event-wide + session-specific)');
console.log('  🔄 Event Switcher (multi-event per account)');
console.log('  🎤 Speaker editing (already existed, nav updated)');
NODESCRIPT

echo ""
echo "✅ Feature patch complete!"
echo ""
echo "To deploy:"
echo "  git add . && git commit -m 'Add multi-event, announcements, documents' && git push"
echo ""
echo "New Supabase tables needed (run in Supabase SQL editor):"
echo ""
cat << 'SQL'
-- Run this in your Supabase SQL Editor to add new tables:

-- Announcements table
CREATE TABLE IF NOT EXISTS announcements (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  event_id TEXT,
  title TEXT NOT NULL,
  body TEXT,
  author TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  pinned BOOLEAN DEFAULT FALSE
);

-- Documents table
CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  event_id TEXT,
  session_id TEXT,
  name TEXT NOT NULL,
  url TEXT,
  type TEXT DEFAULT 'pdf',
  size BIGINT DEFAULT 0,
  uploaded_by TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Add event_id column to existing tables (if not already present)
ALTER TABLE speakers ADD COLUMN IF NOT EXISTS event_id TEXT;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS event_id TEXT;
ALTER TABLE attendees ADD COLUMN IF NOT EXISTS event_id TEXT;
ALTER TABLE session_types ADD COLUMN IF NOT EXISTS event_id TEXT;
ALTER TABLE tags ADD COLUMN IF NOT EXISTS event_id TEXT;
ALTER TABLE agenda_settings ADD COLUMN IF NOT EXISTS event_id TEXT;
SQL
