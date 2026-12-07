# KNOWLEDGE.md — KEDIRECTORY DASHBOARD V3.6 (CURRENT STATE)

PROJECT OVERVIEW
Vanilla JS mobile-friendly dashboard for managing directory listings and business pages. Connects to same Firestore and Storage as the engine. Deployed to admin-dashboard-dc821.web.app. Public site at kedirectory.co.ke.

STACK
Vanilla HTML/CSS/JS + Firebase SDK (Auth, Firestore, Storage, Functions) + Firebase Hosting

URL
admin-dashboard-dc821.web.app

TABS
Directories — Manage directory pages (create, edit, publish, delete, plus quick Price & Position controls per listing)
Business Pages — Manage standalone business pages (create, edit, publish, delete)
Claims — Two sub-tabs: Pending Claims (review & approve/reject) and Claimed Listings (All / Active / Locked / Has Draft filters, quick Position, Price, Edit/Manage, and Lock/Unlock)
Payments — Review owner payment notifications, preview pending drafts (`View Draft`), approve & unlock (1 year + applies draft through AI pipeline), reject (keeps draft), and view Payment History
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
Timeouts: All AI functions use `.runWith({ timeoutSeconds: 120 })` to prevent 60s cutoffs. `runOwnerUpdatePipeline`, `approvePayment`, and `adminHandleDraft` use 300s because they can chain 3 AI calls.

LOCATION CLARITY RULE (V3.3)
Every text-generating prompt (summary, blog, FAQs, location description, assistant, owner pipeline) contains: "If the location name is 'Hindi', it refers to the town of Hindi in Lamu County, Kenya. ALWAYS write in English, never in the Hindi language." Stored AI content only changes language when the AI actually re-runs for that listing.

SEMANTIC INDEX & PURE AI SEARCH (V2.7)
The Brain: `rebuildSemanticIndex` builds a JSON file containing category, location, URL, price, amenities, AND sample phone numbers. Saved to `system/semantic_index`.
Pure AI Reasoning: The Homepage chatbot sends the ENTIRE JSON index to DeepSeek.
Conversation Memory: The ChatWidget sends the last 5 messages (`chatHistory`) to the backend, allowing the AI to understand context.
Clickable Links: The AI is strictly prompted to output HTML `<a>` tags for phone numbers (`tel:`), WhatsApp (`wa.me`), and business pages.

SECURITY & OWNER PREPARATION (V3.6)
Custom Admin Claims: The Admin is identified via a secure custom claim (`admin: true`) set on the Auth token. This avoids hardcoded UID limits.
Admin UID (fixed in both `firestore.rules` and `functions/index.js`): `HeFAnMcMYmezlygWylwOSga7OEv1`
Admin Email: `stevemacharia356@gmail.com`
Firestore Rules: `isAdmin()` is claim-based (`request.auth.token.admin == true`) with the correct UID as fallback. Owners can only update their own listing's `listings` array. Only Admins can create/delete directories. The `claims` collection is strictly locked down. `paymentRequests/{requestId}` allows `create: if false` (Admin SDK via `submitPaymentRequest` only), `read` by `isAdmin()` or owning `ownerUid`, and `update, delete` by `isAdmin()`.
Storage Rules: bucket-level `allow read: if true`; `isAdmin()` write is claim-based (`token.admin == true`) + correct-UID fallback.
Cloud Functions (Claims):
`adminGetClaims` (Admin only): Safely fetch pending claims from the server.
`adminApproveClaim` (Admin only): Assigns `ownerUid`, sets `verified: true`, `trialStartedAt`, `trialEndsAt` (14 days), `actionsLocked: null` (defers to `trialEndsAt` so Day 15 auto-locks), `aiUpdateCount: 0`, `aiUpdateResetAt` (next month).
`setAdminClaim` (Admin only, UID + Email guard): Failsafe to reset the custom claim.
Schema Prep: All listings have `ownerUid: null` and `coOwnerUids: []` by default.
The Claim Workflow: Unclaimed listings (`ownerUid: null`) show a Claim button on the public site. Once approved via the Admin Dashboard, the listing is linked to the owner and shows a blue checkmark.

REPO HYGIENE (V3.3)
`.gitignore` excludes `serviceAccountKey.json`, `firebase-debug.log`, and `*.backup`. The service-account private key is never committed. GitHub Actions holds its own copy via the `FIREBASE_SERVICE_ACCOUNT_BASE64` secret, so production deploys do not depend on any local machine.

PAYMENT, DRAFT & UNLOCK SYSTEM (V3.6 — Phase A)
Listing Fields Added:
- `annualPriceKES` (number, default `5000`; admin sets per listing/niche; NEVER shown on the public website)
- `directoryPosition` (number; admin sets per listing; reorders the Firestore `listings` array so public directory pages, Owner dashboard display, and AI Director Rule top-3 slots stay in sync)
- `actionsUnlockedUntil` (ISO timestamp, set to +1 year on payment approval; checked by Engine `[slug].astro`, `isListingLocked()`, and Owner Dashboard)
- `lastPaymentApprovedAt` (ISO timestamp)
- `draft` (`{ name, phone, phoneDisplay, whatsapp, email, website, summary, directions, hours, coordinates, socialLinks, nicheSpecific, editedAt, editCount }` — populated when owner saves while locked)
- `paymentHistory` (append-only array of `{ requestId, amount, method, mpesaReference, approvedAt, approvedBy, period }`)
Collection `paymentRequests/{requestId}`:
- `{ listingId, listingSlug, listingName, directoryId, directoryName, ownerUid, ownerEmail, amountKES, mpesaReference, hasDraft, draftEditCount, status, createdAt, approvedAt, approvedBy, rejectedAt, rejectedBy, rejectionReason }`
Shared Locking & AI Pipeline Helpers (`functions/index.js`):
- `isListingLocked(listing, now)`: true when `verified === true` AND (`actionsLocked === true` OR (`actionsLocked === false` and `actionsUnlockedUntil` expired) OR (`actionsLocked == null` and `trialEndsAt` expired)).
- `applyOwnerUpdateAndAI(oldListing, newData, dirData, now)`: syncs `phoneDisplay` when `phone` is sent without `phoneDisplay`, merges live fields, checks `aiTriggerFields` + 5/month quota, runs Summary → FAQs → Blog.
- `runOwnerUpdatePipeline`: if `isListingLocked()` is true, saves edits to `listing.draft` (increments `editCount`, leaves live fields untouched, spends 0 AI quota) and returns `{ savedAsDraft: true }`; otherwise runs `applyOwnerUpdateAndAI()` and returns `{ savedAsDraft: false }`.
- `submitPaymentRequest`: owner-callable (`verifyListingOwnership`); deduplicates pending requests for the same listing and creates `paymentRequests` doc.
- `adminGetPaymentRequests` (Admin only): fetches up to 100 latest requests.
- `approvePayment` (Admin only, 300s): if `listing.draft` exists, runs draft through `applyOwnerUpdateAndAI()` and clears `draft`; sets `actionsLocked: false`, `actionsUnlockedUntil: +1 year`, `lastPaymentApprovedAt`, appends `paymentHistory`, marks request `approved`.
- `rejectPayment` (Admin only): marks request `rejected` with optional `rejectionReason`; preserves `listing.draft`.
- `adminSetListingStanding` (Admin only): manual Lock (`true`) / Unlock (`false`) override; clears expired `actionsUnlockedUntil` when manually unlocking.
- `adminHandleDraft` (Admin only, 300s): approves draft (through full `applyOwnerUpdateAndAI()`) or rejects/clears draft directly from listing edit view.

OWNER EDIT SYSTEM (V3.6)
The Owner Dashboard uses:
`sanitizeOwnerInput` (Typo Catcher)
Called before saving edits. Payload: `{ listingId, directoryId, fields }`.
Uses DeepSeek/Gemini to check for typos, capitalization, and grammar errors.
Returns `{ hasIssues, corrected, issues }`. Owner can accept or reject corrections.
`runOwnerUpdatePipeline` (Smart AI Orchestrator + Draft Mode)
Payload: `{ directoryId, listingId, newData }`.
The browser does NOT write Firestore directly; this function performs the single authoritative write via Admin SDK, then either saves to `listing.draft` (if locked) or runs Summary → FAQs → Blog (if unlocked).
AI-triggering fields: `name`, `summary`, `phone`, `phoneDisplay`, `whatsapp`, `directions`, `hours`, `nicheSpecific`.
Non-AI fields: `email`, `website`, `socialLinks` (saved but do not trigger AI).
Enforces quota: 5 AI runs/month per listing (resets 1st of every month).

ADMIN LISTING SAVE PRESERVATION & QUICK CONTROLS (V3.6)
`js/listings.js` `saveListing` spreads a deep copy of `window._existingListing` before overriding edited fields, preserving `trialStartedAt`, `trialEndsAt`, `actionsLocked`, `actionsUnlockedUntil`, `paymentHistory`, `draft`, `aiUpdateCount`, `aiUpdateResetAt`, and any future field. It also saves `annualPriceKES` and `directoryPosition` (reordering the `listings` array when a positive `directoryPosition` is provided), renders Subscription & Standing controls (manual Lock/Unlock), and renders any Pending Owner Draft with Approve/Reject Draft buttons.
`js/directories.js` `editDirectory` shows each listing's Position (`#1..#N`) and Annual Plan (`KES .../yr`) with quick `Pos` and `Price` buttons (changing Position reorders `listings` in a Firestore transaction and rebuilds the semantic index).
`js/claims.js` includes a `Claimed Listings` sub-tab alongside `Pending Claims`, with filters (`All`, `Active / Trial`, `Locked`, `Has Draft`) and quick `Pos`, `Price`, `Edit / Manage`, and `Lock / Unlock` buttons.

GALLERY REMOVAL (V3.5 - 2026-12-07)
The entire owner gallery feature has been REMOVED from the system:
- Firestore `gallery` field stripped from all listings via cleanup script.
- 26 orphaned files deleted from Firebase Storage under `owners/{uid}/galleries/...`.
- `uploadOwnerGalleryPhoto` Cloud Function permanently deleted from Firebase.
- Gallery UI removed from `edit-listing.html` (Owner Dashboard).
Reason: Firebase Storage 403 reads on `firebasestorage.app` bucket could not be resolved even after IAM policy + `predefinedAcl` + `makePublic()` attempts. Simplified system by removing the feature entirely. (Scheduled to return in Phase B via a second Firebase project.)

AI ASSISTANT (V2.7 - CONVERSATIONAL + PREMIUM SLOTS)
Cloud Function: `askDirectoryAssistant`.
Listing Mode: Reads ONLY the specific listing's data. Uses DeepSeek to format clickable phone/WhatsApp buttons.
Directory Mode: Reads ALL listings in the directory. Uses DeepSeek to compare prices/amenities.
Homepage Mode: Reads the `semantic_index` JSON to match category/location.
THE DIRECTOR RULE (Monetization Ready): If a user asks for "contacts":
If 1-3 listings exist, it lists them all.
If 4+ listings exist, it lists ONLY the FIRST 3 (Premium slots) and adds a clickable link to "View Full Directory".
GATED PARAMETER (V3.5.1, verified 2026-12-07): Accepts an optional `gated` boolean parameter. When `gated: true` (claimed listing past trial, or admin force-locked), the function strips phone/whatsapp from the prompt AND instructs the AI to refuse all contact information, directing users to the Kedirectory Helpline instead. When `gated: false` or absent, normal contact-info behavior applies. Verified working on the gated New Joy Guesthouse page.

CLOUD FUNCTIONS (22 TOTAL)
`processImage` — Converts images to WebP (only fires on paths containing `-raw.`; not used by client uploads).
`triggerPublish` — GitHub repository_dispatch proxy.
`rebuildSemanticIndex` — Builds the JSON "Brain" file.
`getNicheFields` — AI generates clean fields. Never generates Name/Description/Phone/Email/Website/Social/Location fields; niche-specific fields only.
`generateLocationDescription` — Generates max 100 words.
`generateBusinessSummary` — Generates summaries with EEAT rules.
`generateBlog` — Generates blogs with niche tone rules.
`generateFAQs` — Generates exactly 3 Q&As.
`generatePhotoAltText` — AI Vision. Generates ≤15-word alt text. Standalone; still requires `listingId`+`directoryId` and 400s without them.
`generateNicheLayout` — Generates `directoryCard` and `listingPage` JSON with populated `fields` arrays.
`askDirectoryAssistant` — Conversational RAG assistant. Accepts `gated` parameter. When gated, strips contact info and refuses to provide phone/whatsapp.
`adminGetClaims` — Securely fetches pending claims.
`adminApproveClaim` — Securely approves claims + starts 14-day trial (`actionsLocked: null`).
`setAdminClaim` — One-time failsafe to set custom claim (UID+Email guard).
`sanitizeOwnerInput` — AI typo catcher for owner edits.
`runOwnerUpdatePipeline` — Smart AI orchestrator (5/month per listing) + Draft mode when listing is locked.
`submitPaymentRequest` — Owner-callable payment notification (`paymentRequests` collection).
`adminGetPaymentRequests` — Admin-only fetch of pending & historical payment requests.
`approvePayment` — Admin-only payment approval (applies draft through full AI pipeline, clears draft, unlocks 1 year, logs `paymentHistory`).
`rejectPayment` — Admin-only payment rejection (keeps draft intact).
`adminSetListingStanding` — Admin-only manual Lock/Unlock override.
`adminHandleDraft` — Admin-only direct Approve Draft (full AI pipeline) or Reject Draft.

REMOVED (deleted from code and dormant in Firebase):
`migrateAddOwnerFields` — Ran once, no longer needed.
`generateDynamicDirectoryImage` — Deprecated with Phase 1.
`uploadOwnerGalleryPhoto` — Removed 2026-12-07 with gallery feature.
Admin photo-gallery UI + handlers in `js/listings.js` — removed 2026-12-06.

FOLDER STRUCTURE
directory-dashboard/
├── index.html — Login page
├── dashboard.html — Main dashboard with 5 tabs (Directories, Business Pages, Claims, Payments, Build Status)
├── css/styles.css — Dashboard styles
├── js/firebase-config.js — Firebase initialization
├── js/auth.js — Auth state
├── js/utils.js — Slug generation, validation
├── js/form-engine.js — renderNicheForm + AI field helpers; NO hardcoded niche arrays; Firestore-first
├── js/image-upload.js — Direct upload with compression (thumbnail path only)
├── js/directories.js — Directory management + quick Position & Price controls per listing
├── js/listings.js — Listing form; deep-copy save preservation; annualPriceKES & directoryPosition reordering; Standing & Draft controls
├── js/business.js — Business pages
├── js/publish.js — Publish button
├── js/claims.js — Claims tab (Pending Claims + Claimed Listings sub-tabs with quick Position, Price, Lock/Unlock)
├── js/payments.js — Payments tab (Pending Requests, inline View Draft, Approve/Reject, Payment History)
├── functions/index.js — 22 Cloud Functions
├── functions/clean-gallery.js — One-time DB cleanup script (can be deleted)
├── functions/clean-storage-galleries.js — One-time Storage cleanup script (can be deleted)
├── firebase.json — Hosting + Firestore + Storage rules config (storage block pins bucket directory-engine-7a41f.firebasestorage.app)
├── firestore.rules — Security rules (claim-based isAdmin + paymentRequests rules)
├── storage.rules — Storage rules (claim-based isAdmin + public read)
└── DASHBOARD-KNOWLEDGE.md — This file

WORKFLOW
Login at admin-dashboard-dc821.web.app
Create directory — type niche, location, county, sub-county
Generate location description (Short, 2 paragraphs)
Add listings — dynamic form per niche, set annual price (KES) & directory position
Generate summary/blog/FAQs with AI
Upload thumbnail — alt text can be generated for the thumbnail
Save as draft or publish
Approve Claims in Claims → Pending Claims; manage active/trial/locked listings in Claims → Claimed Listings
Review & approve owner payments in Payments tab (applies any pending draft + unlocks 1 year)
Trigger build → engine rebuilds → live at kedirectory.co.ke

CURRENT DATA STATE (V3.6)
The 5 original niches have matching `fields`, `layout`, and listing data; their pages render Quick Facts and Details correctly.
Custom niches created before the field regeneration hold original field names in their stored `layout` and in unedited listing data, while their stored `fields` carry regenerated names.

OPERATIONAL NOTES
Deploy timeout on flaky/IPv6 networks: run `set NODE_OPTIONS=--dns-result-order=ipv4first` in the same CMD window, then deploy.
Functions-deploy discovery/load timeout ("User code failed to load ... Timeout after 10000"): this is a discovery-budget timeout, not a code defect. Run `set FUNCTIONS_DISCOVERY_TIMEOUT=30` (no spaces around `=`) in the same CMD window, then `firebase deploy --only functions[:name]`.
Storage deploy: the storage target is UNNAMED in object-form `firebase.json`, so use `firebase deploy --only storage`. The `:rules` suffix errors with "Could not find rules for the following storage targets: rules".
Console scripts that must write `nicheFields` require a temporary rule change to `allow write: if request.auth != null;`; restore `allow write: if isAdmin();` immediately afterwards.

OPEN / UNVERIFIED (recorded as observed facts; no cause determined)
The `firebase deploy --only storage` run AFTER adding the bucket-pin line has NO confirmed success output: the first attempt died on "Authentication Error: Your credentials are no longer valid. Please run firebase login --reauth". Whether the pinned rules are actually live on `directory-engine-7a41f.firebasestorage.app` is UNCONFIRMED.
From the user's browser, a request to `api.deepseek.com/chat/completions` returned a Chinese spam/QR page instead of a JSON API response; the SAME endpoint called server-side inside Cloud Functions (alt/summary/FAQ generation) returned valid AI output. Recorded as observed results; cause not determined; OPEN.

CONTACT
WhatsApp: 0741 986 556
Email: stevehungi356@gmail.com