# KNOWLEDGE.md — KEDIRECTORY DASHBOARD V4.2 (CURRENT STATE)

PROJECT OVERVIEW
Vanilla JS mobile-friendly dashboard for managing directory listings, standalone business pages, claims, payments, bookings, and SMS wallets. Connects to same Firestore and Storage as the engine. Deployed to admin-dashboard-dc821.web.app. Public site at kedirectory.co.ke.

STACK
Vanilla HTML/CSS/JS + Firebase SDK (Auth, Firestore, Storage, Functions) + Firebase Hosting

URL
admin-dashboard-dc821.web.app

TABS
Directories — Manage directory pages (create, edit, publish, delete, plus quick Price & Position controls per listing)
Business Pages — Manage standalone business pages (create, edit, publish, delete, plus Bookings Enabled toggle)
Claims — Two sub-tabs: Pending Claims (review & approve/reject) and Claimed Listings (All / Active / Locked / Has Draft filters, quick Position, Price, Edit/Manage, and Lock/Unlock)
Payments — Review owner annual subscription payment notifications, preview pending drafts (`View Draft`), approve & unlock (1 year + applies draft through AI pipeline), reject (keeps draft), and view Payment History
Bookings — Bookings Overview across all listings (`js/bookings.js`): status pills, search by customer/phone/ref/business/M-Pesa ref/item name, filter by business, customer-selected items & Est. Total KES, payment preference & M-Pesa ref badges, rules accepted pill, dynamic niche answers, `[Resend Owner SMS]`, `[Resend Customer SMS]`, `[Cancel Booking]`
SMS Wallets — Wallet Top-Ups & Owner Wallets (`js/wallet.js`): approve/reject M-Pesa wallet top-ups, credit/debit any owner wallet, set custom `smsPriceKES`, and inspect each owner's M-Pesa-style `walletTransactions` usage statement
Build Status — Trigger builds, view deployment status

DYNAMIC NICHES (UNLIMITED) & FIRESTORE PERSISTENCE
Niche type is a text input. Type ANY business type.
AI generates the correct form fields automatically via `getNicheFields`, layout via `generateNicheLayout`, photo gallery categories via `getNicheGalleryCategories`, AND customer booking form fields + niche catalog & rules template (`bookingFormFields` + `bookingCatalogTemplate`) via `getOrGenerateBookingForm`.
Custom Niche Persistence: Field definitions, layouts, `galleryCategories`, `bookingFormFields`, AND `bookingCatalogTemplate` are saved to Firestore (`nicheFields/{nicheSlug}`) so they NEVER regenerate later unless Admin explicitly clicks `[Regenerate Booking Form]`.
`js/form-engine.js` contains NO hardcoded niche arrays. It reads fields purely from `nicheFields/{nicheSlug}` (Firestore-first), identical to the Owner Dashboard and the Engine.

AI LAYOUT ENGINE (V1.8 / V4.2)
The Dashboard generates FOUR things for every custom niche on creation/setup:
Fields: Data inputs via `getNicheFields`.
Layout: UI blueprint (`directoryCard`, `listingPage`) via `generateNicheLayout`.
Booking Form Fields: Customer booking inputs (`bookingFormFields`, 1–6 niche-specific questions, sanitized on server, generic `[Preferred Date, Preferred Time]` fallback) via `getOrGenerateBookingForm`.
Booking Catalog & Rules Template: `bookingCatalogTemplate` (`sectionTitle`, `itemLabel`, `categories`, `unitOptions`, `sampleItems`, `suggestedRules`) via `getOrGenerateBookingForm`.
All are saved to Firestore (`nicheFields/{nicheSlug}`).
Additionally, `getNicheGalleryCategories` generates and persists `galleryCategories` (4–6 tailored photo categories per niche) on demand.

AI ENGINE SYSTEM (V4.2) — MULTI-PROVIDER TASK-ROUTED MATRIX
Module: `functions/hybrid-search.js` implements a configurable 5-provider task router (`groq`, `deepseek`, `gemini`, `openai`, `mistral`) that skips any unconfigured key and walks an ordered automatic fallback chain:
- `query_rewrite`: `groq` → `gemini` → `mistral` → `openai` → `deepseek` (`2.8s` timeout + instant local regex/Swahili/typo fallback so chat never hangs)
- `chat_reply`: `deepseek` → `gemini` → `openai` → `mistral` → `groq`
- `content_gen`: `deepseek` → `openai` → `mistral` → `gemini` → `groq`
- `moderation_typo`: `groq` → `mistral` → `openai` → `gemini` → `deepseek`
- `embedding`: Single consistent model (`gemini-embedding-001`, 768 dimensions) — never mixed across providers; keyword retrieval automatically carries 100% if embeddings are unavailable.
Currently running on configured DeepSeek (funded) + Gemini keys; Groq (`openai/gpt-oss-20b` / `120b`), OpenAI (`gpt-6-luna`), and Mistral (`mistral-small-latest`) activate automatically once keys are set.
Mechanism: `functions/index.js` keeps legacy `callDeepSeek()` and `callGemini()` inside `callAI()` as a final safety fallback.
Timeouts: Standard AI functions use `120s`; `runOwnerUpdatePipeline`, `approvePayment`, `adminHandleDraft`, and `rebuildSemanticIndex` use `300s`.

LOCATION CLARITY RULE (V3.3 / V4.2)
Every text-generating prompt and index normalizer enforces: "If the location name is 'Hindi', it refers to the town of Hindi in Lamu County, Kenya. ALWAYS write in English (or the visitor's Swahili/Sheng tone), never in the Hindi language."

HYBRID AI BRAIN & PRE-COMPUTED SEARCH INDEX (V4.2 — REPLACING SINGLE JSON)
Architecture (`functions/hybrid-search.js` + `firestore.indexes.json`):
- **Pre-Computed `searchIndex` Collection:** `rebuildSemanticIndex` (`300s`, `512MB`) plus automatic Firestore triggers (`onDirectoryWriteSyncIndex` on `directories/{dirId}` and `onBusinessWriteSyncIndex` on `businesses/{bizId}`) maintain one compact document per published directory listing (`dir_*`) and standalone business page (`biz_*`):
  - Normalized location hierarchy & aliases (including Hindi → Lamu County protection)
  - Kenyan, Swahili & Sheng synonym-expanded `searchTokens`
  - Structured price bounds (`minPriceKES`, `maxPriceKES`, `topBookingItems`) extracted from listing fields AND `bookingItems`
  - `bookingsEnabled`, `directoryPosition`, and Standing Gate (`isGated` via `isListingLocked`, stripping contacts and phone numbers when gated)
  - Compact AI `factSheet`, SHA-256 `embeddingHash` (skips re-embedding unchanged items), and native Firestore `FieldValue.vector(...)` (`768` dims)
- **Compact Directory Overview Map (`system/directory_overview`):** Stores active towns, categories, counts, and top directory links; cached in Cloud Function RAM for 5 minutes. `system/semantic_index` remains as a lightweight status doc.
- **Zero-Read Intent Gate + Conversation-Aware Query Rewriter:** Resolves follow-ups from `chatHistory`, fixes mobile typos, translates Swahili/Sheng, and handles greetings, overview questions, and overly broad city/category queries directly from cached `directory_overview` (**0 `searchIndex` reads**, with a zero-loop guarantee).
- **Dual Hybrid Retrieval + RRF Fusion:** Runs Firestore Vector Search (`findNearest()`, COSINE) + Keyword Search (`array-contains-any`, capped `<= 25` tokens) + Metadata Filters (`locationSlug`, `nicheSlug`) in parallel, fuses with Reciprocal Rank Fusion (RRF) + business rules (`!isGated`, `directoryPosition`, bookings/completeness boost), and sends only the Top 7 `factSheet`s to `chat_reply`.
- **Firestore Vector Indexes (`firestore.indexes.json`):** 4 deployed 768-dim `flat` vector indexes on `searchIndex` (`embedding`, `locationSlug + embedding`, `nicheSlug + embedding`, `locationSlug + nicheSlug + embedding`).

SECURITY & OWNER PREPARATION (V3.6 / V4.2)
Custom Admin Claims: Admin identified via custom claim (`admin: true`).
Admin UID (fixed in both `firestore.rules` and `functions/index.js`): `HeFAnMcMYmezlygWylwOSga7OEv1`
Admin Email: `stevemacharia356@gmail.com`
Firestore Rules:
- `isAdmin()` is claim-based (`request.auth.token.admin == true`) with UID fallback.
- `searchIndex/{docId}`: `allow read: if isAdmin(); allow write: if false;` (server-managed via Admin SDK).
- `claims` and `paymentRequests` are locked down (`paymentRequests` allows `create: if false`, `read` by `isAdmin()` or owning `ownerUid`, `update, delete` by `isAdmin()`).
- `wallets/{ownerUid}` & `walletTransactions/{txId}`: `read` by `isAdmin()` or owning `ownerUid`, `write: if false` (all credits, debits, and refunds happen exclusively via Cloud Functions in atomic transactions).
- `walletTopUpRequests/{requestId}`: `create: if false`, `read` by `isAdmin()` or owning `ownerUid`, `update, delete` by `isAdmin()`.
- `bookings/{bookingId}`: `create: if false`, `read` by `isAdmin()` or owning `ownerUid` (protects customer PII; public 30-day tracking uses HMAC-verified `checkBookingStatus` endpoint), `update, delete` by `isAdmin()`.
- `bookingRateLimits/{limitId}`: `allow read, write: if false` (server-only).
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
- `applyOwnerUpdateAndAI(oldListing, newData, dirData, now)`: syncs `phoneDisplay` when `phone` is sent without `phoneDisplay`, merges live fields (preserving `bookingItems`, `bookingPaymentConfig`, `bookingRulesConfig`, `bookingPageIntro`), checks `aiTriggerFields` + 5/month quota, automatically chains Clean Owner Story → Summary → FAQs → Blog.
- `runOwnerUpdatePipeline`: when locked, saves `extractDraftPayload` (including `gallery` and `ownerStory`) into `listing.draft`, EXCEPT `thumbnail` and `thumbnailAlt` which ALWAYS update live on the listing so the main business cover photo stays fresh even when locked!
- `submitPaymentRequest`, `adminGetPaymentRequests`, `approvePayment`, `rejectPayment`, `adminSetListingStanding`, `adminHandleDraft`.

GALLERY RESTORATION VIA SECOND FIREBASE PROJECT (V3.7 — Phase B)
Replaced the removed legacy gallery with a dedicated second Firebase project (`kedirectory-images`):
- Bucket: `kedirectory-images.firebasestorage.app` (Fine-grained access control + `allUsers: Storage Object Viewer` IAM).
- Credentials: `functions/serviceAccountImages.json` (excluded from Git via `.gitignore`, packaged inside Cloud Functions deploy).
- Upload Function: `uploadGalleryPhotoToImages` (`512MB`, `120s`) verifies ownership, auto-orients and compresses to `1400px` WebP at quality `85` via `sharp`, saves to `owners/{dir}/{listing}/{category}-{id}.webp`, sets `makePublic()`, returns direct `https://storage.googleapis.com/kedirectory-images.firebasestorage.app/...` URL + AI alt text (also used for booking catalog item photos under `Booking-{category}`).
- Dynamic Categories Function: `getNicheGalleryCategories` returns deterministic defaults for Core 5 or generates 4–6 tailored photo categories via AI for custom niches and persists them to `nicheFields/{nicheSlug}.galleryCategories`.

OWNER STORY — E-E-A-T AUTOMATIC AI CHAIN (V3.8 — Phase C)
Listing fields added: `ownerStory` (AI-polished & structured text), `ownerStoryRaw` (original owner input backup), `ownerStoryCleanedAt` (timestamp).
Automatic Chaining:
- When `ownerStory` is saved or approved from draft, `applyOwnerUpdateAndAI` automatically runs **Step 0 (`cleanOwnerStoryWithAI`)** first, then chains **Summary → FAQs → Blog**.
- `ownerStory` is included in `aiTriggerFields` and `extractDraftPayload`.
- Standalone `sanitizeOwnerStory` callable is also exported (`functions/index.js`).
- `generateBusinessSummary`, `generateFAQs`, `generateBlog`, and `askDirectoryAssistant` (with phone-number regex stripping when `gated === true`) all use `ownerStory` for authentic E-E-A-T context.

BOOKING & SMS WALLET SYSTEM (V4.1 — Phase E+)
Architecture (`functions/booking-wallet.js` — untouched):
- **Visual Booking Catalog, Direct Payments & Rules (`saveListingBookingItems`):**
  - Owners configure `bookingItems` (max 50 items per listing, 0–3 optional WebP photos per item via `uploadGalleryPhotoToImages`, KES price, price unit, availability), `bookingPageIntro`, `bookingPaymentConfig` (Paybill / Till / M-Pesa Phone / Cash note + customer payment options), and `bookingRulesConfig` (advance notice, service mode, cancellation policy, up to 12 custom rules).
  - Payment is **never mandatory** to submit a booking; customers choose *Pay on arrival/delivery*, *Pay after owner confirms*, or *Paid now (optional M-Pesa code)*, and **every booking always goes to the business owner first as `pending` to Accept or Decline**.
  - AI Catalog & Rules Starter (`bookingCatalogTemplate` on `nicheFields/{nicheSlug}`) generated once per niche inside `getOrGenerateBookingForm` / `toggleListingBookings`.
- **30-Day Customer Booking Tracking (`checkBookingStatus`):**
  - `submitBooking` validates `selectedItems` strictly against Firestore `bookingItems` (calculating `estimatedTotalKES` server-side), verifies `acceptedRules` when rules exist, stores `paymentPreference`, `customerMpesaCode`, and `ownerPaymentConfig`, and returns an HMAC-SHA256 `trackingToken` + 30-day `expiresAt`.
  - `checkBookingStatus` (`onRequest`) validates `trackingToken` against `bookingId|bookingRef` within the 30-day window and returns live status, `declineReason`, and owner contact/payment details with zero PII exposure.
- **One Shared Wallet Per Owner (`wallets/{ownerUid}`):** Stores `balanceKES` (default `0.00`), `smsPriceKES` (default `1.00`), `smsSentThisMonth`, `monthKey`, and `lowWalletAlertSent`.
- **Immutable Ledger (`walletTransactions/{txId}`):** M-Pesa-style usage statement recording every credit, SMS deduction, admin bonus/adjustment, and automatic failure refund.
- **Bookings Collection (`bookings/{bookingId}`):** Top-level collection supporting both directory listings (`targetType: "listing"`) and standalone business pages (`targetType: "business"`).
- **Manual M-Pesa Wallet Top-Ups (`walletTopUpRequests/{requestId}`):** Zero-API M-Pesa flow (`0741 986 556`, Steve Macharia) → owner clicks "I have paid — Top Up Wallet" (`submitWalletTopUp`) → Admin approves (`adminHandleWalletTopUp`). Admin can also gift free starter credits or adjust SMS prices via `adminAdjustWallet`.
- **Multi-Provider SMS Engine (`sendSmsViaProvider`):**
  - **TalkSasa (Active Cloud Production):** `https://bulksms.talksasa.com/api/v3/sms/send`, generic Sender ID **`TALK-SASA`** (`KES 0.35/SMS` cost vs `KES 1.00/SMS` billed = `KES 0.65` margin).
  - **TextBee (Backup):** Android SIM gateway (`https://api.textbee.dev/api/v1/gateway/send-sms`) with Dual-SIM `simSlotIndex`.
  - **Africa's Talking (Backup):** Sandbox/Live REST API support.
- **Margin & Atomic Safety:** Strict GSM-7 sanitization + 160-char cap; atomic `runTransaction` deduction before sending + automatic compensating credit refund if provider fails; single Low-Wallet SMS alert when `< KES 5.00`; no paid SMS sent at KES 0.
- **Anti-Abuse:** HMAC-SHA256 signed math challenge (`getBookingChallenge`), hidden honeypot, 2s min fill time, IP 10-min rate limit (`bookingRateLimits`), Kenya `07xx`/`01xx` phone normalization, EAT date validation, and server-side Standing Gate (`isListingLocked`).
- **AI Chat Independence:** AI Chat Assistant (`askDirectoryAssistant`) remains 100% free/included and is NOT gated behind SMS wallet balance.

OWNER EDIT SYSTEM (V3.8 / V4.1)
`sanitizeOwnerInput` (Typo Catcher) + `runOwnerUpdatePipeline` (Smart AI Orchestrator + Draft Mode + Live Page Cover + Automatic Story Cleanup) + `toggleListingBookings` (Booking ON/OFF + AI form/catalog generator) + `saveListingBookingItems` (Custom Booking Page items, payments & rules).
AI-triggering fields: `name`, `summary`, `phone`, `phoneDisplay`, `whatsapp`, `directions`, `hours`, `nicheSpecific`, `ownerStory`.
Non-AI fields: `email`, `website`, `socialLinks`, `gallery`, `thumbnail`, `thumbnailAlt` (saved without consuming AI quota).
Quota: 5 AI runs/month per listing (resets 1st of every month).

ADMIN LISTING & DIRECTORY CONTROLS (V3.8 / V4.1)
`js/listings.js`, `js/directories.js`, `js/claims.js`, `js/payments.js`, `js/bookings.js`, `js/wallet.js`, `js/business.js` (complete management suite for listings, positions, prices, claims, payments, drafts, bookings, booking form regeneration, and owner SMS wallets).

AI ASSISTANT (V4.2 — HYBRID HOMEPAGE + CONVERSATIONAL + SALES REP LISTING MODE)
`askDirectoryAssistant`:
- **Homepage Mode:** Uses `hybridSearch.answerHomepageQuery` (`searchIndex` + Zero-Read Intent Gate + RRF ranking) with clean bulleted output and English/Swahili/Sheng conversational adaptability.
- **Directory Mode:** Bulleted comparisons, `bookingItems` prices, Director Rule (first 3 contacts + "View Full Directory" link), and `isListingLocked(l)` contact protection.
- **Listing Mode (Sales Representative):** Uses `bookingItems` KES prices, `bookingPaymentConfig`, `bookingRulesConfig`, `hours`, `directions`, `services`, and `ownerStory`; outputs clickable `tel:`, `wa.me`, and `#book-now` links; strictly blocks/strips all contacts and booking links when `gated === true`.
- Deduplicates `chatHistory` cleanly (up to 6 real prior turns).

CLOUD FUNCTIONS (41 TOTAL)
All 41 functions deployed and stable on Node.js 22 runtime:
- 25 core functions + 2 incremental `searchIndex` sync triggers (`onDirectoryWriteSyncIndex`, `onBusinessWriteSyncIndex`) in `functions/index.js` + `functions/hybrid-search.js`
- 14 Booking & Wallet functions in `functions/booking-wallet.js` (untouched):
  `getOrGenerateBookingForm`, `saveListingBookingItems`, `getBookingChallenge`, `submitBooking`, `checkBookingStatus`, `toggleListingBookings`, `ownerRespondBooking`, `submitWalletTopUp`, `adminGetWalletTopUps`, `adminHandleWalletTopUp`, `adminAdjustWallet`, `adminGetBookings`, `adminCancelBooking`, `adminResendBookingSms`.

FOLDER STRUCTURE
directory-dashboard/
├── index.html — Login page
├── dashboard.html — Main dashboard (Directories, Business Pages, Claims, Payments, Bookings, SMS Wallets, Build Status)
├── css/styles.css — Dashboard styles
├── js/firebase-config.js — Firebase initialization
├── js/auth.js — Auth state
├── js/utils.js — Slug generation, validation
├── js/form-engine.js — renderNicheForm + AI field & booking form helpers
├── js/image-upload.js — Direct upload with compression (Admin thumbnail path)
├── js/directories.js — Directory management + quick Position & Price controls
├── js/listings.js — Listing form; deep-copy save; `annualPriceKES`, `directoryPosition`, Standing, Draft, Bookings/Wallet summary & read-only Owner Story
├── js/business.js — Business pages + `bookingsEnabled` toggle
├── js/publish.js — Publish button
├── js/claims.js — Pending Claims + Claimed Listings sub-tabs
├── js/payments.js — Payments tab
├── js/bookings.js — Bookings Overview tab (with selectedItems, payment choice, M-Pesa ref & rules accepted)
├── js/wallet.js — SMS Wallets, Top-Ups, Adjustments & Statement viewer tab
├── functions/index.js — 25 Core Cloud Functions + 2 Hybrid Search triggers + exports `booking-wallet.js`
├── functions/hybrid-search.js — Pre-computed Hybrid Search Index, 5-provider AI task router, Query Rewriter, Zero-Read Intent Gate & RRF Fusion
├── functions/booking-wallet.js — 14 Booking, Visual Catalog, Direct Payments, Rules, 30-Day Tracker, Wallet, Statement & Multi-Provider SMS Cloud Functions
├── functions/serviceAccountImages.json — Private key for `kedirectory-images` (gitignored!)
├── firebase.json — Hosting + Firestore (`rules` + `indexes`) + Storage rules config
├── firestore.rules — Security rules (including server-only `searchIndex`)
├── firestore.indexes.json — 4 Firestore Vector Indexes (`768` dims, `flat`) on `searchIndex`
├── storage.rules — Storage rules
└── DASHBOARD-KNOWLEDGE.md — This file

OPERATIONAL NOTES
Deploy timeout on flaky/IPv6 networks: run `set NODE_OPTIONS=--dns-result-order=ipv4first` before deploying.
Functions discovery timeout: run `set FUNCTIONS_DISCOVERY_TIMEOUT=60` before `firebase deploy --only functions[:name]`.
Firebase Functions CLI skips unchanged code hashes even after `functions:config:set`; touch a comment in `functions/booking-wallet.js` or `functions/hybrid-search.js` (or deploy target functions) whenever updating runtime config keys.
Storage deploy: use `firebase deploy --only storage`.
Vector Indexes deploy: use `firebase deploy --only firestore:indexes`.

CONTACT
WhatsApp: 0741 986 556
Email: stevemacharia356@gmail.com