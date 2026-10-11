import { ImageResponse } from 'next/og';

export const alt = 'Eventide: event management with a room-by-room schedule';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

// Geist from Google Fonts. An older user agent makes the CSS API return TrueType,
// which ImageResponse can read. Falls back to the default face if unavailable.
async function geist(weight: number) {
  try {
    const css = await (await fetch(`https://fonts.googleapis.com/css2?family=Geist:wght@${weight}`, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 6.1; rv:40.0) Gecko/20100101 Firefox/40.0' } })).text();
    const url = css.match(/src: url\((.+?)\) format\('(?:opentype|truetype)'\)/)?.[1];
    return url ? await (await fetch(url)).arrayBuffer() : null;
  } catch {
    return null;
  }
}

// A miniature of the dashboard's room timeline: rooms down the side,
// sessions drawn to scale across the day (9 AM to 5 PM).
const rooms: [string, [number, number, string, string][]][] = [
  ['Grand Ballroom', [[9, 10, 'Keynote', '#00BE99'], [10.25, 11.25, 'Ethics', '#00BE99'], [13.5, 14.5, 'Fireside', '#00BE99'], [16.25, 17, 'Close', '#00BE99']]],
  ['Room 201', [[10.25, 12.25, 'Design Systems', '#F59E0B'], [13.5, 15.5, 'Components', '#F59E0B']]],
  ['Room 102', [[10.25, 11.25, 'Cloud', '#3B82F6'], [13.5, 14.5, 'Data', '#3B82F6'], [15, 16, 'ML infra', '#3B82F6']]],
  ['Atrium', [[12.5, 13.5, 'Lunch', '#00BE99']]],
];

export default async function OpengraphImage() {
  const [regular, bold] = await Promise.all([geist(400), geist(700)]);
  const fonts = [regular && { name: 'Geist', data: regular, weight: 400 as const, style: 'normal' as const }, bold && { name: 'Geist', data: bold, weight: 700 as const, style: 'normal' as const }].filter(Boolean) as { name: string; data: ArrayBuffer; weight: 400 | 700; style: 'normal' }[];
  const laneW = 760;
  const x = (h: number) => ((h - 9) / 8) * laneW;
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: '#FFFFFF', padding: '64px 72px', fontFamily: fonts.length ? 'Geist' : 'sans-serif', color: '#09090B' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ width: 52, height: 52, borderRadius: 12, background: '#09090B', color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 30, fontWeight: 700 }}>E</div>
          <div style={{ fontSize: 36, fontWeight: 700, letterSpacing: -1 }}>Eventide</div>
        </div>
        <div style={{ display: 'flex', fontSize: 54, fontWeight: 700, letterSpacing: -2, marginTop: 36, lineHeight: 1.1, maxWidth: 900 }}>
          Run the event and publish the agenda from one workspace.
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', marginTop: 40, border: '2px solid #E4E4E7', borderRadius: 16, padding: '18px 24px' }}>
          {rooms.map(([room, blocks]) => (
            <div key={room} style={{ display: 'flex', alignItems: 'center', height: 58 }}>
              <div style={{ width: 200, fontSize: 20, fontWeight: 600, color: '#3F3F46' }}>{room}</div>
              <div style={{ position: 'relative', display: 'flex', width: laneW, height: 44 }}>
                {blocks.map(([a, b, t, c]) => (
                  <div key={t} style={{ position: 'absolute', left: x(a) + 2, width: x(b) - x(a) - 4, top: 0, bottom: 0, background: c + '2E', border: `2px solid ${c}`, borderRadius: 8, display: 'flex', alignItems: 'center', padding: '0 10px', fontSize: 18, fontWeight: 600, color: '#18181B', overflow: 'hidden', whiteSpace: 'nowrap' }}>{t}</div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    ),
    fonts.length ? { ...size, fonts } : size,
  );
}
