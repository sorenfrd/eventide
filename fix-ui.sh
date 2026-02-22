#!/bin/bash
set -e
cd ~/Desktop/eventide
echo "🔧 Applying UI fixes..."

node << 'ENDSCRIPT'
const fs = require('fs');
const f = 'src/app/page.jsx';
let c = fs.readFileSync(f, 'utf8');
let changes = 0;

// ═══════════════════════════════════════
// FIX 1+2: Replace ugly native select event switcher 
// with custom themed dropdown + inline new event form.
// Also update brand to show event name.
// ═══════════════════════════════════════

// First add the evSwitcherOpen state
const stateOld = "const[curEventId,setCurEventId]=useState('ev-default');";
const stateNew = "const[curEventId,setCurEventId]=useState('ev-default');\n  const[evSwitcherOpen,setEvSwitcherOpen]=useState(false);const[newEvName,setNewEvName]=useState('');const[newEvDate,setNewEvDate]=useState('');const[creatingEv,setCreatingEv]=useState(false);";
if (c.includes(stateOld)) { c = c.replace(stateOld, stateNew); changes++; }

// Helper to cache + switch event
const switchHelper = `
  const cacheAndSwitch=(id)=>{const cache=JSON.parse(localStorage.getItem('ev_cache')||'{}');cache[curEventId]={event,speakers,sessions,attendees,announcements,documents,sTypes,tags,aC,aL,aF};localStorage.setItem('ev_cache',JSON.stringify(cache));setCurEventId(id);const cached=cache[id];const evInfo=eventsList.find(x=>x.id===id);if(cached){setEvent(cached.event||{name:evInfo?.name||'',date:evInfo?.date||'',endDate:'',location:'',description:''});setSpeakers(cached.speakers||[]);setSessions(cached.sessions||[]);setAttendees(cached.attendees||[]);setAnnouncements(cached.announcements||[]);setDocuments(cached.documents||[]);if(cached.sTypes)setSTypes(cached.sTypes);if(cached.tags)setTags(cached.tags);if(cached.aC)setAC(cached.aC);if(cached.aL)setAL(cached.aL);if(cached.aF)setAF(cached.aF);}else{setEvent({name:evInfo?.name||'',date:evInfo?.date||'',endDate:'',location:'',description:''});setSpeakers([]);setSessions([]);setAttendees([]);setAnnouncements([]);setDocuments([]);}setEvSwitcherOpen(false)};
  const createNewEv=(nm,dt)=>{const nid='ev-'+uid();const nev={id:nid,name:nm,date:dt||'',endDate:dt||'',location:'',description:''};const cache=JSON.parse(localStorage.getItem('ev_cache')||'{}');cache[curEventId]={event,speakers,sessions,attendees,announcements,documents,sTypes,tags,aC,aL,aF};localStorage.setItem('ev_cache',JSON.stringify(cache));setEventsList(p=>[...p,nev]);setCurEventId(nid);setEvent({name:nm,date:dt||'',endDate:dt||'',location:'',description:''});setSpeakers([]);setSessions([]);setAttendees([]);setAnnouncements([]);setDocuments([]);setEvSwitcherOpen(false);setCreatingEv(false);setNewEvName('');setNewEvDate('')};
`;

// Insert helpers after flash function
const afterFlash = "const flash=()=>{setToast('Saved!');setTimeout(()=>setToast(''),1500)};";
if (c.includes(afterFlash)) { c = c.replace(afterFlash, afterFlash + switchHelper); changes++; }

// Now replace the ENTIRE sidebar brand + event switcher block
// Find the old block (brand + native select)
const oldBrandStart = `      <div className="sb-brand">Eventide<small>{curAcct?.name||'Event Manager'}</small></div>
      {!isAttendee&&<div style={{padding:'0 16px 14px'}}><div style={{position:'relative'}}><select`;

const oldBrandEnd = `</select><div style={{position:'absolute',right:10,top:'50%',transform:'translateY(-50%)',pointerEvents:'none',color:'var(--t3)'}}>{I.switchEv}</div></div></div>}`;

const startIdx = c.indexOf(oldBrandStart);
const endIdx = c.indexOf(oldBrandEnd);

if (startIdx !== -1 && endIdx !== -1) {
  const before = c.substring(0, startIdx);
  const after = c.substring(endIdx + oldBrandEnd.length);
  
  const newBrandBlock = `      <div className="sb-brand">Eventide</div>
      {!isAttendee&&<div style={{padding:'0 16px 14px'}}>
        <div style={{position:'relative'}}>
          <div onClick={()=>setEvSwitcherOpen(!evSwitcherOpen)} style={{display:'flex',alignItems:'center',gap:8,width:'100%',padding:'9px 14px',background:'var(--s2)',border:'1px solid var(--b1)',borderRadius:'var(--rs)',cursor:'pointer',transition:'all .15s',borderColor:evSwitcherOpen?'var(--acc)':'var(--b1)'}}>
            <div style={{width:8,height:8,borderRadius:4,background:'var(--acc)',flexShrink:0}}/>
            <div style={{flex:1,minWidth:0}}><div style={{fontSize:12,fontWeight:700,color:'var(--t1)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{eventsList.find(e=>e.id===curEventId)?.name||'Select Event'}</div></div>
            <div style={{color:'var(--t3)',transition:'transform .2s',transform:evSwitcherOpen?'rotate(180deg)':'none'}}>{I.switchEv}</div>
          </div>
          {evSwitcherOpen&&<><div style={{position:'fixed',inset:0,zIndex:18}} onClick={()=>{setEvSwitcherOpen(false);setCreatingEv(false)}}/><div style={{position:'absolute',top:'100%',left:0,right:0,marginTop:4,background:'var(--s1)',border:'1px solid var(--b2)',borderRadius:'var(--rl)',boxShadow:'0 12px 32px rgba(0,0,0,.5)',zIndex:19,overflow:'hidden'}}>
            <div style={{maxHeight:220,overflowY:'auto'}}>
              {eventsList.map(ev=><div key={ev.id} onClick={()=>cacheAndSwitch(ev.id)} style={{padding:'10px 14px',cursor:'pointer',display:'flex',alignItems:'center',gap:10,fontSize:12,borderBottom:'1px solid var(--b1)',background:ev.id===curEventId?'rgba(0,190,153,.06)':'transparent',color:ev.id===curEventId?'var(--acc)':'var(--t2)',transition:'all .1s'}}>
                <div style={{width:6,height:6,borderRadius:3,background:ev.id===curEventId?'var(--acc)':'var(--s3)',flexShrink:0}}/>
                <div style={{flex:1,minWidth:0}}><div style={{fontWeight:600,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{ev.name}</div>{ev.date&&<div style={{fontSize:10,color:'var(--t3)',marginTop:1}}>{new Date(ev.date+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})}</div>}</div>
                {ev.id===curEventId&&<div style={{color:'var(--acc)',fontSize:10}}>✓</div>}
              </div>)}
            </div>
            {isAdmin&&!creatingEv&&<div style={{padding:'8px 12px',borderTop:'1px solid var(--b1)'}}><button className="btn btn-p btn-sm" style={{width:'100%'}} onClick={e=>{e.stopPropagation();setCreatingEv(true)}}>{I.plus} New Event</button></div>}
            {isAdmin&&creatingEv&&<div style={{padding:'12px',borderTop:'1px solid var(--b1)',background:'var(--s2)'}} onClick={e=>e.stopPropagation()}>
              <input className="fi" value={newEvName} onChange={e=>setNewEvName(e.target.value)} placeholder="Event name" style={{marginBottom:6,padding:'7px 10px',fontSize:12}} autoFocus/>
              <input className="fi" type="date" value={newEvDate} onChange={e=>setNewEvDate(e.target.value)} style={{marginBottom:8,padding:'7px 10px',fontSize:12}}/>
              <div style={{display:'flex',gap:6}}><button className="btn btn-s btn-sm" style={{flex:1}} onClick={()=>setCreatingEv(false)}>Cancel</button><button className="btn btn-p btn-sm" style={{flex:1}} onClick={()=>{if(newEvName)createNewEv(newEvName,newEvDate)}}>Create</button></div>
            </div>}
          </div></>}
        </div>
      </div>}`;

  c = before + newBrandBlock + after;
  changes++;
}

// ═══════════════════════════════════════
// FIX 3: Documents page — remove session picker.
// Docs uploaded here are always event-wide.
// ═══════════════════════════════════════

// Find and replace DocumentsPage
const docStart = c.indexOf("// ═══ DOCUMENTS ═══");
const docEnd = c.indexOf("// ═══ APP ═══");

if (docStart !== -1 && docEnd !== -1) {
  const before2 = c.substring(0, docStart);
  const after2 = c.substring(docEnd);
  
  const newDocPage = `// ═══ DOCUMENTS ═══
function DocumentsPage({documents,setDocuments,sessions,doSave,curUser,isAdmin}){
  const[modal,setModal]=useState(null);const[preview,setPreview]=useState(null);
  const[name,setName]=useState('');const[url,setUrl]=useState('');const[type,setType]=useState('pdf');
  const[fileData,setFileData]=useState(null);const fileRef=useRef();
  const handleFile=e=>{const f=e.target.files?.[0];if(!f)return;if(!name)setName(f.name.replace(/\\.[^.]+$/,''));const ext=f.name.split('.').pop().toLowerCase();setType({pdf:'pdf',doc:'doc',docx:'doc',xls:'xls',xlsx:'xls',ppt:'ppt',pptx:'ppt',png:'img',jpg:'img',jpeg:'img',gif:'img',zip:'zip'}[ext]||'link');const r=new FileReader();r.onload=ev=>setFileData({name:f.name,data:ev.target.result,size:f.size,mime:f.type});r.readAsDataURL(f)};
  const save=()=>{if(!name)return;const d={id:'doc-'+uid(),name,url:fileData?.data||url||'#',type,size:fileData?.size||0,uploadedBy:curUser.name,createdAt:new Date().toISOString(),sessionId:null,fileName:fileData?.name,mime:fileData?.mime};setDocuments(p=>[...p,d]);setName('');setUrl('');setType('pdf');setFileData(null);setModal(null);doSave()};
  const del=id=>{setDocuments(p=>p.filter(x=>x.id!==id));doSave()};
  const download=d=>{const a=document.createElement('a');a.href=d.url;a.download=d.fileName||d.name;if(d.url.startsWith('data:'))a.click();else{a.target='_blank';a.rel='noopener';a.click()}};
  const ico=t=>({pdf:'📄',doc:'📝',xls:'📊',ppt:'📊',img:'🖼️',zip:'📦',link:'🔗'}[t]||'📎');
  const fmtSz=s=>{if(!s)return'';if(s<1048576)return Math.round(s/1024)+'KB';return(s/1048576).toFixed(1)+'MB'};
  const canPrev=d=>d.url&&d.url!=='#'&&(d.type==='img'||d.mime?.startsWith('image')||d.type==='pdf');
  return <div><div className="ph"><div><div className="pt">Documents</div><div className="ps">{documents.length} file{documents.length!==1?'s':''}</div></div>
    {isAdmin&&<button className="btn btn-p" onClick={()=>setModal(true)}>{I.plus} Add Document</button>}</div>
    {documents.length>0&&<div className="lc">{documents.map(d=><div key={d.id} className="li pc">
      <div style={{width:40,height:40,borderRadius:10,background:'var(--s2)',display:'flex',alignItems:'center',justifyContent:'center',fontSize:20,flexShrink:0}}>{ico(d.type)}</div>
      <div className="pi"><div className="pn">{d.name}</div><div className="pd">{d.type.toUpperCase()}{d.size?' · '+fmtSz(d.size):''} · {d.uploadedBy}</div></div>
      <div style={{display:'flex',gap:4}}>
        {canPrev(d)&&<button className="btn btn-s btn-sm" onClick={()=>setPreview(d)}>{I.eye} View</button>}
        <button className="btn btn-s btn-sm" onClick={()=>download(d)}>↓ Download</button>
        {isAdmin&&<button className="btn btn-g btn-sm" style={{color:'var(--err)'}} onClick={()=>del(d.id)}>{I.trash}</button>}
      </div>
    </div>)}</div>}
    {documents.length===0&&<div className="card" style={{textAlign:'center',padding:'50px 20px'}}><div style={{fontSize:40,opacity:.3,marginBottom:12}}>📁</div><div style={{fontSize:14,color:'var(--t2)',marginBottom:4}}>No documents uploaded yet</div><div style={{fontSize:12,color:'var(--t3)'}}>Upload event maps, handouts, guides, and more.</div></div>}
    {modal&&<Modal title="Upload Document" onClose={()=>{setModal(null);setFileData(null);setName('');setUrl('')}}>
      <div onClick={()=>fileRef.current?.click()} style={{border:'2px dashed var(--b2)',borderRadius:'var(--rl)',padding:'28px 20px',textAlign:'center',cursor:'pointer',background:'var(--s2)',marginBottom:16,transition:'all .15s'}}>
        <input ref={fileRef} type="file" style={{display:'none'}} onChange={handleFile}/>
        {fileData?<div><div style={{fontSize:24,marginBottom:6}}>✅</div><div style={{fontSize:13,fontWeight:600,color:'var(--t1)'}}>{fileData.name}</div><div style={{fontSize:11,color:'var(--t3)',marginTop:2}}>{fmtSz(fileData.size)} — click to change</div></div>:<div><div style={{fontSize:24,marginBottom:6,opacity:.4}}>📁</div><div style={{fontSize:13,color:'var(--t2)'}}>Click to upload a file</div><div style={{fontSize:10,color:'var(--t3)',marginTop:4}}>PDF, images, documents, spreadsheets</div></div>}
      </div>
      {!fileData&&<><div style={{textAlign:'center',fontSize:10,color:'var(--t3)',margin:'0 0 12px',textTransform:'uppercase',letterSpacing:1}}>or link external URL</div><div className="fg"><input className="fi" value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://drive.google.com/..."/></div></>}
      <div className="frow"><div className="fg"><label className="fl">Name *</label><input className="fi" value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Venue Map"/></div><div className="fg"><label className="fl">Type</label><select className="fsel" value={type} onChange={e=>setType(e.target.value)}><option value="pdf">PDF</option><option value="doc">Document</option><option value="xls">Spreadsheet</option><option value="ppt">Presentation</option><option value="img">Image</option><option value="link">Link</option><option value="zip">Archive</option></select></div></div>
      <div className="factions"><button className="btn btn-s" onClick={()=>{setModal(null);setFileData(null)}}>Cancel</button><button className="btn btn-p" onClick={save}>Upload</button></div>
    </Modal>}
    {preview&&<Modal title={preview.name} onClose={()=>setPreview(null)} wide>
      {(preview.type==='img'||preview.mime?.startsWith('image'))&&<img src={preview.url} alt={preview.name} style={{maxWidth:'100%',maxHeight:'70vh',borderRadius:'var(--rs)',display:'block',margin:'0 auto'}}/>}
      {preview.type==='pdf'&&preview.url.startsWith('data:')&&<iframe src={preview.url} style={{width:'100%',height:'70vh',border:'none',borderRadius:'var(--rs)'}} title={preview.name}/>}
      {preview.type==='pdf'&&!preview.url.startsWith('data:')&&<div style={{textAlign:'center',padding:40,color:'var(--t2)'}}>External PDF — click Download</div>}
      {!['img','pdf'].includes(preview.type)&&!preview.mime?.startsWith('image')&&<div style={{textAlign:'center',padding:40,color:'var(--t2)'}}>Preview not available</div>}
      <div style={{display:'flex',gap:8,justifyContent:'flex-end',marginTop:12}}><button className="btn btn-p" onClick={()=>download(preview)}>↓ Download</button><button className="btn btn-s" onClick={()=>setPreview(null)}>Close</button></div>
    </Modal>}
  </div>;
}

`;
  c = before2 + newDocPage + after2;
  changes++;
}

// ═══════════════════════════════════════
// FIX 4: Clean up SessionsPage — less busy, cleaner cards
// ═══════════════════════════════════════

const sessStart = c.indexOf("function SessionsPage(");
const sessEnd = c.indexOf("\nfunction AttendeesPage(");

if (sessStart !== -1 && sessEnd !== -1) {
  const before3 = c.substring(0, sessStart);
  const after3 = c.substring(sessEnd);

  const newSessionsPage = `function SessionsPage({sessions,speakers,setSessions,sTypes,tags,doSave}){
  const[modal,setModal]=useState(null);const[search,setSearch]=useState('');const[fT,setFT]=useState('all');const[fTy,setFTy]=useState('all');
  const save=s=>{setSessions(p=>p.find(x=>x.id===s.id)?p.map(x=>x.id===s.id?s:x):[...p,s]);setModal(null);doSave()};
  const del=id=>{setSessions(p=>p.filter(x=>x.id!==id));doSave()};
  const dup=s=>{const ns={...s,id:\`ss-\${uid()}\`,title:s.title+' (Copy)',signups:[]};setSessions(p=>[...p,ns]);doSave()};
  const tracks=['all',...new Set(sessions.map(s=>s.track))];
  let fil=sessions.filter(s=>s.title.toLowerCase().includes(search.toLowerCase()));
  if(fT!=='all')fil=fil.filter(s=>s.track===fT);if(fTy!=='all')fil=fil.filter(s=>s.type===fTy);
  const sorted=[...fil].sort((a,b)=>a.date===b.date?a.startTime.localeCompare(b.startTime):a.date.localeCompare(b.date));
  const dates=[...new Set(sorted.map(s=>s.date))];
  return <div><div className="ph"><div><div className="pt">Sessions</div><div className="ps">{sessions.length} session{sessions.length!==1?'s':''}</div></div>
    <div style={{display:'flex',gap:10,alignItems:'center',flexWrap:'wrap'}}><div className="sbar">{I.search}<input placeholder="Search sessions..." value={search} onChange={e=>setSearch(e.target.value)}/></div><button className="btn btn-p" onClick={()=>setModal(true)}>{I.plus} New</button></div></div>
    <div style={{display:'flex',gap:4,marginBottom:16,flexWrap:'wrap',alignItems:'center'}}>
      {tracks.map(t=><button key={t} className={\`btn btn-sm \${fT===t?'btn-p':'btn-s'}\`} onClick={()=>setFT(t)} style={{fontSize:11}}>{t==='all'?'All Tracks':t}</button>)}
      <div style={{width:1,height:16,background:'var(--b1)',margin:'0 4px'}}/>
      {['all',...sTypes.map(t=>t.value)].map(t=>{const st=sTypes.find(x=>x.value===t);return <button key={t} className={\`btn btn-sm \${fTy===t?'btn-p':'btn-s'}\`} onClick={()=>setFTy(t)} style={{fontSize:11}}>{t==='all'?'All Types':st?.label||t}</button>})}
    </div>
    {sessions.length===0?<div className="card" style={{textAlign:'center',padding:'50px 20px'}}><div style={{fontSize:40,opacity:.3,marginBottom:12}}>📋</div><div style={{fontSize:14,color:'var(--t2)',marginBottom:4}}>No sessions yet</div><div style={{fontSize:12,color:'var(--t3)',marginBottom:16}}>Create your first session to build the agenda.</div><button className="btn btn-p" onClick={()=>setModal(true)}>{I.plus} Create Session</button></div>:
    <>{dates.map(d=>{const ds=sorted.filter(s=>s.date===d);const dl=new Date(d+'T12:00:00').toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'});
      return <div key={d} style={{marginBottom:20}}><div className="tl-time">{dl} <span style={{fontWeight:500,fontSize:10,color:'var(--t3)',letterSpacing:0,textTransform:'none'}}>— {ds.length} session{ds.length!==1?'s':''}</span></div>
      {ds.map(s=>{const spks=s.speakers.map(id=>speakers.find(x=>x.id===id)).filter(Boolean);const tc=(sTypes||[]).find(x=>x.value===s.type)?.color||'var(--acc)';
        return <div key={s.id} style={{display:'flex',gap:0,marginBottom:4,borderRadius:'var(--rs)',overflow:'hidden',background:'var(--s1)',border:'1px solid var(--b1)',transition:'all .15s',cursor:'pointer'}} onClick={()=>setModal(s)}>
          <div style={{width:3,background:tc,flexShrink:0}}/>
          <div style={{padding:'12px 16px',flex:1,display:'flex',alignItems:'center',gap:14,minWidth:0}}>
            <div style={{minWidth:55,flexShrink:0,textAlign:'center'}}><div style={{fontSize:13,fontWeight:700,color:'var(--t1)'}}>{fmt12(s.startTime)}</div><div style={{fontSize:10,color:'var(--t3)',marginTop:1}}>{fmt12(s.endTime)}</div></div>
            <div style={{flex:1,minWidth:0}}>
              <div style={{fontSize:13,fontWeight:600,color:'var(--t1)',marginBottom:3,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{s.title}</div>
              <div style={{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap'}}>
                <STag type={s.type} types={sTypes}/>
                {s.track&&<span style={{fontSize:10,color:'var(--t3)'}}>{s.track}</span>}
                {s.room&&<span style={{fontSize:10,color:'var(--t3)'}}>· {s.room}</span>}
                {spks.length>0&&<span style={{fontSize:10,color:'var(--t3)'}}>· {spks.map(x=>x.name).join(', ')}</span>}
              </div>
            </div>
            <div style={{display:'flex',gap:2,flexShrink:0}} onClick={e=>e.stopPropagation()}>
              <button className="btn btn-g btn-sm" title="Duplicate" onClick={()=>dup(s)}>{I.copy}</button>
              <button className="btn btn-g btn-sm" style={{color:'var(--err)'}} title="Delete" onClick={()=>del(s.id)}>{I.trash}</button>
            </div>
          </div>
        </div>})}</div>})}
    {fil.length===0&&sessions.length>0&&<div style={{textAlign:'center',padding:60,color:'var(--t3)'}}>No matching sessions</div>}</>}
    {modal&&<Modal title={modal===true?'Create Session':'Edit Session'} onClose={()=>setModal(null)} wide><SessionForm session={modal===true?null:modal} speakers={speakers} sTypes={sTypes} tags={tags} onSave={save} onClose={()=>setModal(null)}/></Modal>}
  </div>;
}
`;
  c = before3 + newSessionsPage + after3;
  changes++;
}

// Write
fs.writeFileSync(f, c, 'utf8');

// Verify
const out = fs.readFileSync(f, 'utf8');
const v = [
  ['evSwitcherOpen', 'Custom event switcher state'],
  ['cacheAndSwitch', 'Event switch helper'],
  ['createNewEv', 'New event creator'],
  ['fixed,inset:0,zIndex:18', 'Backdrop overlay'],
  ['Upload Document', 'Doc modal without session picker'],
  ['cursor:\'pointer\'}} onClick={()=>setModal(s)}', 'Clickable session rows'],
];
let ok = true;
for (const [s,l] of v) { if (!out.includes(s)) { console.log('❌ ' + l); ok = false; } else console.log('✓ ' + l); }
console.log(ok ? '\n✅ All fixes applied (' + changes + ' changes)' : '\n⚠️ Some fixes missing');

// Brace check
const ob = (out.match(/{/g)||[]).length;
const cb = (out.match(/}/g)||[]).length;
console.log('Braces: ' + ob + ' open, ' + cb + ' close, diff=' + (ob-cb));
ENDSCRIPT

echo ""
echo "Deploy:"
echo "  git add . && git commit -m 'Fix event switcher, docs, sessions UI' && git push"
