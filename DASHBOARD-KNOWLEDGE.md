# KNOWLEDGE.md — KEDIRECTORY DASHBOARD V3.8 (CURRENT STATE)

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
AI generates the correct form fields automatically via `getNicheFields`, layout via `generateNicheLayout`, and photo gallery categories via `getNicheGalleryCategories`.
Custom Niche Persistence: Field definitions, layouts, AND `galleryCategories` are saved to Firestore (`nicheFields/{nicheSlug}`) so they NEVER regenerate later.
`js/form-engine.js` contains NO hardcoded niche arrays. It reads fields purely from `nicheFields/{nicheSlug}` (Firestore-first), identical to the Owner Dashboard and the Engine.
`nicheSlug` (explicit field on the directory doc) is the authoritative key; it is used intact, never split on '-' or stripped of hyphens.

AI LAYOUT ENGINE (V1.8)
The Dashboard generates TWO things for every custom niche on creation:
Fields: Data inputs via `getNicheFields`.
Layout: UI blueprint (`directoryCard`, `listingPage`) via `generateNicheLayout`.
Both are saved to Firestore (`nicheFields/{nicheSlug}`).
Additionally, `getNicheGalleryCategories` generates and persists `galleryCategories` (4-6 tailored photo categories per niche) on demand.
For the 5 original niches the layout and gallery categories are built deterministically in code, not by AI.

AI ENGINE SYSTEM (V2.2) — DEEPSEEK PRIMARY + GEMINI FALLBACK
Primary AI: DeepSeek (Handles 99% of requests). Cheaper, Context Caching, better reasoning.
Backup AI: Gemini (Takes over instantly if DeepSeek fails).
Mechanism: `functions/index.js` includes `callDeepSeek()`, `callGemini()`, and a unified `callAI()` wrapper.
Timeouts: All AI functions use `.runWith({ timeoutSeconds: 120 })`. `runOwnerUpdatePipeline`, `approvePayment`, and `adminHandleDraft` use 300s because they can chain up to 4 AI calls.

LOCATION CLARITY RULE (V3.3)
Every text-generating prompt contains: "If the location name is 'Hindi', it refers to the town of Hindi in Lamu County, Kenya. ALWAYS write in English, never in the Hindi language."

SEMANTIC INDEX & PURE AI SEARCH (V2.7)
The Brain: `rebuildSemanticIndex` builds a JSON file containing category, location, URL, price, amenities, AND sample phone numbers. Saved to `system/semantic_index`.
Pure AI Reasoning: The Homepage chatbot sends the ENTIRE JSON index to DeepSeek.
Conversation Memory: The ChatWidget sends the last 5 messages (`chatHistory`) to the backend.
Clickable Links: The AI outputs HTML `<a>` tags for phone numbers (`tel:`), WhatsApp (`wa.me`), and business pages.

SECURITY & OWNER PREPARATION (V3.6)
Custom Admin Claims: Admin identified via custom claim (`admin: true`).
Admin UID (fixed in both `firestore.rules` and `functions/index.js`): `HeFAnMcMYmezlygWylwOSga7OEv1`
Admin Email: `stevemacharia356@gmail.com`
Firestore Rules: `isAdmin()` is claim-based (`request.auth.token.admin == true`) with UID fallback. `claims` and `paymentRequests` are locked down (`paymentRequests` allows `create: if false`, `read` by `isAdmin()` or owning `ownerUid`, `update, delete` by `isAdmin()`).
Storage Rules: bucket-level `allow read: if true`; `isAdmin()` write is claim-based + UID fallback.
Cloud Functions (Claims):
`adminGetClaims`, `adminApproveClaim` (sets `actionsLocked: null` so Day 15 auto-locks), `setAdminClaim`.

REPO HYGIENE (V3.7)
`.gitignore` excludes `serviceAccountKey.json`, `serviceAccountImages.json`, `functions/serviceAccountImages.json`, `firebase-debug.log`, `firebase-debug.*.log`, and `*.backup`. Private service-account keys are never committed to Git.

PAYMENT, DRAFT & UNLOCK SYSTEM (V3.6 — Phase A)
Listing Fields Added:
- `annualPriceKES` (number, default `5000`; NEVER shown on public website)
- `directoryPosition` (number; reorders the Firestore `listings` array)
- `actionsUnlockedUntil` (ISO timestamp, +1 year on payment approval)
- `lastPaymentApprovedAt` (ISO timestamp)
- `draft` (`{ name, phone, phoneDisplay, whatsapp, email, website, summary, directions, hours, coordinates, socialLinks, nicheSpecific, gallery, ownerStory, editedAt, editCount }`)
- `paymentHistory` (append-only array)
Collection `paymentRequests/{requestId}`: stores payment notifications for Admin review.
Shared Locking & AI Pipeline Helpers (`functions/index.js`):
- `isListingLocked(listing, now)`: checks `actionsLocked === true`, expired `actionsUnlockedUntil`, or expired `trialEndsAt` when `actionsLocked == null`.
- `applyOwnerUpdateAndAI(oldListing, newData, dirData, now)`: syncs `phoneDisplay` when `phone` is sent without `phoneDisplay`, merges live fields, checks `aiTriggerFields` + 5/month quota, automatically chains Clean Owner Story → Summary → FAQs → Blog.
- `runOwnerUpdatePipeline`: when locked, saves `extractDraftPayload` (including `gallery` and `ownerStory`) into `listing.draft`, EXCEPT `thumbnail` and `thumbnailAlt` which ALWAYS update live on the listing so the main business cover photo stays fresh even when locked!
- `submitPaymentRequest`, `adminGetPaymentRequests`, `approvePayment`, `rejectPayment`, `adminSetListingStanding`, `adminHandleDraft`.

GALLERY RESTORATION VIA SECOND FIREBASE PROJECT (V3.7 — Phase B)
Replaced the removed legacy gallery with a dedicated second Firebase project (`kedirectory-images`):
- Bucket: `kedirectory-images.firebasestorage.app` (Fine-grained access control + `allUsers: Storage Object Viewer` IAM).
- Credentials: `functions/serviceAccountImages.json` (excluded from Git via `.gitignore`, packaged inside Cloud Functions deploy).
- Upload Function: `uploadGalleryPhotoToImages` (`512MB`, `120s`) verifies ownership, auto-orients and compresses to `1400px` WebP at quality `85` via `sharp`, saves to `owners/{dir}/{listing}/{category}-{id}.webp`, sets `makePublic()`, returns direct `https://storage.googleapis.com/kedirectory-images.firebasestorage.app/...` URL and AI-generated alt text.
- Dynamic Categories Function: `getNicheGalleryCategories` returns deterministic defaults for Core 5 or generates 4–6 tailored photo categories via AI for custom niches and persists them to `nicheFields/{nicheSlug}.galleryCategories`.

OWNER STORY — E-E-A-T AUTOMATIC AI CHAIN (V3.8 — Phase C)
Listing fields added: `ownerStory` (AI-polished & structured text), `ownerStoryRaw` (original owner input backup), `ownerStoryCleanedAt` (ISO timestamp).
Automatic Chaining (no manual "Clean up" button required from owners):
- When `ownerStory` is edited and saved (or when a locked draft containing `ownerStory` is approved), `applyOwnerUpdateAndAI` automatically runs **Step 0 (`cleanOwnerStoryWithAI`)** first — fixing typos, grammar, and paragraph structure without inventing facts or altering names/local Kenyan terms — before chaining **Summary → FAQs → Blog**.
- `ownerStory` is included in `aiTriggerFields` and `extractDraftPayload` (supports Draft Mode when locked).
- Standalone `sanitizeOwnerStory` callable is also exported (`functions/index.js`).
- `generateBusinessSummary`, `generateFAQs`, `generateBlog`, and `askDirectoryAssistant` (with phone-number regex stripping when `gated === true`) all use `ownerStory` for authentic E-E-A-T context.
- `ownerStory` is NOT rendered raw on the public website; AI uses it behind the scenes.

OWNER EDIT SYSTEM (V3.8)
`sanitizeOwnerInput` (Typo Catcher) + `runOwnerUpdatePipeline` (Smart AI Orchestrator + Draft Mode + Live Page Cover + Automatic Story Cleanup).
AI-triggering fields: `name`, `summary`, `phone`, `phoneDisplay`, `whatsapp`, `directions`, `hours`, `nicheSpecific`, `ownerStory`.
Non-AI fields: `email`, `website`, `socialLinks`, `gallery`, `thumbnail`, `thumbnailAlt` (saved without consuming AI quota).
Quota: 5 AI runs/month per listing (resets 1st of every month).

ADMIN LISTING & DIRECTORY CONTROLS (V3.8)
`js/listings.js`: deep-copy spread preserves all owner/trial/lock/draft/gallery/story/payment fields; saves `annualPriceKES` & `directoryPosition` (reordering array); Standing Lock/Unlock controls; Pending Draft viewer + Approve/Reject Draft; Read-Only **Owner Story** box (showing cleaned text, timestamp, and collapsible raw text); passes `ownerStory` into Admin Summary/FAQ/Blog AI buttons.
`js/directories.js`: quick `Pos` and `Price` buttons per listing (Position reorders Firestore array and rebuilds semantic index).
`js/claims.js`: Pending Claims + Claimed Listings sub-tabs with filters and quick Position, Price, Edit/Manage, Lock/Unlock.
`js/payments.js`: Pending Requests, inline `View Draft`, Approve & Unlock, Reject, and Payment History table.

AI ASSISTANT (V2.7 / V3.8 - CONVERSATIONAL + PREMIUM SLOTS + E-E-A-T)
`askDirectoryAssistant`: Listing, Directory (Director Rule first 3), and Homepage modes, plus `gated` boolean parameter (V3.5.1) to block contact info on locked listings. In Listing mode (V3.8), reads `ownerStory` (phone-stripped when gated) alongside Summary, Amenities, FAQs, and Blog.

CLOUD FUNCTIONS (25 TOTAL)
`processImage` — Legacy thumbnail/hero processor.
`triggerPublish` — GitHub repository_dispatch proxy.
`rebuildSemanticIndex` — Builds the JSON "Brain" file.
`getNicheFields` — AI generates clean niche-specific fields.
`generateLocationDescription` — Generates max 100 words.
`generateBusinessSummary` — Generates summaries with EEAT rules + `ownerStory`.
`generateBlog` — Generates blogs with niche tone rules + `ownerStory`.
`generateFAQs` — Generates exactly 3 Q&As + `ownerStory`.
`generatePhotoAltText` — AI Vision alt text for Admin thumbnails.
`generateNicheLayout` — Generates `directoryCard` and `listingPage` JSON.
`askDirectoryAssistant` — Conversational RAG assistant (gated-aware + `ownerStory`).
`adminGetClaims` — Securely fetches pending claims.
`adminApproveClaim` — Securely approves claims + starts 14-day trial (`actionsLocked: null`).
`setAdminClaim` — Failsafe to set custom claim (UID+Email guard).
`sanitizeOwnerInput` — AI typo catcher for owner edits.
`runOwnerUpdatePipeline` — Smart AI orchestrator (Clean Story → Summary → FAQs → Blog) + Draft mode + live `thumbnail` update.
`submitPaymentRequest` — Owner-callable payment notification (`paymentRequests`).
`adminGetPaymentRequests` — Admin-only fetch of pending & historical payment requests.
`approvePayment` — Admin-only payment approval (applies draft + AI pipeline, clears draft, unlocks 1 year, logs `paymentHistory`).
`rejectPayment` — Admin-only payment rejection (keeps draft intact).
`adminSetListingStanding` — Admin-only manual Lock/Unlock override.
`adminHandleDraft` — Admin-only direct Approve Draft (full AI pipeline) or Reject Draft.
`uploadGalleryPhotoToImages` — Compresses to 1400px WebP Q85, uploads to `kedirectory-images.firebasestorage.app`, returns public GCS URL + AI alt text.
`getNicheGalleryCategories` — Returns or AI-generates & persists niche photo gallery categories in `nicheFields/{nicheSlug}`.
`sanitizeOwnerStory` — Cleans & structures raw owner story via `cleanOwnerStoryWithAI`.

REMOVED
`migrateAddOwnerFields`, `generateDynamicDirectoryImage`, `uploadOwnerGalleryPhoto` (replaced by `uploadGalleryPhotoToImages`), Admin photo-gallery UI in `js/listings.js`.

FOLDER STRUCTURE
directory-dashboard/
├── index.html — Login page
├── dashboard.html — Main dashboard (Directories, Business Pages, Claims, Payments, Build Status)
├── css/styles.css — Dashboard styles
├── js/firebase-config.js — Firebase initialization
├── js/auth.js — Auth state
├── js/utils.js — Slug generation, validation
├── js/form-engine.js — renderNicheForm + AI field helpers
├── js/image-upload.js — Direct upload with compression (Admin thumbnail path)
├── js/directories.js — Directory management + quick Position & Price controls
├── js/listings.js — Listing form; deep-copy save; `annualPriceKES`, `directoryPosition`, Standing, Draft & read-only Owner Story
├── js/business.js — Business pages
├── js/publish.js — Publish button
├── js/claims.js — Pending Claims + Claimed Listings sub-tabs
├── js/payments.js — Payments tab
├── functions/index.js — 25 Cloud Functions
├── functions/serviceAccountImages.json — Private key for `kedirectory-images` (gitignored!)
├── firebase.json — Hosting + Firestore + Storage rules config
├── firestore.rules — Security rules
├── storage.rules — Storage rules
└── DASHBOARD-KNOWLEDGE.md — This file

OPERATIONAL NOTES
Deploy timeout on flaky/IPv6 networks: run `set NODE_OPTIONS=--dns-result-order=ipv4first` before deploying.
Functions discovery timeout: run `set FUNCTIONS_DISCOVERY_TIMEOUT=30` before `firebase deploy --only functions[:name]`.
Storage deploy: use `firebase deploy --only storage`.

CONTACT
WhatsApp: 0741 986 556
Email: stevehungi356@gmail.com