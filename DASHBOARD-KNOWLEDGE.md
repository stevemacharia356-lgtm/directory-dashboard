# KNOWLEDGE.md — KEDIRECTORY DASHBOARD V3.4 (CURRENT STATE)

PROJECT OVERVIEW
Vanilla JS mobile-friendly dashboard for managing directory listings and business pages. Connects to same Firestore and Storage as the engine. Deployed to admin-dashboard-dc821.web.app. Public site at kedirectory.co.ke.

STACK
Vanilla HTML/CSS/JS + Firebase SDK (Auth, Firestore, Storage, Functions) + Firebase Hosting

URL
admin-dashboard-dc821.web.app

TABS
Directories — Manage directory pages (create, edit, publish, delete)
Business Pages — Manage standalone business pages (create, edit, publish, delete)
Claims — Review and approve business owner claims
Build Status — Trigger builds, view deployment status

DYNAMIC NICHES (UNLIMITED) & FIRESTORE PERSISTENCE
Niche type is a text input. Type ANY business type.
AI generates the correct form fields automatically via `getNicheFields`.
Custom Niche Persistence: The field definitions are saved to Firestore (`nicheFields/{nicheSlug}`) so they NEVER regenerate when you edit the listing later.
`js/form-engine.js` contains NO hardcoded niche arrays. It reads fields purely from `nicheFields/{nicheSlug}` (Firestore-first), identical to the Owner Dashboard and the Engine. All three systems share one source of truth.
`nicheSlug` (explicit field on the directory doc) is the authoritative key; it is used intact, never split on '-' or stripped of hyphens.

AI LAYOUT ENGINE (V1.8)
The Dashboard generates TWO things for every custom niche:
Fields: Data inputs via `getNicheFields`.
Layout: UI blueprint (`directoryCard`, `listingPage`) via `generateNicheLayout`.
Both are saved to Firestore (`nicheFields/{nicheSlug}`).
The `generateNicheLayout` prompt requires the AI to populate each section's `fields` array with exact `fieldName` strings and to use only sections the Engine renders (hero, primary_actions, photos, decision_facts, details_table, location, deep_content).
For the 5 original niches the layout is built deterministically in code (checkbox-group → decision_facts; text/number/dropdown → details_table), not by AI.

AI ENGINE SYSTEM (V2.2) — DEEPSEEK PRIMARY + GEMINI FALLBACK
Primary AI: DeepSeek (Handles 99% of requests). Cheaper, Context Caching, better reasoning.
Backup AI: Gemini (Takes over instantly if DeepSeek fails).
Mechanism: `functions/index.js` includes `callDeepSeek()`, `callGemini()`, and a unified `callAI()` wrapper.
Timeouts: All AI functions use `.runWith({ timeoutSeconds: 120 })` to prevent 60s cutoffs. `runOwnerUpdatePipeline` uses 300s because it chains 3 AI calls.

LOCATION CLARITY RULE (V3.3)
Every text-generating prompt (summary, blog, FAQs, location description, assistant, owner pipeline) contains: "If the location name is 'Hindi', it refers to the town of Hindi in Lamu County, Kenya. ALWAYS write in English, never in the Hindi language." Stored AI content only changes language when the AI actually re-runs for that listing.

SEMANTIC INDEX & PURE AI SEARCH (V2.7)
The Brain: `rebuildSemanticIndex` builds a JSON file containing category, location, URL, price, amenities, AND sample phone numbers. Saved to `system/semantic_index`.
Pure AI Reasoning: The Homepage chatbot sends the ENTIRE JSON index to DeepSeek.
Conversation Memory: The ChatWidget sends the last 5 messages (`chatHistory`) to the backend, allowing the AI to understand context.
Clickable Links: The AI is strictly prompted to output HTML `<a>` tags for phone numbers (`tel:`), WhatsApp (`wa.me`), and business pages.

SECURITY & OWNER PREPARATION (V3.4)
Custom Admin Claims: The Admin is identified via a secure custom claim (`admin: true`) set on the Auth token. This avoids hardcoded UID limits.
Admin UID (corrected 2026-12-06): `HeFAnMcMYmezlygWylwOSga7OEv1` — read from the live token probe. The previously documented UID `heFanMcMYmez1ygwy1wDsga7OEv1` was a corrupted casing and is the value that was hardcoded in the old rules.
Admin Email: `stevemacharia356@gmail.com`
Firestore Rules: `isAdmin()` is now claim-based (`request.auth.token.admin == true`) with the correct UID as a fallback, so a lost claim can never lock the admin out. Owners can only update their own listing's `listings` array. Only Admins can create/delete directories. The `claims` collection is strictly locked down.
Storage Rules: bucket-level `allow read: if true`; `isAdmin()` write is claim-based (`token.admin == true`) + correct-UID fallback; `owners/{userId}/{allPaths}` allows direct-UID write (owner uploads to their own folder).
Cloud Functions (Claims):
`adminGetClaims` (Admin only): Safely fetch pending claims from the server.
`adminApproveClaim` (Admin only): Assigns `ownerUid`, sets `verified: true`, `trialStartedAt`, `trialEndsAt` (14 days), `actionsLocked: false`, `aiUpdateCount: 0`, `aiUpdateResetAt` (next month).
`setAdminClaim` (Admin only, UID + Email guard): Failsafe to reset the custom claim.
Schema Prep: All listings have `ownerUid: null` and `coOwnerUids: []` by default.
The Claim Workflow: Unclaimed listings (`ownerUid: null`) show a Claim button on the public site. Once approved via the Admin Dashboard, the listing is linked to the owner and shows a blue checkmark.

REPO HYGIENE (V3.3)
`.gitignore` excludes `serviceAccountKey.json`, `firebase-debug.log`, and `*.backup`. The service-account private key is never committed. GitHub Actions holds its own copy via the `FIREBASE_SERVICE_ACCOUNT_BASE64` secret, so production deploys do not depend on any local machine.

OWNER EDIT SYSTEM (V3.2)
The Owner Dashboard includes two Cloud Functions to support owner editing:
`sanitizeOwnerInput` (Typo Catcher)
Called before saving edits. Payload: `{ listingId, directoryId, fields }`.
Uses DeepSeek/Gemini to check for typos, capitalization, and grammar errors.
Returns `{ hasIssues, corrected, issues }`. Owner can accept or reject corrections.
`runOwnerUpdatePipeline` (Smart AI Orchestrator)
Payload: `{ directoryId, listingId, newData }`.
The browser does NOT write Firestore directly; this function performs the single authoritative write via Admin SDK, then runs AI.
Compares old vs new listing data.
AI-triggering fields: `name`, `summary`, `phone`, `phoneDisplay`, `whatsapp`, `directions`, `hours`, `nicheSpecific`.
Non-AI fields: `email`, `website`, `socialLinks`, `gallery` (saved but do not trigger AI).
If AI-triggering fields changed → runs Summary → FAQs → Blog (in order).
Enforces quota: 5 AI runs/month per listing (resets 1st of every month).
Admin can override the quota.
Increments `aiUpdateCount`, stores `aiUpdateResetAt`.

ADMIN LISTING SAVE PRESERVATION (V3.4)
`js/listings.js` `saveListing` now spreads a deep copy of the stored listing before overriding the edited fields, so `trialStartedAt`, `trialEndsAt`, `actionsLocked`, `aiUpdateCount`, `aiUpdateResetAt`, `gallery`, and any future field survive every admin save. Previously an admin save replaced the whole listing object and silently wiped these fields. Verified by probe: after an admin save on a claimed listing, `actionsLocked:null`, a past `trialEndsAt`, and `verified:true` all remained intact.
The admin photo-gallery UI and its handlers were REMOVED from `js/listings.js`. Admin can still upload a thumbnail (client-side, `directories/` path) and generate alt text for that thumbnail. Owner gallery photos are uploaded from the Owner Dashboard via the `uploadOwnerGalleryPhoto` callable, not from admin.

AI ASSISTANT (V2.7 - CONVERSATIONAL + PREMIUM SLOTS)
Cloud Function: `askDirectoryAssistant`.
Listing Mode: Reads ONLY the specific listing's data. Uses DeepSeek to format clickable phone/WhatsApp buttons.
Directory Mode: Reads ALL listings in the directory. Uses DeepSeek to compare prices/amenities.
Homepage Mode: Reads the `semantic_index` JSON to match category/location.
THE DIRECTOR RULE (Monetization Ready): If a user asks for "contacts":
If 1-3 listings exist, it lists them all.
If 4+ listings exist, it lists ONLY the FIRST 3 (Premium slots) and adds a clickable link to "View Full Directory".

CLOUD FUNCTIONS (17 TOTAL)
`processImage` — Converts images to WebP (only fires on paths containing `-raw.`; not used by client uploads).
`triggerPublish` — GitHub repository_dispatch proxy.
`rebuildSemanticIndex` — Builds the JSON "Brain" file.
`getNicheFields` — AI generates clean fields. Never generates Name/Description/Phone/Email/Website/Social/Location fields; niche-specific fields only.
`generateLocationDescription` — Generates max 100 words.
`generateBusinessSummary` — Generates summaries with EEAT rules.
`generateBlog` — Generates blogs with niche tone rules.
`generateFAQs` — Generates exactly 3 Q&As.
`generatePhotoAltText` — AI Vision. Generates ≤15-word alt text. Standalone; still requires `listingId`+`directoryId` and 400s without them. Owner gallery alt is now generated inside `uploadOwnerGalleryPhoto` instead.
`generateNicheLayout` — Generates `directoryCard` and `listingPage` JSON with populated `fields` arrays.
`askDirectoryAssistant` — Conversational RAG assistant.
`adminGetClaims` — Securely fetches pending claims.
`adminApproveClaim` — Securely approves claims + starts trial.
`setAdminClaim` — One-time failsafe to set custom claim (UID+Email guard).
`sanitizeOwnerInput` — AI typo catcher for owner edits.
`runOwnerUpdatePipeline` — Smart AI orchestrator (5/month per listing).
`uploadOwnerGalleryPhoto` — (added 2026-12-06) v1 onCall, `runWith({timeoutSeconds:120})`, default region us-central1. Verifies ownership via `verifyListingOwnership` (so it now receives `listingId`+`directoryId`, which fixed the prior 400), generates alt with the existing `callAI` image recipe, writes the compressed bytes via the ADMIN SDK to `owners/{uid}/galleries/{slug}/...` on bucket `directory-engine-7a41f.firebasestorage.app`, returns `{url, altText}`. The Admin SDK write bypasses Storage Security Rules.

REMOVED (deleted from code and dormant in Firebase):
`migrateAddOwnerFields` — Ran once, no longer needed.
`generateDynamicDirectoryImage` — Deprecated with Phase 1.
Admin photo-gallery UI + handlers in `js/listings.js` — removed 2026-12-06.

FOLDER STRUCTURE
directory-dashboard/
├── index.html — Login page
├── dashboard.html — Main dashboard with 4 tabs
├── css/styles.css — Dashboard styles
├── js/firebase-config.js — Firebase initialization
├── js/auth.js — Auth state
├── js/utils.js — Slug generation, validation
├── js/form-engine.js — renderNicheForm + AI field helpers; NO hardcoded niche arrays; Firestore-first
├── js/image-upload.js — Direct upload with compression (thumbnail path only now)
├── js/directories.js — Directory management
├── js/listings.js — Listing form; admin gallery UI removed; saveListing preserves stored trial/quota/lock/gallery fields via deep-copy spread
├── js/business.js — Business pages
├── js/publish.js — Publish button
├── js/claims.js — Claims tab; null-guarded rendering via setClaimsHtml
├── functions/index.js — 17 Cloud Functions
├── firebase.json — Hosting + Firestore + Storage rules config (storage block pins bucket `directory-engine-7a41f.firebasestorage.app`)
├── firestore.rules — Security rules (claim-based isAdmin)
├── storage.rules — Storage rules (claim-based isAdmin + public read + owners/{userId}/{allPaths})
└── DASHBOARD-KNOWLEDGE.md — This file

WORKFLOW
Login at admin-dashboard-dc821.web.app
Create directory — type niche, location, county, sub-county
Generate location description (Short, 2 paragraphs)
Add listings — dynamic form per niche
Generate summary/blog/FAQs with AI
Upload thumbnail — alt text can be generated for the thumbnail (admin gallery UI removed; owner gallery photos are uploaded from the Owner Dashboard via `uploadOwnerGalleryPhoto`)
Save as draft or publish
Approve Claims in the new Claims tab
Trigger build → engine rebuilds → live at kedirectory.co.ke

CURRENT DATA STATE (V3.3)
The 5 original niches have matching `fields`, `layout`, and listing data; their pages render Quick Facts and Details correctly.
Custom niches created before the field regeneration hold original field names in their stored `layout` and in unedited listing data, while their stored `fields` carry regenerated names. On those niches the dashboards show empty niche forms until the listing is re-saved, and the public page renders the stored data through the Engine fallback. Re-saved custom-niche listings carry regenerated names in data and render through the same fallback.

OPERATIONAL NOTES
Deploy timeout on flaky/IPv6 networks: run `set NODE_OPTIONS=--dns-result-order=ipv4first` in the same CMD window, then deploy.
Functions-deploy discovery/load timeout ("User code failed to load ... Timeout after 10000"): this is a discovery-budget timeout, not a code defect. Run `set FUNCTIONS_DISCOVERY_TIMEOUT=30` (no spaces around `=`) in the same CMD window, then `firebase deploy --only functions[:name]`.
Storage deploy: the storage target is UNNAMED in object-form `firebase.json`, so use `firebase deploy --only storage`. The `:rules` suffix errors with "Could not find rules for the following storage targets: rules".
Console scripts that must write `nicheFields` require a temporary rule change to `allow write: if request.auth != null;`; restore `allow write: if isAdmin();` immediately afterwards.

OPEN / UNVERIFIED (recorded as observed facts; no cause determined)
The `firebase deploy --only storage` run AFTER adding the bucket-pin line has NO confirmed success output: the first attempt died on "Authentication Error: Your credentials are no longer valid. Please run firebase login --reauth"; the re-login + redeploy completion was never captured. Whether the pinned rules are actually live on `directory-engine-7a41f.firebasestorage.app` is UNCONFIRMED.
Stored owner-gallery images do not display in the browser even though the WRITE side (`uploadOwnerGalleryPhoto`) succeeded and produced a URL + alt: opening the saved `src` URL in a browser tab returns the body `{"detail":"Internal server error"}`; an in-page `fetch` of the same URL returns HTTP 403; reproduces on the laptop AND on a phone using mobile data (Wi-Fi off). The mephi lightbox shows only the alt caption over a blank area; the New Joy thumbnail is a broken-image icon. Cause not determined; OPEN.
`generatePhotoAltText` (standalone) still 400s when called without `listingId`+`directoryId`; the owner gallery no longer calls it (alt is generated inside `uploadOwnerGalleryPhoto`). The admin thumbnail-alt path was not re-tested this session.
Observed divergence on the AI endpoint: from the user's browser, a request to `api.deepseek.com/chat/completions` returned a Chinese spam/QR page (`luoli001.com`, `github.com/luoli001/luoli`, `luoli001@gmail.com`) instead of a JSON API response; the SAME endpoint called server-side inside Cloud Functions (alt/summary/FAQ generation) returned valid AI output. Recorded as observed results; cause not determined; OPEN.

CONTACT
WhatsApp: 0741 986 556
Email: stevehungi356@gmail.com