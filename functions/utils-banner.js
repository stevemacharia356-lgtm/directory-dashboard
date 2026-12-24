// Deterministic Branded Cover Banner Generator (1400x788 WebP)
// Uses @resvg/resvg-js + bundled dejavu-fonts-ttf so Linux Cloud Functions never render blank tofu boxes.
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { Resvg } = require('@resvg/resvg-js');

const BANNER_WIDTH = 1400;
const BANNER_HEIGHT = 788;

const PALETTES = [
  { bg1: '#0f172a', bg2: '#004e92', accent: '#ea580c', pillBg: '#1e3a8a', pillBorder: '#60a5fa', glow: '#38bdf8' },
  { bg1: '#0b1f2e', bg2: '#0f4c5c', accent: '#f59e0b', pillBg: '#134e4a', pillBorder: '#5eead4', glow: '#2dd4bf' },
  { bg1: '#17153b', bg2: '#2e236c', accent: '#ea580c', pillBg: '#312e81', pillBorder: '#a5b4fc', glow: '#818cf8' },
  { bg1: '#111827', bg2: '#1d4ed8', accent: '#f97316', pillBg: '#1e40af', pillBorder: '#93c5fd', glow: '#60a5fa' },
  { bg1: '#132a13', bg2: '#1b4332', accent: '#f59e0b', pillBg: '#14532d', pillBorder: '#86efac', glow: '#4ade80' },
  { bg1: '#1e1b4b', bg2: '#0f172a', accent: '#0ea5e9', pillBg: '#1e293b', pillBorder: '#38bdf8', glow: '#38bdf8' }
];

let cachedFontFiles = null;

function getBundledFontFiles() {
  if (cachedFontFiles !== null) return cachedFontFiles;
  const files = [];
  const candidates = [
    'dejavu-fonts-ttf/ttf/DejaVuSans.ttf',
    'dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf'
  ];
  for (const modPath of candidates) {
    try {
      const resolved = require.resolve(modPath);
      if (resolved && fs.existsSync(resolved)) files.push(resolved);
    } catch (e) {
      // Fallback relative lookup inside node_modules
      const rel = path.join(__dirname, 'node_modules', modPath);
      if (fs.existsSync(rel)) files.push(rel);
    }
  }
  cachedFontFiles = files;
  return files;
}

function escapeXml(str) {
  return String(str || '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function pickPalette(seedStr) {
  const s = String(seedStr || 'kedirectory');
  let hash = 0;
  for (let i = 0; i < s.length; i++) {
    hash = ((hash << 5) - hash) + s.charCodeAt(i);
    hash |= 0;
  }
  return PALETTES[Math.abs(hash) % PALETTES.length];
}

function wrapTextLines(text, maxCharsPerLine = 22, maxLines = 3) {
  const cleaned = String(text || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return ['Local Business'];
  const words = cleaned.split(' ');
  const lines = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word.length > maxCharsPerLine ? word.slice(0, maxCharsPerLine - 1) + '…' : word;
      continue;
    }
    if ((current.length + 1 + word.length) <= maxCharsPerLine) {
      current += ' ' + word;
    } else {
      lines.push(current);
      if (lines.length >= maxLines) {
        lines[maxLines - 1] = lines[maxLines - 1].replace(/[.,;:!?…]*$/, '') + '…';
        return lines;
      }
      current = word.length > maxCharsPerLine ? word.slice(0, maxCharsPerLine - 1) + '…' : word;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

function getInitials(name) {
  const parts = String(name || 'KE')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'KE';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function buildBrandedBannerSvg({ businessName, nicheDisplay, locationDisplay, county }) {
  const cleanName = String(businessName || 'Local Business').trim().slice(0, 100);
  const cleanNiche = String(nicheDisplay || 'Local Business').trim().slice(0, 48).toUpperCase();
  const cleanLoc = String(locationDisplay || 'Kenya').trim().slice(0, 48);
  const cleanCounty = String(county || '').trim().slice(0, 40);
  const locLine = cleanCounty && !cleanLoc.toLowerCase().includes(cleanCounty.replace(/ county$/i, '').toLowerCase())
    ? `${cleanLoc}, ${cleanCounty}`
    : `${cleanLoc}, Kenya`;

  const pal = pickPalette(`${cleanNiche}|${cleanName}`);
  const lines = wrapTextLines(cleanName, cleanName.length > 34 ? 26 : 21, 3);
  const titleFontSize = lines.length >= 3 ? 62 : (cleanName.length > 26 ? 68 : 78);
  const lineHeight = Math.round(titleFontSize * 1.18);
  const startY = lines.length === 1 ? 375 : (lines.length === 2 ? 335 : 295);

  const titleSvg = lines.map((ln, idx) =>
    `<text x="108" y="${startY + idx * lineHeight}" font-family="DejaVu Sans" font-size="${titleFontSize}" font-weight="700" fill="#ffffff">${escapeXml(ln)}</text>`
  ).join('\n  ');

  const locY = startY + lines.length * lineHeight + 28;
  const pillWidth = Math.min(760, Math.max(220, cleanNiche.length * 16 + 76));
  const initials = escapeXml(getInitials(cleanName));

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${BANNER_WIDTH}" height="${BANNER_HEIGHT}" viewBox="0 0 ${BANNER_WIDTH} ${BANNER_HEIGHT}">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${pal.bg1}" />
      <stop offset="100%" stop-color="${pal.bg2}" />
    </linearGradient>
  </defs>

  <rect width="${BANNER_WIDTH}" height="${BANNER_HEIGHT}" fill="url(#bgGrad)" />

  <!-- Decorative subtle architectural shapes -->
  <circle cx="1230" cy="180" r="300" fill="${pal.glow}" fill-opacity="0.11" />
  <circle cx="1320" cy="690" r="220" fill="${pal.accent}" fill-opacity="0.13" />
  <rect x="0" y="0" width="18" height="${BANNER_HEIGHT}" fill="${pal.accent}" />
  <rect x="108" y="690" width="1184" height="2" fill="#ffffff" fill-opacity="0.16" />

  <!-- Top-left Niche Pill -->
  <rect x="108" y="96" width="${pillWidth}" height="56" rx="28" fill="${pal.pillBg}" fill-opacity="0.88" stroke="${pal.pillBorder}" stroke-width="2" />
  <text x="146" y="133" font-family="DejaVu Sans" font-size="23" font-weight="700" fill="#f8fafc" letter-spacing="1.5">${escapeXml(cleanNiche)}</text>

  <!-- Right Initials Emblem -->
  <rect x="1102" y="218" width="190" height="190" rx="34" fill="#ffffff" fill-opacity="0.10" stroke="#ffffff" stroke-opacity="0.24" stroke-width="2" />
  <text x="1197" y="340" text-anchor="middle" font-family="DejaVu Sans" font-size="74" font-weight="700" fill="#ffffff" fill-opacity="0.92">${initials}</text>

  <!-- Main Business Name -->
  ${titleSvg}

  <!-- Location Row -->
  <circle cx="122" cy="${locY - 9}" r="9" fill="${pal.accent}" />
  <text x="148" y="${locY}" font-family="DejaVu Sans" font-size="34" font-weight="400" fill="#e2e8f0">${escapeXml(locLine)}</text>

  <!-- Bottom Brand Strip -->
  <rect x="108" y="712" width="54" height="40" rx="8" fill="#0066cc" />
  <text x="135" y="741" text-anchor="middle" font-family="DejaVu Sans" font-size="22" font-weight="700" fill="#ffffff">KE</text>
  <text x="178" y="741" font-family="DejaVu Sans" font-size="25" font-weight="700" fill="#f1f5f9">kedirectory.co.ke</text>
  <text x="1292" y="741" text-anchor="end" font-family="DejaVu Sans" font-size="22" font-weight="400" fill="#cbd5e1">Kenya Business Directory &amp; Marketplace</text>
</svg>`;
}

async function generateBrandedBannerWebp({ businessName, nicheDisplay, locationDisplay, county }) {
  const fontFiles = getBundledFontFiles();
  const svg = buildBrandedBannerSvg({ businessName, nicheDisplay, locationDisplay, county });

  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: BANNER_WIDTH },
    font: {
      fontFiles,
      loadSystemFonts: false,
      defaultFontFamily: 'DejaVu Sans'
    }
  });
  const pngBuffer = resvg.render().asPng();
  const webpBuffer = await sharp(pngBuffer)
    .resize(BANNER_WIDTH, BANNER_HEIGHT, { fit: 'cover' })
    .webp({ quality: 86 })
    .toBuffer();

  return webpBuffer;
}

function slugPart(str, fallback = 'biz') {
  return String(str || fallback)
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || fallback;
}

async function generateAndUploadBrandedBanner({
  getImagesBucket,
  imagesBucket,
  directorySlug,
  businessSlug,
  businessName,
  nicheDisplay,
  locationDisplay,
  county
}) {
  const webpBuffer = await generateBrandedBannerWebp({
    businessName,
    nicheDisplay,
    locationDisplay,
    county
  });

  const safeDir = slugPart(directorySlug, 'business');
  const safeSlug = slugPart(businessSlug || businessName, 'listing');
  const objectPath = `owners/generated-banners/${safeDir}/${safeSlug}-${Date.now()}.webp`;

  const bucket = getImagesBucket();
  const file = bucket.file(objectPath);
  await file.save(webpBuffer, {
    metadata: {
      contentType: 'image/webp',
      cacheControl: 'public, max-age=31536000'
    },
    resumable: false
  });

  try {
    await file.makePublic();
  } catch (aclErr) {
    console.warn('[utils-banner] makePublic warning:', aclErr.message);
  }

  const publicUrl = `https://storage.googleapis.com/${imagesBucket}/${objectPath.split('/').map(encodeURIComponent).join('/')}`;
  const altText = `${String(businessName || 'Business').trim()} — ${String(nicheDisplay || 'Local Business').trim()} in ${String(locationDisplay || 'Kenya').trim()}`.slice(0, 140);

  return {
    url: publicUrl,
    altText,
    thumbnailSource: 'generated_banner'
  };
}

module.exports = {
  buildBrandedBannerSvg,
  generateBrandedBannerWebp,
  generateAndUploadBrandedBanner
};