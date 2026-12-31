// Shared Niche Resolver, Commerce Blueprint Generator & Artifact Validator (Admin + Worker + Self-Creation + Marketplace)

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
const ALLOWED_COMMERCE_MODES = new Set(['order', 'booking', 'both']);
const ALLOWED_VIEW_MODES = new Set(['price_list', 'visual_grid', 'service_cards']);
const ALLOWED_ESTIMATOR_TYPES = new Set(['none', 'bulk_qty', 'nights_stay', 'price_per_unit', 'car_deposit_guide']);
const RESERVED_NICHE_SLUGS = new Set([
  'town', 'item', 'shop', 'search', 'marketplace', 'business',
  'about', 'privacy', 'api', 'admin', 'assets', 'icons',
  'sw', 'manifest', 'sitemap', 'rss', 'robots'
]);

const SAFE_THEME_PALETTES = {
  commodity: { primaryHex: '#1e3a5f', surfaceHex: '#f8fafc', badgeBgHex: '#e0f2fe', badgeTextHex: '#0c4a6e', accentHex: '#ea580c' },
  visual: { primaryHex: '#0f172a', surfaceHex: '#f8fafc', badgeBgHex: '#fff7ed', badgeTextHex: '#9a3412', accentHex: '#ea580c' },
  service: { primaryHex: '#065f46', surfaceHex: '#f8fafc', badgeBgHex: '#ecfdf5', badgeTextHex: '#065f46', accentHex: '#0066cc' }
};

function parseHexRgb(hex) {
  const m = String(hex || '').trim().match(/^#([0-9a-f]{6})$/i);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function relativeLuminance(rgb) {
  const toLinear = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return (0.2126 * toLinear(rgb.r)) + (0.7152 * toLinear(rgb.g)) + (0.0722 * toLinear(rgb.b));
}

function contrastRatioHex(hexA, hexB) {
  const a = parseHexRgb(hexA);
  const b = parseHexRgb(hexB);
  if (!a || !b) return 1;
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function ensureAccessibleThemePalette(rawTheme, archetype = 'service') {
  const fallback = SAFE_THEME_PALETTES[archetype] || SAFE_THEME_PALETTES.service;
  const src = rawTheme && typeof rawTheme === 'object' ? rawTheme : {};
  const primaryHex = parseHexRgb(src.primaryHex) && contrastRatioHex(src.primaryHex, '#ffffff') >= 4.5
    ? src.primaryHex : fallback.primaryHex;
  const surfaceHex = parseHexRgb(src.surfaceHex) && contrastRatioHex('#0f172a', src.surfaceHex) >= 7.0
    ? src.surfaceHex : fallback.surfaceHex;
  let badgeBgHex = parseHexRgb(src.badgeBgHex) ? src.badgeBgHex : fallback.badgeBgHex;
  let badgeTextHex = parseHexRgb(src.badgeTextHex) ? src.badgeTextHex : fallback.badgeTextHex;
  if (contrastRatioHex(badgeTextHex, badgeBgHex) < 4.5) {
    badgeBgHex = fallback.badgeBgHex;
    badgeTextHex = fallback.badgeTextHex;
  }
  const accentHex = parseHexRgb(src.accentHex) && contrastRatioHex(src.accentHex, '#ffffff') >= 3.5
    ? src.accentHex : fallback.accentHex;
  return { primaryHex, surfaceHex, badgeBgHex, badgeTextHex, accentHex, contrastChecked: true };
}

function inferBlueprintArchetype(cleanSlug, nicheName = '', commerceMode = 'booking') {
  const text = `${String(cleanSlug || '').replace(/-/g, ' ')} ${String(nicheName || '')}`.toLowerCase();
  if (/\b(car|cars|vehicle|auto|dealer|motors|apartment|apartments|house|land|plot|real estate|property|guesthouse|hotel|bnb|stay|villa|resort|boutique|fashion|shoes|cake|bakery|furniture|electronics|phone|laptop)\b/i.test(text)) {
    return 'visual';
  }
  if (commerceMode === 'order' || /\b(hardware|cement|saruji|mabati|timber|plumbing|agrovet|pharmacy|chemist|supermarket|grocery|spare|parts|supplies|wholesale)\b/i.test(text)) {
    return 'commodity';
  }
  return 'service';
}

function getDefaultBlueprint(cleanSlug, nicheName = '', commerceMode = 'booking') {
  const archetype = inferBlueprintArchetype(cleanSlug, nicheName, commerceMode);
  const text = `${cleanSlug} ${nicheName}`.toLowerCase();

  if (archetype === 'commodity') {
    return {
      blueprintVersion: 1,
      archetype: 'commodity',
      viewMode: 'price_list',
      theme: ensureAccessibleThemePalette(null, 'commodity'),
      scanAnchors: [
        { key: 'brand', label: 'Brand / Grade', unitHint: '' },
        { key: 'sizeOrWeight', label: 'Size / Weight', unitHint: '' },
        { key: 'deliveryAvailable', label: 'Delivery', unitHint: '' }
      ],
      itemAttributes: [
        { key: 'brand', label: 'Brand / Grade', inputType: 'text', options: [], unit: '', filterable: true, comparable: true, requiredForSeo: true },
        { key: 'sizeOrWeight', label: 'Size / Weight', inputType: 'text', options: [], unit: '', filterable: false, comparable: true, requiredForSeo: true },
        { key: 'warrantyOrCondition', label: 'Condition / Spec', inputType: 'dropdown', options: ['Brand New', 'Heavy Duty', 'Standard Grade'], unit: '', filterable: true, comparable: true, requiredForSeo: false },
        { key: 'deliveryAvailable', label: 'Local Delivery', inputType: 'dropdown', options: ['Same-day delivery', 'Pickup only', 'Boda / Pick-up arranged'], unit: '', filterable: true, comparable: true, requiredForSeo: false }
      ],
      eliminationFilters: [
        { key: 'max_price', label: 'Max Budget (KES)', type: 'max_price', attributeKey: 'priceKES', options: [] },
        { key: 'delivery', label: 'Delivery Option', type: 'attribute', attributeKey: 'deliveryAvailable', options: ['Same-day delivery', 'Pickup only'] }
      ],
      compareConfig: { enabled: true, maxItems: 3, highlightDifferences: true, fields: ['priceKES', 'priceUnit', 'brand', 'sizeOrWeight', 'deliveryAvailable'] },
      estimatorConfig: { type: 'bulk_qty', label: 'Bulk Quantity Cost Estimator', unitLabel: 'units', disclaimer: 'Estimate based on seller unit/tier prices. Confirm transport cost with shop.' },
      buyerChecklist: [
        'Confirm exact grade, size, and brand before dispatch or pickup.',
        'Ask whether boda or pickup transport fee is separate or included.',
        'Verify the M-Pesa Till or Paybill business name before sending money.'
      ],
      practicalGuide: `Compare real unit prices across trusted ${nicheName || 'local'} suppliers, check bulk rates for bigger orders, and pay directly to the seller with 0% extra fees.`
    };
  }

  if (archetype === 'visual') {
    const isStay = /\b(guesthouse|hotel|bnb|stay|apartment|villa|resort)\b/i.test(text);
    const isCar = /\b(car|cars|vehicle|auto|dealer|motors)\b/i.test(text);
    return {
      blueprintVersion: 1,
      archetype: 'visual',
      viewMode: 'visual_grid',
      theme: ensureAccessibleThemePalette(null, 'visual'),
      scanAnchors: isCar
        ? [
            { key: 'year', label: 'Year', unitHint: '' },
            { key: 'transmission', label: 'Transmission', unitHint: '' },
            { key: 'fuelType', label: 'Fuel', unitHint: '' },
            { key: 'mileageKm', label: 'Mileage', unitHint: 'km' }
          ]
        : isStay
          ? [
              { key: 'maxGuests', label: 'Max Guests', unitHint: 'guests' },
              { key: 'bedType', label: 'Bed / Setup', unitHint: '' },
              { key: 'wifiIncluded', label: 'Wi-Fi', unitHint: '' }
            ]
          : [
              { key: 'condition', label: 'Condition', unitHint: '' },
              { key: 'sizeOrCapacity', label: 'Size / Spec', unitHint: '' },
              { key: 'deliveryOrViewing', label: 'Availability', unitHint: '' }
            ],
      itemAttributes: isCar
        ? [
            { key: 'year', label: 'Year of Manufacture', inputType: 'number', options: [], unit: '', filterable: true, comparable: true, requiredForSeo: true },
            { key: 'transmission', label: 'Transmission', inputType: 'dropdown', options: ['Automatic', 'Manual'], unit: '', filterable: true, comparable: true, requiredForSeo: true },
            { key: 'fuelType', label: 'Fuel Type', inputType: 'dropdown', options: ['Petrol', 'Diesel', 'Hybrid', 'Electric'], unit: '', filterable: true, comparable: true, requiredForSeo: true },
            { key: 'mileageKm', label: 'Mileage (km)', inputType: 'number', options: [], unit: 'km', filterable: false, comparable: true, requiredForSeo: false },
            { key: 'condition', label: 'Registration', inputType: 'dropdown', options: ['Kenyan Used', 'Fresh Import / Duty Paid'], unit: '', filterable: true, comparable: true, requiredForSeo: false }
          ]
        : [
            { key: 'sizeOrCapacity', label: isStay ? 'Room / Unit Capacity' : 'Size / Spec', inputType: 'text', options: [], unit: '', filterable: false, comparable: true, requiredForSeo: true },
            { key: 'highlights', label: 'Key Features', inputType: 'text', options: [], unit: '', filterable: false, comparable: true, requiredForSeo: true },
            { key: 'availabilityNote', label: 'Viewing / Check-in', inputType: 'text', options: [], unit: '', filterable: false, comparable: true, requiredForSeo: false }
          ],
      eliminationFilters: isCar
        ? [
            { key: 'max_price', label: 'Max Budget (KES)', type: 'max_price', attributeKey: 'priceKES', options: [] },
            { key: 'transmission', label: 'Transmission', type: 'attribute', attributeKey: 'transmission', options: ['Automatic', 'Manual'] },
            { key: 'fuelType', label: 'Fuel Type', type: 'attribute', attributeKey: 'fuelType', options: ['Petrol', 'Diesel', 'Hybrid'] }
          ]
        : [
            { key: 'max_price', label: 'Max Budget (KES)', type: 'max_price', attributeKey: 'priceKES', options: [] }
          ],
      compareConfig: { enabled: true, maxItems: 3, highlightDifferences: true, fields: isCar ? ['priceKES', 'year', 'transmission', 'fuelType', 'mileageKm'] : ['priceKES', 'priceUnit', 'sizeOrCapacity', 'highlights'] },
      estimatorConfig: isCar
        ? { type: 'car_deposit_guide', label: 'Illustrative Deposit & Balance Guide', unitLabel: 'months', disclaimer: 'Illustrative math only — not a bank or SACCO loan offer. Confirm exact financing directly with the dealer.' }
        : isStay
          ? { type: 'nights_stay', label: 'Stay Nights Total Estimator', unitLabel: 'nights', disclaimer: 'Estimated rate x nights. Confirm seasonal or holiday pricing with the host.' }
          : { type: 'price_per_unit', label: 'Quantity Total Estimator', unitLabel: 'units', disclaimer: 'Simple price x quantity estimate before delivery.' },
      buyerChecklist: isCar
        ? [
            'Verify the vehicle logbook & ownership on NTSA TIMS before any deposit.',
            'Inspect the car in person with a trusted mechanic during daylight.',
            'Never send a reservation deposit before seeing the vehicle and verifying the dealer Till/company name.'
          ]
        : [
            'Inspect real unwatermarked photos and confirm exact location before paying.',
            'Verify M-Pesa Till/Paybill business name matches the shop name.',
            'Ask about cancellation, viewing, or delivery terms upfront.'
          ],
      practicalGuide: `Browse real photos, compare specs side-by-side, and contact the verified ${nicheName || 'business'} directly via WhatsApp or phone.`
    };
  }

  return {
    blueprintVersion: 1,
    archetype: 'service',
    viewMode: 'service_cards',
    theme: ensureAccessibleThemePalette(null, 'service'),
    scanAnchors: [
      { key: 'duration', label: 'Duration / Turnaround', unitHint: '' },
      { key: 'serviceLocation', label: 'Service Location', unitHint: '' },
      { key: 'bookingNotice', label: 'Advance Notice', unitHint: '' }
    ],
    itemAttributes: [
      { key: 'duration', label: 'Duration / Turnaround', inputType: 'text', options: [], unit: '', filterable: false, comparable: true, requiredForSeo: true },
      { key: 'serviceLocation', label: 'Where Service Happens', inputType: 'dropdown', options: ['At Shop / Studio', 'Home / On-site Visit', 'Both Shop & On-site'], unit: '', filterable: true, comparable: true, requiredForSeo: true },
      { key: 'whatsIncluded', label: "What's Included", inputType: 'text', options: [], unit: '', filterable: false, comparable: true, requiredForSeo: false }
    ],
    eliminationFilters: [
      { key: 'max_price', label: 'Max Budget (KES)', type: 'max_price', attributeKey: 'priceKES', options: [] },
      { key: 'serviceLocation', label: 'Service Location', type: 'attribute', attributeKey: 'serviceLocation', options: ['At Shop / Studio', 'Home / On-site Visit'] }
    ],
    compareConfig: { enabled: true, maxItems: 3, highlightDifferences: true, fields: ['priceKES', 'priceUnit', 'duration', 'serviceLocation'] },
    estimatorConfig: { type: 'none', label: '', unitLabel: '', disclaimer: '' },
    buyerChecklist: [
      'Confirm what materials or parts are included vs charged separately.',
      'Wait for the provider confirmation before travelling or scheduling.',
      'Pay directly via cash or verified M-Pesa Till/Paybill after confirming details.'
    ],
    practicalGuide: `Check transparent KES service rates, see what is included, and book directly with local ${nicheName || 'professionals'}.`
  };
}

function validateMarketplaceBlueprint(rawBp, cleanSlug, nicheName = '', commerceMode = 'booking') {
  const def = getDefaultBlueprint(cleanSlug, nicheName, commerceMode);
  if (!rawBp || typeof rawBp !== 'object') return def;

  const viewMode = ALLOWED_VIEW_MODES.has(rawBp.viewMode) ? rawBp.viewMode : def.viewMode;
  const archetype = ['commodity', 'visual', 'service'].includes(rawBp.archetype) ? rawBp.archetype : def.archetype;
  const theme = ensureAccessibleThemePalette(rawBp.theme, archetype);

  const scanAnchors = Array.isArray(rawBp.scanAnchors) && rawBp.scanAnchors.length > 0
    ? rawBp.scanAnchors
        .filter(a => a && a.key && a.label)
        .slice(0, 4)
        .map(a => ({
          key: String(a.key).replace(/[^a-zA-Z0-9_]/g, '').slice(0, 40),
          label: String(a.label).trim().slice(0, 40),
          unitHint: String(a.unitHint || '').trim().slice(0, 20)
        }))
        .filter(a => a.key && a.label)
    : def.scanAnchors;

  const itemAttributes = Array.isArray(rawBp.itemAttributes) && rawBp.itemAttributes.length > 0
    ? rawBp.itemAttributes
        .filter(a => a && (a.key || a.label))
        .slice(0, 25)
        .map(a => {
          const k = String(a.key || a.label).replace(/[^a-zA-Z0-9_]/g, '').slice(0, 45);
          const inputType = ['text', 'number', 'dropdown', 'boolean'].includes(a.inputType) ? a.inputType : 'text';
          const options = Array.isArray(a.options) ? a.options.map(o => String(o || '').trim().slice(0, 50)).filter(Boolean).slice(0, 15) : [];
          return {
            key: k,
            label: String(a.label || k).trim().slice(0, 60),
            inputType: inputType === 'dropdown' && options.length === 0 ? 'text' : inputType,
            options,
            unit: String(a.unit || '').trim().slice(0, 20),
            filterable: Boolean(a.filterable),
            comparable: a.comparable !== false,
            requiredForSeo: Boolean(a.requiredForSeo)
          };
        })
        .filter(a => a.key && a.label)
    : def.itemAttributes;

  const eliminationFilters = Array.isArray(rawBp.eliminationFilters) && rawBp.eliminationFilters.length > 0
    ? rawBp.eliminationFilters.slice(0, 5).filter(f => f && f.key && f.label)
    : def.eliminationFilters;

  const compareConfig = rawBp.compareConfig && typeof rawBp.compareConfig === 'object'
    ? {
        enabled: rawBp.compareConfig.enabled !== false,
        maxItems: 3,
        highlightDifferences: true,
        fields: Array.isArray(rawBp.compareConfig.fields) && rawBp.compareConfig.fields.length > 0
          ? rawBp.compareConfig.fields.map(f => String(f || '').trim()).filter(Boolean).slice(0, 8)
          : def.compareConfig.fields
      }
    : def.compareConfig;

  const estSrc = rawBp.estimatorConfig && typeof rawBp.estimatorConfig === 'object' ? rawBp.estimatorConfig : def.estimatorConfig;
  const estimatorConfig = {
    type: ALLOWED_ESTIMATOR_TYPES.has(estSrc.type) ? estSrc.type : def.estimatorConfig.type,
    label: String(estSrc.label || def.estimatorConfig.label || '').trim().slice(0, 70),
    unitLabel: String(estSrc.unitLabel || def.estimatorConfig.unitLabel || '').trim().slice(0, 25),
    disclaimer: String(estSrc.disclaimer || def.estimatorConfig.disclaimer || '').trim().slice(0, 180)
  };

  const buyerChecklist = Array.isArray(rawBp.buyerChecklist) && rawBp.buyerChecklist.length > 0
    ? rawBp.buyerChecklist.map(c => String(c || '').trim().slice(0, 160)).filter(Boolean).slice(0, 5)
    : def.buyerChecklist;

  const practicalGuide = String(rawBp.practicalGuide || def.practicalGuide).trim().slice(0, 320);

  return {
    blueprintVersion: Math.max(1, Number(rawBp.blueprintVersion) || 1),
    archetype,
    viewMode,
    theme,
    scanAnchors: scanAnchors.length > 0 ? scanAnchors : def.scanAnchors,
    itemAttributes: itemAttributes.length > 0 ? itemAttributes : def.itemAttributes,
    eliminationFilters,
    compareConfig,
    estimatorConfig,
    buyerChecklist,
    practicalGuide
  };
}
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

const DEFAULT_ORDER_FORM_FIELDS = [
  { fieldName: 'fulfillmentMethod', label: 'Pickup or Delivery', inputType: 'dropdown', required: true, options: ['Deliver to my location', 'Pickup at shop'], min: null, max: null },
  { fieldName: 'deliveryArea', label: 'Delivery Area / Estate (if delivery)', inputType: 'text', required: false, options: [], min: null, max: null },
  { fieldName: 'itemDetails', label: 'Size, Color or Brand Preference (optional)', inputType: 'text', required: false, options: [], min: null, max: null }
];

const DEFAULT_HYBRID_FORM_FIELDS = [
  { fieldName: 'serviceOption', label: 'Order / Booking Type', inputType: 'dropdown', required: true, options: ['Delivery', 'Pickup / Takeaway', 'Visit / On-site Service'], min: null, max: null },
  { fieldName: 'preferredDate', label: 'Preferred Date (optional)', inputType: 'date', required: false, options: [], min: null, max: null },
  { fieldName: 'deliveryOrDetails', label: 'Delivery Area or Request Details', inputType: 'text', required: false, options: [], min: null, max: null }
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

const DEFAULT_ORDER_CATALOG_TEMPLATE = {
  sectionTitle: 'Shop Products & Prices',
  itemLabel: 'Product',
  categories: ['Popular Items', 'Featured Products', 'Accessories & Extras'],
  unitOptions: ['per piece', 'per pack', 'per kg', 'per bag', 'per set', 'per box'],
  sampleItems: [
    {
      category: 'Popular Items',
      name: 'Featured Store Item',
      suggestedPriceKES: 1000,
      priceUnit: 'per piece',
      description: 'Quality stock available for shop pickup or local delivery.'
    }
  ],
  suggestedRules: [
    'Same-day pickup or local delivery arranged after confirmation.',
    'Pay on delivery/pickup or directly via M-Pesa after we confirm stock.',
    'Please inspect goods upon delivery or pickup.'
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

  let compact = s.replace(/-/g, '');
  if (CONSERVATIVE_ALIAS_MAP[compact]) return CONSERVATIVE_ALIAS_MAP[compact];

  if (s.endsWith('washing')) return s.slice(0, -3);
  if (compact.endsWith('s') && compact.length > 4 && !compact.endsWith('ss')) {
    compact = compact.slice(0, -1);
  }
  return compact;
}

function inferCommerceModeHeuristic(nicheSlug, nicheName = '') {
  const text = `${String(nicheSlug || '').replace(/-/g, ' ')} ${String(nicheName || '')}`.toLowerCase();

  if (/\b(restaurant|restaurants|eatery|mgahawa|cafe|bakery|bakeries|cake|catering|choma|grill|kibanda|food|signage|signboard|printing|branding|tailor|tailoring|carpentry|welding|fabrication|florist|decor|events|laundry|dry clean|drycleaner|butchery)\b/i.test(text)) {
    return 'both';
  }

  if (/\b(hardware|supermarket|minimart|mart|grocery|groceries|boutique|clothing|fashion|shoes|electronics|phone|computer|laptop|appliance|pharmacy|chemist|agrovet|furniture|cosmetics|bookshop|stationery|spare|parts|tyres|liquor|wines|spirits|shop|store|duka|wholesale|retail|supply|supplies|solar|cereals|timber|paint|water tank)\b/i.test(text)) {
    return 'order';
  }

  return 'booking';
}

function buildCommerceLabels(mode) {
  const cleanMode = ALLOWED_COMMERCE_MODES.has(mode) ? mode : 'booking';
  if (cleanMode === 'order') {
    return {
      ctaLabel: 'Order Now',
      sectionTitle: 'Shop Products & Prices',
      itemNoun: 'Product',
      actionVerb: 'Order'
    };
  }
  if (cleanMode === 'both') {
    return {
      ctaLabel: 'Order / Book Now',
      sectionTitle: 'Catalog, Menu & Booking',
      itemNoun: 'Item / Service',
      actionVerb: 'Order or Book'
    };
  }
  return {
    ctaLabel: 'Book Now',
    sectionTitle: 'Services, Packages & Booking',
    itemNoun: 'Service',
    actionVerb: 'Book'
  };
}

function getDefaultFormFieldsForMode(mode) {
  if (mode === 'order') return DEFAULT_ORDER_FORM_FIELDS;
  if (mode === 'both') return DEFAULT_HYBRID_FORM_FIELDS;
  return DEFAULT_BOOKING_FORM_FIELDS;
}

function getDefaultCatalogTemplateForMode(mode) {
  if (mode === 'order') return DEFAULT_ORDER_CATALOG_TEMPLATE;
  return DEFAULT_CATALOG_TEMPLATE;
}

function cleanSingleField(rawField) {
  if (!rawField || typeof rawField !== 'object') return null;
  const rawName = String(rawField.fieldName || rawField.nicheSpecificKey || rawField.label || '').trim();
  if (!rawName) return null;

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
    if (/\b(date|check-?in|check-?out)\b/i.test(label) && inputType === 'text') inputType = 'date';
    if (/\btime\b/i.test(label) && inputType === 'text') inputType = 'time';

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
    if (out.length >= 4) break;
  }

  return out.length > 0 ? out : null;
}

function cleanCatalogTemplateObj(raw, commerceMode = 'booking') {
  const fallback = getDefaultCatalogTemplateForMode(commerceMode);
  if (!raw || typeof raw !== 'object') return { ...fallback };

  const sectionTitle = String(raw.sectionTitle || fallback.sectionTitle).trim().slice(0, 60) || fallback.sectionTitle;
  const itemLabel = String(raw.itemLabel || fallback.itemLabel).trim().slice(0, 40) || fallback.itemLabel;
  const categories = Array.isArray(raw.categories)
    ? raw.categories.map(c => String(c || '').trim().slice(0, 50)).filter(Boolean).slice(0, 8)
    : [];
  const unitOptions = Array.isArray(raw.unitOptions)
    ? raw.unitOptions.map(u => String(u || '').trim().slice(0, 30)).filter(Boolean).slice(0, 8)
    : [];

  const sampleItems = [];
  if (Array.isArray(raw.sampleItems)) {
    for (const s of raw.sampleItems) {
      if (!s || typeof s !== 'object') continue;
      const name = String(s.name || '').trim().slice(0, 80);
      if (!name) continue;
      const category = String(s.category || categories[0] || 'General').trim().slice(0, 50);
      const p = Number(s.suggestedPriceKES);
      const suggestedPriceKES = Number.isFinite(p) && p >= 0 ? Math.round(p) : 500;
      const priceUnit = String(s.priceUnit || unitOptions[0] || 'per item').trim().slice(0, 30);
      const description = String(s.description || '').trim().slice(0, 180);
      sampleItems.push({ category, name, suggestedPriceKES, priceUnit, description });
      if (sampleItems.length >= 6) break;
    }
  }

  const suggestedRules = Array.isArray(raw.suggestedRules)
    ? raw.suggestedRules.map(r => String(r || '').trim().slice(0, 160)).filter(Boolean).slice(0, 6)
    : [];

  return {
    sectionTitle,
    itemLabel,
    categories: categories.length > 0 ? categories : fallback.categories,
    unitOptions: unitOptions.length > 0 ? unitOptions : fallback.unitOptions,
    sampleItems: sampleItems.length > 0 ? sampleItems : fallback.sampleItems,
    suggestedRules: suggestedRules.length > 0 ? suggestedRules : fallback.suggestedRules
  };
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
  } else if (RESERVED_NICHE_SLUGS.has(cleanSlug)) {
    errors.push(`Niche slug "${cleanSlug}" is reserved for system routes.`);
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

  // 3. Commerce mode + labels + self-healing fallbacks
  const rawMode = String(nicheDoc.commerceMode || '').toLowerCase().trim();
  const commerceMode = ALLOWED_COMMERCE_MODES.has(rawMode)
    ? rawMode
    : inferCommerceModeHeuristic(cleanSlug, nicheName);

  const defaultLabels = buildCommerceLabels(commerceMode);
  const commerceLabels = nicheDoc.commerceLabels && typeof nicheDoc.commerceLabels === 'object'
    ? {
        ctaLabel: String(nicheDoc.commerceLabels.ctaLabel || defaultLabels.ctaLabel).trim().slice(0, 30),
        sectionTitle: String(nicheDoc.commerceLabels.sectionTitle || defaultLabels.sectionTitle).trim().slice(0, 60),
        itemNoun: String(nicheDoc.commerceLabels.itemNoun || defaultLabels.itemNoun).trim().slice(0, 30),
        actionVerb: String(nicheDoc.commerceLabels.actionVerb || defaultLabels.actionVerb).trim().slice(0, 30)
      }
    : defaultLabels;

  let bookingFormFields = cleanBookingFieldsArray(nicheDoc.bookingFormFields);
  if (!bookingFormFields) {
    bookingFormFields = getDefaultFormFieldsForMode(commerceMode);
    warnings.push(`Substituted default ${commerceMode} checkout fields.`);
  } else if (bookingFormFields.length > 6) {
    bookingFormFields = bookingFormFields.slice(0, 6);
    warnings.push('Trimmed bookingFormFields to 6 items.');
  }

  const bookingCatalogTemplate = cleanCatalogTemplateObj(nicheDoc.bookingCatalogTemplate, commerceMode);
  if (!nicheDoc.bookingCatalogTemplate || !nicheDoc.bookingCatalogTemplate.sectionTitle) {
    warnings.push('Substituted default bookingCatalogTemplate.');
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

  const marketplaceBlueprint = validateMarketplaceBlueprint(
    nicheDoc.marketplaceBlueprint,
    cleanSlug,
    nicheName,
    commerceMode
  );

  const repairedDoc = {
    ...nicheDoc,
    nicheSlug: cleanSlug,
    nicheName,
    commerceMode,
    commerceLabels,
    fields,
    layout: {
      directoryCard,
      listingPage
    },
    bookingFormFields,
    bookingCatalogTemplate,
    galleryCategories,
    marketplaceBlueprint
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

    const directSnap = await db.collection('nicheFields').doc(cleanSlug).get();
    if (directSnap.exists) {
      return { id: directSnap.id, ...directSnap.data(), matchType: 'exact_slug' };
    }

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

  // =========================================================================
  // INTELLIGENT PER-NICHE COMMERCE BLUEPRINT (ORDER vs BOOKING vs BOTH)
  // Saved once in nicheFields/{nicheSlug} — never regenerated repeatedly.
  // =========================================================================
  async function generateBookingArtifactsCore(displayName, fields, cleanSlug = '') {
    const heuristicMode = inferCommerceModeHeuristic(cleanSlug || displayName, displayName);

    const prompt = `You are a Senior Kenyan Marketplace & Service UX Architect designing the customer checkout form AND shop/service catalog template for a "${displayName}" business in Kenya.

PROFILE FIELDS (context only):
${JSON.stringify((fields || []).slice(0, 10))}

Think carefully about how real Kenyans buy from or book a "${displayName}":
1. "commerceMode": Classify strictly as ONE of:
   - "order": physical retail / shop / pharmacy / hardware / boutique / electronics / agrovet / supplies where customers buy goods for pickup or delivery.
   - "booking": service / hospitality / appointment / rental / stay (guesthouse, hotel, salon, barbershop, clinic, car wash, garage, school, gym) where customers book a time, date, or room.
   - "both": hybrid businesses where customers both order items for delivery/pickup AND book tables, custom orders, or visits (restaurant, bakery, catering, nyama choma, signage & branding, tailoring, printing).
2. "bookingFormFields": Generate ONLY 2 to 3 fast, high-converting customer questions natural for a "${displayName}" (NEVER include customer name, phone, email, notes, price, payment, or "Other"-only dropdowns; allowed inputType: "text", "number", "date", "time", "dropdown", "textarea"):
   - For "order" niches: ask Pickup vs Delivery ("dropdown": ["Deliver to my location", "Pickup at shop"]) + Delivery Area / Estate ("text", optional) + Size/Color/Brand preference if relevant. NEVER ask for "Preferred Check-in Date" on hardware/retail!
   - For "booking" niches: ask natural stay/appointment details (e.g., Check-in Date, Check-out Date, Guests for hotels/guesthouses; Preferred Date, Preferred Time for salons/clinics).
   - For "both" niches: ask Order/Booking Type (e.g. ["Delivery", "Pickup / Takeaway", "Dine-in / Book Visit"]) + Delivery Area or Preferred Date/Time.
3. "bookingCatalogTemplate":
   - "sectionTitle": Natural customer heading (max 5 words, e.g. "Shop Hardware & Prices" for hardware, "Rooms, Meals & Booking" for guesthouse).
   - "itemLabel": What one item is called ("Product", "Dish", "Room Type", "Service").
   - "categories": 3 to 5 clear Kenyan buyer categories for this niche.
   - "unitOptions": 4 to 6 real Kenyan units (e.g. ["per 50kg bag", "per piece", "per kg", "per meter"] for hardware; ["per night", "per plate"] for guesthouses).
   - "sampleItems": 3 realistic Kenyan sample items with realistic KES prices, units, and brief helpful descriptions.
   - "suggestedRules": 3 polite, practical Kenyan business rules (delivery/pickup, confirmation, M-Pesa/pay on arrival).
4. LOCATION CLARITY: "Hindi" always refers to Hindi town in Lamu County, Kenya. Always write in English.

Return ONLY one valid JSON object:
{
  "commerceMode": "${heuristicMode}",
  "bookingFormFields": [
    { "fieldName": "exampleField", "label": "Human Label", "inputType": "dropdown", "required": true, "options": ["Option 1", "Option 2"], "min": null, "max": null }
  ],
  "bookingCatalogTemplate": {
    "sectionTitle": "...",
    "itemLabel": "...",
    "categories": ["..."],
    "unitOptions": ["..."],
    "sampleItems": [{"category": "...", "name": "...", "suggestedPriceKES": 1000, "priceUnit": "...", "description": "..."}],
    "suggestedRules": ["...", "..."]
  }
}`;

    try {
      const text = await callAI(prompt, true, null, null, 'content_gen');
      const match = text.match(/\{[\s\S]*\}/);
      if (match) {
        const parsed = JSON.parse(match[0]);
        const rawMode = String(parsed.commerceMode || '').toLowerCase().trim();
        const commerceMode = ALLOWED_COMMERCE_MODES.has(rawMode) ? rawMode : heuristicMode;
        const bf = cleanBookingFieldsArray(parsed.bookingFormFields) || getDefaultFormFieldsForMode(commerceMode);
        const tpl = cleanCatalogTemplateObj(parsed.bookingCatalogTemplate, commerceMode);
        return {
          commerceMode,
          commerceLabels: buildCommerceLabels(commerceMode),
          bookingFormFields: bf,
          bookingCatalogTemplate: tpl
        };
      }
    } catch (err) {
      console.warn('[niche-engine] booking artifacts fallback:', err.message);
    }

    return {
      commerceMode: heuristicMode,
      commerceLabels: buildCommerceLabels(heuristicMode),
      bookingFormFields: getDefaultFormFieldsForMode(heuristicMode),
      bookingCatalogTemplate: getDefaultCatalogTemplateForMode(heuristicMode)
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
  // ONE-TIME COMMERCE UPGRADE FOR EXISTING NICHES (NEVER REPEATS UNLESS FORCED)
  // =========================================================================
  async function generateMarketplaceBlueprintCore(cleanSlug, displayName, commerceMode = 'booking') {
    const def = getDefaultBlueprint(cleanSlug, displayName, commerceMode);
    const prompt = `You are a Kenyan Marketplace UX & Anti-Scam Strategist creating a permanent reusable niche blueprint for "${displayName}" (${commerceMode} mode) in Kenya.

Return ONLY valid JSON matching this schema:
{
  "viewMode": "price_list | visual_grid | service_cards",
  "scanAnchors": [{"key":"camelCase","label":"Short Label","unitHint":""}],
  "itemAttributes": [{"key":"camelCase","label":"Spec Label","inputType":"text|number|dropdown","options":[],"unit":"","filterable":true,"comparable":true,"requiredForSeo":true}],
  "buyerChecklist": ["3 practical Kenyan anti-scam buyer checks (e.g. Till/Paybill verification, physical inspection, transport cost)"],
  "practicalGuide": "2 clear sentences helping a Kenyan buyer compare and buy/book safely."
}

RULES:
1. "price_list" for commodity/hardware/spares/groceries; "visual_grid" for cars/stays/real estate/fashion/cakes/electronics; "service_cards" for salons/clinics/repairs.
2. scanAnchors: 3 to 4 crisp card attributes.
3. itemAttributes: 3 to 8 niche-specific item specs (NO generic price/name fields).
4. LOCATION CLARITY: "Hindi" always refers to Hindi town in Lamu County, Kenya. Always write in English.`;

    try {
      const text = await callAI(prompt, true, null, null, 'content_gen');
      const match = String(text || '').match(/\{[\s\S]*\}/);
      if (match) {
        const parsed = JSON.parse(match[0]);
        return validateMarketplaceBlueprint({ ...def, ...parsed, blueprintVersion: 1 }, cleanSlug, displayName, commerceMode);
      }
    } catch (err) {
      console.warn('[niche-engine] marketplaceBlueprint AI fallback:', err.message);
    }
    return def;
  }

  async function ensureNicheCommerceBlueprint({ nicheSlug, nicheName = '', forceRegenerate = false }) {
    const cleanSlug = slugify(nicheSlug || nicheName);
    if (!cleanSlug) {
      const mode = 'booking';
      return {
        commerceMode: mode,
        commerceLabels: buildCommerceLabels(mode),
        bookingFormFields: DEFAULT_BOOKING_FORM_FIELDS,
        bookingCatalogTemplate: DEFAULT_CATALOG_TEMPLATE,
        fromCache: true
      };
    }

    const nicheRef = db.collection('nicheFields').doc(cleanSlug);
    const snap = await nicheRef.get();
    const existing = snap.exists ? snap.data() : null;

    if (RESERVED_NICHE_SLUGS.has(cleanSlug)) {
      throw new Error(`"${cleanSlug}" is a reserved route slug and cannot be used as a niche.`);
    }

    if (
      existing &&
      !forceRegenerate &&
      ALLOWED_COMMERCE_MODES.has(existing.commerceMode) &&
      existing.commerceLabels &&
      existing.commerceUpgradedAt &&
      existing.marketplaceBlueprint &&
      Number(existing.marketplaceBlueprint.blueprintVersion) >= 1 &&
      Array.isArray(existing.bookingFormFields) &&
      existing.bookingFormFields.length > 0 &&
      existing.bookingCatalogTemplate &&
      Array.isArray(existing.bookingCatalogTemplate.categories) &&
      existing.bookingCatalogTemplate.categories.length > 0
    ) {
      return {
        commerceMode: existing.commerceMode,
        commerceLabels: existing.commerceLabels,
        bookingFormFields: existing.bookingFormFields,
        bookingCatalogTemplate: existing.bookingCatalogTemplate,
        marketplaceBlueprint: existing.marketplaceBlueprint,
        fromCache: true
      };
    }

    const displayName = String(existing?.nicheName || nicheName || toTitleCase(cleanSlug.replace(/-/g, ' '))).trim();
    const heuristicMode = inferCommerceModeHeuristic(cleanSlug, displayName);

    // If niche already has good bookingFormFields + bookingCatalogTemplate AND is just missing commerceMode/commerceLabels
    // (or if it's a retail/hybrid niche still stuck on generic [Preferred Date, Preferred Time]), upgrade intelligently once!
    const existingFields = Array.isArray(existing?.bookingFormFields) ? existing.bookingFormFields : [];
    const looksGenericDateTimeOnly =
      existingFields.length === 0 ||
      (existingFields.length <= 2 && existingFields.every(f => f.fieldName === 'date' || f.fieldName === 'time'));

    const needsFullCommerceGen =
      forceRegenerate ||
      !existing ||
      !existing.bookingCatalogTemplate ||
      !Array.isArray(existing.bookingCatalogTemplate.sampleItems) ||
      existing.bookingCatalogTemplate.sampleItems.length === 0 ||
      (heuristicMode !== 'booking' && looksGenericDateTimeOnly);

    const nowIso = new Date().toISOString();
    let result;

    if (needsFullCommerceGen) {
      result = await generateBookingArtifactsCore(displayName, existing?.fields || [], cleanSlug);
    } else {
      const mode = ALLOWED_COMMERCE_MODES.has(existing.commerceMode) ? existing.commerceMode : heuristicMode;
      result = {
        commerceMode: mode,
        commerceLabels: buildCommerceLabels(mode),
        bookingFormFields: cleanBookingFieldsArray(existing.bookingFormFields) || getDefaultFormFieldsForMode(mode),
        bookingCatalogTemplate: cleanCatalogTemplateObj(existing.bookingCatalogTemplate, mode)
      };
    }

    const marketplaceBlueprint = (
      existing &&
      !forceRegenerate &&
      existing.marketplaceBlueprint &&
      Number(existing.marketplaceBlueprint.blueprintVersion) >= 1
    )
      ? validateMarketplaceBlueprint(existing.marketplaceBlueprint, cleanSlug, displayName, result.commerceMode)
      : await generateMarketplaceBlueprintCore(cleanSlug, displayName, result.commerceMode);

    await nicheRef.set({
      nicheSlug: cleanSlug,
      nicheName: displayName,
      commerceMode: result.commerceMode,
      commerceLabels: result.commerceLabels,
      bookingFormFields: result.bookingFormFields,
      bookingCatalogTemplate: result.bookingCatalogTemplate,
      marketplaceBlueprint,
      commerceUpgradedAt: nowIso,
      updatedAt: nowIso
    }, { merge: true });

    cachedNicheList = null;

    return {
      ...result,
      marketplaceBlueprint,
      fromCache: false
    };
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

      const needsSafeBackfill = (
        !existing.commerceMode ||
        !existing.commerceLabels ||
        !existing.marketplaceBlueprint ||
        !Number(existing.marketplaceBlueprint.blueprintVersion) ||
        !Array.isArray(existing.bookingFormFields) || existing.bookingFormFields.length === 0 ||
        !Array.isArray(existing.galleryCategories) || existing.galleryCategories.length === 0 ||
        (Array.isArray(existing.fields) && existing.fields.some(f => f && !f.nicheSpecificKey))
      );

      if (needsSafeBackfill) {
        const repaired = validation.repairedDoc;
        await db.collection('nicheFields').doc(repaired.nicheSlug).set({
          fields: repaired.fields,
          commerceMode: repaired.commerceMode,
          commerceLabels: repaired.commerceLabels,
          bookingFormFields: repaired.bookingFormFields,
          bookingCatalogTemplate: repaired.bookingCatalogTemplate,
          galleryCategories: repaired.galleryCategories,
          marketplaceBlueprint: repaired.marketplaceBlueprint,
          updatedAt: new Date().toISOString()
        }, { merge: true });
        cachedNicheList = null;
      }

      return {
        nicheSlug: validation.repairedDoc.nicheSlug,
        nicheName: validation.repairedDoc.nicheName,
        commerceMode: validation.repairedDoc.commerceMode,
        commerceLabels: validation.repairedDoc.commerceLabels,
        fields: validation.repairedDoc.fields,
        layout: validation.repairedDoc.layout,
        galleryCategories: validation.repairedDoc.galleryCategories,
        marketplaceBlueprint: validation.repairedDoc.marketplaceBlueprint,
        isNew: false,
        matchType: existing.matchType,
        warnings: validation.warnings
      };
    }

    const cleanSlug = slugify(nicheSlug || rawTarget);
    const displayName = toTitleCase(rawTarget);
    if (!cleanSlug) {
      throw new Error('Invalid niche name.');
    }
    if (RESERVED_NICHE_SLUGS.has(cleanSlug)) {
      throw new Error(`"${displayName}" is a reserved system name. Please enter a specific business category (for example, "Hardware Store" instead of "Shop").`);
    }

    const fields = await generateNicheFieldsCore(displayName);
    const [layout, bookingRes, galleryCategories] = await Promise.all([
      generateNicheLayoutCore(displayName, fields),
      generateBookingArtifactsCore(displayName, fields, cleanSlug),
      generateGalleryCategoriesCore(cleanSlug, displayName)
    ]);
    const marketplaceBlueprint = await generateMarketplaceBlueprintCore(cleanSlug, displayName, bookingRes.commerceMode);

    const nowIso = new Date().toISOString();
    const candidateDoc = {
      nicheSlug: cleanSlug,
      nicheName: displayName,
      commerceMode: bookingRes.commerceMode,
      commerceLabels: bookingRes.commerceLabels,
      fields,
      layout,
      bookingFormFields: bookingRes.bookingFormFields,
      bookingCatalogTemplate: bookingRes.bookingCatalogTemplate,
      galleryCategories,
      marketplaceBlueprint,
      validatorWarnings: [],
      createdByWorkerUid: createdByWorkerUid || null,
      workerSource: workerSource || null,
      commerceUpgradedAt: nowIso,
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
        commerceMode: finalDoc.commerceMode,
        commerceLabels: finalDoc.commerceLabels,
        fields: finalDoc.fields,
        layout: finalDoc.layout,
        galleryCategories: finalDoc.galleryCategories,
        isNew: true,
        matchType: 'created',
        warnings: validation.warnings
      };
    } catch (err) {
      if (err && (err.code === 6 || String(err.message || '').includes('ALREADY_EXISTS'))) {
        const winnerSnap = await db.collection('nicheFields').doc(cleanSlug).get();
        if (winnerSnap.exists) {
          const wVal = validateNicheArtifacts({ id: winnerSnap.id, ...winnerSnap.data() });
          if (wVal.valid) {
            return {
              nicheSlug: wVal.repairedDoc.nicheSlug,
              nicheName: wVal.repairedDoc.nicheName,
              commerceMode: wVal.repairedDoc.commerceMode,
              commerceLabels: wVal.repairedDoc.commerceLabels,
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
    RESERVED_NICHE_SLUGS,
    slugify,
    toTitleCase,
    normalizeNicheMatchKey,
    inferCommerceModeHeuristic,
    buildCommerceLabels,
    validateMarketplaceBlueprint,
    findMatchingNiche,
    validateNicheArtifacts,
    ensureNicheCommerceBlueprint,
    ensureNicheSafe,
    listAllNichesCached
  };
};