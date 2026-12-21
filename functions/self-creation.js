// Owner Self-Creation, Live Duplicate Detection, Bulletproof Brain Matcher & Admin Approval
const crypto = require('crypto');

const SUBMISSION_COOLDOWN_MS = 60 * 1000; // 60 seconds between submissions
const SUBMISSION_WINDOW_MS = 24 * 60 * 60 * 1000; // 24 hours
const SUBMISSION_MAX_PER_WINDOW = 5;
const MAX_PENDING_PER_OWNER = 3;
const TRIAL_DAYS = 14;
const DEFAULT_ANNUAL_PRICE_KES = 2000;
const STRICT_AUTO_MATCH_THRESHOLD = 90;

// Generic/noise words that must NEVER trigger a niche match
const NICHE_STOP_WORDS = new Set([
  'and', 'or', 'the', 'for', 'with', 'from', 'that', 'this', 'your', 'our', 'all', 'any', 'into', 'near',
  'zone', 'center', 'centre', 'place', 'hub', 'spot', 'point', 'area', 'corner', 'base', 'yard', 'plaza',
  'service', 'services', 'solution', 'solutions', 'shop', 'shops', 'store', 'stores', 'mart', 'house',
  'care', 'pro', 'plus', 'best', 'top', 'quality', 'local', 'kenya', 'kenyan', 'general', 'global',
  'design', 'designs', 'designer', 'fabrication', 'installation', 'install', 'installers', 'maintenance',
  'repair', 'repairs', 'supply', 'supplies', 'supplier', 'suppliers', 'works', 'work', 'ltd', 'limited',
  'enterprise', 'enterprises', 'company', 'business', 'businesses', 'outlet', 'dealer', 'dealers',
  'specialist', 'specialists', 'studio', 'studios', 'agency', 'firm', 'group', 'international', 'express',
  'modern', 'new', 'custom', 'commercial', 'industrial', 'professional', 'premium', 'affordable', 'luxury'
]);

// Narrow, mutually distinct business-concept groups (no vague words like "shop", "store", "food")
const NICHE_CONCEPT_GROUPS = [
  { id: 'guesthouse', terms: ['guesthouse', 'guesthouses', 'guest house', 'guest houses', 'lodging', 'lodge', 'lodges', 'inn', 'hostel', 'hostels', 'bnb'] },
  { id: 'hotel', terms: ['hotel', 'hotels', 'resort', 'resorts', 'motel', 'motels'] },
  { id: 'apartment', terms: ['apartment', 'apartments', 'airbnb', 'bedsitter', 'bedsitters', 'furnished apartment', 'flat', 'flats'] },
  { id: 'restaurant', terms: ['restaurant', 'restaurants', 'eatery', 'eateries', 'bistro', 'dining', 'choma', 'nyama choma', 'grill', 'kibanda', 'hotel restaurant'] },
  { id: 'cafe', terms: ['cafe', 'cafes', 'coffee', 'coffee shop', 'tea house', 'bakery cafe'] },
  { id: 'bakery', terms: ['bakery', 'bakeries', 'cake', 'cakes', 'pastry', 'pastries', 'confectionery'] },
  { id: 'butchery', terms: ['butchery', 'butcheries', 'meat shop', 'butcher'] },
  { id: 'school', terms: ['school', 'schools', 'academy', 'academies', 'kindergarten', 'nursery', 'primary school', 'secondary school', 'highschool', 'high school'] },
  { id: 'college', terms: ['college', 'colleges', 'university', 'training institute', 'polytechnic', 'tvet'] },
  { id: 'health', terms: ['clinic', 'clinics', 'hospital', 'hospitals', 'medical center', 'health center', 'dispensary', 'nursing home', 'doctor', 'health'] },
  { id: 'pharmacy', terms: ['pharmacy', 'pharmacies', 'chemist', 'chemists', 'drugstore'] },
  { id: 'dental', terms: ['dental', 'dentist', 'dentistry', 'dental clinic'] },
  { id: 'optical', terms: ['optical', 'optician', 'eye clinic', 'optometrist'] },
  { id: 'barber', terms: ['barber', 'barbershop', 'barber shop', 'kinyozi'] },
  { id: 'salon', terms: ['salon', 'salons', 'beauty salon', 'hair salon', 'hairdresser', 'braiding', 'spa', 'nail bar', 'nails'] },
  { id: 'supermarket', terms: ['supermarket', 'supermarkets', 'minimart', 'mini mart', 'grocery', 'groceries'] },
  { id: 'garage', terms: ['garage', 'garages', 'mechanic', 'mechanics', 'auto repair', 'auto garage', 'motor repair'] },
  { id: 'carwash', terms: ['carwash', 'car wash', 'auto detailing', 'car detailing'] },
  { id: 'gym', terms: ['gym', 'gyms', 'fitness', 'fitness center', 'workout'] },
  { id: 'hardware', terms: ['hardware', 'building materials', 'timber', 'timber yard'] },
  { id: 'boutique', terms: ['boutique', 'boutiques', 'clothing', 'apparel', 'fashion', 'tailor', 'tailoring', 'mitumba'] },
  { id: 'tours', terms: ['tour', 'tours', 'safari', 'safaris', 'travel agency', 'excursions'] },
  { id: 'signage', terms: ['signage', 'signs', 'billboard', 'billboards', 'acrylic', 'neon', 'lightbox', 'branding', 'printing', 'graphics'] },
  { id: 'advocate', terms: ['advocate', 'advocates', 'lawyer', 'lawyers', 'law firm', 'legal', 'attorney'] },
  { id: 'cyber', terms: ['cyber', 'cyber cafe', 'cybercafe', 'internet cafe'] },
  { id: 'electronics', terms: ['electronics', 'phone repair', 'phones', 'mobile phones', 'laptops', 'computers'] },
  { id: 'veterinary', terms: ['vet', 'veterinary', 'agrovet', 'agro vet', 'animal clinic'] },
  { id: 'plumbing', terms: ['plumber', 'plumbers', 'plumbing'] },
  { id: 'electrical', terms: ['electrician', 'electricians', 'electrical', 'solar'] },
  { id: 'photography', terms: ['photographer', 'photography', 'videography', 'photo studio'] },
  { id: 'catering', terms: ['catering', 'caterers', 'events catering'] },
  { id: 'taxi', terms: ['taxi', 'cab', 'car hire', 'car rental', 'boda', 'bodaboda', 'shuttle', 'transfer'] }
];

const LOCATION_GROUPS = [
  ['hindi', 'lamu', 'mokowe', 'shela', 'mpeketoni'],
  ['diani', 'ukunda', 'kwale'],
  ['watamu', 'malindi', 'kilifi'],
  ['mombasa', 'nyali', 'bamburi', 'mtwapa', 'likoni', 'changamwe'],
  ['nairobi', 'westlands', 'kilimani', 'karen', 'kasarani', 'embakasi', 'kileleshwa'],
  ['nakuru', 'naivasha'],
  ['thika', 'ruiru', 'kiambu']
];

const DEFAULT_FALLBACK_LAYOUT = {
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

function singularizeWord(w) {
  const s = String(w || '').toLowerCase().trim();
  if (s.length <= 3) return s;
  if (s.endsWith('ies') && s.length > 4) return s.slice(0, -3) + 'y';
  if (s.endsWith('ches') || s.endsWith('shes') || s.endsWith('sses') || s.endsWith('xes')) {
    return s.slice(0, -2);
  }
  if (s.endsWith('s') && !s.endsWith('ss')) return s.slice(0, -1);
  return s;
}

function normalizeKenyaPhone(raw) {
  const cleaned = String(raw || '').replace(/[\s\-().]/g, '');
  let local9 = '';

  if (/^\+254([17]\d{8})$/.test(cleaned)) {
    local9 = cleaned.slice(4);
  } else if (/^254([17]\d{8})$/.test(cleaned)) {
    local9 = cleaned.slice(3);
  } else if (/^0([17]\d{8})$/.test(cleaned)) {
    local9 = cleaned.slice(1);
  } else {
    return null;
  }

  return {
    e164: `+254${local9}`,
    display: `0${local9}`,
    local9
  };
}

function extractPhoneDigits9(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length >= 9) return digits.slice(-9);
  return '';
}

function normalizeNameTokens(name) {
  const stop = new Set(['the', 'and', 'of', 'in', 'at', 'kenya', 'ltd', 'limited', 'co', 'company']);
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length >= 2 && !stop.has(w));
}

function extractMeaningfulNicheTokens(nicheSlug, nicheName) {
  const raw = `${String(nicheSlug || '').replace(/-/g, ' ')} ${String(nicheName || '')}`
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ');
  const tokens = raw
    .split(/\s+/)
    .map(w => w.trim())
    .filter(w => w.length >= 3 && !/^\d+[a-z]?$/.test(w) && !NICHE_STOP_WORDS.has(w))
    .map(singularizeWord)
    .filter(w => w.length >= 3 && !NICHE_STOP_WORDS.has(w));
  return Array.from(new Set(tokens));
}

function detectConceptGroups(nicheSlug, nicheName) {
  const normText = ` ${String(nicheSlug || '').replace(/-/g, ' ')} ${String(nicheName || '')} `
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ');
  const tokens = new Set(extractMeaningfulNicheTokens(nicheSlug, nicheName));
  const rawWords = new Set(normText.trim().split(' ').filter(Boolean));
  const matched = new Set();

  for (const grp of NICHE_CONCEPT_GROUPS) {
    for (const term of grp.terms) {
      const cleanTerm = term.toLowerCase().trim();
      if (cleanTerm.includes(' ')) {
        if (normText.includes(` ${cleanTerm} `)) {
          matched.add(grp.id);
          break;
        }
      } else {
        const sing = singularizeWord(cleanTerm);
        if (rawWords.has(cleanTerm) || tokens.has(sing) || tokens.has(cleanTerm)) {
          matched.add(grp.id);
          break;
        }
      }
    }
  }
  return Array.from(matched);
}

function isHindiLocationName(loc) {
  return /\bhindi\b/i.test(String(loc || ''));
}

function computeLocationMatch(locSlugA, locSlugB) {
  if (!locSlugA || !locSlugB) return 0;
  // Exact town slug ONLY qualifies for auto-match (50 pts)
  if (locSlugA === locSlugB) return 50;
  // Nearby towns are ONLY weak hints (15 pts — NEVER enough to auto-match!)
  for (const grp of LOCATION_GROUPS) {
    if (grp.includes(locSlugA) && grp.includes(locSlugB)) return 15;
  }
  return 0;
}

// Bulletproof niche matcher: fail closed to 0 on any ambiguity or conflict!
function computeNicheMatch(nicheSlugA, nicheNameA, nicheSlugB, nicheNameB) {
  const aSlug = slugify(nicheSlugA || nicheNameA);
  const bSlug = slugify(nicheSlugB || nicheNameB);
  if (!aSlug || !bSlug) return 0;

  // 1. Exact slug match (50 pts)
  if (aSlug === bSlug) return 50;

  // 2. Exact singularized canonical slug match (e.g. "guesthouse" == "guesthouses")
  const aSingSlug = aSlug.split('-').map(singularizeWord).filter(Boolean).join('-');
  const bSingSlug = bSlug.split('-').map(singularizeWord).filter(Boolean).join('-');
  if (aSingSlug && bSingSlug && aSingSlug === bSingSlug) return 50;

  // 3. Exact same meaningful token set (e.g. "grill-restaurant" == "restaurant-grill")
  const aTokens = extractMeaningfulNicheTokens(aSlug, nicheNameA);
  const bTokens = extractMeaningfulNicheTokens(bSlug, nicheNameB);
  if (aTokens.length === 0 || bTokens.length === 0) return 0;

  const aSorted = [...aTokens].sort().join('|');
  const bSorted = [...bTokens].sort().join('|');
  if (aSorted === bSorted) return 45;

  // 4. Concept-group conflict & pure same-concept check
  const aGroups = detectConceptGroups(aSlug, nicheNameA);
  const bGroups = detectConceptGroups(bSlug, nicheNameB);

  if (aGroups.length > 0 && bGroups.length > 0) {
    // Only auto-match if BOTH niches belong to EXACTLY ONE concept group AND it is the SAME group!
    // Multi-concept combos (e.g. "Hotel & Restaurant" vs "Hotel") or different groups (e.g. "Signage" vs "Restaurant") NEVER auto-match!
    const sharedGroups = aGroups.filter(g => bGroups.includes(g));
    if (sharedGroups.length === 0) return 0; // Hard conflict!
    if (aGroups.length === 1 && bGroups.length === 1 && sharedGroups.length === 1) {
      // Extra safety: prevent broad word collisions like "Beauty School" vs "Primary School"
      return 40;
    }
    return 15; // Suggestion hint only (never >= 90 total!)
  }

  // If one side matched a known concept and the other didn't, refuse to auto-match
  if (aGroups.length !== bGroups.length) return 0;

  // 5. Unknown/custom niches: never auto-match on partial word overlap alone!
  const bSet = new Set(bTokens);
  const sharedCount = aTokens.filter(t => bSet.has(t)).length;
  if (sharedCount >= 2) return 20; // Manual hint only (50 + 20 = 70 < 90)
  return 0;
}

module.exports = function createSelfCreationModule({
  functions,
  admin,
  callAI,
  isAdmin,
  applyOwnerUpdateAndAI,
  nicheEngine = null,
  aiBundles = null,
  lifecycleHelpers = null,
  markBuildDirty = null
}) {
  const db = admin.firestore();

  // =========================================================================
  // INTERNAL: DUPLICATE DETECTOR ACROSS DIRECTORIES, BUSINESSES & SUBMISSIONS
  // =========================================================================
  async function findDuplicateMatches({ name, phone, location, excludeSubmissionId = null }) {
    const cleanName = String(name || '').trim();
    const targetSlug = slugify(cleanName);
    const targetTokens = normalizeNameTokens(cleanName);
    const targetLocSlug = slugify(location);
    const targetPhone9 = extractPhoneDigits9(phone);

    const [dirsSnap, bizSnap, subSnap] = await Promise.all([
      db.collection('directories').get(),
      db.collection('businesses').get(),
      db.collection('listingSubmissions').where('status', '==', 'pending').get()
    ]);

    const matches = [];

    const checkNameMatch = (candName) => {
      const candSlug = slugify(candName);
      if (!candSlug || !targetSlug) return false;
      if (candSlug === targetSlug) return true;
      if (targetTokens.length >= 2) {
        const candTokens = new Set(normalizeNameTokens(candName));
        const shared = targetTokens.filter(t => candTokens.has(t));
        if (shared.length >= 2 && shared.length >= Math.ceil(targetTokens.length * 0.75)) {
          return true;
        }
      }
      return false;
    };

    dirsSnap.forEach(doc => {
      const d = doc.data();
      const dirSlug = d.directory || doc.id;
      const dirLocSlug = slugify(d.locationDisplay || d.location || '');
      const locScore = computeLocationMatch(targetLocSlug, dirLocSlug);
      const listings = Array.isArray(d.listings) ? d.listings : [];

      for (const l of listings) {
        if (!l || !l.name) continue;
        const phone9 = extractPhoneDigits9(l.phone || l.phoneDisplay);
        const wa9 = extractPhoneDigits9(l.whatsapp);
        const phoneMatch = Boolean(targetPhone9 && (phone9 === targetPhone9 || wa9 === targetPhone9));
        const nameAndLocMatch = locScore > 0 && checkNameMatch(l.name);

        if (phoneMatch || nameAndLocMatch) {
          matches.push({
            sourceType: 'directory_listing',
            directoryId: doc.id,
            directorySlug: dirSlug,
            listingId: l.id || l.slug,
            listingSlug: l.slug || '',
            businessId: null,
            claimDirectoryId: doc.id,
            claimListingId: l.id || l.slug,
            name: l.name,
            location: d.locationDisplay || d.location || '',
            nicheDisplay: d.nicheDisplay || d.nicheSlug || '',
            phoneDisplay: l.phoneDisplay || l.phone || '',
            url: `https://kedirectory.co.ke/${dirSlug}/${l.slug}/`,
            isClaimed: Boolean(l.ownerUid || l.verified === true),
            matchReason: phoneMatch ? 'Matching phone number' : 'Matching business name & town'
          });
        }
      }
    });

    bizSnap.forEach(doc => {
      const b = doc.data();
      if (!b || !b.name) return;
      const bizLocSlug = slugify(b.locationDisplay || b.location || '');
      const locScore = computeLocationMatch(targetLocSlug, bizLocSlug);
      const phone9 = extractPhoneDigits9(b.phone || b.phoneDisplay);
      const wa9 = extractPhoneDigits9(b.whatsapp);
      const phoneMatch = Boolean(targetPhone9 && (phone9 === targetPhone9 || wa9 === targetPhone9));
      const nameAndLocMatch = locScore > 0 && checkNameMatch(b.name);

      if (phoneMatch || nameAndLocMatch) {
        const isNicheLoc = b.routeType === 'niche_location' && b.routeDirectory;
        const pageUrl = isNicheLoc
          ? `https://kedirectory.co.ke/${b.routeDirectory}/${b.slug || doc.id}/`
          : `https://kedirectory.co.ke/business/${b.slug || doc.id}/`;
        matches.push({
          sourceType: 'business',
          directoryId: null,
          listingId: null,
          businessId: doc.id,
          claimDirectoryId: '__business__',
          claimListingId: doc.id,
          name: b.name,
          location: b.locationDisplay || b.location || '',
          nicheDisplay: b.nicheDisplay || b.category || '',
          phoneDisplay: b.phoneDisplay || b.phone || '',
          url: pageUrl,
          isClaimed: Boolean(b.ownerUid || b.verified === true),
          matchReason: phoneMatch ? 'Matching phone number' : 'Matching business name & town'
        });
      }
    });

    subSnap.forEach(doc => {
      if (excludeSubmissionId && doc.id === excludeSubmissionId) return;
      const s = doc.data();
      const subLocSlug = slugify(s.location || '');
      const locScore = computeLocationMatch(targetLocSlug, subLocSlug);
      const phone9 = extractPhoneDigits9(s.phone || s.phoneDisplay);
      const wa9 = extractPhoneDigits9(s.whatsapp);
      const phoneMatch = Boolean(targetPhone9 && (phone9 === targetPhone9 || wa9 === targetPhone9));
      const nameAndLocMatch = locScore > 0 && checkNameMatch(s.name);

      if (phoneMatch || nameAndLocMatch) {
        matches.push({
          sourceType: 'pending_submission',
          submissionId: doc.id,
          name: s.name,
          location: s.location || '',
          nicheDisplay: s.nicheDisplay || '',
          phoneDisplay: s.phoneDisplay || s.phone || '',
          url: '',
          isClaimed: true,
          matchReason: phoneMatch ? 'Pending submission with same phone' : 'Pending submission with same name & town'
        });
      }
    });

    return matches.slice(0, 10);
  }

  // =========================================================================
  // INTERNAL: URL COLLISION GUARD ACROSS BOTH DIRECTORIES & BUSINESSES
  // =========================================================================
  async function inspectUrlAvailability({ routeDirectory, businessSlug, excludeBusinessDocId = null }) {
    const cleanDir = slugify(routeDirectory) || 'local-business';
    const cleanSlug = slugify(businessSlug) || 'business';

    const [dirsSnap, bizSnap] = await Promise.all([
      db.collection('directories').get(),
      db.collection('businesses').get()
    ]);

    const takenSlugsInRoute = new Set();
    const takenBusinessDocIds = new Set();

    dirsSnap.forEach(doc => {
      const d = doc.data();
      const dirKey = slugify(d.directory || doc.id);
      if (dirKey === cleanDir) {
        const listings = Array.isArray(d.listings) ? d.listings : [];
        listings.forEach(l => {
          if (l && l.slug) takenSlugsInRoute.add(slugify(l.slug));
        });
      }
    });

    bizSnap.forEach(doc => {
      if (excludeBusinessDocId && doc.id === excludeBusinessDocId) return;
      takenBusinessDocIds.add(doc.id);
      const b = doc.data();
      if (b.routeType === 'niche_location' && slugify(b.routeDirectory) === cleanDir) {
        takenSlugsInRoute.add(slugify(b.slug || doc.id));
      }
    });

    const hasExactConflict = takenSlugsInRoute.has(cleanSlug);
    let candidateSlug = cleanSlug;
    let counter = 2;
    while (takenSlugsInRoute.has(candidateSlug) || takenBusinessDocIds.has(`${cleanDir}__${candidateSlug}`)) {
      candidateSlug = `${cleanSlug}-${counter}`;
      counter += 1;
    }

    return {
      routeDirectory: cleanDir,
      requestedSlug: cleanSlug,
      uniqueSlug: candidateSlug,
      uniqueDocId: `${cleanDir}__${candidateSlug}`,
      hasExactConflict
    };
  }

  // =========================================================================
  // INTERNAL: BULLETPROOF BRAIN MATCHER (Directories + Overview + NicheFields)
  // =========================================================================
  async function runBrainMatcher({ name, nicheSlug, nicheDisplay, location, county }) {
    const cleanNicheSlug = slugify(nicheSlug || nicheDisplay) || 'business';
    const cleanLocSlug = slugify(location) || 'kenya';
    const proposedRouteDir = slugify(`${cleanNicheSlug}-${cleanLocSlug}`) || 'business-kenya';
    const proposedBizSlug = slugify(name) || 'business';

    const [dirsSnap, nicheDoc, overviewDoc, urlCheck] = await Promise.all([
      db.collection('directories').get(),
      db.collection('nicheFields').doc(cleanNicheSlug).get(),
      db.collection('system').doc('directory_overview').get(),
      inspectUrlAvailability({ routeDirectory: proposedRouteDir, businessSlug: proposedBizSlug })
    ]);

    const candidates = [];

    dirsSnap.forEach(doc => {
      const d = doc.data();
      const dirLoc = d.locationDisplay || d.location || '';
      const dirLocSlug = slugify(dirLoc);
      const locScore = computeLocationMatch(cleanLocSlug, dirLocSlug);

      // Must be exact town OR same nearby region (hint only)
      if (locScore <= 0) return;

      const dirNicheSlug = String(d.nicheSlug || slugify(d.nicheDisplay || d.niche || '')).trim();
      const dirNicheName = String(d.nicheDisplay || d.niche || '').trim();
      const nicheScore = computeNicheMatch(cleanNicheSlug, nicheDisplay, dirNicheSlug, dirNicheName);

      // Refuse unrelated niches completely
      if (nicheScore <= 0) return;

      const totalScore = locScore + nicheScore;
      const isPublished = d.status === 'published';
      const reasonParts = [];
      reasonParts.push(locScore === 50 ? 'Exact town match' : 'Nearby town (manual only)');
      reasonParts.push(
        nicheScore === 50 ? 'Exact niche match'
          : nicheScore === 45 ? 'Identical niche words'
            : nicheScore === 40 ? 'Exact synonym match'
              : 'Partial niche hint (manual only)'
      );
      if (!isPublished) reasonParts.push('Draft directory (manual only)');

      candidates.push({
        directoryId: doc.id,
        directory: d.directory || doc.id,
        nicheSlug: dirNicheSlug,
        nicheDisplay: dirNicheName || dirNicheSlug,
        locationDisplay: dirLoc,
        status: d.status || 'draft',
        listingCount: Array.isArray(d.listings) ? d.listings.length : 0,
        matchScore: totalScore,
        locScore,
        nicheScore,
        eligibleForAutoMatch: Boolean(isPublished && locScore === 50 && nicheScore >= 40 && totalScore >= STRICT_AUTO_MATCH_THRESHOLD),
        matchReason: reasonParts.join(' + ')
      });
    });

    candidates.sort((a, b) =>
      Number(b.eligibleForAutoMatch) - Number(a.eligibleForAutoMatch) ||
      b.matchScore - a.matchScore ||
      b.listingCount - a.listingCount
    );

    const topMatches = candidates.slice(0, 3);
    const bestDirectory = topMatches[0] || null;
    const strongMatch = Boolean(bestDirectory && bestDirectory.eligibleForAutoMatch === true);

    const overviewData = overviewDoc.exists ? overviewDoc.data() : null;
    const overviewLocationsCount = Array.isArray(overviewData?.locations) ? overviewData.locations.length : 0;

    return {
      recommendedAction: strongMatch ? 'existing_directory' : 'standalone',
      bestDirectory,
      matchedDirectories: topMatches,
      nicheExists: nicheDoc.exists,
      nicheSlug: cleanNicheSlug,
      nicheDisplay: nicheDisplay || toTitleCase(cleanNicheSlug.replace(/-/g, ' ')),
      locationSlug: cleanLocSlug,
      county: county || (isHindiLocationName(location) ? 'Lamu County' : ''),
      proposedRouteDirectory: urlCheck.routeDirectory,
      proposedBusinessSlug: urlCheck.uniqueSlug,
      proposedStandaloneUrl: `/${urlCheck.routeDirectory}/${urlCheck.uniqueSlug}/`,
      urlConflictDetected: urlCheck.hasExactConflict,
      overviewLocationsCount,
      analyzedAt: new Date().toISOString()
    };
  }
// =========================================================================
  // INTERNAL: AUTO-GENERATE NICHE FIELDS + LAYOUT + GALLERY CATEGORIES
  // =========================================================================
  async function ensureNicheFieldsExist(nicheSlug, nicheDisplay) {
    if (nicheEngine && typeof nicheEngine.ensureNicheSafe === 'function') {
      const ensured = await nicheEngine.ensureNicheSafe({
        nicheSlug,
        nicheName: nicheDisplay
      });
      return ensured;
    }

    const cleanSlug = slugify(nicheSlug || nicheDisplay);
    const displayName = String(nicheDisplay || toTitleCase(cleanSlug.replace(/-/g, ' '))).trim();
    if (!cleanSlug) return;

    const nicheRef = db.collection('nicheFields').doc(cleanSlug);
    const snap = await nicheRef.get();
    const existing = snap.exists ? snap.data() : {};

    const updates = {
      nicheSlug: cleanSlug,
      nicheName: existing.nicheName || displayName
    };
    let changed = !snap.exists;

    let fields = Array.isArray(existing.fields) && existing.fields.length > 0 ? existing.fields : null;
    if (!fields) {
      changed = true;
      const fieldsPrompt = `You are an expert directory content strategist for Kenyan businesses. Generate a list of 6-8 essential fields that should be collected for a "${displayName}" business. For each field, specify: fieldName (camelCase), label (human-readable), inputType (text, number, dropdown, or checkbox-group), required (true/false), and options (array of strings for dropdown or checkbox-group, empty for text/number).\n\nCRITICAL RULES:\n1. NEVER include location, county, town, or address fields.\n2. NEVER use "toggle" input type.\n3. NEVER include "Other" as a dropdown option.\n4. Do NOT create negative questions. Create a positive checkbox-group instead.\n5. NEVER include Price fields.\n6. NEVER include basic business contact fields like Name, Description, Phone, Email, Website, or Social Links.\n\nReturn ONLY valid JSON:\n[{"fieldName":"example","label":"Example Label","inputType":"text","required":true,"options":[]}]`;
      try {
        const text = await callAI(fieldsPrompt, true);
        const match = text.match(/\[[\s\S]*\]/);
        if (match) {
          const parsed = JSON.parse(match[0]);
          if (Array.isArray(parsed) && parsed.length > 0) {
            fields = parsed.slice(0, 10).map(f => ({ ...f, nicheSpecificKey: f.nicheSpecificKey || f.fieldName }));
          }
        }
      } catch (err) {
        console.warn('Auto niche fields AI fallback:', err.message);
      }
      if (!fields) {
        fields = [
          { fieldName: 'servicesOffered', nicheSpecificKey: 'servicesOffered', label: 'Key Services / Offerings', inputType: 'text', required: false, options: [] },
          { fieldName: 'paymentMethods', nicheSpecificKey: 'paymentMethods', label: 'Accepted Payments', inputType: 'checkbox-group', required: false, options: ['M-Pesa', 'Cash', 'Bank Transfer', 'Card'] },
          { fieldName: 'highlights', nicheSpecificKey: 'highlights', label: 'Highlights & Facilities', inputType: 'checkbox-group', required: false, options: ['Walk-ins Welcome', 'Appointments Available', 'Parking Available', 'Wi-Fi'] }
        ];
      }
      updates.fields = fields;
    }

    if (!existing.layout || !Array.isArray(existing.layout.listingPage)) {
      changed = true;
      let layout = null;
      const layoutPrompt = `You are a Master UI/UX Architect. Generate a strict JSON layout for a "${displayName}" directory.\nFIELDS:\n${JSON.stringify(fields, null, 2)}\nGenerate JSON with "directoryCard" (max 5 keys, include thumbnail, name, priceCategory) and "listingPage" (array of sections: hero, primary_actions, photos, decision_facts, details_table, location, deep_content).\nPopulate each section's "fields" array with exact "fieldName" strings from FIELDS.\nOutput ONLY valid JSON: {"directoryCard": ["thumbnail", "name", "priceCategory"], "listingPage": [{"section": "hero", "fields": []}]}`;
      try {
        const lText = await callAI(layoutPrompt, true);
        const lMatch = lText.match(/\{[\s\S]*\}/);
        if (lMatch) {
          const parsedLayout = JSON.parse(lMatch[0]);
          if (parsedLayout && Array.isArray(parsedLayout.listingPage)) {
            layout = parsedLayout;
          }
        }
      } catch (err) {
        console.warn('Auto niche layout AI fallback:', err.message);
      }
      if (!layout) {
        layout = {
          ...DEFAULT_FALLBACK_LAYOUT,
          listingPage: DEFAULT_FALLBACK_LAYOUT.listingPage.map(s =>
            s.section === 'details_table' ? { section: 'details_table', fields: fields.map(f => f.fieldName) } : s
          )
        };
      }
      updates.layout = layout;
    }

    if (!Array.isArray(existing.galleryCategories) || existing.galleryCategories.length === 0) {
      changed = true;
      let galleryCats = ['Products & Services', 'Interior & Facilities', 'Exterior & Location', 'Highlights'];
      try {
        const gPrompt = `Generate 4 to 6 clean, standard photo gallery category names for a "${displayName}" business in Kenya. Short labels (1 to 4 words). Return ONLY valid JSON array of strings: ["Category 1", "Category 2"]`;
        const gText = await callAI(gPrompt, true);
        const gMatch = gText.match(/\[[\s\S]*\]/);
        if (gMatch) {
          const parsedG = JSON.parse(gMatch[0]);
          if (Array.isArray(parsedG) && parsedG.length > 0) {
            galleryCats = parsedG.map(c => String(c).trim()).filter(Boolean).slice(0, 6);
          }
        }
      } catch (err) {
        console.warn('Auto galleryCategories fallback:', err.message);
      }
      updates.galleryCategories = galleryCats;
    }

    if (changed) {
      updates.updatedAt = new Date().toISOString();
      if (!snap.exists) updates.createdAt = updates.updatedAt;
      await nicheRef.set(updates, { merge: true });
    }
  }

  // =========================================================================
  // 1. PUBLIC/AUTH: CHECK DUPLICATE BEFORE SUBMISSION
  // =========================================================================
  const checkBusinessDuplicate = functions.runWith({ timeoutSeconds: 60 }).https.onCall(async (data, context) => {
    if (!context.auth) {
      throw new functions.https.HttpsError('unauthenticated', 'Please sign in first.');
    }

    const name = String(data?.name || '').trim().slice(0, 140);
    const phone = String(data?.phone || '').trim().slice(0, 40);
    const location = String(data?.location || '').trim().slice(0, 80);

    if (!name && !phone) {
      return { hasDuplicate: false, matches: [] };
    }

    const matches = await findDuplicateMatches({ name, phone, location });
    return {
      hasDuplicate: matches.length > 0,
      matches
    };
  });

  // =========================================================================
  // 2. OWNER: SUBMIT NEW BUSINESS LISTING (RATE-LIMITED + BRAIN MATCHER)
  // =========================================================================
  const submitNewBusinessListing = functions.runWith({ timeoutSeconds: 120 }).https.onCall(async (data, context) => {
    if (!context.auth) {
      throw new functions.https.HttpsError('unauthenticated', 'Please sign in to submit your business.');
    }

    const uid = context.auth.uid;
    const ownerEmail = (context.auth.token && context.auth.token.email) ? String(context.auth.token.email) : '';
    const src = data && typeof data === 'object' ? data : {};

    const name = String(src.name || '').trim().slice(0, 140);
    const rawNicheSlug = String(src.nicheSlug || '').trim().slice(0, 100);
    const rawNicheName = String(src.nicheName || src.customNiche || '').trim().slice(0, 100);
    const isCustomNiche = Boolean(src.isCustomNiche || !rawNicheSlug || rawNicheSlug === '__other__');

    const rawLocation = String(src.location || '').trim().slice(0, 80);
    let county = String(src.county || '').trim().slice(0, 80);
    if (isHindiLocationName(rawLocation)) {
      county = 'Lamu County';
    }

    const phoneObj = normalizeKenyaPhone(src.phone);
    const whatsappInput = String(src.whatsapp || '').trim();
    const whatsappObj = whatsappInput ? normalizeKenyaPhone(whatsappInput) : phoneObj;

    const summary = String(src.summary || '').trim().slice(0, 1200);
    const directions = String(src.directions || '').trim().slice(0, 1200);
    const hours = String(src.hours || '').trim().slice(0, 600);

    if (name.length < 2) {
      throw new functions.https.HttpsError('invalid-argument', 'Please enter your business name (at least 2 characters).');
    }
    if (!rawLocation || rawLocation.length < 2) {
      throw new functions.https.HttpsError('invalid-argument', 'Please enter your town or location.');
    }
    if (!phoneObj) {
      throw new functions.https.HttpsError('invalid-argument', 'Please enter a valid Kenyan phone number (e.g. 0712 345 678 or 0110 345 678).');
    }
    if (summary.length < 15) {
      throw new functions.https.HttpsError('invalid-argument', 'Please enter a short summary of your business (at least 15 characters).');
    }

    let nicheSlug = '';
    let nicheDisplay = '';
    if (isCustomNiche) {
      if (rawNicheName.length < 2) {
        throw new functions.https.HttpsError('invalid-argument', 'Please specify your business category / niche.');
      }
      nicheSlug = slugify(rawNicheName);
      nicheDisplay = toTitleCase(rawNicheName);
    } else {
      nicheSlug = slugify(rawNicheSlug);
      const nfSnap = await db.collection('nicheFields').doc(nicheSlug).get();
      nicheDisplay = nfSnap.exists && nfSnap.data()?.nicheName
        ? String(nfSnap.data().nicheName).trim()
        : (rawNicheName || toTitleCase(nicheSlug.replace(/-/g, ' ')));
    }

    if (!nicheSlug) {
      throw new functions.https.HttpsError('invalid-argument', 'Invalid business category.');
    }

    const locationDisplay = toTitleCase(rawLocation);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    const pendingSnap = await db.collection('listingSubmissions')
      .where('ownerUid', '==', uid)
      .where('status', '==', 'pending')
      .get();

    if (pendingSnap.size >= MAX_PENDING_PER_OWNER && !isAdmin(context)) {
      throw new functions.https.HttpsError(
        'resource-exhausted',
        `You already have ${pendingSnap.size} pending business submissions under review. Please wait for approval before adding another.`
      );
    }

    if (!isAdmin(context)) {
      const limitRef = db.collection('submissionRateLimits').doc(uid);
      const rateCheck = await db.runTransaction(async (t) => {
        const snap = await t.get(limitRef);
        const d = snap.exists ? snap.data() : null;
        if (d && Number.isFinite(d.lastSubmittedAtMs) && (nowMs - d.lastSubmittedAtMs) < SUBMISSION_COOLDOWN_MS) {
          return { ok: false, reason: 'Please wait 1 minute before submitting another business.' };
        }
        if (!d || !Number.isFinite(d.windowStartMs) || (nowMs - d.windowStartMs) > SUBMISSION_WINDOW_MS) {
          t.set(limitRef, { windowStartMs: nowMs, count: 1, lastSubmittedAtMs: nowMs, updatedAt: nowIso });
          return { ok: true };
        }
        const nextCount = Number(d.count || 0) + 1;
        if (nextCount > SUBMISSION_MAX_PER_WINDOW) {
          return { ok: false, reason: 'Daily submission limit reached. Please contact support if you need to add more businesses.' };
        }
        t.update(limitRef, { count: nextCount, lastSubmittedAtMs: nowMs, updatedAt: nowIso });
        return { ok: true };
      });

      if (!rateCheck.ok) {
        throw new functions.https.HttpsError('resource-exhausted', rateCheck.reason);
      }
    }

    const [duplicateWarnings, brainMatch] = await Promise.all([
      findDuplicateMatches({ name, phone: phoneObj.display, location: locationDisplay }),
      runBrainMatcher({
        name,
        nicheSlug,
        nicheDisplay,
        location: locationDisplay,
        county
      })
    ]);

    const submissionDoc = {
      name,
      nicheSlug,
      nicheDisplay,
      isCustomNiche,
      location: locationDisplay,
      locationSlug: slugify(locationDisplay),
      county,
      phone: phoneObj.e164,
      phoneDisplay: phoneObj.display,
      whatsapp: whatsappObj ? whatsappObj.e164.replace('+', '') : phoneObj.e164.replace('+', ''),
      summary,
      directions,
      hours,
      ownerUid: uid,
      ownerEmail,
      status: 'pending',
      brainMatch,
      duplicateWarnings,
      createdAt: nowIso,
      updatedAt: nowIso,
      approvedAt: null,
      approvedBy: null,
      approvedMode: null,
      approvedTarget: null,
      rejectedAt: null,
      rejectedBy: null,
      rejectionReason: null
    };

    const created = await db.collection('listingSubmissions').add(submissionDoc);

    return {
      success: true,
      submissionId: created.id,
      brainMatch,
      duplicateWarnings,
      message: 'Your business has been submitted for review! Once approved, you can upload photos, add your story, and enable online bookings.'
    };
  });

  // =========================================================================
  // 3. ADMIN: GET LISTING SUBMISSIONS + EXISTING DIRECTORIES
  // =========================================================================
  const adminGetListingSubmissions = functions.runWith({ timeoutSeconds: 60 }).https.onCall(async (data, context) => {
    if (!isAdmin(context)) {
      throw new functions.https.HttpsError('permission-denied', 'Admin access required.');
    }

    const [subsSnap, dirsSnap] = await Promise.all([
      db.collection('listingSubmissions').orderBy('createdAt', 'desc').limit(100).get(),
      db.collection('directories').get()
    ]);

    const submissions = [];
    subsSnap.forEach(doc => submissions.push({ id: doc.id, ...doc.data() }));

    const directories = [];
    dirsSnap.forEach(doc => {
      const d = doc.data();
      directories.push({
        id: doc.id,
        directory: d.directory || doc.id,
        nicheSlug: d.nicheSlug || '',
        nicheDisplay: d.nicheDisplay || d.niche || '',
        locationDisplay: d.locationDisplay || d.location || '',
        status: d.status || 'draft',
        listingCount: Array.isArray(d.listings) ? d.listings.length : 0
      });
    });

    directories.sort((a, b) => a.directory.localeCompare(b.directory));

    return { success: true, submissions, directories };
  });

  // =========================================================================
  // 4. ADMIN: APPROVE SUBMISSION (VALIDATED NICHE + 3-IN-1 BUNDLE + NOTIFICATIONS)
  // =========================================================================
  const adminApproveListingSubmission = functions.runWith({ timeoutSeconds: 300 }).https.onCall(async (data, context) => {
    if (!isAdmin(context)) {
      throw new functions.https.HttpsError('permission-denied', 'Admin access required.');
    }

    const {
      submissionId,
      mode,
      targetDirectoryId,
      customRouteDirectory,
      customBusinessSlug,
      annualPriceKES = DEFAULT_ANNUAL_PRICE_KES,
      allowDuplicatePhone = false
    } = data || {};

    if (!submissionId || !['existing_directory', 'standalone'].includes(mode)) {
      throw new functions.https.HttpsError('invalid-argument', 'submissionId and mode (existing_directory|standalone) are required.');
    }

    const subRef = db.collection('listingSubmissions').doc(submissionId);
    const subDoc = await subRef.get();
    if (!subDoc.exists) {
      throw new functions.https.HttpsError('not-found', 'Submission not found.');
    }

    const sub = subDoc.data();
    if (sub.status !== 'pending') {
      throw new functions.https.HttpsError('failed-precondition', `This submission is already ${sub.status}.`);
    }

    if (!allowDuplicatePhone) {
      const dupes = await findDuplicateMatches({
        name: sub.name,
        phone: sub.phoneDisplay || sub.phone,
        location: sub.location,
        excludeSubmissionId: submissionId
      });
      const phoneDupe = dupes.find(m => m.matchReason.toLowerCase().includes('phone'));
      if (phoneDupe) {
        throw new functions.https.HttpsError(
          'already-exists',
          `Duplicate phone match found: "${phoneDupe.name}" (${phoneDupe.location}) already exists at ${phoneDupe.url}. Verify before approving or pass allowDuplicatePhone.`
        );
      }
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const trialEnd = new Date(now.getTime() + TRIAL_DAYS * 24 * 60 * 60 * 1000);
    const resetAt = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const approver = (context.auth.token && context.auth.token.email) ? context.auth.token.email : context.auth.uid;
    const priceNum = Number(annualPriceKES) > 0 ? Math.round(Number(annualPriceKES)) : DEFAULT_ANNUAL_PRICE_KES;

    const notifyOwnerFailure = async (targetType, targetId, errMsg) => {
      if (lifecycleHelpers && sub.ownerUid) {
        await lifecycleHelpers.createOwnerNotification({
          ownerUid: sub.ownerUid,
          type: 'page_creation_failed',
          targetType,
          targetId,
          message: `We hit a temporary issue while preparing "${sub.name}". Our team has been alerted.`,
          errorDetail: errMsg
        }).catch(() => {});
        await lifecycleHelpers.createAdminNotification({
          type: 'creation_failed',
          title: `Submission Approval AI Failed: ${sub.name}`,
          message: errMsg,
          targetType,
          targetId,
          targetName: sub.name,
          actionTab: 'claims'
        }).catch(() => {});
      }
    };

    async function generateInitialContent(bizContext, nicheDisplay, locationDisplay) {
      if (aiBundles && typeof aiBundles.generateListingContentBundle === 'function') {
        const bundle = await aiBundles.generateListingContentBundle({
          listingData: bizContext,
          nicheDisplay,
          locationDisplay
        });
        return {
          summary: bundle.summary,
          faqs: bundle.faqs,
          blog: bundle.blog,
          functionsRun: ['generateListingContentBundle']
        };
      }
      const res = await applyOwnerUpdateAndAI(
        { name: '', summary: '', directions: '', hours: '', nicheSpecific: {} },
        bizContext,
        { nicheDisplay, locationDisplay },
        now
      );
      return {
        summary: res.updatedListing.summary || bizContext.summary || '',
        faqs: Array.isArray(res.updatedListing.faqs) ? res.updatedListing.faqs : [],
        blog: res.updatedListing.blog || null,
        functionsRun: res.functionsRun || []
      };
    }

    // -----------------------------------------------------------------------
    // OPTION A: ADD INTO EXISTING DIRECTORY
    // -----------------------------------------------------------------------
    if (mode === 'existing_directory') {
      if (!targetDirectoryId) {
        throw new functions.https.HttpsError('invalid-argument', 'targetDirectoryId is required for existing_directory mode.');
      }

      const dirRef = db.collection('directories').doc(targetDirectoryId);
      const dirDoc = await dirRef.get();
      if (!dirDoc.exists) {
        throw new functions.https.HttpsError('not-found', 'Target directory not found.');
      }

      const dirData = dirDoc.data();
      try {
        await ensureNicheFieldsExist(dirData.nicheSlug || sub.nicheSlug, dirData.nicheDisplay || sub.nicheDisplay);
      } catch (valErr) {
        await notifyOwnerFailure('listingSubmission', submissionId, valErr.message);
        throw new functions.https.HttpsError('failed-precondition', valErr.message);
      }

      const dirSlug = dirData.directory || dirDoc.id;
      const requestedSlug = slugify(customBusinessSlug || sub.name) || 'business';
      const urlCheck = await inspectUrlAvailability({ routeDirectory: dirSlug, businessSlug: requestedSlug });
      const finalSlug = urlCheck.uniqueSlug;

      const listings = Array.isArray(dirData.listings) ? [...dirData.listings] : [];
      const existingIds = new Set(listings.map(l => String(l.id || '')));
      let listingId = finalSlug;
      if (existingIds.has(listingId)) {
        listingId = `${finalSlug}-${Date.now().toString(36).slice(-4)}`;
      }

      const maxPos = listings.reduce((max, l) => {
        const p = Number(l.directoryPosition);
        return Number.isFinite(p) && p < 900 && p > max ? p : max;
      }, 0);

      let aiOut;
      try {
        aiOut = await generateInitialContent(
          {
            name: sub.name,
            summary: sub.summary,
            directions: sub.directions,
            hours: sub.hours,
            phone: sub.phone,
            phoneDisplay: sub.phoneDisplay,
            whatsapp: sub.whatsapp
          },
          dirData.nicheDisplay || sub.nicheDisplay,
          dirData.locationDisplay || sub.location
        );
      } catch (aiErr) {
        await notifyOwnerFailure('listingSubmission', submissionId, aiErr.message);
        throw new functions.https.HttpsError('internal', `AI generation failed: ${aiErr.message}`);
      }

      const finalListing = {
        id: listingId,
        slug: finalSlug,
        name: sub.name,
        phone: sub.phone || '',
        phoneDisplay: sub.phoneDisplay || sub.phone || '',
        whatsapp: sub.whatsapp || '',
        email: '',
        website: '',
        summary: aiOut.summary || sub.summary || '',
        directions: sub.directions || '',
        hours: sub.hours || '',
        socialLinks: { facebook: '', instagram: '', twitter: '' },
        nicheSpecific: {},
        gallery: [],
        thumbnail: '',
        thumbnailAlt: '',
        thumbnailStatus: '',
        faqs: aiOut.faqs,
        blog: aiOut.blog,
        directoryPosition: maxPos + 1,
        annualPriceKES: priceNum,
        bookingsEnabled: false,
        verified: true,
        ownerUid: sub.ownerUid,
        ownerEmail: sub.ownerEmail || '',
        trialStartedAt: nowIso,
        trialEndsAt: trialEnd.toISOString(),
        actionsLocked: null,
        aiUpdateCount: 0,
        aiUpdateResetAt: resetAt.toISOString(),
        lastAiUpdateAt: nowIso,
        source: 'self_created',
        submissionId,
        createdAt: nowIso,
        lastEditedAt: nowIso
      };

      listings.push(finalListing);
      await dirRef.update({
        listings,
        lastModified: nowIso,
        lastEditedAt: nowIso
      });

      const approvedTarget = {
        mode: 'existing_directory',
        directoryId: dirDoc.id,
        directorySlug: dirSlug,
        listingId: finalListing.id,
        slug: finalListing.slug,
        url: `/${dirSlug}/${finalListing.slug}/`
      };

      await subRef.update({
        status: 'approved',
        approvedMode: 'existing_directory',
        approvedTarget,
        approvedAt: nowIso,
        approvedBy: approver,
        updatedAt: nowIso
      });

      if (typeof markBuildDirty === 'function') {
        await markBuildDirty(`Approved submission ${approvedTarget.url}`);
      }

      return {
        success: true,
        mode: 'existing_directory',
        approvedTarget,
        urlConflictAutoSuffixed: urlCheck.hasExactConflict,
        aiFunctionsRun: aiOut.functionsRun
      };
    }

    // -----------------------------------------------------------------------
    // OPTION B: KEEP AS STANDALONE NICHE_LOCATION PAGE
    // -----------------------------------------------------------------------
    const cleanNicheSlug = slugify(sub.nicheSlug || sub.nicheDisplay) || 'business';
    const cleanLocSlug = slugify(sub.locationSlug || sub.location) || 'kenya';
    const routeDirectory = slugify(customRouteDirectory || `${cleanNicheSlug}-${cleanLocSlug}`) || `${cleanNicheSlug}-${cleanLocSlug}`;
    const requestedSlug = slugify(customBusinessSlug || sub.name) || 'business';

    const urlCheck = await inspectUrlAvailability({
      routeDirectory,
      businessSlug: requestedSlug
    });

    let resolvedNicheSlug = cleanNicheSlug;
    let resolvedNicheDisplay = sub.nicheDisplay;
    try {
      const ensured = await ensureNicheFieldsExist(cleanNicheSlug, sub.nicheDisplay);
      if (ensured && ensured.nicheSlug) {
        resolvedNicheSlug = ensured.nicheSlug;
        resolvedNicheDisplay = ensured.nicheName || resolvedNicheDisplay;
      }
    } catch (valErr) {
      await notifyOwnerFailure('listingSubmission', submissionId, valErr.message);
      throw new functions.https.HttpsError('failed-precondition', valErr.message);
    }

    let aiOut;
    try {
      aiOut = await generateInitialContent(
        {
          name: sub.name,
          summary: sub.summary,
          directions: sub.directions,
          hours: sub.hours,
          phone: sub.phone,
          phoneDisplay: sub.phoneDisplay,
          whatsapp: sub.whatsapp
        },
        resolvedNicheDisplay,
        sub.location
      );
    } catch (aiErr) {
      await notifyOwnerFailure('listingSubmission', submissionId, aiErr.message);
      throw new functions.https.HttpsError('internal', `AI generation failed: ${aiErr.message}`);
    }

    const generatedSummary = aiOut.summary || sub.summary || '';
    const bizDocData = {
      id: urlCheck.uniqueDocId,
      slug: urlCheck.uniqueSlug,
      routeType: 'niche_location',
      routeDirectory: urlCheck.routeDirectory,
      name: sub.name,
      category: resolvedNicheDisplay,
      nicheSlug: resolvedNicheSlug,
      nicheDisplay: resolvedNicheDisplay,
      location: sub.location,
      locationDisplay: sub.location,
      locationSlug: cleanLocSlug,
      county: sub.county || (isHindiLocationName(sub.location) ? 'Lamu County' : ''),
      phone: sub.phone || '',
      phoneDisplay: sub.phoneDisplay || sub.phone || '',
      whatsapp: sub.whatsapp || '',
      email: '',
      website: '',
      tagline: generatedSummary.slice(0, 160),
      summary: generatedSummary,
      description: generatedSummary,
      directions: sub.directions || '',
      hours: sub.hours || '',
      openingHours: sub.hours || '',
      coordinates: null,
      socialLinks: { facebook: '', instagram: '', twitter: '' },
      nicheSpecific: {},
      services: [],
      gallery: [],
      thumbnail: '',
      thumbnailAlt: '',
      thumbnailStatus: '',
      heroImage: '',
      heroImageAlt: '',
      faqs: aiOut.faqs,
      blog: aiOut.blog,
      ownerStory: '',
      status: 'published',
      verified: true,
      bookingsEnabled: false,
      ownerUid: sub.ownerUid,
      ownerEmail: sub.ownerEmail || '',
      trialStartedAt: nowIso,
      trialEndsAt: trialEnd.toISOString(),
      actionsLocked: null,
      aiUpdateCount: 0,
      aiUpdateResetAt: resetAt.toISOString(),
      lastAiUpdateAt: nowIso,
      annualPriceKES: priceNum,
      directoryPosition: 100,
      source: 'self_created',
      submissionId,
      createdAt: nowIso,
      lastEditedAt: nowIso
    };

    await db.collection('businesses').doc(urlCheck.uniqueDocId).set(bizDocData);

    const approvedTarget = {
      mode: 'standalone',
      businessId: urlCheck.uniqueDocId,
      routeDirectory: urlCheck.routeDirectory,
      slug: urlCheck.uniqueSlug,
      url: `/${urlCheck.routeDirectory}/${urlCheck.uniqueSlug}/`
    };

    await subRef.update({
      status: 'approved',
      approvedMode: 'standalone',
      approvedTarget,
      approvedAt: nowIso,
      approvedBy: approver,
      updatedAt: nowIso
    });

    if (typeof markBuildDirty === 'function') {
      await markBuildDirty(`Approved standalone submission ${approvedTarget.url}`);
    }

    return {
      success: true,
      mode: 'standalone',
      approvedTarget,
      urlConflictAutoSuffixed: urlCheck.hasExactConflict,
      aiFunctionsRun: aiOut.functionsRun
    };
  });

  // =========================================================================
  // 5. ADMIN: REJECT LISTING SUBMISSION
  // =========================================================================
  const adminRejectListingSubmission = functions.runWith({ timeoutSeconds: 60 }).https.onCall(async (data, context) => {
    if (!isAdmin(context)) {
      throw new functions.https.HttpsError('permission-denied', 'Admin access required.');
    }

    const { submissionId, rejectionReason = '' } = data || {};
    if (!submissionId) {
      throw new functions.https.HttpsError('invalid-argument', 'submissionId is required.');
    }

    const subRef = db.collection('listingSubmissions').doc(submissionId);
    const subDoc = await subRef.get();
    if (!subDoc.exists) {
      throw new functions.https.HttpsError('not-found', 'Submission not found.');
    }

    if (subDoc.data().status !== 'pending') {
      throw new functions.https.HttpsError('failed-precondition', `Submission is already ${subDoc.data().status}.`);
    }

    const nowIso = new Date().toISOString();
    const rejector = (context.auth.token && context.auth.token.email) ? context.auth.token.email : context.auth.uid;

    await subRef.update({
      status: 'rejected',
      rejectedAt: nowIso,
      rejectedBy: rejector,
      rejectionReason: String(rejectionReason || '').trim().slice(0, 300),
      updatedAt: nowIso
    });

    return { success: true };
  });

  return {
    checkBusinessDuplicate,
    submitNewBusinessListing,
    adminGetListingSubmissions,
    adminApproveListingSubmission,
    adminRejectListingSubmission,
    _internal: {
      findDuplicateMatches,
      inspectUrlAvailability,
      runBrainMatcher,
      normalizeKenyaPhone,
      isHindiLocationName,
      slugify,
      toTitleCase
    }
  };
};