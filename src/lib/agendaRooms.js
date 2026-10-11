// "By room" layout for the exported public agenda: one row per room across
// the day, each session drawn as a block whose width is its real duration.
// Shared by the in-app preview (src/app/page.jsx) and the live embed route.

const toMin = (t) => { const [h, m] = (t || "0:0").split(":").map(Number); return (h || 0) * 60 + (m || 0); };
const fmt = (t) => { const [h, m] = (t || "").split(":"); const hr = parseInt(h); if (isNaN(hr)) return t || ""; return (hr % 12 === 0 ? 12 : hr % 12) + ":" + m + " " + (hr >= 12 ? "PM" : "AM"); };
const hourLabel = (h) => (h % 12 === 0 ? 12 : h % 12) + " " + (h >= 12 ? "PM" : "AM");
const esc = (s) => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function agendaRoomsHTML(sorted, speakers, sTypes, tags, c, br, features, dateHeaderStyle) {
  const dates = [...new Set(sorted.map((s) => s.date))];
  const r = parseInt(br) > 8 ? "8px" : br;
  const css = `<style>.er-head,.er-row{display:grid;grid-template-columns:128px 1fr}.er-row{min-height:88px;border-top:1px solid ${c.border}}.er-blk.agenda-card{position:absolute;top:6px;bottom:6px;padding:6px 8px!important;overflow:hidden;font-size:12px;line-height:1.35;color:${c.text};border-radius:${r}}.er-t{font-weight:500;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.er-m{color:${c.textDim};white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.er-room{display:flex;align-items:center;font-size:13px;font-weight:600;color:${c.text};padding-right:10px;min-width:0}.er-room span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.er-t{overflow-wrap:break-word;hyphens:auto}.er-t.short{-webkit-line-clamp:3}@media(max-width:600px){.er-head,.er-row{grid-template-columns:84px 1fr}.er-room{font-size:12px}.er-room span{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}}</style>`;
  return dates.map((date) => {
    const ds = sorted.filter((s) => s.date === date && s.startTime && s.endTime);
    if (!ds.length) return "";
    // Same room order as the in-app timeline: first use across the event (date, start, id).
    const used = new Set(ds.map((s) => s.room || "Unassigned"));
    const rooms = [...new Set([...sorted].filter((s) => s.startTime).sort((a, b) => (a.date || "").localeCompare(b.date || "") || a.startTime.localeCompare(b.startTime) || String(a.id).localeCompare(String(b.id))).map((s) => s.room || "Unassigned"))].filter((r) => used.has(r));
    const h0 = Math.floor(Math.min(...ds.map((s) => toMin(s.startTime))) / 60);
    const h1 = Math.max(h0 + 1, Math.ceil(Math.max(...ds.map((s) => toMin(s.endTime))) / 60));
    const span = (h1 - h0) * 60;
    const pct = (m) => ((m - h0 * 60) / span) * 100;
    const hourW = 100 / (h1 - h0);
    const dl = new Date(date + "T12:00:00").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
    const ticks = Array.from({ length: h1 - h0 + 1 }, (_, i) => `<span style="position:absolute;bottom:4px;left:${i * hourW}%;transform:translateX(${i === 0 ? "0" : i === h1 - h0 ? "-100%" : "-50%"});font-size:12px;color:${c.textDim};white-space:nowrap">${hourLabel(h0 + i)}</span>`).join("");
    const rows = rooms.map((room) => {
      const blocks = ds.filter((s) => (s.room || "Unassigned") === room).map((s) => {
        const tc = (sTypes || []).find((x) => x.value === s.type)?.color || c.accent;
        const sTags = (s.tags || []).map((tid) => (tags || []).find((x) => x.id === tid)).filter(Boolean);
        const spk = (s.speakers || []).map((id) => (speakers || []).find((x) => x.id === id)).filter(Boolean);
        const a = toMin(s.startTime), b = toMin(s.endTime);
        return `<div data-title="${esc(s.title.toLowerCase())}" data-tags="${esc(sTags.map((t) => t.label.toLowerCase()).join(","))}" data-type="${esc(s.type)}" data-breakout="${esc(s.breakoutNum || "")}" data-time="${s.startTime}" title="${esc(s.title)}, ${fmt(s.startTime)} to ${fmt(s.endTime)}" class="er-blk agenda-card" style="left:calc(${pct(a)}% + 2px);width:calc(${pct(b) - pct(a)}% - 4px);background:color-mix(in srgb, ${tc} 16%, ${c.surface});border:1px solid color-mix(in srgb, ${tc} 60%, ${c.surface})">
          <div class="er-t${b - a <= 60 ? " short" : ""}">${esc(s.title)}</div>
          <div class="er-m">${b - a < 90 ? fmt(s.startTime) : fmt(s.startTime) + " – " + fmt(s.endTime)}</div>
          ${features.showSpeakers && spk.length && b - a >= 90 ? `<div class="er-m">${spk.map((x) => esc(x.name)).join(", ")}</div>` : ""}
        </div>`;
      }).join("");
      return `<div class="er-row"><div class="er-room"><span>${esc(room)}</span></div><div style="position:relative;background-image:linear-gradient(to right,${c.border} 1px,transparent 1px);background-size:${hourW}% 100%">${blocks}</div></div>`;
    }).join("");
    return css + `<div class="time-slot" style="margin-bottom:28px">${features.showDateHeaders ? `<div style="${dateHeaderStyle}">${dl}</div>` : ""}<div style="overflow-x:auto;-webkit-overflow-scrolling:touch"><div style="min-width:640px"><div class="er-head" style="height:26px"><div></div><div style="position:relative">${ticks}</div></div>${rows}</div></div></div>`;
  }).join("");
}
