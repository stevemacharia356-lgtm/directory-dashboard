// AI Content Bundles (3-in-1 & 2-in-1), URL/Text Auto-Filler, 3-Way AI Catalog Importer & 6-Provider Router Wrapper
const {
  lookupKenyaCounty,
  normalizeKenyaLocation,
  isHindiLocation,
  parseGoogleMapsUrl,
  resolveGoogleMapUrl,
  fetchSafePublicWebpage
} = require('./utils-geo');
const {
  normalizeSpacingHygiene,
  restoreBrandCasing
} = require('./utils-proofread');

function slugify(str) {
  return String(str || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function isGoogleMapsLink(rawUrl) {
  try {
    const u = new URL(String(rawUrl || '').trim());
    const h = u.hostname.toLowerCase();
    return (
      h === 'maps.app.goo.gl' ||
      h === 'goo.gl' ||
      h === 'g.co' ||
      h === 'share.google' ||
      (h.includes('google.') && (u.pathname.includes('/maps') || h.startsWith('maps.')))
    );
  } catch (e) {
    return false;
  }
}

function parseJsonObjectSafe(rawText) {
  const txt = String(rawText || '').trim();
  if (!txt) return null;
  try {
    return JSON.parse(txt);
  } catch (e) {
    const match = txt.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]);
    } catch (e2) {
      return null;
    }
  }
}

function parseJsonArraySafe(rawText) {
  const txt = String(rawText || '').trim();
  if (!txt) return null;
  try {
    const parsed = JSON.parse(txt);
    if (Array.isArray(parsed)) return parsed;
    if (parsed && Array.isArray(parsed.items)) return parsed.items;
  } catch (e) {
    const arrMatch = txt.match(/\[[\s\S]*\]/);
    if (arrMatch) {
      try {
        const parsed = JSON.parse(arrMatch[0]);
        if (Array.isArray(parsed)) return parsed;
      } catch (e2) {}
    }
    const objMatch = txt.match(/\{[\s\S]*\}/);
    if (objMatch) {
      try {
        const parsed = JSON.parse(objMatch[0]);
        if (parsed && Array.isArray(parsed.items)) return parsed.items;
      } catch (e3) {}
    }
  }
  return null;
}

module.exports = function createAiBundlesModule({
  functions,
  hybridSearch,
  callAI,
  isAdmin,
  requireActiveWorker,
  verifyListingOwnership
}) {
  // Extensible 6-Provider Task AI Helper
  async function callSixthProviderIfConfigured(prompt, isJson, timeoutMs = 22000) {
    const cfg = (typeof functions.config === 'function' ? functions.config() : {}) || {};
    const openRouterKey = process.env.OPENROUTER_API_KEY || cfg.openrouter?.key || '';
    const anthropicKey = process.env.ANTHROPIC_API_KEY || cfg.anthropic?.key || '';

    if (openRouterKey) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const body = {
          model: process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.3-70b-instruct',
          messages: [
            { role: 'system', content: 'You are a helpful assistant.' },
            { role: 'user', content: prompt }
          ],
          temperature: 0.3
        };
        if (isJson) body.response_format = { type: 'json_object' };
        const resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${openRouterKey}`
          },
          body: JSON.stringify(body),
          signal: controller.signal
        });
        if (!resp.ok) throw new Error(`OpenRouter HTTP ${resp.status}`);
        const json = await resp.json();
        const content = json.choices?.[0]?.message?.content;
        if (content) return content;
      } finally {
        clearTimeout(timer);
      }
    }

    if (anthropicKey) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const resp = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': anthropicKey,
            'anthropic-version': '2023-06-01'
          },
          body: JSON.stringify({
            model: process.env.ANTHROPIC_MODEL || 'claude-3-5-haiku-latest',
            max_tokens: 2048,
            temperature: 0.3,
            messages: [{ role: 'user', content: prompt }]
          }),
          signal: controller.signal
        });
        if (!resp.ok) throw new Error(`Anthropic HTTP ${resp.status}`);
        const json = await resp.json();
        const content = json.content?.[0]?.text;
        if (content) return content;
      } finally {
        clearTimeout(timer);
      }
    }

    throw new Error('6th provider not configured');
  }

  async function callTaskRoutedAI(task, prompt, { isJson = false, base64Image = null, mimeType = null, timeoutMs = 28000 } = {}) {
    try {
      return await hybridSearch.callTaskAI(task, prompt, { isJson, base64Image, mimeType, timeoutMs });
    } catch (primaryErr) {
      if (!base64Image) {
        try {
          return await callSixthProviderIfConfigured(prompt, isJson, timeoutMs);
        } catch (sixthErr) {
          return await callAI(prompt, isJson, null, null, task);
        }
      }
      return await callAI(prompt, isJson, base64Image, mimeType, task);
    }
  }

  // =========================================================================
  // 1. 3-IN-1 LISTING CONTENT BUNDLE (SUMMARY + 3 FAQs + BLOG IN ONE CALL)
  // =========================================================================
  async function generateListingContentBundle({ listingData, nicheDisplay, locationDisplay }) {
    const biz = listingData && typeof listingData === 'object' ? listingData : {};
    const name = String(biz.name || 'Business').trim();
    const niche = String(nicheDisplay || biz.nicheDisplay || biz.niche || 'business').trim();
    const location = String(locationDisplay || biz.locationDisplay || biz.location || 'Kenya').trim();
    const nowIso = new Date().toISOString();

    const contextPayload = {
      name,
      niche,
      location,
      county: biz.county || (isHindiLocation(location) ? 'Lamu County' : ''),
      phoneDisplay: biz.phoneDisplay || biz.phone || '',
      hours: biz.hours || '',
      directions: biz.directions || '',
      summaryProvided: biz.summary || '',
      website: biz.website || '',
      nicheSpecific: biz.nicheSpecific || {},
      ownerStory: biz.ownerStory || ''
    };

    const prompt = `You are an expert Kenyan local SEO writer following Google's E-E-A-T guidelines.
Generate the complete page content bundle (Summary, 3 FAQs, and Blog Review) for "${name}", a "${niche}" located in "${location}", Kenya, in ONE JSON response.

SOURCE OF TRUTH (USE ONLY THESE FACTS — DO NOT INVENT PRICES, AMENITIES, AWARDS, OR CLAIMS):
${JSON.stringify(contextPayload, null, 2)}

STRICT RULES:
1. "summary": 60 to 100 words. First sentence states business name, category ("${niche}"), and town ("${location}"). Third person ("they", never "I/we"). Plain text only (no markdown, no exclamation points). End with a practical reason to visit or contact.
2. "faqs": Array of EXACTLY 3 objects {"question": "...", "answer": "..."} grounded strictly in the source facts above.
3. "blog": Object {"title": "...", "excerpt": "...", "body": "..."}:
   - "title": Punchy SEO-optimized title including "${name}" and "${location}".
   - "excerpt": 2 concise sentences under 160 characters.
   - "body": 400 to 600 words in clean Markdown using ## subheadings. Honest Kenyan context (local transport, landmarks, M-Pesa where relevant). Third person. Zero exclamation points. Never use clichés like "nestled in the heart of".
4. Do NOT repeat the exact same wording across summary, FAQs, and blog.
5. LOCATION CLARITY: If the location name is "Hindi", it refers to the town of Hindi in Lamu County, Kenya. ALWAYS write in English, never in the Hindi language.

Output ONLY valid JSON in this exact shape:
{
  "summary": "...",
  "faqs": [
    {"question": "...", "answer": "..."},
    {"question": "...", "answer": "..."},
    {"question": "...", "answer": "..."}
  ],
  "blog": {
    "title": "...",
    "excerpt": "...",
    "body": "..."
  }
}`;

    const raw = await callTaskRoutedAI('content_gen', prompt, { isJson: true, timeoutMs: 45000 });
    const parsed = parseJsonObjectSafe(raw);

    if (!parsed || !parsed.summary || !Array.isArray(parsed.faqs) || !parsed.blog || !parsed.blog.title || !parsed.blog.body) {
      throw new Error('AI bundle returned incomplete JSON structure (missing summary, faqs, or blog).');
    }

    const cleanSummary = String(parsed.summary).trim();
    const cleanFaqs = parsed.faqs
      .filter(f => f && f.question && f.answer)
      .slice(0, 3)
      .map(f => ({
        question: String(f.question).trim(),
        answer: String(f.answer).trim()
      }));

    if (cleanSummary.length < 30 || cleanFaqs.length === 0) {
      throw new Error('AI bundle generated insufficient summary or FAQ content.');
    }

    const blogTitle = String(parsed.blog.title || `${name} in ${location}`).trim();
    const blogExcerpt = String(parsed.blog.excerpt || cleanSummary.slice(0, 155)).trim().slice(0, 200);
    const blogBody = String(parsed.blog.body || '').trim();

    if (blogBody.length < 120) {
      throw new Error('AI bundle generated insufficient blog body content.');
    }

    return {
      summary: cleanSummary,
      faqs: cleanFaqs,
      blog: {
        title: blogTitle,
        slug: slugify(blogTitle) || 'review',
        excerpt: blogExcerpt,
        body: blogBody,
        lastModified: nowIso
      }
    };
  }

  // =========================================================================
  // 2. 2-IN-1 DIRECTORY CONTENT BUNDLE (LOCATION DESC + 3 GLOBAL FAQs)
  // =========================================================================
  async function generateDirectoryContentBundle({ nicheDisplay, locationDisplay, county, subCounty }) {
    const niche = String(nicheDisplay || 'Business').trim();
    const location = String(locationDisplay || 'Kenya').trim();
    const resolvedCounty = String(county || (isHindiLocation(location) ? 'Lamu County' : '')).trim();

    const prompt = `You are an expert Kenyan local guide and SEO strategist.
Generate the Directory Introduction and Global FAQs for a "${niche} in ${location}" (${subCounty ? subCounty + ', ' : ''}${resolvedCounty || 'Kenya'}) directory page in ONE JSON response.

STRICT RULES:
1. "locationDescription": Maximum 100 words, broken into EXACTLY 2 short paragraphs separated by "\\n\\n".
   - Paragraph 1: Town overview, accessibility, and local transport/landmarks.
   - Paragraph 2: Why customers look for ${niche} services in ${location} and the local feel.
   - Third person, plain text, no markdown, no exclamation points.
2. "globalFaqs": Array of EXACTLY 3 helpful buyer/visitor FAQs {"question": "...", "answer": "..."} for someone comparing "${niche}" options in "${location}". Do NOT invent fake prices or fake business names.
3. LOCATION CLARITY: If the location name is "Hindi", it refers to the town of Hindi in Lamu County, Kenya. ALWAYS write in English, never in the Hindi language.

Output ONLY valid JSON:
{
  "locationDescription": "Paragraph 1...\\n\\nParagraph 2...",
  "globalFaqs": [
    {"question": "...", "answer": "..."},
    {"question": "...", "answer": "..."},
    {"question": "...", "answer": "..."}
  ]
}`;

    const raw = await callTaskRoutedAI('content_gen', prompt, { isJson: true, timeoutMs: 35000 });
    const parsed = parseJsonObjectSafe(raw);

    if (!parsed || !parsed.locationDescription || !Array.isArray(parsed.globalFaqs)) {
      throw new Error('AI directory bundle returned incomplete JSON.');
    }

    const locationDescription = String(parsed.locationDescription).trim();
    const globalFaqs = parsed.globalFaqs
      .filter(f => f && f.question && f.answer)
      .slice(0, 3)
      .map(f => ({
        question: String(f.question).trim(),
        answer: String(f.answer).trim()
      }));

    if (locationDescription.length < 30 || globalFaqs.length === 0) {
      throw new Error('AI directory bundle generated insufficient content.');
    }

    return {
      locationDescription,
      globalFaqs
    };
  }

  // =========================================================================
  // 3. URL / TEXT SMART AUTO-FILLER (WORKER + ADMIN)
  // =========================================================================
  const extractRateMap = new Map();

  async function extractBusinessFromUrlOrText({ url = '', rawText = '', nicheFields = [] }) {
    const cleanUrl = String(url || '').trim();
    const cleanPastedText = String(rawText || '').trim().slice(0, 7000);

    if (cleanUrl && isGoogleMapsLink(cleanUrl)) {
      const mapInfo = await resolveGoogleMapUrl(cleanUrl);
      return {
        success: true,
        sourceType: 'google_maps',
        blockedBySite: false,
        extracted: {
          name: mapInfo.suggestedName || '',
          coordinates: { lat: mapInfo.lat, lng: mapInfo.lng }
        },
        outsideKenyaWarning: mapInfo.outsideKenyaWarning,
        message: 'Extracted coordinates from Google Maps link!'
      };
    }

    let sourceMaterial = '';
    let preExtractedSocials = { facebook: '', instagram: '', twitter: '' };
    let preExtractedWebsite = '';
    let preMapCoords = null;

    if (cleanUrl) {
      const pageRes = await fetchSafePublicWebpage(cleanUrl);
      if (pageRes.blockedBySite) {
        return {
          success: true,
          sourceType: 'blocked_url',
          blockedBySite: true,
          message: pageRes.reason,
          extracted: null
        };
      }
      const sig = pageRes.signals;
      preExtractedWebsite = sig.pageUrl || cleanUrl;
      preExtractedSocials = sig.socialLinks || preExtractedSocials;
      sourceMaterial = [
        `SOURCE URL: ${sig.pageUrl}`,
        sig.title ? `PAGE TITLE: ${sig.title}` : '',
        sig.metaDesc ? `META DESCRIPTION: ${sig.metaDesc}` : '',
        sig.telLinks.length ? `PHONE LINKS: ${sig.telLinks.join(', ')}` : '',
        sig.mailtoLinks.length ? `EMAIL LINKS: ${sig.mailtoLinks.join(', ')}` : '',
        sig.waLinks.length ? `WHATSAPP LINKS: ${sig.waLinks.join(', ')}` : '',
        sig.jsonLdBlocks.length ? `STRUCTURED JSON-LD:\n${sig.jsonLdBlocks.join('\n')}` : '',
        `VISIBLE PAGE TEXT:\n${sig.cleanText}`
      ].filter(Boolean).join('\n\n');
    } else if (cleanPastedText) {
      const embeddedMap = parseGoogleMapsUrl(cleanPastedText);
      if (embeddedMap) {
        preMapCoords = { lat: embeddedMap.lat, lng: embeddedMap.lng };
      }
      sourceMaterial = `PASTED BUSINESS INFO:\n${cleanPastedText}`;
    } else {
      throw new Error('Please paste a business webpage URL or copied business text.');
    }

    const nicheFieldHints = Array.isArray(nicheFields) && nicheFields.length > 0
      ? `\nOPTIONAL NICHE-SPECIFIC FIELDS TO FILL ONLY IF EXPLICITLY EVIDENT:\n${JSON.stringify(
          nicheFields.slice(0, 12).map(f => ({
            key: f.nicheSpecificKey || f.fieldName,
            label: f.label,
            inputType: f.inputType,
            options: f.options || []
          }))
        )}\n`
      : '';

    const prompt = `You are a high-precision data extractor for a Kenyan business directory.
Extract ONLY facts explicitly present in the source text below. NEVER guess or invent missing numbers, hours, addresses, or features. Leave missing fields as empty string "".

${sourceMaterial}
${nicheFieldHints}
RULES:
1. "phone" and "whatsapp": prefer Kenyan local format starting with 07... or 01... (or +254...) if present.
2. "summary": 25 to 60 words describing the business strictly from the text (no exclamation marks).
3. "directions": street, building, estate, landmark, or area directions from the text.
4. "hours": opening/closing hours from the text.
5. "location": the Kenyan town/estate name (e.g., "Nyeri", "Westlands", "Diani", "Hindi").
6. "nicheGuess": short category guess (e.g., "Guesthouse", "Restaurant", "Car Wash", "Dental Clinic").
7. "nicheSpecific": object mapping matching keys from OPTIONAL NICHE-SPECIFIC FIELDS ONLY if clearly stated (for checkbox-group, return array of matching option strings; for dropdown, pick exact matching option; otherwise omit key).
8. LOCATION CLARITY: "Hindi" always refers to Hindi town in Lamu County, Kenya. Always write in English.

Return ONLY valid JSON:
{
  "name": "",
  "nicheGuess": "",
  "location": "",
  "phone": "",
  "whatsapp": "",
  "email": "",
  "website": "",
  "hours": "",
  "directions": "",
  "summary": "",
  "socialLinks": { "facebook": "", "instagram": "", "twitter": "" },
  "nicheSpecific": {}
}`;

    const rawAi = await callTaskRoutedAI('moderation_typo', prompt, { isJson: true, timeoutMs: 25000 });
    const parsed = parseJsonObjectSafe(rawAi) || {};

    const rawLoc = String(parsed.location || '').trim().slice(0, 80);
    const locNorm = rawLoc ? normalizeKenyaLocation(rawLoc) : null;
    const extractedLocation = locNorm ? locNorm.townDisplay : '';
    const autoCounty = locNorm ? (locNorm.county || lookupKenyaCounty(extractedLocation)) : '';

    const cleanSocials = {
      facebook: String(parsed.socialLinks?.facebook || preExtractedSocials.facebook || '').trim().slice(0, 250),
      instagram: String(parsed.socialLinks?.instagram || preExtractedSocials.instagram || '').trim().slice(0, 250),
      twitter: String(parsed.socialLinks?.twitter || preExtractedSocials.twitter || '').trim().slice(0, 250)
    };

    return {
      success: true,
      sourceType: cleanUrl ? 'webpage' : 'text',
      blockedBySite: false,
      extracted: {
        name: String(parsed.name || '').trim().slice(0, 120),
        nicheGuess: String(parsed.nicheGuess || '').trim().slice(0, 80),
        location: extractedLocation,
        county: autoCounty,
        phone: String(parsed.phone || '').trim().slice(0, 40),
        whatsapp: String(parsed.whatsapp || '').trim().slice(0, 40),
        email: String(parsed.email || '').trim().slice(0, 120),
        website: String(parsed.website || preExtractedWebsite || '').trim().slice(0, 250),
        hours: String(parsed.hours || '').trim().slice(0, 400),
        directions: String(parsed.directions || '').trim().slice(0, 1000),
        summary: String(parsed.summary || '').trim().slice(0, 400),
        socialLinks: cleanSocials,
        nicheSpecific: (parsed.nicheSpecific && typeof parsed.nicheSpecific === 'object' && !Array.isArray(parsed.nicheSpecific))
          ? parsed.nicheSpecific
          : {},
        coordinates: preMapCoords
      },
      message: 'Details extracted! Review all fields carefully before publishing.'
    };
  }

  const extractBusinessDetails = functions.runWith({ timeoutSeconds: 60 }).https.onCall(async (data, context) => {
    if (!context.auth) {
      throw new functions.https.HttpsError('unauthenticated', 'Login required.');
    }

    const adminOk = isAdmin(context);
    if (!adminOk) {
      await requireActiveWorker(context);
    }

    const uid = context.auth.uid;
    const now = Date.now();
    const rec = extractRateMap.get(uid) || { start: now, count: 0 };
    if (now - rec.start > 60 * 60 * 1000) {
      rec.start = now;
      rec.count = 0;
    }
    rec.count += 1;
    extractRateMap.set(uid, rec);
    if (!adminOk && rec.count > 30) {
      throw new functions.https.HttpsError('resource-exhausted', 'Hourly auto-fill limit reached. Please wait a bit before trying again.');
    }

    try {
      return await extractBusinessFromUrlOrText({
        url: data?.url || '',
        rawText: data?.rawText || '',
        nicheFields: Array.isArray(data?.nicheFields) ? data.nicheFields : []
      });
    } catch (err) {
      throw new functions.https.HttpsError('invalid-argument', err.message || 'Could not extract details from input.');
    }
  });

  // =========================================================================
  // 4. 3-WAY AI MAGIC CATALOG IMPORTER (PHOTO / POS CSV / RAW TEXT)
  // =========================================================================
  const catalogImportRateMap = new Map();

  function sanitizeImportedCatalogItems(rawItems, defaultCategories = [], defaultUnits = []) {
    if (!Array.isArray(rawItems)) return [];
    const fallbackCat = String(defaultCategories[0] || 'Featured').trim().slice(0, 50) || 'Featured';
    const fallbackUnit = String(defaultUnits[0] || 'per item').trim().slice(0, 30) || 'per item';
    const clean = [];
    const seen = new Set();

    for (let i = 0; i < rawItems.length; i++) {
      const it = rawItems[i];
      if (!it || typeof it !== 'object') continue;
      const name = restoreBrandCasing(normalizeSpacingHygiene(String(it.name || it.item || it.product || ''), 'title')).slice(0, 100);
      if (!name) continue;
      const dedupeKey = name.toLowerCase();
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const rawPriceStr = String(it.priceKES ?? it.price ?? '0').replace(/[^0-9.]/g, '');
      const parsedPrice = Number(rawPriceStr);
      const priceKES = Number.isFinite(parsedPrice) && parsedPrice >= 0 ? Math.round(parsedPrice) : 0;

      const category = String(it.category || fallbackCat).trim().slice(0, 60) || fallbackCat;
      const priceUnit = String(it.priceUnit || it.unit || fallbackUnit).trim().slice(0, 40) || fallbackUnit;
      const description = restoreBrandCasing(normalizeSpacingHygiene(String(it.description || '').replace(/!+/g, '.'), 'prose')).slice(0, 220);

      clean.push({
        id: `imp-${Date.now().toString(36)}-${i}`,
        category,
        name,
        priceKES,
        priceUnit,
        description,
        photos: [],
        available: true
      });

      if (clean.length >= 50) break;
    }

    return clean;
  }

  async function polishCatalogBatchWithEEAT(batchItems, { businessName, nicheName, categories, unitOptions }) {
    const prompt = `You are a Kenyan Marketplace & E-E-A-T product copywriter helping "${businessName || 'a Kenyan business'}" (${nicheName || 'Local Shop'}) turn raw inventory/menu items into crystal-clear storefront listings.

PREFERRED CATEGORIES (reuse matching ones or create clean short ones): ${JSON.stringify(categories || [])}
PREFERRED KENYAN UNITS: ${JSON.stringify(unitOptions || ['per piece', 'per kg', 'per bag', 'per plate', 'per service'])}

INPUT ITEMS:
${JSON.stringify(batchItems.map(i => ({
  name: i.name,
  priceKES: i.priceKES,
  priceUnit: i.priceUnit || '',
  category: i.category || '',
  rawDetails: i.rawDetails || i.description || ''
})))}

STRICT E-E-A-T & QUALITY RULES:
1. Keep the EXACT item names (preserve Swahili/Kenyan terms like kuku choma, nyama choma, kinyozi, mabati, saruji, mitumba, posho mill, mahamri, mutura, boda boda, jua kali, fundi, duka and brand casing like iPhone, M-Pesa, Wi-Fi, 4WD, KES) and EXACT KES numeric prices.
2. Assign the cleanest "category" (1-4 words) and natural Kenyan "priceUnit" (e.g., "per 50kg bag", "per piece", "per kg", "per plate", "per session", "per night").
3. Write a concise, trustworthy "description" (70 to 180 characters, plain text, NO exclamation marks):
   - Describe what the item is and its practical use/grade/portion clearly for a buyer.
   - NEVER invent unverified warranty claims, fake brand specs, or fake discounts.
4. Keep every item in the exact same order.
5. LOCATION CLARITY: "Hindi" always means Hindi town in Lamu County, Kenya. Always write in English.

Output ONLY a valid JSON object:
{
  "items": [
    {
      "name": "...",
      "category": "...",
      "priceKES": 850,
      "priceUnit": "per 50kg bag",
      "description": "..."
    }
  ]
}`;

    const raw = await callTaskRoutedAI('content_gen', prompt, { isJson: true, timeoutMs: 32000 });
    const parsed = parseJsonArraySafe(raw);
    if (!parsed || parsed.length === 0) return batchItems;
    return parsed;
  }

  async function buildMarketplaceCatalogFromInput({
    rawText = '',
    imageBase64 = '',
    mimeType = '',
    nicheName = '',
    businessName = '',
    categories = [],
    unitOptions = []
  }) {
    const cleanText = String(rawText || '').trim();
    const hasImage = Boolean(imageBase64 && String(imageBase64).trim().length > 50);

    if (!hasImage && cleanText.length < 3) {
      throw new Error('Please upload a price-list photo, upload a CSV/text file, or paste your list of items and prices.');
    }

    let extractedRawItems = [];
    let sourceType = hasImage ? 'photo' : 'text_or_csv';

    if (hasImage) {
      const allowedMimes = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
      const cleanMime = String(mimeType || 'image/jpeg').toLowerCase().trim();
      if (!allowedMimes.has(cleanMime)) {
        throw new Error('Please upload a JPG, PNG, or WebP photo of your price list or menu.');
      }

      const cleanBase64 = String(imageBase64)
        .replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '')
        .trim();

      const approxBytes = Math.ceil((cleanBase64.length * 3) / 4);
      if (!cleanBase64 || approxBytes > 6 * 1024 * 1024) {
        throw new Error('Photo is too large (max 6MB). Please crop or compress and try again.');
      }

      const visionPrompt = `You are a high-accuracy Kenyan OCR & inventory reader inspecting an image of a price list, menu, POS screen, or handwritten goods board for "${businessName || 'this business'}" (${nicheName || 'Local Business'}).

TASK: Read EVERY clearly visible product/service and its KES price from this image (up to 50 items).

RULES:
1. Extract exact item names and numeric prices in KES (if price says "1,500/=" or "Ksh 850", extract 1500 or 850; if price is not shown, use 0).
2. Capture unit if shown (e.g., "50kg", "per plate", "1L", "per session", "per piece").
3. Suggest a clean "category" and a brief, factual "rawDetails" note only from visible info.
4. NEVER invent items not visible in the image.

Return ONLY a valid JSON object:
{
  "items": [
    { "name": "...", "priceKES": 850, "priceUnit": "per 50kg bag", "category": "Building Materials", "rawDetails": "50kg bag" }
  ]
}`;

      const rawVision = await callTaskRoutedAI('vision', visionPrompt, {
        isJson: true,
        base64Image: cleanBase64,
        mimeType: cleanMime === 'image/jpg' ? 'image/jpeg' : cleanMime,
        timeoutMs: 40000
      });

      const parsedVision = parseJsonArraySafe(rawVision);
      if (!parsedVision || parsedVision.length === 0) {
        throw new Error('Could not clearly read items from that photo. Please upload a sharper, well-lit photo or paste your list as text.');
      }
      extractedRawItems = parsedVision.slice(0, 50);
    } else {
      const cappedLines = cleanText
        .slice(0, 100000)
        .split(/\r?\n/)
        .map(l => l.trim())
        .filter(Boolean)
        .slice(0, 220)
        .join('\n');

      const extractPrompt = `You are a high-precision POS / inventory / price-list parser for "${businessName || 'a Kenyan business'}" (${nicheName || 'Local Shop'}).
Read the pasted text or CSV/POS export below and extract up to 50 distinct products or services with their KES prices.

RAW INPUT:
"""
${cappedLines.slice(0, 25000)}
"""

RULES:
1. Support CSV columns, tab-separated POS rows, WhatsApp bullet lists, or casual lines like "Simba cement 780, Mabati 3m 1150".
2. Ignore header rows (like "Item,Price,Qty"), totals, phone numbers, or store footers.
3. Extract numeric "priceKES" (0 if unpriced/negotiable) and Kenyan "priceUnit" if present (e.g., "per piece", "per kg", "per bag", "per plate").
4. NEVER invent items not in the input.

Return ONLY a valid JSON object:
{
  "items": [
    { "name": "...", "priceKES": 780, "priceUnit": "per bag", "category": "Hardware", "rawDetails": "" }
  ]
}`;

      const rawExtracted = await callTaskRoutedAI('moderation_typo', extractPrompt, {
        isJson: true,
        timeoutMs: 32000
      });

      const parsedList = parseJsonArraySafe(rawExtracted);
      if (!parsedList || parsedList.length === 0) {
        throw new Error('Could not detect any products or services in that input. Please check the format and try again.');
      }
      extractedRawItems = parsedList.slice(0, 50);
    }

    const totalFound = extractedRawItems.length;
    const truncatedTo50 = totalFound >= 50;

    // Chunked parallel E-E-A-T description polishing (15 items per batch — avoids JSON truncation)
    const BATCH_SIZE = 15;
    const batches = [];
    for (let i = 0; i < extractedRawItems.length; i += BATCH_SIZE) {
      batches.push(extractedRawItems.slice(i, i + BATCH_SIZE));
    }

    const polishedBatches = await Promise.all(
      batches.map(batch =>
        polishCatalogBatchWithEEAT(batch, { businessName, nicheName, categories, unitOptions })
          .catch(() => batch)
      )
    );

    const flatPolished = polishedBatches.flat();
    const cleanItems = sanitizeImportedCatalogItems(flatPolished, categories, unitOptions);

    if (cleanItems.length === 0) {
      throw new Error('No valid items could be structured from that input.');
    }

    return {
      success: true,
      sourceType,
      items: cleanItems,
      totalFound: cleanItems.length,
      truncatedTo50,
      message: `Structured ${cleanItems.length} item${cleanItems.length === 1 ? '' : 's'} with E-E-A-T descriptions. Review and edit below before saving.`
    };
  }

  const ownerBuildCatalogWithAI = functions.runWith({ timeoutSeconds: 120, memory: '512MB' }).https.onCall(async (data, context) => {
    if (!context.auth) {
      throw new functions.https.HttpsError('unauthenticated', 'Login required.');
    }

    const {
      directoryId,
      listingId,
      businessId,
      rawText = '',
      imageBase64 = '',
      mimeType = '',
      nicheName = '',
      businessName = '',
      categories = [],
      unitOptions = []
    } = data || {};

    if (typeof verifyListingOwnership === 'function') {
      await verifyListingOwnership(context, listingId, directoryId, businessId);
    } else if (!isAdmin(context)) {
      throw new functions.https.HttpsError('permission-denied', 'Ownership verification required.');
    }

    const uid = context.auth.uid;
    const adminOk = isAdmin(context);
    const now = Date.now();
    const rec = catalogImportRateMap.get(uid) || { start: now, count: 0 };
    if (now - rec.start > 60 * 60 * 1000) {
      rec.start = now;
      rec.count = 0;
    }
    rec.count += 1;
    catalogImportRateMap.set(uid, rec);

    if (!adminOk && rec.count > 15) {
      throw new functions.https.HttpsError('resource-exhausted', 'Hourly AI catalog import limit reached (15/hr). Please wait a bit before importing again.');
    }

    try {
      return await buildMarketplaceCatalogFromInput({
        rawText,
        imageBase64,
        mimeType,
        nicheName,
        businessName,
        categories: Array.isArray(categories) ? categories : [],
        unitOptions: Array.isArray(unitOptions) ? unitOptions : []
      });
    } catch (err) {
      throw new functions.https.HttpsError('invalid-argument', err.message || 'Could not structure catalog items.');
    }
  });

  return {
    callTaskRoutedAI,
    generateListingContentBundle,
    generateDirectoryContentBundle,
    extractBusinessFromUrlOrText,
    extractBusinessDetails,
    buildMarketplaceCatalogFromInput,
    ownerBuildCatalogWithAI
  };
};