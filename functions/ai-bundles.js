// AI Content Bundles (3-in-1 & 2-in-1), URL/Text Auto-Filler & 6-Provider Router Wrapper
const {
  lookupKenyaCounty,
  isHindiLocation,
  parseGoogleMapsUrl,
  resolveGoogleMapUrl,
  fetchSafePublicWebpage
} = require('./utils-geo');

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

module.exports = function createAiBundlesModule({
  functions,
  hybridSearch,
  callAI,
  isAdmin,
  requireActiveWorker
}) {
  // Extensible 6-Provider Task AI Helper:
  // Uses hybridSearch.callTaskAI (groq, deepseek, gemini, openai, mistral)
  // plus optional 6th provider slot (OPENROUTER_API_KEY or ANTHROPIC_API_KEY) as fallback/override.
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

  async function callTaskRoutedAI(task, prompt, { isJson = false, timeoutMs = 28000 } = {}) {
    try {
      return await hybridSearch.callTaskAI(task, prompt, { isJson, timeoutMs });
    } catch (primaryErr) {
      try {
        return await callSixthProviderIfConfigured(prompt, isJson, timeoutMs);
      } catch (sixthErr) {
        return await callAI(prompt, isJson, null, null, task);
      }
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

    // Case A: Google Maps URL -> $0 AI cost coordinate + name extraction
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
      // Also check if pasted text contains a Google Maps URL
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

    const extractedLocation = String(parsed.location || '').trim().slice(0, 80);
    const autoCounty = extractedLocation ? lookupKenyaCounty(extractedLocation) : '';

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

  return {
    callTaskRoutedAI,
    generateListingContentBundle,
    generateDirectoryContentBundle,
    extractBusinessFromUrlOrText,
    extractBusinessDetails
  };
};