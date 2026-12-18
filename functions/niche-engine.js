// Shared Niche Resolver, Generators & Artifact Validator (Admin + Worker + Self-Creation)

const VALID_LISTING_SECTIONS = new Set([
  'hero',
  'primary_actions',
  'photos',
  'decision_facts',
  'details_table',
  'location',
  'deep_content'
]);

const ALLOWED_FIELD_TYPES = new Set(['text', 'number', 'dropdown', 'checkbox-group']);
const ALLOWED_BOOKING_TYPES = new Set(['text', 'number', 'date', 'time', 'dropdown', 'textarea']);
const EXCLUDED_PRICE_KEYWORDS = ['price', 'cost', 'rate', 'fee', 'pricing', 'tariff'];

const CORE_5_GALLERY_CATEGORIES = {
  guesthouse: ['Bedrooms', 'Bathrooms', 'Exterior & Grounds', 'Dining & Lounge', 'Amenities'],
  hotel: ['Rooms & Suites', 'Dining & Restaurant', 'Exterior & Grounds', 'Conference & Facilities', 'Amenities'],
  apartment: ['Living Room', 'Bedrooms', 'Kitchen', 'Bathrooms', 'Exterior & Building'],
  school: ['Classrooms', 'Playground & Sports', 'Library & Science Labs', 'Campus & Exterior', 'Activities'],
  health: ['Reception & Waiting Area', 'Consultation Rooms', 'Wards & Beds', 'Pharmacy & Labs', 'Exterior']
};

const DEFAULT_BOOKING_FORM_FIELDS = [
  { fieldName: 'date', label: 'Preferred Date', inputType: 'date', required: true, options: [], min: null, max: null },
  { fieldName: 'time', label: 'Preferred Time', inputType: 'time', required: false, options: [], min: null, max: null }
];

const DEFAULT_CATALOG_TEMPLATE = {
  sectionTitle: 'Prices, Menu & Booking',
  itemLabel: 'Service / Package',
  categories: ['Featured Offerings', 'Standard Packages', 'Add-ons & Extras'],
  unitOptions: ['per service', 'per session', 'per day', 'per person', 'flat rate'],
  sampleItems: [
    {
      category: 'Featured Offerings',
      name: 'Standard Service Package',
      suggestedPriceKES: 1000,
      priceUnit: 'per service',
      description: 'Core service package tailored to customer needs.'
    }
  ],
  suggestedRules: [
    'Please wait for our confirmation message before travelling.',
    'Notify us early if you need to reschedule or cancel.',
    'Payment can be made after confirmation or upon arrival.'
  ]
};

const DEFAULT_LAYOUT = {
  directoryCard: ['thumbnail', 'name', 'priceCategory'],
  listingPage: [
    { section: 'hero', fields: [] },
    { section: 'primary_actions', fields: [] },
    { section: 'photos', fields: [] },
    { section: 'decision_facts', fields: [] },
    { section: 'details_table', fields: [] },
    { section: 'location', fields: [] },
    { section: 'deep_content', fields: [] }
  ]
};

// Conservative explicit aliases -> canonical matching key (matching only; never alters saved canonical slug)
const CONSERVATIVE_ALIAS_MAP = {
  'guesthouse': 'guesthouse',
  'guesthouses': 'guesthouse',
  'guest-house': 'guesthouse',
  'guest-houses': 'guesthouse',
  'lodging': 'guesthouse',
  'lodge': 'guesthouse',
  'lodges': 'guesthouse',
  'bnb': 'guesthouse',
  'hotel': 'hotel',
  'hotels': 'hotel',
  'hoteli': 'hotel',
  'apartment': 'apartment',
  'apartments': 'apartment',
  'furnished-apartment': 'apartment',
  'furnished-apartments': 'apartment',
  'airbnb': 'apartment',
  'school': 'school',
  'schools': 'school',
  'shule': 'school',
  'health': 'health',
  'health-facility': 'health',
  'health-facilities': 'health',
  'clinic': 'health',
  'clinics': 'health',
  'hospital': 'health',
  'restaurant': 'restaurant',
  'restaurants': 'restaurant',
  'eatery': 'restaurant',
  'mgahawa': 'restaurant',
  'carwash': 'car-wash',
  'car-wash': 'car-wash',
  'car-washing': 'car-wash',
  'barber': 'barbershop',
  'barbers': 'barbershop',
  'barbershop': 'barbershop',
  'barber-shop': 'barbershop',
  'kinyozi': 'barbershop',
  'pharmacy': 'pharmacy',
  'pharmacies': 'pharmacy',
  'chemist': 'pharmacy',
  'chemists': 'pharmacy',
  'salon': 'salon',
  'salons': 'salon',
  'beauty-salon': 'salon',
  'hair-salon': 'salon',
  'supermarket': 'supermarket',
  'supermarkets': 'supermarket',
  'minimart': 'supermarket',
  'hardware': 'hardware',
  'hardware-store': 'hardware',
  'gym': 'gym',
  'gyms': 'gym',
  'fitness-center': 'gym',
  'bakery': 'bakery',
  'bakeries': 'bakery',
  'garage': 'garage',
  'auto-repair': 'garage',
  'mechanic': 'garage',
  'nightclub': 'nightclub',
  'nightclubs': 'nightclub',
  'club': 'nightclub',
  'church': 'church',
  'churches': 'church'
};

function slugify(str) {
  return String(str || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function toTitleCase(str) {
  return String(str || '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase());
}

function normalizeNicheMatchKey(raw) {
  const s = slugify(raw);
  if (!s) return '';
  if (CONSERVATIVE_ALIAS_MAP[s]) return CONSERVATIVE_ALIAS_MAP[s];

  // Collapse hyphens and conservative trailing plural/gerund only for comparison
  let compact = s.replace(/-/g, '');
  if (CONSERVATIVE_ALIAS_MAP[compact]) return CONSERVATIVE_ALIAS_MAP[compact];

  if (s.endsWith('washing')) return s.slice(0, -3); // car-washing -> car-wash
  if (compact.endsWith('s') && compact.length > 4 && !compact.endsWith('ss')) {
    compact = compact.slice(0, -1);
  }
  return compact;
}

function cleanSingleField(rawField) {
  if (!rawField || typeof rawField !== 'object') return null;
  const rawName = String(rawField.fieldName || rawField.nicheSpecificKey || rawField.label || '').trim();
  if (!rawName) return null;

  // Preserve camelCase if already camelCase, else build camelCase
  let fieldName = rawName.replace(/[^a-zA-Z0-9_]/g, '');
  if (!fieldName) return null;
  if (/^[A-Z]/.test(fieldName)) {
    fieldName = fieldName.charAt(0).toLowerCase() + fieldName.slice(1);
  }

  const label = String(rawField.label || fieldName.replace(/([A-Z])/g, ' $1')).trim().slice(0, 80);
  const nameLower = fieldName.toLowerCase();
  const labelLower = label.toLowerCase();

  if (EXCLUDED_PRICE_KEYWORDS.some(kw => nameLower.includes(kw) || labelLower.includes(kw))) {
    return null;
  }

  let inputType = String(rawField.inputType || 'text').toLowerCase().trim();
  if (inputType === 'toggle') return null;
  if (!ALLOWED_FIELD_TYPES.has(inputType)) inputType = 'text';

  let options = [];
  if (inputType === 'dropdown' || inputType === 'checkbox-group') {
    options = Array.isArray(rawField.options)
      ? rawField.options.map(o => String(o || '').trim()).filter(o => o && o.toLowerCase() !== 'other').slice(0, 20)
      : [];
    if (options.length === 0) inputType = 'text';
  }

  return {
    fieldName,
    nicheSpecificKey: String(rawField.nicheSpecificKey || fieldName).trim() || fieldName,
    label: label || fieldName,
    inputType,
    required: Boolean(rawField.required),
    options
  };
}

function cleanBookingFieldsArray(rawFields) {
  if (!Array.isArray(rawFields) || rawFields.length === 0) return null;
  const forbidden = new Set([
    'name', 'fullname', 'customername', 'phone', 'phonenumber', 'mobile',
    'tel', 'whatsapp', 'email', 'emailaddress', 'price', 'cost', 'payment',
    'amount', 'notes', 'specialrequests', 'comments'
  ]);
  const out = [];
  const seen = new Set();

  for (const item of rawFields) {
    if (!item || typeof item !== 'object') continue;
    const rawName = String(item.fieldName || item.label || '').replace(/[^a-zA-Z0-9 ]/g, ' ').trim();
    if (!rawName) continue;
    const words = rawName.split(/\s+/);
    const camel = words[0].toLowerCase() + words.slice(1).map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join('');
    if (!camel || forbidden.has(camel.toLowerCase()) || seen.has(camel.toLowerCase())) continue;

    let inputType = String(item.inputType || 'text').toLowerCase().trim();
    if (!ALLOWED_BOOKING_TYPES.has(inputType)) inputType = 'text';
    const label = String(item.label || rawName).trim().slice(0, 60);
    let options = Array.isArray(item.options) ? item.options.map(o => String(o || '').trim()).filter(Boolean).slice(0, 12) : [];
    if (inputType === 'dropdown' && options.length < 2) {
      inputType = 'text';
      options = [];
    }

    seen.add(camel.toLowerCase());
    out.push({
      fieldName: camel,
      label,
      inputType,
      required: Boolean(item.required),
      options,
      min: inputType === 'number' && item.min !== undefined && item.min !== null && !isNaN(Number(item.min)) ? Number(item.min) : null,
      max: inputType === 'number' && item.max !== undefined && item.max !== null && !isNaN(Number(item.max)) ? Number(item.max) : null
    });
    if (out.length >= 6) break;
  }

  return out.length > 0 ? out : null;
}

// =========================================================================
// VALIDATOR: "FAIL CLOSED ON STRUCTURE, FAIL OPEN ON QUALITY"
// =========================================================================
function validateNicheArtifacts(nicheDoc) {
  const errors = [];
  const warnings = [];

  if (!nicheDoc || typeof nicheDoc !== 'object') {
    return {
      valid: false,
      errors: ['nicheFields document is missing or invalid.'],
      warnings: [],
      repairedDoc: null
    };
  }

  const cleanSlug = slugify(nicheDoc.nicheSlug || nicheDoc.nicheName || '');
  if (!cleanSlug) {
    errors.push('nicheSlug is missing.');
  }

  const nicheName = String(nicheDoc.nicheName || toTitleCase(cleanSlug.replace(/-/g, ' '))).trim();

  // 1. Validate & repair fields[]
  let fields = [];
  if (!Array.isArray(nicheDoc.fields)) {
    errors.push('fields must be an array.');
  } else {
    const seenFieldNames = new Set();
    for (const rawF of nicheDoc.fields) {
      const cleaned = cleanSingleField(rawF);
      if (!cleaned) continue;
      if (seenFieldNames.has(cleaned.fieldName)) continue;
      seenFieldNames.add(cleaned.fieldName);
      fields.push(cleaned);
    }
    if (fields.length === 0) {
      errors.push('fields array has no valid niche field definitions.');
    } else if (fields.length < 3 || fields.length > 10) {
      warnings.push(`fields count is ${fields.length} (recommended 4-10).`);
    }
  }

  // 2. Validate & repair layout
  const rawLayout = nicheDoc.layout && typeof nicheDoc.layout === 'object' ? nicheDoc.layout : null;
  let directoryCard = [];
  let listingPage = [];

  if (!rawLayout) {
    errors.push('layout object is missing.');
  } else {
    // Repair directoryCard
    if (Array.isArray(rawLayout.directoryCard)) {
      directoryCard = rawLayout.directoryCard.map(k => String(k || '').trim()).filter(Boolean);
    } else if (typeof rawLayout.directoryCard === 'string') {
      const splitKeys = rawLayout.directoryCard.split(',').map(k => k.trim()).filter(Boolean);
      if (splitKeys.length <= 7) {
        directoryCard = splitKeys;
        warnings.push('Repaired layout.directoryCard from comma-separated string to array.');
      } else {
        errors.push('layout.directoryCard must be an array.');
      }
    } else {
      errors.push('layout.directoryCard must be an array.');
    }

    if (directoryCard.length > 7) {
      warnings.push(`layout.directoryCard has ${directoryCard.length} keys (recommended <= 5).`);
    }

    // Validate & repair listingPage
    if (!Array.isArray(rawLayout.listingPage) || rawLayout.listingPage.length === 0) {
      errors.push('layout.listingPage must be a non-empty array.');
    } else {
      const seenSections = new Set();
      for (const secObj of rawLayout.listingPage) {
        if (!secObj || typeof secObj !== 'object') continue;
        let secName = String(secObj.section || '').trim().toLowerCase();
        if (secName === 'amenities') secName = 'details_table';
        if (!VALID_LISTING_SECTIONS.has(secName)) {
          warnings.push(`Removed unknown layout section "${secObj.section}".`);
          continue;
        }
        const secFields = Array.isArray(secObj.fields)
          ? secObj.fields.map(f => String(f || '').trim()).filter(Boolean)
          : [];
        if (seenSections.has(secName)) {
          const existingSec = listingPage.find(s => s.section === secName);
          if (existingSec) {
            existingSec.fields = Array.from(new Set([...existingSec.fields, ...secFields]));
          }
          continue;
        }
        seenSections.add(secName);
        listingPage.push({ section: secName, fields: secFields });
      }

      if (!seenSections.has('hero')) {
        errors.push('layout.listingPage must include "hero" section.');
      }
      if (listingPage.length === 0) {
        errors.push('layout.listingPage has no valid sections.');
      }
    }
  }

  // 3. Self-healing fallbacks for bookingFormFields, bookingCatalogTemplate, galleryCategories
  let bookingFormFields = cleanBookingFieldsArray(nicheDoc.bookingFormFields);
  if (!bookingFormFields) {
    bookingFormFields = DEFAULT_BOOKING_FORM_FIELDS;
    warnings.push('Substituted default bookingFormFields ([Preferred Date, Preferred Time]).');
  } else if (bookingFormFields.length > 8) {
    bookingFormFields = bookingFormFields.slice(0, 8);
    warnings.push('Trimmed bookingFormFields to 8 items.');
  }

  let bookingCatalogTemplate = nicheDoc.bookingCatalogTemplate && typeof nicheDoc.bookingCatalogTemplate === 'object'
    ? { ...DEFAULT_CATALOG_TEMPLATE, ...nicheDoc.bookingCatalogTemplate }
    : { ...DEFAULT_CATALOG_TEMPLATE };
  if (!bookingCatalogTemplate.sectionTitle || !String(bookingCatalogTemplate.sectionTitle).trim()) {
    bookingCatalogTemplate.sectionTitle = DEFAULT_CATALOG_TEMPLATE.sectionTitle;
    warnings.push('Substituted default bookingCatalogTemplate.sectionTitle.');
  }

  let galleryCategories = Array.isArray(nicheDoc.galleryCategories)
    ? nicheDoc.galleryCategories.map(c => String(c || '').trim()).filter(Boolean).slice(0, 8)
    : [];
  if (galleryCategories.length === 0) {
    galleryCategories = CORE_5_GALLERY_CATEGORIES[cleanSlug] || ['Products & Services', 'Interior & Facilities', 'Exterior & Location', 'Highlights'];
    warnings.push('Substituted fallback galleryCategories.');
  } else if (galleryCategories.length < 3) {
    warnings.push(`galleryCategories has ${galleryCategories.length} items (recommended 3-8).`);
  }

  const repairedDoc = {
    ...nicheDoc,
    nicheSlug: cleanSlug,
    nicheName,
    fields,
    layout: {
      directoryCard,
      listingPage
    },
    bookingFormFields,
    bookingCatalogTemplate,
    galleryCategories
  };

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    repairedDoc
  };
}

// =========================================================================
// FACTORY WITH FIRESTORE ACCESS
// =========================================================================
module.exports = function createNicheEngine({ functions, admin, callAI, onWorkerCreatedNiche }) {
  const db = admin.firestore();
  let cachedNicheList = null;
  let cachedNicheAt = 0;

  async function listAllNichesCached(forceRefresh = false) {
    const now = Date.now();
    if (!forceRefresh && cachedNicheList && (now - cachedNicheAt) < 120000) {
      return cachedNicheList;
    }
    const snap = await db.collection('nicheFields').get();
    const list = [];
    snap.forEach(doc => {
      list.push({ id: doc.id, ...doc.data() });
    });
    cachedNicheList = list;
    cachedNicheAt = now;
    return list;
  }

  async function findMatchingNiche(rawInput) {
    const raw = String(rawInput || '').trim();
    if (!raw) return null;

    const cleanSlug = slugify(raw);
    if (!cleanSlug) return null;

    // 1. Direct exact document hit
    const directSnap = await db.collection('nicheFields').doc(cleanSlug).get();
    if (directSnap.exists) {
      return { id: directSnap.id, ...directSnap.data(), matchType: 'exact_slug' };
    }

    // 2. Conservative match across existing nicheFields
    const allNiches = await listAllNichesCached();
    const targetNameLower = raw.toLowerCase().replace(/\s+/g, ' ');
    const targetKey = normalizeNicheMatchKey(raw);

    for (const n of allNiches) {
      const nSlug = String(n.nicheSlug || n.id || '').toLowerCase().trim();
      const nName = String(n.nicheName || '').toLowerCase().replace(/\s+/g, ' ').trim();
      if (nSlug === cleanSlug || (nName && nName === targetNameLower)) {
        return { ...n, matchType: 'exact_name' };
      }
    }

    for (const n of allNiches) {
      const nSlug = String(n.nicheSlug || n.id || '').toLowerCase().trim();
      const nName = String(n.nicheName || '').trim();
      const keyA = normalizeNicheMatchKey(nSlug);
      const keyB = normalizeNicheMatchKey(nName);
      if (targetKey && (targetKey === keyA || targetKey === keyB)) {
        return { ...n, matchType: 'alias' };
      }
    }

    return null;
  }

  async function generateNicheFieldsCore(displayName) {
    const prompt = `You are an expert directory content strategist for Kenyan businesses. A user wants to create a directory listing for a "${displayName}" business. Generate a list of 6-8 essential fields that should be collected for this type of business. For each field, specify: fieldName (camelCase), label (human-readable), inputType (text, number, dropdown, or checkbox-group), required (true/false), and options (array of strings for dropdown or checkbox-group, empty for text/number).

CRITICAL RULES:
1. NEVER include location, county, town, or address fields.
2. NEVER use "toggle" input type.
3. NEVER include "Other" as a dropdown option.
4. Do NOT create negative questions. Create a positive checkbox-group instead.
5. NEVER include Price fields.
6. NEVER include basic business contact fields like Name, Description, Phone, Email, Website, or Social Links. These are already handled in a separate section. ONLY generate fields strictly specific to the niche (e.g., Amenities, Room Types, Facilities, Curriculum, Services).
7. LOCATION CLARITY: If the location name is "Hindi", it refers to the town of Hindi in Lamu County, Kenya. ALWAYS write in English, never in the Hindi language.

IMPORTANT: Return ONLY valid JSON in this format:
[{"fieldName":"example","label":"Example Label","inputType":"text","required":true,"options":[]}]`;

    let fields = null;
    try {
      const text = await callAI(prompt, true, null, null, 'content_gen');
      const jsonMatch = text.match(/\[[\s\S]*\]/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        if (Array.isArray(parsed)) {
          const cleaned = parsed.map(cleanSingleField).filter(Boolean).slice(0, 10);
          if (cleaned.length > 0) fields = cleaned;
        }
      }
    } catch (err) {
      console.warn('[niche-engine] fields AI fallback:', err.message);
    }

    if (!fields || fields.length === 0) {
      fields = [
        { fieldName: 'servicesOffered', nicheSpecificKey: 'servicesOffered', label: 'Key Services / Offerings', inputType: 'text', required: false, options: [] },
        { fieldName: 'paymentMethods', nicheSpecificKey: 'paymentMethods', label: 'Accepted Payments', inputType: 'checkbox-group', required: false, options: ['M-Pesa', 'Cash', 'Bank Transfer', 'Card'] },
        { fieldName: 'highlights', nicheSpecificKey: 'highlights', label: 'Highlights & Facilities', inputType: 'checkbox-group', required: false, options: ['Walk-ins Welcome', 'Appointments Available', 'Parking Available', 'Wi-Fi'] }
      ];
    }
    return fields;
  }

  async function generateNicheLayoutCore(displayName, fields) {
    const prompt = `You are a Master UI/UX Architect. Generate a strict JSON layout for a "${displayName}" directory based on UX Philosophy: Human Task First (Orient -> Decide -> Act -> Deepen), Unknown Means No, Decision Facts Up Top, Progressive Disclosure, Compact Cards.
FIELDS:
${JSON.stringify(fields, null, 2)}
Generate JSON with "directoryCard" (max 5 keys, include thumbnail, name, priceCategory) and "listingPage" (array of sections: hero, primary_actions, photos, decision_facts, details_table, location, deep_content).

CRITICAL RULE: You MUST populate the "fields" array in each section with the exact "fieldName" strings from the provided FIELDS list. NEVER leave "fields" empty unless the section truly has no fields (hero, primary_actions, photos, location, deep_content).

Output ONLY valid JSON: {"directoryCard": ["thumbnail", "name", "priceCategory"], "listingPage": [{"section": "hero", "fields": []}, {"section": "decision_facts", "fields": ["servicesOffered"]}]}`;

    let layout = null;
    try {
      const text = await callAI(prompt, true, null, null, 'content_gen');
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        if (parsed && Array.isArray(parsed.listingPage)) {
          layout = parsed;
        }
      }
    } catch (err) {
      console.warn('[niche-engine] layout AI fallback:', err.message);
    }

    if (!layout) {
      const fieldNames = (fields || []).map(f => f.fieldName).filter(Boolean);
      layout = {
        directoryCard: ['thumbnail', 'name', 'priceCategory', ...fieldNames.slice(0, 2)].slice(0, 5),
        listingPage: DEFAULT_LAYOUT.listingPage.map(s => {
          if (s.section === 'decision_facts') return { section: 'decision_facts', fields: fieldNames.slice(0, 3) };
          if (s.section === 'details_table') return { section: 'details_table', fields: fieldNames };
          return s;
        })
      };
    }
    return layout;
  }

  async function generateBookingArtifactsCore(displayName, fields) {
    const prompt = `You are a UX architect creating booking form fields AND a catalog template for a "${displayName}" business in Kenya.

PROFILE FIELDS (context only):
${JSON.stringify((fields || []).slice(0, 10))}

Return ONLY one valid JSON object with two keys:
1. "bookingFormFields": 2 to 4 essential customer booking questions (NEVER include name, phone, email, notes, price, payment, or "Other"-only dropdown; allowed inputType: "text", "number", "date", "time", "dropdown", "textarea").
2. "bookingCatalogTemplate": { "sectionTitle": "max 5 words", "itemLabel": "e.g. Service / Room", "categories": [3-4 categories], "unitOptions": ["per service", "per day", ...], "sampleItems": [{"category":"...","name":"...","suggestedPriceKES":1000,"priceUnit":"...","description":"..."}], "suggestedRules": [3 short polite Kenyan booking rules] }
3. LOCATION CLARITY: If the location name is "Hindi", it refers to the town of Hindi in Lamu County, Kenya. ALWAYS write in English, never in the Hindi language.`;

    try {
      const text = await callAI(prompt, true, null, null, 'content_gen');
      const match = text.match(/\{[\s\S]*\}/);
      if (match) {
        const parsed = JSON.parse(match[0]);
        const bf = cleanBookingFieldsArray(parsed.bookingFormFields) || DEFAULT_BOOKING_FORM_FIELDS;
        const tpl = parsed.bookingCatalogTemplate && typeof parsed.bookingCatalogTemplate === 'object'
          ? {
              sectionTitle: String(parsed.bookingCatalogTemplate.sectionTitle || DEFAULT_CATALOG_TEMPLATE.sectionTitle).trim().slice(0, 60),
              itemLabel: String(parsed.bookingCatalogTemplate.itemLabel || DEFAULT_CATALOG_TEMPLATE.itemLabel).trim().slice(0, 40),
              categories: Array.isArray(parsed.bookingCatalogTemplate.categories) && parsed.bookingCatalogTemplate.categories.length > 0
                ? parsed.bookingCatalogTemplate.categories.map(c => String(c).trim()).filter(Boolean).slice(0, 8)
                : DEFAULT_CATALOG_TEMPLATE.categories,
              unitOptions: Array.isArray(parsed.bookingCatalogTemplate.unitOptions) && parsed.bookingCatalogTemplate.unitOptions.length > 0
                ? parsed.bookingCatalogTemplate.unitOptions.map(u => String(u).trim()).filter(Boolean).slice(0, 8)
                : DEFAULT_CATALOG_TEMPLATE.unitOptions,
              sampleItems: Array.isArray(parsed.bookingCatalogTemplate.sampleItems) && parsed.bookingCatalogTemplate.sampleItems.length > 0
                ? parsed.bookingCatalogTemplate.sampleItems.slice(0, 4)
                : DEFAULT_CATALOG_TEMPLATE.sampleItems,
              suggestedRules: Array.isArray(parsed.bookingCatalogTemplate.suggestedRules) && parsed.bookingCatalogTemplate.suggestedRules.length > 0
                ? parsed.bookingCatalogTemplate.suggestedRules.map(r => String(r).trim()).filter(Boolean).slice(0, 5)
                : DEFAULT_CATALOG_TEMPLATE.suggestedRules
            }
          : DEFAULT_CATALOG_TEMPLATE;
        return { bookingFormFields: bf, bookingCatalogTemplate: tpl };
      }
    } catch (err) {
      console.warn('[niche-engine] booking artifacts fallback:', err.message);
    }

    return {
      bookingFormFields: DEFAULT_BOOKING_FORM_FIELDS,
      bookingCatalogTemplate: DEFAULT_CATALOG_TEMPLATE
    };
  }

  async function generateGalleryCategoriesCore(cleanSlug, displayName) {
    if (CORE_5_GALLERY_CATEGORIES[cleanSlug]) {
      return CORE_5_GALLERY_CATEGORIES[cleanSlug];
    }
    const prompt = `Generate 4 to 6 clean, standard photo gallery category names for a "${displayName}" business in Kenya (1 to 4 words each). Return ONLY a valid JSON array of strings: ["Category 1", "Category 2"]`;
    try {
      const text = await callAI(prompt, true, null, null, 'content_gen');
      const match = text.match(/\[[\s\S]*\]/);
      if (match) {
        const parsed = JSON.parse(match[0]);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map(c => String(c).trim()).filter(Boolean).slice(0, 6);
        }
      }
    } catch (err) {
      console.warn('[niche-engine] galleryCategories fallback:', err.message);
    }
    return ['Products & Services', 'Interior & Facilities', 'Exterior & Location', 'Highlights'];
  }

  // =========================================================================
  // MAIN SHARED ENTRYPOINT: RESOLVE OR CREATE NICHE SAFELY (NEVER OVERWRITES)
  // =========================================================================
  async function ensureNicheSafe({
    nicheName,
    nicheSlug = '',
    createdByWorkerUid = null,
    workerSource = null
  }) {
    const rawTarget = String(nicheName || nicheSlug || '').trim();
    if (!rawTarget || rawTarget.length < 2) {
      throw new Error('Business niche / category is required (at least 2 characters).');
    }

    const existing = await findMatchingNiche(nicheSlug || rawTarget);
    if (existing) {
      const validation = validateNicheArtifacts(existing);
      if (!validation.valid) {
        throw new Error(`Existing niche "${existing.nicheSlug || existing.id}" failed structural validation: ${validation.errors.join('; ')}`);
      }

      // Non-destructive safe repair ONLY if older niche lacked nicheSpecificKey / bookingFormFields / galleryCategories
      const needsSafeBackfill = (
        !Array.isArray(existing.bookingFormFields) || existing.bookingFormFields.length === 0 ||
        !Array.isArray(existing.galleryCategories) || existing.galleryCategories.length === 0 ||
        (Array.isArray(existing.fields) && existing.fields.some(f => f && !f.nicheSpecificKey))
      );

      if (needsSafeBackfill) {
        const repaired = validation.repairedDoc;
        await db.collection('nicheFields').doc(repaired.nicheSlug).set({
          fields: repaired.fields,
          bookingFormFields: repaired.bookingFormFields,
          bookingCatalogTemplate: repaired.bookingCatalogTemplate,
          galleryCategories: repaired.galleryCategories,
          updatedAt: new Date().toISOString()
        }, { merge: true });
        cachedNicheList = null;
      }

      return {
        nicheSlug: validation.repairedDoc.nicheSlug,
        nicheName: validation.repairedDoc.nicheName,
        fields: validation.repairedDoc.fields,
        layout: validation.repairedDoc.layout,
        galleryCategories: validation.repairedDoc.galleryCategories,
        isNew: false,
        matchType: existing.matchType,
        warnings: validation.warnings
      };
    }

    // Create brand-new niche
    const cleanSlug = slugify(nicheSlug || rawTarget);
    const displayName = toTitleCase(rawTarget);
    if (!cleanSlug) {
      throw new Error('Invalid niche name.');
    }

    const fields = await generateNicheFieldsCore(displayName);
    const [layout, bookingRes, galleryCategories] = await Promise.all([
      generateNicheLayoutCore(displayName, fields),
      generateBookingArtifactsCore(displayName, fields),
      generateGalleryCategoriesCore(cleanSlug, displayName)
    ]);

    const nowIso = new Date().toISOString();
    const candidateDoc = {
      nicheSlug: cleanSlug,
      nicheName: displayName,
      fields,
      layout,
      bookingFormFields: bookingRes.bookingFormFields,
      bookingCatalogTemplate: bookingRes.bookingCatalogTemplate,
      galleryCategories,
      validatorWarnings: [],
      createdByWorkerUid: createdByWorkerUid || null,
      workerSource: workerSource || null,
      createdAt: nowIso,
      updatedAt: nowIso
    };

    const validation = validateNicheArtifacts(candidateDoc);
    if (!validation.valid) {
      throw new Error(`Generated niche "${displayName}" failed structural validation: ${validation.errors.join('; ')}`);
    }

    const finalDoc = {
      ...validation.repairedDoc,
      validatorWarnings: validation.warnings
    };

    try {
      // Atomic .create() guarantees we NEVER overwrite if a concurrent request created it first
      await db.collection('nicheFields').doc(cleanSlug).create(finalDoc);
      cachedNicheList = null;

      if (createdByWorkerUid && typeof onWorkerCreatedNiche === 'function') {
        await onWorkerCreatedNiche({
          nicheSlug: cleanSlug,
          nicheName: displayName,
          workerUid: createdByWorkerUid,
          warnings: validation.warnings
        }).catch(e => console.warn('[niche-engine] admin notify skipped:', e.message));
      }

      return {
        nicheSlug: finalDoc.nicheSlug,
        nicheName: finalDoc.nicheName,
        fields: finalDoc.fields,
        layout: finalDoc.layout,
        galleryCategories: finalDoc.galleryCategories,
        isNew: true,
        matchType: 'created',
        warnings: validation.warnings
      };
    } catch (err) {
      // Firestore ALREADY_EXISTS (code 6) -> read winner doc cleanly
      if (err && (err.code === 6 || String(err.message || '').includes('ALREADY_EXISTS'))) {
        const winnerSnap = await db.collection('nicheFields').doc(cleanSlug).get();
        if (winnerSnap.exists) {
          const wVal = validateNicheArtifacts({ id: winnerSnap.id, ...winnerSnap.data() });
          if (wVal.valid) {
            return {
              nicheSlug: wVal.repairedDoc.nicheSlug,
              nicheName: wVal.repairedDoc.nicheName,
              fields: wVal.repairedDoc.fields,
              layout: wVal.repairedDoc.layout,
              galleryCategories: wVal.repairedDoc.galleryCategories,
              isNew: false,
              matchType: 'concurrent_winner',
              warnings: wVal.warnings
            };
          }
        }
      }
      throw err;
    }
  }

  return {
    slugify,
    toTitleCase,
    normalizeNicheMatchKey,
    findMatchingNiche,
    validateNicheArtifacts,
    ensureNicheSafe,
    listAllNichesCached
  };
};