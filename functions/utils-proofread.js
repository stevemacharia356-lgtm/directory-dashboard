// Kenyan-Aware AI Proofreading & Spacing Hygiene (title | prose | review modes)
// Preserves Swahili/Kenyan trade terms, intentional brand/tech casing, and 100% of numbers/phones/Till/URLs/emails.

const KENYAN_PROTECTED_TERMS = [
  'kuku choma', 'nyama choma', 'kinyozi', 'mabati', 'saruji', 'mitumba',
  'posho mill', 'mahamri', 'mutura', 'boda boda', 'bodaboda', 'jua kali',
  'fundi', 'duka', 'chama', 'matatu', 'ugali', 'pilau', 'biriani', 'mandazi',
  'samosa', 'mbuzi', 'samaki', 'mbao', 'misumari', 'rangi', 'simu', 'viatu',
  'nguo', 'shamba', 'ploti', 'bedsitter', 'mkokoteni', 'mama mboga', 'kibanda',
  'mgahawa', 'dawa', 'zahanati', 'hospitali', 'shule', 'hoteli', 'malazi',
  'chapati', 'sukuma wiki', 'githeri', 'mukimo', 'mursik', 'kahawa', 'chai',
  'hindi', 'lamu', 'mombasa', 'nairobi', 'nakuru', 'eldoret', 'kisumu',
  'kilimani', 'westlands', 'nyali', 'diani', 'ukunda', 'watamu', 'malindi',
  'kitengela', 'ongata rongai', 'rongai', 'thika', 'ruiru', 'kiambu', 'nanyuki',
  'naivasha', 'machakos', 'garissa', 'kakamega', 'bungoma', 'kisii', 'kericho',
  'nyeri', 'meru', 'embu', 'voi', 'isiolo', 'lodwar', 'mtwapa', 'bamburi',
  'mokowe', 'mpeketoni', 'shela', 'kileleshwa', 'lavington', 'kasarani', 'embakasi'
];

const BRAND_CASE_ALLOWLIST = [
  'iHub', 'iPhone', 'iPad', 'iOS', 'macOS', 'eCitizen', 'eMart', 'eTIMS',
  'M-Pesa', 'M-Shwari', 'M-KOPA', 'KukuSafi', 'Wi-Fi', '4WD', '2WD', 'AWD',
  'SUV', 'MPV', 'NTSA', 'CBD', 'KES', 'KSh', 'VAT', 'PIN', 'Ltd', 'PLC',
  'CCTV', 'LED', 'LCD', 'HD', '4K', '5G', '4G', 'LTE', 'USB-C', 'HDMI',
  'WhatsApp', 'TikTok', 'Instagram', 'Facebook', 'YouTube', 'Google',
  'Jiji', 'Jumia', 'Kilimall', 'Airbnb', 'POS', 'ATM', 'KRA', 'SHA',
  'NSSF', 'KEBS', 'EPRA', 'KPLC', 'SMS', 'GPS', 'AC', 'TV'
];

const BRAND_CASE_MAP = new Map(
  BRAND_CASE_ALLOWLIST.map(b => [b.toLowerCase(), b])
);

function normalizeSpacingHygiene(rawText, mode = 'prose') {
  let text = String(rawText || '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ');

  if (mode === 'title') {
    text = text
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/[ ]{2,}/g, ' ')
      .replace(/\s+([,;:!?])/g, '$1')
      .trim();
    return text;
  }

  // Prose or review: preserve intentional paragraph breaks while cleaning horizontal spaces
  text = text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map(line => line.replace(/[ \t]{2,}/g, ' ').replace(/\s+([,;:!?])/g, '$1').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return text;
}

function restoreBrandCasing(text) {
  let out = String(text || '');
  for (const [lower, canonical] of BRAND_CASE_MAP.entries()) {
    // Only match standalone token boundaries so substrings inside words aren't broken
    const escaped = lower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(^|[^a-zA-Z0-9])(${escaped})(?=$|[^a-zA-Z0-9])`, 'gi');
    out = out.replace(re, (m, prefix, matched) => {
      // If user already typed exact casing, keep it; if all-lower or wrong-case, restore canonical
      if (matched === canonical) return prefix + matched;
      if (matched === matched.toLowerCase() || matched === matched.toUpperCase() || /^[a-z]/.test(matched)) {
        return prefix + canonical;
      }
      return prefix + matched;
    });
  }
  return out;
}

function extractDigitSequences(text) {
  const matches = String(text || '').match(/\d+(?:[.,]\d+)*/g) || [];
  return matches.map(m => m.replace(/,/g, ''));
}

function extractUrlsAndEmails(text) {
  const urls = String(text || '').match(/(?:https?:\/\/|www\.)[^\s<>"']+/gi) || [];
  const emails = String(text || '').match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [];
  return {
    urls: urls.map(u => u.toLowerCase()),
    emails: emails.map(e => e.toLowerCase())
  };
}

function preservesProtectedTokens(original, candidate) {
  if (!candidate || typeof candidate !== 'string') return false;

  const origDigits = extractDigitSequences(original);
  const candDigits = extractDigitSequences(candidate);
  if (origDigits.length !== candDigits.length) return false;
  for (let i = 0; i < origDigits.length; i++) {
    if (origDigits[i] !== candDigits[i]) return false;
  }

  const origLinks = extractUrlsAndEmails(original);
  const candLinks = extractUrlsAndEmails(candidate);
  if (origLinks.urls.length !== candLinks.urls.length) return false;
  if (origLinks.emails.length !== candLinks.emails.length) return false;
  for (let i = 0; i < origLinks.urls.length; i++) {
    if (!candLinks.urls.includes(origLinks.urls[i])) return false;
  }
  for (let i = 0; i < origLinks.emails.length; i++) {
    if (!candLinks.emails.includes(origLinks.emails[i])) return false;
  }

  // Length anti-hallucination guard
  const origLen = original.trim().length;
  const candLen = candidate.trim().length;
  if (origLen >= 10) {
    if (candLen > Math.round(origLen * 1.35) + 25) return false;
    if (candLen < Math.round(origLen * 0.65)) return false;
  }

  return true;
}

function isPureCodeOrContact(text) {
  const t = String(text || '').trim();
  if (!t || t.length < 3) return true;
  if (/^(?:https?:\/\/|www\.)\S+$/i.test(t)) return true;
  if (/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(t)) return true;
  if (/^[\d\s+\-().,/]+$/.test(t)) return true;
  return false;
}

function buildModeInstructions(mode) {
  if (mode === 'title') {
    return `MODE: TITLE (Business name, product name, or short item label)
- Fix ONLY obvious misspellings, accidental ALL-CAPS shouting, or missing spaces.
- Preserve model numbers, sizes, weights (e.g. 50kg, 32G, 4WD, 3m), and intentional brand casing.`;
  }
  if (mode === 'review') {
    return `MODE: CUSTOMER REVIEW
- Fix ONLY obvious typos, stray spaces, and punctuation errors while keeping the customer's authentic Kenyan voice, honesty, and sentiment 100% intact.
- NEVER soften or exaggerate praise/criticism or invent facts.`;
  }
  return `MODE: PROSE (Business summary, directions, hours, item description)
- Fix ONLY obvious typos, spelling errors, punctuation, and broken capitalization.
- Do NOT rewrite sentences, change meaning, or invent any claims.`;
}

async function proofreadSingleField({
  text,
  mode = 'prose',
  fieldName = 'text',
  keepExactSpelling = false,
  callTaskAI = null,
  timeoutMs = 800
}) {
  const raw = String(text || '');
  const cleanMode = ['title', 'prose', 'review'].includes(mode) ? mode : 'prose';

  if (keepExactSpelling) {
    return {
      field: fieldName,
      mode: cleanMode,
      original: raw,
      corrected: raw,
      changed: false,
      keptExact: true,
      method: 'exact_override'
    };
  }

  const hygienic = restoreBrandCasing(normalizeSpacingHygiene(raw, cleanMode));
  if (!hygienic || isPureCodeOrContact(hygienic) || typeof callTaskAI !== 'function') {
    return {
      field: fieldName,
      mode: cleanMode,
      original: raw,
      corrected: hygienic,
      changed: hygienic !== raw,
      keptExact: false,
      method: 'spacing_hygiene'
    };
  }

  const prompt = `You are a light, ultra-fast Kenyan English proofreader.
${buildModeInstructions(cleanMode)}

PROTECTED SWAHILI & KENYAN TERMS (NEVER alter, translate, or "correct" these):
${KENYAN_PROTECTED_TERMS.join(', ')}

PROTECTED BRAND & TECH CASING (keep exact casing):
${BRAND_CASE_ALLOWLIST.join(', ')}

STRICT SAFETY RULES:
1. NEVER change ANY price, number, phone number, Till/Paybill code, coordinate, URL, email, or unit.
2. NEVER invent facts, landmarks, prices, or extra words.
3. "Hindi" is a town in Lamu County, Kenya — keep English.
4. If the text already reads clearly, return it UNCHANGED.

INPUT (${fieldName}):
"""
${hygienic.slice(0, 2000)}
"""

Return ONLY valid JSON: {"corrected":"...","changed":true/false,"note":"short reason or empty"}`;

  try {
    const rawAi = await callTaskAI('moderation_typo', prompt, {
      isJson: true,
      temperature: 0.1,
      timeoutMs: Math.min(Math.max(Number(timeoutMs) || 800, 400), 1500),
      maxTokens: 450
    });
    const match = String(rawAi || '').match(/\{[\s\S]*\}/);
    if (match) {
      const parsed = JSON.parse(match[0]);
      const aiText = normalizeSpacingHygiene(String(parsed.corrected || '').trim(), cleanMode);
      const finalCandidate = restoreBrandCasing(aiText);

      if (finalCandidate && preservesProtectedTokens(hygienic, finalCandidate)) {
        return {
          field: fieldName,
          mode: cleanMode,
          original: raw,
          corrected: finalCandidate,
          changed: finalCandidate !== raw,
          keptExact: false,
          note: String(parsed.note || '').trim().slice(0, 120),
          method: 'ai_fast'
        };
      }
    }
  } catch (err) {
    // Graceful timeout/network fallback to spacing hygiene — never blocks saving
  }

  return {
    field: fieldName,
    mode: cleanMode,
    original: raw,
    corrected: hygienic,
    changed: hygienic !== raw,
    keptExact: false,
    method: 'spacing_fallback'
  };
}

async function proofreadFieldsBatch({
  fields = {},
  modeMap = {},
  changedKeys = null,
  keepExactSpelling = false,
  callTaskAI = null,
  timeoutMs = 800
}) {
  const src = fields && typeof fields === 'object' ? fields : {};
  const keys = Object.keys(src).slice(0, 12);
  const changedSet = Array.isArray(changedKeys) && changedKeys.length > 0
    ? new Set(changedKeys)
    : null;

  const corrected = { ...src };
  const issues = [];
  let hasIssues = false;

  const targets = keys.filter(k => {
    if (typeof src[k] !== 'string' || !src[k].trim()) return false;
    if (changedSet && !changedSet.has(k)) return false;
    return true;
  });

  if (targets.length === 0 || keepExactSpelling) {
    return {
      hasIssues: false,
      corrected,
      issues: [],
      keptExact: Boolean(keepExactSpelling)
    };
  }

  const results = await Promise.all(
    targets.map(k =>
      proofreadSingleField({
        text: src[k],
        mode: modeMap[k] || (k === 'name' || k === 'title' ? 'title' : 'prose'),
        fieldName: k,
        keepExactSpelling: false,
        callTaskAI,
        timeoutMs
      })
    )
  );

  for (const res of results) {
    corrected[res.field] = res.corrected;
    if (res.changed && res.corrected !== res.original) {
      hasIssues = true;
      issues.push({
        field: res.field,
        original: res.original,
        corrected: res.corrected,
        type: res.method === 'spacing_hygiene' ? 'spacing' : 'typo',
        note: res.note || ''
      });
    }
  }

  return {
    hasIssues,
    corrected,
    issues,
    keptExact: false
  };
}

module.exports = {
  KENYAN_PROTECTED_TERMS,
  BRAND_CASE_ALLOWLIST,
  normalizeSpacingHygiene,
  restoreBrandCasing,
  preservesProtectedTokens,
  proofreadSingleField,
  proofreadFieldsBatch
};