# KNOWLEDGE.md — KEDIRECTORY DASHBOARD V2.3 (COMPLETE)

## PROJECT OVERVIEW
Vanilla JS mobile-friendly dashboard for managing directory listings and business pages. Connects to same Firestore and Storage as the engine. Deployed to admin-dashboard-dc821.web.app. Public site at kedirectory.co.ke.

## STACK
Vanilla HTML/CSS/JS + Firebase SDK (Auth, Firestore, Storage, Functions) + Firebase Hosting

## URL
admin-dashboard-dc821.web.app

## TABS
1. Directories — Manage directory pages (create, edit, publish, delete)
2. Business Pages — Manage standalone business pages (create, edit, publish, delete)
3. Build Status — Trigger builds, view deployment status

## DYNAMIC NICHES (UNLIMITED) & FIRESTORE PERSISTENCE
Niche type is a text input. Type ANY business type.
AI generates the correct form fields automatically via `getNicheFields`.
**Custom Niche Persistence:** The field definitions are saved to Firestore (`nicheFields/{nicheSlug}`) so they NEVER regenerate when you edit the listing later.

## AI LAYOUT ENGINE (V1.8)
The Dashboard now generates TWO things for every custom niche:
1. **Fields:** Data inputs via `getNicheFields`.
2. **Layout:** UI blueprint (`directoryCard`, `listingPage`) via `generateNicheLayout`.
Both are saved to Firestore (`nicheFields/{nicheSlug}`).

### How the Dashboard Does It:
- `js/form-engine.js` calls `getNicheFields`, then `generateNicheLayout`.
- The returned `layout` is saved under the `layout` key.
- Once saved, it never regenerates, so the layout is permanent.

## 🚀 AI ENGINE SYSTEM (V2.2) — DEEPSEEK PRIMARY + GEMINI FALLBACK
To maximize intelligence and minimize cost, the AI architecture has been upgraded:
- **Primary AI:** DeepSeek (Handles 99% of requests). It is cheaper, has Context Caching, and is better at reasoning/comparisons.
- **Backup AI:** Gemini (Takes over instantly if DeepSeek fails).
- **Mechanism:** `functions/index.js` includes `callDeepSeek()` and `callGemini()` helpers. All AI functions attempt DeepSeek first, then Gemini.
- **Configuration:** Keys stored in Firebase Runtime Config.

## 🧠 SEMANTIC INDEX & HYBRID SEARCH (V2.3)
To scale to 2,000+ pages flawlessly and cheaply, the Homepage AI uses a Hybrid Search:
1. **The Brain:** A Cloud Function (`rebuildSemanticIndex`) builds a single JSON file containing the category, location, URL, price, and amenities for every directory. It is saved to `system/semantic_index`.
2. **Keyword Filter (JS):** When a user searches, `askDirectoryAssistant` scans this index using `Array.filter()` for exact matches. This runs in milliseconds and costs $0.
3. **AI Reasoning:** If the code finds matches, ONLY those matches are sent to DeepSeek to write the answer.
4. **Semantic Fallback:** If zero matches are found (e.g., "cheap place to sleep"), the full JSON index is sent to DeepSeek to reason about intent.
- **CRUCIAL RULE:** We NEVER send the entire Firestore database to the AI. We only send pre-filtered matches or the optimized JSON index.

## DASHBOARD AI GENERATION (V2.3)
- **Edit Mode Generation:** "Generate Location Description" and "Generate Global FAQs" buttons are available in **Edit Mode** for existing directories.
- **Global FAQ Generation:** Reuses the `generateFAQs` Cloud Function but passes the directory's niche and location as a pseudo-listing object. Clicking "Save FAQs" persists them.
- **Chatbot Database Check:** The `askDirectoryAssistant` (Homepage mode) strictly checks `d.status === 'published'` and uses the internal `d.directory` field for generating URLs.
- **Automated Semantic Index Updates:** The Semantic Index is now auto-rebuilt via `rebuildSemanticIndex` whenever a directory or listing is created, updated, published, unpublished, or deleted. This is triggered seamlessly in `js/directories.js`, `js/listings.js`, and `js/publish.js`.

## AI FAQ GENERATOR (V1.9)
- **Cloud Function:** `generateFAQs`.
- **Where:** Button on the listing form in `js/listings.js` and directory edit form.
- **Trigger:** Manual. Clicking the button generates 3 Q&As.
- **Inputs read by AI:** name, niche, location, summary, `nicheSpecific` fields, and generated blog body.
- **Output:** Exactly 3 FAQs — `[{question, answer}]`.
- **Persistence:** FAQs are stored on the document when "Save" is clicked.

## AI PHOTO ALT TEXT (V1.9)
- **Cloud Function:** `generatePhotoAltText` (Gemini Vision + DeepSeek Fallback — receives `imageBase64` + `mimeType`).
- **Three modes:** Hero image (button), Thumbnail (button), Gallery photos (auto on upload).
- **Output:** A single ≤15-word SEO/accessibility-friendly alt text string.

## STRICT AI RULES (V2.1)
- **Niche Fields:** No location fields, no Yes/No toggles, no "Other" options, no Price fields.
- **Safety Filter:** `js/form-engine.js` strips out any field containing "price", "cost", "rate", or "fee".
- **Location Description:** Strict MAX 100 words, 2 paragraphs.
- **Business Summary:** 60-100 words.
- **Blog Generator:** 400-600 words, EEAT rules.
- **Layout Generation:** Must follow the UX rules (Decision facts first, Deep content last, Compact cards).
- **FAQ Generator (V1.9):** Exactly 3 Q&As. Must use only provided context. Must not invent facts. Output JSON only.
- **Alt Text Generator (V1.9):** Max 15 words. Describe only what is visible. Output the alt text string only.

## AI ASSISTANT (V2.3)
- **Cloud Function:** `askDirectoryAssistant`.
- **RAG System:** AI acts as a Retrieval-Augmented Generation assistant.
- **Listing Mode:** Reads ONLY the specific listing's data. Uses DeepSeek for intelligent reasoning.
- **Directory Mode:** Reads ALL listings in the directory AND related directories. Uses DeepSeek to compare prices/amenities.
- **Homepage Mode (V2.3):** Hybrid Search (Keyword filter -> DeepSeek -> Semantic fallback).

## PRICE CATEGORIES
Budget, Mid-range, Premium, Luxury — dropdown. Exact numeric price optional.

## BUSINESS PAGES (V1.5 COMPLETE)
Business pages have all features: verified toggle, photo gallery with categories, target keyword, standout feature, owner story, AI blog generator, FAQs, opening hours, services.

## REQUIRED FIELDS (MINIMAL)
- Directory: Niche and location only
- Listing: Business name only
- Business page: Name and location only
- Everything else optional

## BUTTON LOCKING
All buttons disable during operation. Prevents duplicate saves.

## TAB MEMORY
Dashboard remembers active tab (Published/Drafts). After delete, publish, or unpublish, stays on the same tab.

## FOLDER STRUCTURE
directory-dashboard/
├── index.html — Login page
├── dashboard.html — Main dashboard with 3 tabs
├── css/styles.css — Dashboard styles
├── js/firebase-config.js — Firebase initialization
├── js/auth.js — Auth state
├── js/utils.js — Slug generation, validation
├── js/form-engine.js — NICHE_FIELDS + calls both AI functions + saves fields + layout
├── js/image-upload.js — Direct upload with compression; auto alt-text helper (V1.9)
├── js/directories.js — Directory management; includes autoRebuildIndex(), global FAQ generation (V2.3)
├── js/listings.js — Listing form with summary/blog generators; includes autoRebuildIndex() (V2.3)
├── js/business.js — Business pages with gallery
├── js/publish.js — Publish button; includes autoRebuildIndex() (V2.3)
├── functions/index.js — 11 Cloud Functions (DeepSeek primary, Gemini fallback, semantic index)
├── firebase.json — Hosting + Firestore rules config
├── firestore.rules — Security rules (includes nicheFields, system)
└── KNOWLEDGE.md — This file

## CLOUD FUNCTIONS (11 TOTAL)
1. processImage — Storage trigger, converts images to WebP.
2. triggerPublish — GitHub repository_dispatch proxy.
3. rebuildSemanticIndex (V2.3) — Builds the JSON "Brain" file in Firestore.
4. getNicheFields — AI generates clean fields.
5. generateLocationDescription — Generates max 100 words / 2 paragraphs.
6. generateBusinessSummary — Generates summaries with EEAT rules.
7. generateBlog — Generates blogs with niche tone rules.
8. askDirectoryAssistant — RAG AI assistant (Hybrid Search).
9. generateNicheLayout — Generates `directoryCard` and `listingPage` JSON.
10. generateFAQs (V1.9) — Generates exactly 3 Q&As.
11. generatePhotoAltText (V1.9) — AI Vision. Generates ≤15-word alt text.

## BACKFILLING EXISTING NICHES
If a niche was created before V1.8, it will not have a `layout`. You can run a one-time script in the browser console to generate layouts for all existing niches.

## SECURITY
- Firestore rules: public read, write only authenticated admin
- Collections: directories, businesses, nicheFields, system
- Firebase Auth: single admin
- AI Keys: Stored securely in Firebase Runtime Config (Gemini + DeepSeek).

## WORKFLOW
1. Login at admin-dashboard-dc821.web.app
2. Create directory — type niche, location, county, sub-county
3. Generate location description (Short, 2 paragraphs)
4. Add listings — dynamic form per niche (generates fields + layout)
5. Generate summary/blog/FAQs with AI (FAQs save on Save Listing)
6. Upload photos — alt text can be generated per image
7. Save as draft or publish
8. Trigger build → engine rebuilds → live at kedirectory.co.ke