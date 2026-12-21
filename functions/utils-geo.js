// Shared Geo, Google Maps Link Resolver, Kenya Town->County Lookup & SSRF-Safe Web Fetcher
const dns = require('dns').promises;
const net = require('net');

// ~200 Kenyan Towns, Trading Centers & Estates -> Official County
const KENYA_TOWN_COUNTY_MAP = {
  // Lamu County
  'hindi': 'Lamu County',
  'lamu': 'Lamu County',
  'lamu town': 'Lamu County',
  'shela': 'Lamu County',
  'mokowe': 'Lamu County',
  'mpeketoni': 'Lamu County',
  'kiunga': 'Lamu County',
  'faza': 'Lamu County',
  'witu': 'Lamu County',
  'patte': 'Lamu County',
  'pate': 'Lamu County',

  // Mombasa County
  'mombasa': 'Mombasa County',
  'nyali': 'Mombasa County',
  'bamburi': 'Mombasa County',
  'shanzu': 'Mombasa County',
  'likoni': 'Mombasa County',
  'changamwe': 'Mombasa County',
  'kisauni': 'Mombasa County',
  'tudor': 'Mombasa County',
  'mvita': 'Mombasa County',
  'kongowea': 'Mombasa County',
  'jomvu': 'Mombasa County',

  // Kwale County
  'diani': 'Kwale County',
  'diani beach': 'Kwale County',
  'ukunda': 'Kwale County',
  'kwale': 'Kwale County',
  'msambweni': 'Kwale County',
  'lunga lunga': 'Kwale County',
  'shimoni': 'Kwale County',
  'tiwi': 'Kwale County',
  'kinango': 'Kwale County',

  // Kilifi County
  'kilifi': 'Kilifi County',
  'malindi': 'Kilifi County',
  'watamu': 'Kilifi County',
  'mtwapa': 'Kilifi County',
  'mariakani': 'Kilifi County',
  'mazeras': 'Kilifi County',
  'kaloleni': 'Kilifi County',
  'kikambala': 'Kilifi County',
  'vipingo': 'Kilifi County',
  'takaungu': 'Kilifi County',
  'magarini': 'Kilifi County',
  'gongoni': 'Kilifi County',

  // Tana River County
  'hola': 'Tana River County',
  'garsen': 'Tana River County',
  'bura': 'Tana River County',
  'madogo': 'Tana River County',

  // Taita-Taveta County
  'voi': 'Taita-Taveta County',
  'taveta': 'Taita-Taveta County',
  'wundanyi': 'Taita-Taveta County',
  'mwatate': 'Taita-Taveta County',
  'maungu': 'Taita-Taveta County',

  // Nairobi County
  'nairobi': 'Nairobi County',
  'westlands': 'Nairobi County',
  'kilimani': 'Nairobi County',
  'karen': 'Nairobi County',
  'kasarani': 'Nairobi County',
  'embakasi': 'Nairobi County',
  'langata': 'Nairobi County',
  'kileleshwa': 'Nairobi County',
  'lavington': 'Nairobi County',
  'runda': 'Nairobi County',
  'gigiri': 'Nairobi County',
  'south b': 'Nairobi County',
  'south c': 'Nairobi County',
  'eastleigh': 'Nairobi County',
  'donholm': 'Nairobi County',
  'buruburu': 'Nairobi County',
  'umoja': 'Nairobi County',
  'roysambu': 'Nairobi County',
  'kahawa': 'Nairobi County',
  'kahawa west': 'Nairobi County',
  'utawala': 'Nairobi County',
  'upper hill': 'Nairobi County',
  'parklands': 'Nairobi County',
  'kawangware': 'Nairobi County',
  'kibera': 'Nairobi County',
  'zimmerman': 'Nairobi County',

  // Kiambu County
  'kiambu': 'Kiambu County',
  'thika': 'Kiambu County',
  'ruiru': 'Kiambu County',
  'ruaka': 'Kiambu County',
  'kikuyu': 'Kiambu County',
  'limuru': 'Kiambu County',
  'juja': 'Kiambu County',
  'kinoo': 'Kiambu County',
  'banana': 'Kiambu County',
  'karuri': 'Kiambu County',
  'githunguri': 'Kiambu County',
  'gatundu': 'Kiambu County',
  'kabete': 'Kiambu County',
  'tigoni': 'Kiambu County',
  'kiambutown': 'Kiambu County',
  'kahawa sukari': 'Kiambu County',
  'membley': 'Kiambu County',

  // Kajiado County
  'kajiado': 'Kajiado County',
  'kitengela': 'Kajiado County',
  'ongata rongai': 'Kajiado County',
  'rongai': 'Kajiado County',
  'ngong': 'Kajiado County',
  'kiserian': 'Kajiado County',
  'namanga': 'Kajiado County',
  'bissil': 'Kajiado County',
  'loitokitok': 'Kajiado County',
  'isinya': 'Kajiado County',

  // Machakos County
  'machakos': 'Machakos County',
  'athi river': 'Machakos County',
  'mlolongo': 'Machakos County',
  'syokimau': 'Machakos County',
  'kangundo': 'Machakos County',
  'tala': 'Machakos County',
  'matuu': 'Machakos County',
  'joska': 'Machakos County',
  'kamulu': 'Machakos County',

  // Makueni County
  'wote': 'Makueni County',
  'mtito andei': 'Makueni County',
  'emali': 'Makueni County',
  'makindu': 'Makueni County',
  'kibwezi': 'Makueni County',
  'sultan hamud': 'Makueni County',

  // Kitui County
  'kitui': 'Kitui County',
  'mwingi': 'Kitui County',
  'mutomo': 'Kitui County',

  // Nakuru County
  'nakuru': 'Nakuru County',
  'naivasha': 'Nakuru County',
  'gilgil': 'Nakuru County',
  'molo': 'Nakuru County',
  'njoro': 'Nakuru County',
  'subukia': 'Nakuru County',
  'salgaa': 'Nakuru County',
  'mai mahiu': 'Nakuru County',

  // Uasin Gishu County
  'eldoret': 'Uasin Gishu County',
  'turbo': 'Uasin Gishu County',
  'burnt forest': 'Uasin Gishu County',
  'ziwa': 'Uasin Gishu County',
  'moiben': 'Uasin Gishu County',

  // Kisumu County
  'kisumu': 'Kisumu County',
  'ahero': 'Kisumu County',
  'maseno': 'Kisumu County',
  'muhoroni': 'Kisumu County',
  'kondele': 'Kisumu County',
  'milimani': 'Kisumu County',

  // Nyeri County
  'nyeri': 'Nyeri County',
  'karatina': 'Nyeri County',
  'othaya': 'Nyeri County',
  'naro moru': 'Nyeri County',
  'mweiga': 'Nyeri County',
  'chaka': 'Nyeri County',

  // Kirinyaga County
  'kerugoya': 'Kirinyaga County',
  'kutus': 'Kirinyaga County',
  'sagana': 'Kirinyaga County',
  'mwea': 'Kirinyaga County',
  'wanguru': 'Kirinyaga County',

  // Murang'a County
  'muranga': "Murang'a County",
  "murang'a": "Murang'a County",
  'kenol': "Murang'a County",
  'makuyu': "Murang'a County",
  'maragua': "Murang'a County",
  'kangema': "Murang'a County",

  // Nyandarua County
  'ol kalou': 'Nyandarua County',
  'engineer': 'Nyandarua County',
  'njabini': 'Nyandarua County',

  // Laikipia County
  'nanyuki': 'Laikipia County',
  'nyahururu': 'Laikipia County',
  'rumuruti': 'Laikipia County',
  'dol dol': 'Laikipia County',

  // Meru & Tharaka-Nithi
  'meru': 'Meru County',
  'maua': 'Meru County',
  'nkubu': 'Meru County',
  'timau': 'Meru County',
  'makutano': 'Meru County',
  'chuka': 'Tharaka-Nithi County',
  'kathwana': 'Tharaka-Nithi County',
  'marimanti': 'Tharaka-Nithi County',

  // Embu County
  'embu': 'Embu County',
  'runyenjes': 'Embu County',
  'siakago': 'Embu County',

  // North Eastern
  'garissa': 'Garissa County',
  'dadaab': 'Garissa County',
  'wajir': 'Wajir County',
  'mandera': 'Mandera County',
  'marsabit': 'Marsabit County',
  'moyale': 'Marsabit County',
  'isiolo': 'Isiolo County',

  // Rift Valley North/South
  'kitale': 'Trans-Nzoia County',
  'kapsabet': 'Nandi County',
  'nandi hills': 'Nandi County',
  'iten': 'Elgeyo-Marakwet County',
  'kabarnet': 'Baringo County',
  'eldama ravine': 'Baringo County',
  'marigat': 'Baringo County',
  'kapenguria': 'West Pokot County',
  'makutano west pokot': 'West Pokot County',
  'lodwar': 'Turkana County',
  'kakuma': 'Turkana County',
  'maralal': 'Samburu County',
  'kericho': 'Kericho County',
  'litein': 'Kericho County',
  'londiani': 'Kericho County',
  'bomet': 'Bomet County',
  'sotik': 'Bomet County',
  'narok': 'Narok County',
  'kilgoris': 'Narok County',

  // Western Kenya
  'kakamega': 'Kakamega County',
  'mumias': 'Kakamega County',
  'malava': 'Kakamega County',
  'bungoma': 'Bungoma County',
  'webuye': 'Bungoma County',
  'kimilili': 'Bungoma County',
  'busia': 'Busia County',
  'malaba': 'Busia County',
  'vihiga': 'Vihiga County',
  'mbale': 'Vihiga County',
  'luanda': 'Vihiga County',

  // Nyanza
  'siaya': 'Siaya County',
  'bondo': 'Siaya County',
  'ugunja': 'Siaya County',
  'homa bay': 'Homa Bay County',
  'homabay': 'Homa Bay County',
  'mbita': 'Homa Bay County',
  'oyugis': 'Homa Bay County',
  'kendu bay': 'Homa Bay County',
  'migori': 'Migori County',
  'kehancha': 'Migori County',
  'awendo': 'Migori County',
  'rongo': 'Migori County',
  'kisii': 'Kisii County',
  'suneka': 'Kisii County',
  'ogembo': 'Kisii County',
  'nyamira': 'Nyamira County',
  'keroka': 'Nyamira County'
};

const ALLOWED_GOOGLE_MAP_HOSTS = new Set([
  'maps.app.goo.gl',
  'goo.gl',
  'g.co',
  'maps.google.com',
  'www.google.com',
  'google.com',
  'maps.google.co.ke',
  'www.google.co.ke',
  'share.google',
  'consent.google.com'
]);

const KENYA_BOUNDS = {
  minLat: -5.2,
  maxLat: 5.5,
  minLng: 33.5,
  maxLng: 42.2
};
function isHindiLocation(locationText) {
  return /\bhindi\b/i.test(String(locationText || ''));
}

function lookupKenyaCounty(locationText) {
  const raw = String(locationText || '').trim();
  if (!raw) return '';
  if (isHindiLocation(raw)) return 'Lamu County';

  const normalized = raw
    .toLowerCase()
    .replace(/\btown\b|\bkenya\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (KENYA_TOWN_COUNTY_MAP[normalized]) {
    return KENYA_TOWN_COUNTY_MAP[normalized];
  }

  for (const [townKey, county] of Object.entries(KENYA_TOWN_COUNTY_MAP)) {
    if (normalized === townKey || new RegExp(`\\b${townKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(normalized)) {
      return county;
    }
  }
  return '';
}

function isWithinKenyaBounds(lat, lng) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= KENYA_BOUNDS.minLat &&
    lat <= KENYA_BOUNDS.maxLat &&
    lng >= KENYA_BOUNDS.minLng &&
    lng <= KENYA_BOUNDS.maxLng
  );
}

// Guard against Google's default US server (Iowa us-central1) viewport center in HTML fallbacks
function isUsServerCenterFallback(lat, lng) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= 40.5 && lat <= 42.6 &&
    lng >= -94.5 && lng <= -92.0
  );
}

function isValidCoordPair(lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  if (Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001) return false;
  return true;
}

function safeDecode(str) {
  try {
    return decodeURIComponent(str);
  } catch (e) {
    return str;
  }
}

function extractPlaceName(urlStr) {
  const placeMatch = String(urlStr || '').match(/\/maps\/place\/([^/@?]+)/i);
  if (placeMatch && placeMatch[1]) {
    try {
      const decoded = decodeURIComponent(placeMatch[1].replace(/\+/g, ' ')).trim();
      if (decoded && !/^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(decoded)) {
        return decoded.slice(0, 120);
      }
    } catch (e) {}
  }
  return '';
}

function parseGoogleMapsUrl(rawUrl, depth = 0) {
  const urlStr = String(rawUrl || '').trim();
  if (!urlStr || depth > 2) return null;

  // Unwrap consent.google.com?continue=... or google.com/url?q=...
  try {
    const parsedObj = new URL(urlStr);
    const wrapped = parsedObj.searchParams.get('continue') || parsedObj.searchParams.get('url');
    if (wrapped && /google\./i.test(wrapped)) {
      const fromWrapped = parseGoogleMapsUrl(wrapped, depth + 1);
      if (fromWrapped) return fromWrapped;
    }
  } catch (e) {}

  const candidates = [urlStr, safeDecode(urlStr)];
  let lat = null;
  let lng = null;

  for (const s of candidates) {
    if (lat !== null && lng !== null) break;

    // Priority 1: Exact pin (!3dLAT!4dLNG)
    const pinMatch = s.match(/!3d(-?\d{1,3}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/);
    if (pinMatch) {
      const pLat = Number(pinMatch[1]);
      const pLng = Number(pinMatch[2]);
      if (isValidCoordPair(pLat, pLng)) {
        lat = pLat;
        lng = pLng;
        break;
      }
    }

    // Priority 2: Dropped pin in /maps/search/LAT,+LNG or /maps/place/LAT,+LNG
    const pathPinMatch = s.match(/\/maps\/(?:search|place)\/(?:loc:)?(-?\d{1,3}(?:\.\d+)?)\s*(?:,|%2C)\s*(?:\+|%2B|%20|\s)*(-?\d{1,3}(?:\.\d+)?)/i);
    if (pathPinMatch) {
      const pLat = Number(pathPinMatch[1]);
      const pLng = Number(pathPinMatch[2]);
      if (isValidCoordPair(pLat, pLng)) {
        lat = pLat;
        lng = pLng;
        break;
      }
    }

    // Priority 3: Query params (?q=loc:LAT,+LNG / ll= / query= / center= / destination= / sll=)
    const qMatch = s.match(/[?&](?:q|ll|query|center|destination|sll)=(?:loc:)?(-?\d{1,3}(?:\.\d+)?)\s*(?:,|%2C)\s*(?:\+|%2B|%20|\s)*(-?\d{1,3}(?:\.\d+)?)/i);
    if (qMatch) {
      const pLat = Number(qMatch[1]);
      const pLng = Number(qMatch[2]);
      if (isValidCoordPair(pLat, pLng)) {
        lat = pLat;
        lng = pLng;
        break;
      }
    }

    // Priority 3b: Query param separated purely by + or space (?q=loc:-2.388328+40.697368)
    const qPlusMatch = s.match(/[?&](?:q|ll|query|destination)=loc:(-?\d{1,3}(?:\.\d+)?)(?:\+|%2B|\s+)(-?\d{1,3}(?:\.\d+)?)/i);
    if (qPlusMatch) {
      const pLat = Number(qPlusMatch[1]);
      const pLng = Number(qPlusMatch[2]);
      if (isValidCoordPair(pLat, pLng)) {
        lat = pLat;
        lng = pLng;
        break;
      }
    }

    // Priority 4: Viewport center (@LAT,LNG)
    const atMatch = s.match(/@(-?\d{1,3}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/);
    if (atMatch) {
      const pLat = Number(atMatch[1]);
      const pLng = Number(atMatch[2]);
      if (isValidCoordPair(pLat, pLng)) {
        lat = pLat;
        lng = pLng;
        break;
      }
    }
  }

  if (!isValidCoordPair(lat, lng)) {
    return null;
  }

  return {
    lat: Math.round(lat * 1000000) / 1000000,
    lng: Math.round(lng * 1000000) / 1000000,
    suggestedName: extractPlaceName(urlStr)
  };
}

function isAllowedGoogleMapUrl(urlStr) {
  try {
    const parsed = new URL(String(urlStr || '').trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_GOOGLE_MAP_HOSTS.has(host) || host.endsWith('.google.com') || host.endsWith('.google.co.ke');
  } catch (e) {
    return false;
  }
}

function extractCoordsFromMapsHtml(html) {
  const raw = String(html || '');
  if (!raw) return null;

  let suggestedName = '';
  const titleMatch = raw.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
  if (titleMatch && titleMatch[1]) {
    suggestedName = titleMatch[1].replace(/\s*[-·]\s*Google Maps.*$/i, '').trim().slice(0, 120);
  }

  // Fallback 1: exact pin marker inside staticmap / og:image (never the US server center!)
  const markerMatch = raw.match(/markers=[^"'&\s<>]*?(-?\d{1,3}\.\d{3,})(?:%2C|,)(\+|-|%2B)?(\d{1,3}\.\d{3,})/i);
  if (markerMatch) {
    const lat = Number(markerMatch[1]);
    const sign = markerMatch[2] === '-' ? -1 : 1;
    const lng = sign * Number(markerMatch[3]);
    if (isValidCoordPair(lat, lng) && !isUsServerCenterFallback(lat, lng)) {
      return {
        lat: Math.round(lat * 1000000) / 1000000,
        lng: Math.round(lng * 1000000) / 1000000,
        suggestedName: /^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(suggestedName) ? '' : suggestedName
      };
    }
  }

  // Fallback 2: decimal coordinates right inside og:title or og:description
  const metaTexts = [
    suggestedName,
    (raw.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i) || [])[1] || ''
  ];
  for (const txt of metaTexts) {
    const m = String(txt || '').match(/(-?\d{1,3}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})/);
    if (m) {
      const lat = Number(m[1]);
      const lng = Number(m[2]);
      if (isValidCoordPair(lat, lng) && !isUsServerCenterFallback(lat, lng)) {
        return {
          lat: Math.round(lat * 1000000) / 1000000,
          lng: Math.round(lng * 1000000) / 1000000,
          suggestedName: ''
        };
      }
    }
  }

  // Fallback 3: embedded Google Maps URL with exact pin inside HTML
  const embedMatches = raw.match(/https:\/\/(?:www\.)?google\.com\/maps\/[^"'\s<>\\]+/gi) || [];
  for (const u of embedMatches) {
    const parsed = parseGoogleMapsUrl(u.replace(/\\u0026/g, '&').replace(/&amp;/g, '&'));
    if (parsed && !isUsServerCenterFallback(parsed.lat, parsed.lng)) {
      return parsed;
    }
  }

  // Fallback 4: staticmap center ONLY if clearly NOT the Iowa us-central1 server fallback
  const metaCenter = raw.match(/center=(-?\d{1,3}\.\d{3,})(?:%2C|,)\s*(?:\+|%2B)?(-?\d{1,3}\.\d{3,})/i);
  if (metaCenter) {
    const lat = Number(metaCenter[1]);
    const lng = Number(metaCenter[2]);
    if (isValidCoordPair(lat, lng) && !isUsServerCenterFallback(lat, lng) && isWithinKenyaBounds(lat, lng)) {
      return {
        lat: Math.round(lat * 1000000) / 1000000,
        lng: Math.round(lng * 1000000) / 1000000,
        suggestedName
      };
    }
  }

  return null;
}

async function resolveGoogleMapUrl(rawUrl) {
  const inputUrl = String(rawUrl || '').trim();
  if (!isAllowedGoogleMapUrl(inputUrl)) {
    throw new Error('Please paste a valid Google Maps link (e.g., https://maps.app.goo.gl/... or https://www.google.com/maps/...).');
  }

  const direct = parseGoogleMapsUrl(inputUrl);
  if (direct) {
    return {
      ...direct,
      resolvedUrl: inputUrl,
      outsideKenyaWarning: !isWithinKenyaBounds(direct.lat, direct.lng)
    };
  }

  let currentUrl = inputUrl;
  let lastHtml = '';

  for (let hop = 0; hop < 7; hop++) {
    if (!isAllowedGoogleMapUrl(currentUrl)) {
      throw new Error('Redirect pointed outside allowed Google Maps domains.');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    let resp;
    try {
      resp = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml',
          'Accept-Language': 'en-KE,en;q=0.9'
        },
        signal: controller.signal
      });
    } finally {
      clearTimeout(timer);
    }

    if (resp.status >= 300 && resp.status < 400) {
      const loc = resp.headers.get('location');
      if (!loc) break;
      const nextUrl = new URL(loc, currentUrl).toString();
      currentUrl = nextUrl;

      const parsedFromLoc = parseGoogleMapsUrl(currentUrl);
      if (parsedFromLoc) {
        return {
          ...parsedFromLoc,
          resolvedUrl: currentUrl,
          outsideKenyaWarning: !isWithinKenyaBounds(parsedFromLoc.lat, parsedFromLoc.lng)
        };
      }
      continue;
    }

    if (resp.ok) {
      lastHtml = (await resp.text().catch(() => '')).slice(0, 350000);
    }
    break;
  }

  if (lastHtml) {
    const htmlCoords = extractCoordsFromMapsHtml(lastHtml);
    if (htmlCoords) {
      return {
        ...htmlCoords,
        resolvedUrl: currentUrl,
        outsideKenyaWarning: !isWithinKenyaBounds(htmlCoords.lat, htmlCoords.lng)
      };
    }
  }

  throw new Error('Could not read exact pin coordinates from that short link. In Google Maps Share, copy the displayed coordinates (e.g. -2.388328, 40.697368) and enter them directly into Latitude & Longitude.');
}

// =========================================================================
// SSRF PROTECTION FOR GENERAL PUBLIC WEBPAGE AUTO-FILL
// =========================================================================
function isBlockedIpAddress(ip) {
  if (!ip) return true;
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // Cloud Metadata / Link-local
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // Multicast / Reserved
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // Unique local
    if (lower.startsWith('fe80')) return true; // Link-local
    if (lower.startsWith('::ffff:')) {
      return isBlockedIpAddress(lower.slice(7));
    }
    return false;
  }
  return true;
}

async function assertSafePublicHost(urlObj) {
  if (urlObj.protocol !== 'https:' && urlObj.protocol !== 'http:') {
    throw new Error('Only http/https URLs are supported.');
  }
  const host = urlObj.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Private or internal hostnames are blocked.');
  }
  if (net.isIP(host)) {
    if (isBlockedIpAddress(host)) throw new Error('Private IP addresses are blocked.');
    return;
  }
  const records = await dns.lookup(host, { all: true });
  if (!records || records.length === 0) {
    throw new Error('Could not resolve hostname.');
  }
  for (const rec of records) {
    if (isBlockedIpAddress(rec.address)) {
      throw new Error('URL resolves to a restricted network address.');
    }
  }
}

function isLoginWalledSocialHost(urlStr) {
  try {
    const host = new URL(urlStr).hostname.toLowerCase();
    return (
      host.includes('facebook.com') ||
      host === 'fb.com' ||
      host.endsWith('.fb.com') ||
      host.includes('instagram.com') ||
      host.includes('linkedin.com') ||
      host.includes('tiktok.com')
    );
  } catch (e) {
    return false;
  }
}

function extractReadablePageSignals(html, pageUrl) {
  const raw = String(html || '');

  const getTagText = (re) => {
    const m = raw.match(re);
    return m && m[1] ? m[1].replace(/\s+/g, ' ').trim() : '';
  };

  const title = getTagText(/<title[^>]*>([\s\S]*?)<\/title>/i).slice(0, 200);
  const metaDesc = (
    getTagText(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) ||
    getTagText(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i) ||
    getTagText(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i)
  ).slice(0, 400);

  const jsonLdBlocks = [];
  const ldRegex = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let ldMatch;
  while ((ldMatch = ldRegex.exec(raw)) !== null && jsonLdBlocks.length < 4) {
    const chunk = String(ldMatch[1] || '').trim().slice(0, 2500);
    if (chunk) jsonLdBlocks.push(chunk);
  }

  const telLinks = [];
  const mailtoLinks = [];
  const waLinks = [];
  const socialLinks = { facebook: '', instagram: '', twitter: '' };

  const hrefRegex = /href=["']([^"']+)["']/gi;
  let hrefMatch;
  while ((hrefMatch = hrefRegex.exec(raw)) !== null) {
    const h = String(hrefMatch[1] || '').trim();
    if (!h) continue;
    if (/^tel:/i.test(h) && telLinks.length < 5) {
      telLinks.push(h.replace(/^tel:/i, '').trim());
    } else if (/^mailto:/i.test(h) && mailtoLinks.length < 5) {
      mailtoLinks.push(h.replace(/^mailto:/i, '').split('?')[0].trim());
    } else if (/wa\.me|api\.whatsapp\.com/i.test(h) && waLinks.length < 4) {
      waLinks.push(h);
    } else if (!socialLinks.facebook && /https?:\/\/(?:www\.)?facebook\.com\/[a-zA-Z0-9._-]+/i.test(h)) {
      socialLinks.facebook = h.split('?')[0];
    } else if (!socialLinks.instagram && /https?:\/\/(?:www\.)?instagram\.com\/[a-zA-Z0-9._-]+/i.test(h)) {
      socialLinks.instagram = h.split('?')[0];
    } else if (!socialLinks.twitter && /https?:\/\/(?:www\.)?(?:twitter\.com|x\.com)\/[a-zA-Z0-9_]+/i.test(h)) {
      socialLinks.twitter = h.split('?')[0];
    }
  }

  const cleanText = raw
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr|br|section|article|footer|header)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 4500);

  return {
    pageUrl,
    title,
    metaDesc,
    jsonLdBlocks,
    telLinks: Array.from(new Set(telLinks)),
    mailtoLinks: Array.from(new Set(mailtoLinks)),
    waLinks: Array.from(new Set(waLinks)),
    socialLinks,
    cleanText
  };
}

async function fetchSafePublicWebpage(rawUrl) {
  let currentUrl = String(rawUrl || '').trim();
  if (!currentUrl) throw new Error('URL is required.');

  if (isLoginWalledSocialHost(currentUrl)) {
    return {
      blockedBySite: true,
      reason: 'Social platforms (Facebook/Instagram/TikTok) block automated page reading. Copy the About / Bio text from that page and paste it right into this box instead!'
    };
  }

  for (let hop = 0; hop < 4; hop++) {
    const parsed = new URL(currentUrl);
    await assertSafePublicHost(parsed);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8500);
    let resp;
    try {
      resp = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; KedirectoryBot/1.0; +https://kedirectory.co.ke)',
          'Accept': 'text/html,application/xhtml+xml,text/plain'
        },
        signal: controller.signal
      });
    } finally {
      clearTimeout(timer);
    }

    if (resp.status >= 300 && resp.status < 400) {
      const loc = resp.headers.get('location');
      if (!loc) break;
      currentUrl = new URL(loc, currentUrl).toString();
      if (isLoginWalledSocialHost(currentUrl)) {
        return {
          blockedBySite: true,
          reason: 'This link redirected to a login-walled social page. Copy the About / Bio text from the page and paste it here instead!'
        };
      }
      continue;
    }

    if (resp.status === 401 || resp.status === 403 || resp.status === 429) {
      return {
        blockedBySite: true,
        reason: `This website blocked automated reading (HTTP ${resp.status}). Copy the business details text from the page and paste it here instead!`
      };
    }

    if (!resp.ok) {
      throw new Error(`Website returned HTTP ${resp.status}.`);
    }

    const ctype = (resp.headers.get('content-type') || '').toLowerCase();
    if (ctype && !ctype.includes('text/html') && !ctype.includes('application/xhtml') && !ctype.includes('text/plain')) {
      throw new Error('URL does not point to a readable webpage.');
    }

    const reader = resp.body && resp.body.getReader ? resp.body.getReader() : null;
    let html = '';
    if (reader) {
      const decoder = new TextDecoder('utf-8', { fatal: false });
      let totalBytes = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        totalBytes += value.byteLength;
        html += decoder.decode(value, { stream: true });
        if (totalBytes >= 1500000) {
          await reader.cancel().catch(() => {});
          break;
        }
      }
      html += decoder.decode();
    } else {
      html = (await resp.text()).slice(0, 1500000);
    }

    const signals = extractReadablePageSignals(html, currentUrl);
    if (!signals.cleanText || signals.cleanText.length < 40) {
      return {
        blockedBySite: true,
        reason: 'Could not read visible text from that webpage (it may require JavaScript or login). Copy and paste the text from the page here instead!'
      };
    }

    return {
      blockedBySite: false,
      signals
    };
  }

  throw new Error('Too many redirects while loading URL.');
}

// In-memory per-UID rate limit for resolveMapLink (30 requests / 10 mins)
const mapRateMap = new Map();

function createGeoFunctions({ functions }) {
  const resolveMapLink = functions.runWith({ timeoutSeconds: 30 }).https.onCall(async (data, context) => {
    if (!context.auth) {
      throw new functions.https.HttpsError('unauthenticated', 'Please sign in first.');
    }

    const uid = context.auth.uid;
    const now = Date.now();
    const rec = mapRateMap.get(uid) || { start: now, count: 0 };
    if (now - rec.start > 10 * 60 * 1000) {
      rec.start = now;
      rec.count = 0;
    }
    rec.count += 1;
    mapRateMap.set(uid, rec);
    if (rec.count > 30) {
      throw new functions.https.HttpsError('resource-exhausted', 'Too many map link lookups. Please wait a few minutes.');
    }

    const rawUrl = String(data?.url || '').trim();
    if (!rawUrl) {
      throw new functions.https.HttpsError('invalid-argument', 'Please paste a Google Maps link.');
    }

    try {
      const result = await resolveGoogleMapUrl(rawUrl);
      return {
        success: true,
        ...result
      };
    } catch (err) {
      throw new functions.https.HttpsError('invalid-argument', err.message);
    }
  });

  return {
    resolveMapLink
  };
}

module.exports = {
  KENYA_TOWN_COUNTY_MAP,
  isHindiLocation,
  lookupKenyaCounty,
  isWithinKenyaBounds,
  parseGoogleMapsUrl,
  resolveGoogleMapUrl,
  fetchSafePublicWebpage,
  createGeoFunctions
};