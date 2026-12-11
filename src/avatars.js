// Avatars members can pick instead of uploading a photo: Melayu, Cina and
// India, each as lelaki, perempuan bertudung and perempuan tidak bertudung.
// Flat SVG drawn here, so there are no image files to host and nothing is
// fetched from elsewhere.

const SKIN = { melayu: '#d9a066', cina: '#f1c9a0', india: '#a8693c' };
const HAIR = { melayu: '#2b1a12', cina: '#16120f', india: '#1d130d' };
const GROUPS = [['melayu', 'Melayu'], ['cina', 'Cina'], ['india', 'India']];
const STYLES = [['l', 'Lelaki'], ['pt', 'Perempuan bertudung'], ['p', 'Perempuan']];
// Background and clothes in the MBS palette, varied so avatars side by side differ.
const BG = { l: '#fbec05', pt: '#ef990d', p: '#fde7a6' };
const SHIRT = { melayu: '#ea272e', cina: '#e93721', india: '#b3161c' };
const TUDUNG = { melayu: '#2f4f8a', cina: '#5a3e7a', india: '#2c6b5a' };

const AVATARS = GROUPS.flatMap(([g, gName]) => STYLES.map(([s, sName]) => ({
  code: `${g}-${s}`, group: g, style: s, label: `${gName}, ${sName.toLowerCase()}`,
})));
const CODES = new Set(AVATARS.map((a) => a.code));

function hair(group, style) {
  const c = HAIR[group];
  if (style === 'l') {
    // short hair; a side parting for variety
    return group === 'cina'
      ? `<path d="M30 44c0-14 9-22 20-22s20 8 20 22c-3-6-8-9-14-10-4 4-12 6-26 10z" fill="${c}"/>`
      : `<path d="M30 45c-1-15 8-24 20-24s21 9 20 24c-2-5-5-8-9-9-6 2-18 3-31 9z" fill="${c}"/>`;
  }
  // perempuan, tidak bertudung
  if (group === 'cina') {
    // bob with a fringe
    return `<path d="M28 62c-4-22 4-40 22-40s26 18 22 40h-6V44c-8 0-22-1-30-6v24z" fill="${c}"/>`;
  }
  if (group === 'india') {
    // long hair with a centre parting, past the shoulders
    return `<path d="M27 80c-6-30-2-58 23-58s29 28 23 58h-7c2-14 2-26-1-36-4-6-9-9-15-11-6 2-11 5-15 11-3 10-3 22-1 36z" fill="${c}"/>`;
  }
  return `<path d="M28 74c-5-26 0-52 22-52s27 26 22 52h-7c2-12 2-22 0-30-6-4-14-6-19-11-5 6-11 9-16 11-2 8-2 18 0 30z" fill="${c}"/>`;
}

// One avatar as an SVG string. size is in CSS pixels.
function avatarSvg(code, size = 40) {
  const a = AVATARS.find((x) => x.code === code);
  if (!a) return '';
  const skin = SKIN[a.group];
  const shirt = SHIRT[a.group];
  const tudung = a.style === 'pt';
  const body = tudung
    ? `<path d="M14 100c2-20 16-30 36-30s34 10 36 30z" fill="${TUDUNG[a.group]}"/>
<path d="M24 70c-6-30 6-52 26-52s32 22 26 52c-6 8-16 12-26 12s-20-4-26-12z" fill="${TUDUNG[a.group]}"/>
<path d="M33 52c0-12 7-20 17-20s17 8 17 20-7 22-17 22-17-10-17-22z" fill="${skin}"/>
<path d="M32 40c4-6 10-9 18-9s14 3 18 9" stroke="#ffffff" stroke-opacity=".35" stroke-width="3" fill="none"/>`
    : `<path d="M14 100c2-20 16-30 36-30s34 10 36 30z" fill="${shirt}"/>
<path d="M44 62h12v12c-2 3-10 3-12 0z" fill="${skin}"/>
${hair(a.group, a.style)}
<path d="M33 48c0-12 7-20 17-20s17 8 17 20-7 22-17 22-17-10-17-22z" fill="${skin}"/>
${a.style === 'l' ? hair(a.group, 'l') : a.group === 'cina' ? `<path d="M33 46c2-10 8-16 17-16s15 6 17 16c-6-4-14-6-17-6s-11 2-17 6z" fill="${HAIR.cina}"/>` : `<path d="M34 44c3-8 9-13 16-13s13 5 16 13c-5-3-10-5-16-7-6 2-11 4-16 7z" fill="${HAIR[a.group]}"/>`}`;
  const y = tudung ? 54 : 50;
  const face = `<circle cx="44" cy="${y}" r="2.2" fill="#2b1a12"/><circle cx="56" cy="${y}" r="2.2" fill="#2b1a12"/>
<path d="M45 ${y + 8}c3 3 7 3 10 0" stroke="#7a2a1a" stroke-width="2" fill="none" stroke-linecap="round"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${size}" height="${size}" role="img" aria-label="${a.label}">
<defs><clipPath id="av-${a.code}"><circle cx="50" cy="50" r="50"/></clipPath></defs>
<circle cx="50" cy="50" r="50" fill="${BG[a.style]}"/><g clip-path="url(#av-${a.code})">${body}${face}</g></svg>`;
}

module.exports = { AVATARS, CODES, GROUPS, STYLES, avatarSvg };
