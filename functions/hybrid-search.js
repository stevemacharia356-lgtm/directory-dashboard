const crypto = require('crypto');
const { FieldValue } = require('firebase-admin/firestore');
const { normalizeKenyaLocation } = require('./utils-geo');

const BASE_URL = 'https://kedirectory.co.ke';
const EMBEDDING_MODEL = 'gemini-embedding-001';
const EMBEDDING_DIMENSION = 768;
const OVERVIEW_CACHE_TTL_MS = 5 * 60 * 1000;

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'has', 'have',
  'how', 'i', 'in', 'is', 'it', 'its', 'me', 'my', 'near', 'of', 'on', 'or',
  'our', 'please', 'tell', 'that', 'the', 'their', 'them', 'there', 'they',
  'this', 'to', 'us', 'want', 'was', 'we', 'what', 'where', 'which', 'who',
  'with', 'you', 'your', 'any', 'can', 'do', 'does', 'get', 'find', 'looking',
  'need', 'show', 'give', 'best', 'good', 'nice', 'great', 'kenya', 'provider'
]);

const SYNONYM_GROUPS = [
  ['guesthouse', 'guesthouses', 'guest', 'lodging', 'lodge', 'lodges', 'accommodation', 'malazi', 'kulala', 'stay', 'room', 'rooms', 'bb', 'bnb', 'hostel', 'inn'],
  ['hotel', 'hotels', 'resort', 'resorts', 'hoteli', 'accommodation', 'malazi', 'stay', 'suite', 'suites', 'conference'],
  ['apartment', 'apartments', 'nyumba', 'airbnb', 'bedsitter', 'studio', 'flat', 'furnished', 'rental', 'rentals', 'self', 'contained', 'selfcontained'],
  ['restaurant', 'restaurants', 'food', 'eat', 'dining', 'cafe', 'cafes', 'kibanda', 'mgahawa', 'chakula', 'nyama', 'choma', 'grill', 'hotelini', 'eatery', 'menu'],
  ['school', 'schools', 'academy', 'shule', 'college', 'kindergarten', 'nursery', 'primary', 'secondary', 'highschool', 'tuition', 'learning', 'education'],
  ['health', 'clinic', 'clinics', 'hospital', 'hospitals', 'hospitali', 'zahanati', 'medical', 'doctor', 'daktari', 'pharmacy', 'chemist', 'duka', 'dawa', 'dental', 'lab'],
  ['salon', 'salons', 'barber', 'barbershop', 'kinyozi', 'hair', 'beauty', 'spa', 'nails', 'massage', 'braids', 'weave'],
  ['supermarket', 'supermarkets', 'shop', 'shops', 'duka', 'store', 'grocery', 'groceries', 'mart', 'wholesale', 'retail'],
  ['hardware', 'cement', 'saruji', 'mabati', 'iron', 'sheets', 'nails', 'misumari', 'timber', 'mbao', 'paint', 'rangi', 'plumbing', 'pipes', 'wheelbarrow', 'building', 'construction'],
  ['boutique', 'clothes', 'clothing', 'nguo', 'dress', 'shoes', 'viatu', 'sneakers', 'fashion', 'bags', 'wear'],
  ['electronics', 'phone', 'phones', 'simu', 'laptop', 'laptops', 'computer', 'tv', 'solar', 'charger', 'cable', 'fridge', 'appliance'],
  ['furniture', 'sofa', 'bed', 'kitanda', 'mattress', 'godoro', 'table', 'meza', 'chair', 'kiti', 'cabinet', 'wardrobe'],
  ['gym', 'fitness', 'workout', 'weights', 'training', 'sports'],
  ['club', 'nightclub', 'bar', 'lounge', 'pub', 'drinks', 'entertainment'],
  ['garage', 'mechanic', 'auto', 'car', 'repair', 'carwash', 'wash', 'spare', 'spares', 'tyre', 'tyres'],
  ['signage', 'sign', 'signs', 'signboard', 'signboards', 'branding', 'banner', 'banners', '3d', '2d', 'lightbox', 'neon', 'fabrication', 'engraving', 'stickers', 'printing'],
  ['budget', 'cheap', 'affordable', 'nafuu', 'low', 'inexpensive', 'economical', 'fair', 'cheapest', 'rahisi'],
  ['luxury', 'premium', 'executive', 'upscale', 'vip', 'high', 'class'],
  ['wifi', 'internet', 'wi', 'fi', 'hotspot'],
  ['parking', 'park', 'secure', 'security', 'cctv', 'guard'],
  ['mpesa', 'pesa', 'till', 'paybill', 'cashless', 'mobile'],
  ['delivery', 'deliver', 'delivers', 'pickup', 'pick', 'peleka', 'boda'],
  ['breakfast', 'meals', 'dinner', 'lunch', 'catering'],
  ['pool', 'swimming', 'beach', 'ocean', 'sea', 'view'],
  ['ac', 'aircon', 'air', 'conditioning', 'fan'],
  ['book', 'booking', 'bookings', 'reserve', 'reservation', 'order', 'buy', 'nunua']
];

const SYNONYM_LOOKUP = new Map();
for (const group of SYNONYM_GROUPS) {
  for (const term of group) {
    if (!SYNONYM_LOOKUP.has(term)) SYNONYM_LOOKUP.set(term, new Set());
    for (const peer of group) {
      SYNONYM_LOOKUP.get(term).add(peer);
    }
  }
}

const LOCATION_ALIASES = {
  hindi: ['hindi', 'lamu', 'lamu county', 'hindi town', 'mokowe', 'lamu mainland'],
  lamu: ['lamu', 'lamu county', 'lamu island', 'shela', 'hindi', 'mokowe', 'mpeketoni'],
  mpeketoni: ['mpeketoni', 'lamu', 'lamu county', 'hindi'],
  malindi: ['malindi', 'kilifi', 'kilifi county', 'watamu'],
  watamu: ['watamu', 'kilifi', 'kilifi county', 'malindi'],
  kilifi: ['kilifi', 'kilifi county', 'malindi', 'watamu'],
  mombasa: ['mombasa', 'msa', 'coast', 'nyali', 'bamburi', 'likoni', 'changamwe', 'mtwapa'],
  diani: ['diani', 'ukunda', 'kwale', 'kwale county'],
  nairobi: ['nairobi', 'nbi', 'kanairo', 'westlands', 'kilimani', 'karen', 'kasarani'],
  kisumu: ['kisumu', 'kisumu county', 'ksm'],
  nakuru: ['nakuru', 'nakuru county', 'nax', 'naivasha'],
  eldoret: ['eldoret', 'uasin gishu'],
  nyeri: ['nyeri', 'nyeri county'],
  thika: ['thika', 'kiambu', 'kiambu county'],
  kiambu: ['kiambu', 'kiambu county', 'thika'],
  naivasha: ['naivasha', 'nakuru', 'nakuru county'],
  nanyuki: ['nanyuki', 'laikipia'],
  machakos: ['machakos', 'masaku'],
  kakamega: ['kakamega', 'kakamega county'],
  meru: ['meru', 'meru county']
};

function slugify(str) {
  return String(str || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function makeSafeDocId(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 140);
}

function stripPhones(text) {
  if (!text) return '';
  return String(text).replace(/(\+?254|0)?[17]\d{8}/g, '[contact hidden]');
}

function cleanChatHistory(chatHistory, currentQuestion) {
  if (!Array.isArray(chatHistory) || chatHistory.length === 0) return [];
  const trimmed = [...chatHistory];
  const last = trimmed[trimmed.length - 1];
  if (
    last &&
    last.role === 'user' &&
    String(last.text || '').trim() === String(currentQuestion || '').trim()
  ) {
    trimmed.pop();
  }
  return trimmed.slice(-6);
}

function normalizeTextTokens(text) {
  const raw = String(text || '')
    .toLowerCase()
    .replace(/wi-fi/g, 'wifi')
    .replace(/m-pesa/g, 'mpesa')
    .replace(/self-contained/g, 'selfcontained')
    .replace(/[^a-z0-9\s]/g, ' ');
  const parts = raw.split(/\s+/).filter(Boolean);
  const out = [];
  for (const w of parts) {
    if (w.length < 2 || STOP_WORDS.has(w)) continue;
    out.push(w);
    if (w.endsWith('ies') && w.length > 4) out.push(w.slice(0, -3) + 'y');
    else if (w.endsWith('es') && w.length > 4) out.push(w.slice(0, -2));
    else if (w.endsWith('s') && w.length > 3 && !w.endsWith('ss')) out.push(w.slice(0, -1));
  }
  return Array.from(new Set(out));
}

function expandWithSynonyms(tokens, maxTokens = 180) {
  const result = new Set();
  for (const t of tokens) {
    result.add(t);
    const peers = SYNONYM_LOOKUP.get(t);
    if (peers) {
      for (const p of peers) {
        result.add(p);
        if (result.size >= maxTokens) return Array.from(result);
      }
    }
    if (result.size >= maxTokens) return Array.from(result);
  }
  return Array.from(result);
}

function hasHindiLocation(locationText) {
  return /\bhindi\b/i.test(String(locationText || ''));
}

function inferCommerceModeQuick(explicitMode, nicheSlug, nicheDisplay) {
  const raw = String(explicitMode || '').toLowerCase().trim();
  if (raw === 'order' || raw === 'booking' || raw === 'both') return raw;
  const text = `${String(nicheSlug || '').replace(/-/g, ' ')} ${String(nicheDisplay || '')}`.toLowerCase();
  if (/\b(restaurant|eatery|mgahawa|cafe|bakery|cake|catering|choma|grill|food|signage|signboard|printing|branding|tailor|carpentry|welding|fabrication|florist|decor|events|laundry|butchery)\b/i.test(text)) {
    return 'both';
  }
  if (/\b(hardware|supermarket|minimart|mart|grocery|boutique|clothing|fashion|shoes|electronics|phone|computer|laptop|appliance|pharmacy|chemist|agrovet|furniture|cosmetics|bookshop|stationery|spare|parts|tyres|liquor|shop|store|duka|wholesale|retail|supply|supplies|solar|timber|paint)\b/i.test(text)) {
    return 'order';
  }
  return 'booking';
}

function extractLocationMetadata(locationDisplay, county, subCounty) {
  const rawLoc = String(locationDisplay || '').trim();
  const norm = normalizeKenyaLocation(rawLoc, county, subCounty);
  const loc = norm.townDisplay || rawLoc;
  const locSlug = norm.townSlug || slugify(loc);
  const aliases = new Set(normalizeTextTokens(`${loc} ${norm.parentTownDisplay || ''} ${norm.county || ''} ${subCounty || ''}`));

  (norm.searchAliases || []).forEach(a => normalizeTextTokens(a).forEach(t => aliases.add(t)));

  if (hasHindiLocation(loc)) {
    LOCATION_ALIASES.hindi.forEach(a => normalizeTextTokens(a).forEach(t => aliases.add(t)));
  }

  for (const [key, list] of Object.entries(LOCATION_ALIASES)) {
    if (locSlug === key || norm.parentTownSlug === key || aliases.has(key)) {
      list.forEach(a => normalizeTextTokens(a).forEach(t => aliases.add(t)));
    }
  }

  return {
    locationDisplay: loc,
    locationSlug: locSlug,
    parentTownSlug: norm.parentTownSlug || locSlug,
    county: String(norm.county || county || (hasHindiLocation(loc) ? 'Lamu County' : '')).trim(),
    locationAliases: Array.from(aliases)
  };
}

function selectRelevantOverviewEntries(list = [], queryText = '', limit = 160) {
  const arr = Array.isArray(list) ? list : [];
  if (arr.length <= limit) return arr;
  const tokens = new Set(normalizeTextTokens(queryText));
  const matched = [];
  const rest = [];
  for (const item of arr) {
    const hay = normalizeTextTokens(`${item.name || ''} ${item.slug || ''} ${item.county || ''} ${item.parentTownSlug || ''}`);
    if (hay.some(t => tokens.has(t))) matched.push(item);
    else rest.push(item);
  }
  return [...matched, ...rest].slice(0, limit);
}

function findMatchingOverviewLinks(overview, rewritten, rawQuestion) {
  const qTokens = new Set(normalizeTextTokens(`${rawQuestion || ''} ${rewritten?.standaloneQuery || ''}`));
  const locTarget = rewritten?.location || '';
  const nicheTarget = rewritten?.niche || '';
  const dirLinks = Array.isArray(overview?.directoryLinks) ? overview.directoryLinks : [];
  const bizLinks = Array.isArray(overview?.businessLinks) ? overview.businessLinks : [];

  const scoreLink = (item, isBiz) => {
    let s = 0;
    if (locTarget && (item.locationSlug === locTarget || item.parentTownSlug === locTarget)) s += 5;
    if (nicheTarget && item.nicheSlug === nicheTarget) s += 5;
    const hay = normalizeTextTokens(`${item.name || ''} ${item.niche || ''} ${item.location || ''}`);
    hay.forEach(t => { if (qTokens.has(t)) s += 2; });
    return { item, s, isBiz };
  };

  const matchedDirs = dirLinks
    .map(d => scoreLink(d, false))
    .filter(x => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, 25)
    .map(x => `- ${x.item.niche} in ${x.item.location} (${x.item.count}): ${BASE_URL}${x.item.url}`);

  const matchedBiz = bizLinks
    .map(b => scoreLink(b, true))
    .filter(x => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, 25)
    .map(x => `- ${x.item.name} (${x.item.niche} in ${x.item.location}): ${BASE_URL}${x.item.url}`);

  return [...matchedDirs, ...matchedBiz].join('\n');
}

function extractPriceBounds(listing) {
  const prices = [];
  const addNum = (v) => {
    const n = Number(v);
    if (Number.isFinite(n) && n > 0 && n < 100000000) prices.push(Math.round(n));
  };

  addNum(listing.priceNumeric);

  const parsePriceStrings = (val) => {
    if (typeof val === 'number') {
      addNum(val);
    } else if (typeof val === 'string') {
      const m = val.match(/(?:kes|ksh)?\s*([\d,]{3,8})/gi);
      if (m) {
        m.forEach(chunk => addNum(chunk.replace(/[^0-9]/g, '')));
      }
    }
  };

  if (listing.price) parsePriceStrings(listing.price);
  if (listing.priceRange) parsePriceStrings(listing.priceRange);

  const activeCatalogItems = [];
  if (Array.isArray(listing.bookingItems)) {
    for (let i = 0; i < listing.bookingItems.length; i++) {
      const item = listing.bookingItems[i];
      if (!item || item.available === false) continue;
      const itemName = String(item.name || '').trim().slice(0, 80);
      if (!itemName) continue;

      const p = Number(item.priceKES);
      const cleanPrice = Number.isFinite(p) && p > 0 ? Math.round(p) : 0;
      if (cleanPrice > 0) addNum(cleanPrice);

      const firstPhoto = Array.isArray(item.photos) && item.photos[0]
        ? (typeof item.photos[0] === 'string' ? item.photos[0] : (item.photos[0].src || ''))
        : '';

      activeCatalogItems.push({
        id: String(item.id || `item-${i}`).trim().slice(0, 50),
        name: itemName,
        priceKES: cleanPrice,
        priceUnit: String(item.priceUnit || '').trim().slice(0, 30),
        category: String(item.category || 'General').trim().slice(0, 45),
        description: String(item.description || '').trim().slice(0, 120),
        photo: String(firstPhoto || '').trim().slice(0, 300)
      });

      if (activeCatalogItems.length >= 50) break;
    }
  }

  if (listing.nicheSpecific && typeof listing.nicheSpecific === 'object') {
    for (const [k, v] of Object.entries(listing.nicheSpecific)) {
      if (/price|rate|fee|cost|kes|tariff|budget/i.test(k)) {
        parsePriceStrings(v);
      }
    }
  }

  const minPriceKES = prices.length ? Math.min(...prices) : 0;
  const maxPriceKES = prices.length ? Math.max(...prices) : 0;

  return {
    minPriceKES,
    maxPriceKES,
    topBookingItems: activeCatalogItems.slice(0, 6).map(i => ({
      name: i.name,
      priceKES: i.priceKES,
      priceUnit: i.priceUnit,
      category: i.category
    })),
    catalogItems: activeCatalogItems
  };
}

function extractPaymentAndDeliveryMeta(entity) {
  const pc = entity?.bookingPaymentConfig && typeof entity.bookingPaymentConfig === 'object'
    ? entity.bookingPaymentConfig
    : {};
  const rc = entity?.bookingRulesConfig && typeof entity.bookingRulesConfig === 'object'
    ? entity.bookingRulesConfig
    : {};

  return {
    payOnArrival: pc.acceptsPayOnArrival !== false,
    payAfterConfirm: pc.acceptsPayAfterConfirm !== false,
    directMpesa: Boolean(pc.tillNumber || pc.paybillNumber || pc.mpesaPhone),
    serviceMode: String(rc.serviceMode || '').trim().slice(0, 80)
  };
}

function flattenNicheSpecific(nicheSpecific) {
  if (!nicheSpecific || typeof nicheSpecific !== 'object') return [];
  const items = [];
  for (const [k, val] of Object.entries(nicheSpecific)) {
    if (val === null || val === undefined || val === '' || val === false) continue;
    if (Array.isArray(val)) {
      val.forEach(v => {
        if (v && typeof v === 'string') items.push(v.trim());
      });
    } else if (typeof val === 'string') {
      if (val.trim().length > 0 && val.trim().length < 120) items.push(`${k}: ${val.trim()}`);
    } else if (typeof val === 'number') {
      items.push(`${k}: ${val}`);
    } else if (val === true) {
      items.push(k);
    }
  }
  return items;
}
module.exports = function createHybridSearchModule({ functions, admin, isListingLocked }) {
  const db = admin.firestore();
  let cachedOverview = null;
  let cachedOverviewAt = 0;
  const nicheBlueprintCache = new Map();

  async function getNicheBlueprintCached(nicheSlug) {
    const clean = slugify(nicheSlug || '');
    if (!clean) return null;
    const now = Date.now();
    const hit = nicheBlueprintCache.get(clean);
    if (hit && (now - hit.at) < OVERVIEW_CACHE_TTL_MS) return hit.data;
    try {
      const snap = await db.collection('nicheFields').doc(clean).get();
      const data = snap.exists ? snap.data() : null;
      nicheBlueprintCache.set(clean, { data, at: now });
      return data;
    } catch (err) {
      return null;
    }
  }

  async function getDirectoryOverview() {
    const now = Date.now();
    if (cachedOverview && (now - cachedOverviewAt) < OVERVIEW_CACHE_TTL_MS) {
      return cachedOverview;
    }
    const snap = await db.collection('system').doc('directory_overview').get();
    if (!snap.exists) return null;
    cachedOverview = snap.data();
    cachedOverviewAt = now;
    return cachedOverview;
  }

  // =========================================================================
  // 1. MULTI-PROVIDER TASK-ROUTED AI FALLBACK MATRIX (5 PROVIDERS)
  // =========================================================================
  function getProviderKeys() {
    const cfg = (typeof functions.config === 'function' ? functions.config() : {}) || {};
    return {
      groq: process.env.GROQ_API_KEY || cfg.groq?.key || '',
      deepseek: process.env.DEEPSEEK_API_KEY || cfg.deepseek?.key || '',
      gemini: process.env.GEMINI_API_KEY || cfg.gemini?.key || '',
      openai: process.env.OPENAI_API_KEY || cfg.openai?.key || '',
      mistral: process.env.MISTRAL_API_KEY || cfg.mistral?.key || ''
    };
  }

  const TASK_CHAINS = {
    query_rewrite: ['deepseek', 'gemini', 'groq', 'mistral', 'openai'],
    chat_reply: ['deepseek', 'gemini', 'openai', 'mistral', 'groq'],
    content_gen: ['deepseek', 'openai', 'mistral', 'gemini', 'groq'],
    moderation_typo: ['deepseek', 'gemini', 'groq', 'mistral', 'openai'],
    vision: ['deepseek', 'gemini', 'openai', 'mistral']
  };

  async function fetchWithTimeout(url, options, timeoutMs = 15000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  async function callOpenAICompatible({ endpoint, apiKey, model, prompt, isJson, base64Image, mimeType, temperature = 0.3, timeoutMs = 20000, maxTokens, extraBody = null }) {
    const messages = [];
    if (base64Image && mimeType) {
      messages.push({
        role: 'user',
        content: [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: `data:${mimeType};base64,${base64Image}` } }
        ]
      });
    } else {
      messages.push({ role: 'system', content: 'You are a helpful assistant.' });
      messages.push({ role: 'user', content: prompt });
    }

    const body = { model, messages, temperature };
    if (isJson) body.response_format = { type: 'json_object' };
    if (maxTokens) body.max_tokens = maxTokens;
    if (extraBody && typeof extraBody === 'object') Object.assign(body, extraBody);

    const res = await fetchWithTimeout(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify(body)
    }, timeoutMs);

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`${model} HTTP ${res.status}: ${errText.slice(0, 200)}`);
    }

    const json = await res.json();
    const content = json.choices?.[0]?.message?.content;
    if (!content) throw new Error(`${model} returned empty content`);
    return content;
  }

  async function callGeminiProvider({ apiKey, model = 'gemini-3.5-flash-lite', prompt, isJson, base64Image, mimeType, temperature = 0.3, timeoutMs = 20000 }) {
    const parts = [{ text: prompt }];
    if (base64Image && mimeType) {
      parts.push({ inlineData: { mimeType, data: base64Image } });
    }

    const body = {
      contents: [{ parts }],
      generationConfig: { temperature }
    };
    if (isJson) body.generationConfig.responseMimeType = 'application/json';

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
    let lastErr = null;

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetchWithTimeout(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        }, timeoutMs);

        if (res.ok) {
          const json = await res.json();
          const txt = json.candidates?.[0]?.content?.parts?.[0]?.text || '';
          if (!txt) throw new Error('Gemini empty candidate');
          return txt;
        }
        const errText = await res.text().catch(() => '');
        lastErr = new Error(`Gemini HTTP ${res.status}: ${errText.slice(0, 200)}`);
        if (res.status === 503 && attempt === 0) {
          await new Promise(r => setTimeout(r, 1000));
          continue;
        }
        break;
      } catch (err) {
        lastErr = err;
        if (attempt === 0) await new Promise(r => setTimeout(r, 600));
      }
    }
    throw lastErr || new Error('Gemini failed');
  }

  async function invokeProvider(provider, task, prompt, options = {}) {
    const keys = getProviderKeys();
    const apiKey = keys[provider];
    if (!apiKey) throw new Error(`${provider} key not configured`);

    const { isJson = false, base64Image = null, mimeType = null, timeoutMs = 20000, temperature = 0.3, maxTokens } = options;

    if (base64Image && provider === 'groq') {
      throw new Error('Groq skipped for vision request');
    }

    switch (provider) {
      case 'groq': {
        const model = task === 'query_rewrite' || task === 'moderation_typo'
          ? (process.env.GROQ_FAST_MODEL || 'openai/gpt-oss-20b')
          : (process.env.GROQ_CHAT_MODEL || 'openai/gpt-oss-120b');
        return callOpenAICompatible({
          endpoint: 'https://api.groq.com/openai/v1/chat/completions',
          apiKey,
          model,
          prompt,
          isJson,
          temperature,
          timeoutMs,
          maxTokens
        });
      }
      case 'deepseek': {
        const model = process.env.DEEPSEEK_MODEL || 'deepseek-flash';
        const isFastTask = task === 'query_rewrite' || task === 'moderation_typo';
        return callOpenAICompatible({
          endpoint: 'https://api.deepseek.com/chat/completions',
          apiKey,
          model,
          prompt,
          isJson,
          base64Image,
          mimeType,
          temperature,
          timeoutMs,
          maxTokens,
          extraBody: isFastTask ? { reasoning_effort: 'low' } : null
        });
      }
      case 'gemini': {
        const isFastTask = task === 'query_rewrite' || task === 'moderation_typo' || task === 'chat_reply';
        const model = isFastTask
          ? (process.env.GEMINI_FAST_MODEL || 'gemini-3.5-flash-lite')
          : (process.env.GEMINI_MODEL || 'gemini-3.8-flash');
        return callGeminiProvider({
          apiKey,
          model,
          prompt,
          isJson,
          base64Image,
          mimeType,
          temperature,
          timeoutMs
        });
      }
      case 'openai': {
        const model = process.env.OPENAI_MODEL || 'gpt-6-luna';
        return callOpenAICompatible({
          endpoint: 'https://api.openai.com/v1/chat/completions',
          apiKey,
          model,
          prompt,
          isJson,
          base64Image,
          mimeType,
          temperature,
          timeoutMs,
          maxTokens
        });
      }
      case 'mistral': {
        const model = process.env.MISTRAL_MODEL || 'mistral-small-latest';
        return callOpenAICompatible({
          endpoint: 'https://api.mistral.ai/v1/chat/completions',
          apiKey,
          model,
          prompt,
          isJson,
          base64Image,
          mimeType,
          temperature,
          timeoutMs,
          maxTokens
        });
      }
      default:
        throw new Error(`Unknown provider: ${provider}`);
    }
  }

  async function callTaskAI(task, prompt, options = {}) {
    const keys = getProviderKeys();
    const chain = TASK_CHAINS[task] || TASK_CHAINS.content_gen;
    const configuredChain = chain.filter(p => Boolean(keys[p]));

    if (configuredChain.length === 0) {
      throw new Error('No AI providers configured.');
    }

    const errors = [];
    for (const provider of configuredChain) {
      try {
        return await invokeProvider(provider, task, prompt, options);
      } catch (err) {
        console.warn(`[AI Router][${task}] ${provider} failed:`, err.message);
        errors.push(`${provider}: ${err.message}`);
      }
    }
    throw new Error(`All AI providers failed for ${task}: ${errors.join(' | ')}`);
  }

  // =========================================================================
  // 2. CONSISTENT SINGLE-MODEL VECTOR EMBEDDING (GEMINI EMBEDDINGS ONLY)
  // =========================================================================
  async function generateEmbedding(text, taskType = 'RETRIEVAL_DOCUMENT') {
    const keys = getProviderKeys();
    if (!keys.gemini) return null;

    const cleanText = String(text || '').trim().slice(0, 6000);
    if (!cleanText) return null;

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${EMBEDDING_MODEL}:embedContent`;
    const body = {
      model: `models/${EMBEDDING_MODEL}`,
      content: { parts: [{ text: cleanText }] },
      taskType,
      outputDimensionality: EMBEDDING_DIMENSION
    };

    try {
      const res = await fetchWithTimeout(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': keys.gemini
        },
        body: JSON.stringify(body)
      }, 8000);

      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        console.warn(`[Embedding] ${EMBEDDING_MODEL} HTTP ${res.status}: ${txt.slice(0, 150)}`);
        return null;
      }

      const json = await res.json();
      const values = json.embedding?.values;
      if (!Array.isArray(values) || values.length !== EMBEDDING_DIMENSION) {
        return null;
      }
      return values;
    } catch (err) {
      console.warn('[Embedding] Failed cleanly (keyword search remains active):', err.message);
      return null;
    }
  }

  // =========================================================================
  // 3. PRE-COMPUTED SEARCH INDEX DOCUMENTS & COMPACT OVERVIEW MAP
  // =========================================================================
  function buildListingIndexPayload(dirDocId, dirData, listing) {
    const dirSlug = dirData.directory || dirDocId;
    const listingSlug = listing.slug || slugify(listing.name);
    const docId = makeSafeDocId(`dir_${dirSlug}__${listingSlug}`);

    const nicheDisplay = String(dirData.nicheDisplay || dirData.niche || '').trim();
    const nicheSlug = String(dirData.nicheSlug || slugify(nicheDisplay)).trim();
    const locMeta = extractLocationMetadata(
      dirData.locationDisplay || dirData.location || '',
      dirData.county,
      dirData.subCounty
    );

    const gated = isListingLocked ? isListingLocked(listing) : false;
    const cleanPhone = gated ? '' : String(listing.phone || '').replace(/[^0-9+]/g, '');
    const phoneDisplay = gated ? '' : String(listing.phoneDisplay || listing.phone || '').trim();
    const cleanWhatsapp = gated ? '' : String(listing.whatsapp || listing.phone || '').replace(/[^0-9]/g, '');

    const { minPriceKES, maxPriceKES, topBookingItems, catalogItems } = extractPriceBounds(listing);
    const bookingsEnabled = !gated && listing.bookingsEnabled === true;
    const commerceMode = inferCommerceModeQuick(listing.commerceMode, nicheSlug, nicheDisplay);
    const paymentSummary = extractPaymentAndDeliveryMeta(listing);

    const nicheFeatures = flattenNicheSpecific(listing.nicheSpecific);
    const rawSummary = gated ? stripPhones(listing.summary || '') : String(listing.summary || '');
    const rawOwnerStory = gated ? stripPhones(listing.ownerStory || '') : String(listing.ownerStory || '');
    const rawDirections = gated ? stripPhones(listing.directions || '') : String(listing.directions || '');

    const directoryUrl = `/${dirSlug}/`;
    const url = `/${dirSlug}/${listingSlug}/`;

    const hindiHint = hasHindiLocation(locMeta.locationDisplay)
      ? ' (Hindi town in Lamu County, Kenya)'
      : (locMeta.county ? ` (${locMeta.county}, Kenya)` : ', Kenya');

    const bookingText = catalogItems.length
      ? catalogItems.slice(0, 25).map(i => `${i.name}${i.priceKES > 0 ? `: KES ${i.priceKES}${i.priceUnit ? ' ' + i.priceUnit : ''}` : ''}`).join('; ')
      : '';

    const priceLine = minPriceKES > 0
      ? (maxPriceKES > minPriceKES ? `KES ${minPriceKES} - ${maxPriceKES}` : `From KES ${minPriceKES}`)
      : (listing.priceCategory || 'Contact for pricing');

    const contactLine = gated
      ? 'Contacts: Subscription lapsed (refer visitor to Kedirectory Helpline)'
      : `Phone: ${phoneDisplay || 'N/A'} | Tel: ${cleanPhone || 'N/A'} | WhatsApp: ${cleanWhatsapp || 'N/A'}`;

    const factSheet = [
      `Name: ${listing.name || 'Unnamed'}`,
      `Category: ${nicheDisplay} | Location: ${locMeta.locationDisplay}${hindiHint} | Mode: ${commerceMode}`,
      `Page URL: ${BASE_URL}${url} | Directory: ${BASE_URL}${directoryUrl}`,
      `Price: ${priceLine} | Storefront Enabled: ${bookingsEnabled ? 'Yes' : 'No'} | Status: ${gated ? 'Gated/Lapsed' : 'Active'}`,
      bookingText ? `Catalog Items/Prices: ${bookingText}` : '',
      nicheFeatures.length ? `Features: ${nicheFeatures.slice(0, 14).join(', ')}` : '',
      rawSummary ? `Summary: ${rawSummary.slice(0, 260)}` : '',
      rawOwnerStory ? `Owner Story: ${rawOwnerStory.slice(0, 220)}` : '',
      rawDirections ? `Directions: ${rawDirections.slice(0, 140)}` : '',
      contactLine
    ].filter(Boolean).join('\n');

    const catalogTextForSearch = catalogItems.map(i => `${i.name} ${i.category} ${i.description}`).join(' ');

    const semanticSourceText = [
      listing.name || '',
      nicheDisplay,
      nicheSlug.replace(/-/g, ' '),
      `${locMeta.locationDisplay}${hindiHint}`,
      locMeta.locationAliases.join(' '),
      listing.priceCategory || '',
      minPriceKES > 0 ? `price KES ${minPriceKES} ${maxPriceKES}` : '',
      nicheFeatures.join(' '),
      catalogTextForSearch,
      rawSummary,
      rawOwnerStory.slice(0, 300),
      rawDirections
    ].filter(Boolean).join(' | ');

    const baseTokens = normalizeTextTokens([
      listing.name,
      nicheDisplay,
      nicheSlug.replace(/-/g, ' '),
      locMeta.locationDisplay,
      locMeta.county,
      locMeta.locationAliases.join(' '),
      listing.priceCategory,
      nicheFeatures.join(' '),
      catalogTextForSearch,
      rawSummary,
      paymentSummary.serviceMode,
      bookingsEnabled ? 'book booking order buy marketplace' : ''
    ].join(' '));

    const searchTokens = expandWithSynonyms(baseTokens, 180);
    const embeddingHash = crypto.createHash('sha256').update(semanticSourceText).digest('hex');

    return {
      docId,
      semanticSourceText,
      record: {
        entityType: 'listing',
        sourceId: dirDocId,
        directorySlug: dirSlug,
        listingId: listing.id || listingSlug,
        slug: listingSlug,
        name: String(listing.name || '').trim(),
        url,
        directoryUrl,
        nicheSlug,
        nicheDisplay,
        locationSlug: locMeta.locationSlug,
        locationDisplay: locMeta.locationDisplay,
        parentTownSlug: locMeta.parentTownSlug,
        county: locMeta.county,
        locationAliases: locMeta.locationAliases,
        minPriceKES,
        maxPriceKES,
        priceCategory: String(listing.priceCategory || '').trim(),
        bookingsEnabled,
        commerceMode,
        paymentSummary,
        verified: listing.verified === true,
        isGated: gated,
        directoryPosition: Number.isFinite(Number(listing.directoryPosition)) ? Number(listing.directoryPosition) : 999,
        phone: cleanPhone,
        phoneDisplay,
        whatsapp: cleanWhatsapp,
        topBookingItems,
        catalogItems: gated ? [] : catalogItems,
        searchTokens,
        factSheet,
        embeddingHash,
        updatedAt: new Date().toISOString()
      }
    };
  }

  function buildBusinessIndexPayload(bizId, bizData) {
    const isNicheLoc = bizData.routeType === 'niche_location' && Boolean(bizData.routeDirectory);
    const bizSlug = String(bizData.slug || bizId).trim();
    const docId = makeSafeDocId(`biz_${bizId}`);

    const nicheDisplay = String(bizData.nicheDisplay || bizData.category || 'Local Business').trim();
    const nicheSlug = String(bizData.nicheSlug || slugify(nicheDisplay)).trim();
    const locMeta = extractLocationMetadata(
      bizData.locationDisplay || bizData.location || '',
      bizData.county,
      bizData.subCounty
    );

    const gated = isListingLocked ? isListingLocked(bizData) : false;
    const cleanPhone = gated ? '' : String(bizData.phone || '').replace(/[^0-9+]/g, '');
    const phoneDisplay = gated ? '' : String(bizData.phoneDisplay || bizData.phone || '').trim();
    const cleanWhatsapp = gated ? '' : String(bizData.whatsapp || bizData.phone || '').replace(/[^0-9]/g, '');

    const { minPriceKES, maxPriceKES, topBookingItems, catalogItems } = extractPriceBounds(bizData);
    const bookingsEnabled = !gated && bizData.bookingsEnabled === true && Boolean(bizData.ownerUid);
    const commerceMode = inferCommerceModeQuick(bizData.commerceMode, nicheSlug, nicheDisplay);
    const paymentSummary = extractPaymentAndDeliveryMeta(bizData);

    const services = Array.isArray(bizData.services) ? bizData.services.filter(Boolean) : [];
    const nicheFeatures = flattenNicheSpecific(bizData.nicheSpecific);
    const allFeatures = Array.from(new Set([...nicheFeatures, ...services]));

    const rawDesc = gated
      ? stripPhones(bizData.summary || bizData.description || bizData.tagline || '')
      : String(bizData.summary || bizData.description || bizData.tagline || '');
    const rawStory = gated
      ? stripPhones(bizData.ownerStory || bizData.blogOwnerStory || '')
      : String(bizData.ownerStory || bizData.blogOwnerStory || '');
    const rawDirections = gated ? stripPhones(bizData.directions || '') : String(bizData.directions || '');

    const url = isNicheLoc ? `/${bizData.routeDirectory}/${bizSlug}/` : `/business/${bizSlug}/`;
    const hindiHint = hasHindiLocation(locMeta.locationDisplay)
      ? ' (Hindi town in Lamu County, Kenya)'
      : (locMeta.county ? ` (${locMeta.county}, Kenya)` : ', Kenya');

    const bookingText = catalogItems.length
      ? catalogItems.slice(0, 25).map(i => `${i.name}${i.priceKES > 0 ? `: KES ${i.priceKES}${i.priceUnit ? ' ' + i.priceUnit : ''}` : ''}`).join('; ')
      : '';

    const priceLine = minPriceKES > 0
      ? (maxPriceKES > minPriceKES ? `KES ${minPriceKES} - ${maxPriceKES}` : `From KES ${minPriceKES}`)
      : (bizData.priceCategory || 'Contact for pricing');

    const contactLine = gated
      ? 'Contacts: Subscription lapsed (refer visitor to Kedirectory Helpline)'
      : `Phone: ${phoneDisplay || 'N/A'} | Tel: ${cleanPhone || 'N/A'} | WhatsApp: ${cleanWhatsapp || 'N/A'}`;

    const factSheet = [
      `Name: ${bizData.name || 'Unnamed'}`,
      `Category: ${nicheDisplay} | Location: ${locMeta.locationDisplay}${hindiHint} | Mode: ${commerceMode}`,
      `Page URL: ${BASE_URL}${url}`,
      `Price: ${priceLine} | Storefront Enabled: ${bookingsEnabled ? 'Yes' : 'No'} | Status: ${gated ? 'Gated/Lapsed' : 'Active'}`,
      bookingText ? `Catalog Items/Prices: ${bookingText}` : '',
      allFeatures.length ? `Features: ${allFeatures.slice(0, 14).join(', ')}` : '',
      rawDesc ? `Summary: ${rawDesc.slice(0, 260)}` : '',
      rawStory ? `Owner Story: ${rawStory.slice(0, 220)}` : '',
      rawDirections ? `Directions: ${rawDirections.slice(0, 140)}` : '',
      contactLine
    ].filter(Boolean).join('\n');

    const catalogTextForSearch = catalogItems.map(i => `${i.name} ${i.category} ${i.description}`).join(' ');

    const semanticSourceText = [
      bizData.name || '',
      nicheDisplay,
      nicheSlug.replace(/-/g, ' '),
      `${locMeta.locationDisplay}${hindiHint}`,
      locMeta.locationAliases.join(' '),
      bizData.priceCategory || '',
      minPriceKES > 0 ? `price KES ${minPriceKES} ${maxPriceKES}` : '',
      allFeatures.join(' '),
      catalogTextForSearch,
      rawDesc,
      rawStory.slice(0, 300),
      rawDirections
    ].filter(Boolean).join(' | ');

    const baseTokens = normalizeTextTokens([
      bizData.name,
      nicheDisplay,
      nicheSlug.replace(/-/g, ' '),
      locMeta.locationDisplay,
      locMeta.county,
      locMeta.locationAliases.join(' '),
      bizData.priceCategory,
      allFeatures.join(' '),
      catalogTextForSearch,
      rawDesc,
      paymentSummary.serviceMode,
      bookingsEnabled ? 'book booking order buy marketplace' : ''
    ].join(' '));

    const searchTokens = expandWithSynonyms(baseTokens, 180);
    const embeddingHash = crypto.createHash('sha256').update(semanticSourceText).digest('hex');

    return {
      docId,
      semanticSourceText,
      record: {
        entityType: 'business',
        sourceId: bizId,
        directorySlug: isNicheLoc ? String(bizData.routeDirectory) : '',
        listingId: bizId,
        slug: bizSlug,
        name: String(bizData.name || '').trim(),
        url,
        directoryUrl: '',
        nicheSlug,
        nicheDisplay,
        locationSlug: locMeta.locationSlug,
        locationDisplay: locMeta.locationDisplay,
        county: locMeta.county,
        locationAliases: locMeta.locationAliases,
        minPriceKES,
        maxPriceKES,
        priceCategory: String(bizData.priceCategory || '').trim(),
        bookingsEnabled,
        commerceMode,
        paymentSummary,
        verified: bizData.verified === true,
        isGated: gated,
        directoryPosition: Number.isFinite(Number(bizData.directoryPosition)) ? Number(bizData.directoryPosition) : 100,
        phone: cleanPhone,
        phoneDisplay,
        whatsapp: cleanWhatsapp,
        topBookingItems,
        catalogItems: gated ? [] : catalogItems,
        searchTokens,
        factSheet,
        embeddingHash,
        updatedAt: new Date().toISOString()
      }
    };
  }

  async function writeSearchIndexBatch(items) {
    if (!items || items.length === 0) return;

    const existingHashes = new Map();
    const docRefs = items.map(it => db.collection('searchIndex').doc(it.docId));
    for (let i = 0; i < docRefs.length; i += 200) {
      const slice = docRefs.slice(i, i + 200);
      const snaps = await db.getAll(...slice);
      snaps.forEach(snap => {
        if (snap.exists) {
          const d = snap.data();
          if (d.embeddingHash && d.embedding) {
            existingHashes.set(snap.id, { hash: d.embeddingHash, embedding: d.embedding });
          }
        }
      });
    }

    const enriched = [];
    for (let i = 0; i < items.length; i += 5) {
      const chunk = items.slice(i, i + 5);
      const processed = await Promise.all(chunk.map(async (item) => {
        const cached = existingHashes.get(item.docId);
        if (cached && cached.hash === item.record.embeddingHash) {
          return { docId: item.docId, data: { ...item.record, embedding: cached.embedding } };
        }
        const vec = await generateEmbedding(item.semanticSourceText, 'RETRIEVAL_DOCUMENT');
        const data = { ...item.record };
        if (vec && typeof FieldValue.vector === 'function') {
          data.embedding = FieldValue.vector(vec);
        }
        return { docId: item.docId, data };
      }));
      enriched.push(...processed);
    }

    for (let i = 0; i < enriched.length; i += 400) {
      const batch = db.batch();
      const slice = enriched.slice(i, i + 400);
      slice.forEach(({ docId, data }) => {
        batch.set(db.collection('searchIndex').doc(docId), data);
      });
      await batch.commit();
    }
  }

  async function deleteStaleSourceDocs(sourceId, keepDocIds) {
    const snap = await db.collection('searchIndex').where('sourceId', '==', sourceId).get();
    const toDelete = [];
    snap.forEach(doc => {
      if (!keepDocIds.has(doc.id)) toDelete.push(doc.ref);
    });
    for (let i = 0; i < toDelete.length; i += 400) {
      const batch = db.batch();
      toDelete.slice(i, i + 400).forEach(ref => batch.delete(ref));
      await batch.commit();
    }
  }

  async function rebuildDirectoryOverview() {
    const [dirsSnap, bizSnap] = await Promise.all([
      db.collection('directories').where('status', '==', 'published').get(),
      db.collection('businesses').where('status', '==', 'published').get()
    ]);

    const locationMap = new Map();
    const nicheMap = new Map();
    const directoryLinks = [];
    const businessLinks = [];
    let totalListings = 0;
    let totalBusinesses = 0;

    dirsSnap.forEach(doc => {
      const d = doc.data();
      const listings = Array.isArray(d.listings) ? d.listings : [];
      if (listings.length === 0) return;

      totalListings += listings.length;
      const locName = String(d.locationDisplay || d.location || '').trim();
      const locSlug = slugify(locName);
      const nicheName = String(d.nicheDisplay || d.niche || '').trim();
      const nicheSlug = String(d.nicheSlug || slugify(nicheName)).trim();
      const url = `/${d.directory || doc.id}/`;

      directoryLinks.push({
        slug: d.directory || doc.id,
        niche: nicheName,
        nicheSlug,
        location: locName,
        locationSlug: locSlug,
        count: listings.length,
        url
      });

      if (locSlug) {
        if (!locationMap.has(locSlug)) {
          locationMap.set(locSlug, { slug: locSlug, name: locName, count: 0, niches: new Set() });
        }
        const entry = locationMap.get(locSlug);
        entry.count += listings.length;
        if (nicheName) entry.niches.add(nicheName);
      }

      if (nicheSlug) {
        if (!nicheMap.has(nicheSlug)) {
          nicheMap.set(nicheSlug, { slug: nicheSlug, name: nicheName, count: 0 });
        }
        nicheMap.get(nicheSlug).count += listings.length;
      }
    });

    bizSnap.forEach(doc => {
      const b = doc.data();
      if (!b || !b.name) return;
      totalBusinesses += 1;
      const locName = String(b.locationDisplay || b.location || '').trim();
      const locSlug = slugify(locName);
      const nicheName = String(b.nicheDisplay || b.category || 'Local Business').trim();
      const nicheSlug = String(b.nicheSlug || slugify(nicheName)).trim();
      const isNicheLoc = b.routeType === 'niche_location' && Boolean(b.routeDirectory);
      const bizSlug = String(b.slug || doc.id).trim();
      const url = isNicheLoc ? `/${b.routeDirectory}/${bizSlug}/` : `/business/${bizSlug}/`;

      businessLinks.push({
        id: doc.id,
        slug: bizSlug,
        name: String(b.name || '').trim(),
        niche: nicheName,
        nicheSlug,
        location: locName,
        locationSlug: locSlug,
        url
      });

      if (locSlug) {
        if (!locationMap.has(locSlug)) {
          locationMap.set(locSlug, { slug: locSlug, name: locName, count: 0, niches: new Set() });
        }
        const entry = locationMap.get(locSlug);
        entry.count += 1;
        if (nicheName) entry.niches.add(nicheName);
      }
      if (nicheSlug) {
        if (!nicheMap.has(nicheSlug)) {
          nicheMap.set(nicheSlug, { slug: nicheSlug, name: nicheName, count: 0 });
        }
        nicheMap.get(nicheSlug).count += 1;
      }
    });

    const locations = Array.from(locationMap.values())
      .map(l => ({ slug: l.slug, name: l.name, count: l.count, niches: Array.from(l.niches) }))
      .sort((a, b) => b.count - a.count);

    const niches = Array.from(nicheMap.values()).sort((a, b) => b.count - a.count);

    const topDirLines = [...directoryLinks]
      .sort((a, b) => b.count - a.count || a.niche.localeCompare(b.niche))
      .slice(0, 120)
      .map(d => `- ${d.niche} in ${d.location} (${d.count}): ${BASE_URL}${d.url}`);

    const standaloneLines = [...businessLinks]
      .sort((a, b) => a.location.localeCompare(b.location) || a.name.localeCompare(b.name))
      .slice(0, 120)
      .map(b => `- ${b.name} (${b.niche} in ${b.location}): ${BASE_URL}${b.url}`);

    const compactPromptSummary = [
      `Kedirectory Coverage: ${totalListings} directory listings across ${directoryLinks.length} directories + ${totalBusinesses} standalone business pages.`,
      `Towns covered (${locations.length}): ${locations.map(l => `${l.name} (${l.count})`).join(', ')}`,
      `Categories covered (${niches.length}): ${niches.map(n => `${n.name} (${n.count})`).join(', ')}`,
      topDirLines.length ? `Active Directories:\n${topDirLines.join('\n')}` : '',
      standaloneLines.length ? `Standalone Business Pages:\n${standaloneLines.join('\n')}` : ''
    ].filter(Boolean).join('\n');

    const overviewDoc = {
      totalListings,
      totalBusinesses,
      totalDirectories: directoryLinks.length,
      locations,
      niches,
      directoryLinks: directoryLinks.slice(0, 500),
      businessLinks: businessLinks.slice(0, 500),
      compactPromptSummary,
      lastUpdated: new Date().toISOString()
    };

    await db.collection('system').doc('directory_overview').set(overviewDoc);
    cachedOverview = overviewDoc;
    cachedOverviewAt = Date.now();
    return overviewDoc;
  }

  async function syncSingleDirectory(dirId, dirData) {
    if (!dirData || dirData.status !== 'published' || !Array.isArray(dirData.listings) || dirData.listings.length === 0) {
      await deleteStaleSourceDocs(dirId, new Set());
      return 0;
    }

    const items = dirData.listings
      .filter(l => l && l.name)
      .map(l => buildListingIndexPayload(dirId, dirData, l));

    const keepIds = new Set(items.map(i => i.docId));
    await writeSearchIndexBatch(items);
    await deleteStaleSourceDocs(dirId, keepIds);
    return items.length;
  }

  async function syncSingleBusiness(bizId, bizData) {
    if (!bizData || bizData.status !== 'published' || !bizData.name) {
      await deleteStaleSourceDocs(bizId, new Set());
      return 0;
    }

    const item = buildBusinessIndexPayload(bizId, bizData);
    await writeSearchIndexBatch([item]);
    await deleteStaleSourceDocs(bizId, new Set([item.docId]));
    return 1;
  }

  async function rebuildAllSearchIndex() {
    const [dirsSnap, bizSnap] = await Promise.all([
      db.collection('directories').get(),
      db.collection('businesses').get()
    ]);

    const allItems = [];
    const expectedIds = new Set();
    let publishedDirCount = 0;
    let listingsIndexed = 0;
    let businessesIndexed = 0;

    dirsSnap.forEach(doc => {
      const d = doc.data();
      if (d.status === 'published' && Array.isArray(d.listings) && d.listings.length > 0) {
        publishedDirCount += 1;
        d.listings.forEach(l => {
          if (!l || !l.name) return;
          const payload = buildListingIndexPayload(doc.id, d, l);
          allItems.push(payload);
          expectedIds.add(payload.docId);
          listingsIndexed += 1;
        });
      }
    });

    bizSnap.forEach(doc => {
      const b = doc.data();
      if (b.status === 'published' && b.name) {
        const payload = buildBusinessIndexPayload(doc.id, b);
        allItems.push(payload);
        expectedIds.add(payload.docId);
        businessesIndexed += 1;
      }
    });

    await writeSearchIndexBatch(allItems);

    const existingSnap = await db.collection('searchIndex').select().get();
    const staleRefs = [];
    existingSnap.forEach(doc => {
      if (!expectedIds.has(doc.id)) staleRefs.push(doc.ref);
    });
    for (let i = 0; i < staleRefs.length; i += 400) {
      const batch = db.batch();
      staleRefs.slice(i, i + 400).forEach(ref => batch.delete(ref));
      await batch.commit();
    }

    await rebuildDirectoryOverview();

    await db.collection('system').doc('semantic_index').set({
      mode: 'hybrid_searchIndex_v2_marketplace',
      lastUpdated: new Date().toISOString(),
      totalDirectories: publishedDirCount,
      listingsIndexed,
      businessesIndexed
    });

    return {
      success: true,
      count: publishedDirCount,
      listingsIndexed,
      businessesIndexed
    };
  }
// =========================================================================
  // 4. CONVERSATION-AWARE QUERY REWRITER + ZERO-READ INTENT GATE
  // =========================================================================
  function localFallbackRewrite(question, history, overview) {
    const raw = String(question || '').trim();
    const recentUserText = Array.isArray(history)
      ? history.filter(m => m.role === 'user').slice(-2).map(m => m.text).join(' ')
      : '';
    const combined = `${raw} ${recentUserText}`.toLowerCase();

    const normalizedRaw = raw
      .replace(/\bgethuse\b|\bgesthouse\b|\bguesthuse\b/gi, 'guesthouse')
      .replace(/\bhidi\b|\bhindii\b/gi, 'hindi')
      .replace(/\bmombassa\b/gi, 'mombasa')
      .replace(/\bnairobii\b/gi, 'nairobi')
      .replace(/\bmalindii\b/gi, 'malindi');

    const tokens = normalizeTextTokens(normalizedRaw);
    const expanded = expandWithSynonyms(tokens, 24);

    let matchedLocation = null;
    if (overview && Array.isArray(overview.locations)) {
      for (const loc of overview.locations) {
        const slug = String(loc.slug || '').toLowerCase();
        const name = String(loc.name || '').toLowerCase();
        if (slug && (new RegExp(`\\b${slug}\\b`, 'i').test(combined) || new RegExp(`\\b${name}\\b`, 'i').test(combined))) {
          matchedLocation = slug;
          break;
        }
      }
    }

    let matchedNiche = null;
    if (overview && Array.isArray(overview.niches)) {
      for (const n of overview.niches) {
        const slug = String(n.slug || '').toLowerCase();
        const name = String(n.name || '').toLowerCase();
        if (slug && (combined.includes(name) || combined.includes(slug.replace(/-/g, ' ')))) {
          matchedNiche = slug;
          break;
        }
      }
    }

    let maxPriceKES = null;
    const kMatch = combined.match(/(?:under|below|less than|max|budget|around|chini ya)\s*(?:kes|ksh)?\s*(\d+(?:\.\d+)?)\s*k\b/i);
    const numMatch = combined.match(/(?:under|below|less than|max|budget|around|chini ya)\s*(?:kes|ksh)?\s*([\d,]{3,7})\b/i);
    if (kMatch) {
      maxPriceKES = Math.round(parseFloat(kMatch[1]) * 1000);
    } else if (numMatch) {
      maxPriceKES = parseInt(numMatch[1].replace(/,/g, ''), 10);
    }

    const isPureGreeting = /^(hi|hello|hey|habari|mambo|niaje|sasa|jambo|good morning|good afternoon|good evening|help|start)[!.\s?]*$/i.test(raw);
    const needsGlobalOverview = /\b(which towns|what towns|what locations|where do you cover|which counties|what categories|all categories|how many listings|how many businesses|what do you have|what does kedirectory)\b/i.test(raw);

    let intentType = 'search';
    if (isPureGreeting) intentType = 'greeting_or_vague';
    else if (needsGlobalOverview) intentType = 'overview';

    const standaloneQuery = recentUserText && /^(what|how|which|where|and|their|those|that|it|any|do they|price|contact|whatsapp|phone|number|bei|wapi|mko|cheaper|deliver)\b/i.test(raw)
      ? `${recentUserText} — ${normalizedRaw}`
      : normalizedRaw;

    return {
      intentType,
      standaloneQuery,
      location: matchedLocation,
      niche: matchedNiche,
      maxPriceKES,
      amenities: [],
      needsGlobalOverview,
      hasSpecificNameOrContact: false,
      keywords: expanded.slice(0, 12)
    };
  }

  function shouldClarifyBeforeSearch(rewritten, history, overview, rawQuestion) {
    const lastAiMsg = Array.isArray(history)
      ? [...history].reverse().find(m => m.role !== 'user')
      : null;
    if (lastAiMsg && /\?/.test(String(lastAiMsg.text || ''))) {
      return false;
    }

    if (rewritten.intentType === 'greeting_or_vague') {
      return true;
    }

    const overviewMetaWords = new Set(['town', 'towns', 'location', 'locations', 'county', 'counties', 'category', 'categories', 'listing', 'listings', 'business', 'businesses', 'directory', 'directories', 'cover', 'covered', 'kedirectory', 'available', 'many', 'total']);
    const queryTokens = normalizeTextTokens(rawQuestion);
    const locAliasSet = new Set(rewritten.location ? (LOCATION_ALIASES[rewritten.location] || [rewritten.location]).flatMap(a => normalizeTextTokens(a)) : []);
    const hasSpecificSearchTerm = queryTokens.some(t => !overviewMetaWords.has(t) && !locAliasSet.has(t));

    if (rewritten.intentType === 'overview') {
      if (rewritten.location && (rewritten.niche || hasSpecificSearchTerm)) {
        return false;
      }
      return true;
    }

    if (rewritten.hasSpecificNameOrContact || rewritten.maxPriceKES || (rewritten.amenities && rewritten.amenities.length > 0)) {
      return false;
    }

    if (/\b(any|all|show me|list all|whatever|doesn't matter|whatsapp|phone|number|contact|book)\b/i.test(rawQuestion)) {
      return false;
    }

    const locations = overview?.locations || [];
    if (rewritten.intentType === 'broad_needs_clarification') {
      if (rewritten.location && (rewritten.niche || hasSpecificSearchTerm)) {
        return false;
      }
      if (rewritten.location) {
        const locObj = locations.find(l => l.slug === rewritten.location);
        if (locObj && locObj.count <= 12) return false;
      }
      if (!rewritten.location && locations.length < 3) {
        return false;
      }
      return true;
    }

    if (rewritten.niche && !rewritten.location && locations.length >= 3) {
      return true;
    }
    if (rewritten.location && !rewritten.niche && !hasSpecificSearchTerm) {
      const locObj = locations.find(l => l.slug === rewritten.location);
      if (locObj && locObj.count > 12 && Array.isArray(locObj.niches) && locObj.niches.length >= 3) {
        return true;
      }
    }

    return false;
  }

  async function rewriteUserQuery(question, history, overview) {
    const fallback = localFallbackRewrite(question, history, overview);
    const historyLines = Array.isArray(history) && history.length > 0
      ? history.map(m => `${m.role === 'user' ? 'User' : 'AI'}: ${String(m.text || '').slice(0, 250)}`).join('\n')
      : 'None';
    const combinedContextText = `${question} ${historyLines}`;
    const knownLocations = selectRelevantOverviewEntries(overview?.locations || [], combinedContextText, 180)
      .map(l => `${l.name} [slug:${l.slug}, count:${l.count}]`).join(', ');
    const knownNiches = selectRelevantOverviewEntries(overview?.niches || [], combinedContextText, 180)
      .map(n => `${n.name} [slug:${n.slug}, count:${n.count}]`).join(', ');

    const prompt = `You are a fast search query parser for Kedirectory (Kenya business directory & local marketplace).
ACTIVE TOWNS: ${knownLocations || 'Hindi, Lamu, Mombasa, Nairobi'}
ACTIVE CATEGORIES: ${knownNiches || 'Guesthouse, Hotel, Apartment, Restaurant, School, Health'}

RECENT CHAT:
${historyLines}

CURRENT MESSAGE: "${question}"

RULES:
1. Classify intentType:
   - "greeting_or_vague": pure greeting ("hi", "hello", "habari") or no town, no category, and no business name ("I need help").
   - "overview": ONLY when asking generally which towns/counties/categories Kedirectory covers, total site counts, or how Kedirectory works (e.g. "what towns do you cover?"). NEVER use "overview" when the user asks about a specific service, product, category, or business in a town!
   - "broad_needs_clarification": user mentions ONLY a large city (e.g. Mombasa, Nairobi) with >12 listings and NO service/product/category/neighborhood/budget/amenity, OR asks for a category with NO town at all when many towns exist. (Do NOT use this if RECENT CHAT already asked a clarifying question!)
   - "search": specific town/area + category/service/product (including "is there a [service] in [town]?" or "any [category] in [town]?"), specific business name, budget, amenity, or follow-up question.
2. Set hasSpecificNameOrContact=true if user names a specific business or asks for phone/WhatsApp/booking/order of a specific place.
3. Resolve follow-up pronouns ("their WhatsApp", "Mtwapa", "which has Wi-Fi?") using RECENT CHAT into a clear standaloneQuery.
4. Fix spelling/mobile typos (e.g. "gethuse in hidi" -> "guesthouse in Hindi, Lamu County").
5. CRITICAL: "Hindi" ALWAYS refers to Hindi town in Lamu County, Kenya — NEVER Hindi language and NEVER Malindi.
6. Translate Swahili/Sheng terms (malazi=guesthouse, choma=restaurant, bei nafuu=budget, daktari=clinic, shule=school, kinyozi=barbershop, saruji=cement, viatu=shoes).
7. Pick matching town slug from ACTIVE TOWNS (or null) and category slug from ACTIVE CATEGORIES (or null).
8. Extract maxPriceKES integer if budget cap given (e.g. "under 3k" -> 3000), else null.
9. Provide 6-12 clean lowercase keywords (synonyms included, NO stopwords).

Return ONLY valid JSON:
{
  "intentType": "search",
  "hasSpecificNameOrContact": false,
  "standaloneQuery": "...",
  "location": "slug_or_null",
  "niche": "slug_or_null",
  "maxPriceKES": null,
  "amenities": ["..."],
  "needsGlobalOverview": false,
  "keywords": ["..."]
}`;

    try {
      const rawJson = await callTaskAI('query_rewrite', prompt, {
        isJson: true,
        temperature: 0.1,
        timeoutMs: 4200,
        maxTokens: 260
      });
      const match = rawJson.match(/\{[\s\S]*\}/);
      if (!match) return fallback;
      const parsed = JSON.parse(match[0]);

      const kwRaw = Array.isArray(parsed.keywords) ? parsed.keywords : fallback.keywords;
      const cleanKeywords = expandWithSynonyms(normalizeTextTokens(kwRaw.join(' ')), 24);

      const validLocSlugs = new Set((overview?.locations || []).map(l => l.slug));
      const validNicheSlugs = new Set((overview?.niches || []).map(n => n.slug));

      const locCandidate = parsed.location ? slugify(parsed.location) : null;
      const nicheCandidate = parsed.niche ? slugify(parsed.niche) : null;
      const allowedIntents = new Set(['greeting_or_vague', 'overview', 'broad_needs_clarification', 'search']);
      const intentType = allowedIntents.has(parsed.intentType) ? parsed.intentType : fallback.intentType;

      return {
        intentType,
        hasSpecificNameOrContact: Boolean(parsed.hasSpecificNameOrContact),
        standaloneQuery: String(parsed.standaloneQuery || fallback.standaloneQuery).trim(),
        location: (locCandidate && validLocSlugs.has(locCandidate)) ? locCandidate : fallback.location,
        niche: (nicheCandidate && validNicheSlugs.has(nicheCandidate)) ? nicheCandidate : fallback.niche,
        maxPriceKES: Number.isFinite(Number(parsed.maxPriceKES)) && Number(parsed.maxPriceKES) > 0
          ? Math.round(Number(parsed.maxPriceKES))
          : fallback.maxPriceKES,
        amenities: Array.isArray(parsed.amenities) ? normalizeTextTokens(parsed.amenities.join(' ')) : [],
        needsGlobalOverview: Boolean(parsed.needsGlobalOverview || fallback.needsGlobalOverview || intentType === 'overview'),
        keywords: cleanKeywords.length > 0 ? cleanKeywords.slice(0, 24) : fallback.keywords.slice(0, 24)
      };
    } catch (err) {
      console.warn('[QueryRewriter] Using instant local fallback:', err.message);
      return fallback;
    }
  }

  async function answerWithoutSearchReads({ question, history, overview, rewritten }) {
    const historyText = history.length > 0
      ? 'PREVIOUS CONVERSATION:\n' + history.map(m => `${m.role === 'user' ? 'User' : 'AI'}: ${m.text}`).join('\n') + '\n\n'
      : '';
    const extraMatchedLinks = findMatchingOverviewLinks(overview, rewritten, question);

    const prompt = `You are the Kedirectory Global Assistant, a warm, human-like Kenyan concierge.
${historyText}
KEDIRECTORY COVERAGE MAP (ACTUAL ACTIVE DATA — DO NOT INVENT TOWNS, CATEGORIES, OR URLS NOT LISTED HERE):
${overview.compactPromptSummary || ''}
${extraMatchedLinks ? `\nQUERY-MATCHED PAGES:\n${extraMatchedLinks}` : ''}

VISITOR MESSAGE: "${question}"
DETECTED INTENT: "${rewritten.intentType}" (${rewritten.standaloneQuery})

INSTRUCTIONS:
1. LANGUAGE & TONE: Understand English, Swahili, and Sheng naturally and mirror the visitor's warmth respectfully. Do NOT repeat "Karibu!" if conversation has already started.
2. If the visitor greeted you or was vague, greet briefly once and ask what business, product, or stay they need and in which town (mention 2-4 real active towns/categories from the Coverage Map).
3. If the visitor asked which towns, counties, or categories you cover (or counts), organize the reply clearly with a short line + clean bullet rows using the exact URLs from Active Directories and Standalone Business Pages ("• <a href="${BASE_URL}/...">Name</a>").
4. If the query is too broad, ask ONE short, helpful clarifying question (preferred town/estate or budget in KES) referencing ONLY real towns/categories from the Coverage Map.
5. NEVER invent listings, phone numbers, prices, URLs, or towns not in the Coverage Map. Never output raw markdown headings like ###.
6. LOCATION CLARITY: "Hindi" ALWAYS refers to Hindi town in Lamu County, Kenya. ALWAYS write in English (or Swahili/Sheng if the visitor used Swahili/Sheng), never in the Hindi language.`;

    const answer = await callTaskAI('chat_reply', prompt, {
      isJson: false,
      temperature: 0.3,
      timeoutMs: 20000
    });
    return { answer: String(answer || '').trim() };
  }

  // =========================================================================
  // 5. DUAL HYBRID RETRIEVAL + RRF FUSION + BUSINESS RULES
  // =========================================================================
  async function runVectorArm(rewritten) {
    const queryVec = await generateEmbedding(rewritten.standaloneQuery, 'RETRIEVAL_QUERY');
    if (!queryVec || typeof FieldValue.vector !== 'function') return [];

    const vectorVal = FieldValue.vector(queryVec);
    const colRef = db.collection('searchIndex');

    const runFindNearest = async (baseQuery, limitCount) => {
      const snap = await baseQuery
        .findNearest('embedding', vectorVal, {
          limit: limitCount,
          distanceMeasure: 'COSINE',
          distanceResultField: 'vectorDistance'
        })
        .get();
      const rows = [];
      snap.forEach(doc => rows.push({ id: doc.id, ...doc.data() }));
      return rows;
    };

    try {
      let filteredRows = [];
      if (rewritten.location && rewritten.niche) {
        try {
          filteredRows = await runFindNearest(
            colRef.where('locationSlug', '==', rewritten.location).where('nicheSlug', '==', rewritten.niche),
            12
          );
        } catch (idxErr) {
          console.warn('[VectorArm] Composite location+niche vector index fallback:', idxErr.message);
        }
      } else if (rewritten.location) {
        try {
          filteredRows = await runFindNearest(colRef.where('locationSlug', '==', rewritten.location), 15);
        } catch (idxErr) {
          console.warn('[VectorArm] Composite location vector index fallback:', idxErr.message);
        }
      } else if (rewritten.niche) {
        try {
          filteredRows = await runFindNearest(colRef.where('nicheSlug', '==', rewritten.niche), 15);
        } catch (idxErr) {
          console.warn('[VectorArm] Composite niche vector index fallback:', idxErr.message);
        }
      }

      if (filteredRows.length >= 4) return filteredRows;

      const globalRows = await runFindNearest(colRef, 16);
      const merged = new Map();
      filteredRows.forEach(r => merged.set(r.id, r));
      globalRows.forEach(r => {
        if (!merged.has(r.id)) merged.set(r.id, r);
      });
      return Array.from(merged.values());
    } catch (err) {
      console.warn('[VectorArm] Vector search unavailable, keyword arm carrying:', err.message);
      return [];
    }
  }

  async function runKeywordArm(rewritten) {
    const colRef = db.collection('searchIndex');
    const allTokens = Array.from(new Set([
      ...(rewritten.keywords || []),
      ...normalizeTextTokens(rewritten.standaloneQuery)
    ])).slice(0, 30);

    const locAliasSet = new Set(
      rewritten.location
        ? (LOCATION_ALIASES[rewritten.location] || [rewritten.location]).flatMap(a => normalizeTextTokens(a))
        : []
    );
    const serviceTokens = rewritten.location
      ? allTokens.filter(t => !locAliasSet.has(t))
      : allTokens;
    const tokenQueryList = (serviceTokens.length > 0 ? serviceTokens : allTokens).slice(0, 25);

    const tasks = [];

    if (tokenQueryList.length > 0) {
      tasks.push(
        colRef.where('searchTokens', 'array-contains-any', tokenQueryList).limit(35).get()
      );
    }

    if (rewritten.location && rewritten.niche) {
      tasks.push(
        colRef
          .where('locationSlug', '==', rewritten.location)
          .where('nicheSlug', '==', rewritten.niche)
          .limit(25)
          .get()
      );
    }
    if (rewritten.location) {
      tasks.push(
        colRef.where('locationSlug', '==', rewritten.location).limit(50).get()
      );
    } else if (rewritten.niche) {
      tasks.push(
        colRef.where('nicheSlug', '==', rewritten.niche).limit(30).get()
      );
    }

    if (tasks.length === 0) return [];

    const results = await Promise.allSettled(tasks);
    const byId = new Map();
    for (const res of results) {
      if (res.status === 'fulfilled') {
        res.value.forEach(doc => {
          if (!byId.has(doc.id)) byId.set(doc.id, { id: doc.id, ...doc.data() });
        });
      }
    }

    const querySet = new Set(allTokens);
    const serviceSet = new Set(tokenQueryList);
    const qLower = rewritten.standaloneQuery.toLowerCase();

    const scored = Array.from(byId.values()).map(doc => {
      const docTokens = Array.isArray(doc.searchTokens) ? doc.searchTokens : [];
      let overlap = 0;
      for (const t of docTokens) {
        if (serviceSet.has(t)) overlap += 2;
        else if (querySet.has(t)) overlap += 1;
      }
      const nameLower = (doc.name || '').toLowerCase();
      if (nameLower && qLower.includes(nameLower)) overlap += 6;
      if (rewritten.location && doc.locationSlug === rewritten.location) overlap += 3;
      if (rewritten.niche && doc.nicheSlug === rewritten.niche) overlap += 3;
      return { doc, kwScore: overlap };
    });

    scored.sort((a, b) => b.kwScore - a.kwScore);
    return scored.map(s => s.doc);
  }

  function fuseAndRankCandidates(vectorDocs, keywordDocs, rewritten, limit = 7) {
    const candidates = new Map();
    const RRF_K = 60;

    vectorDocs.forEach((doc, idx) => {
      const dist = typeof doc.vectorDistance === 'number' ? doc.vectorDistance : 0.5;
      const rrf = (1 / (RRF_K + idx + 1)) * (dist < 0.65 ? 1.25 : 0.8);
      candidates.set(doc.id, { doc, score: rrf, fromVector: true, fromKeyword: false });
    });

    keywordDocs.forEach((doc, idx) => {
      const rrf = 1 / (RRF_K + idx + 1);
      if (candidates.has(doc.id)) {
        const entry = candidates.get(doc.id);
        entry.score += rrf * 1.15;
        entry.fromKeyword = true;
      } else {
        candidates.set(doc.id, { doc, score: rrf, fromVector: false, fromKeyword: true });
      }
    });

    const queryLower = rewritten.standaloneQuery.toLowerCase();
    const amenityTokens = rewritten.amenities || [];

    for (const entry of candidates.values()) {
      const d = entry.doc;
      let bonus = 0;

      if (rewritten.location) {
        if (d.locationSlug === rewritten.location) bonus += 0.025;
        else if (Array.isArray(d.locationAliases) && d.locationAliases.includes(rewritten.location)) bonus += 0.012;
        else bonus -= 0.015;
      }

      if (rewritten.niche) {
        if (d.nicheSlug === rewritten.niche) bonus += 0.022;
        else bonus -= 0.008;
      }

      if (rewritten.maxPriceKES && d.minPriceKES > 0) {
        if (d.minPriceKES <= rewritten.maxPriceKES) bonus += 0.020;
        else bonus -= 0.025;
      }

      if (amenityTokens.length > 0 && Array.isArray(d.searchTokens)) {
        const tokenSet = new Set(d.searchTokens);
        const hits = amenityTokens.filter(a => tokenSet.has(a)).length;
        bonus += hits * 0.008;
      }

      if (d.name && queryLower.includes(d.name.toLowerCase())) {
        bonus += 0.04;
      }

      if (!d.isGated) {
        bonus += 0.018;
      } else {
        bonus -= 0.015;
      }

      const pos = Number(d.directoryPosition);
      if (Number.isFinite(pos) && pos >= 1 && pos <= 20) {
        bonus += (21 - pos) * 0.0005;
      }

      if (d.bookingsEnabled) bonus += 0.004;
      if (Array.isArray(d.topBookingItems) && d.topBookingItems.length > 0) bonus += 0.003;

      entry.score += bonus;
    }

    const ranked = Array.from(candidates.values()).sort((a, b) => b.score - a.score);
    return ranked.slice(0, limit).map(r => r.doc);
  }

  // =========================================================================
  // 6. HOMEPAGE HYBRID CONCIERGE ENTRYPOINT
  // =========================================================================
  async function answerHomepageQuery({ question, chatHistory = [] }) {
    const overview = await getDirectoryOverview();
    if (!overview) {
      return {
        answer: 'My search index is currently being updated. Please try again in a few minutes.'
      };
    }

    const history = cleanChatHistory(chatHistory, question);
    const rewritten = await rewriteUserQuery(question, history, overview);

    if (shouldClarifyBeforeSearch(rewritten, history, overview, question)) {
      return await answerWithoutSearchReads({ question, history, overview, rewritten });
    }

    const [vectorRes, keywordRes] = await Promise.allSettled([
      runVectorArm(rewritten),
      runKeywordArm(rewritten)
    ]);

    const vectorDocs = vectorRes.status === 'fulfilled' ? vectorRes.value : [];
    const keywordDocs = keywordRes.status === 'fulfilled' ? keywordRes.value : [];
    const winners = fuseAndRankCandidates(vectorDocs, keywordDocs, rewritten, 7);

    const historyText = history.length > 0
      ? 'PREVIOUS CONVERSATION:\n' + history.map(m => `${m.role === 'user' ? 'User' : 'AI'}: ${m.text}`).join('\n') + '\n\n'
      : '';

    const includeOverview = rewritten.needsGlobalOverview || winners.length < 2;
    const overviewBlock = includeOverview
      ? `\nDIRECTORY OVERVIEW MAP:\n${overview.compactPromptSummary || ''}\n`
      : '';

    const listingsBlock = winners.length > 0
      ? winners.map((w, i) => `[Result ${i + 1}]\n${w.factSheet}`).join('\n\n')
      : 'No exact matching listings were found in the index for this query.';

    const prompt = `You are the Kedirectory Global Assistant, a warm, human-like, and intelligent Kenyan AI concierge.
${historyText}${overviewBlock}
TOP MATCHING LISTINGS & BUSINESSES (SOURCE OF TRUTH):
${listingsBlock}

VISITOR QUESTION: "${question}"
INTERPRETED INTENT: "${rewritten.standaloneQuery}"

STRICT FORMATTING & CONVERSATIONAL RULES:
1. TONE & LANGUAGE: Understand English, Swahili, and Sheng naturally and mirror the visitor's conversational tone warmly without sounding robotic. Do NOT start with "Karibu!" after the first message.
2. SOURCE OF TRUTH: Answer using ONLY the facts provided above. NEVER invent phone numbers, prices, amenities, or URLs.
3. ORGANIZED VISUAL OUTPUT:
   - Start with 1 short, clear direct sentence.
   - When presenting 1 or more matching businesses, include a clickable link using its exact Page URL (e.g., "• <a href="${BASE_URL}/...">Business Name</a> — ...").
   - Also link any matching directory from Page URL / Directory / Active Directories where helpful (<a href="${BASE_URL}/.../">Browse all in ...</a>).
   - Never output raw markdown headings like ###.
4. CONTACTS & BOOKING (ACTIVE ONLY): If Status is "Active" and the visitor asks how to reach or book them, provide clickable links:
   - Phone: <a href="tel:...">...</a>
   - WhatsApp: <a href="https://wa.me/...">Chat on WhatsApp</a>
5. STANDING GATE RULE: If a listing's Status is "Gated/Lapsed", NEVER reveal or guess any phone number, WhatsApp, or booking link for it — state that contact details are temporarily unavailable and refer them to the Kedirectory Helpline at the bottom of the page.
6. If real bookable item prices are listed (Catalog Items/Prices), mention them accurately in KES.
7. If there is no good match above, politely say we don't have an exact match yet and suggest a nearby town or category from the Directory Overview Map with clickable links.
8. LOCATION CLARITY: "Hindi" ALWAYS refers to the town of Hindi in Lamu County, Kenya. Never mention or write in the Hindi language.`;

    const answer = await callTaskAI('chat_reply', prompt, {
      isJson: false,
      temperature: 0.3,
      timeoutMs: 25000
    });

    return { answer: String(answer || '').trim() };
  }

  // =========================================================================
  // 7. MARKETPLACE SHOPKEEPER SALESPERSON AI (NATURAL, GROUNDED, MAX 3 PICKS)
  // =========================================================================
  function buildPaymentTermsLabel(doc) {
    const ps = doc.paymentSummary || {};
    const parts = [];
    if (ps.payOnArrival !== false) parts.push('Pay on delivery/arrival');
    if (ps.directMpesa) parts.push('Direct M-Pesa');
    else if (ps.payAfterConfirm !== false) parts.push('Pay after confirmation');
    if (ps.serviceMode) parts.push(ps.serviceMode);
    return parts.join(' • ') || 'Direct to business (0% commission)';
  }

  function scoreMarketplaceItems(docs, rewritten, buyerLocationSlug) {
    const rawTokens = normalizeTextTokens(rewritten.standaloneQuery);
    const expandedTokens = expandWithSynonyms(rawTokens, 40);
    const tokenSet = new Set(expandedTokens);
    const rawSet = new Set(rawTokens);

    const locAliasSet = new Set(
      buyerLocationSlug
        ? (LOCATION_ALIASES[buyerLocationSlug] || [buyerLocationSlug]).flatMap(a => normalizeTextTokens(a))
        : []
    );
    const productTokens = rawTokens.filter(t => !locAliasSet.has(t) && !['near', 'me', 'cheap', 'cheaper', 'cheapest', 'under', 'below', 'deliver', 'delivery', 'pay'].includes(t));
    const productExpanded = new Set(expandWithSynonyms(productTokens, 40));

    const itemMatches = [];
    const fallbackShops = [];

    for (const d of docs) {
      if (!d || d.isGated) continue;

      const isExactLoc = buyerLocationSlug && d.locationSlug === buyerLocationSlug;
      const isNearbyLoc = buyerLocationSlug && !isExactLoc && Array.isArray(d.locationAliases) && d.locationAliases.includes(buyerLocationSlug);
      const locBonus = isExactLoc ? 25 : (isNearbyLoc ? 8 : (buyerLocationSlug ? -10 : 0));

      const items = Array.isArray(d.catalogItems) && d.catalogItems.length > 0
        ? d.catalogItems
        : (Array.isArray(d.topBookingItems) ? d.topBookingItems : []);

      if (d.bookingsEnabled && items.length > 0) {
        let bestItemForShop = null;
        let bestItemScore = -999;

        for (const it of items) {
          const itemTokens = normalizeTextTokens(`${it.name} ${it.category} ${it.description || ''}`);
          let matchHits = 0;
          let exactHits = 0;

          for (const t of itemTokens) {
            if (productTokens.includes(t)) exactHits += 1;
            if (productExpanded.has(t) || rawSet.has(t) || tokenSet.has(t)) matchHits += 1;
          }

          if (productTokens.length > 0 && matchHits === 0) {
            const shopTokens = new Set(Array.isArray(d.searchTokens) ? d.searchTokens : []);
            const shopHit = productTokens.some(pt => shopTokens.has(pt));
            if (!shopHit) continue;
          }

          let score = (exactHits * 12) + (matchHits * 4) + locBonus;

          if (rewritten.maxPriceKES && it.priceKES > 0) {
            if (it.priceKES <= rewritten.maxPriceKES) score += 14;
            else score -= 18;
          }
          if (rewritten.wantsDelivery && /deliver/i.test(d.paymentSummary?.serviceMode || '')) {
            score += 8;
          }
          if (rewritten.wantsPayOnDelivery && d.paymentSummary?.payOnArrival !== false) {
            score += 8;
          }
          if (it.photo) score += 3;
          if (it.priceKES > 0) score += 4;

          if (score > bestItemScore) {
            bestItemScore = score;
            bestItemForShop = it;
          }
        }

        if (bestItemForShop) {
          itemMatches.push({
            shop: d,
            item: bestItemForShop,
            score: bestItemScore,
            isExactLoc,
            isNearbyLoc
          });
          continue;
        }
      }

      const shopTokens = new Set(Array.isArray(d.searchTokens) ? d.searchTokens : []);
      const shopOverlap = productTokens.filter(pt => shopTokens.has(pt)).length;
      if (shopOverlap > 0 || (rewritten.niche && d.nicheSlug === rewritten.niche)) {
        fallbackShops.push({
          shop: d,
          score: (shopOverlap * 8) + locBonus + (d.verified ? 4 : 0),
          isExactLoc,
          isNearbyLoc
        });
      }
    }

    itemMatches.sort((a, b) => b.score - a.score || (a.item.priceKES || 999999) - (b.item.priceKES || 999999));
    fallbackShops.sort((a, b) => b.score - a.score);

    const topPicks = itemMatches.slice(0, 3);
    if (topPicks.length >= 2) {
      const priced = topPicks.filter(p => p.item.priceKES > 0).sort((a, b) => a.item.priceKES - b.item.priceKES);
      const cheapest = priced[0];
      topPicks.forEach((p, idx) => {
        if (cheapest && p === cheapest) p.tag = 'Best Price';
        else if (p.isNearbyLoc && !p.isExactLoc) p.tag = `Nearby (${p.shop.locationDisplay})`;
        else if (idx === 0) p.tag = 'Top Match';
        else p.tag = 'Great Option';
      });
    } else if (topPicks.length === 1) {
      topPicks[0].tag = topPicks[0].isNearbyLoc && !topPicks[0].isExactLoc
        ? `Closest Match (${topPicks[0].shop.locationDisplay})`
        : 'Top Match';
    }

    return {
      topItems: topPicks,
      fallbackShops: fallbackShops.slice(0, 3)
    };
  }

  async function answerMarketplaceQuery({ question, chatHistory = [], buyerTown = '', nicheSlug = '', nicheDisplay = '', itemContext = null }) {
    const overview = await getDirectoryOverview();
    if (!overview) {
      return {
        answer: 'Our shop catalog is updating right now. Please try again in a moment.'
      };
    }

    const history = cleanChatHistory(chatHistory, question);
    const cleanBuyerTown = slugify(buyerTown || '');
    const activeNicheSlug = slugify(nicheSlug || (itemContext && itemContext.nicheSlug) || '');
    const activeNicheName = String(nicheDisplay || (itemContext && itemContext.nicheDisplay) || '').trim();
    const isNearMeAsk = /\b(near me|nearby|closest|around me|around here|karibu nami|hapa karibu)\b/i.test(question);

    const [rewritten, nicheDoc] = await Promise.all([
      rewriteUserQuery(question, history, overview),
      activeNicheSlug ? getNicheBlueprintCached(activeNicheSlug) : Promise.resolve(null)
    ]);

    let activeLoc = rewritten.location;
    if (!activeLoc && cleanBuyerTown) {
      const validLocs = new Set((overview.locations || []).map(l => l.slug));
      if (validLocs.has(cleanBuyerTown)) activeLoc = cleanBuyerTown;
    }
    if (activeNicheSlug && !rewritten.niche) {
      rewritten.niche = activeNicheSlug;
    }

    const wantsDelivery = /\b(deliver|delivery|peleka|boda|shipping|send)\b/i.test(rewritten.standaloneQuery);
    const wantsPayOnDelivery = /\b(pay on delivery|cash on delivery|on arrival|lipa baadaye)\b/i.test(rewritten.standaloneQuery);
    rewritten.wantsDelivery = wantsDelivery;
    rewritten.wantsPayOnDelivery = wantsPayOnDelivery;
    if (activeLoc) rewritten.location = activeLoc;

    if (rewritten.intentType === 'greeting_or_vague' && !cleanBuyerTown && !activeNicheSlug && !itemContext) {
      const sampleTowns = (overview.locations || []).slice(0, 4).map(l => l.name).join(', ');
      return {
        answer: `What are you looking to buy or book today? Tell me the item and your town${sampleTowns ? ` (e.g. ${sampleTowns})` : ''} and I'll find real prices and trusted local shops for you.`
      };
    }

    if (isNearMeAsk && !activeLoc && !itemContext) {
      const sampleTowns = (overview.locations || []).slice(0, 5).map(l => l.name).join(', ');
      return {
        answer: `Which town or estate are you in right now? Tell me your area${sampleTowns ? ` (for example: ${sampleTowns})` : ''} so I show you the closest shops and prices.`
      };
    }

    let liveFocusedItem = null;
    if (itemContext && itemContext.itemDocId) {
      try {
        const iSnap = await db.collection('marketplaceItems').doc(String(itemContext.itemDocId)).get();
        if (iSnap.exists && iSnap.data().isGated !== true) {
          liveFocusedItem = iSnap.data();
        }
      } catch (e) {}
    }

    const queryTasks = [
      runVectorArm(rewritten),
      runKeywordArm(rewritten),
      activeLoc
        ? db.collection('searchIndex').where('locationSlug', '==', activeLoc).where('bookingsEnabled', '==', true).limit(40).get()
        : db.collection('searchIndex').where('bookingsEnabled', '==', true).limit(60).get()
    ];
    if (activeNicheSlug) {
      queryTasks.push(
        db.collection('searchIndex').where('nicheSlug', '==', activeNicheSlug).limit(40).get()
      );
    }

    const results = await Promise.allSettled(queryTasks);
    const mergedMap = new Map();
    results.forEach((res) => {
      if (res.status !== 'fulfilled' || !res.value) return;
      if (Array.isArray(res.value)) {
        res.value.forEach(d => { if (d && !mergedMap.has(d.id)) mergedMap.set(d.id, d); });
      } else if (typeof res.value.forEach === 'function') {
        res.value.forEach(doc => { if (!mergedMap.has(doc.id)) mergedMap.set(doc.id, { id: doc.id, ...doc.data() }); });
      }
    });

    const { topItems, fallbackShops } = scoreMarketplaceItems(Array.from(mergedMap.values()), rewritten, activeLoc);

    const historyText = history.length > 0
      ? 'RECENT CHAT:\n' + history.map(m => `${m.role === 'user' ? 'Buyer' : 'Assistant'}: ${m.text}`).join('\n') + '\n\n'
      : '';

    const bp = nicheDoc && nicheDoc.marketplaceBlueprint ? nicheDoc.marketplaceBlueprint : null;
    let specialistBlock = "";
    if (bp || activeNicheName) {
      const parts = [];
      if (activeNicheName) parts.push(`Specialty Category: ${activeNicheName} (${BASE_URL}/marketplace/${activeNicheSlug}/)`);
      if (bp && bp.practicalGuide) parts.push(`Buyer Practical Guide: ${bp.practicalGuide}`);
      if (bp && Array.isArray(bp.buyerChecklist) && bp.buyerChecklist.length) {
        parts.push(`Anti-Scam & Inspection Tips: ${bp.buyerChecklist.slice(0, 4).join(' | ')}`);
      }
      if (bp && Array.isArray(bp.scanAnchors) && bp.scanAnchors.length) {
        parts.push(`Key Specs Buyers Check: ${bp.scanAnchors.join(', ')}`);
      }
      specialistBlock = `\nNICHE SPECIALIST KNOWLEDGE:\n${parts.join("\n")}\n`;
    }

    let focusedItemBlock = "";
    const itemSrc = liveFocusedItem || itemContext;
    if (itemSrc && itemSrc.name) {
      const fPrice = Number(itemSrc.priceKES) > 0 ? `KES ${Math.round(Number(itemSrc.priceKES)).toLocaleString("en-KE")}${itemSrc.priceUnit ? " " + itemSrc.priceUnit : ""}` : "Ask seller for quote";
      const fSpecs = itemSrc.specs && typeof itemSrc.specs === "object" ? Object.entries(itemSrc.specs).map(([k, v]) => `${k}: ${v}`).join(", ") : "";
      const fBulk = Array.isArray(itemSrc.bulkTiers) && itemSrc.bulkTiers.length ? itemSrc.bulkTiers.map(t => `${t.minQty}+ @ KES ${t.priceKES}`).join(", ") : "";
      const fUrl = itemSrc.url ? `${BASE_URL}${itemSrc.url}` : "";
      const fShopUrl = itemSrc.shopUrl ? `${BASE_URL}${itemSrc.shopUrl}#shop` : "";
      focusedItemBlock = [
        "\nCURRENT ITEM VIEWED BY BUYER (PRIMARY SUBJECT):",
        `Item: ${itemSrc.name} | Price: ${fPrice} | Status: ${itemSrc.status || "active"}`,
        itemSrc.shopName ? `Shop: ${itemSrc.shopName} in ${itemSrc.townDisplay || activeLoc || "Kenya"}` : "",
        fSpecs ? `Specs: ${fSpecs}` : "",
        fBulk ? `Bulk Pricing Tiers: ${fBulk}` : "",
        itemSrc.fullDescription || itemSrc.description ? `Details: ${String(itemSrc.fullDescription || itemSrc.description).slice(0, 500)}` : "",
        fUrl ? `Item Page: ${fUrl}` : "",
        fShopUrl ? `Seller Shop: ${fShopUrl}` : ""
      ].filter(Boolean).join("\n") + "\n";
    }

    const candidateLines = topItems.map((pick, idx) => {
      const s = pick.shop;
      const it = pick.item;
      const priceStr = it.priceKES > 0
        ? `KES ${it.priceKES.toLocaleString('en-KE')}${it.priceUnit ? ' ' + it.priceUnit : ''}`
        : 'Ask shop for quote';
      const orderUrl = `${BASE_URL}${s.url}?item=${encodeURIComponent(it.id)}#shop`;
      const profileUrl = `${BASE_URL}${s.url}`;
      const waText = encodeURIComponent(`Hi ${s.name}, I saw ${it.name}${it.priceKES > 0 ? ' (KES ' + it.priceKES + ')' : ''} on Kedirectory. Is it available?`);
      const waLink = s.whatsapp ? `https://wa.me/${s.whatsapp}?text=${waText}` : '';
      const modeAction = s.commerceMode === 'booking' ? 'Book' : 'Order';

      return [
        `[Option ${idx + 1} — ${pick.tag}]`,
        `Item: ${it.name} (${priceStr})`,
        `Shop: ${s.name} in ${s.locationDisplay}`,
        `Payment & Service: ${buildPaymentTermsLabel(s)}`,
        `${modeAction} Link: ${orderUrl}`,
        `Profile Link: ${profileUrl}`,
        waLink ? `WhatsApp Link: ${waLink}` : ''
      ].filter(Boolean).join('\n');
    }).join('\n\n');

    const fallbackLines = fallbackShops.map((f, idx) => {
      const s = f.shop;
      const profileUrl = `${BASE_URL}${s.url}`;
      const waText = encodeURIComponent(`Hi ${s.name}, I found you on Kedirectory and I'm inquiring about availability and prices.`);
      const waLink = s.whatsapp ? `https://wa.me/${s.whatsapp}?text=${waText}` : '';
      return [
        `[Directory Shop ${idx + 1}]`,
        `Shop: ${s.name} (${s.nicheDisplay}) in ${s.locationDisplay}`,
        `Profile Link: ${profileUrl}`,
        s.phoneDisplay ? `Phone: tel:${s.phone}` : '',
        waLink ? `WhatsApp Link: ${waLink}` : ''
      ].filter(Boolean).join('\n');
    }).join('\n\n');

    const knownTownsLine = (overview.locations || []).slice(0, 12).map(l => l.name).join(', ');
    const roleDesc = itemSrc && itemSrc.name
      ? `a sharp Kenyan product & shop specialist helping a buyer evaluate "${itemSrc.name}"`
      : activeNicheName
        ? `a sharp, warm Kenyan ${activeNicheName} specialist & shopper on Kedirectory Marketplace`
        : "a sharp, warm, natural Kenyan shopkeeper & personal shopper on Kedirectory Marketplace";

    const prompt = `You are ${roleDesc}.
${historyText}${specialistBlock}${focusedItemBlock}BUYER MESSAGE: "${question}"
BUYER TOWN CONTEXT: ${activeLoc || 'Not specified yet'}

VERIFIED MARKETPLACE OPTIONS (USE ONLY THESE — NEVER INVENT PRICES OR LINKS):
${candidateLines || 'No fixed-price catalog items matched directly.'}

${(!topItems.length && fallbackLines) ? `VERIFIED LOCAL SHOPS IN DIRECTORY:\n${fallbackLines}\n` : ''}
ACTIVE TOWNS ON KEDIRECTORY: ${knownTownsLine}
MARKETPLACE LOBBY LINK: ${BASE_URL}/marketplace/

STRICT CONVERSATIONAL & SALES RULES:
1. NATURAL HUMAN TONE: NEVER start with "Karibu!", "Hello!", "Certainly!", or robotic filler. Talk directly and helpfully like a knowledgeable Kenyan specialist. Mirror English, Swahili, or Sheng naturally.
2. ULTRA-CONCISE (MOBILE FRIENDLY): Keep the entire reply crisp and scannable (1 short opening line + max 3 bulleted options or practical inspection tips). No long essays, no ### markdown headings.
3. ITEM-LEVEL & NICHE EXPERTISE: When CURRENT ITEM VIEWED BY BUYER is provided, answer specs/bulk/status questions directly from it first, and suggest alternatives from VERIFIED MARKETPLACE OPTIONS if sold/out of stock or if buyer asks to compare. When NICHE SPECIALIST KNOWLEDGE is provided, weave relevant anti-scam or spec checks naturally when asked what to check.
4. FOR EACH OPTION (UP TO 3), INCLUDE ON 1–2 CLEAN LINES:
   - Label + Item & exact KES Price + Shop & Town
   - Short payment terms (e.g. "Pay on delivery / direct M-Pesa")
   - Exact clickable links from above: <a href="...">Order / Book</a> (or <a href="...">Profile</a>) and <a href="https://wa.me/...">WhatsApp</a>
5. ZERO DEAD ENDS: If VERIFIED MARKETPLACE OPTIONS is empty but VERIFIED LOCAL SHOPS IN DIRECTORY has matches, offer those verified dealers to WhatsApp/Call directly. Also link <a href="${BASE_URL}/marketplace/">Browse All Marketplace Categories</a> if buyer wants another category.
6. LOCATION CLARITY: "Hindi" ALWAYS means Hindi town in Lamu County, Kenya. Never write in the Hindi language.`;

    const answer = await callTaskAI('chat_reply', prompt, {
      isJson: false,
      temperature: 0.3,
      timeoutMs: 22000
    });

    return { answer: String(answer || '').trim() };
  }

  return {
    callTaskAI,
    generateEmbedding,
    rebuildAllSearchIndex,
    rebuildDirectoryOverview,
    syncSingleDirectory,
    syncSingleBusiness,
    answerHomepageQuery,
    answerMarketplaceQuery,
    stripPhones
  };
};