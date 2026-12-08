const functions = require('firebase-functions');
const admin = require('firebase-admin');
const sharp = require('sharp');
const path = require('path');
const os = require('os');
const fs = require('fs');

admin.initializeApp();

const IMAGES_BUCKET = 'kedirectory-images.firebasestorage.app';

function getImagesBucket() {
  const appName = 'kedirectoryImagesApp';
  let imagesApp = admin.apps.find(a => a && a.name === appName);
  if (!imagesApp) {
    const serviceAccountPath = path.join(__dirname, 'serviceAccountImages.json');
    const serviceAccount = require(serviceAccountPath);
    imagesApp = admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
      storageBucket: IMAGES_BUCKET
    }, appName);
  }
  return imagesApp.storage().bucket(IMAGES_BUCKET);
}

// ============================================
// SECURITY & AUTH HELPERS
// ============================================
const ADMIN_UID = "HeFAnMcMYmezlygWylwOSga7OEv1";
const ADMIN_EMAIL = "stevemacharia356@gmail.com";

function isAdmin(context) {
  return context.auth && (
    context.auth.uid === ADMIN_UID ||
    (context.auth.token && context.auth.token.admin === true)
  );
}

async function verifyListingOwnership(context, listingId, directoryId) {
  if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'Login required.');
  if (isAdmin(context)) return true;

  if (!listingId || !directoryId) {
    throw new functions.https.HttpsError('invalid-argument', 'listingId and directoryId are required.');
  }

  const dirDoc = await admin.firestore().collection('directories').doc(directoryId).get();
  if (!dirDoc.exists) throw new functions.https.HttpsError('not-found', 'Directory not found.');
  
  const listings = dirDoc.data().listings || [];
  const listing = listings.find(l => l.id === listingId || l.slug === listingId);
  
  if (!listing) throw new functions.https.HttpsError('not-found', 'Listing not found.');
  if (listing.ownerUid !== context.auth.uid && !(listing.coOwnerUids || []).includes(context.auth.uid)) {
    throw new functions.https.HttpsError('permission-denied', 'You do not own this listing.');
  }
  
  return true;
}

// ============================================
// PHASE A/B/C HELPERS (LOCKING, DRAFT & AI CHAIN)
// ============================================
function isListingLocked(listing, now = new Date()) {
  if (!listing || listing.verified !== true) return false;
  const nowMs = now.getTime();
  const rawLock = listing.actionsLocked;

  if (rawLock === true) return true;

  if (rawLock === false) {
    if (listing.actionsUnlockedUntil) {
      const unlockMs = new Date(listing.actionsUnlockedUntil).getTime();
      if (Number.isFinite(unlockMs) && nowMs > unlockMs) return true;
    }
    return false;
  }

  if (listing.trialEndsAt) {
    const trialEndMs = new Date(listing.trialEndsAt).getTime();
    if (Number.isFinite(trialEndMs) && nowMs > trialEndMs) return true;
  }

  return false;
}

function extractDraftPayload(newData) {
  const allowedKeys = [
    'name', 'phone', 'phoneDisplay', 'whatsapp', 'email', 'website',
    'summary', 'directions', 'hours', 'coordinates', 'socialLinks', 'nicheSpecific',
    'gallery', 'ownerStory'
  ];
  const draftFields = {};
  allowedKeys.forEach(key => {
    if (Object.prototype.hasOwnProperty.call(newData, key) && newData[key] !== undefined) {
      draftFields[key] = newData[key];
    }
  });
  if (draftFields.phone !== undefined && draftFields.phoneDisplay === undefined) {
    draftFields.phoneDisplay = draftFields.phone;
  }
  return draftFields;
}

async function cleanOwnerStoryWithAI(rawStory, businessName, nicheDisplay, locationDisplay) {
  const trimmed = String(rawStory || '').trim();
  if (!trimmed) return '';

  const prompt = `You are a careful editor preparing a business owner's real story for "${businessName || 'this business'}" (${nicheDisplay || 'local business'} in ${locationDisplay || 'Kenya'}).

RAW OWNER TEXT:
"""
${trimmed}
"""

RULES:
1. Fix typos, spelling mistakes, capitalization, punctuation, and grammar.
2. Organize the text into clear, well-structured paragraphs that read naturally.
3. DO NOT invent any facts, services, prices, years, awards, or details that are not in the raw text.
4. Keep ALL real names, dates, numbers, Kenyan terms (e.g. M-Pesa, matatu, choma, boda boda), and local place names intact.
5. LOCATION CLARITY: If the location name is "Hindi", it refers to the town of Hindi in Lamu County, Kenya. ALWAYS write in English, never in the Hindi language.
6. Output ONLY the cleaned, structured story text — no intro, no quotes, no markdown headings.`;

  try {
    const cleaned = await callAI(prompt, false);
    const out = (cleaned || '').trim();
    return out || trimmed;
  } catch (err) {
    console.warn('Owner story cleanup AI fallback to raw:', err.message);
    return trimmed;
  }
}

async function applyOwnerUpdateAndAI(oldListing, newData, dirData, now = new Date()) {
  let aiUpdateCount = oldListing.aiUpdateCount || 0;
  let aiUpdateResetAt = oldListing.aiUpdateResetAt ? new Date(oldListing.aiUpdateResetAt) : null;

  if (!aiUpdateResetAt || now > aiUpdateResetAt) {
    aiUpdateCount = 0;
    aiUpdateResetAt = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  }

  const quotaExceeded = aiUpdateCount >= 5;

  const normalizedData = { ...newData };
  if (normalizedData.phone !== undefined && normalizedData.phoneDisplay === undefined) {
    normalizedData.phoneDisplay = normalizedData.phone;
  }

  const mergedListing = { ...oldListing, ...normalizedData, lastEditedAt: now.toISOString() };

  const aiTriggerFields = ['name', 'summary', 'phone', 'phoneDisplay', 'whatsapp', 'directions', 'hours', 'nicheSpecific', 'ownerStory'];
  const changedFields = [];
  aiTriggerFields.forEach(field => {
    const oldVal = JSON.stringify(oldListing[field] || null);
    const newVal = JSON.stringify(mergedListing[field] || null);
    if (oldVal !== newVal) changedFields.push(field);
  });

  // Handle ownerStory clearing even if quota exceeded
  const incomingStory = (mergedListing.ownerStory || '').trim();
  const prevStory = (oldListing.ownerStory || '').trim();
  if (!incomingStory && Object.prototype.hasOwnProperty.call(normalizedData, 'ownerStory')) {
    mergedListing.ownerStory = '';
    mergedListing.ownerStoryRaw = '';
    mergedListing.ownerStoryCleanedAt = null;
  } else if (incomingStory && incomingStory !== prevStory) {
    mergedListing.ownerStoryRaw = incomingStory;
  }

  const willRunAI = changedFields.length > 0 && !quotaExceeded;
  const functionsRun = [];

  if (willRunAI) {
    try {
      // Step 0 (Automatic): Clean & structure ownerStory before Summary/FAQ/Blog run
      if (incomingStory && (incomingStory !== prevStory || !oldListing.ownerStoryCleanedAt)) {
        const cleanedStory = await cleanOwnerStoryWithAI(
          incomingStory,
          mergedListing.name,
          dirData.nicheDisplay,
          dirData.locationDisplay
        );
        mergedListing.ownerStory = cleanedStory;
        mergedListing.ownerStoryRaw = incomingStory;
        mergedListing.ownerStoryCleanedAt = now.toISOString();
        functionsRun.push('cleanOwnerStory');
      }

      const storyBlock = mergedListing.ownerStory
        ? `\nOWNER STORY (E-E-A-T — real owner experience, weave naturally without inventing facts):\n${mergedListing.ownerStory}\n`
        : '';

      // Step 1: Business Summary
      if (changedFields.some(f => ['name', 'summary', 'nicheSpecific', 'directions', 'hours', 'phone', 'whatsapp', 'ownerStory'].includes(f))) {
        const summaryPrompt = `You are an expert Kenyan business writer following Google's E-E-A-T guidelines. Write a concise 60-100 word summary for "${mergedListing.name}", a "${dirData.nicheDisplay}" located in "${dirData.locationDisplay}". Use ONLY these details:\n${JSON.stringify(mergedListing, null, 2)}${storyBlock}\nRULES:\n- First sentence: name, niche, location.\n- Third person. No markdown. No exclamation points.\n- No invented facts.\n- Mention key services and authentic owner highlights if available. End with a practical reason to visit.\n- LOCATION CLARITY: If the location name is "Hindi", it refers to the town of Hindi in Lamu County, Kenya. ALWAYS write in English, never in the Hindi language.`;
        
        const summaryText = await callAI(summaryPrompt);
        mergedListing.summary = summaryText.trim();
        functionsRun.push('generateBusinessSummary');
      }

      // Step 2: FAQs
      const faqPrompt = `Generate exactly 3 FAQs for "${mergedListing.name}", a "${dirData.nicheDisplay}" in "${dirData.locationDisplay}".\nCONTEXT:\n- Summary: ${mergedListing.summary || 'N/A'}\n- Details: ${JSON.stringify(mergedListing.nicheSpecific || {})}${mergedListing.ownerStory ? `\n- Owner Story (E-E-A-T): ${mergedListing.ownerStory}` : ''}\nRULES:\n1. Exactly 3 FAQs.\n2. Use ONLY the context. Do NOT invent facts.\n3. Output ONLY valid JSON: [{"question": "...", "answer": "..."}]\n4. LOCATION CLARITY: If the location name is "Hindi", it refers to the town of Hindi in Lamu County, Kenya. ALWAYS write in English, never in the Hindi language.`;
      
      try {
        const faqText = await callAI(faqPrompt, true);
        const faqMatch = faqText.match(/\[[\s\S]*\]/);
        if (faqMatch) {
          mergedListing.faqs = JSON.parse(faqMatch[0]);
          functionsRun.push('generateFAQs');
        }
      } catch (e) { console.warn('FAQ regeneration failed:', e.message); }

      // Step 3: Blog
      const blogPrompt = `Generate a blog post for "${mergedListing.name}" in "${dirData.locationDisplay}".\n\nCRITICAL OUTPUT FORMATTING:\n1. [BLOG TITLE]: Punchy, SEO-optimized title.\n2. [BLOG EXCERPT]: Brief 2-3 sentence summary under 160 characters.\n3. [BLOG BODY]: Clean Markdown. Target 400-600 words.\n${mergedListing.ownerStory ? `\nOWNER STORY (E-E-A-T — weave authentically into the review): "${mergedListing.ownerStory}"\n` : ''}\nBUSINESS DETAILS:\n${JSON.stringify(mergedListing, null, 2)}\n\nLOCATION CLARITY: If the location name is "Hindi", it refers to the town of Hindi in Lamu County, Kenya. ALWAYS write in English, never in the Hindi language.\n\nOutput ONLY the three sections.`;
      
      try {
        const blogText = await callAI(blogPrompt);
        const titleMatch = blogText.match(/\[BLOG TITLE\]\s*([\s\S]*?)(?=\[BLOG EXCERPT\])/i);
        const excerptMatch = blogText.match(/\[BLOG EXCERPT\]\s*([\s\S]*?)(?=\[BLOG BODY\])/i);
        const bodyMatch = blogText.match(/\[BLOG BODY\]\s*([\s\S]*?)$/i);
        if (titleMatch && excerptMatch && bodyMatch) {
          mergedListing.blog = {
            title: titleMatch[1].trim(),
            excerpt: excerptMatch[1].trim(),
            body: bodyMatch[1].trim(),
            lastModified: now.toISOString()
          };
          functionsRun.push('generateBlog');
        }
      } catch (e) { console.warn('Blog regeneration failed:', e.message); }

      mergedListing.aiUpdateCount = aiUpdateCount + 1;
      mergedListing.aiUpdateResetAt = aiUpdateResetAt.toISOString();
      mergedListing.lastAiUpdateAt = now.toISOString();
    } catch (aiError) {
      console.error('AI pipeline error:', aiError);
    }
  }

  return {
    updatedListing: mergedListing,
    aiRan: willRunAI,
    quotaExceeded: quotaExceeded,
    changedFields: changedFields,
    functionsRun: functionsRun,
    aiUpdateCount: mergedListing.aiUpdateCount || aiUpdateCount
  };
}

// ============================================
// AI HELPERS (DEEPSEEK PRIMARY, GEMINI FALLBACK)
// ============================================

async function callDeepSeek(prompt, isJson = false, base64Image = null, mimeType = null) {
  const deepseekKey = process.env.DEEPSEEK_API_KEY || functions.config().deepseek?.key;
  if (!deepseekKey) throw new Error('DeepSeek API key not configured.');

  let messages = [];
  if (base64Image && mimeType) {
    messages = [{ role: "user", content: [{ type: "text", text: prompt }, { type: "image_url", image_url: { url: `data:${mimeType};base64,${base64Image}` } }] }];
  } else {
    messages = [{ role: "system", content: "You are a helpful assistant." }, { role: "user", content: prompt }];
  }

  const body = { model: "deepseek-flash", messages: messages, temperature: 0.3 };
  if (isJson) body.response_format = { type: "json_object" };

  const response = await fetch('https://api.deepseek.com/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${deepseekKey}` },
    body: JSON.stringify(body)
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error('DeepSeek API responded with ' + response.status + ': ' + errorText);
  }

  const result = await response.json();
  return result.choices[0].message.content || '';
}

async function callGemini(prompt, isJson = false, base64Image = null, mimeType = null) {
  const apiKey = functions.config().gemini.key;
  let parts = [{ text: prompt }];
  if (base64Image && mimeType) parts.push({ inlineData: { mimeType: mimeType, data: base64Image } });

  const body = { contents: [{ parts: parts }] };
  if (isJson) body.generationConfig = { responseMimeType: "application/json" };

  let response;
  let retries = 3;
  while (retries > 0) {
    try {
      response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=' + apiKey, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
      });
      if (response.ok) break;
      if (response.status === 503) { retries--; if (retries > 0) await new Promise(r => setTimeout(r, 2000)); continue; }
      break;
    } catch (err) {
      retries--; if (retries === 0) throw err;
      await new Promise(r => setTimeout(r, 2000));
    }
  }
  if (!response || !response.ok) throw new Error('Gemini failed');
  const result = await response.json();
  return result.candidates?.[0]?.content?.parts?.[0]?.text || '';
}

async function callAI(prompt, isJson = false, base64Image = null, mimeType = null) {
  try {
    return await callDeepSeek(prompt, isJson, base64Image, mimeType);
  } catch (e) {
    console.warn('DeepSeek failed, falling back to Gemini:', e.message);
    return await callGemini(prompt, isJson, base64Image, mimeType);
  }
}

// ============================================
// 1. IMAGE PROCESSING
// ============================================
exports.processImage = functions.storage.object().onFinalize(async (object) => {
  const filePath = object.name;
  const contentType = object.contentType;
  if (!contentType || !contentType.startsWith('image/')) return;
  if (!filePath.includes('-raw.')) return;

  const bucket = admin.storage().bucket(object.bucket);
  const fileName = path.basename(filePath);
  const dirName = path.dirname(filePath);
  const outputFileName = fileName.replace('-raw.', '.');
  const outputPath = path.join(dirName, outputFileName);

  const tempInputPath = path.join(os.tmpdir(), fileName);
  const tempOutputPath = path.join(os.tmpdir(), outputFileName);

  try {
    const dirSlug = filePath.split('/')[1];
    const listingSlug = filePath.split('/')[2];
    const docRef = admin.firestore().collection('directories').doc(dirSlug);
    const doc = await docRef.get();
    if (!doc.exists) return;

    const statusField = filePath.includes('/hero-') ? 'heroImageStatus' : 'thumbnailStatus';
    
    if (listingSlug && statusField === 'thumbnailStatus') {
      const data = doc.data();
      const listings = data.listings || [];
      const listingIndex = listings.findIndex(l => l.slug === listingSlug);
      if (listingIndex !== -1) {
        listings[listingIndex].thumbnailStatus = 'processing';
        await docRef.update({ listings: listings });
      }
    } else {
      await docRef.update({ [statusField]: 'processing' });
    }

    await bucket.file(filePath).download({ destination: tempInputPath });
    await sharp(tempInputPath).resize(800).webp({ quality: 80 }).toFile(tempOutputPath);
    await bucket.upload(tempOutputPath, { destination: outputPath, metadata: { contentType: 'image/webp' } });
    await bucket.file(filePath).delete();

    const encodedPath = encodeURIComponent(outputPath);
    const url = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodedPath}?alt=media`;

    if (listingSlug && statusField === 'thumbnailStatus') {
      const doc2 = await docRef.get();
      const data2 = doc2.data();
      const listings2 = data2.listings || [];
      const idx = listings2.findIndex(l => l.slug === listingSlug);
      if (idx !== -1) {
        listings2[idx].thumbnailStatus = 'ready';
        listings2[idx].thumbnail = url;
        await docRef.update({ listings: listings2 });
      }
    } else {
      await docRef.update({ [statusField]: 'ready', heroImage: url });
    }

    fs.unlinkSync(tempInputPath);
    fs.unlinkSync(tempOutputPath);
  } catch (error) {
    console.error('Image processing failed:', error);
    const dirSlug = filePath.split('/')[1];
    const listingSlug = filePath.split('/')[2];
    const docRef = admin.firestore().collection('directories').doc(dirSlug);
    const statusField = filePath.includes('/hero-') ? 'heroImageStatus' : 'thumbnailStatus';

    if (listingSlug && statusField === 'thumbnailStatus') {
      const doc = await docRef.get();
      const data = doc.data();
      const listings = data.listings || [];
      const idx = listings.findIndex(l => l.slug === listingSlug);
      if (idx !== -1) {
        listings[idx].thumbnailStatus = 'error';
        await docRef.update({ listings: listings });
      }
    } else {
      await docRef.update({ [statusField]: 'error' });
    }
  }
});

// ============================================
// 2. TRIGGER GITHUB BUILD
// ============================================
exports.triggerPublish = functions.https.onCall(async (data, context) => {
  if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'You must be logged in.');
  
  const githubToken = functions.config().github.token;
  if (!githubToken) throw new functions.https.HttpsError('internal', 'GitHub token not configured.');

  try {
    const response = await fetch('https://api.github.com/repos/stevemacharia356-lgtm/directory-engine/dispatches', {
      method: 'POST',
      headers: { 'Authorization': `token ${githubToken}`, 'Accept': 'application/vnd.github+json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ event_type: 'manual-deploy' })
    });
    if (!response.ok) throw new Error(`GitHub API responded with ${response.status}`);
    return { success: true };
  } catch (error) {
    throw new functions.https.HttpsError('internal', error.message);
  }
});

// ============================================
// 3. SEMANTIC INDEX BUILDER
// ============================================
exports.rebuildSemanticIndex = functions.https.onCall(async (data, context) => {
  if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'You must be logged in.');

  try {
    const dirsSnapshot = await admin.firestore().collection('directories').get();
    const index = [];

    dirsSnapshot.forEach(doc => {
      const d = doc.data();
      if (d.status === 'published' && d.listings && d.listings.length > 0) {
        const amenities = new Set();
        let minPrice = Infinity;
        let firstListingPhone = '';
        let firstListingPhoneDisplay = '';
        let firstListingName = d.listings[0].name;
        
        d.listings.forEach((l, i) => {
          if (i === 0) {
            firstListingPhone = l.phone || '';
            firstListingPhoneDisplay = l.phoneDisplay || '';
          }
          if (l.priceNumeric > 0 && l.priceNumeric < minPrice) minPrice = l.priceNumeric;
          if (l.nicheSpecific) {
            Object.values(l.nicheSpecific).forEach(val => {
              if (Array.isArray(val)) val.forEach(v => amenities.add(v));
              else if (typeof val === 'string' && val.length < 30) amenities.add(val);
            });
          }
        });

        index.push({
          slug: d.directory || doc.id,
          niche: d.nicheDisplay,
          location: d.locationDisplay,
          count: d.listings.length,
          minPrice: minPrice === Infinity ? 0 : minPrice,
          amenities: Array.from(amenities).slice(0, 15),
          url: `/${d.directory || doc.id}/`,
          sampleBusiness: firstListingName,
          samplePhone: firstListingPhone,
          samplePhoneDisplay: firstListingPhoneDisplay
        });
      }
    });

    await admin.firestore().collection('system').doc('semantic_index').set({
      data: JSON.stringify(index),
      lastUpdated: new Date().toISOString(),
      totalDirectories: index.length
    });

    return { success: true, count: index.length };
  } catch (error) {
    console.error('Index rebuild failed:', error);
    throw new functions.https.HttpsError('internal', error.message);
  }
});

// ============================================
// 4. AI: GENERATE NICHE FIELDS
// ============================================
exports.getNicheFields = functions.runWith({ timeoutSeconds: 120 }).https.onCall(async (data, context) => {
  if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'You must be logged in.');
  const { nicheName } = data;
  const prompt = `You are an expert directory content strategist for Kenyan businesses. A user wants to create a directory listing for a "${nicheName}" business. Generate a list of 6-8 essential fields that should be collected for this type of business. For each field, specify: fieldName (camelCase), label (human-readable), inputType (text, number, dropdown, or checkbox-group), required (true/false), and options (array of strings for dropdown or checkbox-group, empty for text/number).\n\nCRITICAL RULES:\n1. NEVER include location, county, town, or address fields.\n2. NEVER use "toggle" input type.\n3. NEVER include "Other" as a dropdown option.\n4. Do NOT create negative questions. Create a positive checkbox-group instead.\n5. NEVER include Price fields.\n6. NEVER include basic business contact fields like Name, Description, Phone, Email, Website, or Social Links. These are already handled in a separate section. ONLY generate fields strictly specific to the niche (e.g., Amenities, Room Types, Facilities, Curriculum, Services).\n\nIMPORTANT: Return ONLY valid JSON in this format:\n[{"fieldName":"example","label":"Example Label","inputType":"text","required":true,"options":[]}]`;

  try {
    const text = await callAI(prompt, true);
    const jsonMatch = text.match(/\[[\s\S]*\]/);
    if (!jsonMatch) throw new Error('Failed to parse JSON');
    return { fields: JSON.parse(jsonMatch[0]) };
  } catch (error) { throw new functions.https.HttpsError('internal', error.message); }
});

// ============================================
// 5. AI: GENERATE LOCATION DESCRIPTION
// ============================================
exports.generateLocationDescription = functions.runWith({ timeoutSeconds: 120 }).https.onCall(async (data, context) => {
  if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'You must be logged in.');
  const { locationName, county, subCounty, niche } = data;
  const prompt = `You are an expert Kenyan local guide. Write a location description for "${locationName}" in ${subCounty || ''}, ${county || ''} Kenya. This description will appear on a directory page for "${niche}" businesses. Focus on what makes this location relevant for ${niche} customers. Include local context — transportation, landmarks, community feel. Use third person. No markdown. No exclamation points.\n\nCRITICAL RULES:\n1. MAXIMUM 100 words.\n2. Break into exactly 2 short paragraphs using two line breaks (\\n\\n).\n3. Paragraph 1: Town and accessibility. Paragraph 2: Vibe for ${niche}.\n4. LOCATION CLARITY: If the location name is "Hindi", it refers to the town of Hindi in Lamu County, Kenya. ALWAYS write in English, never in the Hindi language.`;

  try {
    const text = await callAI(prompt);
    return { description: text.trim() };
  } catch (error) { throw new functions.https.HttpsError('internal', error.message); }
});

// ============================================
// 6. AI: GENERATE BUSINESS SUMMARY
// ============================================
exports.generateBusinessSummary = functions.runWith({ timeoutSeconds: 120 }).https.onCall(async (data, context) => {
  await verifyListingOwnership(context, data.listingId, data.directoryId);
  const { listingData } = data;
  const ownerStoryNote = listingData.ownerStory ? `\nOWNER STORY (E-E-A-T context):\n${listingData.ownerStory}\n` : '';
  const prompt = `You are an expert Kenyan business writer following Google's E-E-A-T guidelines. Write a concise 60-100 word summary for "${listingData.name}", a "${listingData.niche || 'business'}" located in "${listingData.location || 'Kenya'}". Use ONLY these details:\n${JSON.stringify(listingData, null, 2)}${ownerStoryNote}\n\nRULES:\n- First sentence: name, niche, location.\n- Third person. No "I", "me", "we". No markdown. No exclamation points.\n- No invented facts.\n- Mention key services. End with a practical reason to visit.\n- LOCATION CLARITY: If the location name is "Hindi", it refers to the town of Hindi in Lamu County, Kenya. ALWAYS write in English, never in the Hindi language.`;

  try {
    const text = await callAI(prompt);
    return { summary: text.trim() };
  } catch (error) { throw new functions.https.HttpsError('internal', error.message); }
});

// ============================================
// 7. AI: GENERATE BLOG
// ============================================
exports.generateBlog = functions.runWith({ timeoutSeconds: 120 }).https.onCall(async (data, context) => {
  await verifyListingOwnership(context, data.listingId, data.directoryId);
  const { listingData } = data;
  const keyword = listingData.targetKeyword || '';
  const standout = listingData.standoutFeature || '';
  const ownerStory = listingData.ownerStory || '';
  const niche = listingData.priceCategory || listingData.niche || 'business';

  const fullPrompt = `You are an expert local SEO copywriter and directory content strategist specializing in Kenyan local business reviews. Generate highly authoritative, helpful, human-first directory blog posts.\n\nCRITICAL OUTPUT FORMATTING RULES:\n1. Separate output into exactly three clearly labeled sections: [BLOG TITLE], [BLOG EXCERPT], and [BLOG BODY].\n2. [BLOG TITLE]: Punchy, SEO-optimized title with target keyword.\n3. [BLOG EXCERPT]: Brief 2-3 sentence summary under 160 characters.\n4. [BLOG BODY]: Clean Markdown (## for subheadings). Target 400-600 words.\n\nKEYWORD RULES: Target keyword is "${keyword}". Use naturally.\nSTANDOUT FEATURE: Anchor around "${standout}".\nOWNER STORY: Weave in "${ownerStory}".\nNICHE TONE: This is a "${niche}" business. Match tone accordingly.\nANTI-ROBOTIC: Third person. Kenyan context (matatu, boda boda, M-Pesa). Honest. No exclamation points. No "nestled in the heart of".\nLOCATION CLARITY: If the location name is "Hindi", it refers to the town of Hindi in Lamu County, Kenya. ALWAYS write in English, never in the Hindi language.\n\nBUSINESS DETAILS:\n${JSON.stringify(listingData, null, 2)}\n\nOutput ONLY the three sections.`;

  try {
    const text = await callAI(fullPrompt);
    const titleMatch = text.match(/\[BLOG TITLE\]\s*([\s\S]*?)(?=\[BLOG EXCERPT\])/i);
    const excerptMatch = text.match(/\[BLOG EXCERPT\]\s*([\s\S]*?)(?=\[BLOG BODY\])/i);
    const bodyMatch = text.match(/\[BLOG BODY\]\s*([\s\S]*?)$/i);
    if (!titleMatch || !excerptMatch || !bodyMatch) throw new Error('Failed to parse blog sections');
    return { title: titleMatch[1].trim(), excerpt: excerptMatch[1].trim(), body: bodyMatch[1].trim() };
  } catch (error) { throw new functions.https.HttpsError('internal', error.message); }
});

// ============================================
// 8. AI: GENERATE FAQs
// ============================================
exports.generateFAQs = functions.runWith({ timeoutSeconds: 120 }).https.onCall(async (data, context) => {
  await verifyListingOwnership(context, data.listingId, data.directoryId);
  const { listingData } = data;
  const prompt = `You are an expert Kenyan local business writer following Google's E-E-A-T guidelines. Generate exactly 3 FAQs for "${listingData.name}", a "${listingData.niche || 'business'}" in "${listingData.location || 'Kenya'}".\nCONTEXT:\n- Summary: ${listingData.summary || 'N/A'}\n- Details: ${JSON.stringify(listingData.nicheSpecific || {})}${listingData.ownerStory ? `\n- Owner Story (E-E-A-T): ${listingData.ownerStory}` : ''}\n- Blog: ${listingData.blog && listingData.blog.body ? listingData.blog.body : 'No blog'}\nRULES:\n1. Exactly 3 FAQs.\n2. Use ONLY the context. Do NOT invent facts.\n3. Output ONLY valid JSON: [{"question": "...", "answer": "..."}]\n4. LOCATION CLARITY: If the location name is "Hindi", it refers to the town of Hindi in Lamu County, Kenya. ALWAYS write in English, never in the Hindi language.`;

  try {
    const text = await callAI(prompt, true);
    const jsonMatch = text.match(/\[[\s\S]*\]/);
    if (!jsonMatch) throw new Error('Failed to parse JSON FAQs');
    return { faqs: JSON.parse(jsonMatch[0]) };
  } catch (error) { throw new functions.https.HttpsError('internal', error.message); }
});

// ============================================
// 9. AI: GENERATE PHOTO ALT TEXT
// ============================================
exports.generatePhotoAltText = functions.runWith({ timeoutSeconds: 120 }).https.onCall(async (data, context) => {
  await verifyListingOwnership(context, data.listingId, data.directoryId);
  const { imageBase64, mimeType, businessName, niche } = data;
  const prompt = `Look at the provided image. Write a short, descriptive, SEO-friendly alt text (max 15 words) for a business named "${businessName || 'this business'}", which is a "${niche || 'local business'}". Describe exactly what is visible. Do NOT invent features. Output ONLY the string.`;

  try {
    const text = await callAI(prompt, false, imageBase64, mimeType);
    return { altText: text.trim() };
  } catch (error) { throw new functions.https.HttpsError('internal', error.message); }
});

// ============================================
// 10. AI: GENERATE NICHE LAYOUT
// ============================================
exports.generateNicheLayout = functions.runWith({ timeoutSeconds: 120 }).https.onCall(async (data, context) => {
  if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'You must be logged in.');
  const { nicheName, fields } = data;
  const prompt = `You are a Master UI/UX Architect. Generate a strict JSON layout for a "${nicheName}" directory based on UX Philosophy: Human Task First (Orient -> Decide -> Act -> Deepen), Unknown Means No, Decision Facts Up Top, Progressive Disclosure, Compact Cards.\nFIELDS:\n${JSON.stringify(fields, null, 2)}\nGenerate JSON with "directoryCard" (max 5 keys, include thumbnail, name, priceCategory) and "listingPage" (array of sections: hero, decision_facts, primary_actions, details_table, amenities, location, deep_content).\n\nCRITICAL RULE: You MUST populate the "fields" array in each section with the exact "fieldName" strings from the provided FIELDS list. For example, if a field is "roomTypes", put "roomTypes" in the "fields" array. NEVER leave the "fields" array empty unless the section truly has no fields (like hero or primary_actions).\n\nOutput ONLY valid JSON: {"directoryCard": ["thumbnail", "name", "priceCategory"], "listingPage": [{"section": "hero", "fields": []}, {"section": "decision_facts", "fields": ["amenities", "roomTypes"]}]}`;

  try {
    const text = await callAI(prompt, true);
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('Failed to parse JSON layout');
    return { layout: JSON.parse(jsonMatch[0]) };
  } catch (error) { throw new functions.https.HttpsError('internal', error.message); }
});

// ============================================
// 11. ASK DIRECTORY ASSISTANT
// ============================================
exports.askDirectoryAssistant = functions.runWith({ timeoutSeconds: 120 }).https.onCall(async (data, context) => {
  const { question, mode, listingData, directoryData, relatedDirectories, chatHistory, gated } = data;
  if (!question || !mode) throw new functions.https.HttpsError('invalid-argument', 'Question and mode are required.');

  let historyText = '';
  if (chatHistory && chatHistory.length > 0) {
    historyText = "PREVIOUS CONVERSATION:\n" + chatHistory.map(msg => `${msg.role === 'user' ? 'User' : 'AI'}: ${msg.text}`).join('\n') + "\n\n";
  }

  let prompt = '';
  const baseUrl = 'https://kedirectory.co.ke';

  if (mode === 'listing' && listingData) {
    const name = listingData.name || 'this business';
    const niche = listingData.niche || 'business';
    const location = listingData.location || 'Kenya';
    const isGated = gated === true;
    
    const phone = isGated ? '' : (listingData.phoneDisplay || listingData.phone || '');
    const cleanPhone = isGated ? '' : (listingData.phone || '').replace(/[^0-9+]/g, '');
    const whatsapp = isGated ? '' : (listingData.whatsapp || listingData.phone || '').replace(/[^0-9]/g, '');
    
    const cleanNicheSpecific = {};
    if (listingData.nicheSpecific) {
      Object.keys(listingData.nicheSpecific).forEach(key => {
        if (listingData.nicheSpecific[key] && listingData.nicheSpecific[key].length !== 0) {
          cleanNicheSpecific[key] = listingData.nicheSpecific[key];
        }
      });
    }

    let blogContent = listingData.blog ? (listingData.blog.title + '\n' + listingData.blog.body) : '';
    let faqContent = listingData.faqs && listingData.faqs.length > 0 ? listingData.faqs.map(f => `Q: ${f.question}\nA: ${f.answer}`).join('\n') : '';
    let ownerStoryContent = listingData.ownerStory || '';

    if (isGated) {
      const phoneRegex = /(\+?254|0)?[17]\d{8}/g;
      blogContent = blogContent.replace(phoneRegex, '[contact hidden]');
      faqContent = faqContent.replace(phoneRegex, '[contact hidden]');
      ownerStoryContent = ownerStoryContent.replace(phoneRegex, '[contact hidden]');
    }

    const contactRule = isGated
      ? `2. **CRITICAL: This business's subscription has lapsed. DO NOT provide any phone number, WhatsApp link, email, or contact information under ANY circumstance. If the user asks for contact, say exactly: "This business's subscription has lapsed. For contact details, please use the Kedirectory Helpline at the bottom of the page."**`
      : `2. HIGHLY IMPORTANT: If the user asks for a phone number, contact, or WhatsApp, you MUST format it as a clickable HTML button:
   - Phone: <a href="tel:${cleanPhone}">${phone}</a>
   - WhatsApp: <a href="https://wa.me/${whatsapp}">Chat on WhatsApp</a>`;

    const fallbackRule = isGated
      ? `4. If the answer is completely missing from the context, say exactly: "I don't have that specific information right now. For contact details, please use the Kedirectory Helpline at the bottom of the page."`
      : `4. If the answer is completely missing from the context, you MUST say EXACTLY: "I don't have that specific information right now. For the most accurate details, please contact ${name} directly at <a href="tel:${cleanPhone}">${phone}</a>."`;

    prompt = `You are a highly intelligent AI concierge for "${name}", a ${niche} located in ${location}, Kenya.
${historyText}
CONTEXT (SOURCE OF TRUTH):
- Summary: ${listingData.summary || 'N/A'}
- Amenities & Features: ${JSON.stringify(cleanNicheSpecific)}
- About / Owner Story: ${ownerStoryContent || 'None provided'}
- FAQs: ${faqContent || 'None provided'}
- Full Review/Blog: ${blogContent || 'None provided'}

VISITOR QUESTION: "${question}"

INTELLIGENT REASONING & FORMATTING RULES:
1. ANALYZE the context and the previous conversation to answer accurately.
${contactRule}
3. If the user asks where to find it, use a clickable link to the business page if applicable, or just describe the location.
${fallbackRule}
5. Keep the answer conversational and concise (2-3 sentences maximum).
6. LOCATION CLARITY: If the location name is "Hindi", it refers to the town of Hindi in Lamu County, Kenya. ALWAYS write in English, never in the Hindi language.`;
  }
  else if (mode === 'directory' && directoryData) {
    const niche = directoryData.nicheDisplay || 'businesses';
    const location = directoryData.locationDisplay || 'Kenya';
    const totalListings = (directoryData.listings || []).length;
    const directoryUrl = `${baseUrl}/${directoryData.directory}/`;

    const listingsContext = (directoryData.listings || []).map((l, idx) => {
      const lPhone = (l.phone || '').replace(/[^0-9+]/g, '');
      const lWhatsapp = (l.whatsapp || l.phone || '').replace(/[^0-9]/g, '');
      return `- Name: ${l.name} | URL: ${baseUrl}/${directoryData.directory}/${l.slug}/ | Price: ${l.priceCategory || 'N/A'} | Phone: <a href="tel:${lPhone}">${l.phoneDisplay || 'N/A'}</a> | WhatsApp: <a href="https://wa.me/${lWhatsapp}">Chat</a> | Amenities: ${JSON.stringify(l.nicheSpecific || {})}`;
    }).join('\n');

    let relatedContext = '';
    if (relatedDirectories && relatedDirectories.length > 0) {
      relatedContext = relatedDirectories.map(d => `- ${d.nicheDisplay} in ${d.locationDisplay} (URL: ${baseUrl}/${d.directory}/)`).join('\n');
    }

    prompt = `You are a highly intelligent AI directory assistant for ${niche} in ${location}, Kenya.
${historyText}
CONTEXT (LISTINGS):
${listingsContext}

${relatedContext ? `OTHER CATEGORIES IN THIS LOCATION:\n${relatedContext}\n` : ''}
VISITOR QUESTION: "${question}"

INTELLIGENT REASONING & FORMATTING RULES:
1. You are a COMPARISON ENGINE. Use the previous conversation to understand context. If they ask "what are their contacts?", look at the business you just discussed.
2. HIGHLY IMPORTANT: Format business names as clickable HTML links. Example: <a href="${baseUrl}/guesthouse-premium-hindi/mama-maendeleo-resort/">Mama Maendeleo Resort</a>
3. HIGHLY IMPORTANT: When providing phone numbers, use the exact HTML format provided in the context: <a href="tel:...">...</a>
4. **THE DIRECTOR RULE (CONTACTS):** If the user asks for "contacts", "phone numbers", or "how to reach them":
   - If there are only 1 to 3 listings total, list them all.
   - If there are 4 or more listings, list ONLY the FIRST 3. 
   - IMMEDIATELY AFTER the first 3, you MUST add this exact sentence: "There are ${totalListings - 3} more listings available. You can view all of them here: <a href='${directoryUrl}'>View Full Directory</a>." This keeps the chat clean and links to the full list.
5. If you cannot answer, say: "I don't have that information in this directory. Please browse the listings above or contact them directly."
6. Keep the answer conversational, direct, and concise (2-4 sentences maximum).
7. LOCATION CLARITY: If the location name is "Hindi", it refers to the town of Hindi in Lamu County, Kenya. ALWAYS write in English, never in the Hindi language.`;
  } 
  else if (mode === 'homepage') {
    const indexDoc = await admin.firestore().collection('system').doc('semantic_index').get();
    if (!indexDoc.exists) {
      return { answer: "My search index is currently being updated. Please try again in a few minutes." };
    }

    const indexData = JSON.parse(indexDoc.data().data);
    
    prompt = `You are the Kedirectory Global Assistant, a highly intelligent AI.
${historyText}
Below is our complete directory index (JSON format):

${JSON.stringify(indexData)}

USER QUESTION: "${question}"

INTELLIGENT SEMANTIC REASONING & FORMATTING RULES:
1. Use the previous conversation to understand context if the question is short (e.g., "where is it?").
2. Scan the JSON index above. Find the BEST match based on category, location, or amenities.
3. HIGHLY IMPORTANT: When you give an answer, format the Category and Location as a clickable HTML link using the URL from the JSON index (prefixed with ${baseUrl}).
   - Example: Yes, we have that! You can view <a href="${baseUrl}/wifi-cctv-installation-and-mpeketoni/">WiFi, CCTV installation in Mpeketoni</a> here.
4. If the user asks for a contact number, look at the "samplePhone" and "samplePhoneDisplay" fields in the JSON index for that directory. You MUST format it as a clickable link:
   - Example: Yes, the contact for {sampleBusiness} is <a href="tel:${'{samplePhone}'}">${'{samplePhoneDisplay}'}</a>.
5. If the user asks to see all contacts for a directory (e.g., "give me all the contacts"), look at the "count" field in the JSON. You only have the first contact. You MUST reply with: "I can only provide the contact for {sampleBusiness} here ({samplePhoneDisplay}). To see the contacts for all {count} businesses, please visit the directory page: <a href='${baseUrl}{url}'>View All Listings</a>."
6. If there is absolutely NO match, politely tell them we don't have it yet.
7. Keep your answer to 1-2 sentences. Be direct.`;
  }
  else {
    throw new functions.https.HttpsError('invalid-argument', 'Invalid mode or missing data.');
  }

  try {
    const text = await callAI(prompt, false);
    return { answer: text.trim() };
  } catch (error) { throw new functions.https.HttpsError('internal', error.message); }
});

// ============================================
// 12. ADMIN: GET CLAIMS
// ============================================
exports.adminGetClaims = functions.https.onCall(async (data, context) => {
  if (!isAdmin(context)) throw new functions.https.HttpsError('permission-denied', 'Admin access required.');

  try {
    const snapshot = await admin.firestore().collection('claims').where('status', '==', 'pending').get();
    const claims = [];
    snapshot.forEach(doc => {
      claims.push({ id: doc.id, ...doc.data() });
    });
    return { success: true, claims };
  } catch (error) {
    throw new functions.https.HttpsError('internal', error.message);
  }
});

// ============================================
// 13. ADMIN: APPROVE CLAIM
// ============================================
exports.adminApproveClaim = functions.https.onCall(async (data, context) => {
  if (!isAdmin(context)) throw new functions.https.HttpsError('permission-denied', 'Admin access required.');
  
  const { claimId, directoryId, listingId, ownerUid } = data;
  if (!claimId || !directoryId || !listingId || !ownerUid) {
    throw new functions.https.HttpsError('invalid-argument', 'Missing required fields.');
  }

  try {
    const dirRef = admin.firestore().collection('directories').doc(directoryId);
    const dirDoc = await dirRef.get();
    if (!dirDoc.exists) throw new Error("Directory not found.");

    const listings = dirDoc.data().listings || [];
    const now = new Date();
    const trialEnd = new Date(now.getTime() + (14 * 24 * 60 * 60 * 1000));

    const updatedListings = listings.map(l => {
      if (l.id === listingId || l.slug === listingId) {
        return { 
          ...l, 
          ownerUid: ownerUid, 
          verified: true,
          trialStartedAt: now.toISOString(),
          trialEndsAt: trialEnd.toISOString(),
          actionsLocked: null,
          aiUpdateCount: 0,
          aiUpdateResetAt: new Date(now.getFullYear(), now.getMonth() + 1, 1).toISOString()
        };
      }
      return l;
    });

    await dirRef.update({ listings: updatedListings });
    await admin.firestore().collection('claims').doc(claimId).update({ 
      status: 'approved', 
      approvedAt: now.toISOString() 
    });

    return { success: true };
  } catch (error) {
    throw new functions.https.HttpsError('internal', error.message);
  }
});

// ============================================
// 14. ADMIN: SET CUSTOM CLAIM (Failsafe)
// ============================================
exports.setAdminClaim = functions.https.onCall(async (data, context) => {
  if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'Login required.');
  
  if (context.auth.uid !== ADMIN_UID || context.auth.token.email !== ADMIN_EMAIL) {
    throw new functions.https.HttpsError('permission-denied', 'Access denied. Master admin only.');
  }

  try {
    await admin.auth().setCustomUserClaims(context.auth.uid, { admin: true });
    return { success: true, message: "Custom claim set successfully." };
  } catch (error) {
    throw new functions.https.HttpsError('internal', error.message);
  }
});

// ============================================
// 15. AI: SANITIZE OWNER INPUT (Typo Catcher)
// ============================================
exports.sanitizeOwnerInput = functions.runWith({ timeoutSeconds: 120 }).https.onCall(async (data, context) => {
  await verifyListingOwnership(context, data.listingId, data.directoryId);
  
  const { fields } = data;
  if (!fields || typeof fields !== 'object') {
    throw new functions.https.HttpsError('invalid-argument', 'Fields object required.');
  }

  const prompt = `You are a professional proofreader for Kenyan business listings. Review the following text fields for typos, spelling errors, capitalization issues, and grammar mistakes.

FIELDS:
${JSON.stringify(fields, null, 2)}

RULES:
1. Fix ONLY obvious typos, misspellings, and capitalization errors.
2. Do NOT rewrite sentences or change the meaning.
3. Do NOT change Kenyan-specific terms, brand names, or local words.
4. Preserve the original tone and style.
5. If no issues found, return the original text.

Return ONLY valid JSON in this format:
{
  "hasIssues": true/false,
  "corrected": { same keys as input, with corrected values },
  "issues": [
    { "field": "fieldName", "original": "...", "corrected": "...", "type": "typo|capitalization|grammar" }
  ]
}`;

  try {
    const text = await callAI(prompt, true);
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('Failed to parse JSON');
    return JSON.parse(jsonMatch[0]);
  } catch (error) { throw new functions.https.HttpsError('internal', error.message); }
});

// ============================================
// 16. OWNER: SMART UPDATE PIPELINE (Auto-chains Clean Story -> Summary -> FAQs -> Blog)
// ============================================
exports.runOwnerUpdatePipeline = functions.runWith({ timeoutSeconds: 300 }).https.onCall(async (data, context) => {
  await verifyListingOwnership(context, data.listingId, data.directoryId);

  const { listingId, directoryId, newData } = data;
  if (!listingId || !directoryId || !newData) {
    throw new functions.https.HttpsError('invalid-argument', 'Missing required fields.');
  }

  const dirRef = admin.firestore().collection('directories').doc(directoryId);
  const dirDoc = await dirRef.get();
  if (!dirDoc.exists) throw new functions.https.HttpsError('not-found', 'Directory not found.');

  const dirData = dirDoc.data();
  const listings = dirData.listings || [];
  const listingIndex = listings.findIndex(l => l.id === listingId || l.slug === listingId);
  if (listingIndex === -1) throw new functions.https.HttpsError('not-found', 'Listing not found.');

  const oldListing = listings[listingIndex];
  const now = new Date();

  if (isListingLocked(oldListing, now)) {
    const existingDraft = oldListing.draft || {};
    const draftFields = extractDraftPayload(newData);
    const editCount = (existingDraft.editCount || 0) + 1;

    const updatedLiveListing = {
      ...oldListing,
      ...(newData.thumbnail !== undefined ? { thumbnail: newData.thumbnail, thumbnailStatus: 'ready' } : {}),
      ...(newData.thumbnailAlt !== undefined ? { thumbnailAlt: newData.thumbnailAlt } : {}),
      draft: {
        ...existingDraft,
        ...draftFields,
        editedAt: now.toISOString(),
        editCount: editCount
      },
      lastEditedAt: now.toISOString()
    };

    listings[listingIndex] = updatedLiveListing;
    await dirRef.update({ listings: listings });

    return {
      success: true,
      savedAsDraft: true,
      editCount: editCount,
      aiRan: false,
      quotaExceeded: false,
      changedFields: [],
      functionsRun: [],
      aiUpdateCount: oldListing.aiUpdateCount || 0,
      message: 'Your listing is currently locked. Details were saved as a draft (main business photo updated live) and will publish fully once payment is approved.'
    };
  }

  const result = await applyOwnerUpdateAndAI(oldListing, newData, dirData, now);
  listings[listingIndex] = result.updatedListing;
  await dirRef.update({ listings: listings });

  return {
    success: true,
    savedAsDraft: false,
    aiRan: result.aiRan,
    quotaExceeded: result.quotaExceeded,
    changedFields: result.changedFields,
    functionsRun: result.functionsRun,
    aiUpdateCount: result.aiUpdateCount,
    message: result.quotaExceeded
      ? `Data saved. Monthly AI limit (5/5) reached. AI content will not update until next month.`
      : result.aiRan
        ? `Data saved. AI content updated: ${result.functionsRun.join(', ')}`
        : `Data saved. No AI-triggering fields changed.`
  };
});

// ============================================
// 17. OWNER: SUBMIT PAYMENT REQUEST (Phase A)
// ============================================
exports.submitPaymentRequest = functions.https.onCall(async (data, context) => {
  const { directoryId, listingId, mpesaReference } = data || {};
  await verifyListingOwnership(context, listingId, directoryId);

  const dirDoc = await admin.firestore().collection('directories').doc(directoryId).get();
  if (!dirDoc.exists) throw new functions.https.HttpsError('not-found', 'Directory not found.');

  const dirData = dirDoc.data();
  const listing = (dirData.listings || []).find(l => l.id === listingId || l.slug === listingId);
  if (!listing) throw new functions.https.HttpsError('not-found', 'Listing not found.');

  const resolvedListingId = listing.id || listingId;
  const cleanRef = (mpesaReference || '').toString().trim();
  const amountKES = Number(listing.annualPriceKES) > 0 ? Number(listing.annualPriceKES) : 5000;
  const nowIso = new Date().toISOString();

  const existingSnap = await admin.firestore()
    .collection('paymentRequests')
    .where('directoryId', '==', directoryId)
    .get();

  let existingPendingDoc = null;
  existingSnap.forEach(doc => {
    const req = doc.data();
    if (
      req.status === 'pending' &&
      req.ownerUid === context.auth.uid &&
      (req.listingId === resolvedListingId || req.listingId === listingId || req.listingSlug === listing.slug)
    ) {
      existingPendingDoc = doc;
    }
  });

  if (existingPendingDoc) {
    const updates = {
      hasDraft: !!listing.draft,
      draftEditCount: listing.draft ? (listing.draft.editCount || 1) : 0,
      amountKES: amountKES
    };
    if (cleanRef) updates.mpesaReference = cleanRef;
    await existingPendingDoc.ref.update(updates);

    return {
      success: true,
      alreadyPending: true,
      requestId: existingPendingDoc.id,
      amountKES: amountKES,
      message: 'You already have a pending payment notification for this listing. We have updated it and will review it shortly.'
    };
  }

  const reqDoc = {
    listingId: resolvedListingId,
    listingSlug: listing.slug || '',
    listingName: listing.name || 'Unnamed Listing',
    directoryId: directoryId,
    directoryName: `${dirData.nicheDisplay || ''} in ${dirData.locationDisplay || ''}`.trim() || directoryId,
    ownerUid: context.auth.uid,
    ownerEmail: (context.auth.token && context.auth.token.email) ? context.auth.token.email : '',
    amountKES: amountKES,
    mpesaReference: cleanRef,
    hasDraft: !!listing.draft,
    draftEditCount: listing.draft ? (listing.draft.editCount || 1) : 0,
    status: 'pending',
    createdAt: nowIso,
    approvedAt: null,
    approvedBy: null,
    rejectedAt: null,
    rejectedBy: null,
    rejectionReason: null
  };

  const createdRef = await admin.firestore().collection('paymentRequests').add(reqDoc);

  return {
    success: true,
    alreadyPending: false,
    requestId: createdRef.id,
    amountKES: amountKES,
    message: 'Payment notification submitted! Our team will verify and unlock your listing shortly.'
  };
});

// ============================================
// 18. ADMIN: GET PAYMENT REQUESTS (Phase A)
// ============================================
exports.adminGetPaymentRequests = functions.https.onCall(async (data, context) => {
  if (!isAdmin(context)) throw new functions.https.HttpsError('permission-denied', 'Admin access required.');

  try {
    const snapshot = await admin.firestore()
      .collection('paymentRequests')
      .orderBy('createdAt', 'desc')
      .limit(100)
      .get();

    const requests = [];
    snapshot.forEach(doc => {
      requests.push({ id: doc.id, ...doc.data() });
    });

    return { success: true, requests };
  } catch (error) {
    throw new functions.https.HttpsError('internal', error.message);
  }
});

// ============================================
// 19. ADMIN: APPROVE PAYMENT (Phase A)
// ============================================
exports.approvePayment = functions.runWith({ timeoutSeconds: 300 }).https.onCall(async (data, context) => {
  if (!isAdmin(context)) throw new functions.https.HttpsError('permission-denied', 'Admin access required.');

  const { requestId } = data || {};
  if (!requestId) throw new functions.https.HttpsError('invalid-argument', 'requestId is required.');

  const reqRef = admin.firestore().collection('paymentRequests').doc(requestId);
  const reqDoc = await reqRef.get();
  if (!reqDoc.exists) throw new functions.https.HttpsError('not-found', 'Payment request not found.');

  const reqData = reqDoc.data();
  if (reqData.status !== 'pending') {
    throw new functions.https.HttpsError('failed-precondition', `Payment request is already ${reqData.status}.`);
  }

  const dirRef = admin.firestore().collection('directories').doc(reqData.directoryId);
  const dirDoc = await dirRef.get();
  if (!dirDoc.exists) throw new functions.https.HttpsError('not-found', 'Directory not found.');

  const dirData = dirDoc.data();
  const listings = dirData.listings || [];
  const listingIndex = listings.findIndex(
    l => l.id === reqData.listingId || l.slug === reqData.listingId || (reqData.listingSlug && l.slug === reqData.listingSlug)
  );
  if (listingIndex === -1) throw new functions.https.HttpsError('not-found', 'Listing not found.');

  const oldListing = listings[listingIndex];
  const now = new Date();
  const oneYearLater = new Date(now);
  oneYearLater.setFullYear(oneYearLater.getFullYear() + 1);

  let updatedListing = { ...oldListing };
  let draftApplied = false;
  let aiRan = false;
  let functionsRun = [];
  let quotaExceeded = false;

  if (oldListing.draft && typeof oldListing.draft === 'object') {
    const { editedAt, editCount, ...draftFields } = oldListing.draft;
    const pipelineResult = await applyOwnerUpdateAndAI(oldListing, draftFields, dirData, now);
    updatedListing = pipelineResult.updatedListing;
    delete updatedListing.draft;
    draftApplied = true;
    aiRan = pipelineResult.aiRan;
    functionsRun = pipelineResult.functionsRun;
    quotaExceeded = pipelineResult.quotaExceeded;
  }

  const approver = (context.auth.token && context.auth.token.email) ? context.auth.token.email : context.auth.uid;
  const amountPaid = reqData.amountKES || (Number(updatedListing.annualPriceKES) > 0 ? Number(updatedListing.annualPriceKES) : 5000);
  const existingHistory = Array.isArray(updatedListing.paymentHistory) ? updatedListing.paymentHistory : [];

  updatedListing.actionsLocked = false;
  updatedListing.actionsUnlockedUntil = oneYearLater.toISOString();
  updatedListing.lastPaymentApprovedAt = now.toISOString();
  updatedListing.lastEditedAt = now.toISOString();
  updatedListing.paymentHistory = [
    ...existingHistory,
    {
      requestId: requestId,
      amount: amountPaid,
      method: 'M-Pesa',
      mpesaReference: reqData.mpesaReference || '',
      approvedAt: now.toISOString(),
      approvedBy: approver,
      period: `${now.toISOString().slice(0, 10)} to ${oneYearLater.toISOString().slice(0, 10)}`
    }
  ];

  listings[listingIndex] = updatedListing;
  await dirRef.update({ listings: listings, lastEditedAt: now.toISOString() });

  await reqRef.update({
    status: 'approved',
    approvedAt: now.toISOString(),
    approvedBy: approver
  });

  return {
    success: true,
    draftApplied: draftApplied,
    aiRan: aiRan,
    quotaExceeded: quotaExceeded,
    functionsRun: functionsRun,
    actionsUnlockedUntil: updatedListing.actionsUnlockedUntil
  };
});

// ============================================
// 20. ADMIN: REJECT PAYMENT (Phase A)
// ============================================
exports.rejectPayment = functions.https.onCall(async (data, context) => {
  if (!isAdmin(context)) throw new functions.https.HttpsError('permission-denied', 'Admin access required.');

  const { requestId, rejectionReason } = data || {};
  if (!requestId) throw new functions.https.HttpsError('invalid-argument', 'requestId is required.');

  const reqRef = admin.firestore().collection('paymentRequests').doc(requestId);
  const reqDoc = await reqRef.get();
  if (!reqDoc.exists) throw new functions.https.HttpsError('not-found', 'Payment request not found.');

  const reqData = reqDoc.data();
  if (reqData.status !== 'pending') {
    throw new functions.https.HttpsError('failed-precondition', `Payment request is already ${reqData.status}.`);
  }

  const nowIso = new Date().toISOString();
  const rejector = (context.auth.token && context.auth.token.email) ? context.auth.token.email : context.auth.uid;

  await reqRef.update({
    status: 'rejected',
    rejectedAt: nowIso,
    rejectedBy: rejector,
    rejectionReason: (rejectionReason || '').toString().trim()
  });

  return { success: true };
});

// ============================================
// 21. ADMIN: MANUAL LOCK / UNLOCK OVERRIDE (Phase A)
// ============================================
exports.adminSetListingStanding = functions.https.onCall(async (data, context) => {
  if (!isAdmin(context)) throw new functions.https.HttpsError('permission-denied', 'Admin access required.');

  const { directoryId, listingId, locked } = data || {};
  if (!directoryId || !listingId || typeof locked !== 'boolean') {
    throw new functions.https.HttpsError('invalid-argument', 'directoryId, listingId, and boolean locked are required.');
  }

  const dirRef = admin.firestore().collection('directories').doc(directoryId);
  const dirDoc = await dirRef.get();
  if (!dirDoc.exists) throw new functions.https.HttpsError('not-found', 'Directory not found.');

  const listings = dirDoc.data().listings || [];
  const listingIndex = listings.findIndex(l => l.id === listingId || l.slug === listingId);
  if (listingIndex === -1) throw new functions.https.HttpsError('not-found', 'Listing not found.');

  const now = new Date();
  const updatedListing = {
    ...listings[listingIndex],
    actionsLocked: locked,
    lastEditedAt: now.toISOString()
  };

  if (locked === false && updatedListing.actionsUnlockedUntil) {
    const unlockMs = new Date(updatedListing.actionsUnlockedUntil).getTime();
    if (!Number.isFinite(unlockMs) || now.getTime() > unlockMs) {
      delete updatedListing.actionsUnlockedUntil;
    }
  }

  listings[listingIndex] = updatedListing;
  await dirRef.update({ listings: listings, lastEditedAt: now.toISOString() });

  return { success: true, actionsLocked: locked };
});

// ============================================
// 22. ADMIN: APPROVE OR REJECT DRAFT DIRECTLY (Phase A)
// ============================================
exports.adminHandleDraft = functions.runWith({ timeoutSeconds: 300 }).https.onCall(async (data, context) => {
  if (!isAdmin(context)) throw new functions.https.HttpsError('permission-denied', 'Admin access required.');

  const { directoryId, listingId, action } = data || {};
  if (!directoryId || !listingId || (action !== 'approve' && action !== 'reject')) {
    throw new functions.https.HttpsError('invalid-argument', 'directoryId, listingId, and action (approve|reject) are required.');
  }

  const dirRef = admin.firestore().collection('directories').doc(directoryId);
  const dirDoc = await dirRef.get();
  if (!dirDoc.exists) throw new functions.https.HttpsError('not-found', 'Directory not found.');

  const dirData = dirDoc.data();
  const listings = dirData.listings || [];
  const listingIndex = listings.findIndex(l => l.id === listingId || l.slug === listingId);
  if (listingIndex === -1) throw new functions.https.HttpsError('not-found', 'Listing not found.');

  const oldListing = listings[listingIndex];
  if (!oldListing.draft || typeof oldListing.draft !== 'object') {
    throw new functions.https.HttpsError('failed-precondition', 'This listing has no pending draft.');
  }

  const now = new Date();

  if (action === 'reject') {
    const updatedListing = { ...oldListing, lastEditedAt: now.toISOString() };
    delete updatedListing.draft;
    listings[listingIndex] = updatedListing;
    await dirRef.update({ listings: listings, lastEditedAt: now.toISOString() });
    return { success: true, action: 'rejected' };
  }

  const { editedAt, editCount, ...draftFields } = oldListing.draft;
  const pipelineResult = await applyOwnerUpdateAndAI(oldListing, draftFields, dirData, now);
  const updatedListing = pipelineResult.updatedListing;
  delete updatedListing.draft;

  listings[listingIndex] = updatedListing;
  await dirRef.update({ listings: listings, lastEditedAt: now.toISOString() });

  return {
    success: true,
    action: 'approved',
    aiRan: pipelineResult.aiRan,
    quotaExceeded: pipelineResult.quotaExceeded,
    functionsRun: pipelineResult.functionsRun
  };
});

// ============================================
// 23. OWNER: UPLOAD GALLERY PHOTO TO IMAGES PROJECT (Phase B — 1400px @ Q85)
// ============================================
exports.uploadGalleryPhotoToImages = functions.runWith({ timeoutSeconds: 120, memory: '512MB' }).https.onCall(async (data, context) => {
  const { directoryId, listingId, category, imageBase64, businessName, niche } = data || {};
  await verifyListingOwnership(context, listingId, directoryId);

  if (!imageBase64 || typeof imageBase64 !== 'string') {
    throw new functions.https.HttpsError('invalid-argument', 'imageBase64 is required.');
  }

  const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim();
  const inputBuffer = Buffer.from(cleanBase64, 'base64');
  if (!inputBuffer.length) {
    throw new functions.https.HttpsError('invalid-argument', 'Empty image payload.');
  }

  const safeDir = String(directoryId).toLowerCase().replace(/[^a-z0-9-_]/g, '-') || 'dir';
  const safeListing = String(listingId).toLowerCase().replace(/[^a-z0-9-_]/g, '-') || 'listing';
  const categoryLabel = String(category || 'General').trim() || 'General';
  const safeCat = categoryLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'photo';
  const uniqueId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const objectPath = `owners/${safeDir}/${safeListing}/${safeCat}-${uniqueId}.webp`;

  try {
    const webpBuffer = await sharp(inputBuffer)
      .rotate()
      .resize({ width: 1400, withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer();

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
      console.warn('makePublic warning (IAM public read active):', aclErr.message);
    }

    const publicUrl = `https://storage.googleapis.com/${IMAGES_BUCKET}/${objectPath.split('/').map(encodeURIComponent).join('/')}`;

    let altText = `${businessName || 'Business'} ${categoryLabel} photo`.trim();
    try {
      const altPrompt = `Look at the provided image. Write a short, descriptive, SEO-friendly alt text (max 15 words) for a business named "${businessName || 'this business'}", which is a "${niche || 'local business'}", in the "${categoryLabel}" gallery category. Describe only what is visible. Output ONLY the plain string.`;
      const aiAlt = await callAI(altPrompt, false, webpBuffer.toString('base64'), 'image/webp');
      if (aiAlt && aiAlt.trim()) {
        altText = aiAlt.trim().replace(/^["']|["']$/g, '').slice(0, 140);
      }
    } catch (altErr) {
      console.warn('Alt text AI fallback used:', altErr.message);
    }

    return {
      success: true,
      url: publicUrl,
      altText: altText
    };
  } catch (error) {
    console.error('uploadGalleryPhotoToImages failed:', error);
    throw new functions.https.HttpsError('internal', 'Failed to upload gallery photo: ' + error.message);
  }
});

// ============================================
// 24. AI / FIRESTORE: GET OR GENERATE NICHE GALLERY CATEGORIES (Phase B)
// ============================================
exports.getNicheGalleryCategories = functions.runWith({ timeoutSeconds: 120 }).https.onCall(async (data, context) => {
  const { nicheSlug, nicheName } = data || {};
  if (!nicheSlug) {
    throw new functions.https.HttpsError('invalid-argument', 'nicheSlug is required.');
  }

  const cleanSlug = String(nicheSlug).toLowerCase().trim();
  const displayName = String(nicheName || nicheSlug).trim();

  const core5Defaults = {
    guesthouse: ['Bedrooms', 'Bathrooms', 'Exterior & Grounds', 'Dining & Lounge', 'Amenities'],
    hotel: ['Rooms & Suites', 'Dining & Restaurant', 'Exterior & Grounds', 'Conference & Facilities', 'Amenities'],
    apartment: ['Living Room', 'Bedrooms', 'Kitchen', 'Bathrooms', 'Exterior & Building'],
    school: ['Classrooms', 'Playground & Sports', 'Library & Science Labs', 'Campus & Exterior', 'Activities'],
    health: ['Reception & Waiting Area', 'Consultation Rooms', 'Wards & Beds', 'Pharmacy & Labs', 'Exterior']
  };

  const nicheRef = admin.firestore().collection('nicheFields').doc(cleanSlug);
  const doc = await nicheRef.get();

  if (doc.exists && Array.isArray(doc.data().galleryCategories) && doc.data().galleryCategories.length > 0) {
    return { categories: doc.data().galleryCategories, fromCache: true };
  }

  let categories = core5Defaults[cleanSlug] || null;

  if (!categories || categories.length === 0) {
    const prompt = `You are a directory UX strategist for Kenyan businesses. Generate 4 to 6 clean, standard photo gallery category names for a "${displayName}" business (e.g. for a Bakery: ["Cakes & Pastries", "Baking & Kitchen", "Display & Counter", "Exterior & Storefront"]).

RULES:
1. Short, professional, human-readable labels (1 to 4 words each).
2. Directly relevant to what customers want to see before visiting this type of business.
3. Return ONLY a valid JSON array of strings: ["Category 1", "Category 2", "Category 3", "Category 4"]`;

    try {
      const text = await callAI(prompt, true);
      const match = text.match(/\[[\s\S]*\]/);
      if (match) {
        const parsed = JSON.parse(match[0]);
        if (Array.isArray(parsed) && parsed.length > 0) {
          categories = parsed.map(c => String(c).trim()).filter(Boolean).slice(0, 6);
        }
      }
    } catch (e) {
      console.warn('AI gallery category generation failed, using fallback:', e.message);
    }
  }

  if (!categories || categories.length === 0) {
    categories = ['Products & Services', 'Interior & Facilities', 'Exterior & Location', 'Highlights'];
  }

  try {
    if (doc.exists) {
      await nicheRef.update({ galleryCategories: categories });
    } else {
      await nicheRef.set({ galleryCategories: categories }, { merge: true });
    }
  } catch (saveErr) {
    console.warn('Could not persist galleryCategories to nicheFields:', saveErr.message);
  }

  return { categories: categories, fromCache: false };
});

// ============================================
// 25. AI: SANITIZE OWNER STORY (Phase C)
// ============================================
exports.sanitizeOwnerStory = functions.runWith({ timeoutSeconds: 120 }).https.onCall(async (data, context) => {
  await verifyListingOwnership(context, data.listingId, data.directoryId);
  const { rawStory, businessName, niche, location } = data || {};
  if (!rawStory || typeof rawStory !== 'string') {
    throw new functions.https.HttpsError('invalid-argument', 'rawStory is required.');
  }
  const cleaned = await cleanOwnerStoryWithAI(rawStory, businessName, niche, location);
  return { cleanedStory: cleaned };
});