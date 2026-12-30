"use client";
import { useState, useRef, useMemo, useCallback, useEffect } from "react";
import { createClient } from "@supabase/supabase-js";
import { agendaRoomsHTML } from "@/lib/agendaRooms";

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const fmt12 = (t) => { if (!t) return ''; const [h, m] = t.split(':'); const hr = parseInt(h); if (isNaN(hr)) return t; const ampm = hr >= 12 ? 'PM' : 'AM'; const h12 = hr === 0 ? 12 : hr > 12 ? hr - 12 : hr; return h12 + ':' + m + ' ' + ampm; };
const AVATAR_COLORS = ["#00BE99","#7B2CBF","#0096C7","#2DC653","#E63946","#F77F00","#6A4C93","#457B9D"];

// ═══ ALL SOCIAL PLATFORMS ═══
const SOCIAL_PLATFORMS = [
  {key:'linkedin',label:'LinkedIn',icon:'in',color:'#0A66C2'},
  {key:'twitter',label:'Twitter / X',icon:'𝕏',color:'#1DA1F2'},
  {key:'youtube',label:'YouTube',icon:'▶',color:'#FF0000'},
  {key:'instagram',label:'Instagram',icon:'📷',color:'#E4405F'},
  {key:'facebook',label:'Facebook',icon:'f',color:'#1877F2'},
  {key:'tiktok',label:'TikTok',icon:'♪',color:'#010101'},
  {key:'github',label:'GitHub',icon:'⌨',color:'#333333'},
  {key:'website',label:'Website',icon:'🌐',color:'#00BE99'},
];

// ═══ SUPABASE CLIENT ═══
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
const sb = (SUPABASE_URL && SUPABASE_KEY) ? createClient(SUPABASE_URL, SUPABASE_KEY) : null;

// ═══ SUPABASE DATA LAYER ═══
// Accounts: [{id, name, users:[{id,email,name,role,phone,speakerId}]}]
// Passwords live in Supabase Auth only; a user's profile is matched by email.
const saveAccounts = async (accountsList) => {
  if (!sb) return;
  try {
    for (const acct of accountsList) {
      const { data: existing } = await sb.from('accounts').select('id').eq('id', acct.id).single();
      if (existing) {
        await sb.from('accounts').update({ name: acct.name }).eq('id', acct.id);
      } else {
        await sb.from('accounts').insert({ id: acct.id, name: acct.name });
      }
      // Sync users for this account
      for (const u of (acct.users || [])) {
        const { data: eu } = await sb.from('users').select('id').eq('id', u.id).single();
        const row = { id: u.id, account_id: acct.id, name: u.name, email: (u.email || '').toLowerCase(), role: u.role, phone: u.phone || '', speaker_id: u.speakerId || null };
        if (eu) await sb.from('users').update(row).eq('id', u.id);
        else await sb.from('users').insert(row);
      }
    }
  } catch (e) { console.error('saveAccounts error:', e); }
};

const loadAccounts = async () => {
  if (!sb) return null;
  try {
    const { data: accts } = await sb.from('accounts').select('*');
    if (!accts || accts.length === 0) return null;
    const result = [];
    for (const a of accts) {
      const { data: users } = await sb.from('users').select('*').eq('account_id', a.id);
      result.push({
        id: a.id, name: a.name,
        users: (users || []).map(u => ({ id: u.id, email: u.email, name: u.name, role: u.role, phone: u.phone || '', speakerId: u.speaker_id || null }))
      });
    }
    return result;
  } catch (e) { console.error('loadAccounts error:', e); return null; }
};

// Saves the whole event in one all-or-nothing database call (public.save_event).
// version is the event version this screen loaded; if someone else saved since,
// the database refuses with code 40001. Throws on any failure; returns the new version.
const saveAcctData = async (acctId, eventId, d, version) => {
  if (!sb || !eventId) return version;
  const { data, error } = await sb.rpc('save_event', {
    p_account: acctId, p_event: eventId, p_version: version ?? null,
    p_data: {
      event: d.event || {}, ticketTypes: d.ticketTypes || [], tracks: d.tracks || [],
      speakers: d.speakers || [], sessions: d.sessions || [], attendees: d.attendees || [],
      sTypes: d.sTypes || [], tags: d.tags || [], aC: d.aC || {}, aL: d.aL || {}, aF: d.aF || {},
      documents: d.documents || [], announcements: d.announcements || [],
    },
  });
  if (error) throw error;
  return data;
};

// Returns event data, null when the event has nothing in it yet, or { error } when
// the database could not be read. Callers must not treat an error as an empty event:
// saving after a failed load would overwrite the real rows with nothing.
const loadAcctData = async (acctId, eventId) => {
  if (!sb || !eventId) return null;
  try {
    const q = (p) => p.then(r => { if (r.error && r.error.code !== 'PGRST116') throw r.error; return r.data; });
    const [evData, spData, ssData, atData, stData, tgData, agData, docData, annData] = await Promise.all([
      q(sb.from('events').select('*').eq('id', eventId).maybeSingle()),
      q(sb.from('speakers').select('*').eq('event_id', eventId)),
      q(sb.from('sessions').select('*').eq('event_id', eventId)),
      q(sb.from('attendees').select('*').eq('event_id', eventId)),
      q(sb.from('session_types').select('*').eq('event_id', eventId)),
      q(sb.from('tags').select('*').eq('event_id', eventId)),
      q(sb.from('agenda_settings').select('*').eq('event_id', eventId).limit(1).maybeSingle()),
      q(sb.from('documents').select('*').eq('event_id', eventId)),
      q(sb.from('announcements').select('*').eq('event_id', eventId).order('created_at', { ascending: false })),
    ]);
    const attIds = (atData || []).map(a => a.id);
    const suData = attIds.length ? await q(sb.from('session_signups').select('*').in('attendee_id', attIds)) : [];
    const event = evData ? { name: evData.name, date: evData.date || '', endDate: evData.end_date || '', location: evData.location || '', description: evData.description || '' } : null;
    const ticketTypes = evData?.ticket_types || [];
    const tracks = evData?.tracks || [];
    const speakers = (spData || []).map(s => ({
      id: s.id, name: s.name, title: s.title, org: s.org, email: s.email,
      bio: s.bio, photo: s.photo, color: s.color, social: s.social || {}
    }));
    const sessions = (ssData || []).map(s => ({
      id: s.id, title: s.title, description: s.description, track: s.track,
      startTime: s.start_time?.slice(0, 5) || '', endTime: s.end_time?.slice(0, 5) || '',
      date: s.date || '', type: s.type, room: s.room,
      breakoutNum: s.breakout_num && s.breakout_num !== '0' ? s.breakout_num : '', capacity: s.capacity || 0,
      speakers: s.speaker_ids || [], tags: s.tag_ids || [], signups: []
    }));
    const attendees = (atData || []).map(a => {
      const sups = (suData || []).filter(s => s.attendee_id === a.id).map(s => s.session_id);
      return { id: a.id, name: a.name, email: a.email, phone: a.phone || '', ticket: a.ticket, checkedIn: a.checked_in || false, signups: sups };
    });
    const sTypes = (stData || []).map(t => ({ id: t.id, value: t.value, label: t.label, color: t.color }));
    const tags = (tgData || []).map(t => ({ id: t.id, label: t.label, color: t.color }));
    const aC = agData?.colors ? { ...DEFAULT_COLORS, ...agData.colors } : null;
    const aL = agData?.layout ? { ...DEFAULT_LAYOUT, ...agData.layout } : null;
    const aF = agData?.features ? { ...DEFAULT_FEATURES, ...agData.features } : null;
    const documents = (docData || []).map(d => ({ id: d.id, name: d.name, url: d.url || '', type: d.type || 'link', sessionId: d.session_id || null, uploadedBy: d.uploaded_by || '', createdAt: d.created_at }));
    const announcements = (annData || []).map(a => ({ id: a.id, title: a.title, body: a.body || '', author: a.author || '', pinned: a.pinned || false, createdAt: a.created_at }));

    const hasData = event || speakers.length || sessions.length || attendees.length;
    if (!hasData) return null;
    return { version: evData?.version ?? 0, event, speakers, sessions, attendees, sTypes: sTypes.length ? sTypes : null, tags: tags.length ? tags : null, aC, aL, aF, documents, announcements, ticketTypes, tracks };
  } catch (e) { console.error('loadAcctData error:', e); return { error: e }; }
};

const DEFAULT_SESSION_TYPES = [
  {value:"keynote",label:"Keynote",color:"#00BE99"},{value:"talk",label:"Talk",color:"#0096C7"},
  {value:"panel",label:"Panel",color:"#7B2CBF"},{value:"workshop",label:"Workshop",color:"#2DC653"},
  {value:"fireside",label:"Fireside Chat",color:"#E9C46A"},{value:"break",label:"Break / Social",color:"#6B7280"},
  {value:"lightning",label:"Lightning Talk",color:"#EF233C"},
];
const EMPTY_EVENT = {name:"",date:"",endDate:"",location:"",description:""};
const DEFAULT_COLORS = {bg:"#FFFFFF",surface:"#FFFFFF",surface2:"#F4F4F5",border:"#E4E4E7",text:"#09090B",textDim:"#52525B",accent:"#18181B",accent2:"#2563EB",fontBody:"'Geist',sans-serif",fontDisplay:"'Geist',sans-serif"};
const DEFAULT_LAYOUT = {layoutMode:'linear',cardStyle:'minimal',borderRadius:'soft',density:'normal',headerAlign:'left',maxWidth:'900px',padding:'32px',maxColumns:3};
const DEFAULT_FEATURES = {showHeader:true,showFooter:true,showDescription:true,showSpeakers:true,showType:true,showTrack:true,showRoom:true,showDateHeaders:true,showEventDesc:true,accentBorder:false,enablePopouts:false,enableSignups:false,showSearch:true,showSort:true,showTagFilter:true,footerText:'Powered by Eventide'};

const COLOR_PRESETS = {
  eventide:{bg:"#FFFFFF",surface:"#FFFFFF",surface2:"#F4F4F5",border:"#E4E4E7",text:"#09090B",textDim:"#52525B",accent:"#18181B",accent2:"#2563EB"},
  night:{bg:"#0A0A0B",surface:"#111113",surface2:"#1C1C1F",border:"#26262A",text:"#F4F4F5",textDim:"#A1A1AA",accent:"#F4F4F5",accent2:"#60A5FA"},
  midnight:{bg:"#0B0B14",surface:"#14142B",surface2:"#1E1E3F",border:"#2D2D5E",text:"#E8E8F0",textDim:"#9090B8",accent:"#00BE99",accent2:"#7B2CBF"},
  clean:{bg:"#FAFAF9",surface:"#FFFFFF",surface2:"#F5F5F0",border:"#E8E5DE",text:"#1A1A1A",textDim:"#737373",accent:"#00BE99",accent2:"#0096C7"},
  forest:{bg:"#0F1A0F",surface:"#1A2E1A",surface2:"#234023",border:"#2D5A2D",text:"#E0F0E0",textDim:"#8BB88B",accent:"#4ADE80",accent2:"#FCD34D"},
  sunset:{bg:"#1A0A0A",surface:"#2D1414",surface2:"#3D1F1F",border:"#5C2E2E",text:"#FFEEDD",textDim:"#BFA090",accent:"#FF6B35",accent2:"#FFD166"},
  corporate:{bg:"#F8FAFC",surface:"#FFFFFF",surface2:"#F1F5F9",border:"#E2E8F0",text:"#0F172A",textDim:"#64748B",accent:"#2563EB",accent2:"#7C3AED"},
  ocean:{bg:"#0A1628",surface:"#0F2240",surface2:"#153060",border:"#1E4080",text:"#E0F0FF",textDim:"#7EB8E0",accent:"#00D4FF",accent2:"#FF8A50"},
};


const I={
  plug:<svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M9 2v6M15 2v6M6 8h12v3a6 6 0 01-12 0zM12 17v5"/></svg>,
  timeline:<svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M3 6h9M8 12h11M5 18h8"/></svg>,
  chevronRight:<svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>,
  file:<svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/></svg>,
  calendar:<svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>,
  pin:<svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M12 17v5M9 3h6l-1 6 3 3v2H7v-2l3-3z"/></svg>,
  dashboard:<svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>,
  layers:<svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5M2 12l10 5 10-5"/></svg>,
  mic:<svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3zM19 10v2a7 7 0 01-14 0v-2M12 19v4m-4 0h8"/></svg>,
  users:<svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/></svg>,
  palette:<svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12c0 5.52 4.48 10 10 10a1 1 0 001-1v-1.74c0-.83.67-1.5 1.5-1.5h1.25c2.76 0 5-2.24 5-5 0-5-4.03-10.76-8.75-10.76z"/><circle cx="8" cy="10" r="1.5" fill="currentColor"/><circle cx="12" cy="7" r="1.5" fill="currentColor"/><circle cx="16" cy="10" r="1.5" fill="currentColor"/></svg>,
  settings:<svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 01-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 008.58 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 8.58a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z"/></svg>,
  tag:<svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82z"/><circle cx="7" cy="7" r="1" fill="currentColor"/></svg>,
  plus:<svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>,
  x:<svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></svg>,
  check:<svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>,
  trash:<svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/></svg>,
  edit:<svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>,
  search:<svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>,
  mapPin:<svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/></svg>,
  upload:<svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>,
  eye:<svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>,
  code:<svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>,
  copy:<svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>,
  grid:<svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>,
  list:<svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>,
  save:<svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h11l5 5v11a2 2 0 01-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>,
  logout:<svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>,
  user:<svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>,
  building:<svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M3 21h18M5 21V7l8-4v18M19 21V11l-6-4"/><path d="M9 9h1M9 13h1M9 17h1"/></svg>,
  key:<svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 11-7.778 7.778 5.5 5.5 0 017.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/></svg>,
  mail:<svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M22 7l-10 7L2 7"/></svg>,
  megaphone:<svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 01-3.46 0"/></svg>,
  folder:<svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z"/></svg>,
  switchEv:<svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"/></svg>,
  menu:<svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M3 12h18M3 6h18M3 18h18"/></svg>,
  link:<svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71"/></svg>,
};

const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500&display=swap');
*{margin:0;padding:0;box-sizing:border-box}
:root{--bg:#FFFFFF;--s1:#FFFFFF;--s2:#F4F4F5;--s3:#E4E4E7;--side:#FAFAFA;--b1:#E4E4E7;--b2:#D4D4D8;--t1:#09090B;--t2:#52525B;--t3:#6B6B74;--acc:#18181B;--acc-fg:#FFFFFF;--acc2:#7B2CBF;--acc3:#0096C7;--ok:#15803D;--warn:#B45309;--err:#DC2626;--focus:#2563EB;--r:8px;--rs:6px;--rl:10px;--font:'Geist',ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif;--fontD:'Geist',ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif;--mono:'Geist Mono',ui-monospace,SFMono-Regular,Menlo,monospace;--hover:#EFEFF1;--active:#EBEBEE;--row:#FAFAFA;--acc-hover:#3F3F46;--acc-soft:rgba(9,9,11,.06);--sel:#DBEAFE;--err-bg:#FEF2F2;--err-bd:#FECACA;--err-fg:#B91C1C;--ring:rgba(37,99,235,.15);--ph:#8A8A93;--shadow:rgba(9,9,11,.08);--overlay:rgba(9,9,11,.4);--mark:#09090B;--mark-fg:#FFFFFF}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#0A0A0B;--s1:#111113;--s2:#1C1C1F;--s3:#2A2A2E;--side:#0E0E10;--b1:#26262A;--b2:#36363B;--t1:#F4F4F5;--t2:#A1A1AA;--t3:#8D8D96;--acc:#F4F4F5;--acc-fg:#09090B;--ok:#4ADE80;--warn:#FBBF24;--err:#F87171;--focus:#60A5FA;--hover:#1A1A1D;--active:#222226;--row:#151518;--acc-hover:#D4D4D8;--acc-soft:rgba(255,255,255,.08);--sel:#1E3A8A;--err-bg:#2A1214;--err-bd:#5B1D22;--err-fg:#FCA5A5;--ring:rgba(96,165,250,.25);--ph:#71717A;--shadow:rgba(0,0,0,.5);--overlay:rgba(0,0,0,.6);--mark:#F4F4F5;--mark-fg:#09090B;color-scheme:dark}}
:root[data-theme="dark"]{--bg:#0A0A0B;--s1:#111113;--s2:#1C1C1F;--s3:#2A2A2E;--side:#0E0E10;--b1:#26262A;--b2:#36363B;--t1:#F4F4F5;--t2:#A1A1AA;--t3:#8D8D96;--acc:#F4F4F5;--acc-fg:#09090B;--ok:#4ADE80;--warn:#FBBF24;--err:#F87171;--focus:#60A5FA;--hover:#1A1A1D;--active:#222226;--row:#151518;--acc-hover:#D4D4D8;--acc-soft:rgba(255,255,255,.08);--sel:#1E3A8A;--err-bg:#2A1214;--err-bd:#5B1D22;--err-fg:#FCA5A5;--ring:rgba(96,165,250,.25);--ph:#71717A;--shadow:rgba(0,0,0,.5);--overlay:rgba(0,0,0,.6);--mark:#F4F4F5;--mark-fg:#09090B;color-scheme:dark}

body{font-family:var(--font);font-size:14px;line-height:1.5;background:var(--bg);color:var(--t1);-webkit-font-smoothing:antialiased;font-variant-numeric:tabular-nums;caret-color:var(--focus)}
::selection{background:var(--sel);color:var(--t1)}
:focus-visible{outline:2px solid var(--focus);outline-offset:2px;border-radius:4px}
*{scrollbar-width:thin;scrollbar-color:var(--b2) transparent}
.login-wrap{min-height:100vh;display:flex;flex-direction:column;gap:20px;align-items:center;justify-content:center;background:var(--side);padding:24px 16px}
.login-shell{width:100%;max-width:880px;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);background:var(--s1);border:1px solid var(--b1);border-radius:12px;overflow:hidden}
.login-card{padding:40px;min-width:0}
.login-side{padding:40px;background:var(--side);border-left:1px solid var(--b1);min-width:0;display:flex;flex-direction:column;gap:16px}
.login-brand{font-size:20px;font-weight:600;letter-spacing:-.02em;display:flex;align-items:center;gap:10px;margin-bottom:28px}
.login-mark{width:28px;height:28px;border-radius:7px;background:var(--mark);color:var(--mark-fg);display:flex;align-items:center;justify-content:center;font-size:14px;font-weight:600}
.login-sub{font-size:24px;font-weight:600;letter-spacing:-.02em;margin-bottom:6px}
.login-lede{color:var(--t2);font-size:14px;margin-bottom:24px}
.login-err{background:var(--err-bg);border:1px solid var(--err-bd);border-radius:var(--rs);padding:10px 12px;font-size:13px;color:var(--err-fg);margin-bottom:16px}
.login-alt{text-align:center;margin-top:16px;font-size:13px;color:var(--t2)}
.login-alt button{background:none;border:none;font:inherit;color:var(--t1);font-weight:500;cursor:pointer;text-decoration:underline;text-underline-offset:3px}
.login-credit{font-size:13px;color:var(--t2)}
.login-credit a{display:inline-block;padding:4px 0;color:var(--t1);font-weight:500;text-decoration:underline;text-underline-offset:3px}
.demo-h{font-size:16px;font-weight:600;letter-spacing:-.01em}
.demo-note{font-size:13px;color:var(--t2)}
.demo-list{display:flex;flex-direction:column;border:1px solid var(--b1);border-radius:var(--r);background:var(--s1);overflow:hidden}
.demo-row{display:flex;align-items:center;gap:12px;padding:14px 16px;border:none;border-bottom:1px solid var(--b1);background:none;font:inherit;text-align:left;cursor:pointer;color:var(--t1);width:100%;transition:background .15s}
.demo-row:last-child{border-bottom:none}.demo-row:hover:not(:disabled){background:var(--s2)}.demo-row:disabled{cursor:progress;opacity:.7}
.demo-row .dr-text{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.demo-row .dr-role{font-weight:600;font-size:14px}
.demo-row .dr-desc{font-size:13px;color:var(--t2);line-height:1.4}
.demo-row .dr-go{font-size:13px;font-weight:500;color:var(--t2);white-space:nowrap}
.demo-row:hover .dr-go{color:var(--t1)}
.dr-arrow{display:inline-flex;vertical-align:-2px;transition:transform .15s}.demo-row:hover .dr-arrow{transform:translateX(2px)}
.app{display:flex;height:100vh;overflow:hidden}
.sb{width:240px;min-width:240px;background:var(--side);border-right:1px solid var(--b1);display:flex;flex-direction:column;padding:16px 0;overflow-y:auto;flex-shrink:0;transition:transform .2s ease}.sb::-webkit-scrollbar{width:0}
.sb-brand{padding:0 20px 16px;font-size:16px;font-weight:600;letter-spacing:-.02em;display:flex;align-items:center;gap:8px}
.sb-brand small{display:block;font-size:11px;color:var(--t3);margin-top:2px;font-weight:500}
.sb-sec{padding:0 10px;margin-bottom:1px}.sb-sl{font-size:12px;font-weight:500;color:var(--t3);padding:14px 10px 4px}
.sb-footer{margin-top:auto;padding:12px 16px;border-top:1px solid var(--b1)}
.ni{display:flex;align-items:center;gap:10px;padding:6px 10px;cursor:pointer;color:var(--t2);font-size:14px;font-weight:450;border-radius:var(--rs);transition:background .15s,color .15s;margin-bottom:1px}
.ni svg{width:16px;height:16px;flex-shrink:0}
.ni:hover{color:var(--t1);background:var(--hover)}.ni.act{color:var(--t1);background:var(--active);font-weight:500}
.ni .badge{margin-left:auto;color:var(--t3);font-size:12px;font-weight:500;min-width:20px;text-align:right}.ni.act .badge{color:var(--t2)}
.mn{flex:1;min-width:0;overflow-y:auto;padding:32px 40px 48px;background:var(--bg)}
.ph-acts{display:flex;gap:8px;align-items:center;flex-wrap:nowrap;min-width:0}
.ph{display:flex;align-items:flex-end;justify-content:space-between;margin-bottom:24px;gap:16px;flex-wrap:wrap}
.pt{font-size:24px;font-weight:600;letter-spacing:-.02em;line-height:1.25}.ps{color:var(--t2);font-size:14px;margin-top:4px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:32px;padding:0 12px;border-radius:var(--rs);border:1px solid transparent;font-family:var(--font);font-size:13px;font-weight:500;cursor:pointer;transition:background .15s,border-color .15s,color .15s;white-space:nowrap;line-height:1}
.btn svg{width:15px;height:15px}
.btn:disabled{opacity:.5;cursor:not-allowed}
.btn-p{background:var(--acc);color:var(--acc-fg)}.btn-p:hover:not(:disabled){background:var(--acc-hover)}
.btn-s{background:var(--s1);color:var(--t1);border-color:var(--b2)}.btn-s:hover:not(:disabled){background:var(--s2)}
.btn-g{background:transparent;color:var(--t2);padding:0 8px}.btn-g:hover:not(:disabled){color:var(--t1);background:var(--s2)}
.btn-d{background:var(--err);color:#fff}.btn-d:hover:not(:disabled){filter:brightness(.92)}
.btn-sm{height:28px;padding:0 10px;font-size:12px}.btn-g.btn-sm{padding:0 7px}
.card{background:var(--s1);border:1px solid var(--b1);border-radius:var(--rl);padding:20px}
.cgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:16px}
.fg{margin-bottom:16px}.fl{display:block;font-size:13px;font-weight:500;color:var(--t1);margin-bottom:6px}
.fi,.fsel,.fta{width:100%;height:36px;padding:0 12px;background:var(--s1);border:1px solid var(--b2);border-radius:var(--rs);color:var(--t1);font-family:var(--font);font-size:14px;outline:none;transition:border-color .15s,box-shadow .15s}
.fi::placeholder,.fta::placeholder{color:var(--ph)}
.fi:focus,.fsel:focus,.fta:focus{border-color:var(--focus);box-shadow:0 0 0 3px var(--ring)}.fta{height:auto;min-height:80px;padding:8px 12px;resize:vertical}.fsel{cursor:pointer;appearance:none;-webkit-appearance:none;padding-right:32px;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%2371717A' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 10px center;background-size:12px}
.frow{display:flex;gap:12px}.frow>*{flex:1;min-width:0}
.factions{display:flex;gap:8px;justify-content:flex-end;margin-top:20px;padding-top:16px;border-top:1px solid var(--b1)}
.mo{position:fixed;inset:0;background:var(--overlay);display:flex;align-items:center;justify-content:center;z-index:100;animation:fadeIn .15s;padding:16px}
.moc{background:var(--s1);border:1px solid var(--b1);border-radius:12px;width:560px;max-width:100%;max-height:88vh;overflow-y:auto;box-shadow:0 16px 48px var(--shadow);animation:slideUp .2s cubic-bezier(.16,1,.3,1)}
.moh{display:flex;align-items:center;justify-content:space-between;padding:20px 24px 0}.mot{font-size:16px;font-weight:600}.mob{padding:16px 24px 24px}
@keyframes fadeIn{from{opacity:0}to{opacity:1}}@keyframes slideUp{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
.lc{background:var(--s1);border:1px solid var(--b1);border-radius:var(--rl);overflow:hidden}
.lh{display:flex;align-items:center;justify-content:space-between;padding:14px 18px;border-bottom:1px solid var(--b1)}.lht{font-weight:600;font-size:14px}
.li{border-bottom:1px solid var(--b1);transition:background .12s}.li:last-child{border-bottom:none}.li:hover{background:var(--row)}
.pc{display:flex;align-items:center;gap:14px;padding:12px 18px}
.pav{width:42px;height:42px;min-width:42px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:600;font-size:13px;color:#fff;overflow:hidden;flex-shrink:0}
.pi{flex:1;min-width:0}.pn{font-weight:500;font-size:14px;display:flex;align-items:center;gap:8px}.pd{color:var(--t2);font-size:13px;margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pa{display:flex;gap:2px;opacity:0;transition:opacity .15s}.pc:hover .pa,.pc:focus-within .pa{opacity:1}
.tag{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:500;padding:1px 8px 1px 7px;border-radius:999px;border:1px solid var(--b1);background:var(--s1);color:var(--t2);white-space:nowrap;line-height:20px}
.tag i{width:7px;height:7px;border-radius:50%;flex-shrink:0;display:block}
.sbar{display:flex;align-items:center;gap:8px;background:var(--s1);border:1px solid var(--b2);border-radius:var(--rs);height:32px;padding:0 10px;color:var(--t3);flex:0 1 260px;min-width:0}
.sbar:focus-within{border-color:var(--focus);box-shadow:0 0 0 3px var(--ring)}
.sbar input{background:none;border:none;color:var(--t1);font-family:var(--font);font-size:13px;outline:none;width:100%}.sbar input::placeholder{color:var(--ph)}
.sgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:14px;margin-bottom:28px}
.sc{background:var(--s1);border:1px solid var(--b1);border-radius:var(--r);padding:16px 18px;min-width:0}
.sl{font-size:13px;color:var(--t2);font-weight:500}.sv{font-size:24px;font-weight:600;margin-top:4px;letter-spacing:-.02em;line-height:1.2}.ss2{font-size:13px;color:var(--t2);margin-top:2px}
.stats{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));border:1px solid var(--b1);border-radius:var(--rl);margin-bottom:24px;background:var(--s1)}
.stat{padding:16px 20px;border-left:1px solid var(--b1);min-width:0}.stat:first-child{border-left:none}
.stat .sv{font-size:22px}
.photo-up{width:80px;height:80px;border-radius:50%;border:1px dashed var(--b2);display:flex;align-items:center;justify-content:center;cursor:pointer;transition:border-color .15s;overflow:hidden;background:var(--s2);flex-shrink:0;color:var(--t3)}.photo-up:hover{border-color:var(--t2)}.photo-up img{width:100%;height:100%;object-fit:cover}
.tabs{display:flex;gap:2px;background:var(--s2);border-radius:8px;padding:3px;width:fit-content;max-width:100%;overflow-x:auto}
.tab{padding:0 12px;height:28px;border-radius:6px;font-size:13px;font-weight:500;cursor:pointer;color:var(--t2);transition:background .15s,color .15s;display:flex;align-items:center;gap:6px;white-space:nowrap;border:none;background:none;font-family:var(--font)}.tab svg{width:14px;height:14px}.tab:hover{color:var(--t1)}.tab.act{background:var(--s1);color:var(--t1);box-shadow:0 1px 2px var(--shadow),0 0 0 1px var(--b1)}
.chips{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.chip{height:28px;padding:0 10px;border-radius:999px;border:1px solid var(--b1);background:var(--s1);color:var(--t2);font-family:var(--font);font-size:12px;font-weight:500;cursor:pointer;display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.chip:hover{border-color:var(--b2);color:var(--t1)}.chip.on{background:var(--acc);border-color:var(--acc);color:var(--acc-fg)}
.chip i{width:7px;height:7px;border-radius:50%;display:block}
.cpicker{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.cdot{width:28px;height:28px;border-radius:50%;cursor:pointer;transition:transform .15s;border:2px solid transparent}.cdot:hover{transform:scale(1.1)}.cdot.sel{border-color:var(--s1);box-shadow:0 0 0 2px var(--t1)}
.tl-time{font-size:13px;font-weight:600;color:var(--t1);margin-bottom:8px;display:flex;align-items:center;gap:8px}
.toggle{width:36px;height:20px;border-radius:10px;background:var(--s3);cursor:pointer;position:relative;transition:background .15s;flex-shrink:0}.toggle.on{background:var(--acc)}.toggle::after{content:'';position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:var(--s1);box-shadow:0 1px 2px rgba(0,0,0,.3);transition:transform .15s}.toggle.on::after{transform:translateX(16px)}
.ab-grid{display:grid;grid-template-columns:260px minmax(0,1fr);gap:16px;align-items:flex-start}.ab-side{position:sticky;top:0;min-width:0}
.af{border:1px solid var(--b1);border-radius:var(--rl);overflow:hidden;overflow-x:auto;background:var(--s2);height:calc(100vh - 160px)}.af iframe{border:none;width:100%;min-width:300px;height:100%}

.g2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:20px}@media(max-width:700px){.g2{grid-template-columns:minmax(0,1fr)}}
@media(max-width:900px){.ab-grid{grid-template-columns:minmax(0,1fr)}.ab-side{position:static}.af{height:75vh}}
.save-toast{position:fixed;bottom:20px;right:20px;background:var(--acc);color:var(--acc-fg);padding:10px 16px;border-radius:var(--r);font-size:13px;font-weight:500;z-index:200;animation:slideUp .2s;box-shadow:0 8px 24px var(--shadow);display:flex;align-items:center;gap:8px}
.save-banner{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:10px 14px;margin-bottom:16px;border:1px solid var(--err-bd);background:var(--err-bg);color:var(--err-fg);border-radius:var(--r);font-size:13px}
.empty-ico{width:40px;height:40px;border-radius:10px;background:var(--s2);color:var(--t2);display:flex;align-items:center;justify-content:center;margin:0 auto 12px}
.ms-row{display:grid;grid-template-columns:72px minmax(0,1fr) auto;gap:12px;align-items:center;padding:12px 18px}
.ms-time{display:flex;flex-direction:column;font-size:13px;font-weight:600}.ms-time span+span{font-size:12px;font-weight:400;color:var(--t3)}
@media(max-width:480px){.ms-row{grid-template-columns:minmax(0,1fr) auto;row-gap:4px}.ms-time{grid-column:1/-1;flex-direction:row;gap:6px}.ms-time span+span::before{content:'– '}.ms-act{grid-column:2;grid-row:2}}
.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
.role-badge{font-size:12px;font-weight:500;color:var(--t2);text-transform:capitalize}
.mobile-header{display:none;align-items:center;justify-content:space-between;padding:10px 16px;background:var(--s1);border-bottom:1px solid var(--b1);position:sticky;top:0;z-index:50}
.sb-overlay{display:none;position:fixed;inset:0;background:var(--overlay);z-index:59}
.social-pill{display:inline-flex;align-items:center;gap:5px;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:500;text-decoration:none;transition:border-color .15s,color .15s;border:1px solid var(--b1);color:var(--t2)}.social-pill:hover{border-color:var(--b2);color:var(--t1)}
.panel{background:var(--s1);border:1px solid var(--b1);border-radius:var(--rl);min-width:0;overflow:hidden}
.panel-h{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 18px;border-bottom:1px solid var(--b1)}
.panel-t{font-size:14px;font-weight:600}.panel-m{font-size:13px;color:var(--t2)}
.panel-empty{padding:28px 18px;text-align:center;color:var(--t2);font-size:13px}
.rows>*{border-bottom:1px solid var(--b1)}.rows>*:last-child{border-bottom:none}
.bar{height:6px;border-radius:3px;background:var(--s2);overflow:hidden}.bar>i{display:block;height:100%;border-radius:3px}
.dash-grid{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:16px;align-items:start}
.rt{position:relative}
.rt-scroll{overflow:auto;overscroll-behavior-x:contain}.rt-scroll.busy{max-height:560px}
.rt-tools{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:14px 18px 2px}
.rt-more{display:flex;justify-content:center;padding:10px 18px 16px}
@media(max-width:900px){.rt::after{content:'';position:absolute;top:0;right:0;bottom:0;width:28px;background:linear-gradient(to right,transparent,var(--s1));pointer-events:none}}
.rt-inner{min-width:860px;padding:4px 18px 16px 0}
.rt-axis{display:grid;grid-template-columns:150px 1fr;height:30px;align-items:end;position:sticky;top:0;z-index:4;background:var(--s1)}
.rt-corner{position:sticky;left:0;padding-left:18px;height:100%;background:var(--s1);z-index:5}
.rt-ticks{position:relative;height:100%}
.rt-tick{position:absolute;bottom:4px;transform:translateX(-50%);font-size:12px;color:var(--t3);white-space:nowrap}
.rt-row{display:grid;grid-template-columns:150px 1fr;min-height:74px;border-top:1px solid var(--b1)}
.rt-room{position:sticky;left:0;z-index:3;padding-left:18px;background:var(--s1);display:flex;align-items:center;font-size:13px;font-weight:500;padding-right:12px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rt-lane{position:relative;background-image:linear-gradient(to right,var(--b1) 1px,transparent 1px);background-size:var(--hour) 100%}
.rt-blk{position:absolute;top:6px;bottom:6px;border-radius:6px;padding:5px 8px;font-size:12px;line-height:1.3;overflow:hidden;border:1px solid;cursor:default;text-align:left;font-family:var(--font);color:var(--t1);min-width:0}
.rt-blk b{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;font-weight:500;overflow:hidden;overflow-wrap:anywhere}
.rt-blk span{display:block;color:var(--t2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
button.rt-blk{cursor:pointer}button.rt-blk:hover{filter:brightness(.97)}
.rt-row.compact{min-height:54px}.rt-row.compact .rt-blk{top:4px;bottom:4px;padding:3px 8px;display:flex;align-items:center}.rt-row.compact .rt-blk b{line-height:1.25}.rt-row.compact .rt-blk span{display:none}
.rt-blk.live{box-shadow:0 0 0 2px var(--s1),0 0 0 3px var(--t1)}
.rt-now{position:absolute;top:0;bottom:0;width:2px;background:var(--err);z-index:0;pointer-events:none}.rt-lane{z-index:1}.rt-blk{z-index:1}
.rt-now-label{position:absolute;bottom:4px;z-index:4;left:50%;transform:translateX(-50%);font-style:normal;font-size:11px;font-weight:600;color:#fff;background:var(--err);padding:1px 6px;border-radius:4px;white-space:nowrap}
@media(max-width:600px){.rt-axis,.rt-row{grid-template-columns:104px 1fr}}
.rt-legend{display:flex;gap:14px;flex-wrap:wrap;font-size:13px;color:var(--t2)}
.rt-legend span{display:inline-flex;align-items:center;gap:6px}.rt-legend i{width:10px;height:10px;border-radius:3px;display:block}
.srow{display:grid;grid-template-columns:92px minmax(0,1fr) auto;gap:16px;align-items:center;padding:12px 16px;cursor:pointer;transition:background .12s}
.srow:hover{background:var(--row)}
.srow-time{font-size:13px;font-weight:500}.srow-time small{display:block;font-size:12px;color:var(--t3);font-weight:400}
.srow-title{font-size:14px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.srow-meta{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:4px;font-size:13px;color:var(--t2)}
.srow-acts{display:flex;gap:2px}.btn.danger:hover:not(:disabled){color:var(--err)}.srow-meta .mi{display:inline-flex;align-items:center;gap:4px}.srow-meta .mi svg{width:13px;height:13px;color:var(--t3)}
@media(max-width:900px){
  .mobile-header{display:flex}
  .sb-overlay.open{display:block}
  .app{height:auto;min-height:calc(100vh - 53px)}
  .sb{position:fixed;top:0;left:0;bottom:0;z-index:60;transform:translateX(-100%);width:264px;min-width:264px}
  .sb.open{transform:translateX(0)}
  .sgrid{grid-template-columns:repeat(2,1fr)}.cgrid{grid-template-columns:1fr}
  .mn{padding:20px 16px 40px;overflow:visible}
  .ph{align-items:flex-start;flex-direction:column}.ph-acts{width:100%}.ph-acts .sbar{flex:1 1 auto}
  .dash-grid{grid-template-columns:1fr}
  .stats{grid-template-columns:repeat(2,minmax(0,1fr))}
  .stat{border-left:none;border-top:1px solid var(--b1)}.stat:nth-child(-n+2){border-top:none}.stat:nth-child(even){border-left:1px solid var(--b1)}
  .login-shell{grid-template-columns:1fr}.login-side{border-left:none;border-top:1px solid var(--b1)}
  .login-card,.login-side{padding:28px 20px}
}
@media(max-width:600px){.sgrid{grid-template-columns:1fr}.frow{flex-direction:column}
  .srow{grid-template-columns:64px minmax(0,1fr);gap:12px}.srow-acts{grid-column:2;justify-content:flex-start;margin-left:-8px}
  .srow-title{white-space:normal}}
`;

// ═══ LOGIN ═══
const THEME_ICONS={system:<svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/></svg>,light:<svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>,dark:<svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/></svg>};
function useTheme(){const[theme,setTheme]=useState('system');
  // Read the saved theme after mount so the server render and first client render match.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(()=>{try{const t=localStorage.getItem('eventide_theme');if(t==='light'||t==='dark')setTheme(t)}catch{}},[]);
  useEffect(()=>{const r=document.documentElement;if(theme==='system')delete r.dataset.theme;else r.dataset.theme=theme;try{localStorage.setItem('eventide_theme',theme)}catch{}},[theme]);
  return[theme,setTheme]}
function ThemeToggle({theme,setTheme}){return <div className="tabs" role="radiogroup" aria-label="Theme" style={{width:'100%'}}>{[['system','System'],['light','Light'],['dark','Dark']].map(([k,l])=><button key={k} type="button" role="radio" aria-checked={theme===k} className={`tab${theme===k?' act':''}`} style={{flex:1,justifyContent:'center',height:26}} onClick={()=>setTheme(k)} title={l}>{THEME_ICONS[k]}<span className="sr-only">{l}</span></button>)}</div>}
function Brand({size=16}){return <span style={{display:'inline-flex',alignItems:'center',gap:8,fontWeight:600,fontSize:size,letterSpacing:'-.02em'}}><span className="login-mark" aria-hidden="true" style={{width:size+8,height:size+8,fontSize:size-3,borderRadius:6}}>E</span>Eventide</span>}

function LoginScreen({onSignIn, onRegister}) {
  const [mode,setMode]=useState('login');const [busy,setBusy]=useState(false);
  const [email,setEmail]=useState('');const [pw,setPw]=useState('');const [err,setErr]=useState('');
  const [regName,setRegName]=useState('');const [regEmail,setRegEmail]=useState('');const [regPhone,setRegPhone]=useState('');
  const [regPw,setRegPw]=useState('');const [regPw2,setRegPw2]=useState('');
  const submit=async()=>{
    if(!email||!pw){setErr('Enter your email and password');return;}
    setBusy(true);setErr('');const e=await onSignIn(email,pw);setBusy(false);if(e)setErr(e);
  };
  const doRegister=async()=>{
    if(!regName||!regEmail||!regPw){setErr('Please fill all required fields');return;}
    if(regPw!==regPw2){setErr('Passwords do not match');return;}
    if(regPw.length<6){setErr('Password must be at least 6 characters');return;}
    setBusy(true);setErr('');const e=await onRegister({name:regName,email:regEmail,phone:regPhone,password:regPw});setBusy(false);if(e)setErr(e);
  };
  // One-click demo sign-ins. These are shared demo accounts in Supabase Auth;
  // the demo account's data is restored every night.
  const demos=[
    ['Organizer','admin@eventide.io','admin123','Run the event: sessions, speakers, attendees and the public agenda.'],
    ['Editor','editor@eventide.io','editor123','Edit content without access to team settings.'],
    ['Speaker','amara@quantumai.io','speaker123','Dr. Amara Chen: manage her sessions and profile.'],
    ['Attendee','attendee@eventide.io','attendee123','Browse the agenda and build a personal schedule.'],
  ];
  const [quick,setQuick]=useState('');
  const enterDemo=async(r,e,p)=>{setQuick(r);setErr('');const x=await onSignIn(e,p);setQuick('');if(x)setErr(x);};
  const brand=<div className="login-brand"><span className="login-mark" aria-hidden="true">E</span>Eventide</div>;
  const side=<aside className="login-side" aria-labelledby="demo-h">
    <div><h2 className="demo-h" id="demo-h">Explore the demo</h2><div className="demo-note">Pick a role to sign in to TechForward Summit 2026. Demo data resets every night.</div></div>
    <div className="demo-list">{demos.map(([r,e,p,d])=><button key={r} type="button" className="demo-row" disabled={!!quick} onClick={()=>enterDemo(r,e,p)}>
      <span className="dr-text"><span className="dr-role">{r}</span><span className="dr-desc">{d}</span></span>
      <span className="dr-go" aria-hidden="true">{quick===r?'Signing in…':<>Enter <span className="dr-arrow">{I.chevronRight}</span></>}</span>
    </button>)}</div>
  </aside>;
  const credit=<footer className="login-credit">Built by <a href="https://sorenford.com/">Soren Ford</a></footer>;
  if(mode==='register') return <div className="login-wrap"><div className="login-shell"><form className="login-card" onSubmit={e=>{e.preventDefault();doRegister()}} noValidate>
    {brand}<h1 className="login-sub">Attendee Registration</h1><p className="login-lede">Create an account to browse the agenda and build your schedule.</p>
    {err&&<div className="login-err" role="alert">{err}</div>}
    <div className="fg"><label className="fl" htmlFor="reg-name">Full Name *</label><input id="reg-name" className="fi" value={regName} onChange={e=>setRegName(e.target.value)} placeholder="Jane Smith" autoComplete="name"/></div>
    <div className="fg"><label className="fl" htmlFor="reg-email">Email *</label><input id="reg-email" className="fi" type="email" value={regEmail} onChange={e=>setRegEmail(e.target.value)} placeholder="jane@example.com" autoComplete="email"/></div>
    <div className="fg"><label className="fl" htmlFor="reg-phone">Phone</label><input id="reg-phone" className="fi" type="tel" value={regPhone} onChange={e=>setRegPhone(e.target.value)} placeholder="+1 (555) 000-0000" autoComplete="tel"/></div>
    <div className="frow"><div className="fg"><label className="fl" htmlFor="reg-pw">Password *</label><input id="reg-pw" className="fi" type="password" value={regPw} onChange={e=>setRegPw(e.target.value)} placeholder="Min 6 characters" autoComplete="new-password"/></div>
    <div className="fg"><label className="fl" htmlFor="reg-pw2">Confirm Password *</label><input id="reg-pw2" className="fi" type="password" value={regPw2} onChange={e=>setRegPw2(e.target.value)} placeholder="Re-enter password" autoComplete="new-password"/></div></div>
    <button type="submit" className="btn btn-p" disabled={busy} style={{width:'100%',height:40,marginTop:4}}>{busy?'Creating account…':'Create Account'}</button>
    <div className="login-alt">Already have an account? <button type="button" onClick={()=>{setMode('login');setErr('')}}>Sign in</button></div>
  </form>{side}</div>{credit}</div>;
  return <div className="login-wrap"><div className="login-shell"><form className="login-card" onSubmit={e=>{e.preventDefault();submit()}} noValidate>
    {brand}<h1 className="login-sub">Sign in</h1><p className="login-lede">Event Management Platform</p>
    {err&&<div className="login-err" role="alert">{err}</div>}
    <div className="fg"><label className="fl" htmlFor="login-email">Email</label><input id="login-email" className="fi" type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="admin@eventide.io" autoComplete="username"/></div>
    <div className="fg"><label className="fl" htmlFor="login-pw">Password</label><input id="login-pw" className="fi" type="password" value={pw} onChange={e=>setPw(e.target.value)} placeholder="Enter password" autoComplete="current-password"/></div>
    <button type="submit" className="btn btn-p" disabled={busy} style={{width:'100%',height:40,marginTop:4}}>{busy?'Signing in…':'Sign In'}</button>
    <div className="login-alt">Attending an event? <button type="button" onClick={()=>{setMode('register');setErr('')}}>Register here</button></div>
  </form>{side}</div>{credit}</div>;
}

// ═══ SHARED ═══
function Modal({title,onClose,children,wide}){useEffect(()=>{const k=e=>{if(e.key==="Escape")onClose()};window.addEventListener("keydown",k);return()=>window.removeEventListener("keydown",k)},[onClose]);return <div className="mo" onClick={onClose}><div className="moc" role="dialog" aria-modal="true" aria-label={title} style={wide?{width:740}:{}} onClick={e=>e.stopPropagation()}><div className="moh"><h2 className="mot">{title}</h2><button className="btn btn-g" aria-label="Close" onClick={onClose} autoFocus>{I.x}</button></div><div className="mob">{children}</div></div></div>}
function PhotoUpload({photo,onChange}){const ref=useRef();return <div className="photo-up" onClick={()=>ref.current?.click()}><input ref={ref} type="file" accept="image/*" style={{display:'none'}} onChange={e=>{const f=e.target.files?.[0];if(!f)return;const r=new FileReader();r.onload=ev=>onChange(ev.target.result);r.readAsDataURL(f)}}/>{photo?<img src={photo} alt=""/>:I.upload}</div>}
const inkOn=hex=>{const m=/^#?([0-9a-f]{6})$/i.exec(hex||'');if(!m)return '#fff';const n=parseInt(m[1],16),l=c=>{c/=255;return c<=.03928?c/12.92:((c+.055)/1.055)**2.4};const L=.2126*l(n>>16)+.7152*l((n>>8)&255)+.0722*l(n&255);return L>.36?'#09090B':'#fff'};
function Initials({name,color,photo,size=42}){const ini=name?.split(' ').filter(w=>/^[A-Za-zÀ-ÿ]/.test(w)&&!/^(Dr|Mr|Ms|Mrs|Prof)\.?$/.test(w)).map(w=>w[0]).join('').slice(0,2).toUpperCase()||'?';const fs=Math.max(9,Math.round(size*.38));if(photo)return <div className="pav" style={{width:size,height:size,minWidth:size}}><img src={photo} alt="" style={{width:'100%',height:'100%',objectFit:'cover',display:'block'}}/></div>;return <div className="pav" aria-hidden="true" style={{width:size,height:size,minWidth:size,fontSize:fs,background:color||'var(--s3)',color:color?inkOn(color):'var(--t1)'}}>{ini}</div>}
function STag({type,types}){const t=(types||[]).find(x=>x.value===type);if(!t)return null;return <span className="tag"><i style={{background:t.color}}/>{t.label}</span>}
function CTag({tag}){if(!tag)return null;return <span className="tag"><i style={{background:tag.color}}/>{tag.label}</span>}
function TTag({ticket,ticketTypes}){const tt=(ticketTypes||[]).find(t=>t.label===ticket);const col=tt?.color||'var(--t2)';return <span className="tag"><i style={{background:col}}/>{ticket}</span>}
function Toggle({val,onChange,label}){return <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'6px 0'}}><span style={{fontSize:12,color:'var(--t2)'}}>{label}</span><div className={`toggle${val?' on':''}`} onClick={()=>onChange(!val)}/></div>}
function RoleBadge({role}){return <span className="role-badge">{role}</span>}

// ═══ SPEAKER INFO POPOUT ═══
function SpeakerPopout({speaker,onClose}){
  if(!speaker)return null;
  const soc=speaker.social||{};
  const links=SOCIAL_PLATFORMS.filter(p=>soc[p.key]).map(p=>({...p,url:soc[p.key]}));
  return <Modal title="Speaker Info" onClose={onClose} wide>
    <div style={{display:'flex',gap:16,alignItems:'flex-start',flexWrap:'wrap'}}>
      <Initials name={speaker.name} color={speaker.color} photo={speaker.photo} size={72}/>
      <div style={{flex:1,minWidth:200}}>
        <div style={{fontFamily:'var(--fontD)',fontSize:20,fontWeight:600}}>{speaker.name}</div>
        {speaker.title&&<div style={{fontSize:13,color:'var(--acc)',fontWeight:600,marginTop:2}}>{speaker.title}</div>}
        {speaker.org&&<div style={{fontSize:12,color:'var(--t2)',marginTop:1}}>{speaker.org}</div>}
        {speaker.email&&<div style={{fontSize:11,color:'var(--t3)',marginTop:4}}>{speaker.email}</div>}
      </div>
    </div>
    {speaker.bio&&<div style={{fontSize:13,color:'var(--t2)',lineHeight:1.7,marginTop:16,padding:14,background:'var(--s2)',borderRadius:'var(--rs)'}}>{speaker.bio}</div>}
    {links.length>0&&<div style={{marginTop:16}}>
      <div style={{fontSize:12,fontWeight:600,color:'var(--t3)',marginBottom:8}}>Connect</div>
      <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
        {links.map(l=><a key={l.key} href={l.url.startsWith('http')?l.url:`https://${l.url}`} target="_blank" rel="noopener noreferrer" className="social-pill" style={{background:`${l.color}12`,borderColor:`${l.color}33`}}>
          <span style={{fontWeight:600,fontSize:12}}>{l.icon}</span>
          <span>{l.label}</span>
          {I.link}
        </a>)}
      </div>
    </div>}
  </Modal>;
}

// ═══ FORMS ═══
function SpeakerForm({speaker,onSave,onClose}){
  const[f,setF]=useState(()=>speaker||{name:'',title:'',org:'',email:'',bio:'',photo:null,color:AVATAR_COLORS[Math.floor(Math.random()*AVATAR_COLORS.length)],social:{twitter:'',linkedin:'',website:'',youtube:'',instagram:'',facebook:'',tiktok:'',github:''}});
  const set=(k,v)=>setF(p=>({...p,[k]:v}));const setSoc=(k,v)=>setF(p=>({...p,social:{...(p.social||{}),[k]:v}}));
  return <><div style={{display:'flex',gap:20,alignItems:'flex-start',marginBottom:16,flexWrap:'wrap'}}><PhotoUpload photo={f.photo} onChange={v=>set('photo',v)}/><div style={{flex:1,minWidth:200}}><div className="fg"><label className="fl">Name *</label><input className="fi" value={f.name} onChange={e=>set('name',e.target.value)}/></div><div className="fg"><label className="fl">Title</label><input className="fi" value={f.title} onChange={e=>set('title',e.target.value)}/></div></div></div>
    <div className="frow"><div className="fg"><label className="fl">Org</label><input className="fi" value={f.org} onChange={e=>set('org',e.target.value)}/></div><div className="fg"><label className="fl">Email</label><input className="fi" value={f.email} onChange={e=>set('email',e.target.value)}/></div></div>
    <div className="fg"><label className="fl">Bio</label><textarea className="fta" value={f.bio} onChange={e=>set('bio',e.target.value)}/></div>
    <div style={{fontSize:12,fontWeight:600,color:'var(--t3)',marginBottom:8,marginTop:4}}>Social Links</div>
    <div className="frow"><div className="fg"><label className="fl">LinkedIn</label><input className="fi" value={f.social?.linkedin||''} onChange={e=>setSoc('linkedin',e.target.value)} placeholder="https://linkedin.com/in/..."/></div><div className="fg"><label className="fl">Twitter / X</label><input className="fi" value={f.social?.twitter||''} onChange={e=>setSoc('twitter',e.target.value)} placeholder="https://x.com/..."/></div></div>
    <div className="frow"><div className="fg"><label className="fl">YouTube</label><input className="fi" value={f.social?.youtube||''} onChange={e=>setSoc('youtube',e.target.value)} placeholder="https://youtube.com/@..."/></div><div className="fg"><label className="fl">Instagram</label><input className="fi" value={f.social?.instagram||''} onChange={e=>setSoc('instagram',e.target.value)} placeholder="https://instagram.com/..."/></div></div>
    <div className="frow"><div className="fg"><label className="fl">Facebook</label><input className="fi" value={f.social?.facebook||''} onChange={e=>setSoc('facebook',e.target.value)} placeholder="https://facebook.com/..."/></div><div className="fg"><label className="fl">TikTok</label><input className="fi" value={f.social?.tiktok||''} onChange={e=>setSoc('tiktok',e.target.value)} placeholder="https://tiktok.com/@..."/></div></div>
    <div className="frow"><div className="fg"><label className="fl">GitHub</label><input className="fi" value={f.social?.github||''} onChange={e=>setSoc('github',e.target.value)} placeholder="https://github.com/..."/></div><div className="fg"><label className="fl">Website</label><input className="fi" value={f.social?.website||''} onChange={e=>setSoc('website',e.target.value)} placeholder="https://..."/></div></div>
    <div className="fg"><label className="fl">Color</label><div className="cpicker">{AVATAR_COLORS.map(c=><div key={c} className={`cdot${f.color===c?' sel':''}`} style={{background:c}} onClick={()=>set('color',c)}/>)}<input type="color" value={f.color} onChange={e=>set('color',e.target.value)} style={{width:28,height:28,border:'none',borderRadius:'50%',cursor:'pointer',marginLeft:4}}/></div></div>
    <div className="factions"><button className="btn btn-s" onClick={onClose}>Cancel</button><button className="btn btn-p" onClick={()=>{if(f.name)onSave({...f,id:f.id||`s-${uid()}`})}}>{speaker?'Update':'Add'}</button></div></>;
}
function SessionForm({session,speakers,sTypes,tags,tracks,onSave,onClose,documents,setDocuments,doSave}){
  const[f,setF]=useState(session||{title:'',description:'',track:'Main Stage',startTime:'09:00',endTime:'10:00',date:'2026-03-15',speakers:[],type:sTypes[0]?.value||'talk',room:'',tags:[],breakoutNum:'',signups:[]});
  const set=(k,v)=>setF(p=>({...p,[k]:v}));const tog=(k,id)=>set(k,f[k].includes(id)?f[k].filter(x=>x!==id):[...f[k],id]);
  return <><div className="fg"><label className="fl">Title *</label><input className="fi" value={f.title} onChange={e=>set('title',e.target.value)}/></div>
    <div className="fg"><label className="fl">Description</label><textarea className="fta" value={f.description} onChange={e=>set('description',e.target.value)} style={{minHeight:80}}/></div>
    <div className="frow"><div className="fg"><label className="fl">Type</label><select className="fsel" value={f.type} onChange={e=>set('type',e.target.value)}>{sTypes.map(t=><option key={t.value} value={t.value}>{t.label}</option>)}</select></div><div className="fg"><label className="fl">Track</label><select className="fsel" value={f.track} onChange={e=>set('track',e.target.value)}><option value="">None</option>{(tracks||[]).map(t=><option key={t.id} value={t.label}>{t.label}</option>)}</select></div></div>
    <div className="frow"><div className="fg"><label className="fl">Date</label><input className="fi" type="date" value={f.date} onChange={e=>set('date',e.target.value)}/></div><div className="fg"><label className="fl">Start</label><input className="fi" type="time" value={f.startTime} onChange={e=>set('startTime',e.target.value)}/></div><div className="fg"><label className="fl">End</label><input className="fi" type="time" value={f.endTime} onChange={e=>set('endTime',e.target.value)}/></div></div>
    <div className="frow"><div className="fg"><label className="fl">Room</label><input className="fi" value={f.room} onChange={e=>set('room',e.target.value)}/></div><div className="fg"><label className="fl" htmlFor="sf-breakout">Breakout</label><input id="sf-breakout" className="fi" value={f.breakoutNum&&String(f.breakoutNum)!=='0'?f.breakoutNum:''} onChange={e=>set('breakoutNum',e.target.value)} placeholder="e.g. 2, A or Track B"/></div><div className="fg"><label className="fl">Registration Limit</label><input className="fi" inputMode="numeric" pattern="[0-9]*" aria-describedby="sf-cap-help" value={f.capacity?String(f.capacity):''} onChange={e=>set('capacity',e.target.value.replace(/[^0-9]/g,''))} placeholder="Unlimited"/><div id="sf-cap-help" style={{fontSize:12,color:'var(--t3)',marginTop:3}}>Leave empty for unlimited registrations</div></div></div>
    <div className="fg"><label className="fl">Speakers</label><div style={{display:'flex',flexWrap:'wrap',gap:6}}>{speakers.map(s=><button key={s.id} type="button" className={`btn btn-sm ${f.speakers.includes(s.id)?'btn-p':'btn-s'}`} onClick={()=>tog('speakers',s.id)}>{s.name}</button>)}</div></div>
    <div className="fg"><label className="fl">Tags</label><div style={{display:'flex',flexWrap:'wrap',gap:6}}>{tags.map(t=><button key={t.id} type="button" className={`btn btn-sm ${f.tags.includes(t.id)?'btn-p':'btn-s'}`} onClick={()=>tog('tags',t.id)} style={f.tags.includes(t.id)?{background:t.color}:{}}>{t.label}</button>)}</div></div>
    {session&&documents&&<div style={{marginTop:8,paddingTop:12,borderTop:'1px solid var(--b1)'}}>
      <label className="fl">Session Documents</label>
      {documents.filter(d=>d.sessionId===session?.id).map(d=><div key={d.id} style={{display:'flex',alignItems:'center',gap:8,padding:'6px 0',fontSize:12}}>
        <span style={{display:'flex',color:'var(--t2)'}}>{d.type==='link'?I.link:I.file}</span>
        <span style={{flex:1,color:'var(--t2)'}}>{d.name}</span>
        <button className="btn btn-g btn-sm danger" aria-label="Delete" onClick={()=>{setDocuments(p=>p.filter(x=>x.id!==d.id));doSave()}}>{I.trash}</button>
      </div>)}
      <div style={{marginTop:6}}><button className="btn btn-s btn-sm" type="button" onClick={()=>{
        const inp=document.createElement('input');inp.type='file';inp.onchange=e=>{const fl=e.target.files?.[0];if(!fl)return;
          const ext=fl.name.split('.').pop().toLowerCase();
          const tp={pdf:'pdf',doc:'doc',docx:'doc',xls:'xls',xlsx:'xls',ppt:'ppt',pptx:'ppt',png:'img',jpg:'img',jpeg:'img'}[ext]||'link';
          const r=new FileReader();r.onload=ev=>{const doc={id:'doc-'+uid(),name:fl.name.replace(/\.[^.]+$/,''),url:ev.target.result,type:tp,size:fl.size,uploadedBy:'',createdAt:new Date().toISOString(),sessionId:session.id,fileName:fl.name,mime:fl.type};
          setDocuments(p=>[...p,doc]);doSave()};r.readAsDataURL(fl)};inp.click();
      }}>{I.plus} Attach File</button></div>
    </div>}
    <div className="factions"><button className="btn btn-s" onClick={onClose}>Cancel</button><button className="btn btn-p" onClick={()=>{if(f.title)onSave({...f,capacity:parseInt(f.capacity,10)||0,breakoutNum:String(f.breakoutNum??'').trim()==='0'?'':String(f.breakoutNum??'').trim(),id:f.id||`ss-${uid()}`,signups:f.signups||[]})}}>{session?'Update':'Create'}</button></div></>;
}
function AttendeeForm({attendee,onSave,onClose,ticketTypes}){const[f,setF]=useState(attendee||{name:'',email:'',ticket:'General',checkedIn:false});const set=(k,v)=>setF(p=>({...p,[k]:v}));return <><div className="frow"><div className="fg"><label className="fl">Name *</label><input className="fi" value={f.name} onChange={e=>set('name',e.target.value)}/></div><div className="fg"><label className="fl">Email</label><input className="fi" value={f.email} onChange={e=>set('email',e.target.value)}/></div></div><div className="fg"><label className="fl">Ticket</label><select className="fsel" value={f.ticket} onChange={e=>set('ticket',e.target.value)}>{(ticketTypes||[{label:'General'}]).map(t=><option key={t.label} value={t.label}>{t.label}</option>)}</select></div><div className="factions"><button className="btn btn-s" onClick={onClose}>Cancel</button><button className="btn btn-p" onClick={()=>{if(f.name)onSave({...f,id:f.id||`a-${uid()}`})}}>{attendee?'Update':'Add'}</button></div></>}
function TypeTagForm({item,onSave,onClose,label}){const[f,setF]=useState(item||{value:'',label:'',color:'#6C63FF'});const set=(k,v)=>setF(p=>({...p,[k]:v}));return <><div className="frow"><div className="fg"><label className="fl">{label} *</label><input className="fi" value={f.label} onChange={e=>{set('label',e.target.value);if(!item)set('value',e.target.value.toLowerCase().replace(/[^a-z0-9]/g,''))}}/></div><div className="fg"><label className="fl">Key</label><input className="fi" value={f.value||''} onChange={e=>set('value',e.target.value)}/></div></div><div className="fg"><label className="fl">Color</label><div style={{display:'flex',gap:8,alignItems:'center'}}><input type="color" value={f.color} onChange={e=>set('color',e.target.value)} style={{width:32,height:32,border:'none',borderRadius:6,cursor:'pointer'}}/><input className="fi" value={f.color} onChange={e=>set('color',e.target.value)} style={{width:100}}/></div></div><div className="factions"><button className="btn btn-s" onClick={onClose}>Cancel</button><button className="btn btn-p" onClick={()=>{if(f.label)onSave({...f,id:f.id||`tag-${uid()}`,value:f.value||f.label.toLowerCase().replace(/[^a-z0-9]/g,'')})}}>{item?'Update':'Add'}</button></div></>}
function UserForm({user,onSave,onClose,isOwner,speakers}){
  const[f,setF]=useState(user||{name:'',email:'',role:'editor',speakerId:null});
  const set=(k,v)=>setF(p=>({...p,[k]:v}));
  return <><div className="frow"><div className="fg"><label className="fl">Name *</label><input className="fi" value={f.name} onChange={e=>set('name',e.target.value)}/></div><div className="fg"><label className="fl">Email *</label><input className="fi" type="email" value={f.email} onChange={e=>set('email',e.target.value)}/></div></div>
    {!user&&<div className="fg" style={{fontSize:13,color:'var(--t2)'}}>They sign in by choosing “Register here” with this email and setting their own password.</div>}
    {isOwner&&<div className="fg"><label className="fl">Role</label><select className="fsel" value={f.role} onChange={e=>set('role',e.target.value)}><option value="admin">Admin</option><option value="editor">Editor</option><option value="speaker">Speaker</option></select></div>}
    {f.role==='speaker'&&speakers&&speakers.length>0&&<div className="fg"><label className="fl">Linked Speaker Profile</label><select className="fsel" value={f.speakerId||''} onChange={e=>set('speakerId',e.target.value||null)}><option value="">— None —</option>{speakers.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select><div style={{fontSize:12,color:'var(--t3)',marginTop:4}}>Links this user to a speaker profile so they can edit their own sessions.</div></div>}
    <div className="factions"><button className="btn btn-s" onClick={onClose}>Cancel</button><button className="btn btn-p" onClick={()=>{if(f.name&&f.email)onSave({...f,email:f.email.trim().toLowerCase(),id:f.id||`u-${uid()}`})}}>{user?'Update':'Add'} User</button></div>
  </>;
}

// ═══ AGENDA HTML GENERATOR ═══
// A breakout is any non-empty label ("2", "A", "Track B"); 0 and blank mean none.
const hasBreakout = (v) => v != null && String(v).trim() !== '' && String(v).trim() !== '0';
function genAgendaHTML(sessions,speakers,event,colors,layout,features,sTypes,tags) {
  const c=colors;const sorted=[...sessions].sort((a,b)=>a.date===b.date?a.startTime.localeCompare(b.startTime):a.date.localeCompare(b.date));
  const dates=[...new Set(sorted.map(s=>s.date))];const hasConcurrent=sorted.some(s=>hasBreakout(s.breakoutNum));
  const br={sharp:'0px',soft:'8px',round:'16px',pill:'24px'}[layout.borderRadius]||'12px';
  const padMap={compact:['12px 16px','6px','12px','16px','13px','11px','9px','15px'],normal:['18px 22px','10px','18px','24px','15px','12px','10px','18px'],spacious:['26px 30px','14px','26px','32px','17px','13px','11px','22px']};
  const[cPad,cGap,secGap,hGap,fs0,fs1,fs2,fsT]=padMap[layout.density]||padMap.normal;

  const cardCSS={
    flat:`background:${c.surface};border:1px solid ${c.border};`,
    glass:`background:${c.surface}cc;border:1px solid ${c.border}80;box-shadow:0 8px 32px rgba(0,0,0,.18);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);`,
    elevated:`background:${c.surface};border:1px solid ${c.border};box-shadow:0 6px 20px rgba(0,0,0,.2),0 2px 4px rgba(0,0,0,.1);`,
    outlined:`background:transparent;border:2px solid ${c.border};`,
    minimal:`background:transparent;border:none;border-bottom:1px solid ${c.border};border-radius:0!important;`,
  }[layout.cardStyle]||`background:${c.surface};border:1px solid ${c.border};`;

  const spkInline=(sids)=>sids.map(sid=>{const sp=speakers.find(x=>x.id===sid);if(!sp)return '';
    const ph=sp.photo?`<img src="${sp.photo}" style="width:28px;height:28px;min-width:28px;border-radius:50%;object-fit:cover;display:block"/>`:`<div style="width:28px;height:28px;min-width:28px;border-radius:50%;background:${sp.color};display:flex;align-items:center;justify-content:center;font-weight:700;font-size:11px;color:#fff;flex-shrink:0">${sp.name.split(' ').map(w=>w[0]).join('').slice(0,2)}</div>`;
    return `<div style="display:inline-flex;align-items:center;gap:6px;margin-top:4px;margin-right:10px;cursor:pointer" onclick="event.stopPropagation();showSpeakerModal('${sp.id}')">${ph}<span style="font-size:${fs1};color:${c.text};font-weight:500;text-decoration:underline;text-decoration-color:${c.accent}40;text-underline-offset:2px">${sp.name}</span></div>`;}).join('');

  const spkFull=(sids)=>sids.map(sid=>{const sp=speakers.find(x=>x.id===sid);if(!sp)return '';
    const ph=sp.photo?`<img src="${sp.photo}" style="width:48px;height:48px;min-width:48px;border-radius:50%;object-fit:cover;display:block"/>`:`<div style="width:48px;height:48px;min-width:48px;border-radius:50%;background:${sp.color};display:flex;align-items:center;justify-content:center;font-weight:700;font-size:15px;color:#fff;flex-shrink:0">${sp.name.split(' ').map(w=>w[0]).join('').slice(0,2)}</div>`;
    const soc=sp.social||{};const lnk=SOCIAL_PLATFORMS.filter(p=>soc[p.key]).map(p=>{const url=soc[p.key];const href=url.startsWith('http')?url:'https://'+url;return `<a href="${href}" target="_blank" rel="noopener" style="color:${c.accent};text-decoration:none;font-size:11px;padding:2px 8px;border-radius:12px;background:${c.accent}12;border:1px solid ${c.accent}33">${p.label}</a>`}).join(' ');
    return `<div style="display:flex;gap:10px;align-items:flex-start;margin-bottom:8px;padding:10px;border-radius:${br};background:${c.surface2};cursor:pointer" onclick="event.stopPropagation();showSpeakerModal('${sp.id}')">${ph}<div style="flex:1;min-width:0"><div style="font-weight:700;font-size:${fs0};color:${c.text}">${sp.name}</div>${sp.title?`<div style="font-size:${fs2};color:${c.accent};font-weight:600">${sp.title}${sp.org?' · '+sp.org:''}</div>`:''}${sp.bio?`<div style="font-size:${fs1};color:${c.textDim};line-height:1.5;margin-top:3px">${sp.bio}</div>`:''}${lnk?`<div style="margin-top:4px;display:flex;flex-wrap:wrap;gap:4px">${lnk}</div>`:''}</div></div>`;}).join('');

  const typeColor=(type)=>(sTypes||[]).find(x=>x.value===type)?.color||c.accent;
  const signupBtn=`<button onclick="event.stopPropagation();this.disabled=true;this.textContent='Signed Up \\u2713';this.style.opacity='.6'" style="margin-top:8px;padding:5px 14px;border-radius:${br};border:1px solid ${c.accent};background:transparent;color:${c.accent};font-size:11px;font-weight:600;cursor:pointer;font-family:inherit">Sign Up</button>`;

  // Concurrent mode is driven by layout setting; groups sessions sharing the same date+startTime
  const isConcurrent = layout.layoutMode==='concurrent';

  const sessionCard=(s,inGrid)=>{
    const tc=typeColor(s.type);const td=(sTypes||[]).find(x=>x.value===s.type);
    const sTags=(s.tags||[]).map(tid=>(tags||[]).find(x=>x.id===tid)).filter(Boolean);
    const spks=s.speakers.map(sid=>speakers.find(x=>x.id===sid)).filter(Boolean);
    const pop=features.enablePopouts;

    const collapsed=pop?`<div class="s-c">${s.description?`<div style="font-size:${fs1};color:${c.textDim};margin-top:4px;line-height:1.4">${s.description.slice(0,90)}${s.description.length>90?'...':''}</div>`:''}${features.showSpeakers&&spks.length?`<div style="margin-top:6px;font-size:${fs2};color:${c.textDim}">${spks.map(x=>x.name).join(', ')}</div>`:''}</div>`:
      `${features.showDescription&&s.description?`<div style="font-size:${fs1};color:${c.textDim};line-height:1.5;margin-top:4px">${s.description}</div>`:''}${features.showSpeakers&&spks.length?`<div style="margin-top:6px;display:flex;flex-wrap:wrap">${spkInline(s.speakers)}</div>`:''}`;

    const expanded=pop?`<div class="s-e" style="display:none;margin-top:10px;padding-top:10px;border-top:1px solid ${c.border}">${s.description?`<div style="font-size:${fs0};color:${c.textDim};line-height:1.6;margin-bottom:10px">${s.description}</div>`:''}${spks.length?spkFull(s.speakers):''}${features.enableSignups?signupBtn:''}</div>`:'';

    const clk=pop?` onclick="(function(el){var a=el.querySelector('.s-c'),b=el.querySelector('.s-e'),h=el.querySelector('.s-h');if(!b)return;var o=b.style.display!=='none';b.style.display=o?'none':'block';if(a)a.style.display=o?'block':'none';if(h)h.textContent=o?'Click for details':'Click to collapse'})(this)" style="cursor:pointer;`:`style="`;

    // For concurrent grid cards: same layout as linear but with equal height via flex column + flex:1
    if(inGrid){
      return `<div class="agenda-card" data-title="${s.title.toLowerCase()}" data-tags="${sTags.map(t=>t.label.toLowerCase()).join(',')}" data-type="${s.type}" data-breakout="${String(s.breakoutNum??'').replace(/"/g,'&quot;')}" data-time="${s.startTime}" ${clk}${cardCSS}border-radius:${br};padding:${cPad};${features.accentBorder?`border-left:3px solid ${tc};`:''}display:flex;flex-direction:column;height:100%;min-width:0;overflow:hidden;">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px">
          <div style="flex:1;min-width:0">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px">
              ${features.showType?`<span style="font-size:${fs2};font-weight:700;padding:2px 8px;border-radius:12px;background:${tc}22;color:color-mix(in srgb, ${tc} 40%, ${c.text})">${td?.label||s.type}</span>`:''}
              ${features.showTrack&&s.track?`<span style="font-size:${fs2};color:${c.textDim}">${s.track}</span>`:''}
            </div>
            <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:4px">
              ${sTags.map(t=>`<span style="font-size:11px;font-weight:600;padding:2px 6px;border-radius:10px;background:${t.color}22;color:color-mix(in srgb, ${t.color} 40%, ${c.text})">${t.label}</span>`).join('')}
              ${hasBreakout(s.breakoutNum)?`<span style="font-size:11px;font-weight:600;padding:2px 6px;border-radius:10px;background:${c.accent}15;color:${c.accent}">Breakout ${s.breakoutNum}</span>`:''}
            </div>
          </div>
          <div style="text-align:right;flex-shrink:0;white-space:nowrap">
            <div style="font-size:${fs0};font-weight:600;color:${c.text}">${fmt12(s.startTime)} – ${fmt12(s.endTime)}</div>
            ${features.showRoom&&s.room?`<div style="font-size:${fs2};color:${c.textDim};margin-top:2px">${s.room}</div>`:''}
            ${pop?`<div class="s-h" style="font-size:11px;color:${c.accent};margin-top:4px">Click for details</div>`:''}
          </div>
        </div>
        <div style="font-family:${c.fontDisplay};font-size:${fsT};font-weight:600;color:${c.text};line-height:1.25;margin:6px 0 4px">${s.title}</div>
        <div style="flex:1">${collapsed}</div>
        ${!pop&&features.enableSignups?`<div style="margin-top:auto;padding-top:6px">${signupBtn}</div>`:''}
        ${expanded}
      </div>`;
    }

    // Linear / single-row card: horizontal layout
    return `<div class="agenda-card" data-title="${s.title.toLowerCase()}" data-tags="${sTags.map(t=>t.label.toLowerCase()).join(',')}" data-type="${s.type}" data-breakout="${String(s.breakoutNum??'').replace(/"/g,'&quot;')}" data-time="${s.startTime}" ${clk}${cardCSS}border-radius:${br};padding:${cPad};margin-bottom:${cGap};${features.accentBorder?`border-left:3px solid ${tc};`:''}">
      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:${secGap}">
        <div style="flex:1;min-width:0">
          <div style="font-family:${c.fontDisplay};font-size:${fsT};font-weight:600;color:${c.text};line-height:1.3">${s.title}</div>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:6px;margin-bottom:2px">
            ${features.showType?`<span style="font-size:${fs2};font-weight:700;padding:2px 8px;border-radius:12px;background:${tc}22;color:color-mix(in srgb, ${tc} 40%, ${c.text})">${td?.label||s.type}</span>`:''}
            ${features.showTrack&&s.track?`<span style="font-size:${fs2};color:${c.textDim}">${s.track}</span>`:''}
            ${sTags.map(t=>`<span style="font-size:11px;font-weight:600;padding:2px 6px;border-radius:10px;background:${t.color}22;color:color-mix(in srgb, ${t.color} 40%, ${c.text})">${t.label}</span>`).join('')}
            ${hasBreakout(s.breakoutNum)?`<span style="font-size:11px;font-weight:600;padding:2px 6px;border-radius:10px;background:${c.accent}15;color:${c.accent}">Breakout ${s.breakoutNum}</span>`:''}
          </div>
          ${collapsed}
          ${!pop&&features.enableSignups?signupBtn:''}
        </div>
        <div style="text-align:right;flex-shrink:0">
          <div style="font-size:${fs0};font-weight:600;color:${c.text};white-space:nowrap">${fmt12(s.startTime)} – ${fmt12(s.endTime)}</div>
          ${features.showRoom&&s.room?`<div style="font-size:${fs2};color:${c.textDim};margin-top:2px">${s.room}</div>`:''}
          ${pop?`<div class="s-h" style="font-size:11px;color:${c.accent};margin-top:4px">Click for details</div>`:''}
        </div>
      </div>
      ${expanded}
    </div>`;
  };

  const searchBar=features.showSearch?`<div style="margin-bottom:${secGap};position:relative"><input id="agenda-search" type="text" placeholder="Search sessions..." oninput="filterAgenda()" style="width:100%;padding:10px 14px 10px 36px;border-radius:${br};border:1px solid ${c.border};background:${c.surface};color:${c.text};font-family:${c.fontBody};font-size:13px;outline:none"/><svg style="position:absolute;top:50%;left:12px;transform:translateY(-50%);opacity:.4;pointer-events:none" width="14" height="14" fill="none" stroke="${c.text}" stroke-width="2" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg></div>`:'';
  const sortBar=features.showSort&&layout.layoutMode!=='rooms'?`<div style="display:flex;gap:6px;margin-bottom:${secGap};flex-wrap:wrap">${['time','title','type'].concat(isConcurrent&&hasConcurrent?['breakout']:[]).map(k=>`<button class="sort-btn" data-sort="${k}" aria-pressed="${k==='time'}" onclick="sortAgenda('${k}')" style="padding:5px 12px;border-radius:${br};border:1px solid ${k==='time'?c.text:c.border};background:${k==='time'?c.text:c.surface};color:${k==='time'?c.bg:c.textDim};font-size:11px;font-weight:600;cursor:pointer;font-family:inherit">By ${k[0].toUpperCase()+k.slice(1)}</button>`).join('')}</div>`:'';
  const tagFilter=features.showTagFilter&&(tags||[]).length?`<div style="display:flex;gap:6px;margin-bottom:${secGap};flex-wrap:wrap"><button class="tag-btn" onclick="filterByTag('')" style="padding:4px 10px;border-radius:12px;border:1px solid ${c.border};background:${c.surface};color:${c.textDim};font-size:11px;font-weight:700;cursor:pointer;font-family:inherit">All</button>${(tags||[]).map(t=>`<button class="tag-btn" data-tag="${t.label.toLowerCase()}" onclick="filterByTag('${t.label.toLowerCase()}')" style="padding:4px 10px;border-radius:12px;border:1px solid ${t.color}44;background:${t.color}15;color:color-mix(in srgb, ${t.color} 40%, ${c.text});font-size:11px;font-weight:700;cursor:pointer;font-family:inherit">${t.label}</button>`).join('')}</div>`:'';

  let bodyHTML='';
  if(layout.layoutMode==='rooms'){
    bodyHTML=agendaRoomsHTML(sorted,speakers,sTypes,tags,c,br,features,`font-family:${c.fontDisplay};font-size:${fsT};font-weight:700;color:${c.text};margin-bottom:${secGap};padding-bottom:8px;border-bottom:1px solid ${c.border}`);
  } else if(isConcurrent){
    const gridGap = layout.density==='compact'?'8px':layout.density==='spacious'?'16px':'12px';
    const slots=[...new Set(sorted.map(s=>s.date+'|'+s.startTime))].sort();
    bodyHTML=slots.map(slot=>{const[date,time]=slot.split('|');const ss=sorted.filter(s=>s.date===date&&s.startTime===time);
      const dl=new Date(date+'T12:00:00').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});
      const maxC=parseInt(layout.maxColumns)||3;const cols=Math.min(ss.length,maxC);const hasBO=ss.some(x=>hasBreakout(x.breakoutNum));
      return `<div class="time-slot" style="margin-bottom:${hGap}"><div style="font-size:${fs2};font-weight:700;color:${c.textDim};margin-bottom:8px">${dl} · ${time}${hasBO?' — Breakout':''}</div><div style="display:grid;grid-template-columns:repeat(${cols},1fr);gap:${gridGap};align-items:stretch">${ss.map(s=>sessionCard(s,ss.length>1)).join('')}</div></div>`;
    }).join('');
  } else {
    bodyHTML=dates.map(date=>{const ds=sorted.filter(s=>s.date===date);const dl=new Date(date+'T12:00:00').toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric',year:'numeric'});
      return `<div style="margin-bottom:${hGap}">${features.showDateHeaders?`<div style="font-family:${c.fontDisplay};font-size:${fsT};font-weight:700;color:${c.text};margin-bottom:${secGap};padding-bottom:8px;border-bottom:2px solid ${c.border}">${dl}</div>`:''}${ds.map(s=>sessionCard(s,false)).join('')}</div>`;}).join('');
  }

  const fUrl="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Outfit:wght@300;400;500;600;700&family=Syne:wght@400;500;600;700;800&family=Fraunces:opsz,wght@9..144,400;9..144,600;9..144,700&family=Source+Sans+3:wght@300;400;500;600;700&family=Bebas+Neue&family=JetBrains+Mono:wght@400;500;600&family=Nunito:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Crimson+Pro:wght@400;500;600;700&family=DM+Sans:wght@400;500;600;700&family=Playfair+Display:wght@500;600;700;800&display=swap";

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link href="${fUrl}" rel="stylesheet">
<style>*{margin:0;padding:0;box-sizing:border-box}body{font-family:${c.fontBody};background:${c.transparentBg?'transparent':c.bg};color:${c.text};-webkit-font-smoothing:antialiased;padding:${layout.padding};max-width:${layout.maxWidth};margin:0 auto}
.agenda-card{transition:transform .15s,opacity .15s}.agenda-card:hover{transform:translateY(-1px)}
.agenda-card.hidden{display:none!important}.time-slot.hidden{display:none!important}
.speaker-modal-overlay{position:fixed;inset:0;background:rgba(0,0,0,.6);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;z-index:1000;animation:fadeIn .15s;padding:16px}
.speaker-modal{background:${c.surface};border:1px solid ${c.border};border-radius:16px;max-width:480px;width:100%;max-height:85vh;overflow-y:auto;box-shadow:0 24px 48px rgba(0,0,0,.4);animation:slideUp .25s ease;padding:24px}
@keyframes fadeIn{from{opacity:0}to{opacity:1}}@keyframes slideUp{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
@media(max-width:600px){body{padding:12px}div[style*="grid-template-columns"]{grid-template-columns:1fr!important}.agenda-card{padding:12px 14px!important}.speaker-modal{max-width:100%;margin:8px;padding:16px}}</style>
<script>
var speakerData=${JSON.stringify(speakers.map(sp=>({id:sp.id,name:sp.name,title:sp.title||'',org:sp.org||'',email:sp.email||'',bio:sp.bio||'',photo:sp.photo||'',color:sp.color||'#00BE99',social:sp.social||{}})))};
var currentTagFilter='';
function filterAgenda(){var q=(document.getElementById('agenda-search')?.value||'').toLowerCase();document.querySelectorAll('.agenda-card').forEach(function(el){var matchSearch=!q||(el.getAttribute('data-title')||'').includes(q)||(el.getAttribute('data-tags')||'').includes(q);var matchTag=!currentTagFilter||(el.getAttribute('data-tags')||'').includes(currentTagFilter);el.style.display=(matchSearch&&matchTag)?'':'none'});updateSlotVisibility()}
function filterByTag(tag){currentTagFilter=tag;document.querySelectorAll('.tag-btn').forEach(function(b){b.style.boxShadow=b.getAttribute('data-tag')===tag||(!tag&&!b.getAttribute('data-tag'))?'inset 0 0 0 1.5px currentColor':'none'});filterAgenda()}
function updateSlotVisibility(){document.querySelectorAll('.time-slot').forEach(function(slot){var cards=slot.querySelectorAll('.agenda-card');var anyVisible=false;cards.forEach(function(c){if(c.style.display!=='none')anyVisible=true});slot.style.display=anyVisible?'':'none'})}
function sortAgenda(by){var c=document.getElementById('agenda-body');if(!c)return;var cards=[].slice.call(c.querySelectorAll('.agenda-card'));cards.sort(function(a,b){if(by==='title')return(a.getAttribute('data-title')||'').localeCompare(b.getAttribute('data-title')||'');if(by==='type')return(a.getAttribute('data-type')||'').localeCompare(b.getAttribute('data-type')||'');if(by==='breakout')return(a.getAttribute('data-breakout')||'').localeCompare(b.getAttribute('data-breakout')||'',undefined,{numeric:true});return(a.getAttribute('data-time')||'').localeCompare(b.getAttribute('data-time')||'')});cards.forEach(function(x){c.appendChild(x)});document.querySelectorAll('.sort-btn').forEach(function(b){var on=b.getAttribute('data-sort')===by;b.setAttribute('aria-pressed',on);b.style.background=on?'${c.text}':'${c.surface}';b.style.borderColor=on?'${c.text}':'${c.border}';b.style.color=on?'${c.bg}':'${c.textDim}'})}
function showSpeakerModal(id){
  if(typeof event!=='undefined')event.stopPropagation();
  var sp=speakerData.find(function(s){return s.id===id});if(!sp)return;
  var platforms=[{k:'linkedin',l:'LinkedIn',i:'in'},{k:'twitter',l:'Twitter/X',i:'𝕏'},{k:'youtube',l:'YouTube',i:'▶'},{k:'instagram',l:'Instagram',i:'📷'},{k:'facebook',l:'Facebook',i:'f'},{k:'tiktok',l:'TikTok',i:'♪'},{k:'github',l:'GitHub',i:'⌨'},{k:'website',l:'Website',i:'🌐'}];
  var soc=sp.social||{};var links=platforms.filter(function(p){return soc[p.k]}).map(function(p){var url=soc[p.k];if(url.indexOf('http')!==0)url='https://'+url;return '<a href="'+url+'" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:4px;padding:4px 10px;border-radius:14px;font-size:11px;font-weight:600;text-decoration:none;background:${c.accent}18;color:${c.accent};border:1px solid ${c.accent}33">'+p.l+'</a>'}).join(' ');
  var ph=sp.photo?'<img src="'+sp.photo+'" style="width:64px;height:64px;border-radius:50%;object-fit:cover"/>':'<div style="width:64px;height:64px;border-radius:50%;background:'+sp.color+';display:flex;align-items:center;justify-content:center;font-weight:700;font-size:20px;color:#fff">'+sp.name.split(' ').map(function(w){return w[0]}).join('').slice(0,2)+'</div>';
  var html='<div style="display:flex;gap:14px;align-items:flex-start;flex-wrap:wrap">'+ph+'<div style="flex:1;min-width:160px"><div style="font-size:18px;font-weight:700;color:${c.text}">'+sp.name+'</div>'+(sp.title?'<div style="font-size:13px;color:${c.accent};font-weight:600;margin-top:2px">'+sp.title+'</div>':'')+(sp.org?'<div style="font-size:12px;color:${c.textDim}">'+sp.org+'</div>':'')+'</div><button onclick="closeSpeakerModal()" style="background:none;border:none;color:${c.textDim};font-size:20px;cursor:pointer;padding:4px">&times;</button></div>'+(sp.bio?'<div style="font-size:13px;color:${c.textDim};line-height:1.7;margin-top:14px;padding:12px;background:${c.surface2};border-radius:10px">'+sp.bio+'</div>':'')+(links?'<div style="margin-top:14px"><div style="font-size:11px;font-weight:700;color:${c.textDim};text-transform:uppercase;letter-spacing:1px;margin-bottom:6px">Connect</div><div style="display:flex;flex-wrap:wrap;gap:6px">'+links+'</div></div>':'');
  var overlay=document.createElement('div');overlay.className='speaker-modal-overlay';overlay.id='spk-modal';overlay.onclick=function(e){if(e.target===overlay)closeSpeakerModal()};
  var modal=document.createElement('div');modal.className='speaker-modal';modal.innerHTML=html;overlay.appendChild(modal);document.body.appendChild(overlay);
}
function closeSpeakerModal(){var m=document.getElementById('spk-modal');if(m)m.remove()}
</script></head><body>
${features.showHeader?`<div style="text-align:${layout.headerAlign};margin-bottom:${hGap}"><div style="font-family:${c.fontDisplay};font-size:${layout.density==='compact'?'22px':layout.density==='spacious'?'32px':'28px'};font-weight:700;color:${c.text};letter-spacing:-.5px">${event.name||"Event Agenda"}</div><div style="font-size:13px;color:${c.textDim};margin-top:6px">${event.location||""}${event.location&&event.date?" &middot; ":""}${event.date?new Date(event.date+"T12:00:00").toLocaleDateString("en-US",{month:"long",day:"numeric",year:"numeric"})+(event.endDate&&event.endDate!==event.date?" – "+new Date(event.endDate+"T12:00:00").toLocaleDateString("en-US",{month:"long",day:"numeric",year:"numeric"}):""):""}</div>${features.showEventDesc&&event.description?`<div style="font-size:14px;color:${c.textDim};margin-top:10px;line-height:1.6;max-width:600px;${layout.headerAlign==='center'?'margin-left:auto;margin-right:auto':''}">${event.description}</div>`:''}</div>`:''}
${searchBar}${tagFilter}${sortBar}
<div id="agenda-body">${bodyHTML}</div>
${features.showFooter?`<div style="text-align:center;padding:${hGap} 0;font-size:11px;color:${c.textDim};border-top:1px solid ${c.border};margin-top:${secGap}">${features.footerText}</div>`:''}
<script>(function(){function send(){if(window.parent!==window){window.parent.postMessage({type:'eventide-resize',height:document.body.scrollHeight},'*')}}send();window.addEventListener('load',send);new MutationObserver(send).observe(document.body,{childList:true,subtree:true,attributes:true});window.addEventListener('resize',send)})()</script>
</body></html>`;
}

// ═══ PAGES ═══
// "March 15, 2026" or "March 15–16, 2026" for multi-day events
const eventDates=ev=>{if(!ev?.date)return '';const a=new Date(ev.date+'T12:00:00'),b=ev.endDate&&ev.endDate!==ev.date?new Date(ev.endDate+'T12:00:00'):null;const md=d=>d.toLocaleDateString('en-US',{month:'long',day:'numeric'});if(!b)return a.toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'});return a.getMonth()===b.getMonth()&&a.getFullYear()===b.getFullYear()?`${md(a)}–${b.getDate()}, ${b.getFullYear()}`:`${md(a)} – ${md(b)}, ${b.getFullYear()}`};
// One room order everywhere: the order rooms are first used across the whole
// event (by date, then start time, then room name in natural order: "Room 2"
// before "Room 10"). Shared with src/lib/agendaRooms.js.
const roomOrder=list=>[...new Set([...list].filter(s=>s.startTime).sort((a,b)=>(a.date||'').localeCompare(b.date||'')||a.startTime.localeCompare(b.startTime)||(a.room||'').localeCompare(b.room||'',undefined,{numeric:true})).map(s=>s.room||'Unassigned'))];
const toMin=t=>{const[h,m]=(t||'0:0').split(':').map(Number);return(h||0)*60+(m||0)};
const hourLabel=h=>{const a=h>=12?'PM':'AM';const x=h%12===0?12:h%12;return x+' '+a};
const localISO=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
// Rooms are rows and time runs across, so many parallel rooms grow the height,
// not the width. Busy days (more than 10 rooms) get compact rows and a scroll
// box with the time axis and room names pinned. Optional track/room filters and
// a room cap ("Show all") keep large events scannable.
function RoomTimeline({sessions,tracks,sTypes,speakers,date,onOpen,demoClock,maxRooms,filterable}){
  const[now,setNow]=useState(null);const[track,setTrack]=useState('all');const[q,setQ]=useState('');const[showAll,setShowAll]=useState(false);
  useEffect(()=>{const tick=()=>setNow(new Date());tick();const id=setInterval(tick,60000);return()=>clearInterval(id)},[]);
  const dates=[...new Set(sessions.map(s=>s.date).filter(Boolean))].sort();
  const day=date&&dates.includes(date)?date:dates[0];
  const dayAll=sessions.filter(s=>s.date===day&&s.startTime&&s.endTime);
  if(!dayAll.length)return <div className="panel-empty">No sessions scheduled yet.</div>;
  const roomOf=s=>s.room||'Unassigned';
  const allRooms=roomOrder(sessions).filter(r=>dayAll.some(s=>roomOf(s)===r));
  const trackNames=[...new Set(dayAll.map(s=>s.track).filter(Boolean))];
  const ds=dayAll.filter(s=>track==='all'||s.track===track);
  let rooms=allRooms.filter(r=>ds.some(s=>roomOf(s)===r)&&(!q||r.toLowerCase().includes(q.trim().toLowerCase())));
  const matched=rooms.length;const capped=!!maxRooms&&!showAll&&matched>maxRooms;if(capped)rooms=rooms.slice(0,maxRooms);
  const busy=allRooms.length>10;
  const h0=Math.floor(Math.min(...dayAll.map(s=>toMin(s.startTime)))/60),h1=Math.max(h0+1,Math.ceil(Math.max(...dayAll.map(s=>toMin(s.endTime)))/60));
  const span=(h1-h0)*60,pct=m=>((m-h0*60)/span*100);
  const nowMin=demoClock!=null?demoClock:now&&localISO(now)===day?now.getHours()*60+now.getMinutes():null;
  const showNow=nowMin!==null&&nowMin>=h0*60&&nowMin<=h1*60;
  const colorOf=s=>(tracks||[]).find(t=>t.label===s.track)?.color||(sTypes||[]).find(t=>t.value===s.type)?.color||'#71717A';
  const hours=Array.from({length:h1-h0+1},(_,i)=>h0+i);
  const nowLabel=showNow?fmt12(`${Math.floor(nowMin/60)}:${String(nowMin%60).padStart(2,'0')}`):'';
  return <div className="rt">
    {filterable&&allRooms.length>6&&<div className="rt-tools">
      <div className="chips" role="group" aria-label="Filter rooms by track">{['all',...trackNames].map(t=><button key={t} type="button" aria-pressed={track===t} className={`chip${track===t?' on':''}`} onClick={()=>setTrack(t)}>{t!=='all'&&<i style={{background:(tracks||[]).find(x=>x.label===t)?.color||'var(--t3)'}}/>}{t==='all'?'All tracks':t}</button>)}</div>
      <div className="sbar" style={{flex:'0 1 220px'}}>{I.search}<input aria-label="Find a room" placeholder="Find a room…" value={q} onChange={e=>setQ(e.target.value)}/></div>
      <span className="panel-m">{matched} of {allRooms.length} rooms</span>
    </div>}
    {rooms.length===0?<div className="panel-empty">No rooms match. <button type="button" className="btn btn-g btn-sm" onClick={()=>{setTrack('all');setQ('')}}>Clear filters</button></div>:
    <div className={`rt-scroll${busy?' busy':''}`} tabIndex={busy?0:undefined} aria-label={busy?'Room schedule, scrollable':undefined}><div className="rt-inner" style={{'--hour':`${100/(h1-h0)}%`}}>
      <div className="rt-axis"><div className="rt-corner"/><div className="rt-ticks">{hours.map((h,i)=><span key={h} className="rt-tick" aria-hidden={showNow&&Math.abs(h*60-nowMin)<45?true:undefined} style={{left:`${i/(h1-h0)*100}%`,transform:i===0?'none':i===hours.length-1?'translateX(-100%)':undefined,opacity:showNow&&Math.abs(h*60-nowMin)<45?0:undefined}}>{hourLabel(h)}</span>)}
        {showNow&&<em className="rt-now-label" style={{left:`${pct(nowMin)}%`}}>{nowLabel}</em>}</div></div>
      {rooms.map(r=><div key={r} className={`rt-row${busy?' compact':''}`}><div className="rt-room" title={r}>{r}</div><div className="rt-lane">
        {showNow&&<span className="rt-now" style={{left:`${pct(nowMin)}%`}} aria-hidden="true"/>}
        {ds.filter(s=>roomOf(s)===r).map(s=>{const c=colorOf(s);const a=toMin(s.startTime),b=toMin(s.endTime);const live=showNow&&nowMin>=a&&nowMin<b;
          const spk=(s.speakers||[]).map(id=>(speakers||[]).find(x=>x.id===id)?.name).filter(Boolean).join(', ');
          const style={left:`calc(${pct(a)}% + 2px)`,width:`calc(${pct(b)-pct(a)}% - 4px)`,background:`color-mix(in srgb, ${c} ${live?34:16}%, var(--s1))`,borderColor:`color-mix(in srgb, ${c} 60%, var(--s1))`};
          const label=`${s.title}, ${fmt12(s.startTime)} to ${fmt12(s.endTime)}, ${r}${spk?', '+spk:''}`;
          const inner=<><b>{s.title}</b><span>{b-a<90?fmt12(s.startTime):`${fmt12(s.startTime)} – ${fmt12(s.endTime)}`}</span></>;
          const cls=`rt-blk${live?' live':''}`;
          return onOpen?<button key={s.id} type="button" className={cls} style={style} title={label} aria-label={'Edit '+label} onClick={()=>onOpen(s)}>{inner}</button>:<div key={s.id} className={cls} style={style} title={label}>{inner}</div>})}
      </div></div>)}
    </div></div>}
    {maxRooms&&matched>maxRooms&&<div className="rt-more"><button type="button" className="btn btn-s btn-sm" onClick={()=>setShowAll(v=>!v)}>{showAll?'Show fewer rooms':`Show all ${matched} rooms`}</button></div>}
  </div>;
}
function TrackLegend({sessions,tracks}){const used=[...new Set(sessions.map(s=>s.track).filter(Boolean))];return <div className="rt-legend">{used.map(t=><span key={t}><i style={{background:(tracks||[]).find(x=>x.label===t)?.color||'#71717A'}}/>{t}</span>)}</div>}

function DashboardPage({speakers,sessions,attendees,sTypes,event,announcements,ticketTypes,tracks,onNewSession,isDemo}){
  const ck=attendees.filter(a=>a.checkedIn).length;
  const trackList=[...new Set(sessions.map(s=>s.track).filter(Boolean))];
  const totalSignups=attendees.reduce((s,a)=>s+(a.signups||[]).length,0);
  const ticketCounts=(ticketTypes||[]).map(t=>({label:t.label,color:t.color,count:attendees.filter(a=>a.ticket===t.label).length}));
  const topSessions=[...sessions].map(s=>({...s,regCount:attendees.filter(a=>(a.signups||[]).includes(s.id)).length})).filter(s=>s.regCount>0).sort((a,b)=>b.regCount-a.regCount).slice(0,5);
  const sessionsWithCap=sessions.filter(s=>s.capacity>0);
  const nearFull=sessionsWithCap.filter(s=>{const rc=attendees.filter(a=>(a.signups||[]).includes(s.id)).length;return rc>=s.capacity*0.8});
  const dateStr=eventDates(event);
  const pctCk=attendees.length?Math.round(ck/attendees.length*100):0;
  const days=[...new Set(sessions.map(s=>s.date).filter(Boolean))].sort();
  const[day,setDay]=useState(null);const shownDay=day&&days.includes(day)?day:(days.includes(event?.date)?event.date:days[0]);
  const dayLabel=(d,opts={weekday:'long',month:'long',day:'numeric'})=>d?new Date(d+'T12:00:00').toLocaleDateString('en-US',opts):'';
  return <div>
    <div className="ph"><div><h1 className="pt">{event?.name||'Dashboard'}</h1><div className="ps">{[event?.name?'Dashboard':null,dateStr,event?.location].filter(Boolean).join(' · ')}</div></div>{onNewSession&&<button className="btn btn-p" onClick={onNewSession}>{I.plus} New session</button>}</div>

    <div className="stats">
      <div className="stat"><div className="sl">Sessions</div><div className="sv">{sessions.length}</div><div className="ss2">{trackList.length} track{trackList.length!==1?'s':''}</div></div>
      <div className="stat"><div className="sl">Speakers</div><div className="sv">{speakers.length}</div></div>
      <div className="stat"><div className="sl">Attendees</div><div className="sv">{attendees.length}</div><div className="ss2">{ck} checked in</div></div>
      <div className="stat"><div className="sl">Check-in</div><div className="sv">{pctCk}%</div><div className="bar" style={{marginTop:8}}><i style={{width:pctCk+'%',background:'var(--ok)'}}/></div></div>
      <div className="stat"><div className="sl">Registrations</div><div className="sv">{totalSignups}</div><div className="ss2">{sessions.length?Math.round(totalSignups/sessions.length*10)/10:0} avg/session</div></div>
    </div>

    {sessions.length===0?<div className="panel"><div className="panel-empty" style={{padding:'48px 20px'}}><div style={{fontSize:15,fontWeight:600,color:'var(--t1)',marginBottom:4}}>Welcome to Eventide</div><div>Get started by adding sessions, speakers, and attendees.</div></div></div>:<>

    <section className="panel" style={{marginBottom:16}} aria-labelledby="rt-h">
      <div className="panel-h" style={{flexWrap:'wrap'}}><div><div className="panel-t" id="rt-h">Schedule by room</div><div className="panel-m">{dayLabel(shownDay)}{isDemo&&shownDay===days[0]?' · demo clock':''}</div></div>
        <div style={{display:'flex',alignItems:'center',gap:16,flexWrap:'wrap'}}>{days.length>1&&<div className="tabs" role="tablist" aria-label="Day">{days.map(d=><button key={d} type="button" role="tab" aria-selected={d===shownDay} className={`tab${d===shownDay?' act':''}`} onClick={()=>setDay(d)}>{dayLabel(d,{weekday:'short',month:'short',day:'numeric'})}</button>)}</div>}{new Set(sessions.filter(s=>s.date===shownDay).map(s=>s.room)).size<=6&&<TrackLegend sessions={sessions.filter(s=>s.date===shownDay)} tracks={tracks}/>}</div></div>
      <RoomTimeline sessions={sessions} tracks={tracks} sTypes={sTypes} speakers={speakers} date={shownDay} demoClock={isDemo&&shownDay===days[0]?640:null} maxRooms={8} filterable/>
    </section>

    <div className="dash-grid">
      <section className="panel" aria-labelledby="top-h">
        <div className="panel-h"><span className="panel-t" id="top-h">Top Sessions</span><span className="panel-m">by registrations</span></div>
        {topSessions.length===0?<div className="panel-empty">No registrations yet. Sessions appear here as attendees add them to their schedules.</div>:
        <div className="rows">{topSessions.map((s,i)=>{const tc=(sTypes||[]).find(x=>x.value===s.type)?.color||'var(--t3)';const pct=topSessions[0].regCount?Math.round(s.regCount/topSessions[0].regCount*100):0;
          return <div key={s.id} style={{padding:'12px 18px',display:'flex',alignItems:'center',gap:14}}>
            <div style={{width:20,fontSize:13,color:'var(--t3)',textAlign:'right',flexShrink:0}}>{i+1}</div>
            <div style={{flex:1,minWidth:0}}>
              <div style={{fontSize:14,fontWeight:500,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{s.title}</div>
              <div className="bar" style={{marginTop:6}}><i style={{background:tc,width:pct+'%'}}/></div>
            </div>
            <div style={{fontSize:14,fontWeight:500,minWidth:32,textAlign:'right'}}>{s.regCount}</div>
          </div>})}</div>}
      </section>

      <div style={{display:'flex',flexDirection:'column',gap:16,minWidth:0}}>
        <section className="panel" aria-labelledby="tk-h">
          <div className="panel-h"><span className="panel-t" id="tk-h">Tickets</span><span className="panel-m">{attendees.length} issued</span></div>
          <div className="rows">{ticketCounts.map(({label,count,color})=><div key={label} style={{display:'grid',gridTemplateColumns:'minmax(0,1fr) 120px 28px 40px',alignItems:'center',gap:12,padding:'10px 18px',fontSize:14}}>
            <span style={{display:'flex',alignItems:'center',gap:8,minWidth:0}}><i style={{width:8,height:8,borderRadius:2,background:color,flexShrink:0}}/>{label}</span>
            <div className="bar"><i style={{width:(attendees.length?count/attendees.length*100:0)+'%',background:color}}/></div>
            <span style={{fontWeight:500,textAlign:'right'}}>{count}</span>
            <span style={{fontSize:13,color:'var(--t2)',textAlign:'right'}}>{attendees.length?Math.round(count/attendees.length*100):0}%</span>
          </div>)}</div>
        </section>

        {nearFull.length>0&&<section className="panel" aria-labelledby="nc-h">
          <div className="panel-h"><span className="panel-t" id="nc-h" style={{display:'flex',alignItems:'center',gap:8}}><i style={{width:8,height:8,borderRadius:'50%',background:'var(--warn)'}}/>Near Capacity</span></div>
          <div className="rows">{nearFull.map(s=>{const rc=attendees.filter(a=>(a.signups||[]).includes(s.id)).length;return <div key={s.id} style={{padding:'10px 18px',display:'flex',alignItems:'center',gap:10,fontSize:14}}>
            <span style={{flex:1,minWidth:0,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{s.title}</span>
            <span style={{fontWeight:500,color:rc>=s.capacity?'var(--err)':'var(--warn)'}}>{rc}/{s.capacity}</span>
          </div>})}</div>
        </section>}

        <section className="panel" aria-labelledby="ru-h">
          <div className="panel-h"><span className="panel-t" id="ru-h">Recent Updates</span></div>
          {announcements&&announcements.length>0?<div className="rows">{announcements.slice(0,3).map(a=><div key={a.id} style={{padding:'10px 18px'}}>
            <div style={{fontSize:14,fontWeight:500}}>{a.title}</div>
            <div style={{color:'var(--t2)',fontSize:13}}>{a.author}</div>
          </div>)}</div>:<div className="panel-empty">No updates posted yet. Announcements from the Activity Feed appear here.</div>}
        </section>
      </div>
    </div></>}
  </div>;
}

function SpeakersPage({speakers,sessions,setSpeakers,sTypes,doSave}){
  const[modal,setModal]=useState(null);const[search,setSearch]=useState('');const[view,setView]=useState('grid');
  const save=s=>{setSpeakers(p=>p.find(x=>x.id===s.id)?p.map(x=>x.id===s.id?s:x):[...p,s]);setModal(null);doSave()};
  const del=id=>{setSpeakers(p=>p.filter(x=>x.id!==id));doSave()};
  const fil=speakers.filter(s=>`${s.name} ${s.title} ${s.org}`.toLowerCase().includes(search.toLowerCase()));
  return <div><div className="ph"><div><div className="pt">Speakers</div><div className="ps">{speakers.length} registered</div></div><div style={{display:'flex',gap:10,alignItems:'center'}}><div className="sbar">{I.search}<input placeholder="Search..." value={search} onChange={e=>setSearch(e.target.value)}/></div><button className="btn btn-p" onClick={()=>setModal(true)}>{I.plus} Add</button></div></div>
    <div style={{display:'flex',gap:8,marginBottom:16}}><div className="tabs"><div className={`tab${view==='grid'?' act':''}`} onClick={()=>setView('grid')}>{I.grid}</div><div className={`tab${view==='list'?' act':''}`} onClick={()=>setView('list')}>{I.list}</div></div></div>
    {view==='grid'?<div className="cgrid">{fil.map(s=>{const sc=sessions.filter(ss=>ss.speakers.includes(s.id));return <div key={s.id} className="card" style={{padding:0,overflow:'hidden'}}><div style={{padding:16}}><div style={{display:'flex',gap:12,alignItems:'flex-start'}}><Initials name={s.name} color={s.color} photo={s.photo} size={48}/><div style={{flex:1,minWidth:0}}><div style={{fontFamily:'var(--fontD)',fontSize:15,fontWeight:600}}>{s.name}</div>{s.title&&<div style={{fontSize:11,color:'var(--acc)',fontWeight:600}}>{s.title}</div>}{s.org&&<div style={{fontSize:11,color:'var(--t2)'}}>{s.org}</div>}</div><div style={{display:'flex',gap:3}}><button className="btn btn-g btn-sm" onClick={()=>setModal(s)}>{I.edit}</button><button className="btn btn-g btn-sm danger" aria-label="Delete" onClick={()=>del(s.id)}>{I.trash}</button></div></div>{s.bio&&<div style={{fontSize:11,color:'var(--t2)',lineHeight:1.5,marginTop:8}}>{s.bio}</div>}{sc.length>0&&<div style={{marginTop:10,paddingTop:8,borderTop:'1px solid var(--b1)'}}><div style={{fontSize:12,fontWeight:600,color:'var(--t3)',marginBottom:3}}>Sessions ({sc.length})</div>{sc.map(ss=><div key={ss.id} style={{display:'flex',alignItems:'center',gap:5,marginBottom:2}}><STag type={ss.type} types={sTypes}/><span style={{fontSize:11}}>{ss.title}</span></div>)}</div>}</div></div>})}</div>:
    <div className="lc"><div className="lh"><span className="lht">Speakers</span></div>{fil.map(s=>{const sc=sessions.filter(ss=>ss.speakers.includes(s.id)).length;return <div key={s.id} className="li pc"><Initials name={s.name} color={s.color} photo={s.photo}/><div className="pi"><div className="pn">{s.name}{s.title&&<span style={{fontSize:11,color:'var(--acc)',fontWeight:500}}> · {s.title}</span>}</div><div className="pd">{s.org?s.org+' · ':''}{sc} sessions</div></div><div className="pa"><button className="btn btn-g btn-sm" onClick={()=>setModal(s)}>{I.edit}</button><button className="btn btn-g btn-sm danger" aria-label="Delete" onClick={()=>del(s.id)}>{I.trash}</button></div></div>})}</div>}
    {modal&&<Modal title={modal===true?'Add Speaker':'Edit Speaker'} onClose={()=>setModal(null)} wide><SpeakerForm speaker={modal===true?null:modal} onSave={save} onClose={()=>setModal(null)}/></Modal>}
  </div>;
}

function SessionsPage({sessions,speakers,setSessions,sTypes,tags,tracks,doSave,documents,setDocuments,attendees,autoNew,onAutoNewDone,isDemo}){
  const[modal,setModal]=useState(()=>autoNew?true:null);
  useEffect(()=>{if(autoNew)onAutoNewDone?.()},[autoNew,onAutoNewDone]);const[search,setSearch]=useState('');const[fT,setFT]=useState('all');const[fTy,setFTy]=useState('all');const[view,setView]=useState('list');
  const save=s=>{setSessions(p=>p.find(x=>x.id===s.id)?p.map(x=>x.id===s.id?s:x):[...p,s]);setModal(null);doSave()};
  const del=id=>{setSessions(p=>p.filter(x=>x.id!==id));doSave()};
  const dup=s=>{const ns={...s,id:`ss-${uid()}`,title:s.title+' (Copy)',signups:[]};setSessions(p=>[...p,ns]);doSave()};
  const trackFilters=['all',...new Set(sessions.map(s=>s.track).filter(Boolean))];
  let fil=sessions.filter(s=>s.title.toLowerCase().includes(search.toLowerCase()));
  if(fT!=='all')fil=fil.filter(s=>s.track===fT);if(fTy!=='all')fil=fil.filter(s=>s.type===fTy);
  const sorted=[...fil].sort((a,b)=>a.date===b.date?a.startTime.localeCompare(b.startTime):a.date.localeCompare(b.date));
  const dates=[...new Set(sorted.map(s=>s.date))];
  const trackColor=t=>(tracks||[]).find(x=>x.label===t)?.color;
  return <div><div className="ph"><div><h1 className="pt">Sessions</h1><div className="ps">{sessions.length} session{sessions.length!==1?'s':''}</div></div><div className="ph-acts"><div className="sbar">{I.search}<input aria-label="Search sessions" placeholder="Search sessions..." value={search} onChange={e=>setSearch(e.target.value)}/></div><button className="btn btn-p" onClick={()=>setModal(true)}>{I.plus} New</button></div></div>
    <div style={{display:'flex',gap:12,marginBottom:20,flexWrap:'wrap',alignItems:'center',justifyContent:'space-between'}}>
      <div style={{display:'flex',gap:12,flexWrap:'wrap',alignItems:'center',minWidth:0}}>
        <div className="chips" role="group" aria-label="Filter by track">{trackFilters.map(t=><button key={t} type="button" aria-pressed={fT===t} className={`chip${fT===t?' on':''}`} onClick={()=>setFT(t)}>{t!=='all'&&<i style={{background:trackColor(t)||'var(--t3)'}}/>}{t==='all'?'All Tracks':t}</button>)}</div>
        <select className="fsel" aria-label="Filter by type" value={fTy} onChange={e=>setFTy(e.target.value)} style={{width:'auto',height:28,fontSize:12,paddingLeft:12,borderRadius:999}}>{['all',...sTypes.map(t=>t.value)].map(t=>{const st=sTypes.find(x=>x.value===t);return <option key={t} value={t}>{t==='all'?'All Types':st?.label||t}</option>})}</select>
      </div>
      <div className="tabs" role="tablist" aria-label="View">{[['list','List',I.list],['timeline','Timeline',I.timeline]].map(([k,l,ic])=><button key={k} type="button" role="tab" aria-selected={view===k} className={`tab${view===k?' act':''}`} onClick={()=>setView(k)}>{ic}{l}</button>)}</div>
    </div>
    {sessions.length===0?<div className="panel"><div className="panel-empty" style={{padding:'48px 20px'}}><div style={{fontSize:15,fontWeight:600,color:'var(--t1)',marginBottom:4}}>No sessions yet</div><div style={{marginBottom:16}}>Create your first session to build the agenda.</div><button className="btn btn-p" onClick={()=>setModal(true)}>{I.plus} Create Session</button></div></div>:
    fil.length===0?<div className="panel"><div className="panel-empty" style={{padding:'48px 20px'}}>No matching sessions</div></div>:
    view==='timeline'?<>{dates.map(d=>{const ds=sorted.filter(s=>s.date===d);const dl=new Date(d+'T12:00:00').toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'});
      return <section key={d} className="panel" style={{marginBottom:16}}><div className="panel-h"><div><div className="panel-t">{dl}</div><div className="panel-m">{ds.length} session{ds.length!==1?'s':''} · select a block to edit</div></div>{new Set(ds.map(s=>s.room)).size<=6&&<TrackLegend sessions={ds} tracks={tracks}/>}</div>
        <RoomTimeline sessions={ds} tracks={tracks} sTypes={sTypes} speakers={speakers} date={d} onOpen={s=>setModal(s)} demoClock={isDemo&&d===dates[0]?640:null} filterable/></section>})}</>:
    <>{dates.map(d=>{const ds=sorted.filter(s=>s.date===d);const dl=new Date(d+'T12:00:00').toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'});
      return <section key={d} style={{marginBottom:24}}><h2 className="tl-time">{dl} <span style={{fontWeight:400,color:'var(--t2)'}}>· {ds.length} session{ds.length!==1?'s':''}</span></h2>
      <div className="panel rows">{ds.map(s=>{const spks=s.speakers.map(id=>speakers.find(x=>x.id===id)).filter(Boolean);const tcol=trackColor(s.track);
        const rc=attendees?attendees.filter(a=>(a.signups||[]).includes(s.id)).length:0;
        return <div key={s.id} className="srow" role="button" tabIndex={0} aria-label={`Edit ${s.title}`} onClick={()=>setModal(s)} onKeyDown={e=>{if(e.key==='Enter'&&e.target===e.currentTarget)setModal(s)}}>
          <div className="srow-time">{fmt12(s.startTime)}<small>{fmt12(s.endTime)}</small></div>
          <div style={{minWidth:0}}>
            <div className="srow-title">{s.title}</div>
            <div className="srow-meta">
              <STag type={s.type} types={sTypes}/>
              {s.track&&<span style={{display:'inline-flex',alignItems:'center',gap:6}}>{tcol&&<i style={{width:8,height:8,borderRadius:2,background:tcol,display:'block'}}/>}{s.track}</span>}
              {s.room&&<span className="mi">{I.mapPin}{s.room}</span>}
              {spks.length>0&&<span className="mi">{I.mic}{spks.map(x=>x.name).join(', ')}</span>}
              {rc>0?<span className="mi" style={{color:'var(--t1)'}}>{I.users}{rc} registered{s.capacity>0?' / '+s.capacity:''}</span>:s.capacity>0?<span className="mi">{I.users}0/{s.capacity} registered</span>:null}
            </div>
          </div>
          <div className="srow-acts" onClick={e=>e.stopPropagation()} onKeyDown={e=>e.stopPropagation()}>
            <button className="btn btn-g btn-sm" title="Edit" aria-label={`Edit ${s.title}`} onClick={()=>setModal(s)}>{I.edit}</button><button className="btn btn-g btn-sm" title="Duplicate" aria-label={`Duplicate ${s.title}`} onClick={()=>dup(s)}>{I.copy}</button>
            <button className="btn btn-g btn-sm danger" title="Delete" aria-label={`Delete ${s.title}`} onClick={()=>del(s.id)}>{I.trash}</button>
          </div>
        </div>})}</div></section>})}</>}
    {modal&&<Modal title={modal===true?'Create Session':'Edit Session'} onClose={()=>setModal(null)} wide><SessionForm session={modal===true?null:modal} speakers={speakers} sTypes={sTypes} tags={tags} tracks={tracks} onSave={save} onClose={()=>setModal(null)} documents={documents} setDocuments={setDocuments} doSave={doSave}/></Modal>}
  </div>;
}

function AttendeesPage({attendees,setAttendees,doSave,ticketTypes}){
  const[modal,setModal]=useState(null);const[search,setSearch]=useState('');const[filter,setFilter]=useState('all');
  const save=a=>{setAttendees(p=>p.find(x=>x.id===a.id)?p.map(x=>x.id===a.id?a:x):[...p,a]);setModal(null);doSave()};
  const del=id=>{setAttendees(p=>p.filter(x=>x.id!==id));doSave()};
  const toggle=id=>{setAttendees(p=>p.map(a=>a.id===id?{...a,checkedIn:!a.checkedIn}:a));doSave()};
  let fil=attendees.filter(a=>`${a.name} ${a.email}`.toLowerCase().includes(search.toLowerCase()));
  if(filter==='in')fil=fil.filter(a=>a.checkedIn);if(filter==='out')fil=fil.filter(a=>!a.checkedIn);
  if((ticketTypes||[]).some(t=>t.label===filter))fil=fil.filter(a=>a.ticket===filter);
  return <div><div className="ph"><div><div className="pt">Attendees</div><div className="ps">{attendees.length} registered</div></div><div style={{display:'flex',gap:10}}><div className="sbar">{I.search}<input placeholder="Search..." value={search} onChange={e=>setSearch(e.target.value)}/></div><button className="btn btn-p" onClick={()=>setModal(true)}>{I.plus} Add</button></div></div>
    <div style={{display:'flex',gap:5,marginBottom:14,flexWrap:'wrap'}}>{[['all','All'],['in','Checked In'],['out','Not In'],...(ticketTypes||[]).map(t=>[t.label,t.label])].map(([k,l])=><button key={k} className={`btn btn-sm ${filter===k?'btn-p':'btn-s'}`} onClick={()=>setFilter(k)}>{l}</button>)}</div>
    <div className="lc"><div className="lh"><span className="lht">Attendees</span><span style={{fontSize:11,color:'var(--t3)'}}>{fil.length}</span></div>{fil.map(a=><div key={a.id} className="li pc"><div className="pav" style={{width:34,height:34,minWidth:34,background:a.checkedIn?'var(--ok)':'var(--s3)',color:a.checkedIn?'var(--acc-fg)':'var(--t2)',cursor:'pointer',fontSize:a.checkedIn?undefined:10}} onClick={()=>toggle(a.id)}>{a.checkedIn?I.check:a.name.split(' ').map(w=>w[0]).join('').slice(0,2)}</div><div className="pi"><div className="pn">{a.name}</div><div className="pd">{a.email}</div></div><TTag ticket={a.ticket} ticketTypes={ticketTypes}/><div className="pa" style={{marginLeft:6}}><button className="btn btn-g btn-sm" onClick={()=>setModal(a)}>{I.edit}</button><button className="btn btn-g btn-sm danger" aria-label="Delete" onClick={()=>del(a.id)}>{I.trash}</button></div></div>)}{fil.length===0&&<div style={{padding:40,textAlign:'center',color:'var(--t3)'}}>None</div>}</div>
    {modal&&<Modal title={modal===true?'Add':'Edit'} onClose={()=>setModal(null)}><AttendeeForm attendee={modal===true?null:modal} onSave={save} onClose={()=>setModal(null)} ticketTypes={ticketTypes}/></Modal>}
  </div>;
}

// ═══ AGENDA BUILDER ═══
const FO=[{l:"Geist",v:"'Geist',sans-serif"},{l:"Outfit",v:"'Outfit',sans-serif"},{l:"DM Sans",v:"'DM Sans',sans-serif"},{l:"Source Sans 3",v:"'Source Sans 3',sans-serif"},{l:"Nunito",v:"'Nunito',sans-serif"},{l:"Plus Jakarta",v:"'Plus Jakarta Sans',sans-serif"},{l:"Crimson Pro",v:"'Crimson Pro',serif"},{l:"JetBrains Mono",v:"'JetBrains Mono',monospace"}];
const DFO=[{l:"Geist",v:"'Geist',sans-serif"},{l:"Syne",v:"'Syne',sans-serif"},{l:"Playfair Display",v:"'Playfair Display',serif"},{l:"Fraunces",v:"'Fraunces',serif"},{l:"Bebas Neue",v:"'Bebas Neue',sans-serif"},{l:"Plus Jakarta",v:"'Plus Jakarta Sans',sans-serif"},{l:"Outfit",v:"'Outfit',sans-serif"}];

function AgendaPage({sessions,speakers,event,sTypes,tags,aC,setAC,aL,setAL,aF,setAF,doSave,curAcct}){
  const[tab,setTab]=useState('preview');const[panel,setPanel]=useState('colors');const[copied,setCopied]=useState(false);const[copiedEmbed,setCopiedEmbed]=useState(false);const[embedHeight,setEmbedHeight]=useState('700');const[showRawHTML,setShowRawHTML]=useState(false);
  const setC=(k,v)=>setAC(p=>({...p,[k]:v}));const setL=(k,v)=>setAL(p=>({...p,[k]:v}));const setF=(k,v)=>setAF(p=>({...p,[k]:v}));
  const html=useMemo(()=>genAgendaHTML(sessions,speakers,event,aC,aL,aF,sTypes,tags),[sessions,speakers,event,aC,aL,aF,sTypes,tags]);
  const copyCode=()=>{navigator.clipboard?.writeText(html);setCopied(true);setTimeout(()=>setCopied(false),2000)};
  const ap=k=>{const p=COLOR_PRESETS[k];if(p)setAC(prev=>({...prev,...p}))};

  // Build the live embed URL from the current domain + account ID
  const baseUrl=typeof window!=='undefined'?window.location.origin:'https://your-app.vercel.app';
  const embedUrl=`${baseUrl}/api/agenda/${curAcct?.id||'acct-demo'}`;
  const iframeCode=`<iframe id="eventide-agenda" src="${embedUrl}" style="width:100%;border:none;overflow:hidden;" scrolling="no" title="Event Agenda"></iframe>
<script>
(function(){var iframe=document.getElementById('eventide-agenda');window.addEventListener('message',function(e){if(e.data&&e.data.type==='eventide-resize'){iframe.style.height=e.data.height+'px'}});iframe.onload=function(){try{iframe.style.height=iframe.contentDocument.body.scrollHeight+'px'}catch(e){iframe.style.height='${embedHeight}px'}}})();
</script>`;
  const copyEmbed=()=>{navigator.clipboard?.writeText(iframeCode);setCopiedEmbed(true);setTimeout(()=>setCopiedEmbed(false),2000)};

  return <div><div className="ph"><div><div className="pt">Agenda Builder</div><div className="ps">Customize and export</div></div><button className="btn btn-p" onClick={doSave}>{I.save} Save All</button></div>
    <div className="ab-grid">
      <div className="ab-side">
        <div className="tabs" style={{marginBottom:12,width:'100%'}}>{[['colors','Colors'],['layout','Layout'],['features','Features']].map(([k,l])=><div key={k} className={`tab${panel===k?' act':''}`} onClick={()=>setPanel(k)} style={{flex:1,justifyContent:'center'}}>{l}</div>)}</div>
        {panel==='colors'&&<div className="card" style={{maxHeight:'calc(100vh - 180px)',overflowY:'auto'}}>
          <div style={{fontSize:12,fontWeight:600,color:'var(--t3)',marginBottom:8}}>Presets</div>
          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr 1fr',gap:5,marginBottom:12}}>{Object.entries(COLOR_PRESETS).map(([k,v])=><div key={k} onClick={()=>ap(k)} style={{padding:'6px 8px',borderRadius:'var(--rs)',cursor:'pointer',background:'var(--s2)',border:'1px solid var(--b1)'}}><div style={{display:'flex',gap:3,marginBottom:2}}><div style={{width:7,height:7,borderRadius:2,background:v.accent}}/><div style={{width:7,height:7,borderRadius:2,background:v.bg}}/><div style={{width:7,height:7,borderRadius:2,background:v.surface}}/></div><div style={{fontSize:12,fontWeight:600,textTransform:'capitalize'}}>{k}</div></div>)}</div>
          <div style={{fontSize:12,fontWeight:600,color:'var(--t3)',marginBottom:6}}>Custom</div>
          <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:10,padding:'8px 10px',background:'var(--s2)',borderRadius:'var(--rs)'}}><label style={{fontSize:12,fontWeight:600,color:'var(--t2)',flex:1}}>Transparent Background</label><div style={{width:36,height:20,borderRadius:10,background:aC.transparentBg?'var(--acc)':'var(--s3)',cursor:'pointer',position:'relative',transition:'background .2s'}} onClick={()=>setC('transparentBg',!aC.transparentBg)}><div style={{width:16,height:16,borderRadius:8,background:'#fff',position:'absolute',top:2,left:aC.transparentBg?18:2,transition:'left .2s'}}/></div></div>
          {[['bg','Background'],['surface','Surface'],['surface2','Detail BG'],['border','Border'],['text','Text'],['textDim','Muted'],['accent','Accent 1'],['accent2','Accent 2']].map(([k,l])=><div key={k} style={{display:'flex',alignItems:'center',gap:6,marginBottom:5,...(k==='bg'&&aC.transparentBg?{opacity:.4,pointerEvents:'none'}:{})}}><input type="color" value={aC[k]} onChange={e=>setC(k,e.target.value)} style={{width:22,height:22,border:'none',borderRadius:4,cursor:'pointer',flexShrink:0}}/><span style={{fontSize:12,color:'var(--t2)',width:72,flexShrink:0}}>{l}</span><input className="fi" value={aC[k]} onChange={e=>setC(k,e.target.value)} style={{padding:'3px 6px',fontSize:12}}/></div>)}
          <div className="fg" style={{marginTop:8}}><label className="fl">Body Font</label><select className="fsel" value={aC.fontBody} onChange={e=>setC('fontBody',e.target.value)}>{FO.map(f=><option key={f.v} value={f.v}>{f.l}</option>)}</select></div>
          <div className="fg"><label className="fl">Display Font</label><select className="fsel" value={aC.fontDisplay} onChange={e=>setC('fontDisplay',e.target.value)}>{DFO.map(f=><option key={f.v} value={f.v}>{f.l}</option>)}</select></div>
        </div>}
        {panel==='layout'&&<div className="card" style={{maxHeight:'calc(100vh - 180px)',overflowY:'auto'}}>
          <div className="fg"><label className="fl">Mode</label><div style={{display:'flex',gap:5}}>{[['linear','Timeline'],['concurrent','Concurrent'],['rooms','By room']].map(([k,l])=><button key={k} className={`btn btn-sm ${aL.layoutMode===k?'btn-p':'btn-s'}`} onClick={()=>setL('layoutMode',k)} style={{flex:1}}>{l}</button>)}</div></div>
          {aL.layoutMode==='concurrent'&&<div className="fg"><label className="fl">Max Columns</label><select className="fsel" value={aL.maxColumns} onChange={e=>setL('maxColumns',parseInt(e.target.value))}><option value={2}>2</option><option value={3}>3</option><option value={4}>4</option></select></div>}
          <div className="fg"><label className="fl">Card Style</label><div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:4}}>{[['flat','Flat'],['glass','Glass'],['elevated','Elevated'],['outlined','Outlined'],['minimal','Minimal']].map(([k,l])=><button key={k} className={`btn btn-sm ${aL.cardStyle===k?'btn-p':'btn-s'}`} onClick={()=>setL('cardStyle',k)}>{l}</button>)}</div></div>
          <div className="fg"><label className="fl">Corners</label><div style={{display:'flex',gap:4}}>{[['sharp','Sharp'],['soft','Soft'],['round','Round'],['pill','Pill']].map(([k,l])=><button key={k} className={`btn btn-sm ${aL.borderRadius===k?'btn-p':'btn-s'}`} onClick={()=>setL('borderRadius',k)} style={{flex:1}}>{l}</button>)}</div></div>
          <div className="fg"><label className="fl">Density</label><div style={{display:'flex',gap:4}}>{[['compact','Compact'],['normal','Normal'],['spacious','Spacious']].map(([k,l])=><button key={k} className={`btn btn-sm ${aL.density===k?'btn-p':'btn-s'}`} onClick={()=>setL('density',k)} style={{flex:1}}>{l}</button>)}</div></div>
          <div className="fg"><label className="fl">Header</label><select className="fsel" value={aL.headerAlign} onChange={e=>setL('headerAlign',e.target.value)}><option value="left">Left</option><option value="center">Center</option></select></div>
          <div className="fg"><label className="fl">Max Width</label><select className="fsel" value={aL.maxWidth} onChange={e=>setL('maxWidth',e.target.value)}><option value="700px">Narrow</option><option value="900px">Medium</option><option value="1100px">Wide</option><option value="100%">Full</option></select></div>
          <div className="fg"><label className="fl">Padding</label><select className="fsel" value={aL.padding} onChange={e=>setL('padding',e.target.value)}><option value="16px">Tight</option><option value="32px">Normal</option><option value="48px">Spacious</option><option value="64px">Extra</option></select></div>
        </div>}
        {panel==='features'&&<div className="card" style={{maxHeight:'calc(100vh - 180px)',overflowY:'auto'}}>
          <div style={{fontSize:12,fontWeight:600,color:'var(--t3)',marginBottom:4}}>Content</div>
          <Toggle val={aF.showHeader} onChange={v=>setF('showHeader',v)} label="Header"/><Toggle val={aF.showEventDesc} onChange={v=>setF('showEventDesc',v)} label="Event Desc"/><Toggle val={aF.showDateHeaders} onChange={v=>setF('showDateHeaders',v)} label="Dates"/><Toggle val={aF.showDescription} onChange={v=>setF('showDescription',v)} label="Session Desc"/><Toggle val={aF.showSpeakers} onChange={v=>setF('showSpeakers',v)} label="Speakers"/><Toggle val={aF.showType} onChange={v=>setF('showType',v)} label="Types"/><Toggle val={aF.showTrack} onChange={v=>setF('showTrack',v)} label="Tracks"/><Toggle val={aF.showRoom} onChange={v=>setF('showRoom',v)} label="Room"/><Toggle val={aF.accentBorder} onChange={v=>setF('accentBorder',v)} label="Accent Border"/><Toggle val={aF.showFooter} onChange={v=>setF('showFooter',v)} label="Footer"/>
          {aF.showFooter&&<div className="fg" style={{marginTop:4}}><input className="fi" value={aF.footerText} onChange={e=>setF('footerText',e.target.value)}/></div>}
          <div style={{fontSize:12,fontWeight:600,color:'var(--t3)',marginTop:8,marginBottom:4}}>Interactive</div>
          <Toggle val={aF.showSearch} onChange={v=>setF('showSearch',v)} label="Search"/><Toggle val={aF.showSort} onChange={v=>setF('showSort',v)} label="Sort"/><Toggle val={aF.showTagFilter} onChange={v=>setF('showTagFilter',v)} label="Tag Filters"/>
          <Toggle val={aF.enablePopouts} onChange={v=>setF('enablePopouts',v)} label="Click-to-expand"/><Toggle val={aF.enableSignups} onChange={v=>setF('enableSignups',v)} label="Sign-ups"/>
        </div>}
      </div>
      <div>
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:12,flexWrap:'wrap',gap:8}}><div className="tabs"><div className={`tab${tab==='preview'?' act':''}`} onClick={()=>setTab('preview')}>{I.eye} Preview</div><div className={`tab${tab==='embed'?' act':''}`} onClick={()=>setTab('embed')}>{I.code} Embed</div></div></div>

        {tab==='preview'&&<div className="af"><iframe srcDoc={html} title="Preview" style={{background:aC.bg}}/></div>}

        {tab==='embed'&&<div>
          {/* ── Live Embed (iframe URL) ── */}
          <div className="card" style={{marginBottom:16}}>
            <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:12}}>
              <div style={{width:8,height:8,borderRadius:'50%',background:'var(--ok)',flexShrink:0}}/>
              <div style={{fontSize:14,fontWeight:600}}>Live Embed</div>
              <span className="tag" style={{background:'var(--s2)',color:'var(--ok)'}}>Recommended</span>
            </div>
            <div style={{fontSize:12,color:'var(--t2)',lineHeight:1.6,marginBottom:14}}>
              Paste this code into any website, CMS, or HTML page. The agenda updates automatically whenever you make changes — no need to update the embed code.
            </div>

            <div className="fg"><label className="fl">Embed Height (px)</label>
              <div style={{display:'flex',gap:6}}>{['500','600','700','800','1000'].map(h=><button key={h} className={`btn btn-sm ${embedHeight===h?'btn-p':'btn-s'}`} onClick={()=>setEmbedHeight(h)}>{h}</button>)}</div>
            </div>

            <div style={{position:'relative'}}>
              <pre style={{fontSize:12,fontFamily:'var(--mono)',color:'var(--acc)',background:'var(--s2)',border:'1px solid var(--b1)',borderRadius:'var(--rs)',padding:'14px 16px',lineHeight:1.7,whiteSpace:'pre-wrap',wordBreak:'break-all',cursor:'pointer'}} onClick={copyEmbed}>{iframeCode}</pre>
              <button className="btn btn-p btn-sm" style={{position:'absolute',top:8,right:8}} onClick={copyEmbed}>{copiedEmbed?<>{I.check} Copied!</>:<>{I.copy} Copy Embed Code</>}</button>
            </div>

            <div style={{marginTop:12,padding:12,background:'var(--acc-soft)',border:'1px solid var(--acc-soft)',borderRadius:'var(--rs)'}}>
              <div style={{fontSize:11,color:'var(--t2)',lineHeight:1.6}}>
                <strong style={{color:'var(--acc)'}}>How it works:</strong> This iframe points to a live API endpoint that fetches the latest data from your database on every page load. Edit sessions, speakers, or agenda styling in Eventide, and changes appear everywhere the agenda is embedded — automatically.
              </div>
            </div>

            <div style={{marginTop:12,fontSize:11,color:'var(--t3)'}}>
              <div><strong>Direct link:</strong> <a href={embedUrl} target="_blank" rel="noopener noreferrer" style={{color:'var(--acc)',textDecoration:'none'}}>{embedUrl}</a></div>
            </div>
          </div>

          {/* ── Raw HTML Export ── */}
          <div className="card">
            <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:8,cursor:'pointer'}} onClick={()=>setShowRawHTML(!showRawHTML)}>
              <div style={{display:'flex',alignItems:'center',gap:8}}>
                <div style={{fontSize:13,fontWeight:600}}>Static HTML Export</div>
                <span style={{fontSize:12,color:'var(--t3)'}}>(one-time snapshot)</span>
              </div>
              <span style={{fontSize:12,color:'var(--t3)',transition:'transform .2s',transform:showRawHTML?'rotate(90deg)':'rotate(0)'}}>▶</span>
            </div>
            {showRawHTML&&<>
              <div style={{fontSize:11,color:'var(--t3)',marginBottom:10,lineHeight:1.5}}>
                This is a static copy of your current agenda HTML. Unlike the live embed above, this won’t auto-update when you make changes — you’d need to re-copy it.
              </div>
              <div style={{display:'flex',justifyContent:'flex-end',marginBottom:8}}><button className="btn btn-s btn-sm" onClick={copyCode}>{copied?<>{I.check} Copied</>:<>{I.copy} Copy HTML</>}</button></div>
              <div style={{background:'var(--s2)',border:'1px solid var(--b1)',borderRadius:'var(--rs)',padding:16,maxHeight:400,overflow:'auto'}}><pre style={{fontSize:12,fontFamily:'var(--mono)',color:'var(--t2)',whiteSpace:'pre-wrap',wordBreak:'break-all',lineHeight:1.5}}>{html}</pre></div>
            </>}
          </div>
        </div>}
      </div>
    </div>
  </div>;
}

// ═══ LABELS ═══
function LabelsPage({sTypes,setSTypes,tags,setTags,ticketTypes,setTicketTypes,tracks,setTracks,doSave}){
  const[m,setM]=useState(null);
  const sT=t=>{setSTypes(p=>p.find(x=>x.value===t.value)?p.map(x=>x.value===t.value?t:x):[...p,t]);setM(null);doSave()};
  const dT=v=>{setSTypes(p=>p.filter(x=>x.value!==v));doSave()};
  const sTg=t=>{setTags(p=>p.find(x=>x.id===t.id)?p.map(x=>x.id===t.id?t:x):[...p,t]);setM(null);doSave()};
  const dTg=id=>{setTags(p=>p.filter(x=>x.id!==id));doSave()};
  const sTT=t=>{setTicketTypes(p=>p.find(x=>x.id===t.id)?p.map(x=>x.id===t.id?t:x):[...p,t]);setM(null);doSave()};
  const dTT=id=>{setTicketTypes(p=>p.filter(x=>x.id!==id));doSave()};
  const sTr=t=>{setTracks(p=>p.find(x=>x.id===t.id)?p.map(x=>x.id===t.id?t:x):[...p,t]);setM(null);doSave()};
  const dTr=id=>{setTracks(p=>p.filter(x=>x.id!==id));doSave()};
  return <div><div className="ph"><div><div className="pt">Labels & Tags</div><div className="ps">Organize sessions, tickets, and tracks</div></div></div>
    <div className="g2">
      <div><div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:10}}><span style={{fontSize:13,fontWeight:600}}>Session Types</span><button className="btn btn-p btn-sm" onClick={()=>setM({k:'type'})}>{I.plus} Add</button></div><div className="lc">{sTypes.map(t=><div key={t.value} className="li pc"><div style={{width:22,height:22,borderRadius:5,background:t.color,flexShrink:0}}/><div className="pi"><div className="pn">{t.label}</div><div className="pd">{t.value}</div></div><div className="pa"><button className="btn btn-g btn-sm" onClick={()=>setM({k:'type',i:t})}>{I.edit}</button><button className="btn btn-g btn-sm danger" aria-label="Delete" onClick={()=>dT(t.value)}>{I.trash}</button></div></div>)}</div></div>
      <div><div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:10}}><span style={{fontSize:13,fontWeight:600}}>Tags</span><button className="btn btn-p btn-sm" onClick={()=>setM({k:'tag'})}>{I.plus} Add</button></div><div className="lc">{tags.map(t=><div key={t.id} className="li pc"><div style={{width:22,height:22,borderRadius:5,background:t.color,flexShrink:0}}/><div className="pi"><div className="pn">{t.label}</div></div><div className="pa"><button className="btn btn-g btn-sm" onClick={()=>setM({k:'tag',i:t})}>{I.edit}</button><button className="btn btn-g btn-sm danger" aria-label="Delete" onClick={()=>dTg(t.id)}>{I.trash}</button></div></div>)}{tags.length===0&&<div style={{padding:24,textAlign:'center',color:'var(--t3)',fontSize:12}}>None</div>}</div></div>
    </div>
    <div className="g2" style={{marginTop:20}}>
      <div><div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:10}}><span style={{fontSize:13,fontWeight:600}}>Ticket Types</span><button className="btn btn-p btn-sm" onClick={()=>setM({k:'ticket'})}>{I.plus} Add</button></div><div className="lc">{(ticketTypes||[]).map(t=><div key={t.id} className="li pc"><div style={{width:22,height:22,borderRadius:5,background:t.color,flexShrink:0}}/><div className="pi"><div className="pn">{t.label}</div></div><div className="pa"><button className="btn btn-g btn-sm" onClick={()=>setM({k:'ticket',i:t})}>{I.edit}</button><button className="btn btn-g btn-sm danger" aria-label="Delete" onClick={()=>dTT(t.id)}>{I.trash}</button></div></div>)}{(!ticketTypes||ticketTypes.length===0)&&<div style={{padding:24,textAlign:'center',color:'var(--t3)',fontSize:12}}>None</div>}</div></div>
      <div><div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:10}}><span style={{fontSize:13,fontWeight:600}}>Tracks</span><button className="btn btn-p btn-sm" onClick={()=>setM({k:'track'})}>{I.plus} Add</button></div><div className="lc">{(tracks||[]).map(t=><div key={t.id} className="li pc"><div style={{width:22,height:22,borderRadius:5,background:t.color,flexShrink:0}}/><div className="pi"><div className="pn">{t.label}</div></div><div className="pa"><button className="btn btn-g btn-sm" onClick={()=>setM({k:'track',i:t})}>{I.edit}</button><button className="btn btn-g btn-sm danger" aria-label="Delete" onClick={()=>dTr(t.id)}>{I.trash}</button></div></div>)}{(!tracks||tracks.length===0)&&<div style={{padding:24,textAlign:'center',color:'var(--t3)',fontSize:12}}>None</div>}</div></div>
    </div>
    {m?.k==='type'&&<Modal title={m.i?'Edit Type':'Add Type'} onClose={()=>setM(null)}><TypeTagForm item={m.i} label="Type" onSave={sT} onClose={()=>setM(null)}/></Modal>}
    {m?.k==='tag'&&<Modal title={m.i?'Edit Tag':'Add Tag'} onClose={()=>setM(null)}><TypeTagForm item={m.i} label="Tag" onSave={sTg} onClose={()=>setM(null)}/></Modal>}
    {m?.k==='ticket'&&<Modal title={m.i?'Edit Ticket Type':'Add Ticket Type'} onClose={()=>setM(null)}><TypeTagForm item={m.i} label="Ticket Type" onSave={sTT} onClose={()=>setM(null)}/></Modal>}
    {m?.k==='track'&&<Modal title={m.i?'Edit Track':'Add Track'} onClose={()=>setM(null)}><TypeTagForm item={m.i} label="Track" onSave={sTr} onClose={()=>setM(null)}/></Modal>}
  </div>;
}

// ═══ USERS (per-account) ═══
function UsersPage({acct,setAcct,curUser,doSave,speakers}){
  const[m,setM]=useState(null);const isAdm=curUser.role==='admin'||curUser.role==='owner';
  const save=u=>{const existing=acct.users.find(x=>x.id===u.id);setAcct(a=>({...a,users:existing?a.users.map(x=>x.id===u.id?u:x):[...a.users,u]}));setM(null);doSave()};
  const del=id=>{if(id===curUser.id)return;setAcct(a=>({...a,users:a.users.filter(x=>x.id!==id)}));doSave()};
  const invite=()=>{setM({invite:true})};
  return <div><div className="ph"><div><div className="pt">Team Members</div><div className="ps">{acct.users.length} users on {acct.name}</div></div>{isAdm&&<button className="btn btn-p" onClick={invite}>{I.mail} Invite User</button>}</div>
    <div className="lc"><div className="lh"><span className="lht">Users</span></div>
      {acct.users.map(u=><div key={u.id} className="li pc">
        <div className="pav" style={{width:38,height:38,minWidth:38,background:'var(--s3)',color:'var(--t1)',fontSize:12}}>{u.name?.split(' ').map(w=>w[0]).join('').slice(0,2)}</div>
        <div className="pi"><div className="pn">{u.name} <RoleBadge role={u.role}/>{u.id===curUser.id&&<span style={{fontSize:12,color:'var(--t3)'}}>(you)</span>}{u.speakerId&&<span style={{fontSize:12,color:'var(--t3)',fontStyle:'italic'}}>linked</span>}</div><div className="pd">{u.email}</div></div>
        <div className="pa">{(isAdm||u.id===curUser.id)&&<button className="btn btn-g btn-sm" onClick={()=>setM(u)}>{I.edit}</button>}{isAdm&&u.id!==curUser.id&&<button className="btn btn-g btn-sm danger" aria-label="Delete" onClick={()=>del(u.id)}>{I.trash}</button>}</div>
      </div>)}
    </div>
    {m&&!m.invite&&<Modal title="Edit User" onClose={()=>setM(null)}><UserForm user={m} isOwner={isAdm} speakers={speakers} onSave={save} onClose={()=>setM(null)}/></Modal>}
    {m?.invite&&<Modal title="Invite User" onClose={()=>setM(null)}><UserForm isOwner={isAdm} speakers={speakers} onSave={save} onClose={()=>setM(null)}/></Modal>}
  </div>;
}

// ═══ PROFILE (self-edit) ═══
function ProfilePage({curUser,acct,setAcct,setCurUser,doSave}){
  const[f,setF]=useState({name:curUser.name,email:curUser.email});const[saved,setSaved]=useState(false);
  const[showPwModal,setShowPwModal]=useState(false);const[pw1,setPw1]=useState('');const[pw2,setPw2]=useState('');const[pwErr,setPwErr]=useState('');
  const set=(k,v)=>setF(p=>({...p,[k]:v}));
  const save=()=>{const updated={...curUser,name:f.name};
    setAcct(a=>({...a,users:a.users.map(u=>u.id===curUser.id?updated:u)}));setCurUser(updated);doSave();setSaved(true);setTimeout(()=>setSaved(false),2000)};
  const resetPw=async()=>{
    if(!pw1){setPwErr('Please enter a new password');return}
    if(pw1.length<6){setPwErr('Password must be at least 6 characters');return}
    if(pw1!==pw2){setPwErr('Passwords do not match');return}
    const{error}=await sb.auth.updateUser({password:pw1});if(error){setPwErr(error.message);return}
    setPw1('');setPw2('');setPwErr('');setShowPwModal(false);setSaved(true);setTimeout(()=>setSaved(false),2000);
  };
  return <div><div className="ph"><div><div className="pt">My Profile</div><div className="ps">Update your account details</div></div></div>
    <div className="card" style={{maxWidth:500}}>
      <div className="fg"><label className="fl">Name</label><input className="fi" value={f.name} onChange={e=>set('name',e.target.value)}/></div>
      <div className="fg"><label className="fl">Email</label><input className="fi" type="email" value={f.email} readOnly aria-describedby="email-note"/><div id="email-note" style={{fontSize:12,color:'var(--t3)',marginTop:4}}>Your email is how you sign in. Ask an admin to change it.</div></div>
      <div style={{fontSize:11,color:'var(--t3)',marginBottom:12}}>Role: <RoleBadge role={curUser.role}/></div>
      <div style={{display:'flex',gap:8}}>
        <button className="btn btn-p" onClick={save}>{saved?<>{I.check} Saved</>:<>{I.save} Update Profile</>}</button>
        <button className="btn btn-s" onClick={()=>{setShowPwModal(true);setPwErr('')}}>Reset Password</button>
      </div>
    </div>
    {showPwModal&&<Modal title="Reset Password" onClose={()=>setShowPwModal(false)}>
      {pwErr&&<div style={{background:'var(--err-bg)',border:'1px solid var(--err-bd)',color:'var(--err-fg)',borderRadius:'var(--rs)',padding:'8px 12px',fontSize:12,color:'var(--err)',marginBottom:12}}>{pwErr}</div>}
      <div className="fg"><label className="fl">New Password</label><input className="fi" type="password" value={pw1} onChange={e=>setPw1(e.target.value)} placeholder="Min 6 characters"/></div>
      <div className="fg"><label className="fl">Confirm New Password</label><input className="fi" type="password" value={pw2} onChange={e=>setPw2(e.target.value)} placeholder="Re-enter new password" onKeyDown={e=>e.key==='Enter'&&resetPw()}/></div>
      <div className="factions"><button className="btn btn-s" onClick={()=>setShowPwModal(false)}>Cancel</button><button className="btn btn-p" onClick={resetPw}>Update Password</button></div>
    </Modal>}
  </div>;
}

// ═══ OWNER: ACCOUNTS MANAGEMENT ═══
function OwnerAccountsPage({accountsList,setAccountsList,doSaveAccts}){
  const[m,setM]=useState(null);const[expanded,setExpanded]=useState(null);
  const addAcct=()=>{const id=`acct-${uid()}`;setAccountsList(p=>[...p,{id,name:'New Client',users:[{id:`u-${uid()}`,email:`admin-${id.slice(5)}@example.com`,name:'Client Admin',role:'admin'}]}]);doSaveAccts()};
  const delAcct=id=>{if(id==='acct-owner')return;setAccountsList(p=>p.filter(x=>x.id!==id));doSaveAccts()};
  const renameAcct=(id,name)=>{setAccountsList(p=>p.map(a=>a.id===id?{...a,name}:a));doSaveAccts()};
  const addUser=(acctId)=>{setM({acctId,invite:true})};
  const saveUser=(acctId,u)=>{setAccountsList(p=>p.map(a=>{if(a.id!==acctId)return a;const ex=a.users.find(x=>x.id===u.id);return{...a,users:ex?a.users.map(x=>x.id===u.id?u:x):[...a.users,u]}}));setM(null);doSaveAccts()};
  const delUser=(acctId,userId)=>{setAccountsList(p=>p.map(a=>a.id===acctId?{...a,users:a.users.filter(u=>u.id!==userId)}:a));doSaveAccts()};

  return <div><div className="ph"><div><div className="pt">Client Accounts</div><div className="ps">{accountsList.length} accounts</div></div><button className="btn btn-p" onClick={addAcct}>{I.plus} New Account</button></div>
    {accountsList.map(acct=><div key={acct.id} className="card" style={{marginBottom:12}}>
      <div style={{display:'flex',alignItems:'center',gap:12,marginBottom:expanded===acct.id?14:0}}>
        <div style={{width:36,height:36,borderRadius:8,background:'var(--acc)',display:'flex',alignItems:'center',justifyContent:'center',color:'var(--acc-fg)',fontWeight:600,fontSize:13,flexShrink:0}}>{acct.name[0]}</div>
        <div style={{flex:1}}>
          <div style={{fontWeight:600,fontSize:14}}>{acct.name}{acct.id==='acct-owner'&&<span className="tag" style={{marginLeft:8}}>Platform</span>}</div>
          <div style={{fontSize:11,color:'var(--t3)'}}>{acct.users.length} user{acct.users.length!==1?'s':''} · ID: {acct.id}</div>
        </div>
        <button className="btn btn-s btn-sm" onClick={()=>setExpanded(expanded===acct.id?null:acct.id)}>{expanded===acct.id?'Collapse':'Manage'}</button>
        {acct.id!=='acct-owner'&&<button className="btn btn-g btn-sm danger" aria-label="Delete" onClick={()=>delAcct(acct.id)}>{I.trash}</button>}
      </div>
      {expanded===acct.id&&<div>
        <div className="fg"><label className="fl">Account Name</label><input className="fi" value={acct.name} onChange={e=>renameAcct(acct.id,e.target.value)}/></div>
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:8}}><span style={{fontSize:12,fontWeight:600}}>Users</span><button className="btn btn-p btn-sm" onClick={()=>addUser(acct.id)}>{I.mail} Add User</button></div>
        <div className="lc">{acct.users.map(u=><div key={u.id} className="li pc">
          <div className="pav" style={{width:32,height:32,minWidth:32,background:'var(--s3)',fontSize:11}}>{u.name?.split(' ').map(w=>w[0]).join('').slice(0,2)}</div>
          <div className="pi"><div className="pn" style={{fontSize:12}}>{u.name} <RoleBadge role={u.role}/></div><div className="pd">{u.email}</div></div>
          <div style={{display:'flex',gap:3}}><button className="btn btn-g btn-sm" onClick={()=>setM({acctId:acct.id,user:u})}>{I.edit}</button><button className="btn btn-g btn-sm danger" aria-label="Delete" onClick={()=>delUser(acct.id,u.id)}>{I.trash}</button></div>
        </div>)}</div>
      </div>}
    </div>)}
    {m&&<Modal title={m.user?'Edit User':'Add User'} onClose={()=>setM(null)}><UserForm user={m.user||null} isOwner={true} onSave={u=>saveUser(m.acctId,u)} onClose={()=>setM(null)}/></Modal>}
  </div>;
}


// ═══ ATTENDEE PORTAL PAGES ═══
function AttendeeSchedulePage({sessions,speakers,sTypes,tags,event,curUser,attendees,setAttendees,doSave}){
  const myAtt=attendees.find(a=>a.email===curUser.email);
  const mySignups=myAtt?.signups||[];
  const mySessions=sessions.filter(s=>mySignups.includes(s.id)).sort((a,b)=>a.date===b.date?a.startTime.localeCompare(b.startTime):a.date.localeCompare(b.date));
  return <div><div className="ph"><div><div className="pt">My Schedule</div><div className="ps">{event.name||'Event'}{event.date?' · '+eventDates(event):''}</div></div></div>
    {mySessions.length===0?<div style={{textAlign:'center',padding:'60px 20px',color:'var(--t3)'}}><div className="empty-ico">{I.calendar}</div><div style={{fontSize:14,fontWeight:600,color:'var(--t2)',marginBottom:4}}>No sessions registered yet</div><div style={{fontSize:12}}>Browse sessions and sign up to build your personal schedule.</div></div>:
    <>{[...new Set(mySessions.map(s=>s.date))].map(d=><section key={d} style={{marginBottom:20}}><h2 className="tl-time">{d?new Date(d+'T12:00:00').toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'}):'Date to be announced'}</h2><div className="lc">{mySessions.filter(s=>s.date===d).map(s=>{const spks=s.speakers.map(id=>speakers.find(x=>x.id===id)).filter(Boolean);const tc=(sTypes||[]).find(x=>x.value===s.type)?.color||'var(--acc)';
      return <div key={s.id} className="li ms-row">
        <div className="ms-time"><span>{fmt12(s.startTime)}</span><span>{fmt12(s.endTime)}</span></div>
        <div style={{flex:1,minWidth:0}}><div style={{fontSize:13,fontWeight:600}}>{s.title}</div><div style={{fontSize:12,color:'var(--t2)',marginTop:2}}><STag type={s.type} types={sTypes}/> {s.room&&<span style={{whiteSpace:'nowrap'}}>· {s.room}</span>}</div>{spks.length>0&&<div style={{fontSize:12,color:'var(--t3)',marginTop:2}}>{spks.map(x=>x.name).join(', ')}</div>}</div>
        <button className="btn btn-g btn-sm danger ms-act" aria-label={'Remove '+s.title+' from my schedule'} onClick={()=>{const att=attendees.find(a=>a.email===curUser.email);if(att){setAttendees(p=>p.map(a=>a.id===att.id?{...a,signups:(a.signups||[]).filter(x=>x!==s.id)}:a));doSave()}}}>Remove</button>
      </div>})}</div></section>)}</>}
  </div>;
}
function AttendeeBrowsePage({sessions,speakers,sTypes,tags,curUser,attendees,setAttendees,doSave}){
  const[search,setSearch]=useState('');const[fT,setFT]=useState('all');
  const myAtt=attendees.find(a=>a.email===curUser.email);
  const mySignups=myAtt?.signups||[];
  const trackFilters=['all',...new Set(sessions.map(s=>s.track).filter(Boolean))];
  let fil=sessions.filter(s=>s.title.toLowerCase().includes(search.toLowerCase()));
  if(fT!=='all')fil=fil.filter(s=>s.track===fT);
  const sorted=[...fil].sort((a,b)=>a.date===b.date?a.startTime.localeCompare(b.startTime):a.date.localeCompare(b.date));
  const signup=(sid)=>{
    let att=attendees.find(a=>a.email===curUser.email);
    if(!att){att={id:`a-${uid()}`,name:curUser.name,email:curUser.email,phone:'',ticket:'General',checkedIn:false,signups:[sid]};setAttendees(p=>[...p,att])}
    else{setAttendees(p=>p.map(a=>a.id===att.id?{...a,signups:[...(a.signups||[]),sid]}:a))}
    doSave();
  };
  const unsignup=(sid)=>{const att=attendees.find(a=>a.email===curUser.email);if(att){setAttendees(p=>p.map(a=>a.id===att.id?{...a,signups:(a.signups||[]).filter(x=>x!==sid)}:a));doSave()}};
  return <div><div className="ph"><div><div className="pt">Browse Sessions</div><div className="ps">{sessions.length} sessions available</div></div><div className="sbar">{I.search}<input placeholder="Search sessions..." value={search} onChange={e=>setSearch(e.target.value)}/></div></div>
    <div style={{display:'flex',gap:5,marginBottom:14,flexWrap:'wrap'}}>{trackFilters.map(t=><button key={t} className={`btn btn-sm ${fT===t?'btn-p':'btn-s'}`} onClick={()=>setFT(t)}>{t==='all'?'All Tracks':t}</button>)}</div>
    {sorted.map(s=>{const spks=s.speakers.map(id=>speakers.find(x=>x.id===id)).filter(Boolean);const tc=(sTypes||[]).find(x=>x.value===s.type)?.color||'var(--acc)';const isSignedUp=mySignups.includes(s.id);
      return <div key={s.id} className="card" style={{marginBottom:8,padding:0,overflow:'hidden',display:'flex'}}><div style={{padding:'12px 16px',flex:1,display:'flex',alignItems:'center',gap:12,flexWrap:'wrap'}}>
        <div style={{minWidth:60,flexShrink:0}}><div style={{fontSize:13,fontWeight:600}}>{fmt12(s.startTime)}</div><div style={{fontSize:12,color:'var(--t3)'}}>{fmt12(s.endTime)}</div></div>
        <div style={{flex:1,minWidth:160}}><div style={{display:'flex',alignItems:'center',gap:5,flexWrap:'wrap',marginBottom:2}}><STag type={s.type} types={sTypes}/>{s.track&&<span style={{fontSize:12,color:'var(--t3)',fontWeight:600}}>{s.track}</span>}{s.room&&<span style={{fontSize:12,color:'var(--t3)'}}>· {s.room}</span>}</div><div style={{fontSize:13,fontWeight:600}}>{s.title}</div>{s.description&&<div style={{fontSize:11,color:'var(--t2)',marginTop:2}}>{s.description}</div>}{spks.length>0&&<div style={{display:'flex',gap:5,marginTop:4,flexWrap:'wrap'}}>{spks.map(sp=><div key={sp.id} style={{display:'flex',alignItems:'center',gap:4}}><Initials name={sp.name} color={sp.color} photo={sp.photo} size={20}/><span style={{fontSize:12}}>{sp.name}</span></div>)}</div>}</div>
        {(()=>{const regCount=attendees.filter(a=>(a.signups||[]).includes(s.id)).length;const isFull=s.capacity>0&&regCount>=s.capacity;return <div style={{display:'flex',flexDirection:'column',alignItems:'flex-end',gap:3,flexShrink:0}}>{s.capacity>0&&<span style={{fontSize:12,color:isFull?'var(--err)':'var(--t3)'}}>{regCount}/{s.capacity}</span>}<button className={`btn btn-sm ${isSignedUp?'btn-s':isFull?'btn-s':'btn-p'}`} onClick={()=>isSignedUp?unsignup(s.id):(!isFull&&signup(s.id))} disabled={!isSignedUp&&isFull}>{isSignedUp?<>{I.check} Registered</>:isFull?'Full':'Sign Up'}</button></div>})()}
      </div></div>})}
    {sorted.length===0&&<div style={{textAlign:'center',padding:60,color:'var(--t3)'}}>No sessions match your search</div>}
  </div>;
}
function AttendeeProfilePage({curUser,acct,setAcct,setCurUser,doSave}){
  const[f,setF]=useState({name:curUser.name,email:curUser.email,phone:curUser.phone||''});const[saved,setSaved]=useState(false);
  const[showPwModal,setShowPwModal]=useState(false);const[pw1,setPw1]=useState('');const[pw2,setPw2]=useState('');const[pwErr,setPwErr]=useState('');
  const set=(k,v)=>setF(p=>({...p,[k]:v}));
  const save=()=>{const updated={...curUser,name:f.name,phone:f.phone};
    setAcct(a=>({...a,users:a.users.map(u=>u.id===curUser.id?updated:u)}));setCurUser(updated);doSave();setSaved(true);setTimeout(()=>setSaved(false),2000)};
  const resetPw=async()=>{
    if(!pw1){setPwErr('Please enter a new password');return}
    if(pw1.length<6){setPwErr('Password must be at least 6 characters');return}
    if(pw1!==pw2){setPwErr('Passwords do not match');return}
    const{error}=await sb.auth.updateUser({password:pw1});if(error){setPwErr(error.message);return}
    setPw1('');setPw2('');setPwErr('');setShowPwModal(false);setSaved(true);setTimeout(()=>setSaved(false),2000);
  };
  return <div><div className="ph"><div><div className="pt">My Profile</div></div></div>
    <div className="card" style={{maxWidth:500}}>
      <div className="fg"><label className="fl">Name</label><input className="fi" value={f.name} onChange={e=>set('name',e.target.value)}/></div>
      <div className="fg"><label className="fl">Email</label><input className="fi" type="email" value={f.email} readOnly aria-describedby="email-note"/><div id="email-note" style={{fontSize:12,color:'var(--t3)',marginTop:4}}>Your email is how you sign in. Ask an admin to change it.</div></div>
      <div className="fg"><label className="fl">Phone</label><input className="fi" type="tel" value={f.phone} onChange={e=>set('phone',e.target.value)} placeholder="+1 (555) 000-0000"/></div>
      <div style={{display:'flex',gap:8}}>
        <button className="btn btn-p" onClick={save}>{saved?<>{I.check} Saved</>:'Update Profile'}</button>
        <button className="btn btn-s" onClick={()=>{setShowPwModal(true);setPwErr('')}}>Reset Password</button>
      </div>
    </div>
    {showPwModal&&<Modal title="Reset Password" onClose={()=>setShowPwModal(false)}>
      {pwErr&&<div style={{background:'var(--err-bg)',border:'1px solid var(--err-bd)',color:'var(--err-fg)',borderRadius:'var(--rs)',padding:'8px 12px',fontSize:12,color:'var(--err)',marginBottom:12}}>{pwErr}</div>}
      <div className="fg"><label className="fl">New Password</label><input className="fi" type="password" value={pw1} onChange={e=>setPw1(e.target.value)} placeholder="Min 6 characters"/></div>
      <div className="fg"><label className="fl">Confirm New Password</label><input className="fi" type="password" value={pw2} onChange={e=>setPw2(e.target.value)} placeholder="Re-enter new password" onKeyDown={e=>e.key==='Enter'&&resetPw()}/></div>
      <div className="factions"><button className="btn btn-s" onClick={()=>setShowPwModal(false)}>Cancel</button><button className="btn btn-p" onClick={resetPw}>Update Password</button></div>
    </Modal>}
  </div>;
}

// ═══ INTEGRATIONS ═══
function IntegrationsPage(){
  const[configuring,setConfiguring]=useState(null);
  const[configs,setConfigs]=useState({});
  const setConfig=(name,key,val)=>setConfigs(p=>({...p,[name]:{...(p[name]||{}),enabled:true,[key]:val}}));
  const integrations=[
    {name:'Salesforce',desc:'Sync attendees, contacts, and event data with Salesforce CRM. Map fields, automate lead capture, and track engagement.',icon:'SF',color:'#00A1E0',fields:['Instance URL','Client ID','Client Secret','Redirect URI']},
    {name:'Blackthorn Events',desc:'Connect with Blackthorn for payment processing, registration management, and Salesforce-native event workflows.',icon:'BT',color:'#1B2559',fields:['Org ID','API Token','Webhook URL']},
    {name:'Zapier',desc:'Connect Eventide to 5,000+ apps. Automate registrations, notifications, CRM updates, and more.',icon:'Z',color:'#FF4A00',fields:['Webhook URL','API Key']},
    {name:'Slack',desc:'Send event notifications, speaker updates, and schedule changes directly to Slack channels.',icon:'SL',color:'#4A154B',fields:['Workspace URL','Bot Token','Default Channel']},
    {name:'HubSpot',desc:'Sync attendee data with HubSpot CRM. Track event engagement and automate follow-up workflows.',icon:'HS',color:'#FF7A59',fields:['API Key','Portal ID','Pipeline ID']},
    {name:'Stripe',desc:'Accept payments for tickets, workshops, and VIP packages with Stripe payment processing.',icon:'S',color:'#635BFF',fields:['Publishable Key','Secret Key','Webhook Secret']},
    {name:'Google Calendar',desc:'Push session schedules to Google Calendar. Let attendees add sessions to their personal calendars.',icon:'G',color:'#4285F4',fields:['Client ID','Client Secret','Calendar ID']},
    {name:'Mailchimp',desc:'Sync attendee lists and automate email campaigns for pre-event, during, and post-event communications.',icon:'MC',color:'#FFE01B',fields:['API Key','Server Prefix','Audience ID']},
    {name:'Mobile App',desc:'Native mobile companion app with live schedule, push notifications, networking, and QR check-in. Share the registration link with attendees.',icon:'APP',color:'#00BE99',fields:['App Bundle ID','Push Notification Key','Deep Link Domain']},
    {name:'REST API',desc:'Full REST API access for custom integrations. Build your own connections to any system.',icon:'{}',color:'#00BE99',fields:['API Endpoint','API Key','Webhook Secret']},
  ];
  const isConnected=(name)=>configs[name]?.enabled;
  return <div><div className="ph"><div><div className="pt">Integrations</div><div className="ps">Connect Eventide with your existing tools and workflows</div></div></div>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(340px,1fr))',gap:14}}>
      {integrations.map(ig=><div key={ig.name} style={{background:'var(--s1)',border:`1px solid ${isConnected(ig.name)?'var(--b2)':'var(--b1)'}`,borderRadius:'var(--rl)',padding:20,display:'flex',gap:14,alignItems:'flex-start',transition:'all .15s'}}>
        <div style={{width:44,height:44,borderRadius:10,background:ig.color,display:'flex',alignItems:'center',justifyContent:'center',fontSize:17,fontWeight:600,color:'#fff',flexShrink:0}} aria-hidden="true">{ig.name.slice(0,1)}</div>
        <div style={{flex:1,minWidth:0}}>
          <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:4}}>
            <span style={{fontSize:14,fontWeight:600}}>{ig.name}</span>
            <span className="tag" style={{background:isConnected(ig.name)?'var(--acc-soft)':'var(--s2)',color:isConnected(ig.name)?'var(--acc)':'var(--t3)',fontSize:12}}>{isConnected(ig.name)?'Connected':'Not Connected'}</span>
          </div>
          <div style={{fontSize:11,color:'var(--t2)',lineHeight:1.5}}>{ig.desc}</div>
          <button className={`btn btn-sm ${isConnected(ig.name)?'btn-s':'btn-p'}`} style={{marginTop:8}} onClick={()=>setConfiguring(ig)}>{isConnected(ig.name)?'Edit Settings':'Connect'}</button>
        </div>
      </div>)}
    </div>
    <div className="card" style={{marginTop:20,background:'var(--acc-soft)',borderColor:'var(--acc-soft)'}}>
      <div style={{display:'flex',gap:14,alignItems:'flex-start'}}>
        <div style={{display:'flex',color:'var(--t2)'}}>{I.settings}</div>
        <div><div style={{fontSize:13,fontWeight:600,marginBottom:4}}>Integration data sync</div>
        <div style={{fontSize:12,color:'var(--t2)',lineHeight:1.6}}>When attendees register via the public agenda, their data automatically syncs with all connected integrations. All data is encrypted at rest and in transit using AES-256. Contact us for enterprise SSO and advanced security.</div></div>
      </div>
    </div>
    {configuring&&<Modal title={`Configure ${configuring.name}`} onClose={()=>setConfiguring(null)}>
      {configuring.fields.map(field=><div key={field} className="fg"><label className="fl">{field}</label><input className="fi" type={field.toLowerCase().includes('secret')||field.toLowerCase().includes('key')||field.toLowerCase().includes('token')?'password':'text'} value={configs[configuring.name]?.[field]||''} onChange={e=>setConfig(configuring.name,field,e.target.value)} placeholder={`Enter ${field.toLowerCase()}`}/></div>)}
      <div style={{padding:12,background:'var(--s2)',borderRadius:'var(--rs)',marginBottom:14}}><div style={{fontSize:12,fontWeight:600,color:'var(--t3)',marginBottom:4}}>Data Sync Options</div>
        <Toggle val={configs[configuring.name]?.syncAttendees!==false} onChange={v=>setConfig(configuring.name,'syncAttendees',v)} label="Sync attendee registrations"/>
        <Toggle val={configs[configuring.name]?.syncSessions!==false} onChange={v=>setConfig(configuring.name,'syncSessions',v)} label="Sync session data"/>
        <Toggle val={configs[configuring.name]?.realtime!==false} onChange={v=>setConfig(configuring.name,'realtime',v)} label="Real-time sync (webhooks)"/>
      </div>
      <div className="factions">
        {isConnected(configuring.name)&&<button className="btn btn-d btn-sm" onClick={()=>{setConfigs(p=>{const n={...p};delete n[configuring.name];return n});setConfiguring(null)}}>Disconnect</button>}
        <button className="btn btn-s" onClick={()=>setConfiguring(null)}>Cancel</button>
        <button className="btn btn-p" onClick={()=>{setConfig(configuring.name,'enabled',true);setConfiguring(null)}}>Save & Connect</button>
      </div>
    </Modal>}
  </div>;
}

// ═══ SETTINGS ═══
function SettingsPage({event,setEvent,doSave}){
  const[f,setF]=useState(event);const set=(k,v)=>setF(p=>({...p,[k]:v}));
  return <div><div className="ph"><div><div className="pt">Event Settings</div></div></div>
    <div className="card" style={{maxWidth:560}}>
      <div className="fg"><label className="fl">Name</label><input className="fi" value={f.name} onChange={e=>set('name',e.target.value)}/></div>
      <div className="frow"><div className="fg"><label className="fl">Start</label><input className="fi" type="date" value={f.date} onChange={e=>set('date',e.target.value)}/></div><div className="fg"><label className="fl">End</label><input className="fi" type="date" value={f.endDate} onChange={e=>set('endDate',e.target.value)}/></div></div>
      <div className="fg"><label className="fl">Location</label><input className="fi" value={f.location} onChange={e=>set('location',e.target.value)}/></div>
      <div className="fg"><label className="fl">Description</label><textarea className="fta" value={f.description} onChange={e=>set('description',e.target.value)}/></div>
      <div className="factions"><button className="btn btn-p" onClick={()=>{setEvent(f);doSave()}}>{I.save} Save</button></div>
    </div>
  </div>;
}

// ═══ SPEAKER: MY SESSIONS (edit only their linked sessions) ═══
function SpeakerSessionsPage({sessions,speakers,setSessions,sTypes,tags,doSave,curUser,attendees,documents,setDocuments}){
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
          <div style={{padding:'12px 16px',flex:1}}>
            <div style={{display:'flex',alignItems:'center',gap:12,flexWrap:'wrap'}}>
              <div style={{minWidth:55,flexShrink:0}}><div style={{fontSize:13,fontWeight:600}}>{fmt12(s.startTime)}</div><div style={{fontSize:12,color:'var(--t3)'}}>{fmt12(s.endTime)}</div></div>
              <div style={{flex:1,minWidth:160}}><div style={{fontSize:13,fontWeight:600}}>{s.title}</div><div style={{display:'flex',alignItems:'center',gap:6,marginTop:2}}><STag type={s.type} types={sTypes}/>{s.track&&<span style={{fontSize:12,color:'var(--t3)'}}>{s.track}</span>}{s.room&&<span style={{fontSize:12,color:'var(--t3)'}}>· {s.room}</span>}</div></div>
              <div style={{display:'flex',gap:4,flexShrink:0}}>
                <button className="btn btn-s btn-sm" onClick={()=>setShowReg(showReg===s.id?null:s.id)}>{regs.length} registered</button>
                <button className="btn btn-p btn-sm" onClick={()=>setModal(s)}>{I.edit} Edit</button>
              </div>
            </div>
            {showReg===s.id&&<div style={{marginTop:10,paddingTop:10,borderTop:'1px solid var(--b1)'}}>
              {regs.length===0?<div style={{fontSize:12,color:'var(--t3)'}}>No one registered yet</div>:
              regs.map(a=><div key={a.id} style={{display:'flex',alignItems:'center',gap:8,padding:'4px 0',fontSize:12}}><div className="pav" style={{width:24,height:24,minWidth:24,background:'var(--s3)',fontSize:12}}>{a.name?.split(' ').map(w=>w[0]).join('').slice(0,2)}</div><span>{a.name}</span><span style={{color:'var(--t3)'}}>{a.email}</span></div>)}
            </div>}
          </div>
        </div>
      </div>})}
    {modal&&<Modal title="Edit Session" onClose={()=>setModal(null)} wide><SessionForm session={modal} speakers={speakers} sTypes={sTypes} tags={tags} onSave={save} onClose={()=>setModal(null)} documents={documents} setDocuments={setDocuments} doSave={doSave}/></Modal>}
  </div>;
}


// ═══ ACTIVITY FEED ═══
function AnnouncementsPage({announcements,setAnnouncements,doSave,curUser,isAdmin}){
  const[modal,setModal]=useState(null);const[title,setTitle]=useState('');const[body,setBody]=useState('');const[editId,setEditId]=useState(null);
  const save=()=>{if(!title)return;if(editId){setAnnouncements(p=>p.map(a=>a.id===editId?{...a,title,body}:a));setEditId(null)}else{setAnnouncements(p=>[{id:'ann-'+uid(),title,body,author:curUser.name,createdAt:new Date().toISOString(),pinned:false},...p])}setTitle('');setBody('');setModal(null);doSave()};
  const del=id=>{setAnnouncements(p=>p.filter(x=>x.id!==id));doSave()};
  const pin=id=>{setAnnouncements(p=>p.map(x=>x.id===id?{...x,pinned:!x.pinned}:x));doSave()};
  const edit=a=>{setTitle(a.title);setBody(a.body||'');setEditId(a.id);setModal(true)};
  const fmtD=d=>{try{const dt=new Date(d),now=new Date(),diff=now-dt;if(diff<3600000)return Math.max(1,Math.floor(diff/60000))+'m ago';if(diff<86400000)return Math.floor(diff/3600000)+'h ago';return dt.toLocaleDateString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}catch(e){return''}};
  const sorted=[...announcements.filter(a=>a.pinned),...announcements.filter(a=>!a.pinned)];
  return <div><div className="ph"><div><div className="pt">Activity Feed</div><div className="ps">{announcements.length} update{announcements.length!==1?'s':''}</div></div>{isAdmin&&<button className="btn btn-p" onClick={()=>{setEditId(null);setTitle('');setBody('');setModal(true)}}>{I.plus} Post Update</button>}</div>
    {sorted.length===0&&<div style={{textAlign:'center',padding:60,color:'var(--t3)'}}><div className="empty-ico">{I.megaphone}</div><div style={{fontSize:14}}>No announcements yet</div></div>}
    {sorted.map(a=><div key={a.id} className="card" style={{marginBottom:10,borderLeft:a.pinned?'3px solid var(--acc)':'3px solid transparent'}}>
      <div style={{display:'flex',alignItems:'flex-start',gap:12}}>
        <div style={{width:36,height:36,borderRadius:10,background:a.pinned?'var(--acc-soft)':'var(--s2)',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0,color:'var(--t2)'}}>{a.pinned?I.pin:I.megaphone}</div>
        <div style={{flex:1,minWidth:0}}>
          <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:4}}><span style={{fontFamily:'var(--fontD)',fontSize:15,fontWeight:600}}>{a.title}</span>{a.pinned&&<span className="tag" style={{background:'var(--acc-soft)',color:'var(--acc)',fontSize:12}}>Pinned</span>}</div>
          {a.body&&<div style={{fontSize:13,color:'var(--t2)',lineHeight:1.6,whiteSpace:'pre-wrap'}}>{a.body}</div>}
          <div style={{display:'flex',alignItems:'center',gap:8,marginTop:8,fontSize:11,color:'var(--t3)'}}><span>{a.author}</span><span>·</span><span>{fmtD(a.createdAt)}</span></div>
        </div>
        {isAdmin&&<div style={{display:'flex',gap:3,flexShrink:0}}><button className="btn btn-g btn-sm" onClick={()=>edit(a)}>{I.edit}</button><button className="btn btn-g btn-sm" aria-pressed={!!a.pinned} aria-label={a.pinned?'Unpin':'Pin to top'} title={a.pinned?'Unpin':'Pin to top'} style={a.pinned?{color:'var(--t1)'}:undefined} onClick={()=>pin(a.id)}>{I.pin}</button><button className="btn btn-g btn-sm danger" aria-label="Delete" onClick={()=>del(a.id)}>{I.trash}</button></div>}
      </div>
    </div>)}
    {modal&&<Modal title={editId?'Edit Announcement':'Post Announcement'} onClose={()=>{setModal(null);setEditId(null);setTitle('');setBody('')}}>
      <div className="fg"><label className="fl">Title *</label><input className="fi" value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. Schedule Update"/></div>
      <div className="fg"><label className="fl">Message</label><textarea className="fta" value={body} onChange={e=>setBody(e.target.value)} placeholder="Share details, updates, or reminders..." style={{minHeight:100}}/></div>
      <div className="factions"><button className="btn btn-s" onClick={()=>{setModal(null);setEditId(null)}}>Cancel</button><button className="btn btn-p" onClick={save}>{editId?'Update':'Post'}</button></div>
    </Modal>}
  </div>;
}

// ═══ DOCUMENTS ═══
function DocumentsPage({documents,setDocuments,sessions,doSave,curUser,isAdmin}){
  const[modal,setModal]=useState(null);const[preview,setPreview]=useState(null);
  const[name,setName]=useState('');const[url,setUrl]=useState('');const[type,setType]=useState('pdf');
  const[fileData,setFileData]=useState(null);const fileRef=useRef();
  const handleFile=e=>{const f=e.target.files?.[0];if(!f)return;if(!name)setName(f.name.replace(/\.[^.]+$/,''));const ext=f.name.split('.').pop().toLowerCase();setType({pdf:'pdf',doc:'doc',docx:'doc',xls:'xls',xlsx:'xls',ppt:'ppt',pptx:'ppt',png:'img',jpg:'img',jpeg:'img',gif:'img',zip:'zip'}[ext]||'link');const r=new FileReader();r.onload=ev=>setFileData({name:f.name,data:ev.target.result,size:f.size,mime:f.type});r.readAsDataURL(f)};
  const save=()=>{if(!name)return;const d={id:'doc-'+uid(),name,url:fileData?.data||url||'#',type,size:fileData?.size||0,uploadedBy:curUser.name,createdAt:new Date().toISOString(),sessionId:null,fileName:fileData?.name,mime:fileData?.mime};setDocuments(p=>[...p,d]);setName('');setUrl('');setType('pdf');setFileData(null);setModal(null);doSave()};
  const del=id=>{setDocuments(p=>p.filter(x=>x.id!==id));doSave()};
  const download=d=>{const a=document.createElement('a');a.href=d.url;a.download=d.fileName||d.name;if(d.url.startsWith('data:'))a.click();else{a.target='_blank';a.rel='noopener';a.click()}};
  const ico=t=>t==='link'?I.link:I.file;
  const fmtSz=s=>{if(!s)return'';if(s<1048576)return Math.round(s/1024)+'KB';return(s/1048576).toFixed(1)+'MB'};
  const canPrev=d=>d.url&&d.url!=='#'&&(d.type==='img'||d.mime?.startsWith('image')||d.type==='pdf');
  return <div><div className="ph"><div><div className="pt">Documents</div><div className="ps">{documents.length} file{documents.length!==1?'s':''}</div></div>
    {isAdmin&&<button className="btn btn-p" onClick={()=>setModal(true)}>{I.plus} Add Document</button>}</div>
    {documents.length>0&&<div className="lc">{documents.map(d=><div key={d.id} className="li pc">
      <div style={{width:40,height:40,borderRadius:10,background:'var(--s2)',display:'flex',alignItems:'center',justifyContent:'center',color:'var(--t2)',flexShrink:0}}>{ico(d.type)}</div>
      <div className="pi"><div className="pn">{d.name}</div><div className="pd">{d.type.toUpperCase()}{d.size?' · '+fmtSz(d.size):''} · {d.uploadedBy}</div></div>
      <div style={{display:'flex',gap:4}}>
        {canPrev(d)&&<button className="btn btn-s btn-sm" onClick={()=>setPreview(d)}>{I.eye} View</button>}
        <button className="btn btn-s btn-sm" onClick={()=>download(d)}>↓ Download</button>
        {isAdmin&&<button className="btn btn-g btn-sm danger" aria-label="Delete" onClick={()=>del(d.id)}>{I.trash}</button>}
      </div>
    </div>)}</div>}
    {documents.length===0&&<div className="card" style={{textAlign:'center',padding:'50px 20px'}}><div className="empty-ico">{I.folder}</div><div style={{fontSize:14,color:'var(--t2)',marginBottom:4}}>No documents uploaded yet</div><div style={{fontSize:12,color:'var(--t3)'}}>Upload event maps, handouts, guides, and more.</div></div>}
    {modal&&<Modal title="Upload Document" onClose={()=>{setModal(null);setFileData(null);setName('');setUrl('')}}>
      <div onClick={()=>fileRef.current?.click()} style={{border:'2px dashed var(--b2)',borderRadius:'var(--rl)',padding:'28px 20px',textAlign:'center',cursor:'pointer',background:'var(--s2)',marginBottom:16,transition:'all .15s'}}>
        <input ref={fileRef} type="file" style={{display:'none'}} onChange={handleFile}/>
        {fileData?<div><div className="empty-ico" style={{marginBottom:6,color:'var(--ok)'}}>{I.check}</div><div style={{fontSize:13,fontWeight:600,color:'var(--t1)'}}>{fileData.name}</div><div style={{fontSize:11,color:'var(--t3)',marginTop:2}}>{fmtSz(fileData.size)} — click to change</div></div>:<div><div className="empty-ico" style={{marginBottom:6}}>{I.upload}</div><div style={{fontSize:13,color:'var(--t2)'}}>Click to upload a file</div><div style={{fontSize:12,color:'var(--t3)',marginTop:4}}>PDF, images, documents, spreadsheets</div></div>}
      </div>
      {!fileData&&<><div style={{textAlign:'center',fontSize:12,color:'var(--t3)',margin:'0 0 12px'}}>or link external URL</div><div className="fg"><input className="fi" value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://drive.google.com/..."/></div></>}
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

// ═══ APP ═══
export default function App(){
  const[curUser,setCurUser]=useState(null);const[curAcct,setCurAcct]=useState(null);
  const[accountsList,setAccountsList]=useState([]);const[dataLoading,setDataLoading]=useState(false);const[loadError,setLoadError]=useState(false);const loadErrorRef=useRef(false);const versionRef=useRef(null);const[saveError,setSaveError]=useState(null);
  const[loaded,setLoaded]=useState(false);const[toast,setToast]=useState('');const[page,setPage]=useState('dashboard');
  const[event,setEvent]=useState(EMPTY_EVENT);const[speakers,setSpeakers]=useState([]);
  const[sessions,setSessions]=useState([]);const[attendees,setAttendees]=useState([]);
  const[sTypes,setSTypes]=useState(DEFAULT_SESSION_TYPES);const[tags,setTags]=useState([]);
  const[aC,setAC]=useState(DEFAULT_COLORS);const[aL,setAL]=useState(DEFAULT_LAYOUT);const[aF,setAF]=useState(DEFAULT_FEATURES);
  const[sidebarOpen,setSidebarOpen]=useState(false);const[openNewSession,setOpenNewSession]=useState(false);const[theme,setTheme]=useTheme();
  const[announcements,setAnnouncements]=useState([]);
  const[ticketTypes,setTicketTypes]=useState([]);
  const[tracks,setTracks]=useState([]);
  const[documents,setDocuments]=useState([]);
  const[eventsList,setEventsList]=useState([]);
  const[curEventId,setCurEventId]=useState('');
  const[evSwitcherOpen,setEvSwitcherOpen]=useState(false);const[newEvName,setNewEvName]=useState('');const[newEvDate,setNewEvDate]=useState('');const[creatingEv,setCreatingEv]=useState(false);

  // Switch to a different event
  const switchEvent=useCallback(async(evId)=>{
    if(!curAcct||evId===curEventId)return;
    setSaving(true);
    // Save current event data using ref (always fresh)
    // Clear state immediately for snappy feel
    setSpeakers([]);setSessions([]);setAttendees([]);setDocuments([]);setAnnouncements([]);
    // Switch
    setCurEventId(evId);
    localStorage.setItem('eventide_curEventId',evId);
    // Load new event data
    await loadAcct(curAcct,evId);
    setSaving(false);
  },[curAcct,curEventId]);

  // Create a new event
  const createEvent=useCallback(async(name,date)=>{
    if(!curAcct||!name)return;
    setCreatingEv(true);
    const newEvId='ev-'+uid();
    // Insert event row in Supabase
    if(sb){
      await sb.from('events').insert({id:newEvId,account_id:curAcct.id,name,date:date||null,end_date:date||null,location:'',description:''});
    }
    // Save current event before switching
    // Update events list
    const { data: evList } = sb ? await sb.from('events').select('*').eq('account_id',curAcct.id).order('date',{ascending:true}) : {data:null};
    setEventsList(evList||[]);
    // Switch to new event
    setCurEventId(newEvId);
    localStorage.setItem('eventide_curEventId',newEvId);
    versionRef.current=0;
    setEvent({name,date:date||'',endDate:date||'',location:'',description:''});
    setSpeakers([]);setSessions([]);setAttendees([]);setSTypes(DEFAULT_SESSION_TYPES);setTags([]);
    setDocuments([]);setAnnouncements([]);
    setNewEvName('');setNewEvDate('');setCreatingEv(false);setEvSwitcherOpen(false);
    flash();
  },[curAcct,curEventId]);

  const refreshEvents=useCallback(async()=>{
    if(!curAcct||!sb)return;
    const{data}=await sb.from('events').select('*').eq('account_id',curAcct.id).order('date',{ascending:true});
    if(data)setEventsList(data);
  },[curAcct]);

  useEffect(()=>{(async()=>{
    try{
      if(sb){const{data:{session}}=await sb.auth.getSession();if(session?.user?.email)await startSession(session.user.email,true,session.user.user_metadata);}
    }catch(e){console.error('restore session error:',e)}
    setLoaded(true);
  })()},[]);

  const applyData=(d)=>{
    if(d?.error){loadErrorRef.current=true;setLoadError(true);return;}
    loadErrorRef.current=false;setLoadError(false);setSaveError(null);versionRef.current=d?.version??null;
    setEvent(d?.event||EMPTY_EVENT);setSpeakers(d?.speakers||[]);setSessions(d?.sessions||[]);setAttendees(d?.attendees||[]);
    setSTypes(d?.sTypes?.length?d.sTypes:DEFAULT_SESSION_TYPES);setTags(d?.tags||[]);
    if(d?.aC)setAC(d.aC);if(d?.aL)setAL(d.aL);if(d?.aF)setAF(d.aF);
    setDocuments(d?.documents||[]);setAnnouncements(d?.announcements||[]);setTicketTypes(d?.ticketTypes||[]);setTracks(d?.tracks||[]);
  };
  const loadAcct=useCallback(async(acct,evId)=>{
    const effectiveEvId = evId || curEventId;
    if (!effectiveEvId) return;
    setDataLoading(true);
    try{ applyData(await loadAcctData(acct.id, effectiveEvId)); } finally { setDataLoading(false); }
  },[curEventId]);

  const doSaveAccts=useCallback(()=>{saveAccounts(accountsList);flash()},[accountsList]);
  const flash=()=>{setToast('Saved!');setTimeout(()=>setToast(''),1500)};

  // Save uses state counter (triggers re-render + effect) + dataRef (always has latest)
  const dataRef=useRef({event,speakers,sessions,attendees,sTypes,tags,aC,aL,aF,announcements,documents,ticketTypes,tracks});
  useEffect(()=>{dataRef.current={event,speakers,sessions,attendees,sTypes,tags,aC,aL,aF,announcements,documents,ticketTypes,tracks}});
  const[saveCount,setSaveCount]=useState(0);
  const[saving,setSaving]=useState(false);
  const doSave=useCallback(()=>{setSaveCount(c=>c+1)},[]);
  // Saves run one at a time; a change made while a save is in flight is saved
  // right after it, with the version the first save returned.
  const saveBusyRef=useRef(false);const savePendingRef=useRef(false);
  const runSave=useCallback(async()=>{
    if(saveBusyRef.current){savePendingRef.current=true;return;}
    saveBusyRef.current=true;setSaving(true);
    try{
      do{
        savePendingRef.current=false;
        if(!curAcct||!curEventId||loadErrorRef.current)break;
        versionRef.current=await saveAcctData(curAcct.id,curEventId,dataRef.current,versionRef.current);
        setSaveError(null);
      }while(savePendingRef.current);
      saveAccounts(accountsList);flash();
    }catch(err){
      console.error('save error:',err);
      if(err?.code==='40001'){loadErrorRef.current=true;setSaveError('conflict');}
      else setSaveError('failed');
    }finally{saveBusyRef.current=false;setSaving(false);}
  },[curAcct,curEventId,accountsList]);
  useEffect(()=>{if(saveCount>0)runSave()},[saveCount]);

  const handleLogin=async(user,acct,restore)=>{setDataLoading(true);setCurUser(user);setCurAcct(acct);
    try{
    const { data: evList } = await sb.from('events').select('*').eq('account_id', acct.id).order('date', { ascending: true });
    const evts = evList || [];
    setEventsList(evts);
    const savedEvId = restore ? localStorage.getItem('eventide_curEventId') : null;
    const evId = (savedEvId && evts.find(e=>e.id===savedEvId)) ? savedEvId : (evts[0]?.id || '');
    setCurEventId(evId);
    if(evId){localStorage.setItem('eventide_curEventId', evId);await loadAcct(acct, evId);}else applyData(null);
    }finally{setDataLoading(false)}
    setPage(user.role==='attendee'||user.role==='speaker'?'my-schedule':user.role==='owner'&&!evts.length?'accounts':'dashboard')};
  // A signed-in Supabase user is matched to their Eventide profile by email.
  // A person who registered while email confirmation was pending gets their
  // attendee profile on first sign-in (meta carries the name they registered with).
  const startSession=async(email,restore,meta,retried)=>{
    const al=await loadAccounts();setAccountsList(al||[]);
    const em=(email||'').trim().toLowerCase();
    for(const acct of (al||[])){const user=acct.users.find(u=>(u.email||'').toLowerCase()===em);if(user){await handleLogin(user,acct,restore);return null;}}
    if(meta?.name&&!retried){const r=await sb.rpc('register_attendee',{p_name:meta.name,p_phone:meta.phone||''});if(!r.error)return await startSession(email,restore,meta,true);}
    await sb.auth.signOut();
    return 'This email has no Eventide profile yet. Ask your event admin to invite you, or register as an attendee.';
  };
  const signIn=async(email,pw)=>{
    if(!sb)return 'Eventide is not connected to a database.';
    const{data,error}=await sb.auth.signInWithPassword({email:email.trim(),password:pw});
    if(error)return error.message==='Invalid login credentials'?'Invalid email or password':error.message==='Email not confirmed'?'Confirm your email first: check your inbox for the link.':error.message;
    return await startSession(email,false,data.user?.user_metadata);
  };
  const register=async(reg)=>{
    if(!sb)return 'Eventide is not connected to a database.';
    const{data,error}=await sb.auth.signUp({email:reg.email.trim(),password:reg.password,options:{data:{name:reg.name,phone:reg.phone||''}}});
    if(error)return error.message;
    if(!data.session)return 'Almost done: check your inbox for a confirmation link, then sign in here.';
    const r=await sb.rpc('register_attendee',{p_name:reg.name,p_phone:reg.phone||''});
    if(r.error)return r.error.message;
    return await startSession(reg.email);
  };
  const handleLogout=()=>{sb?.auth.signOut();setCurUser(null);setCurAcct(null);setAccountsList([]);applyData(null);setPage('dashboard');setSidebarOpen(false)};

  useEffect(()=>{if(curAcct)setAccountsList(p=>p.map(a=>a.id===curAcct.id?curAcct:a))},[curAcct]);

  if(!loaded)return <div style={{display:'flex',alignItems:'center',justifyContent:'center',height:'100vh',background:'var(--bg)'}}><style>{CSS}</style><div style={{color:'var(--t2)'}}>Loading...</div></div>;
  if(!curUser)return <><style>{CSS}</style><LoginScreen onSignIn={signIn} onRegister={register}/></>;

  const isOwner=curUser.role==='owner';const isAdmin=curUser.role==='admin'||isOwner;const isAttendee=curUser.role==='attendee';const isSpeaker=curUser.role==='speaker';
  const nav=isAttendee?[
    {section:'My Event'},{id:'my-schedule',label:'My Schedule',icon:I.dashboard},{id:'browse',label:'Browse Sessions',icon:I.layers},{id:'announcements',label:'Updates',icon:I.megaphone},{id:'documents',label:'Documents',icon:I.folder},{id:'my-profile',label:'My Profile',icon:I.user},
  ]:isSpeaker?[
    {section:'My Event'},{id:'my-schedule',label:'My Schedule',icon:I.dashboard},{id:'browse',label:'Browse Sessions',icon:I.layers},{id:'speaker-sessions',label:'Edit My Sessions',icon:I.edit},{id:'announcements',label:'Updates',icon:I.megaphone},{id:'documents',label:'Documents',icon:I.folder},{id:'speaker-profile',label:'My Profile',icon:I.user},
  ]:[
    {section:'Overview'},{id:'dashboard',label:'Dashboard',icon:I.dashboard},
    {section:'Manage'},{id:'sessions',label:'Sessions',icon:I.layers,count:sessions.length},{id:'speakers',label:'Speakers',icon:I.mic,count:speakers.length},{id:'attendees',label:'Attendees',icon:I.users,count:attendees.length},
    {section:'Configure'},{id:'labels',label:'Labels & Tags',icon:I.tag},
    {section:'Engage'},{id:'announcements',label:'Activity Feed',icon:I.megaphone,count:announcements.length},{id:'documents',label:'Documents',icon:I.folder,count:documents.length},
    {section:'Publish'},{id:'agenda',label:'Agenda Builder',icon:I.palette},{id:'integrations',label:'Integrations',icon:I.plug},
    {section:'Admin'},{id:'team',label:'Team',icon:I.users},{id:'profile',label:'My Profile',icon:I.user},
    ...(isOwner?[{id:'accounts',label:'Accounts',icon:I.building}]:[]),
    {section:''},{id:'settings',label:'Settings',icon:I.settings},
  ];

  const navClick=(id)=>{setPage(id);setSidebarOpen(false)};

  return <><style>{CSS}</style>{saving&&<div className="save-toast" role="status">Saving…</div>}{toast&&<div className="save-toast" role="status">{I.check} {toast}</div>}
    <div className="mobile-header">
      <button className="btn btn-g" aria-label="Open navigation" onClick={()=>setSidebarOpen(true)}>{I.menu}</button>
      <Brand size={15}/>
      <div style={{width:32}}/>
    </div>
    <div className={`sb-overlay${sidebarOpen?' open':''}`} onClick={()=>setSidebarOpen(false)}/>
    <div className="app"><nav className={`sb${sidebarOpen?' open':''}`}>
      <div className="sb-brand"><Brand/></div>
      {!isAttendee&&<div style={{padding:'0 10px 10px',position:'relative'}}>
        <div onClick={()=>setEvSwitcherOpen(!evSwitcherOpen)} role="button" tabIndex={0} aria-expanded={evSwitcherOpen} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setEvSwitcherOpen(!evSwitcherOpen)}}} style={{display:'flex',alignItems:'center',gap:10,padding:'7px 10px',background:'var(--s1)',border:'1px solid var(--b1)',borderRadius:'var(--r)',cursor:'pointer',boxShadow:'0 1px 2px var(--shadow)'}}>
          <div style={{width:24,height:24,borderRadius:6,background:'var(--s2)',border:'1px solid var(--b1)',display:'flex',alignItems:'center',justifyContent:'center',fontSize:11,fontWeight:600,color:'var(--t2)',flexShrink:0}}>{(event?.name||'My Event').split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase()}</div>
          <div style={{flex:1,minWidth:0}}><div style={{fontSize:13,fontWeight:500,color:'var(--t1)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{event?.name||'My Event'}</div></div>
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M2.5 4L5 6.5L7.5 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>
        </div>
        {evSwitcherOpen&&<div style={{position:'absolute',left:10,right:10,top:'100%',background:'var(--s1)',border:'1px solid var(--b2)',borderRadius:'var(--rl)',padding:6,zIndex:50,boxShadow:'0 12px 32px var(--shadow)',maxHeight:260,overflowY:'auto'}}>
          {eventsList.map(ev=><div key={ev.id} style={{display:'flex',alignItems:'center',gap:4,padding:'4px 6px 4px 10px',borderRadius:'var(--rs)',background:curEventId===ev.id?'var(--acc-soft)':'transparent',marginBottom:2}}>
            <div style={{width:6,height:6,borderRadius:3,background:curEventId===ev.id?'var(--acc)':'var(--t3)',flexShrink:0}}/>
            <div onClick={()=>{switchEvent(ev.id);setEvSwitcherOpen(false)}} style={{flex:1,minWidth:0,cursor:'pointer',padding:'3px 4px'}}><div style={{fontSize:13,fontWeight:curEventId===ev.id?600:400,color:curEventId===ev.id?'var(--t1)':'var(--t2)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{ev.name}</div></div>
            {curEventId===ev.id&&<span style={{color:'var(--t1)',display:'flex'}}>{I.check}</span>}
            {eventsList.length>1&&<button onClick={async(e)=>{e.stopPropagation();if(!confirm('Delete event "'+ev.name+'"? This cannot be undone.'))return;if(sb)await sb.from('events').delete().eq('id',ev.id);const newList=eventsList.filter(x=>x.id!==ev.id);setEventsList(newList);if(curEventId===ev.id&&newList.length){switchEvent(newList[0].id)}}} style={{background:'none',border:'none',cursor:'pointer',padding:'2px 4px',color:'var(--t3)',fontSize:12,lineHeight:1}} title="Delete event" aria-label={'Delete event '+ev.name}>{I.x}</button>}
          </div>)}
          <div style={{borderTop:'1px solid var(--b1)',marginTop:4,paddingTop:6}}>
            <input value={newEvName} onChange={e=>setNewEvName(e.target.value)} placeholder="New event name..." style={{width:'100%',background:'var(--s2)',border:'1px solid var(--b1)',borderRadius:'var(--rs)',padding:'6px 10px',color:'var(--t1)',fontSize:13,outline:'none',marginBottom:4,fontFamily:'var(--font)'}}/>
            <input type="date" value={newEvDate} onChange={e=>setNewEvDate(e.target.value)} style={{width:'100%',background:'var(--s2)',border:'1px solid var(--b1)',borderRadius:'var(--rs)',padding:'5px 10px',color:'var(--t1)',fontSize:13,outline:'none',marginBottom:4,fontFamily:'var(--font)'}}/>
            <button className="btn btn-p btn-sm" style={{width:'100%'}} disabled={!newEvName||creatingEv} onClick={()=>createEvent(newEvName,newEvDate)}>{creatingEv?'Creating...':'+ Create Event'}</button>
          </div>
        </div>}
      </div>}
      {nav.map((n,i)=>{if(n.section!==undefined)return <div key={i} className="sb-sec"><div className="sb-sl">{n.section}</div></div>;return <div key={n.id} className="sb-sec"><div className={`ni${page===n.id?' act':''}`} role="link" tabIndex={0} aria-current={page===n.id?'page':undefined} onClick={()=>navClick(n.id)} onKeyDown={e=>{if(e.key==='Enter')navClick(n.id)}}>{n.icon}<span>{n.label}</span>{n.count!==undefined&&<span className="badge">{n.count}</span>}</div></div>})}
      <div className="sb-footer">
        <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:6}}><div className="pav" style={{width:30,height:30,minWidth:30,background:'var(--s3)',color:'var(--t1)',fontSize:11}}>{curUser.name?.split(' ').map(w=>w[0]).join('').slice(0,2)}</div><div style={{flex:1,minWidth:0}}><div style={{fontSize:13,fontWeight:500}}>{curUser.name}</div><div className="pd"><RoleBadge role={curUser.role}/></div></div></div>
        <ThemeToggle theme={theme} setTheme={setTheme}/><button className="btn btn-s btn-sm" style={{width:'100%',marginTop:8}} onClick={handleLogout}>{I.logout}<span>Sign Out</span></button>
      </div>
    </nav>
    <main className="mn" aria-busy={dataLoading}>
      {saveError&&<div className="save-banner" role="alert"><span>{saveError==='conflict'?'Someone else changed this event, so your last change was not saved. Reload to get the latest version.':'Your last change could not be saved. It is still on this screen; try again.'}</span>{saveError==='conflict'?<button className="btn btn-s btn-sm" onClick={()=>loadAcct(curAcct,curEventId)}>Reload event</button>:<button className="btn btn-s btn-sm" onClick={()=>doSave()}>Try again</button>}</div>}
      {dataLoading?<div className="panel-empty" role="status" style={{padding:"64px 20px"}}>Loading event data…</div>:loadError?<div className="panel" role="alert"><div className="panel-empty" style={{padding:"48px 20px"}}><div style={{fontSize:15,fontWeight:600,color:"var(--t1)",marginBottom:4}}>Couldn’t load this event</div><div style={{marginBottom:16}}>Eventide couldn’t reach the database. Nothing has been changed; editing is paused until the event loads.</div><button className="btn btn-p" onClick={()=>loadAcct(curAcct,curEventId)}>Try again</button></div></div>:<>
      {page==='dashboard'&&<DashboardPage isDemo={curAcct?.id==='acct-demo'} onNewSession={()=>{setOpenNewSession(true);setPage('sessions')}} tracks={tracks} speakers={speakers} sessions={sessions} attendees={attendees} sTypes={sTypes} event={event} announcements={announcements} ticketTypes={ticketTypes}/>}
      {page==='sessions'&&<SessionsPage isDemo={curAcct?.id==='acct-demo'} autoNew={openNewSession} onAutoNewDone={()=>setOpenNewSession(false)} sessions={sessions} speakers={speakers} setSessions={setSessions} sTypes={sTypes} tags={tags} tracks={tracks} doSave={doSave} documents={documents} setDocuments={setDocuments} attendees={attendees}/>}
      {page==='speakers'&&<SpeakersPage speakers={speakers} sessions={sessions} setSpeakers={setSpeakers} sTypes={sTypes} doSave={doSave}/>}
      {page==='attendees'&&<AttendeesPage attendees={attendees} setAttendees={setAttendees} doSave={doSave} ticketTypes={ticketTypes}/>}
      {page==='labels'&&<LabelsPage sTypes={sTypes} setSTypes={setSTypes} tags={tags} setTags={setTags} ticketTypes={ticketTypes} setTicketTypes={setTicketTypes} tracks={tracks} setTracks={setTracks} doSave={doSave}/>}
      {page==='agenda'&&<AgendaPage sessions={sessions} speakers={speakers} event={event} sTypes={sTypes} tags={tags} aC={aC} setAC={setAC} aL={aL} setAL={setAL} aF={aF} setAF={setAF} doSave={doSave} curAcct={curAcct}/>}
      {page==='team'&&curAcct&&<UsersPage acct={curAcct} setAcct={setCurAcct} curUser={curUser} doSave={doSave} speakers={speakers}/>}
      {page==='integrations'&&<IntegrationsPage/>}
      {page==='profile'&&<ProfilePage curUser={curUser} acct={curAcct} setAcct={setCurAcct} setCurUser={setCurUser} doSave={doSave}/>}
      {page==='accounts'&&isOwner&&<OwnerAccountsPage accountsList={accountsList} setAccountsList={setAccountsList} doSaveAccts={doSaveAccts}/>}
      {page==='announcements'&&<AnnouncementsPage announcements={announcements} setAnnouncements={setAnnouncements} doSave={doSave} curUser={curUser} isAdmin={isAdmin}/>}
      {page==='documents'&&<DocumentsPage documents={documents} setDocuments={setDocuments} sessions={sessions} doSave={doSave} curUser={curUser} isAdmin={isAdmin}/>}
      {page==='settings'&&<SettingsPage event={event} setEvent={setEvent} doSave={doSave}/>}
      {(page==='my-schedule')&&<AttendeeSchedulePage sessions={sessions} speakers={speakers} sTypes={sTypes} tags={tags} event={event} curUser={curUser} attendees={attendees} setAttendees={setAttendees} doSave={doSave}/>}
      {(page==='browse')&&<AttendeeBrowsePage sessions={sessions} speakers={speakers} sTypes={sTypes} tags={tags} curUser={curUser} attendees={attendees} setAttendees={setAttendees} doSave={doSave}/>}
      {page==='my-profile'&&<AttendeeProfilePage curUser={curUser} acct={curAcct} setAcct={setCurAcct} setCurUser={setCurUser} doSave={doSave}/>}
      {page==='speaker-sessions'&&<SpeakerSessionsPage sessions={sessions} speakers={speakers} setSessions={setSessions} sTypes={sTypes} tags={tags} tracks={tracks} doSave={doSave} curUser={curUser} attendees={attendees} documents={documents} setDocuments={setDocuments}/>}
      {page==='speaker-profile'&&<ProfilePage curUser={curUser} acct={curAcct} setAcct={setCurAcct} setCurUser={setCurUser} doSave={doSave}/>}
      </>}
    </main></div>
  </>;
}
