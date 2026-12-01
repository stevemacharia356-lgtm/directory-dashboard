const functions = require('firebase-functions');
const admin = require('firebase-admin');
const sharp = require('sharp');
const path = require('path');
const os = require('os');
const fs = require('fs');

admin.initializeApp();

// ============================================
// SECURITY & AUTH HELPERS
// ============================================
const ADMIN_UID = "heFanMcMYmez1ygwy1wDsga7OEv1";

function isAdmin(context) {
  return context.auth && context.auth.uid === ADMIN_UID;
}

async function verifyListingOwnership(context, listingId, directoryId) {
  if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'Login required.');
  if (isAdmin(context)) return true;

  if (!listingId || !directoryId) {
    throw new functions.https.HttpsError('invalid-argument', 'listingId and directoryId are required for ownership verification.');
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

// ============================================
// IMAGE PROCESSING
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
// SEMANTIC INDEX BUILDER (THE "BRAIN" FILE)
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
// AI FUNCTIONS (WITH TIMEOUTS & OWNER GUARDS)
// ============================================

exports.getNicheFields = functions.runWith({ timeoutSeconds: 120 }).https.onCall(async (data, context) => {
  if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'You must be logged in.');
  const { nicheName } = data;
  const prompt = `You are an expert directory content strategist for Kenyan businesses. A user wants to create a directory listing for a "${nicheName}" business. Generate a list of 6-8 essential fields that should be collected for this type of business. For each field, specify: fieldName (camelCase), label (human-readable), inputType (text, number, dropdown, or checkbox-group), required (true/false), and options (array of strings for dropdown or checkbox-group, empty for text/number).\n\nCRITICAL RULES:\n1. NEVER include location, county, town, or address fields.\n2. NEVER use "toggle" input type.\n3. NEVER include "Other" as a dropdown option.\n4. Do NOT create negative questions. Create a positive checkbox-group instead.\n5. NEVER include Price fields.\n\nIMPORTANT: Return ONLY valid JSON in this format:\n[{"fieldName":"example","label":"Example Label","inputType":"text","required":true,"options":[]}]`;

  let text = '';
  try { text = await callGemini(prompt, true); } catch (e) { text = await callDeepSeek(prompt, true); }
  try {
    const jsonMatch = text.match(/\[[\s\S]*\]/);
    if (!jsonMatch) throw new Error('Failed to parse JSON');
    return { fields: JSON.parse(jsonMatch[0]) };
  } catch (error) { throw new functions.https.HttpsError('internal', error.message); }
});

exports.generateLocationDescription = functions.runWith({ timeoutSeconds: 120 }).https.onCall(async (data, context) => {
  if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'You must be logged in.');
  const { locationName, county, subCounty, niche } = data;
  const prompt = `You are an expert Kenyan local guide. Write a location description for "${locationName}" in ${subCounty || ''}, ${county || ''} Kenya. This description will appear on a directory page for "${niche}" businesses. Focus on what makes this location relevant for ${niche} customers. Include local context — transportation, landmarks, community feel. Use third person. No markdown. No exclamation points.\n\nCRITICAL RULES:\n1. MAXIMUM 100 words.\n2. Break into exactly 2 short paragraphs using two line breaks (\\n\\n).\n3. Paragraph 1: Town and accessibility. Paragraph 2: Vibe for ${niche}.`;

  let text = '';
  try { text = await callGemini(prompt); } catch (e) { text = await callDeepSeek(prompt); }
  return { description: text.trim() };
});

exports.generateBusinessSummary = functions.runWith({ timeoutSeconds: 120 }).https.onCall(async (data, context) => {
  await verifyListingOwnership(context, data.listingId, data.directoryId);
  const { listingData } = data;
  const prompt = `You are an expert Kenyan business writer following Google's E-E-A-T guidelines. Write a concise 60-100 word summary for "${listingData.name}", a "${listingData.niche || 'business'}" located in "${listingData.location || 'Kenya'}". Use ONLY these details:\n${JSON.stringify(listingData, null, 2)}\n\nRULES:\n- First sentence: name, niche, location.\n- Third person. No "I", "me", "we". No markdown. No exclamation points.\n- No invented facts.\n- Mention key services. End with a practical reason to visit.`;

  let text = '';
  try { text = await callGemini(prompt); } catch (e) { text = await callDeepSeek(prompt); }
  return { summary: text.trim() };
});

exports.generateBlog = functions.runWith({ timeoutSeconds: 120 }).https.onCall(async (data, context) => {
  await verifyListingOwnership(context, data.listingId, data.directoryId);
  const { listingData } = data;
  const keyword = listingData.targetKeyword || '';
  const standout = listingData.standoutFeature || '';
  const ownerStory = listingData.ownerStory || '';
  const niche = listingData.priceCategory || listingData.niche || 'business';

  const fullPrompt = `You are an expert local SEO copywriter and directory content strategist specializing in Kenyan local business reviews. Generate highly authoritative, helpful, human-first directory blog posts.\n\nCRITICAL OUTPUT FORMATTING RULES:\n1. Separate output into exactly three clearly labeled sections: [BLOG TITLE], [BLOG EXCERPT], and [BLOG BODY].\n2. [BLOG TITLE]: Punchy, SEO-optimized title with target keyword.\n3. [BLOG EXCERPT]: Brief 2-3 sentence summary under 160 characters.\n4. [BLOG BODY]: Clean Markdown (## for subheadings). Target 400-600 words.\n\nKEYWORD RULES: Target keyword is "${keyword}". Use naturally.\nSTANDOUT FEATURE: Anchor around "${standout}".\nOWNER STORY: Weave in "${ownerStory}".\nNICHE TONE: This is a "${niche}" business. Match tone accordingly.\nANTI-ROBOTIC: Third person. Kenyan context (matatu, boda boda, M-Pesa). Honest. No exclamation points. No "nestled in the heart of".\n\nBUSINESS DETAILS:\n${JSON.stringify(listingData, null, 2)}\n\nOutput ONLY the three sections.`;

  let text = '';
  try { text = await callGemini(fullPrompt); } catch (e) { text = await callDeepSeek(fullPrompt); }

  try {
    const titleMatch = text.match(/\[BLOG TITLE\]\s*([\s\S]*?)(?=\[BLOG EXCERPT\])/i);
    const excerptMatch = text.match(/\[BLOG EXCERPT\]\s*([\s\S]*?)(?=\[BLOG BODY\])/i);
    const bodyMatch = text.match(/\[BLOG BODY\]\s*([\s\S]*?)$/i);
    if (!titleMatch || !excerptMatch || !bodyMatch) throw new Error('Failed to parse blog sections');
    return { title: titleMatch[1].trim(), excerpt: excerptMatch[1].trim(), body: bodyMatch[1].trim() };
  } catch (error) { throw new functions.https.HttpsError('internal', error.message); }
});

exports.generateFAQs = functions.runWith({ timeoutSeconds: 120 }).https.onCall(async (data, context) => {
  await verifyListingOwnership(context, data.listingId, data.directoryId);
  const { listingData } = data;
  const prompt = `You are an expert Kenyan local business writer following Google's E-E-A-T guidelines. Generate exactly 3 FAQs for "${listingData.name}", a "${listingData.niche || 'business'}" in "${listingData.location || 'Kenya'}".\nCONTEXT:\n- Summary: ${listingData.summary || 'N/A'}\n- Details: ${JSON.stringify(listingData.nicheSpecific || {})}\n- Blog: ${listingData.blog && listingData.blog.body ? listingData.blog.body : 'No blog'}\nRULES:\n1. Exactly 3 FAQs.\n2. Use ONLY the context. Do NOT invent facts.\n3. Output ONLY valid JSON: [{"question": "...", "answer": "..."}]`;

  let text = '';
  try { text = await callGemini(prompt, true); } catch (e) { text = await callDeepSeek(prompt, true); }
  try {
    const jsonMatch = text.match(/\[[\s\S]*\]/);
    if (!jsonMatch) throw new Error('Failed to parse JSON FAQs');
    return { faqs: JSON.parse(jsonMatch[0]) };
  } catch (error) { throw new functions.https.HttpsError('internal', error.message); }
});

exports.generatePhotoAltText = functions.runWith({ timeoutSeconds: 120 }).https.onCall(async (data, context) => {
  await verifyListingOwnership(context, data.listingId, data.directoryId);
  const { imageBase64, mimeType, businessName, niche } = data;
  const prompt = `Look at the provided image. Write a short, descriptive, SEO-friendly alt text (max 15 words) for a business named "${businessName || 'this business'}", which is a "${niche || 'local business'}". Describe exactly what is visible. Do NOT invent features. Output ONLY the string.`;

  let text = '';
  try { text = await callGemini(prompt, false, imageBase64, mimeType); } catch (e) { text = await callDeepSeek(prompt, false, imageBase64, mimeType); }
  return { altText: text.trim() };
});

exports.generateNicheLayout = functions.runWith({ timeoutSeconds: 120 }).https.onCall(async (data, context) => {
  if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'You must be logged in.');
  const { nicheName, fields } = data;
  const prompt = `You are a Master UI/UX Architect. Generate a strict JSON layout for a "${nicheName}" directory based on UX Philosophy: Human Task First (Orient -> Decide -> Act -> Deepen), Unknown Means No, Decision Facts Up Top, Progressive Disclosure, Compact Cards.\nFIELDS:\n${JSON.stringify(fields, null, 2)}\nGenerate JSON with "directoryCard" (max 5 keys, include thumbnail, name, priceCategory) and "listingPage" (array of sections: hero, decision_facts, primary_actions, details_table, amenities, location, deep_content).\nOutput ONLY valid JSON: {"directoryCard": ["thumbnail", "name"], "listingPage": [{"section": "hero", "fields": []}]}`;

  let text = '';
  try { text = await callGemini(prompt, true); } catch (e) { text = await callDeepSeek(prompt, true); }
  try {
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('Failed to parse JSON layout');
    return { layout: JSON.parse(jsonMatch[0]) };
  } catch (error) { throw new functions.https.HttpsError('internal', error.message); }
});

// ============================================
// ASK DIRECTORY ASSISTANT (CONVERSATIONAL + CLICKABLE)
// ============================================
exports.askDirectoryAssistant = functions.runWith({ timeoutSeconds: 120 }).https.onCall(async (data, context) => {
  const { question, mode, listingData, directoryData, relatedDirectories, chatHistory } = data;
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
    const phone = listingData.phoneDisplay || listingData.phone || 'their listed phone number';
    const cleanPhone = (listingData.phone || '').replace(/[^0-9+]/g, '');
    const whatsapp = (listingData.whatsapp || listingData.phone || '').replace(/[^0-9]/g, '');
    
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

    prompt = `You are a highly intelligent AI concierge for "${name}", a ${niche} located in ${location}, Kenya.
${historyText}
CONTEXT (SOURCE OF TRUTH):
- Summary: ${listingData.summary || 'N/A'}
- Amenities & Features: ${JSON.stringify(cleanNicheSpecific)}
- FAQs: ${faqContent || 'None provided'}
- Full Review/Blog: ${blogContent || 'None provided'}

VISITOR QUESTION: "${question}"

INTELLIGENT REASONING & FORMATTING RULES:
1. ANALYZE the context and the previous conversation to answer accurately.
2. HIGHLY IMPORTANT: If the user asks for a phone number, contact, or WhatsApp, you MUST format it as a clickable HTML button:
   - Phone: <a href="tel:${cleanPhone}">${phone}</a>
   - WhatsApp: <a href="https://wa.me/${whatsapp}">Chat on WhatsApp</a>
3. If the user asks where to find it, use a clickable link to the business page if applicable, or just describe the location.
4. If the answer is completely missing from the context, you MUST say EXACTLY: "I don't have that specific information right now. For the most accurate details, please contact ${name} directly at <a href="tel:${cleanPhone}">${phone}</a>."
5. Keep the answer conversational and concise (2-3 sentences maximum).`;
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
6. Keep the answer conversational, direct, and concise (2-4 sentences maximum).`;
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

  let text = '';
  try {
    text = await callDeepSeek(prompt, false);
  } catch (deepseekError) {
    console.warn('DeepSeek failed, falling back to Gemini:', deepseekError.message);
    text = await callGemini(prompt, false);
  }

  return { answer: text.trim() };
});

// ============================================
// ONE-TIME MIGRATION: Add ownerUid + coOwnerUids to all listings
// ============================================
exports.migrateAddOwnerFields = functions.https.onCall(async (data, context) => {
  if (!isAdmin(context)) throw new functions.https.HttpsError('permission-denied', 'Admin access required.');

  try {
    const dirsSnapshot = await admin.firestore().collection('directories').get();
    let updated = 0;
    let skipped = 0;
    let totalListings = 0;
    let totalDirectories = 0;

    for (const dirDoc of dirsSnapshot.docs) {
      const d = dirDoc.data();
      const listings = d.listings || [];
      if (listings.length === 0) continue;

      totalDirectories++;
      let mutated = false;
      const newListings = listings.map(listing => {
        totalListings++;
        const hasOwnerUid = Object.prototype.hasOwnProperty.call(listing, 'ownerUid');
        const hasCoOwners = Object.prototype.hasOwnProperty.call(listing, 'coOwnerUids');

        if (hasOwnerUid && hasCoOwners) {
          skipped++;
          return listing;
        }

        mutated = true;
        updated++;
        return {
          ...listing,
          ownerUid: hasOwnerUid ? listing.ownerUid : null,
          coOwnerUids: hasCoOwners ? listing.coOwnerUids : []
        };
      });

      if (mutated) {
        await dirDoc.ref.update({ listings: newListings });
      }
    }

    console.log(`Migration complete: ${updated} updated, ${skipped} skipped, ${totalListings} total listings across ${totalDirectories} directories`);

    return {
      success: true,
      updated,
      skipped,
      totalListings,
      totalDirectories,
      message: `Added ownerUid + coOwnerUids to ${updated} listings. ${skipped} already had them.`
    };
  } catch (error) {
    console.error('Migration failed:', error);
    throw new functions.https.HttpsError('internal', error.message);
  }
});

// ============================================
// ADMIN CLAIMS MANAGEMENT (NEW)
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
    const updatedListings = listings.map(l => {
      if (l.id === listingId || l.slug === listingId) {
        return { ...l, ownerUid: ownerUid, verified: true };
      }
      return l;
    });

    await dirRef.update({ listings: updatedListings });
    await admin.firestore().collection('claims').doc(claimId).update({ 
      status: 'approved', 
      approvedAt: new Date().toISOString() 
    });

    return { success: true };
  } catch (error) {
    throw new functions.https.HttpsError('internal', error.message);
  }
});

// ============================================
// DYNAMIC AI IMAGE GENERATION FOR OWNER DIRECTORIES
// ============================================
exports.generateDynamicDirectoryImage = functions.runWith({ timeoutSeconds: 120 }).https.onCall(async (data, context) => {
  const { niche, exactLocation, county } = data;
  if (!niche || !exactLocation) {
    throw new functions.https.HttpsError('invalid-argument', 'Niche and exact location are required.');
  }

  try {
    const prompt = `A realistic, beautiful, high-quality local photo of a ${niche} in ${exactLocation}, ${county}, Kenya. Natural lighting, professional photography.`;
    const encodedPrompt = encodeURIComponent(prompt);
    
    const randomSeed = Math.floor(Math.random() * 1000000);
    const imageUrl = `https://image.pollinations.ai/prompt/${encodedPrompt}?width=1200&height=800&nologo=true&seed=${randomSeed}`;

    const altTextPrompt = `Write a short, descriptive, SEO-friendly alt text (max 15 words) for an image of a ${niche} in ${exactLocation}, ${county}. Output ONLY the string.`;
    
    let altText = `${niche} in ${exactLocation}, ${county}`;
    try {
      altText = await callDeepSeek(altTextPrompt);
    } catch (e) {
      altText = await callGemini(altTextPrompt);
    }

    return {
      success: true,
      imageUrl: imageUrl,
      altText: altText.trim()
    };

  } catch (error) {
    console.error('Dynamic image generation failed:', error);
    throw new functions.https.HttpsError('internal', error.message);
  }
});