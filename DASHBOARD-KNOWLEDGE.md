# KNOWLEDGE.md — KEDIRECTORY DASHBOARD V4.4 (CURRENT STATE)

PROJECT OVERVIEW
Vanilla JS mobile-friendly Admin Dashboard and Firebase Cloud Functions backend for managing Kedirectory directory listings, standalone business pages, self-created business submissions, ownership claims, annual subscriptions, customer bookings, SMS wallets, and the Hybrid AI Search Brain. Connects to the same Firebase project (`directory-engine-7a41f`) as the Owner Dashboard (`owners.kedirectory.co.ke`) and the Public Astro SSG Engine (`kedirectory.co.ke`).
Admin Dashboard URL: `https://admin-dashboard-dc821.web.app`

TECH STACK & RUNTIME
- Frontend: Vanilla HTML/CSS/JS + Firebase JS SDK v10.12.0 (Auth, Firestore, Storage, Functions) on Firebase Hosting
- Backend: Firebase Cloud Functions (Node.js 22 runtime, 46 exported functions across `functions/index.js`, `functions/hybrid-search.js`, `functions/booking-wallet.js`, and `functions/self-creation.js`)
- Image Processing: `sharp` (auto-orient + resize + WebP conversion)
- Databases & Storage: Cloud Firestore (with 4 Vector Indexes), Primary Bucket (`directory-engine-7a41f.firebasestorage.app`), Secondary Image Bucket (`kedirectory-images.firebasestorage.app`)

ADMIN DASHBOARD TABS
1. Directories (`js/directories.js`, `js/listings.js`) — Create/edit/publish/delete directory pages; manage listings with deep-copy save, quick `annualPriceKES` & `directoryPosition` controls, Standing status, pending Draft preview, Bookings/Wallet summary, and read-only Owner Story view.
2. Business Pages (`js/business.js`) — Create/edit/publish/delete standalone `/business/{slug}/` and `/{nicheSlug}-{locationSlug}/{slug}/` pages + `bookingsEnabled` toggle.
3. Claims & New Businesses (`js/claims.js`) — Three sub-tabs:
   - Pending Claims: Review owner claims and Approve (`adminApproveClaim`) or Reject.
   - New Businesses: Review self-created `listingSubmissions` (`adminGetListingSubmissions`) with Pending/Approved/Rejected/All filters, duplicate-warning alerts, Brain Matcher recommendation box, Existing Directory selector, editable URL preview (`/{routeDirectory}/{slug}/`), annual price setting, and 3 Admin actions (`adminApproveListingSubmission` as `existing_directory` or `standalone`, or `adminRejectListingSubmission`).
   - Claimed Listings: Unified view across both `directories` and claimed standalone `businesses` docs; filter by All / Active / Locked / Has Draft; quick Position, Price, Edit/Manage, Lock/Unlock (`adminSetListingStanding`), and Draft Approve/Reject (`adminHandleDraft`).
4. Payments (`js/payments.js`) — Review owner annual subscription payment notifications (`adminGetPaymentRequests`), preview pending drafts (`View Draft` for both directory listings and standalone `businesses` docs), approve & unlock for +1 year + run draft through AI pipeline (`approvePayment`), reject while preserving draft (`rejectPayment`), and inspect Payment History.
5. Bookings (`js/bookings.js`) — Cross-platform Bookings Overview (`adminGetBookings`): status pills, search by customer/phone/ref/business/M-Pesa ref/item name, filter by business, customer `selectedItems` & `estimatedTotalKES`, payment preference & M-Pesa ref badges, rules accepted pill, dynamic niche answers, `[Resend Owner SMS]`, `[Resend Customer SMS]` (`adminResendBookingSms`), and `[Cancel Booking]` (`adminCancelBooking`).
6. SMS Wallets (`js/wallet.js`) — Approve/reject manual M-Pesa wallet top-ups (`adminGetWalletTopUps`, `adminHandleWalletTopUp`), credit/debit any owner wallet (`adminAdjustWallet`), customize per-owner `smsPriceKES`, and inspect each owner's immutable M-Pesa-style `walletTransactions` usage statement.
7. Build Status (`js/publish.js`) — Trigger GitHub Actions Astro SSG rebuild/deploy (`triggerPublish`) and view status.

FIRESTORE DATA MODEL & COLLECTIONS (15 COLLECTIONS)
1. `directories/{directoryId}` — Directory page doc (`directory`, `nicheSlug`, `nicheDisplay`, `location`, `locationDisplay`, `locationDescription`, `county`, `subCounty`, `heroImage`, `heroImageAlt`, `heroImageStatus`, `status: 'published'|'draft'`, `categoryTag`, `globalFaqs`, `listings: Listing[]`, `lastModified`, `lastEditedAt`).
2. `businesses/{businessId}` — Standalone business page doc (`id`, `slug`, `routeType: 'niche_location'|undefined`, `routeDirectory`, `name`, `category`, `nicheSlug`, `nicheDisplay`, `tagline`, `summary`, `description`, `location`, `locationDisplay`, `locationSlug`, `county`, `phone`, `phoneDisplay`, `whatsapp`, `email`, `website`, `socialLinks`, `services`, `nicheSpecific`, `hours`, `openingHours`, `directions`, `coordinates`, `thumbnail`, `thumbnailAlt`, `thumbnailStatus`, `heroImage`, `heroImageAlt`, `gallery`, `faqs`, `blog`, `ownerStory`, `ownerStoryRaw`, `ownerStoryCleanedAt`, `status`, `ownerUid`, `ownerEmail`, `verified`, `bookingsEnabled`, `bookingItems`, `bookingPageIntro`, `bookingPaymentConfig`, `bookingRulesConfig`, `actionsLocked`, `actionsUnlockedUntil`, `trialStartedAt`, `trialEndsAt`, `aiUpdateCount`, `aiUpdateResetAt`, `annualPriceKES`, `directoryPosition`, `paymentHistory`, `draft`, `source`, `submissionId`, `lastEditedAt`).
3. `nicheFields/{nicheSlug}` — Firestore-first niche blueprints (`nicheSlug`, `nicheName`, `fields`, `layout: { directoryCard, listingPage }`, `galleryCategories`, `bookingFormFields`, `bookingCatalogTemplate`, timestamps).
4. `system/directory_overview` & `system/semantic_index` — Pre-computed town/category map (`compactPromptSummary`, `locations`, `niches`, `directoryLinks`) cached in Cloud Function RAM for 5 minutes + index rebuild status metadata.
5. `searchIndex/{docId}` — Pre-computed hybrid search docs (`dir_{dir}__{listing}` and `biz_{bizId}`) containing `entityType`, `sourceId`, `directorySlug`, `listingId`, `slug`, `name`, `url` (`/{dir}/{slug}/`, `/{routeDirectory}/{slug}/`, or `/business/{slug}/`), `directoryUrl`, `nicheSlug`, `nicheDisplay`, `locationSlug`, `locationDisplay`, `county`, `locationAliases`, `minPriceKES`, `maxPriceKES`, `priceCategory`, `bookingsEnabled`, `verified`, `isGated`, `directoryPosition`, `phone`, `phoneDisplay`, `whatsapp`, `topBookingItems`, `searchTokens`, `factSheet`, `embeddingHash`, native Firestore `FieldValue.vector(768)` `embedding`, `updatedAt`.
6. `claims/{claimId}` — Ownership claim requests (`directoryId`, `listingId`, `listingName`, `ownerUid`, `ownerEmail`, `status: 'pending'|'approved'|'rejected'`, `createdAt`, `approvedAt`).
7. `listingSubmissions/{submissionId}` — Self-created business submissions created exclusively via `submitNewBusinessListing` (`name`, `nicheSlug`, `nicheDisplay`, `isCustomNiche`, `location`, `locationSlug`, `county`, `phone`, `phoneDisplay`, `whatsapp`, `summary`, `directions`, `hours`, `ownerUid`, `ownerEmail`, `status: 'pending'|'approved'|'rejected'`, `brainMatch`, `duplicateWarnings`, `approvedMode`, `approvedTarget`, `createdAt`, `updatedAt`, `approvedAt`, `approvedBy`, `rejectedAt`, `rejectedBy`, `rejectionReason`).
8. `submissionRateLimits/{ownerUid}` — Server-only anti-spam submission tracking (`windowStartMs`, `count`, `lastSubmittedAtMs`, `updatedAt`).
9. `paymentRequests/{requestId}` — Annual subscription M-Pesa payment notifications (`targetType`, `businessId`, `listingId`, `listingSlug`, `listingName`, `directoryId` (`'__business__'` for standalone), `directoryName`, `ownerUid`, `ownerEmail`, `amountKES`, `mpesaReference`, `hasDraft`, `draftEditCount`, `status`, `createdAt`, approval/rejection audit fields).
10. `wallets/{ownerUid}` — One shared SMS wallet per owner (`ownerUid`, `ownerEmail`, `balanceKES`, `smsPriceKES` default `1.00`, `smsSentThisMonth`, `monthKey`, `lowWalletAlertSent`, `lastTopUpAt`, `createdAt`, `updatedAt`).
11. `walletTransactions/{txId}` — Immutable M-Pesa-style usage statement (`ownerUid`, `type: 'credit'|'debit'`, `amountKES`, `balanceAfterKES`, `description`, `refId`, `bookingId`, `createdAt`).
12. `walletTopUpRequests/{requestId}` — Manual M-Pesa SMS wallet top-up notifications (`ownerUid`, `ownerEmail`, `amountKES`, `mpesaReference`, `status`, `createdAt`, approval/rejection audit fields).
13. `bookings/{bookingId}` — Customer booking requests (`bookingRef` `BK-YYYY-NNNN`, `targetType`, `directoryId`, `listingId`, `listingSlug`, `businessId`, `businessName`, `nicheSlug`, `nicheDisplay`, `ownerUid`, `ownerPhone`, `ownerPhoneDisplay`, `ownerWhatsapp`, `customerName`, `customerPhone`, `customerPhoneDisplay`, `customerEmail`, `notes`, `nicheAnswers`, `selectedItems`, `estimatedTotalKES`, `paymentPreference`, `customerMpesaCode`, `acceptedRules`, `ownerPaymentConfig`, `formSchemaSnapshot`, `summaryLine`, `status: 'pending'|'confirmed'|'declined'|'completed'|'cancelled'`, `smsOwnerStatus`, `smsCustomerStatus`, `createdAt`, `respondedAt`, `updatedAt`).
14. `bookingRateLimits/{limitId}` — Server-only anti-spam cooldown docs (`lastBookingAtMs`, `updatedAt`) keyed by `${sha256(ip).slice(0,20)}_${targetKey}`.
15. `chatRateLimits/{ipHash}` — Server-only AI chat rate-limit docs (`windowStartMs`, `count`, `updatedAtMs`) keyed by `sha256(ip).slice(0,24)`.

SELF-CREATION, BRAIN MATCHER & UNIFIED PIPELINE (V4.4)
- **Live Duplicate Detector (`checkBusinessDuplicate`):** Checks `directories`, `businesses`, and pending `listingSubmissions` by normalized Kenyan phone (last 9 digits) and name + town match so owners are prompted to claim an existing listing instead of creating a duplicate.
- **Minimal Submission (`submitNewBusinessListing`):** Validates minimal business form, enforces Hindi = Lamu County rule, enforces `submissionRateLimits` (60s cooldown, max 5 per 24h, max 3 pending per owner), runs Brain Matcher (scoring existing `directories` by town/alias + niche/synonym, checking `nicheFields/{nicheSlug}`, and proposing `/{nicheSlug}-{locationSlug}/{businessSlug}/`), and writes `listingSubmissions`.
- **Admin Approval (`adminApproveListingSubmission`):** Enforces strict server-side duplicate URL guard across BOTH `directories` and `businesses` (checks phone duplicates unless Admin overrides, and auto-suffixes `-2`, `-3` only when genuinely a separate business). Supports:
  - `existing_directory`: Inserts into `directories/{dirId}.listings[]` with `verified: true`, 14-day trial, and initial AI Summary/FAQs/Blog (`aiUpdateCount: 0`).
  - `standalone`: Auto-generates `nicheFields/{nicheSlug}` (`fields`, `layout`, `galleryCategories`) if missing, generates initial AI Summary/FAQs/Blog (`aiUpdateCount: 0`), and writes `businesses/{routeDirectory}__{slug}` with `routeType: 'niche_location'`, `routeDirectory`, `slug`, `status: 'published'`, `verified: true`, 14-day trial -> triggers `onBusinessWriteSyncIndex`.
- **Unified Owner & Payment Pipeline (`functions/index.js`):** `verifyListingOwnership`, `runOwnerUpdatePipeline`, `uploadGalleryPhotoToImages`, `sanitizeOwnerInput`, `sanitizeOwnerStory`, `submitPaymentRequest`, `approvePayment`, `adminSetListingStanding`, `adminHandleDraft`, and `askDirectoryAssistant` all support both directory listings and standalone `businesses` documents (`directoryId === '__business__'` or `targetType === 'business'`).

DYNAMIC NICHES (UNLIMITED) & AI LAYOUT ENGINE (V1.8 / V4.2)
Niche type is free text; zero hardcoded niche arrays in `js/form-engine.js`, Owner Dashboard, or Astro Engine.
On niche creation/setup (or custom-niche self-creation approval), AI generates and persists 4 artifacts into `nicheFields/{nicheSlug}`:
1. `fields` via `getNicheFields` (6–8 niche-specific fields; excludes price/location/contact/toggle/"Other").
2. `layout` via `generateNicheLayout` (`directoryCard` max 5 keys; `listingPage` ordered UX sections).
3. `bookingFormFields` via `getOrGenerateBookingForm` (1–6 customer booking questions; sanitized server-side; generic `[Preferred Date, Preferred Time]` fallback).
4. `bookingCatalogTemplate` via `getOrGenerateBookingForm` (`sectionTitle`, `itemLabel`, `categories`, `unitOptions`, `sampleItems`, `suggestedRules`).
Additionally, `getNicheGalleryCategories` returns deterministic Core-5 defaults or generates & caches 4–6 tailored photo folders into `nicheFields/{nicheSlug}.galleryCategories`.
Cached artifacts NEVER regenerate unless Admin explicitly clicks `[Regenerate Booking Form]`.

AI ENGINE SYSTEM (V4.2) — MULTI-PROVIDER TASK-ROUTED MATRIX
`functions/hybrid-search.js` implements a 5-provider task router (`groq`, `deepseek`, `gemini`, `openai`, `mistral`) that skips any unconfigured key and walks ordered fallback chains:
- `query_rewrite`: `groq` → `gemini` → `mistral` → `openai` → `deepseek` (`2.8s` timeout + instant local regex/Swahili/typo fallback)
- `chat_reply`: `deepseek` → `gemini` → `openai` → `mistral` → `groq`
- `content_gen`: `deepseek` → `openai` → `mistral` → `gemini` → `groq`
- `moderation_typo`: `groq` → `mistral` → `openai` → `gemini` → `deepseek`
- `embedding`: Single consistent model (`gemini-embedding-001`, 768 dimensions) — never mixed across providers; keyword search carries 100% if embeddings are unavailable.
Legacy Safety Net: `functions/index.js` retains `callDeepSeek()` and `callGemini()` inside `callAI()` if `callTaskAI()` fails across all providers.
Timeouts: Standard AI callables `120s`; `runOwnerUpdatePipeline`, `approvePayment`, `adminHandleDraft`, `adminApproveListingSubmission`, and `rebuildSemanticIndex` use `300s`.

LOCATION CLARITY RULE (V3.3 / V4.2)
Every text-generating prompt and index normalizer enforces: "If the location name is 'Hindi', it refers to the town of Hindi in Lamu County, Kenya. ALWAYS write in English (or the visitor's Swahili/Sheng tone), never in the Hindi language."

HYBRID AI BRAIN & PRE-COMPUTED SEARCH INDEX (V4.2 / V4.4)
Module: `functions/hybrid-search.js` + `firestore.indexes.json` (4 deployed 768-dim `flat` COSINE vector indexes on `searchIndex`: `embedding`, `locationSlug + embedding`, `nicheSlug + embedding`, `locationSlug + nicheSlug + embedding`).
- Incremental Sync: `onDirectoryWriteSyncIndex` and `onBusinessWriteSyncIndex` triggers update `searchIndex` and `system/directory_overview` on every write; `rebuildSemanticIndex` performs full re-sync and deletes stale docs.
- `buildBusinessIndexPayload` supports both legacy `/business/{slug}/` and `routeType: 'niche_location'` (`/{routeDirectory}/{slug}/`) URLs, plus `summary`, `nicheDisplay`, and `nicheSpecific`.
- SHA-256 `embeddingHash` skips re-embedding unchanged listings.
- Zero-Read Intent Gate + Conversation-Aware Query Rewriter: resolves follow-ups from `chatHistory`, fixes typos, translates Swahili/Sheng, and answers greetings/overview/broad queries directly from 5-min RAM-cached `system/directory_overview` (0 `searchIndex` reads, zero-loop guard).
- Dual Hybrid Retrieval + RRF Fusion: runs Firestore `findNearest()` vector search + `array-contains-any` keyword search (<= 25 tokens) + metadata filters in parallel, fuses with Reciprocal Rank Fusion + business rules (`!isGated`, `directoryPosition`, `maxPriceKES`, `bookingsEnabled`), and passes top 7 `factSheet`s to `chat_reply`.

SECURITY & HARDENING ARCHITECTURE (V3.6 / V4.4)
Identity & Admin Authority:
- Fixed Master Admin UID: `HeFAnMcMYmezlygWylwOSga7OEv1` | Email: `stevemacharia356@gmail.com`
- `isAdmin()` checks custom claim `admin == true` with UID fallback in `firestore.rules`, `storage.rules`, and `functions/index.js`.
Firestore Rules (`firestore.rules`):
- `directories/{directoryId}` & `businesses/{businessId}`: `allow read: if true; allow create, update, delete: if isAdmin();` — zero direct owner/user writes; all owner mutations run through verified Cloud Functions using Admin SDK.
- `claims/{claimId}`: `create` requires `request.auth != null`, exact 7-key allowlist (`directoryId`, `listingId`, `listingName`, `ownerUid`, `ownerEmail`, `status`, `createdAt`), `ownerUid == request.auth.uid`, `status == 'pending'`, lowercase token email match, and string length limits; `read` by `isAdmin()` or owning `ownerUid`; `update, delete` strictly `isAdmin()`.
- `listingSubmissions/{submissionId}`: `create: if false` (created exclusively via `submitNewBusinessListing` Cloud Function), `read` by `isAdmin()` or owning `ownerUid`, `update, delete: if isAdmin()`.
- `paymentRequests` & `walletTopUpRequests`: `create: if false`, `read` by `isAdmin()` or owning `ownerUid`, `update, delete: if isAdmin()`.
- `wallets/{ownerUid}` & `walletTransactions/{txId}`: `read` by `isAdmin()` or owning `ownerUid`, `write: if false`.
- `bookings/{bookingId}`: `create: if false`, `read` by `isAdmin()` or owning `ownerUid` (customer PII protected; 30-day public status uses HMAC-signed `checkBookingStatus`), `update, delete: if isAdmin()`.
- `searchIndex/{docId}`: `read: if isAdmin(); write: if false;`.
- `bookingRateLimits/{limitId}`, `submissionRateLimits/{limitId}`, & `chatRateLimits/{ipHash}`: `read, write: if false;` (server-only).
Storage Rules (`storage.rules`):
- `allow read: if true; allow write: if isAdmin();` (open `owners/{userId}` bucket write removed; owners upload exclusively via `uploadGalleryPhotoToImages` to `kedirectory-images` with 8 MB payload limit and `sharp` WebP re-encoding).
Cloud Functions Security (`functions/index.js` & `functions/self-creation.js`):
- `isAdmin(context)` strictly enforced on `triggerPublish`, `rebuildSemanticIndex`, `getNicheFields`, `generateLocationDescription`, `generateNicheLayout`, `adminGetClaims`, `adminApproveClaim`, `adminGetPaymentRequests`, `approvePayment`, `rejectPayment`, `adminSetListingStanding`, `adminHandleDraft`, `adminGetListingSubmissions`, `adminApproveListingSubmission`, `adminRejectListingSubmission`, plus all 6 Admin functions in `booking-wallet.js`.
- `setAdminClaim` enforces exact `ADMIN_UID` + `ADMIN_EMAIL`.
- `getNicheGalleryCategories`, `checkBusinessDuplicate`, and `submitNewBusinessListing` require `context.auth`.
- `verifyListingOwnership` checks `isAdmin(context)` or `listing.ownerUid === uid` or `coOwnerUids.includes(uid)` across both `directories` and `businesses` (`__business__`).
- Strict Owner Field Allowlist (`sanitizeOwnerUpdatePayload`): enforced in BOTH `runOwnerUpdatePipeline` (live & draft) and `applyOwnerUpdateAndAI` across `directories` and `businesses`. Only allows `name`, `phone`, `phoneDisplay`, `whatsapp`, `email`, `website` (protocol-checked), `summary`, `directions`, `hours`, `coordinates` (lat/lng range-checked), `socialLinks` (fb/ig/tw protocol-checked), `nicheSpecific` (key/size-clamped), `gallery` (`https?://` URLs only), `ownerStory` (<= 5,000 chars), `thumbnail` (`https?://` only), and `thumbnailAlt`. Protected fields (`verified`, `actionsLocked`, `actionsUnlockedUntil`, `trialEndsAt`, `annualPriceKES`, `directoryPosition`, `ownerUid`, `coOwnerUids`, `aiUpdateCount`, `paymentHistory`, `bookingsEnabled`, `bookingItems`) can NEVER be modified via `runOwnerUpdatePipeline`.
- `askDirectoryAssistant` Hardening:
  - Per-IP rate limit: max 20 requests per 10 minutes (`chatRateLimits`).
  - Input limits: `question` max 400 chars (angle brackets stripped); `chatHistory` max 6 turns * 500 chars; invalid `mode` rejected.
  - Authoritative Lookup: in `listing` and `directory` modes, fetches the published Firestore `directories` or `businesses` document (supporting both legacy `/business/{slug}/` and `routeType: 'niche_location'` via `routeDirectory` + `slug`), enforcing `isListingLocked()` server-side; clamps fallback payloads if lookup isn't matched.
  - Prompt-Injection Defense: wraps visitor history/question in `<conversation_history>` and `<visitor_question>` delimiters with explicit untrusted-data system instructions.
Hosting Security Headers (`firebase.json`):
- `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `Strict-Transport-Security: max-age=31536000; includeSubDomains`.

STANDING, TRIAL, PAYMENT & DRAFT SYSTEM (V3.6 — Phase A / V4.4)
Canonical Lock Rule (`isListingLocked(listing, now)` — mirrored across Backend, Owner Dashboard, and Engine):
- Unclaimed (`verified !== true`): never locked (`false`).
- `actionsLocked === true`: Locked (`true`).
- `actionsLocked === false`: Unlocked unless `actionsUnlockedUntil` exists and `now > actionsUnlockedUntil`.
- `actionsLocked == null`: 14-day trial decides (`now > trialEndsAt` → Locked; otherwise active).
Draft Mode (`runOwnerUpdatePipeline`):
- Works identically on both `directories` listings and `businesses` docs.
- When locked, saves `extractDraftPayload(sanitizedNewData)` (excluding `thumbnail`/`thumbnailAlt`) into `listing.draft` with `editedAt` & `editCount`, EXCEPT `thumbnail` & `thumbnailAlt` (plus `heroImage`/`heroImageAlt` on `businesses`) which ALWAYS update live so the main cover photo stays fresh even while locked.
- When `approvePayment` or `adminHandleDraft('approve')` runs, `draft` merges through `applyOwnerUpdateAndAI` (Clean Owner Story → Summary → FAQs → Blog), clears `draft`, and `approvePayment` sets `actionsLocked: false`, `actionsUnlockedUntil: +1 year`, and appends to `paymentHistory`.

GALLERY & SECOND FIREBASE PROJECT (V3.7 — Phase B)
- Dedicated bucket: `kedirectory-images.firebasestorage.app` (Fine-grained ACL + `allUsers: Storage Object Viewer`).
- Key file: `functions/serviceAccountImages.json` (gitignored, packaged on Functions deploy).
- `uploadGalleryPhotoToImages` (`512MB`, `120s`): verifies ownership (across both `directories` and `businesses`), enforces 8 MB payload cap, compresses to `1400px` WebP q85 via `sharp`, uploads to `owners/{dir}/{listing}/{category}-{id}.webp`, sets `makePublic()`, returns public GCS URL + AI-generated alt text (also handles `Booking-{category}` catalog item photos).

OWNER STORY — E-E-A-T AUTOMATIC AI CHAIN (V3.8 — Phase C)
- Fields: `ownerStory` (AI-cleaned), `ownerStoryRaw` (original backup), `ownerStoryCleanedAt`.
- Automatic Chaining in `applyOwnerUpdateAndAI`: Step 0 `cleanOwnerStoryWithAI` (`moderation_typo` task) → `generateBusinessSummary` → `generateFAQs` → `generateBlog`.
- Quota: 5 AI runs/month per listing (resets 1st of month). Non-AI fields (`email`, `website`, `socialLinks`, `gallery`, `thumbnail`, `thumbnailAlt`) save without consuming quota.

BOOKING & SMS WALLET SYSTEM (V4.1 — Phase E+, `functions/booking-wallet.js` untouched)
- Visual Catalog, Direct Payments & Rules (`saveListingBookingItems`): max 50 `bookingItems`, 0–3 WebP photos/item, `bookingPageIntro`, `bookingPaymentConfig` (Paybill/Till/M-Pesa Phone/Cash + optional `acceptsPayOnArrival`, `acceptsPayAfterConfirm`, `acceptsPayBefore`), `bookingRulesConfig` (advance notice, service mode, cancellation policy, up to 12 custom rules). Payment is never mandatory; every booking starts as `pending` for owner Accept/Decline.
- 30-Day Customer Booking Tracker (`submitBooking` + `checkBookingStatus`): recalculates `selectedItems` totals server-side, verifies rules checkbox, normalizes Kenya `07xx`/`01xx` phones, validates EAT dates, returns HMAC-SHA256 `trackingToken` + 30-day `expiresAt` (`checkBookingStatus` returns live status & payment info with zero PII).
- Anti-Abuse: HMAC-SHA256 math challenge (`getBookingChallenge`, 2s min fill, 15m expiry), hidden honeypot, 10-min per-IP-per-listing rate limit (`bookingRateLimits`), server-side `isListingLocked()`.
- Shared SMS Wallet (`wallets/{ownerUid}` + `walletTransactions`): atomic `runTransaction` debit before sending + auto-refund if SMS provider fails; single Low-Wallet alert `< KES 5.00`; 160-char GSM-7 cap.
- Multi-Provider SMS (`sendSmsViaProvider`): TalkSasa active (`TALK-SASA`, ~KES 0.35 cost / KES 1.00 billed), TextBee backup, Africa's Talking backup. AI Chat (`askDirectoryAssistant`) remains 100% free regardless of wallet balance.

COMPLETE CLOUD FUNCTIONS INVENTORY (46 DEPLOYED)
Core & AI (`functions/index.js` — 25 functions + 2 triggers):
1. `processImage` (Storage `onFinalize`) — Legacy `-raw.` thumbnail/hero WebP processor.
2. `triggerPublish` (`onCall`, Admin) — Dispatches GitHub Actions `manual-deploy`.
3. `rebuildSemanticIndex` (`onCall`, Admin, 300s) — Full rebuild of `searchIndex` + `directory_overview`.
4. `getNicheFields` (`onCall`, Admin) — Generates niche form fields.
5. `generateLocationDescription` (`onCall`, Admin) — Generates 2-paragraph location intro.
6. `generateBusinessSummary` (`onCall`, Owner/Admin) — Generates 60–100 word E-E-A-T summary.
7. `generateBlog` (`onCall`, Owner/Admin) — Generates `[BLOG TITLE]`/`[BLOG EXCERPT]`/`[BLOG BODY]`.
8. `generateFAQs` (`onCall`, Owner/Admin) — Generates 3 JSON FAQs.
9. `generatePhotoAltText` (`onCall`, Owner/Admin) — Vision alt-text generator.
10. `generateNicheLayout` (`onCall`, Admin) — Generates `directoryCard` & `listingPage` JSON layout.
11. `askDirectoryAssistant` (`onCall`, Public, IP rate-limited) — Homepage hybrid AI, Directory comparison, Sales-Rep Listing AI (supports `directories` & `businesses`).
12. `adminGetClaims` (`onCall`, Admin) — Fetches pending claims.
13. `adminApproveClaim` (`onCall`, Admin) — Sets `ownerUid`, `verified: true`, 14-day trial, `actionsLocked: null`.
14. `setAdminClaim` (`onCall`, Master Admin UID+Email) — Sets `{ admin: true }` custom claim.
15. `sanitizeOwnerInput` (`onCall`, Owner/Admin) — Proofreads owner text fields (Typo Catcher, supports `directories` & `businesses`).
16. `runOwnerUpdatePipeline` (`onCall`, Owner/Admin, 300s) — Allowlisted live AI pipeline or locked Draft Mode (supports `directories` & `businesses`).
17. `submitPaymentRequest` (`onCall`, Owner/Admin) — Submits/updates annual subscription M-Pesa notification (supports `directories` & `businesses`).
18. `adminGetPaymentRequests` (`onCall`, Admin) — Lists last 100 payment requests.
19. `approvePayment` (`onCall`, Admin, 300s) — Unlocks +1 year, applies draft via AI, logs `paymentHistory` (supports `directories` & `businesses`).
20. `rejectPayment` (`onCall`, Admin) — Rejects payment notification (keeps draft).
21. `adminSetListingStanding` (`onCall`, Admin) — Manual lock/unlock override (supports `directories` & `businesses`).
22. `adminHandleDraft` (`onCall`, Admin, 300s) — Direct approve/reject of pending draft (supports `directories` & `businesses`).
23. `uploadGalleryPhotoToImages` (`onCall`, Owner/Admin, 512MB) — Uploads WebP to `kedirectory-images` + AI alt text (supports `directories` & `businesses`).
24. `getNicheGalleryCategories` (`onCall`, Authenticated) — Returns/generates niche gallery folders.
25. `sanitizeOwnerStory` (`onCall`, Owner/Admin) — Standalone owner story cleaner (supports `directories` & `businesses`).
26. `onDirectoryWriteSyncIndex` (Firestore `onWrite`) — Syncs `searchIndex` & `directory_overview`.
27. `onBusinessWriteSyncIndex` (Firestore `onWrite`) — Syncs `searchIndex` & `directory_overview`.
Booking & Wallet (`functions/booking-wallet.js` — 14 functions, untouched):
28. `getOrGenerateBookingForm` (`onCall`, Authenticated / Admin for `forceRegenerate`)
29. `saveListingBookingItems` (`onCall`, Owner/Admin)
30. `getBookingChallenge` (`onRequest`, Public)
31. `submitBooking` (`onRequest`, Public, anti-abuse + IP rate limit)
32. `checkBookingStatus` (`onRequest`, Public, HMAC-token verified)
33. `toggleListingBookings` (`onCall`, Owner/Admin)
34. `ownerRespondBooking` (`onCall`, Owner/Admin)
35. `submitWalletTopUp` (`onCall`, Authenticated Owner)
36. `adminGetWalletTopUps` (`onCall`, Admin)
37. `adminHandleWalletTopUp` (`onCall`, Admin)
38. `adminAdjustWallet` (`onCall`, Admin)
39. `adminGetBookings` (`onCall`, Admin)
40. `adminCancelBooking` (`onCall`, Admin)
41. `adminResendBookingSms` (`onCall`, Admin)
Self-Creation & Brain Matcher (`functions/self-creation.js` — 5 functions):
42. `checkBusinessDuplicate` (`onCall`, Authenticated) — Live duplicate check across `directories`, `businesses`, and pending `listingSubmissions`.
43. `submitNewBusinessListing` (`onCall`, Authenticated) — Rate-limited minimal submission + Hindi/Lamu rule + duplicate warning + Brain Matcher.
44. `adminGetListingSubmissions` (`onCall`, Admin) — Fetches last 100 submissions + directory catalog list.
45. `adminApproveListingSubmission` (`onCall`, Admin, 300s) — Duplicate URL guard + approve into existing directory or standalone `niche_location` page with custom niche auto-generation, initial AI Summary/FAQs/Blog, and 14-day trial.
46. `adminRejectListingSubmission` (`onCall`, Admin) — Rejects submission with optional reason.

RUNTIME CONFIG & SECRETS (`functions.config()` / ENV)
- AI Keys: `deepseek.key`, `gemini.key`, `groq.key`, `openai.key`, `mistral.key`
- CI/CD: `github.token` (triggers `stevemacharia356-lgtm/directory-engine` repository dispatch)
- SMS: `sms.provider`, `talksasa.token`, `talksasa.sender_id` (`TALK-SASA`), `textbee.key`, `textbee.device_id`, `textbee.sim_slot`, `africastalking.*`
- Booking Security: `booking.secret` (or `BOOKING_CAPTCHA_SECRET`) for HMAC math challenge & 30-day `trackingToken`
- `.gitignore`: excludes `serviceAccountKey.json`, `serviceAccountImages.json`, `functions/serviceAccountImages.json`, `firebase-debug*.log`, `*.backup`.

FOLDER STRUCTURE
directory-dashboard/
├── index.html — Admin login page
├── dashboard.html — Main dashboard (Directories, Business Pages, Claims & New Businesses, Payments, Bookings, SMS Wallets, Build Status)
├── css/styles.css — Dashboard styles
├── js/ — `firebase-config.js`, `auth.js`, `utils.js`, `form-engine.js`, `image-upload.js`, `directories.js`, `listings.js`, `business.js`, `publish.js`, `claims.js`, `payments.js`, `bookings.js`, `wallet.js`
├── functions/index.js — 25 Core Cloud Functions + 2 Hybrid Search triggers + exports `booking-wallet.js` & `self-creation.js`
├── functions/hybrid-search.js — Pre-computed Hybrid Search Index, 5-provider AI task router, Query Rewriter, Zero-Read Intent Gate & RRF Fusion
├── functions/booking-wallet.js — 14 Booking, Visual Catalog, Direct Payments, Rules, 30-Day Tracker, Wallet, Statement & Multi-Provider SMS Cloud Functions (untouched)
├── functions/self-creation.js — 5 Self-Creation, Live Duplicate Detection, Brain Matcher & Admin Approval Cloud Functions
├── functions/serviceAccountImages.json — Private key for `kedirectory-images` (gitignored!)
├── firebase.json — Hosting (with HTTP security headers) + Firestore (`rules` + `indexes`) + Storage rules config
├── firestore.rules — Hardened security rules
├── firestore.indexes.json — 4 Firestore Vector Indexes (`768` dims, `flat`) on `searchIndex`
├── storage.rules — Admin-only write Storage rules
└── DASHBOARD-KNOWLEDGE.md — This file

OPERATIONAL NOTES
- Deploy timeout on flaky/IPv6 networks: run `set NODE_OPTIONS=--dns-result-order=ipv4first` before deploying.
- Functions discovery timeout: run `set FUNCTIONS_DISCOVERY_TIMEOUT=60` before `firebase deploy --only functions[:name]`.
- Firebase Functions CLI skips unchanged code hashes even after `functions:config:set`; touch a comment in `functions/booking-wallet.js` or `functions/hybrid-search.js` (or deploy target functions) whenever updating runtime config keys.
- Deploy rules/indexes: `firebase deploy --only firestore:rules`, `firebase deploy --only storage`, `firebase deploy --only firestore:indexes`.

CONTACT
WhatsApp: 0741 986 556
Email: stevemacharia356@gmail.com