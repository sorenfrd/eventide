#!/bin/bash
set -e
cd ~/Desktop/eventide
echo "🔧 Upgrading dashboard..."

node << 'ENDSCRIPT'
const fs = require('fs');
const f = 'src/app/page.jsx';
let c = fs.readFileSync(f, 'utf8');

// Replace DashboardPage entirely
const dashStart = c.indexOf("function DashboardPage(");
const dashEnd = c.indexOf("\nfunction SpeakersPage(");
if (dashStart===-1||dashEnd===-1){console.log('❌ Cannot find DashboardPage');process.exit(1)}

c = c.substring(0, dashStart) + `function DashboardPage({speakers,sessions,attendees,sTypes,event,announcements}){
  const ck=attendees.filter(a=>a.checkedIn).length;
  const tracks=[...new Set(sessions.map(s=>s.track))];
  const totalSignups=attendees.reduce((s,a)=>s+(a.signups||[]).length,0);
  const vip=attendees.filter(a=>a.ticket==='VIP').length;
  const gen=attendees.filter(a=>a.ticket==='General').length;
  const stu=attendees.filter(a=>a.ticket==='Student').length;
  const topSessions=[...sessions].map(s=>({...s,regCount:attendees.filter(a=>(a.signups||[]).includes(s.id)).length})).sort((a,b)=>b.regCount-a.regCount).slice(0,5);
  const sessionsWithCap=sessions.filter(s=>s.capacity>0);
  const nearFull=sessionsWithCap.filter(s=>{const rc=attendees.filter(a=>(a.signups||[]).includes(s.id)).length;return rc>=s.capacity*0.8});
  const dateStr=event?.date?new Date(event.date+'T12:00:00').toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric',year:'numeric'}):'';
  return <div>
    <div className="ph"><div><div className="pt">Dashboard</div>{(event?.name||dateStr)&&<div className="ps">{event?.name}{dateStr?' · '+dateStr:''}{event?.location?' · '+event.location:''}</div>}</div></div>

    {/* KPI Cards */}
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:12,marginBottom:24}}>
      <div className="sc" style={{borderTop:'2px solid var(--acc)',background:'var(--s1)'}}><div className="sl">Sessions</div><div className="sv" style={{color:'var(--acc)'}}>{sessions.length}</div><div className="ss2">{tracks.length} track{tracks.length!==1?'s':''}</div></div>
      <div className="sc" style={{borderTop:'2px solid var(--acc2)',background:'var(--s1)'}}><div className="sl">Speakers</div><div className="sv" style={{color:'var(--acc2)'}}>{speakers.length}</div></div>
      <div className="sc" style={{borderTop:'2px solid var(--acc3)',background:'var(--s1)'}}><div className="sl">Attendees</div><div className="sv" style={{color:'var(--acc3)'}}>{attendees.length}</div><div className="ss2">{ck} checked in</div></div>
      <div className="sc" style={{borderTop:'2px solid var(--ok)',background:'var(--s1)'}}><div className="sl">Check-in</div><div className="sv" style={{color:'var(--ok)'}}>{attendees.length?Math.round(ck/attendees.length*100):0}%</div></div>
      <div className="sc" style={{borderTop:'2px solid #F77F00',background:'var(--s1)'}}><div className="sl">Registrations</div><div className="sv" style={{color:'#F77F00'}}>{totalSignups}</div><div className="ss2">{sessions.length?Math.round(totalSignups/sessions.length*10)/10:0} avg/session</div></div>
    </div>

    {sessions.length===0?<div className="card" style={{textAlign:'center',padding:'50px 20px'}}><div style={{fontSize:40,opacity:.3,marginBottom:12}}>🚀</div><div style={{fontSize:14,fontWeight:600,color:'var(--t2)',marginBottom:4}}>Welcome to Eventide</div><div style={{fontSize:12,color:'var(--t3)',lineHeight:1.6}}>Get started by adding sessions, speakers, and attendees.</div></div>:

    <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:16}}>
      {/* Top Sessions by Registration */}
      <div className="card" style={{padding:0,overflow:'hidden'}}>
        <div style={{padding:'14px 18px',borderBottom:'1px solid var(--b1)',display:'flex',alignItems:'center',justifyContent:'space-between'}}><span style={{fontSize:13,fontWeight:700}}>Top Sessions</span><span style={{fontSize:10,color:'var(--t3)'}}>by registrations</span></div>
        {topSessions.length===0?<div style={{padding:24,textAlign:'center',color:'var(--t3)',fontSize:12}}>No registrations yet</div>:
        topSessions.map((s,i)=>{const tc=(sTypes||[]).find(x=>x.value===s.type)?.color||'var(--acc)';const pct=topSessions[0].regCount?Math.round(s.regCount/topSessions[0].regCount*100):0;
          return <div key={s.id} style={{padding:'10px 18px',borderBottom:'1px solid var(--b1)',display:'flex',alignItems:'center',gap:12}}>
            <div style={{width:22,height:22,borderRadius:6,background:i===0?'var(--acc)':'var(--s3)',display:'flex',alignItems:'center',justifyContent:'center',fontSize:11,fontWeight:800,color:i===0?'#fff':'var(--t3)',flexShrink:0}}>{i+1}</div>
            <div style={{flex:1,minWidth:0}}>
              <div style={{fontSize:12,fontWeight:600,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{s.title}</div>
              <div style={{height:3,borderRadius:2,background:'var(--s3)',marginTop:4,overflow:'hidden'}}><div style={{height:'100%',borderRadius:2,background:tc,width:pct+'%',transition:'width .3s'}}/></div>
            </div>
            <div style={{fontSize:13,fontWeight:700,color:'var(--t1)',minWidth:30,textAlign:'right'}}>{s.regCount}</div>
          </div>})}
      </div>

      {/* Right Column */}
      <div style={{display:'flex',flexDirection:'column',gap:16}}>
        {/* Ticket Breakdown */}
        <div className="card" style={{padding:0,overflow:'hidden'}}>
          <div style={{padding:'14px 18px',borderBottom:'1px solid var(--b1)'}}><span style={{fontSize:13,fontWeight:700}}>Tickets</span></div>
          <div style={{padding:'14px 18px'}}>
            {[['VIP',vip,'var(--acc)'],['General',gen,'var(--acc2)'],['Student',stu,'var(--acc3)']].map(([label,count,color])=><div key={label} style={{display:'flex',alignItems:'center',gap:10,marginBottom:8}}>
              <div style={{width:10,height:10,borderRadius:3,background:color,flexShrink:0}}/>
              <span style={{fontSize:12,color:'var(--t2)',flex:1}}>{label}</span>
              <span style={{fontSize:13,fontWeight:700}}>{count}</span>
              <span style={{fontSize:10,color:'var(--t3)',minWidth:35,textAlign:'right'}}>{attendees.length?Math.round(count/attendees.length*100):0}%</span>
            </div>)}
          </div>
        </div>

        {/* Capacity Alerts */}
        {nearFull.length>0&&<div className="card" style={{padding:0,overflow:'hidden',borderColor:'rgba(239,35,60,.2)'}}>
          <div style={{padding:'12px 18px',borderBottom:'1px solid var(--b1)',display:'flex',alignItems:'center',gap:8}}><span style={{fontSize:12}}>⚠️</span><span style={{fontSize:13,fontWeight:700}}>Near Capacity</span></div>
          {nearFull.map(s=>{const rc=attendees.filter(a=>(a.signups||[]).includes(s.id)).length;return <div key={s.id} style={{padding:'8px 18px',borderBottom:'1px solid var(--b1)',display:'flex',alignItems:'center',gap:10,fontSize:12}}>
            <span style={{flex:1,fontWeight:500}}>{s.title}</span>
            <span style={{fontWeight:700,color:rc>=s.capacity?'var(--err)':'#F77F00'}}>{rc}/{s.capacity}</span>
          </div>})}
        </div>}

        {/* Recent Activity */}
        {announcements&&announcements.length>0&&<div className="card" style={{padding:0,overflow:'hidden'}}>
          <div style={{padding:'12px 18px',borderBottom:'1px solid var(--b1)'}}><span style={{fontSize:13,fontWeight:700}}>Recent Updates</span></div>
          {announcements.slice(0,3).map(a=><div key={a.id} style={{padding:'10px 18px',borderBottom:'1px solid var(--b1)',fontSize:12}}>
            <div style={{fontWeight:600,marginBottom:2}}>{a.title}</div>
            <div style={{color:'var(--t3)',fontSize:10}}>{a.author}</div>
          </div>)}
        </div>}
      </div>
    </div>}
  </div>;
}
` + c.substring(dashEnd);

// Pass event and announcements to DashboardPage
c = c.replace(
  "{page==='dashboard'&&<DashboardPage speakers={speakers} sessions={sessions} attendees={attendees} sTypes={sTypes}/>}",
  "{page==='dashboard'&&<DashboardPage speakers={speakers} sessions={sessions} attendees={attendees} sTypes={sTypes} event={event} announcements={announcements}/>}"
);

// Write
fs.writeFileSync(f, c, 'utf8');
const out = fs.readFileSync(f, 'utf8');
const checks = [
  ['Top Sessions', 'Top sessions panel'],
  ['Tickets', 'Ticket breakdown'],
  ['Near Capacity', 'Capacity alerts'],
  ['Recent Updates', 'Recent activity'],
  ['totalSignups', 'Registration KPI'],
  ['event={event} announcements={announcements}', 'Props passed'],
];
let ok=true;
for(const[s,l]of checks){const f2=out.includes(s);console.log((f2?'✓':'❌')+' '+l);if(!f2)ok=false}
const ob=(out.match(/{/g)||[]).length,cb=(out.match(/}/g)||[]).length;
console.log('Braces: '+ob+'/'+cb+' diff='+(ob-cb));
console.log(ok&&ob===cb?'\n✅ Dashboard upgraded':'⚠️ CHECK ABOVE');
ENDSCRIPT

echo ""
echo "Deploy:"
echo "  git add . && git commit -m 'Enhanced admin dashboard' && git push"
