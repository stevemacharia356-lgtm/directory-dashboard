# KNOWLEDGE.md — KEDIRECTORY DASHBOARD V2.6 (COMPLETE)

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

## 🚀 AI ENGINE SYSTEM (V2.2) — DEEPSEEK PRIMARY + GEMINI FALLBACK
- **Primary AI:** DeepSeek (Handles 99% of requests). Cheaper, Context Caching, better reasoning.
- **Backup AI:** Gemini (Takes over instantly if DeepSeek fails).
- **Mechanism:** `functions/index.js` includes `callDeepSeek()` and `callGemini()` helpers.

## 🧠 SEMANTIC INDEX & PURE AI SEARCH (V2.6)
- **The Brain:** `rebuildSemanticIndex` builds a JSON file containing category, location, URL, price, amenities, AND sample phone numbers. Saved to `system/semantic_index`.
- **Pure AI Reasoning:** The Homepage chatbot sends the ENTIRE JSON index to DeepSeek.
- **Conversation Memory:** The ChatWidget sends the last 4 messages (`chatHistory`) to the backend, allowing the AI to understand context (e.g., "what is their contact?").
- **Clickable Links:** The AI is strictly prompted to output HTML `<a>` tags for phone numbers (`tel:`), WhatsApp (`wa.me`), and business pages.
- **Auto-Rebuild Triggers:** The Semantic Index is rebuilt automatically whenever a directory or listing is created, updated, published, unpublished, or deleted.

## DASHBOARD AI GENERATION (V2.3)
- **Edit Mode Generation:** "Generate Location Description" and "Generate Global FAQs" buttons are available in **Edit Mode** for existing directories.
- **Global FAQ Generation:** Reuses the `generateFAQs` Cloud Function. Clicking "Save FAQs" persists them.

## AI FAQ GENERATOR (V1.9)
- **Cloud Function:** `generateFAQs`.
- **Where:** Button on the listing form in `js/listings.js` and directory edit form.
- **Output:** Exactly 3 FAQs — `[{question, answer}]`.

## AI PHOTO ALT TEXT (V1.9)
- **Cloud Function:** `generatePhotoAltText`.
- **Modes:** Hero image, Thumbnail, Gallery photos (auto on upload).
- **Output:** A single ≤15-word SEO/accessibility-friendly alt text string.

## STRICT AI RULES (V2.1)
- **Niche Fields:** No location fields, no Yes/No toggles, no "Other" options, no Price fields.
- **Safety Filter:** `js/form-engine.js` strips out any field containing "price", "cost", "rate", or "fee".
- **Location Description:** Strict MAX 100 words, 2 paragraphs.
- **Business Summary:** 60-100 words.
- **Blog Generator:** 400-600 words, EEAT rules.
- **FAQ Generator:** Exactly 3 Q&As. Output JSON only.

## AI ASSISTANT (V2.6 - CONVERSATIONAL + PREMIUM SLOTS)
- **Cloud Function:** `askDirectoryAssistant`.
- **Listing Mode:** Reads ONLY the specific listing's data. Uses DeepSeek for intelligent reasoning.
- **Directory Mode:** Reads ALL listings in the directory. Uses DeepSeek to compare prices/amenities.
- **Homepage Mode:** Reads the `semantic_index` JSON to match category/location.
- **Conversation Memory:** The chat sends the last 4 messages (`chatHistory`) so the AI understands follow-ups (e.g., "what is their contact?").
- **Clickable Links:** The AI formats business names, phone numbers (`tel:`), and WhatsApp links as clickable HTML buttons.
- **THE DIRECTOR RULE (Monetization Ready):** If a user asks for "contacts":
  - If 1-3 listings exist, it lists them all.
  - If 4+ listings exist, it lists ONLY the FIRST 3 (Premium slots) and adds a clickable link to "View Full Directory" with the exact `https://kedirectory.co.ke/{directory-slug}/` URL.
- **CRUCIAL FRONTEND RULE:** The `ChatWidget.astro` MUST send the `directory` slug in the `contextData` payload so the AI can construct the full absolute URL.

## BUTTON LOCKING & TAB MEMORY
All buttons disable during operation. Dashboard remembers active tab (Published/Drafts).

## FOLDER STRUCTURE
directory-dashboard/
├── index.html — Login page
├── dashboard.html — Main dashboard with 3 tabs
├── css/styles.css — Dashboard styles
├── js/firebase-config.js — Firebase initialization
├── js/auth.js — Auth state
├── js/utils.js — Slug generation, validation
├── js/form-engine.js — NICHE_FIELDS + calls both AI functions + saves fields + layout
├── js/image-upload.js — Direct upload with compression; auto alt-text helper
├── js/directories.js — Directory management; includes autoRebuildIndex(), global FAQ generation
├── js/listings.js — Listing form with summary/blog generators; includes autoRebuildIndex()
├── js/business.js — Business pages with gallery
├── js/publish.js — Publish button; includes autoRebuildIndex()
├── functions/index.js — 11 Cloud Functions (DeepSeek primary, Gemini fallback)
├── firebase.json — Hosting + Firestore rules config
├── firestore.rules — Security rules
└── KNOWLEDGE.md — This file

## CLOUD FUNCTIONS (11 TOTAL)
1. processImage — Converts images to WebP.
2. triggerPublish — GitHub repository_dispatch proxy.
3. rebuildSemanticIndex — Builds the JSON "Brain" file (now includes phone numbers).
4. getNicheFields — AI generates clean fields.
5. generateLocationDescription — Generates max 100 words.
6. generateBusinessSummary — Generates summaries with EEAT rules.
7. generateBlog — Generates blogs with niche tone rules.
8. askDirectoryAssistant — Conversational RAG assistant (Clickable links + Director Rule).
9. generateNicheLayout — Generates `directoryCard` and `listingPage` JSON.
10. generateFAQs — Generates exactly 3 Q&As.
11. generatePhotoAltText — AI Vision. Generates ≤15-word alt text.

## SECURITY
- Firestore rules: public read, write only authenticated admin
- Collections: directories, businesses, nicheFields, system
- AI Keys: Stored securely in Firebase Runtime Config.

## WORKFLOW
1. Login at admin-dashboard-dc821.web.app
2. Create directory — type niche, location, county, sub-county
3. Generate location description (Short, 2 paragraphs)
4. Add listings — dynamic form per niche
5. Generate summary/blog/FAQs with AI
6. Upload photos — alt text can be generated per image
7. Save as draft or publish
8. Trigger build → engine rebuilds → live at kedirectory.co.ke