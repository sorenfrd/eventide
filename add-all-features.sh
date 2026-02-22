#!/bin/bash
# ═══════════════════════════════════════════════
# Eventide: Complete Feature Addition
# Works on the ORIGINAL page.jsx — restores from backup first
# ═══════════════════════════════════════════════
set -e
cd ~/Desktop/eventide

# Restore from backup if it exists, otherwise use current
if [ -f "src/app/page.jsx.backup" ]; then
  echo "📦 Restoring from backup..."
  cp src/app/page.jsx.backup src/app/page.jsx
else
  echo "📦 Creating backup..."
  cp src/app/page.jsx src/app/page.jsx.backup
fi

echo "🔧 Adding features..."

node << 'ENDSCRIPT'
const fs = require('fs');
const f = 'src/app/page.jsx';
let c = fs.readFileSync(f, 'utf8');

// ══════════════════════════════
// 1. ADD fmt12 helper after uid
// ══════════════════════════════
c = c.replace(
  'const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);',
  `const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const fmt12 = (t) => { if (!t) return ''; const [h, m] = t.split(':'); const hr = parseInt(h); if (isNaN(hr)) return t; const ampm = hr >= 12 ? 'PM' : 'AM'; const h12 = hr === 0 ? 12 : hr > 12 ? hr - 12 : hr; return h12 + ':' + m + ' ' + ampm; };`
);

// ══════════════════════════════
// 2. ADD new icons before menu icon
// ══════════════════════════════
c = c.replace(
  '  menu:<svg width="20"',
  `  megaphone:<svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 01-3.46 0"/></svg>,
  folder:<svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z"/></svg>,
  switchEv:<svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"/></svg>,
  menu:<svg width="20"`
);

// ══════════════════════════════
// 3. ADD state for new features (after sidebarOpen)
// ══════════════════════════════
c = c.replace(
  'const[sidebarOpen,setSidebarOpen]=useState(false);',
  `const[sidebarOpen,setSidebarOpen]=useState(false);
  const[announcements,setAnnouncements]=useState([{id:'ann-1',title:'Welcome to TechForward 2026!',body:'We are excited to have you. Check the schedule for the latest updates.',author:'Admin User',createdAt:'2026-03-15T08:00:00Z',pinned:true}]);
  const[documents,setDocuments]=useState([]);
  const[eventsList,setEventsList]=useState([{id:'ev-default',name:event.name,date:event.date,endDate:event.endDate,location:event.location,description:event.description}]);
  const[curEventId,setCurEventId]=useState('ev-default');`
);

// ══════════════════════════════
// 4. UPDATE doSave to include new data
// ══════════════════════════════
c = c.replace(
  'saveAcctData(curAcct.id,{event,speakers,sessions,attendees,sTypes,tags,aC,aL,aF});',
  'saveAcctData(curAcct.id,{event,speakers,sessions,attendees,sTypes,tags,aC,aL,aF,announcements,documents});'
);

// ══════════════════════════════
// 5. ADD handleLogout cleanup
// ══════════════════════════════
c = c.replace(
  "const handleLogout=()=>{setCurUser(null);setCurAcct(null);setPage('dashboard');setSidebarOpen(false);try{localStorage.removeItem('eventide_session')}catch(e){}};",
  "const handleLogout=()=>{setCurUser(null);setCurAcct(null);setPage('dashboard');setSidebarOpen(false);try{localStorage.removeItem('eventide_session');localStorage.removeItem('ev_cache')}catch(e){}};"
);

// ══════════════════════════════
// 6. ADD nav items for all roles
// ══════════════════════════════

// Admin nav: add Engage section
c = c.replace(
  "{section:'Configure'},{id:'labels',label:'Labels & Tags',icon:I.tag},",
  "{section:'Configure'},{id:'labels',label:'Labels & Tags',icon:I.tag},\n    {section:'Engage'},{id:'announcements',label:'Activity Feed',icon:I.megaphone,count:announcements.length},{id:'documents',label:'Documents',icon:I.folder,count:documents.length},"
);

// Attendee nav: add Updates & Documents
c = c.replace(
  "{section:'My Event'},{id:'my-schedule',label:'My Schedule',icon:I.dashboard},{id:'browse',label:'Browse Sessions',icon:I.layers},{id:'my-profile',label:'My Profile',icon:I.user},",
  "{section:'My Event'},{id:'my-schedule',label:'My Schedule',icon:I.dashboard},{id:'browse',label:'Browse Sessions',icon:I.layers},{id:'announcements',label:'Updates',icon:I.megaphone},{id:'documents',label:'Documents',icon:I.folder},{id:'my-profile',label:'My Profile',icon:I.user},"
);

// Speaker nav: add Updates & Documents
c = c.replace(
  "{section:'My Event'},{id:'speaker-sessions',label:'My Sessions',icon:I.layers},{id:'speaker-profile',label:'My Profile',icon:I.user},",
  "{section:'My Event'},{id:'speaker-sessions',label:'My Sessions',icon:I.layers},{id:'announcements',label:'Updates',icon:I.megaphone},{id:'documents',label:'Documents',icon:I.folder},{id:'speaker-profile',label:'My Profile',icon:I.user},"
);

// ══════════════════════════════
// 7. ADD event switcher to sidebar
// ══════════════════════════════
c = c.replace(
  `<div className="sb-brand">Eventide<small>{curAcct?.name||'Event Manager'}</small></div>`,
  `<div className="sb-brand">Eventide<small>{curAcct?.name||'Event Manager'}</small></div>
      {!isAttendee&&<div style={{padding:'0 16px 14px'}}><div style={{position:'relative'}}><select style={{width:'100%',padding:'8px 12px',background:'var(--s2)',border:'1px solid var(--b1)',borderRadius:'var(--rs)',color:'var(--t1)',fontFamily:'var(--font)',fontSize:11,fontWeight:600,cursor:'pointer',appearance:'none',paddingRight:28}} value={curEventId} onChange={e=>{
        const id=e.target.value;
        if(id==='__new__'){const nm=prompt('Event name:');if(!nm)return;const nid='ev-'+uid();const nev={id:nid,name:nm,date:'',endDate:'',location:'',description:''};
          const cache=JSON.parse(localStorage.getItem('ev_cache')||'{}');cache[curEventId]={event,speakers,sessions,attendees,announcements,documents,sTypes,tags,aC,aL,aF};localStorage.setItem('ev_cache',JSON.stringify(cache));
          setEventsList(p=>[...p,nev]);setCurEventId(nid);setEvent({name:nm,date:'',endDate:'',location:'',description:''});setSpeakers([]);setSessions([]);setAttendees([]);setAnnouncements([]);setDocuments([]);return;}
        const cache=JSON.parse(localStorage.getItem('ev_cache')||'{}');cache[curEventId]={event,speakers,sessions,attendees,announcements,documents,sTypes,tags,aC,aL,aF};localStorage.setItem('ev_cache',JSON.stringify(cache));
        setCurEventId(id);const cached=cache[id];const evInfo=eventsList.find(x=>x.id===id);
        if(cached){setEvent(cached.event||{name:evInfo?.name||'',date:evInfo?.date||'',endDate:'',location:'',description:''});setSpeakers(cached.speakers||[]);setSessions(cached.sessions||[]);setAttendees(cached.attendees||[]);setAnnouncements(cached.announcements||[]);setDocuments(cached.documents||[]);if(cached.sTypes)setSTypes(cached.sTypes);if(cached.tags)setTags(cached.tags);if(cached.aC)setAC(cached.aC);if(cached.aL)setAL(cached.aL);if(cached.aF)setAF(cached.aF);}
        else{setEvent({name:evInfo?.name||'',date:evInfo?.date||'',endDate:'',location:'',description:''});setSpeakers([]);setSessions([]);setAttendees([]);setAnnouncements([]);setDocuments([]);}
      }}>{eventsList.map(ev=><option key={ev.id} value={ev.id}>{ev.name}</option>)}{isAdmin&&<option value="__new__">+ New Event...</option>}</select><div style={{position:'absolute',right:10,top:'50%',transform:'translateY(-50%)',pointerEvents:'none',color:'var(--t3)'}}>{I.switchEv}</div></div></div>}`
);

// ══════════════════════════════
// 8. ADD page routing for new pages
// ══════════════════════════════
c = c.replace(
  "{page==='settings'&&<SettingsPage event={event} setEvent={setEvent} doSave={doSave}/>}",
  `{page==='announcements'&&<AnnouncementsPage announcements={announcements} setAnnouncements={setAnnouncements} doSave={doSave} curUser={curUser} isAdmin={isAdmin}/>}
      {page==='documents'&&<DocumentsPage documents={documents} setDocuments={setDocuments} sessions={sessions} doSave={doSave} curUser={curUser} isAdmin={isAdmin}/>}
      {page==='settings'&&<SettingsPage event={event} setEvent={setEvent} doSave={doSave}/>}`
);

// ══════════════════════════════
// 9. ADD the actual page components (before // ═══ APP ═══)
// ══════════════════════════════
const newPages = `
// ═══ ACTIVITY FEED ═══
function AnnouncementsPage({announcements,setAnnouncements,doSave,curUser,isAdmin}){
  const[modal,setModal]=useState(null);const[title,setTitle]=useState('');const[body,setBody]=useState('');
  const save=()=>{if(!title)return;setAnnouncements(p=>[{id:'ann-'+uid(),title,body,author:curUser.name,createdAt:new Date().toISOString(),pinned:false},...p]);setTitle('');setBody('');setModal(null);doSave()};
  const del=id=>{setAnnouncements(p=>p.filter(x=>x.id!==id));doSave()};
  const pin=id=>{setAnnouncements(p=>p.map(x=>x.id===id?{...x,pinned:!x.pinned}:x));doSave()};
  const fmtD=d=>{try{const dt=new Date(d),now=new Date(),diff=now-dt;if(diff<3600000)return Math.max(1,Math.floor(diff/60000))+'m ago';if(diff<86400000)return Math.floor(diff/3600000)+'h ago';return dt.toLocaleDateString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}catch(e){return''}};
  const sorted=[...announcements.filter(a=>a.pinned),...announcements.filter(a=>!a.pinned)];
  return <div><div className="ph"><div><div className="pt">Activity Feed</div><div className="ps">{announcements.length} update{announcements.length!==1?'s':''}</div></div>{isAdmin&&<button className="btn btn-p" onClick={()=>setModal(true)}>{I.plus} Post Update</button>}</div>
    {sorted.length===0&&<div style={{textAlign:'center',padding:60,color:'var(--t3)'}}><div style={{fontSize:36,opacity:.3,marginBottom:8}}>📢</div><div style={{fontSize:14}}>No announcements yet</div></div>}
    {sorted.map(a=><div key={a.id} className="card" style={{marginBottom:10,borderLeft:a.pinned?'3px solid var(--acc)':'3px solid transparent'}}>
      <div style={{display:'flex',alignItems:'flex-start',gap:12}}>
        <div style={{width:36,height:36,borderRadius:10,background:a.pinned?'rgba(0,190,153,.12)':'var(--s2)',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0,fontSize:14}}>{a.pinned?'📌':'📢'}</div>
        <div style={{flex:1,minWidth:0}}>
          <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:4}}><span style={{fontFamily:'var(--fontD)',fontSize:15,fontWeight:700}}>{a.title}</span>{a.pinned&&<span className="tag" style={{background:'rgba(0,190,153,.12)',color:'var(--acc)',fontSize:8}}>Pinned</span>}</div>
          {a.body&&<div style={{fontSize:13,color:'var(--t2)',lineHeight:1.6,whiteSpace:'pre-wrap'}}>{a.body}</div>}
          <div style={{display:'flex',alignItems:'center',gap:8,marginTop:8,fontSize:11,color:'var(--t3)'}}><span>{a.author}</span><span>·</span><span>{fmtD(a.createdAt)}</span></div>
        </div>
        {isAdmin&&<div style={{display:'flex',gap:3,flexShrink:0}}><button className="btn btn-g btn-sm" onClick={()=>pin(a.id)} title={a.pinned?'Unpin':'Pin'}>{a.pinned?'📌':'📍'}</button><button className="btn btn-g btn-sm" style={{color:'var(--err)'}} onClick={()=>del(a.id)}>{I.trash}</button></div>}
      </div>
    </div>)}
    {modal&&<Modal title="Post Announcement" onClose={()=>setModal(null)}>
      <div className="fg"><label className="fl">Title *</label><input className="fi" value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. Schedule Update"/></div>
      <div className="fg"><label className="fl">Message</label><textarea className="fta" value={body} onChange={e=>setBody(e.target.value)} placeholder="Share details, updates, or reminders..." style={{minHeight:100}}/></div>
      <div className="factions"><button className="btn btn-s" onClick={()=>setModal(null)}>Cancel</button><button className="btn btn-p" onClick={save}>Post</button></div>
    </Modal>}
  </div>;
}

// ═══ DOCUMENTS ═══
function DocumentsPage({documents,setDocuments,sessions,doSave,curUser,isAdmin}){
  const[modal,setModal]=useState(null);const[preview,setPreview]=useState(null);
  const[name,setName]=useState('');const[url,setUrl]=useState('');const[type,setType]=useState('pdf');const[sessionId,setSessionId]=useState('');
  const[fileData,setFileData]=useState(null);const fileRef=useRef();
  const eventDocs=documents.filter(d=>!d.sessionId);const sessionDocs=documents.filter(d=>d.sessionId);
  const handleFile=e=>{const f=e.target.files?.[0];if(!f)return;if(!name)setName(f.name.replace(/\\.[^.]+$/,''));const ext=f.name.split('.').pop().toLowerCase();setType({pdf:'pdf',doc:'doc',docx:'doc',xls:'xls',xlsx:'xls',ppt:'ppt',pptx:'ppt',png:'img',jpg:'img',jpeg:'img',gif:'img',zip:'zip'}[ext]||'link');const r=new FileReader();r.onload=ev=>setFileData({name:f.name,data:ev.target.result,size:f.size,mime:f.type});r.readAsDataURL(f)};
  const save=()=>{if(!name)return;const d={id:'doc-'+uid(),name,url:fileData?.data||url||'#',type,size:fileData?.size||0,uploadedBy:curUser.name,createdAt:new Date().toISOString(),sessionId:sessionId||null,fileName:fileData?.name,mime:fileData?.mime};setDocuments(p=>[...p,d]);setName('');setUrl('');setType('pdf');setSessionId('');setFileData(null);setModal(null);doSave()};
  const del=id=>{setDocuments(p=>p.filter(x=>x.id!==id));doSave()};
  const download=d=>{const a=document.createElement('a');a.href=d.url;a.download=d.fileName||d.name;if(d.url.startsWith('data:'))a.click();else{a.target='_blank';a.rel='noopener';a.click()}};
  const ico=t=>({pdf:'📄',doc:'📝',xls:'📊',ppt:'📊',img:'🖼️',zip:'📦',link:'🔗'}[t]||'📎');
  const fmtSz=s=>{if(!s)return'';if(s<1048576)return Math.round(s/1024)+'KB';return(s/1048576).toFixed(1)+'MB'};
  const canPrev=d=>d.url&&d.url!=='#'&&(d.type==='img'||d.mime?.startsWith('image')||d.type==='pdf');
  const renderDocs=(list,label)=>list.length>0&&<><div style={{fontSize:11,fontWeight:700,color:'var(--t3)',textTransform:'uppercase',letterSpacing:1.5,marginBottom:8}}>{label}</div><div className="lc" style={{marginBottom:20}}>{list.map(d=>{const sess=d.sessionId?sessions.find(s=>s.id===d.sessionId):null;return <div key={d.id} className="li pc"><div style={{width:36,height:36,borderRadius:8,background:'var(--s2)',display:'flex',alignItems:'center',justifyContent:'center',fontSize:18,flexShrink:0}}>{ico(d.type)}</div><div className="pi"><div className="pn">{d.name}</div><div className="pd">{sess?'📎 '+sess.title+' · ':''}{d.type.toUpperCase()}{d.size?' · '+fmtSz(d.size):''}</div></div><div style={{display:'flex',gap:3}}>{canPrev(d)&&<button className="btn btn-s btn-sm" onClick={()=>setPreview(d)}>{I.eye} View</button>}<button className="btn btn-s btn-sm" onClick={()=>download(d)}>↓</button>{isAdmin&&<button className="btn btn-g btn-sm" style={{color:'var(--err)'}} onClick={()=>del(d.id)}>{I.trash}</button>}</div></div>})}</div></>;
  return <div><div className="ph"><div><div className="pt">Documents</div><div className="ps">{documents.length} file{documents.length!==1?'s':''}</div></div>{isAdmin&&<button className="btn btn-p" onClick={()=>setModal(true)}>{I.plus} Add Document</button>}</div>
    {renderDocs(eventDocs,'Event Documents')}{renderDocs(sessionDocs,'Session Attachments')}
    {documents.length===0&&<div style={{textAlign:'center',padding:60,color:'var(--t3)'}}><div style={{fontSize:36,opacity:.3,marginBottom:8}}>📁</div><div style={{fontSize:14}}>No documents yet</div></div>}
    {modal&&<Modal title="Add Document" onClose={()=>{setModal(null);setFileData(null);setName('');setUrl('')}}>
      <div onClick={()=>fileRef.current?.click()} style={{border:'2px dashed var(--b2)',borderRadius:'var(--rl)',padding:'24px 20px',textAlign:'center',cursor:'pointer',background:'var(--s2)',marginBottom:14}}>
        <input ref={fileRef} type="file" style={{display:'none'}} onChange={handleFile}/>
        {fileData?<div><div style={{fontSize:20,marginBottom:4}}>✅</div><div style={{fontSize:12,fontWeight:600,color:'var(--t1)'}}>{fileData.name}</div><div style={{fontSize:10,color:'var(--t3)'}}>{fmtSz(fileData.size)}</div></div>:<div><div style={{fontSize:20,marginBottom:4,opacity:.4}}>📁</div><div style={{fontSize:12,color:'var(--t2)'}}>Click to upload a file</div></div>}
      </div>
      {!fileData&&<div className="fg"><label className="fl">Or paste URL</label><input className="fi" value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://..."/></div>}
      <div className="fg"><label className="fl">Name *</label><input className="fi" value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Venue Map"/></div>
      <div className="frow"><div className="fg"><label className="fl">Type</label><select className="fsel" value={type} onChange={e=>setType(e.target.value)}><option value="pdf">PDF</option><option value="doc">Document</option><option value="xls">Spreadsheet</option><option value="ppt">Presentation</option><option value="img">Image</option><option value="link">Link</option><option value="zip">Archive</option></select></div>
      <div className="fg"><label className="fl">Session</label><select className="fsel" value={sessionId} onChange={e=>setSessionId(e.target.value)}><option value="">Event-wide</option>{sessions.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select></div></div>
      <div className="factions"><button className="btn btn-s" onClick={()=>{setModal(null);setFileData(null)}}>Cancel</button><button className="btn btn-p" onClick={save}>Add</button></div>
    </Modal>}
    {preview&&<Modal title={preview.name} onClose={()=>setPreview(null)} wide>
      {(preview.type==='img'||preview.mime?.startsWith('image'))&&<img src={preview.url} alt={preview.name} style={{maxWidth:'100%',maxHeight:'70vh',borderRadius:'var(--rs)',display:'block',margin:'0 auto'}}/>}
      {preview.type==='pdf'&&preview.url.startsWith('data:')&&<iframe src={preview.url} style={{width:'100%',height:'70vh',border:'none',borderRadius:'var(--rs)'}} title={preview.name}/>}
      {preview.type==='pdf'&&!preview.url.startsWith('data:')&&<div style={{textAlign:'center',padding:40,color:'var(--t2)'}}>External PDF — click Download to view</div>}
      {preview.type!=='img'&&preview.type!=='pdf'&&!preview.mime?.startsWith('image')&&<div style={{textAlign:'center',padding:40,color:'var(--t2)'}}>Preview not available for this file type. Click Download.</div>}
      <div style={{display:'flex',gap:8,justifyContent:'flex-end',marginTop:12}}><button className="btn btn-p" onClick={()=>download(preview)}>↓ Download</button><button className="btn btn-s" onClick={()=>setPreview(null)}>Close</button></div>
    </Modal>}
  </div>;
}

`;

c = c.replace('// ═══ APP ═══', newPages + '// ═══ APP ═══');

// ══════════════════════════════
// 10. CONVERT ALL TIME DISPLAYS TO 12-HOUR
// ══════════════════════════════
// Replace {s.startTime} – {s.endTime} patterns
c = c.replace(/\{s\.startTime\} – \{s\.endTime\}/g, '{fmt12(s.startTime)} – {fmt12(s.endTime)}');
c = c.replace(/\{s\.startTime\}<\/div>/g, '{fmt12(s.startTime)}</div>');
c = c.replace(/\{s\.endTime\}<\/div>/g, '{fmt12(s.endTime)}</div>');
c = c.replace(/\{selSession\.startTime\}/g, '{fmt12(selSession.startTime)}');
c = c.replace(/\{selSession\.endTime\}/g, '{fmt12(selSession.endTime)}');

// Write
fs.writeFileSync(f, c, 'utf8');

// Verify
const out = fs.readFileSync(f, 'utf8');
const checks = [
  ['AnnouncementsPage', 'Activity Feed page'],
  ['DocumentsPage', 'Documents page'],
  ['ev_cache', 'Event switching cache'],
  ['fmt12', '12-hour time'],
  ['megaphone', 'Megaphone icon'],
  ['switchEv', 'Event switcher icon'],
];
let ok = true;
for (const [s, l] of checks) {
  if (!out.includes(s)) { console.log('❌ Missing: ' + l); ok = false; }
}
if (ok) console.log('✅ All features verified');
else console.log('⚠️  Some features may be missing');
ENDSCRIPT

echo ""
echo "✅ Done! Deploy with:"
echo "  git add . && git commit -m 'Add activity feed, documents, event switcher, 12hr time' && git push"
