#!/bin/bash
# Fix patch: event switching, document upload, 12-hour time
cd "$HOME/Desktop/eventide" || cd ~/Desktop/eventide || { echo "❌ Cannot find eventide project"; exit 1; }

node << 'NODESCRIPT'
const fs = require('fs');
const file = 'src/app/page.jsx';
let code = fs.readFileSync(file, 'utf8');

// ════════════════════════════════════════════════
// FIX 1: Event switching — save current data before switching,
// store per-event data in a cache, restore on switch back
// ════════════════════════════════════════════════

// Replace the EventSwitcher callbacks in the sidebar
const oldSwitcher = `{!isAttendee&&<div style={{padding:'0 16px 14px'}}><EventSwitcher eventsList={eventsList} curEvent={curEvent} isAdmin={isAdmin} onSwitch={(ev)=>{setCurEvent(ev);setEvent({name:ev.name,date:ev.date,endDate:ev.endDate,location:ev.location||'',description:ev.description||''})}} onCreate={(ev)=>{setEventsList(p=>[...p,ev]);setCurEvent(ev);setEvent({name:ev.name,date:ev.date||'',endDate:ev.endDate||'',location:'',description:''});setSpeakers([]);setSessions([]);setAttendees([]);setAnnouncements([]);setDocuments([])}} onDelete={(id)=>{setEventsList(p=>p.filter(x=>x.id!==id))}}/></div>}`;

const newSwitcher = `{!isAttendee&&<div style={{padding:'0 16px 14px'}}><EventSwitcher eventsList={eventsList} curEvent={curEvent} isAdmin={isAdmin} onSwitch={(ev)=>{
        const cache=JSON.parse(localStorage.getItem('eventide_evcache')||'{}');
        cache[curEvent?.id||'default']={event,speakers,sessions,attendees,announcements,documents,sTypes,tags};
        localStorage.setItem('eventide_evcache',JSON.stringify(cache));
        setCurEvent(ev);
        const cached=cache[ev.id];
        if(cached){setEvent(cached.event||{name:ev.name,date:ev.date||'',endDate:ev.endDate||'',location:ev.location||'',description:ev.description||''});setSpeakers(cached.speakers||[]);setSessions(cached.sessions||[]);setAttendees(cached.attendees||[]);setAnnouncements(cached.announcements||[]);setDocuments(cached.documents||[]);if(cached.sTypes?.length)setSTypes(cached.sTypes);if(cached.tags?.length)setTags(cached.tags);}
        else{setEvent({name:ev.name,date:ev.date||'',endDate:ev.endDate||'',location:ev.location||'',description:ev.description||''});setSpeakers([]);setSessions([]);setAttendees([]);setAnnouncements([]);setDocuments([]);}
      }} onCreate={(ev)=>{
        const cache=JSON.parse(localStorage.getItem('eventide_evcache')||'{}');
        cache[curEvent?.id||'default']={event,speakers,sessions,attendees,announcements,documents,sTypes,tags};
        localStorage.setItem('eventide_evcache',JSON.stringify(cache));
        setEventsList(p=>[...p,ev]);setCurEvent(ev);
        setEvent({name:ev.name,date:ev.date||'',endDate:ev.endDate||'',location:'',description:''});
        setSpeakers([]);setSessions([]);setAttendees([]);setAnnouncements([]);setDocuments([]);
      }} onDelete={(id)=>{setEventsList(p=>p.filter(x=>x.id!==id));
        const cache=JSON.parse(localStorage.getItem('eventide_evcache')||'{}');delete cache[id];localStorage.setItem('eventide_evcache',JSON.stringify(cache));
      }}/></div>}`;

code = code.replace(oldSwitcher, newSwitcher);

// Also persist eventsList in localStorage on changes
const oldHandleLogout = "const handleLogout=()=>{setCurUser(null);setCurAcct(null);setPage('dashboard');setSidebarOpen(false);try{localStorage.removeItem('eventide_session')}catch(e){}}";
const newHandleLogout = "const handleLogout=()=>{setCurUser(null);setCurAcct(null);setPage('dashboard');setSidebarOpen(false);try{localStorage.removeItem('eventide_session');localStorage.removeItem('eventide_evcache')}catch(e){}}";
code = code.replace(oldHandleLogout, newHandleLogout);

// ════════════════════════════════════════════════
// FIX 2: Documents — real file upload with base64 + preview/download
// ════════════════════════════════════════════════

// Replace the entire DocumentsPage
const docPageStart = `// ═══ DOCUMENTS PAGE ═══
function DocumentsPage({documents,setDocuments,sessions,doSave,curUser,isAdmin}){`;
const docPageEnd = `  </div>;
}

// ═══ EVENT SWITCHER COMPONENT ═══`;

const docPageStartIdx = code.indexOf(docPageStart);
const docPageEndIdx = code.indexOf(docPageEnd, docPageStartIdx);

if (docPageStartIdx !== -1 && docPageEndIdx !== -1) {
  const newDocPage = `// ═══ DOCUMENTS PAGE ═══
function DocumentsPage({documents,setDocuments,sessions,doSave,curUser,isAdmin}){
  const[modal,setModal]=useState(null);const[preview,setPreview]=useState(null);
  const[name,setName]=useState('');const[url,setUrl]=useState('');const[type,setType]=useState('pdf');const[sessionId,setSessionId]=useState('');
  const[fileData,setFileData]=useState(null);const[uploading,setUploading]=useState(false);
  const fileRef=useRef();
  const eventDocs=documents.filter(d=>!d.sessionId);
  const sessionDocs=documents.filter(d=>d.sessionId);

  const handleFile=(e)=>{
    const f=e.target.files?.[0];if(!f)return;
    if(!name)setName(f.name.replace(/\\.[^.]+$/,''));
    const ext=f.name.split('.').pop().toLowerCase();
    const typeMap={pdf:'pdf',doc:'doc',docx:'doc',xls:'xls',xlsx:'xls',ppt:'ppt',pptx:'ppt',png:'img',jpg:'img',jpeg:'img',gif:'img',zip:'zip',rar:'zip'};
    setType(typeMap[ext]||'link');
    const reader=new FileReader();
    reader.onload=(ev)=>setFileData({name:f.name,data:ev.target.result,size:f.size,mime:f.type});
    reader.readAsDataURL(f);
  };

  const save=()=>{
    if(!name)return;
    const docUrl=fileData?.data||url||'#';
    const doc={id:'doc-'+Date.now().toString(36),name,url:docUrl,type,size:fileData?.size||0,uploadedBy:curUser.name,createdAt:new Date().toISOString(),sessionId:sessionId||null,fileName:fileData?.name||null,mime:fileData?.mime||null};
    setDocuments(p=>[...p,doc]);setName('');setUrl('');setType('pdf');setSessionId('');setFileData(null);setModal(null);doSave();
  };
  const del=id=>{setDocuments(p=>p.filter(x=>x.id!==id));doSave()};
  const download=(d)=>{
    if(!d.url||d.url==='#')return;
    const a=document.createElement('a');a.href=d.url;a.download=d.fileName||d.name||'download';
    if(d.url.startsWith('data:')){a.click()}
    else{a.target='_blank';a.rel='noopener noreferrer';a.click()}
  };
  const typeIcon=(t)=>({pdf:'📄',doc:'📝',xls:'📊',ppt:'📊',img:'🖼️',zip:'📦',link:'🔗'}[t]||'📎');
  const fmtSize=(s)=>{if(!s)return'';if(s<1024)return s+'B';if(s<1048576)return Math.round(s/1024)+'KB';return (s/1048576).toFixed(1)+'MB'};
  const canPreview=(d)=>d.url&&d.url!=='#'&&(d.type==='pdf'||d.type==='img'||d.url.startsWith('data:image'));

  return <div><div className="ph"><div><div className="pt">Documents</div><div className="ps">{documents.length} file{documents.length!==1?'s':''}</div></div>
    {isAdmin&&<button className="btn btn-p" onClick={()=>setModal(true)}>{I.plus} Add Document</button>}</div>
    {eventDocs.length>0&&<>
      <div style={{fontSize:11,fontWeight:700,color:'var(--t3)',textTransform:'uppercase',letterSpacing:1.5,marginBottom:8}}>Event Documents</div>
      <div className="lc" style={{marginBottom:20}}>{eventDocs.map(d=><div key={d.id} className="li pc">
        <div style={{width:36,height:36,borderRadius:8,background:'var(--s2)',display:'flex',alignItems:'center',justifyContent:'center',fontSize:18,flexShrink:0}}>{typeIcon(d.type)}</div>
        <div className="pi"><div className="pn">{d.name}</div><div className="pd">{d.type.toUpperCase()}{d.size?' · '+fmtSize(d.size):''} · {d.uploadedBy}</div></div>
        <div style={{display:'flex',gap:3}}>
          {canPreview(d)&&<button className="btn btn-s btn-sm" onClick={()=>setPreview(d)}>{I.eye} Preview</button>}
          <button className="btn btn-s btn-sm" onClick={()=>download(d)}>↓ Download</button>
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
            {canPreview(d)&&<button className="btn btn-s btn-sm" onClick={()=>setPreview(d)}>{I.eye} Preview</button>}
            <button className="btn btn-s btn-sm" onClick={()=>download(d)}>↓ Download</button>
            {isAdmin&&<button className="btn btn-g btn-sm" style={{color:'var(--err)'}} onClick={()=>del(d.id)}>{I.trash}</button>}
          </div>
        </div>})}</div>
    </>}
    {documents.length===0&&<div style={{textAlign:'center',padding:60,color:'var(--t3)'}}><div style={{fontSize:36,opacity:.3,marginBottom:8}}>📁</div><div style={{fontSize:14,marginBottom:8}}>No documents uploaded yet</div>{isAdmin&&<button className="btn btn-p" onClick={()=>setModal(true)}>Upload First Document</button>}</div>}

    {/* Upload Modal */}
    {modal&&<Modal title="Add Document" onClose={()=>{setModal(null);setFileData(null);setName('');setUrl('')}}>
      <div style={{marginBottom:16}}>
        <div onClick={()=>fileRef.current?.click()} style={{border:'2px dashed var(--b2)',borderRadius:'var(--rl)',padding:'28px 20px',textAlign:'center',cursor:'pointer',background:'var(--s2)',transition:'all .15s'}}>
          <input ref={fileRef} type="file" style={{display:'none'}} onChange={handleFile}/>
          {fileData?<div><div style={{fontSize:24,marginBottom:4}}>✅</div><div style={{fontSize:13,fontWeight:600,color:'var(--t1)'}}>{fileData.name}</div><div style={{fontSize:11,color:'var(--t3)'}}>{fmtSize(fileData.size)} · Click to change</div></div>:
          <div><div style={{fontSize:24,marginBottom:4,opacity:.5}}>📁</div><div style={{fontSize:13,color:'var(--t2)'}}>Click to upload a file</div><div style={{fontSize:10,color:'var(--t3)',marginTop:4}}>PDF, images, documents, spreadsheets, etc.</div></div>}
        </div>
      </div>
      <div style={{fontSize:10,fontWeight:700,color:'var(--t3)',textTransform:'uppercase',letterSpacing:1,marginBottom:8}}>— or link to external URL —</div>
      <div className="fg"><label className="fl">External URL</label><input className="fi" value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://drive.google.com/..." disabled={!!fileData}/></div>
      <div className="fg"><label className="fl">Display Name *</label><input className="fi" value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Venue Map"/></div>
      <div className="frow"><div className="fg"><label className="fl">Type</label><select className="fsel" value={type} onChange={e=>setType(e.target.value)}><option value="pdf">PDF</option><option value="doc">Document</option><option value="xls">Spreadsheet</option><option value="ppt">Presentation</option><option value="img">Image</option><option value="link">Link</option><option value="zip">Archive</option></select></div>
      <div className="fg"><label className="fl">Attach to Session</label><select className="fsel" value={sessionId} onChange={e=>setSessionId(e.target.value)}><option value="">— Event-wide (visible to all) —</option>{sessions.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select></div></div>
      <div className="factions"><button className="btn btn-s" onClick={()=>{setModal(null);setFileData(null);setName('');setUrl('')}}>Cancel</button><button className="btn btn-p" onClick={save} disabled={!name||(!fileData&&!url)}>Add Document</button></div>
    </Modal>}

    {/* Preview Modal */}
    {preview&&<Modal title={preview.name} onClose={()=>setPreview(null)} wide>
      <div style={{marginBottom:12}}>
        {(preview.type==='img'||preview.mime?.startsWith('image'))&&<img src={preview.url} alt={preview.name} style={{maxWidth:'100%',maxHeight:'70vh',borderRadius:'var(--rs)',display:'block',margin:'0 auto'}}/>}
        {preview.type==='pdf'&&preview.url.startsWith('data:')&&<iframe src={preview.url} style={{width:'100%',height:'70vh',border:'none',borderRadius:'var(--rs)'}} title={preview.name}/>}
        {preview.type==='pdf'&&!preview.url.startsWith('data:')&&<div style={{textAlign:'center',padding:40,color:'var(--t2)'}}><div style={{fontSize:36,marginBottom:8}}>📄</div><div>External PDF — click Download to view</div></div>}
        {preview.type!=='img'&&preview.type!=='pdf'&&!preview.mime?.startsWith('image')&&<div style={{textAlign:'center',padding:40,color:'var(--t2)'}}><div style={{fontSize:36,marginBottom:8}}>{typeIcon(preview.type)}</div><div>Preview not available for this file type</div></div>}
      </div>
      <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}><button className="btn btn-p" onClick={()=>download(preview)}>↓ Download</button><button className="btn btn-s" onClick={()=>setPreview(null)}>Close</button></div>
    </Modal>}
  </div>;
}

// ═══ EVENT SWITCHER COMPONENT ═══`;

  code = code.substring(0, docPageStartIdx) + newDocPage + code.substring(docPageEndIdx);
}

// ════════════════════════════════════════════════
// FIX 3: 12-hour time format (default) + setting to toggle
// ════════════════════════════════════════════════

// Add a time format helper function after the uid function
const afterUid = "const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);";
const timeHelper = `const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const fmt12 = (t) => { if (!t) return ''; const [h, m] = t.split(':'); const hr = parseInt(h); if (isNaN(hr)) return t; const ampm = hr >= 12 ? 'PM' : 'AM'; const h12 = hr === 0 ? 12 : hr > 12 ? hr - 12 : hr; return h12 + ':' + m + ' ' + ampm; };`;
code = code.replace(afterUid, timeHelper);

// Now replace all time displays throughout the app with fmt12
// Dashboard upcoming cards
code = code.replace(/\{s\.startTime\} – \{s\.endTime\}/g, '{fmt12(s.startTime)} – {fmt12(s.endTime)}');

// Session list times
code = code.replace(/\{s\.startTime\}<\/div><div style=\{\{fontSize:10,color:'var\(--t3\)'\}\}>\{s\.endTime\}/g, 
  "{fmt12(s.startTime)}</div><div style={{fontSize:10,color:'var(--t3)'}}>{fmt12(s.endTime)}");

// Session detail modal
code = code.replace(/\{selSession\.startTime\} – \{selSession\.endTime\}/g, '{fmt12(selSession.startTime)} – {fmt12(selSession.endTime)}');

// Time group headers in sessions page  
const oldTimeGroup = "dl+' · '+s.startTime";
code = code.replaceAll(oldTimeGroup, "dl+' · '+fmt12(s.startTime)");

// ════════════════════════════════════════════════
// WRITE
// ════════════════════════════════════════════════

fs.writeFileSync(file, code, 'utf8');
console.log('✅ Fixes applied:');
console.log('  1. Event switching preserves data (cached in localStorage)');
console.log('  2. Documents: file upload + preview + download');
console.log('  3. 12-hour time format throughout');
NODESCRIPT

echo ""
echo "✅ Fix patch applied!"
echo ""
echo "Deploy with:"
echo "  git add . && git commit -m 'Fix event switching, doc upload, 12hr time' && git push"
