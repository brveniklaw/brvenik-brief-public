// Draws a cover image (SVG) for a story that has no photo yet: the desk's colour,
// the headline and the Brief's name. Editors can replace it with a real photo.
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function wrap(text, max) {
  const words = String(text).split(/\s+/); const lines = []; let line = '';
  for (const w of words) {
    if ((line + ' ' + w).trim().length > max) { if (line) lines.push(line); line = w; } else line = (line + ' ' + w).trim();
  }
  if (line) lines.push(line);
  return lines;
}
function hash(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }
export function coverSvg({ title, label = '', color = '#e2161d' }) {
  let lines = wrap(title, 26);
  let size = 64;
  if (lines.length > 4) { lines = wrap(title, 34); size = 50; }
  if (lines.length > 5) { lines = lines.slice(0, 5); lines[4] = lines[4].replace(/\s*\S*$/, '…'); }
  const h = hash(title);
  const circles = Array.from({ length: 6 }, (_, i) => {
    const x = 760 + ((h >> (i * 3)) % 420), y = 60 + ((h >> (i * 2 + 1)) % 560), r = 40 + ((h >> i) % 160);
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" opacity="${(0.04 + (i % 3) * 0.03).toFixed(2)}"/>`;
  }).join('');
  const startY = 330 - ((lines.length - 1) * size * 1.15) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675" viewBox="0 0 1200 675">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${color}"/><stop offset="1" stop-color="#0b0b0b"/></linearGradient></defs>
<rect width="1200" height="675" fill="url(#g)"/>${circles}
<rect x="64" y="72" width="8" height="64" fill="#e2161d"/>
<text x="88" y="98" font-family="Oswald, Arial Narrow, Arial, sans-serif" font-size="26" letter-spacing="3" fill="#fff" opacity=".85">${esc(label.toUpperCase())}</text>
<text x="88" y="128" font-family="Inter, Arial, sans-serif" font-size="18" fill="#fff" opacity=".6">THE BRVENIK BRIEF</text>
${lines.map((l, i) => `<text x="64" y="${Math.round(startY + i * size * 1.15)}" font-family="PT Serif, Georgia, serif" font-weight="700" font-size="${size}" fill="#fff">${esc(l)}</text>`).join('\n')}
<rect x="64" y="600" width="1072" height="1" fill="#fff" opacity=".3"/>
<text x="64" y="636" font-family="Inter, Arial, sans-serif" font-size="18" fill="#fff" opacity=".7">Illustration made by the newsroom · The Pursuit of Truth</text>
</svg>`;
}
