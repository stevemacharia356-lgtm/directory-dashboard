# KNOWLEDGE.md — KEDIRECTORY DASHBOARD V3.2 (COMPLETE)

## PROJECT OVERVIEW
Vanilla JS mobile-friendly dashboard for managing directory listings and business pages. Connects to same Firestore and Storage as the engine. Deployed to admin-dashboard-dc821.web.app. Public site at kedirectory.co.ke.

## STACK
Vanilla HTML/CSS/JS + Firebase SDK (Auth, Firestore, Storage, Functions) + Firebase Hosting

## URL
admin-dashboard-dc821.web.app

## TABS
1. Directories — Manage directory pages (create, edit, publish, delete)
2. Business Pages — Manage standalone business pages (create, edit, publish, delete)
3. Claims — Review and approve business owner claims
4. Build Status — Trigger builds, view deployment status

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
- **Mechanism:** `functions/index.js` includes `callDeepSeek()`, `callGemini()`, and a unified `callAI()` wrapper.
- **Timeouts:** All AI functions use `.runWith({ timeoutSeconds: 120 })` to prevent 60s cutoffs. `runOwnerUpdatePipeline` uses 300s because it chains 3 AI calls.

## 🧠 SEMANTIC INDEX & PURE AI SEARCH (V2.7)
- **The Brain:** `rebuildSemanticIndex` builds a JSON file containing category, location, URL, price, amenities, AND sample phone numbers. Saved to `system/semantic_index`.
- **Pure AI Reasoning:** The Homepage chatbot sends the ENTIRE JSON index to DeepSeek.
- **Conversation Memory:** The ChatWidget sends the last 5 messages (`chatHistory`) to the backend, allowing the AI to understand context.
- **Clickable Links:** The AI is strictly prompted to output HTML `<a>` tags for phone numbers (`tel:`), WhatsApp (`wa.me`), and business pages.

## 🔒 SECURITY & OWNER PREPARATION (V3.2 - COMPLETE)
- **Custom Admin Claims:** The Admin is identified via a secure custom claim (`admin: true`) set on the Auth token. This avoids hardcoded UID limits.
- **Admin UID:** `heFanMcMYmez1ygwy1wDsga7OEv1`
- **Admin Email:** `stevemacharia356@gmail.com`
- **Firestore Rules:** Owners can only update their own listing's `listings` array. Only Admins can create/delete directories. The `claims` collection is strictly locked down.
- **Cloud Functions (Claims):**
  - `adminGetClaims` (Admin only): Safely fetches pending claims from the server.
  - `adminApproveClaim` (Admin only): Assigns `ownerUid`, sets `verified: true`, `trialStartedAt`, `trialEndsAt` (14 days), `aiUpdateCount: 0`, `aiUpdateResetAt` (next month).
  - `setAdminClaim` (Admin only, UID + Email guard): Failsafe to reset the custom claim.
- **Schema Prep:** All listings have `ownerUid: null` and `coOwnerUids: []` by default.
- **The Claim Workflow:** Unclaimed listings (`ownerUid: null`) show a Claim button on the public site. Once approved via the Admin Dashboard, the listing is linked to the owner and shows a blue checkmark.

## 🆕 OWNER EDIT SYSTEM (V3.2 - NEW)
The Owner Dashboard now includes two new Cloud Functions to support owner editing:

**`sanitizeOwnerInput`** (Typo Catcher)
- Called before saving edits.
- Uses DeepSeek/Gemini to check for typos, capitalization, and grammar errors.
- Returns corrected text and a list of issues.
- Owner can accept or reject corrections.

**`runOwnerUpdatePipeline`** (Smart AI Orchestrator)
- Called after data is saved.
- Compares old vs new listing data.
- AI-triggering fields: `name`, `summary`, `phone`, `phoneDisplay`, `whatsapp`, `directions`, `hours`, `nicheSpecific`.
- Non-AI fields: `email`, `website`, `socialLinks` (saved but do not trigger AI).
- If AI-triggering fields changed → runs Summary → FAQs → Blog (in order).
- Enforces quota: 5 AI runs/month per listing (resets 1st of every month).
- Admin can override the quota.
- Increments `aiUpdateCount`, stores `aiUpdateResetAt`.

## AI ASSISTANT (V2.7 - CONVERSATIONAL + PREMIUM SLOTS)
- **Cloud Function:** `askDirectoryAssistant`.
- **Listing Mode:** Reads ONLY the specific listing's data. Uses DeepSeek to format clickable phone/WhatsApp buttons.
- **Directory Mode:** Reads ALL listings in the directory. Uses DeepSeek to compare prices/amenities.
- **Homepage Mode:** Reads the `semantic_index` JSON to match category/location.
- **THE DIRECTOR RULE (Monetization Ready):** If a user asks for "contacts":
  - If 1-3 listings exist, it lists them all.
  - If 4+ listings exist, it lists ONLY the FIRST 3 (Premium slots) and adds a clickable link to "View Full Directory".

## CLOUD FUNCTIONS (16 TOTAL)
1. `processImage` — Converts images to WebP.
2. `triggerPublish` — GitHub repository_dispatch proxy.
3. `rebuildSemanticIndex` — Builds the JSON "Brain" file.
4. `getNicheFields` — AI generates clean fields.
5. `generateLocationDescription` — Generates max 100 words.
6. `generateBusinessSummary` — Generates summaries with EEAT rules.
7. `generateBlog` — Generates blogs with niche tone rules.
8. `generateFAQs` — Generates exactly 3 Q&As.
9. `generatePhotoAltText` — AI Vision. Generates ≤15-word alt text.
10. `generateNicheLayout` — Generates `directoryCard` and `listingPage` JSON.
11. `askDirectoryAssistant` — Conversational RAG assistant.
12. `adminGetClaims` — Securely fetches pending claims.
13. `adminApproveClaim` — Securely approves claims + starts trial.
14. `setAdminClaim` — One-time failsafe to set custom claim (UID+Email guard).
15. `sanitizeOwnerInput` — AI typo catcher for owner edits.
16. `runOwnerUpdatePipeline` — Smart AI orchestrator (5/month per listing).

**REMOVED (dormant in Firebase but deleted from code):**
- `migrateAddOwnerFields` — Ran once, no longer needed.
- `generateDynamicDirectoryImage` — Deprecated with Phase 1.

## FOLDER STRUCTURE

directory-dashboard/
├── index.html — Login page
├── dashboard.html — Main dashboard with 4 tabs
├── css/styles.css — Dashboard styles
├── js/firebase-config.js — Firebase initialization
├── js/auth.js — Auth state
├── js/utils.js — Slug generation, validation
├── js/form-engine.js — NICHE_FIELDS + renderNicheForm + AI field helpers
├── js/image-upload.js — Direct upload with compression
├── js/directories.js — Directory management
├── js/listings.js — Listing form with ownerUid: null default
├── js/business.js — Business pages
├── js/publish.js — Publish button
├── js/claims.js — Claims tab (uses adminGetClaims)
├── functions/index.js — 16 Cloud Functions
├── firebase.json — Hosting + Firestore rules config
├── firestore.rules — Security rules
├── storage.rules — Storage rules
└── DASHBOARD-KNOWLEDGE.md — This file


## WORKFLOW
1. Login at admin-dashboard-dc821.web.app
2. Create directory — type niche, location, county, sub-county
3. Generate location description (Short, 2 paragraphs)
4. Add listings — dynamic form per niche
5. Generate summary/blog/FAQs with AI
6. Upload photos — alt text can be generated per image
7. Save as draft or publish
8. Approve Claims in the new Claims tab
9. Trigger build → engine rebuilds → live at kedirectory.co.ke
