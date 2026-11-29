# KNOWLEDGE.md — KEDIRECTORY DASHBOARD V2.8 (COMPLETE)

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

## 🧠 SEMANTIC INDEX & PURE AI SEARCH (V2.7)
- **The Brain:** `rebuildSemanticIndex` builds a JSON file containing category, location, URL, price, amenities, AND sample phone numbers. Saved to `system/semantic_index`.
- **Pure AI Reasoning:** The Homepage chatbot sends the ENTIRE JSON index to DeepSeek.
- **Conversation Memory:** The ChatWidget sends the last 5 messages (`chatHistory`) to the backend, allowing the AI to understand context (e.g., "what is their contact?").
- **Clickable Links:** The AI is strictly prompted to output HTML `<a>` tags for phone numbers (`tel:`), WhatsApp (`wa.me`), and business pages.
- **Auto-Rebuild Triggers:** The Semantic Index is rebuilt automatically whenever a directory or listing is created, updated, published, unpublished, or deleted.

## 🔒 SECURITY & OWNER PREPARATION (V2.8 - NEW)
To prepare for the Business Owner Dashboard, strict security rules have been deployed:
- **Firestore Rules:** Admin (`heFanMcMYmez1ygwy1wDsga7OEv1`) has full write access. Public has read access. Authenticated users (future owners) can ONLY update the `listings` array, and cannot modify core directory fields. New collections (`ownerInvites`, `claimRequests`, `directoryRequests`) are locked down.
- **Storage Rules:** Public can read images. Admin can write anywhere. Future owners can only write to `owners/{uid}/`.
- **Cloud Function Guards:** All AI functions (`generateBusinessSummary`, `generateBlog`, etc.) now include an `ownerUid` check. Owners can only generate content for their own listings. Admin bypasses this check.
- **Schema Prep:** All existing listings now have `ownerUid: null` and `coOwnerUids: []` by default, ready for claiming.

## AI ASSISTANT (V2.7 - CONVERSATIONAL + PREMIUM SLOTS)
- **Cloud Function:** `askDirectoryAssistant`.
- **Listing Mode:** Reads ONLY the specific listing's data. Uses DeepSeek to format clickable phone/WhatsApp buttons.
- **Directory Mode:** Reads ALL listings in the directory. Uses DeepSeek to compare prices/amenities.
- **Homepage Mode:** Reads the `semantic_index` JSON to match category/location.
- **Conversation Memory:** The chat sends the last 5 messages (`chatHistory`) so the AI understands follow-ups.
- **Clickable Links:** The AI formats business names, phone numbers (`tel:`), and WhatsApp links as clickable HTML buttons.
- **THE DIRECTOR RULE (Monetization Ready):** If a user asks for "contacts":
  - If 1-3 listings exist, it lists them all.
  - If 4+ listings exist, it lists ONLY the FIRST 3 (Premium slots) and adds a clickable link to "View Full Directory" with the exact `https://kedirectory.co.ke/{directory-slug}/` URL.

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
├── functions/index.js — 12 Cloud Functions (DeepSeek primary, Gemini fallback, Owner Guards)
├── firebase.json — Hosting + Firestore rules config
├── firestore.rules — Security rules
├── storage.rules — Storage security rules
└── KNOWLEDGE.md — This file

## CLOUD FUNCTIONS (12 TOTAL)
1. processImage — Converts images to WebP.
2. triggerPublish — GitHub repository_dispatch proxy (Admin Only).
3. rebuildSemanticIndex — Builds the JSON "Brain" file (Admin Only).
4. getNicheFields — AI generates clean fields.
5. generateLocationDescription — Generates max 100 words.
6. generateBusinessSummary — Generates summaries with EEAT rules (Owner Guarded).
7. generateBlog — Generates blogs with niche tone rules (Owner Guarded).
8. askDirectoryAssistant — Conversational RAG assistant (Clickable links + Director Rule).
9. generateNicheLayout — Generates `directoryCard` and `listingPage` JSON.
10. generateFAQs — Generates exactly 3 Q&As (Owner Guarded).
11. generatePhotoAltText — AI Vision. Generates ≤15-word alt text (Owner Guarded).
12. migrateAddOwnerFields — One-time migration to add `ownerUid` and `coOwnerUids` to listings.

## WORKFLOW
1. Login at admin-dashboard-dc821.web.app
2. Create directory — type niche, location, county, sub-county
3. Generate location description (Short, 2 paragraphs)
4. Add listings — dynamic form per niche
5. Generate summary/blog/FAQs with AI
6. Upload photos — alt text can be generated per image
7. Save as draft or publish
8. Trigger build → engine rebuilds → live at kedirectory.co.ke