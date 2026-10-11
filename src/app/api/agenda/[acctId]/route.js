// ═══════════════════════════════════════════════════════════════════
// FILE: app/api/agenda/[acctId]/route.js
//
// Live agenda endpoint. Fetches fresh data from Supabase on every
// request and returns the fully-rendered agenda HTML.
//
// EMBED ANYWHERE:
//   <iframe src="https://yourapp.vercel.app/api/agenda/acct-demo"
//           style="width:100%;min-height:600px;border:none"></iframe>
//
// Every time someone loads the iframe, it pulls the latest data
// from your database — no code changes needed on the embed side.
// ═══════════════════════════════════════════════════════════════════

import { createClient } from "@supabase/supabase-js";
import { agendaRoomsHTML } from "@/lib/agendaRooms";

const fmt12 = (t) => { if (!t) return ""; const [h, m] = t.split(":"); const hr = parseInt(h); if (isNaN(hr)) return t; return (hr % 12 === 0 ? 12 : hr % 12) + ":" + m + " " + (hr >= 12 ? "PM" : "AM"); };

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
// The embed is public, but the tables are locked to signed-in members, so this
// route reads with a server-only key: the Supabase secret key (sb_secret_…),
// or the legacy service_role key. Never expose it to the browser (no NEXT_PUBLIC_ prefix).
const SUPABASE_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "";

// ─── Social platforms config (must match your main app) ───
const SOCIAL_PLATFORMS = [
  { key: "linkedin", label: "LinkedIn", icon: "in", color: "#0A66C2" },
  { key: "twitter", label: "Twitter / X", icon: "𝕏", color: "#1DA1F2" },
  { key: "youtube", label: "YouTube", icon: "▶", color: "#FF0000" },
  { key: "instagram", label: "Instagram", icon: "📷", color: "#E4405F" },
  { key: "facebook", label: "Facebook", icon: "f", color: "#1877F2" },
  { key: "tiktok", label: "TikTok", icon: "♪", color: "#010101" },
  { key: "github", label: "GitHub", icon: "⌨", color: "#333333" },
  { key: "website", label: "Website", icon: "🌐", color: "#00BE99" },
];

// ─── Default fallbacks (must match your main app) ───
const DEFAULT_SESSION_TYPES = [
  { value: "keynote", label: "Keynote", color: "#00BE99" },
  { value: "talk", label: "Talk", color: "#0096C7" },
  { value: "panel", label: "Panel", color: "#7B2CBF" },
  { value: "workshop", label: "Workshop", color: "#2DC653" },
  { value: "fireside", label: "Fireside Chat", color: "#E9C46A" },
  { value: "break", label: "Break / Social", color: "#6B7280" },
  { value: "lightning", label: "Lightning Talk", color: "#EF233C" },
];
const DEFAULT_COLORS = {
  bg: "#FFFFFF", surface: "#FFFFFF", surface2: "#F4F4F5", border: "#E4E4E7",
  text: "#09090B", textDim: "#52525B", accent: "#18181B", accent2: "#2563EB",
  fontBody: "'Geist',sans-serif", fontDisplay: "'Geist',sans-serif",
};
const DEFAULT_LAYOUT = {
  layoutMode: "linear", cardStyle: "minimal", borderRadius: "soft",
  density: "normal", headerAlign: "left", maxWidth: "900px",
  padding: "32px", maxColumns: 3,
};
const DEFAULT_FEATURES = {
  showHeader: true, showFooter: true, showDescription: true, showSpeakers: true,
  showType: true, showTrack: true, showRoom: true, showDateHeaders: true,
  showEventDesc: true, accentBorder: false, enablePopouts: false,
  enableSignups: false, showSearch: true, showSort: true, showTagFilter: true,
  footerText: "Powered by Eventide",
};

// ─── Fetch all account data from Supabase ───
async function loadAcctData(sb, acctId) {
  const { data: evData } = await sb
    .from("events").select("*").eq("account_id", acctId).limit(1).single();
  const event = evData
    ? { name: evData.name, date: evData.date || "", endDate: evData.end_date || "",
        location: evData.location || "", description: evData.description || "" }
    : { name: "Event", date: "", endDate: "", location: "", description: "" };

  const { data: spData } = await sb
    .from("speakers").select("*").eq("account_id", acctId);
  const speakers = (spData || []).map((s) => ({
    id: s.id, name: s.name, title: s.title, org: s.org, email: s.email,
    bio: s.bio, photo: s.photo, color: s.color, social: s.social || {},
  }));

  const { data: ssData } = await sb
    .from("sessions").select("*").eq("account_id", acctId);
  const sessions = (ssData || []).map((s) => ({
    id: s.id, title: s.title, description: s.description, track: s.track,
    startTime: s.start_time?.slice(0, 5) || "",
    endTime: s.end_time?.slice(0, 5) || "",
    date: s.date || "", type: s.type, room: s.room,
    breakoutNum: s.breakout_num && s.breakout_num !== "0" ? s.breakout_num : "", capacity: s.capacity || 0,
    speakers: s.speaker_ids || [], tags: s.tag_ids || [], signups: [],
  }));

  const { data: stData } = await sb
    .from("session_types").select("*").eq("account_id", acctId);
  const sTypes = stData?.length
    ? stData.map((t) => ({ id: t.id, value: t.value, label: t.label, color: t.color }))
    : DEFAULT_SESSION_TYPES;

  const { data: tgData } = await sb
    .from("tags").select("*").eq("account_id", acctId);
  const tags = (tgData || []).map((t) => ({ id: t.id, label: t.label, color: t.color }));

  const { data: agData } = await sb
    .from("agenda_settings").select("*").eq("account_id", acctId).limit(1).single();
  const aC = { ...DEFAULT_COLORS, ...(agData?.colors || {}) };
  const aL = { ...DEFAULT_LAYOUT, ...(agData?.layout || {}) };
  const aF = { ...DEFAULT_FEATURES, ...(agData?.features || {}) };

  return { event, speakers, sessions, sTypes, tags, aC, aL, aF };
}

// ═══════════════════════════════════════════════════════════════════
// Agenda HTML generator — SERVER-SIDE version
// This is a standalone copy of genAgendaHTML from event-manager.jsx
// adapted for Node.js (no JSX, no React).
// ═══════════════════════════════════════════════════════════════════
// A breakout is any non-empty label ("2", "A", "Track B"); 0 and blank mean none.
const hasBreakout = (v) => v != null && String(v).trim() !== '' && String(v).trim() !== '0';
function genAgendaHTML(sessions, speakers, event, colors, layout, features, sTypes, tags) {
  const c = colors;
  const sorted = [...sessions].sort((a, b) =>
    a.date === b.date
      ? a.startTime.localeCompare(b.startTime)
      : a.date.localeCompare(b.date)
  );
  const dates = [...new Set(sorted.map((s) => s.date))];
  const hasConcurrent = sorted.some((s) => hasBreakout(s.breakoutNum));
  const br = { sharp: "0px", soft: "8px", round: "16px", pill: "24px" }[layout.borderRadius] || "12px";
  const padMap = {
    compact: ["12px 16px", "6px", "12px", "16px", "13px", "11px", "9px", "15px"],
    normal: ["18px 22px", "10px", "18px", "24px", "15px", "12px", "10px", "18px"],
    spacious: ["26px 30px", "14px", "26px", "32px", "17px", "13px", "11px", "22px"],
  };
  const [cPad, cGap, secGap, hGap, fs0, fs1, fs2, fsT] = padMap[layout.density] || padMap.normal;

  const cardCSS = {
    flat: `background:${c.surface};border:1px solid ${c.border};`,
    glass: `background:${c.surface}cc;border:1px solid ${c.border}80;box-shadow:0 8px 32px rgba(0,0,0,.18);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);`,
    elevated: `background:${c.surface};border:1px solid ${c.border};box-shadow:0 6px 20px rgba(0,0,0,.2),0 2px 4px rgba(0,0,0,.1);`,
    outlined: `background:transparent;border:2px solid ${c.border};`,
    minimal: `background:transparent;border:none;border-bottom:1px solid ${c.border};border-radius:0!important;`,
  }[layout.cardStyle] || `background:${c.surface};border:1px solid ${c.border};`;

  // Speaker data embedded as JSON for the client-side popout modal
  const speakerDataJSON = JSON.stringify(
    speakers.map((sp) => ({
      id: sp.id, name: sp.name, title: sp.title || "", org: sp.org || "",
      email: sp.email || "", bio: sp.bio || "", photo: sp.photo || "",
      color: sp.color || "#00BE99", social: sp.social || {},
    }))
  );

  const spkInline = (sids) =>
    sids.map((sid) => {
      const sp = speakers.find((x) => x.id === sid);
      if (!sp) return "";
      const ph = sp.photo
        ? `<img src="${sp.photo}" style="width:28px;height:28px;min-width:28px;border-radius:50%;object-fit:cover;display:block"/>`
        : `<div style="width:28px;height:28px;min-width:28px;border-radius:50%;background:${sp.color};display:flex;align-items:center;justify-content:center;font-weight:700;font-size:11px;color:#fff;flex-shrink:0">${sp.name.split(" ").map((w) => w[0]).join("").slice(0, 2)}</div>`;
      return `<div style="display:inline-flex;align-items:center;gap:6px;margin-top:4px;margin-right:10px;cursor:pointer" onclick="event.stopPropagation();showSpeakerModal('${sp.id}')">${ph}<span style="font-size:${fs1};color:${c.text};font-weight:500;text-decoration:underline;text-decoration-color:${c.accent}40;text-underline-offset:2px">${sp.name}</span></div>`;
    }).join("");

  const spkFull = (sids) =>
    sids.map((sid) => {
      const sp = speakers.find((x) => x.id === sid);
      if (!sp) return "";
      const ph = sp.photo
        ? `<img src="${sp.photo}" style="width:48px;height:48px;min-width:48px;border-radius:50%;object-fit:cover;display:block"/>`
        : `<div style="width:48px;height:48px;min-width:48px;border-radius:50%;background:${sp.color};display:flex;align-items:center;justify-content:center;font-weight:700;font-size:15px;color:#fff;flex-shrink:0">${sp.name.split(" ").map((w) => w[0]).join("").slice(0, 2)}</div>`;
      const soc = sp.social || {};
      const lnk = SOCIAL_PLATFORMS.filter((p) => soc[p.key])
        .map((p) => {
          const url = soc[p.key];
          const href = url.startsWith("http") ? url : "https://" + url;
          return `<a href="${href}" target="_blank" rel="noopener" style="color:${c.accent};text-decoration:none;font-size:11px;padding:2px 8px;border-radius:12px;background:${c.accent}12;border:1px solid ${c.accent}33">${p.icon} ${p.label}</a>`;
        }).join(" ");
      return `<div style="display:flex;gap:10px;align-items:flex-start;margin-bottom:8px;padding:10px;border-radius:${br};background:${c.surface2};cursor:pointer" onclick="event.stopPropagation();showSpeakerModal('${sp.id}')">${ph}<div style="flex:1;min-width:0"><div style="font-weight:700;font-size:${fs0};color:${c.text}">${sp.name}</div>${sp.title ? `<div style="font-size:${fs2};color:${c.accent};font-weight:600">${sp.title}${sp.org ? " · " + sp.org : ""}</div>` : ""}${sp.bio ? `<div style="font-size:${fs1};color:${c.textDim};line-height:1.5;margin-top:3px">${sp.bio}</div>` : ""}${lnk ? `<div style="margin-top:4px;display:flex;flex-wrap:wrap;gap:4px">${lnk}</div>` : ""}</div></div>`;
    }).join("");

  const typeColor = (type) => (sTypes || []).find((x) => x.value === type)?.color || c.accent;
  const signupBtn = `<button onclick="event.stopPropagation();this.disabled=true;this.textContent='Signed Up \\u2713';this.style.opacity='.6'" style="margin-top:8px;padding:5px 14px;border-radius:${br};border:1px solid ${c.accent};background:transparent;color:${c.accent};font-size:11px;font-weight:600;cursor:pointer;font-family:inherit">Sign Up</button>`;
  const isConcurrent = layout.layoutMode === "concurrent";

  const sessionCard = (s, inGrid) => {
    const tc = typeColor(s.type);
    const td = (sTypes || []).find((x) => x.value === s.type);
    const sTags = (s.tags || []).map((tid) => (tags || []).find((x) => x.id === tid)).filter(Boolean);
    const spks = s.speakers.map((sid) => speakers.find((x) => x.id === sid)).filter(Boolean);
    const pop = features.enablePopouts;

    const collapsed = pop
      ? `<div class="s-c">${s.description ? `<div style="font-size:${fs1};color:${c.textDim};margin-top:4px;line-height:1.4">${s.description.slice(0, 90)}${s.description.length > 90 ? "..." : ""}</div>` : ""}${features.showSpeakers && spks.length ? `<div style="margin-top:6px;font-size:${fs2};color:${c.textDim}">${spkInline(s.speakers)}</div>` : ""}</div>`
      : `${features.showDescription && s.description ? `<div style="font-size:${fs1};color:${c.textDim};line-height:1.5;margin-top:4px">${s.description}</div>` : ""}${features.showSpeakers && spks.length ? `<div style="margin-top:6px;display:flex;flex-wrap:wrap">${spkInline(s.speakers)}</div>` : ""}`;

    const expanded = pop
      ? `<div class="s-e" style="display:none;margin-top:10px;padding-top:10px;border-top:1px solid ${c.border}">${s.description ? `<div style="font-size:${fs0};color:${c.textDim};line-height:1.6;margin-bottom:10px">${s.description}</div>` : ""}${spks.length ? spkFull(s.speakers) : ""}${features.enableSignups ? signupBtn : ""}</div>`
      : "";

    const clk = pop
      ? ` onclick="(function(el){var a=el.querySelector('.s-c'),b=el.querySelector('.s-e'),h=el.querySelector('.s-h');if(!b)return;var o=b.style.display!=='none';b.style.display=o?'none':'block';if(a)a.style.display=o?'block':'none';if(h)h.textContent=o?'Click for details':'Click to collapse'})(this)" style="cursor:pointer;`
      : `style="`;

    const tagHTML = sTags.map((t) => `<span style="font-size:11px;font-weight:600;padding:2px 6px;border-radius:10px;background:${t.color}22;color:color-mix(in srgb, ${t.color} 40%, ${c.text})">${t.label}</span>`).join("");
    const boHTML = hasBreakout(s.breakoutNum) ? `<span style="font-size:11px;font-weight:600;padding:2px 6px;border-radius:10px;background:${c.accent}15;color:${c.accent}">Breakout ${s.breakoutNum}</span>` : "";
    const typeHTML = features.showType ? `<span style="font-size:${fs2};font-weight:700;padding:2px 8px;border-radius:12px;background:${tc}22;color:color-mix(in srgb, ${tc} 40%, ${c.text})">${td?.label || s.type}</span>` : "";
    const trackHTML = features.showTrack && s.track ? `<span style="font-size:${fs2};color:${c.textDim}">${s.track}</span>` : "";
    const roomHTML = features.showRoom && s.room ? `<div style="font-size:${fs2};color:${c.textDim};margin-top:2px">${s.room}</div>` : "";
    const hintHTML = pop ? `<div class="s-h" style="font-size:11px;color:${c.accent};margin-top:4px">Click for details</div>` : "";

    if (inGrid) {
      return `<div class="agenda-card" data-title="${s.title.toLowerCase()}" data-tags="${sTags.map((t) => t.label.toLowerCase()).join(",")}" data-type="${s.type}" data-breakout="${String(s.breakoutNum??'').replace(/"/g,'&quot;')}" data-time="${s.startTime}" ${clk}${cardCSS}border-radius:${br};padding:${cPad};${features.accentBorder ? `border-left:3px solid ${tc};` : ""}display:flex;flex-direction:column;height:100%;min-width:0;overflow:hidden;">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;flex-wrap:wrap">
          <div style="flex:1;min-width:0"><div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px">${typeHTML}${trackHTML}</div><div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:4px">${tagHTML}${boHTML}</div></div>
          <div style="text-align:right;flex-shrink:0;white-space:nowrap"><div style="font-size:${fs0};font-weight:600;color:${c.text}">${fmt12(s.startTime)} – ${fmt12(s.endTime)}</div>${roomHTML}${hintHTML}</div>
        </div>
        <div style="font-family:${c.fontDisplay};font-size:${fsT};font-weight:600;color:${c.text};line-height:1.25;margin:6px 0 4px">${s.title}</div>
        <div style="flex:1">${collapsed}</div>
        ${!pop && features.enableSignups ? `<div style="margin-top:auto;padding-top:6px">${signupBtn}</div>` : ""}
        ${expanded}
      </div>`;
    }

    return `<div class="agenda-card" data-title="${s.title.toLowerCase()}" data-tags="${sTags.map((t) => t.label.toLowerCase()).join(",")}" data-type="${s.type}" data-breakout="${String(s.breakoutNum??'').replace(/"/g,'&quot;')}" data-time="${s.startTime}" ${clk}${cardCSS}border-radius:${br};padding:${cPad};margin-bottom:${cGap};${features.accentBorder ? `border-left:3px solid ${tc};` : ""}">
      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:${secGap};flex-wrap:wrap">
        <div style="flex:1;min-width:0"><div style="font-family:${c.fontDisplay};font-size:${fsT};font-weight:600;color:${c.text};line-height:1.3">${s.title}</div><div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:6px;margin-bottom:2px">${typeHTML}${trackHTML}${tagHTML}${boHTML}</div>
          ${collapsed}${!pop && features.enableSignups ? signupBtn : ""}
        </div>
        <div style="text-align:right;flex-shrink:0"><div style="font-size:${fs0};font-weight:600;color:${c.text};white-space:nowrap">${fmt12(s.startTime)} – ${fmt12(s.endTime)}</div>${roomHTML}${hintHTML}</div>
      </div>
      ${expanded}
    </div>`;
  };

  // Search / sort / filter bars
  const searchBar = features.showSearch ? `<div style="margin-bottom:${secGap};position:relative"><input id="agenda-search" type="text" placeholder="Search sessions..." oninput="filterAgenda()" style="width:100%;padding:10px 14px 10px 36px;border-radius:${br};border:1px solid ${c.border};background:${c.surface};color:${c.text};font-family:${c.fontBody};font-size:13px;outline:none"/><svg style="position:absolute;top:50%;left:12px;transform:translateY(-50%);opacity:.4;pointer-events:none" width="14" height="14" fill="none" stroke="${c.text}" stroke-width="2" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg></div>` : "";
  const sortBar = features.showSort && layout.layoutMode !== "rooms" ? `<div style="display:flex;gap:6px;margin-bottom:${secGap};flex-wrap:wrap">${["time", "title", "type"].concat(isConcurrent && hasConcurrent ? ["breakout"] : []).map((k) => `<button class="sort-btn" data-sort="${k}" aria-pressed="${k === "time"}" onclick="sortAgenda('${k}')" style="padding:5px 12px;border-radius:${br};border:1px solid ${k === "time" ? c.text : c.border};background:${k === "time" ? c.text : c.surface};color:${k === "time" ? c.bg : c.textDim};font-size:11px;font-weight:600;cursor:pointer;font-family:inherit">By ${k[0].toUpperCase() + k.slice(1)}</button>`).join("")}</div>` : "";
  const tagFilter = features.showTagFilter && (tags || []).length ? `<div style="display:flex;gap:6px;margin-bottom:${secGap};flex-wrap:wrap"><button class="tag-btn" onclick="filterByTag('')" style="padding:4px 10px;border-radius:12px;border:1px solid ${c.border};background:${c.surface};color:${c.textDim};font-size:11px;font-weight:700;cursor:pointer;font-family:inherit">All</button>${(tags || []).map((t) => `<button class="tag-btn" data-tag="${t.label.toLowerCase()}" onclick="filterByTag('${t.label.toLowerCase()}')" style="padding:4px 10px;border-radius:12px;border:1px solid ${t.color}44;background:${t.color}15;color:color-mix(in srgb, ${t.color} 40%, ${c.text});font-size:11px;font-weight:700;cursor:pointer;font-family:inherit">${t.label}</button>`).join("")}</div>` : "";

  // Body
  let bodyHTML = "";
  if (layout.layoutMode === "rooms") {
    bodyHTML = agendaRoomsHTML(sorted, speakers, sTypes, tags, c, br, features, `font-family:${c.fontDisplay};font-size:${fsT};font-weight:700;color:${c.text};margin-bottom:${secGap};padding-bottom:8px;border-bottom:1px solid ${c.border}`);
  } else if (isConcurrent) {
    const gridGap = layout.density === "compact" ? "8px" : layout.density === "spacious" ? "16px" : "12px";
    const slots = [...new Set(sorted.map((s) => s.date + "|" + s.startTime))].sort();
    bodyHTML = slots.map((slot) => {
      const [date, time] = slot.split("|");
      const ss = sorted.filter((s) => s.date === date && s.startTime === time);
      const dl = new Date(date + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
      const maxC = parseInt(layout.maxColumns) || 3;
      const cols = Math.min(ss.length, maxC);
      const hasBO = ss.some((x) => hasBreakout(x.breakoutNum));
      return `<div class="time-slot" style="margin-bottom:${hGap}"><div style="font-size:${fs2};font-weight:700;color:${c.textDim};margin-bottom:8px">${dl} · ${time}${hasBO ? " — Breakout" : ""}</div><div class="agenda-grid" style="display:grid;grid-template-columns:repeat(${cols},1fr);gap:${gridGap};align-items:stretch">${ss.map((s) => sessionCard(s, ss.length > 1)).join("")}</div></div>`;
    }).join("");
  } else {
    bodyHTML = dates.map((date) => {
      const ds = sorted.filter((s) => s.date === date);
      const dl = new Date(date + "T12:00:00").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
      return `<div style="margin-bottom:${hGap}">${features.showDateHeaders ? `<div style="font-family:${c.fontDisplay};font-size:${fsT};font-weight:700;color:${c.text};margin-bottom:${secGap};padding-bottom:8px;border-bottom:2px solid ${c.border}">${dl}</div>` : ""}${ds.map((s) => sessionCard(s, false)).join("")}</div>`;
    }).join("");
  }

  const fUrl = "https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Outfit:wght@300;400;500;600;700&family=Syne:wght@400;500;600;700;800&family=Fraunces:opsz,wght@9..144,400;9..144,600;9..144,700&family=Source+Sans+3:wght@300;400;500;600;700&family=Bebas+Neue&family=JetBrains+Mono:wght@400;500;600&family=Nunito:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Crimson+Pro:wght@400;500;600;700&family=DM+Sans:wght@400;500;600;700&family=Playfair+Display:wght@500;600;700;800&display=swap";

  const fmtD = (d) => new Date(d + "T12:00:00").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  const eventDate = event.date ? fmtD(event.date) + (event.endDate && event.endDate !== event.date ? " – " + fmtD(event.endDate) : "") : "";

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link href="${fUrl}" rel="stylesheet">
<style>*{margin:0;padding:0;box-sizing:border-box}body{font-family:${c.fontBody};background:${c.transparentBg?'transparent':c.bg};color:${c.text};-webkit-font-smoothing:antialiased;padding:${layout.padding};max-width:${layout.maxWidth};margin:0 auto}
.agenda-card{transition:transform .15s,opacity .15s}.agenda-card:hover{transform:translateY(-1px)}
.agenda-card.hidden{display:none!important}.time-slot.hidden{display:none!important}
.speaker-modal-overlay{position:fixed;inset:0;background:rgba(0,0,0,.6);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;z-index:1000;animation:fadeIn .15s;padding:16px}
.speaker-modal{background:${c.surface};border:1px solid ${c.border};border-radius:16px;max-width:480px;width:100%;max-height:85vh;overflow-y:auto;box-shadow:0 24px 48px rgba(0,0,0,.4);animation:slideUp .25s ease;padding:24px}
@keyframes fadeIn{from{opacity:0}to{opacity:1}}@keyframes slideUp{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
@media(max-width:600px){body{padding:12px}.agenda-grid{grid-template-columns:1fr!important}.agenda-card{padding:12px 14px!important}.speaker-modal{max-width:100%;margin:8px;padding:16px}}</style>
<script>
var speakerData=${speakerDataJSON};
var currentTagFilter='';
function filterAgenda(){var q=(document.getElementById('agenda-search')?.value||'').toLowerCase();document.querySelectorAll('.agenda-card').forEach(function(el){var matchSearch=!q||(el.getAttribute('data-title')||'').includes(q)||(el.getAttribute('data-tags')||'').includes(q);var matchTag=!currentTagFilter||(el.getAttribute('data-tags')||'').includes(currentTagFilter);el.style.display=(matchSearch&&matchTag)?'':'none'});updateSlotVisibility()}
function filterByTag(tag){currentTagFilter=tag;document.querySelectorAll('.tag-btn').forEach(function(b){b.style.boxShadow=b.getAttribute('data-tag')===tag||(!tag&&!b.getAttribute('data-tag'))?'inset 0 0 0 1.5px currentColor':'none'});filterAgenda()}
function updateSlotVisibility(){document.querySelectorAll('.time-slot').forEach(function(slot){var cards=slot.querySelectorAll('.agenda-card');var anyVisible=false;cards.forEach(function(c){if(c.style.display!=='none')anyVisible=true});slot.style.display=anyVisible?'':'none'})}
function sortAgenda(by){var c=document.getElementById('agenda-body');if(!c)return;var cards=[].slice.call(c.querySelectorAll('.agenda-card'));cards.sort(function(a,b){if(by==='title')return(a.getAttribute('data-title')||'').localeCompare(b.getAttribute('data-title')||'');if(by==='type')return(a.getAttribute('data-type')||'').localeCompare(b.getAttribute('data-type')||'');if(by==='breakout')return(a.getAttribute('data-breakout')||'').localeCompare(b.getAttribute('data-breakout')||'',undefined,{numeric:true});return(a.getAttribute('data-time')||'').localeCompare(b.getAttribute('data-time')||'')});cards.forEach(function(x){c.appendChild(x)});document.querySelectorAll('.sort-btn').forEach(function(b){var on=b.getAttribute('data-sort')===by;b.setAttribute('aria-pressed',on);b.style.background=on?'${c.text}':'${c.surface}';b.style.borderColor=on?'${c.text}':'${c.border}';b.style.color=on?'${c.bg}':'${c.textDim}'})}
function showSpeakerModal(id){
  if(typeof event!=='undefined'&&event.stopPropagation)event.stopPropagation();
  var sp=speakerData.find(function(s){return s.id===id});if(!sp)return;
  var platforms=[{k:'linkedin',l:'LinkedIn',i:'in'},{k:'twitter',l:'Twitter/X',i:'𝕏'},{k:'youtube',l:'YouTube',i:'▶'},{k:'instagram',l:'Instagram',i:'📷'},{k:'facebook',l:'Facebook',i:'f'},{k:'tiktok',l:'TikTok',i:'♪'},{k:'github',l:'GitHub',i:'⌨'},{k:'website',l:'Website',i:'🌐'}];
  var soc=sp.social||{};var links=platforms.filter(function(p){return soc[p.k]}).map(function(p){var url=soc[p.k];if(url.indexOf('http')!==0)url='https://'+url;return '<a href="'+url+'" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:4px;padding:4px 10px;border-radius:14px;font-size:11px;font-weight:600;text-decoration:none;background:${c.accent}18;color:${c.accent};border:1px solid ${c.accent}33">'+p.i+' '+p.l+'</a>'}).join(' ');
  var ph=sp.photo?'<img src="'+sp.photo+'" style="width:64px;height:64px;border-radius:50%;object-fit:cover"/>':'<div style="width:64px;height:64px;border-radius:50%;background:'+sp.color+';display:flex;align-items:center;justify-content:center;font-weight:700;font-size:20px;color:#fff">'+sp.name.split(' ').map(function(w){return w[0]}).join('').slice(0,2)+'</div>';
  var html='<div style="display:flex;gap:14px;align-items:flex-start;flex-wrap:wrap">'+ph+'<div style="flex:1;min-width:160px"><div style="font-size:18px;font-weight:700;color:${c.text}">'+sp.name+'</div>'+(sp.title?'<div style="font-size:13px;color:${c.accent};font-weight:600;margin-top:2px">'+sp.title+'</div>':'')+(sp.org?'<div style="font-size:12px;color:${c.textDim}">'+sp.org+'</div>':'')+'</div><button onclick="closeSpeakerModal()" style="background:none;border:none;color:${c.textDim};font-size:20px;cursor:pointer;padding:4px">&times;</button></div>'+(sp.bio?'<div style="font-size:13px;color:${c.textDim};line-height:1.7;margin-top:14px;padding:12px;background:${c.surface2};border-radius:10px">'+sp.bio+'</div>':'')+(links?'<div style="margin-top:14px"><div style="font-size:11px;font-weight:700;color:${c.textDim};text-transform:uppercase;letter-spacing:1px;margin-bottom:6px">Connect</div><div style="display:flex;flex-wrap:wrap;gap:6px">'+links+'</div></div>':'');
  var overlay=document.createElement('div');overlay.className='speaker-modal-overlay';overlay.id='spk-modal';overlay.onclick=function(e){if(e.target===overlay)closeSpeakerModal()};
  var modal=document.createElement('div');modal.className='speaker-modal';modal.innerHTML=html;overlay.appendChild(modal);document.body.appendChild(overlay);
}
function closeSpeakerModal(){var m=document.getElementById('spk-modal');if(m)m.remove()}
</script></head><body>
${features.showHeader ? `<div style="text-align:${layout.headerAlign};margin-bottom:${hGap}"><div style="font-family:${c.fontDisplay};font-size:${layout.density === "compact" ? "22px" : layout.density === "spacious" ? "32px" : "28px"};font-weight:700;color:${c.text};letter-spacing:-.5px">${event.name || "Event Agenda"}</div><div style="font-size:13px;color:${c.textDim};margin-top:6px">${event.location || ""}${event.location && event.date ? " &middot; " : ""}${eventDate}</div>${features.showEventDesc && event.description ? `<div style="font-size:14px;color:${c.textDim};margin-top:10px;line-height:1.6;max-width:600px;${layout.headerAlign === "center" ? "margin-left:auto;margin-right:auto" : ""}">${event.description}</div>` : ""}</div>` : ""}
${searchBar}${tagFilter}${sortBar}
<div id="agenda-body">${bodyHTML}</div>
${features.showFooter ? `<div style="text-align:center;padding:${hGap} 0;font-size:11px;color:${c.textDim};border-top:1px solid ${c.border};margin-top:${secGap}">${features.footerText}</div>` : ""}
<script>(function(){function send(){if(window.parent!==window){window.parent.postMessage({type:'eventide-resize',height:document.body.scrollHeight},'*')}}send();window.addEventListener('load',send);new MutationObserver(send).observe(document.body,{childList:true,subtree:true,attributes:true});window.addEventListener('resize',send)})()</script>
</body></html>`;
}

// ═══════════════════════════════════════════════════════════════════
// Route handler — GET /api/agenda/[acctId]
// ═══════════════════════════════════════════════════════════════════
export async function GET(request, { params }) {
  const { acctId } = await params;

  if (!SUPABASE_URL || !SUPABASE_KEY) {
    return new Response("<h1>Agenda unavailable</h1><p>Set SUPABASE_SECRET_KEY on the server.</p>", {
      status: 500,
      headers: { "Content-Type": "text/html" },
    });
  }

  const sb = createClient(SUPABASE_URL, SUPABASE_KEY);

  try {
    const data = await loadAcctData(sb, acctId);
    const html = genAgendaHTML(
      data.sessions, data.speakers, data.event,
      data.aC, data.aL, data.aF, data.sTypes, data.tags
    );

    return new Response(html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        // Allow embedding in iframes from any origin
        "X-Frame-Options": "ALLOWALL",
        "Content-Security-Policy": "frame-ancestors *",
        // Cache for 30 seconds so rapid reloads don't hammer the DB,
        // but changes still appear within half a minute.
        // Adjust to your needs: 0 for instant, 60 for calmer.
        "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60",
      },
    });
  } catch (err) {
    console.error("Agenda route error:", err);
    return new Response("<h1>Error loading agenda</h1><p>" + err.message + "</p>", {
      status: 500,
      headers: { "Content-Type": "text/html" },
    });
  }
}
