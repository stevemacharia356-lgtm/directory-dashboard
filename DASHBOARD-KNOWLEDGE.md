# KNOWLEDGE.md — KEDIRECTORY DASHBOARD V4.9 (PHASE 5C COMPLETE)

PROJECT OVERVIEW
Vanilla JS mobile-friendly Admin Dashboard and Firebase Cloud Functions backend for managing Kedirectory directory listings, standalone business pages, self-created business submissions, marketing-worker pages, ownership claims, annual subscriptions, customer bookings, SMS wallets, automated lifecycle/M-Pesa/Admin SMS alerts, Hybrid AI Search Brain, and Ecosystem Analytics & Page Health. Connects to the same Firebase project (`directory-engine-7a41f`) as the Owner Dashboard (`owners.kedirectory.co.ke`), Worker App (`employee.kedirectory.co.ke`), and the Public Astro SSG Engine (`kedirectory.co.ke`).
Admin Dashboard URL: `https://admin-dashboard-dc821.web.app`

TECH STACK & RUNTIME
- Frontend: Vanilla HTML/CSS/JS + Firebase JS SDK v10.12.0 (Auth, Firestore, Storage, Functions) on Firebase Hosting
- Backend: Firebase Cloud Functions (Node.js 22 runtime, `firebase-functions ^4.9.0`, `firebase-admin ^12.7.0`, 81 exported functions across `functions/index.js`, `functions/hybrid-search.js`, `functions/booking-wallet.js`, `functions/self-creation.js`, `functions/utils-geo.js`, `functions/niche-engine.js`, `functions/ai-bundles.js`, `functions/lifecycle.js`, `functions/worker.js`, and `functions/analytics.js`)
- Image Processing: `sharp ^0.35.3` (auto-orient + resize + WebP conversion)
- Databases & Storage: Cloud Firestore (4 Vector Indexes + 5 Composite Indexes), Primary Bucket (`directory-engine-7a41f.firebasestorage.app`), Secondary Image Bucket (`kedirectory-images.firebasestorage.app`)

ADMIN DASHBOARD TABS & GLOBAL ALERTS (FRONTEND UI — V4.7 / MOBILE POLISH V4.8 / ANALYTICS V4.9)
- **Mobile & Responsive Header (`dashboard.html`, `css/styles.css`):** Two-row sticky header separating `.header-top` (back button, title, `#adminAlertBellBtn` with readable `#f1f5f9`/`#0f172a` contrast, and `.nav-logout-btn`) from `.dashboard-nav` (9 section pills that wrap cleanly on desktop and scroll horizontally with `scroll-snap-type` + `scrollIntoView` active centering on `<= 768px` with zero clipped text). Preserves initial `#hash` tab on page reload (`normalizeAdminTabName`), `.tabs` / `.tab.active` uses `overflow-y: hidden` + `inset` underline to prevent sub-tab vertical scrollbars, and `html, body` uses `overflow-x: clip` to keep sticky headers working without horizontal page wobble.
- **Header Notification Bell & Live Alerts Drawer (`dashboard.html`):** `#adminAlertBellBtn` + live unread badge `#adminAlertBadge` polling `adminListNotifications({ limit: 50 })` every 60s when visible. Slide-over `#adminAlertsDrawer` displays unread highlights, `SMS Sent` pills, 1-tap tab jump (`openAlertActionTab` normalizes `'wallet' → 'wallets'` and `'overview' → 'directories'`), 1-tap WhatsApp outreach (`openCustomWhatsApp`) when `ownerPhone` is present, external live link (`View ↗`), single/bulk mark-read (`adminMarkNotificationRead`), and an **⚙ SMS Settings** panel (`adminGetAlertSettings` / `adminSaveAlertSettings` — TalkSasa direct Admin SMS ON by default to `+254741986556`, configurable across all 10 `DEFAULT_ADMIN_SMS_EVENTS`, zero SMS wallet required).
1. **Directories (`js/directories.js`, `js/listings.js`)** —
   - **Directory Hub Opportunities Panel:** Calls `adminGetDirectoryOpportunities({ minCount: 3 })` to detect 3+ standalone `niche_location` pages sharing `(nicheSlug, locationSlug)` and offers **`🚀 1-Click Promote Hub`** (`adminPromoteDirectoryOpportunity`) to create a published Directory Hub with 2-in-1 AI content.
   - Create/edit/publish/delete directory pages with **Town → County auto-fill** (`lookupKenyaCounty`, enforcing Hindi = `Lamu County`) saving `county` and `subCounty`, `👷 Worker` and `🚀 Promoted Hub` badges on cards, clean `onSnapshot` listener cleanup (`window._dirUnsub`), and 1-tap WhatsApp buttons on directory listings.
   - Manage listings (`js/listings.js`) with deep-copy save (`Object.assign({}, base, ...)` preserves `createdByWorkerUid`, `workerSource`, `createdAt`, `workerAiUpdateCount`), **`⚡ Smart Auto-Fill (URL / Text)`** (`openSmartAutoFillModal` → `extractBusinessDetails`), **Google Maps Link Extractor** (`resolveGoogleMapLinkInput` → `extractCoordsFromMapsUrl` / `resolveMapLink`), `👷 Created by Marketing Worker` badge, 1-tap WhatsApp outreach (`openCustomWhatsApp`, pre-filling `claim.html` link if unclaimed), editable `email`, `website`, `hours`, `socialLinks`, quick `annualPriceKES` (defaults to `2000`, Admin-overridable) & `directoryPosition` controls, Standing status, pending Draft preview, Bookings/Wallet summary, and read-only Owner Story view. Directory slug format: `[nicheSlug, categoryTag?, locationSlug].join('-')`.
2. **Business Pages (`js/business.js`)** — Create/edit/publish/delete standalone `/business/{slug}/` and `/{nicheSlug}-{locationSlug}/{slug}/` (`niche_location`) pages + `bookingsEnabled` toggle, **`⚡ Smart Auto-Fill (URL / Text)`**, **Google Maps Link Extractor**, **Town → County auto-fill** (`#bizCounty`), locked URL slug & route warning on `niche_location` and existing business edits (never overwriting `docId`, `slug`, or `routeDirectory`), `👷 Worker` and `Standalone Hub` badges on cards & edit header, 1-tap WhatsApp outreach (`?dir=__business__&id=...` claim link if unclaimed), `summary`/`email`/`website`/`hours`/`socialLinks`/`thumbnail` sync, and clean `onSnapshot` listener cleanup (`window._bizUnsub`).
3. **Claims & New Businesses (`js/claims.js`)** — Three sub-tabs:
   - Pending Claims: Review owner claims across BOTH `directories` AND standalone `__business__` docs (reads `businesses/{listingId}` when `claim.directoryId === '__business__'`), showing `Standalone` and `👷 Worker Page` badges, business phone, 1-tap WhatsApp outreach, and Approve (`adminApproveClaim`) / Reject.
   - New Businesses: Review self-created `listingSubmissions` (`adminGetListingSubmissions`) with Pending/Approved/Rejected/All filters, duplicate-warning alerts, Brain Matcher recommendation box, Existing Directory selector, editable URL preview (`/{routeDirectory}/{slug}/`), annual price setting (defaults to `2000`, Admin-overridable), 1-tap WhatsApp owner outreach, and 3 Admin actions (`adminApproveListingSubmission` as `existing_directory` or `standalone`, or `adminRejectListingSubmission`).
   - Claimed Listings: Unified view across both `directories` and claimed standalone `businesses` docs; filter by All / Active / Locked / Has Draft; `👷 Worker` badges, 1-tap WhatsApp outreach (pre-filling renewal prompt when locked), quick Position, Price (defaults to `2000`, Admin-overridable via `💰 Price`), direct `Edit Business` (`editBusiness`) / `Edit / Manage` (`showListingForm`), Lock/Unlock (`adminSetListingStanding`), and Draft Approve/Reject (`adminHandleDraft`).
4. **Payments (`js/payments.js`)** — Includes **M-Pesa SMS Auto-Matcher** panel (`reconcileMpesaMessages` with `🔍 Preview Matches` and `⚡ Auto-Match & Approve`, `Ksh2,000.00` placeholder), 1-tap WhatsApp confirmation on both Pending Requests and Payment History rows (resolves owner phone from request, `businesses`, or `directories` on demand; `2000` fallback), review owner annual subscription payment notifications (`adminGetPaymentRequests`), preview pending drafts (`View Draft` for both directory listings and standalone `businesses` docs), approve & unlock for +1 year + run draft through AI pipeline (`approvePayment`), reject while preserving draft (`rejectPayment`), and inspect Payment History.
5. **Bookings (`js/bookings.js`)** — Cross-platform Bookings Overview (`adminGetBookings`): status pills, search by customer/phone/ref/business/M-Pesa ref/item name, filter by business, customer `selectedItems` & `estimatedTotalKES`, payment preference & M-Pesa ref badges, rules accepted pill, dynamic niche answers, `[Resend Owner SMS]`, `[Resend Customer SMS]` (`adminResendBookingSms`), and `[Cancel Booking]` (`adminCancelBooking`).
6. **SMS Wallets (`js/wallet.js`)** — Includes **M-Pesa SMS Auto-Matcher** panel (`reconcileMpesaMessages`), 1-tap WhatsApp outreach on Pending Top-Ups, Owner SMS Wallets (auto low-balance prompt when balance `<= KES 5`), and Top-Up History, approve/reject manual M-Pesa wallet top-ups (`adminGetWalletTopUps`, `adminHandleWalletTopUp`), credit/debit any owner wallet (`adminAdjustWallet`), customize per-owner `smsPriceKES`, inspect each owner's immutable M-Pesa-style `walletTransactions` usage statement, and index owners & phones across both `directories` and `businesses` in `fetchClaimedOwnersLookup()`.
7. **Workers (`js/workers.js`)** — Provision & manage marketing workers for `employee.kedirectory.co.ke`: stats strip (Total Workers, Active Workers, Pages Created, Pages Claimed, Worker Niches), **`+ Add Worker`** modal (`adminCreateWorker`) displaying one-time temporary password with Copy Credentials + 1-tap WhatsApp handoff, search/status filter (`All`/`Active`/`Deactivated`), **`Activate / Deactivate`** (`adminSetWorkerActive` with instant `revokeRefreshTokens`), **`Reset Password`**, **`View Pages`** modal (queries worker's directory listings via `workerUids` + standalone `businesses` via `createdByWorkerUid` with live URLs & claim status), **`💬 WhatsApp`**, and **Worker-Created Niches** sub-list displaying `validatorWarnings`.
8. **Analytics (`js/analytics.js`, V4.9 — Phase 5C)** — Mobile-friendly System Health & Ecosystem Analytics powered by `adminGetAnalytics`: 7d/30d/90d period selector, **System Health Score (`0–100`)** banner with clickable health checks jumping straight to target tabs, Top KPI cards (`Total Cash Collected`, `Visitor Views`, `Customer Leads & CTR`, `Business Pages & Claim %`), interactive inline SVG Daily Traffic & Leads chart (tap/hover tooltips), **Money Collected & Revenue Health** (`totalCashCollectedKES`, `collectedThisMonthKES`, `collectedLastMonthKES`, `collectedAnnualKES`, `collectedWalletTopUpsKES`, `pendingPaymentsKES`, `upcomingRenewal30dKES`, `activePayingAnnualKES`, `potentialAnnualKES`, `totalWalletBalanceKES`), **Standing & Claimed vs. Unclaimed Performance Comparison**, Visitor Actions channel bars, Online Bookings Funnel, searchable/filterable **Page Performance & Health Leaderboard** (Top 25 pages + `Claimed Only` / `Unclaimed Only` / `0-View Watchlist` filters showing Views, Calls, WhatsApp, Maps, Book, AI Chat, Leads, Bookings, Standing & Health Score), **Employee Performance Leaderboard**, and Top Directory Hubs / Towns / Niches.
9. **Build Status (`js/publish.js`)** — Reads Firestore `system/build_status` (`dirty`, `lastDirtyAt`, `lastDirtyReason`, `lastDeployedAt`) to show Unpublished Changes vs Up-to-Date status alongside GitHub Actions Astro SSG run status and manual `triggerPublish` button.

FIRESTORE DATA MODEL & COLLECTIONS (24 COLLECTIONS)
1. `directories/{directoryId}` — Directory page doc (`directory`, `nicheSlug`, `nicheDisplay`, `location`, `locationDisplay`, `locationDescription`, `county`, `subCounty`, `heroImage`, `heroImageAlt`, `heroImageStatus`, `status: 'published'|'draft'`, `categoryTag`, `globalFaqs`, `listings: Listing[]`, `workerUids: string[]`, `createdByWorkerUid`, `workerSource`, `promotedFromStandalone`, `createdAt`, `lastModified`, `lastEditedAt`).
2. `businesses/{businessId}` — Standalone business page doc (`id`, `slug`, `routeType: 'niche_location'|undefined`, `routeDirectory`, `name`, `category`, `nicheSlug`, `nicheDisplay`, `tagline`, `summary`, `description`, `location`, `locationDisplay`, `locationSlug`, `county`, `phone`, `phoneDisplay`, `whatsapp`, `email`, `website`, `socialLinks`, `services`, `nicheSpecific`, `hours`, `openingHours`, `directions`, `coordinates`, `thumbnail`, `thumbnailAlt`, `thumbnailStatus`, `heroImage`, `heroImageAlt`, `gallery`, `faqs`, `blog`, `ownerStory`, `ownerStoryRaw`, `ownerStoryCleanedAt`, `status`, `ownerUid`, `ownerEmail`, `verified`, `bookingsEnabled`, `bookingItems`, `bookingPageIntro`, `bookingPaymentConfig`, `bookingRulesConfig`, `actionsLocked`, `actionsUnlockedUntil`, `trialStartedAt`, `trialEndsAt`, `aiUpdateCount`, `aiUpdateResetAt`, `workerAiUpdateCount`, `annualPriceKES`, `directoryPosition`, `paymentHistory`, `draft`, `source`, `submissionId`, `createdByWorkerUid`, `workerSource`, `trial3dNoticeSent`, `renewal7dNoticeSent`, `expiredNoticeSent`, `createdAt`, `lastEditedAt`).
3. `nicheFields/{nicheSlug}` — Firestore-first niche blueprints (`nicheSlug`, `nicheName`, `fields` with `fieldName`, `nicheSpecificKey`, `label`, `inputType`, `required`, `options`, `layout: { directoryCard, listingPage }`, `galleryCategories`, `bookingFormFields`, `bookingCatalogTemplate`, `validatorWarnings`, `createdByWorkerUid`, `workerSource`, `createdAt`, `updatedAt`).
4. `system/{documentId}` — System metadata docs:
   - `system/directory_overview` — Pre-computed town/category map (`compactPromptSummary`, `locations`, `niches`, `directoryLinks`) cached in Cloud Function RAM for 5 minutes.
   - `system/semantic_index` — Index rebuild status metadata (`mode`, `lastUpdated`, `totalDirectories`, `listingsIndexed`, `businessesIndexed`).
   - `system/build_status` — Dirty-flag & publish truth tracker (`dirty`, `lastDirtyAt`, `lastDirtyReason`, `lastDeployedAt`, `lastManualDispatchAtMs`, `lastManualDispatchAt`, `lastDispatchBy`).
5. `searchIndex/{docId}` — Pre-computed hybrid search docs (`dir_{dir}__{listing}` and `biz_{bizId}`) containing `entityType`, `sourceId`, `directorySlug`, `listingId`, `slug`, `name`, `url` (`/{dir}/{slug}/`, `/{routeDirectory}/{slug}/`, or `/business/{slug}/`), `directoryUrl`, `nicheSlug`, `nicheDisplay`, `locationSlug`, `locationDisplay`, `county`, `locationAliases`, `minPriceKES`, `maxPriceKES`, `priceCategory`, `bookingsEnabled`, `verified`, `isGated`, `directoryPosition`, `phone`, `phoneDisplay`, `whatsapp`, `topBookingItems`, `searchTokens`, `factSheet`, `embeddingHash`, native Firestore `FieldValue.vector(768)` `embedding`, `updatedAt`.
6. `claims/{claimId}` — Ownership claim requests (`directoryId` — supports both `directories/{dirId}` and `'__business__'` — `listingId`, `listingName`, `ownerUid`, `ownerEmail`, `status: 'pending'|'approved'|'rejected'`, `createdAt`, `approvedAt`).
7. `listingSubmissions/{submissionId}` — Self-created business submissions created exclusively via `submitNewBusinessListing` (`name`, `nicheSlug`, `nicheDisplay`, `isCustomNiche`, `location`, `locationSlug`, `county`, `phone`, `phoneDisplay`, `whatsapp`, `summary`, `directions`, `hours`, `ownerUid`, `ownerEmail`, `status: 'pending'|'approved'|'rejected'`, `brainMatch`, `duplicateWarnings`, `approvedMode`, `approvedTarget`, `createdAt`, `updatedAt`, `approvedAt`, `approvedBy`, `rejectedAt`, `rejectedBy`, `rejectionReason`).
8. `submissionRateLimits/{ownerUid}` — Server-only anti-spam submission tracking (`windowStartMs`, `count`, `lastSubmittedAtMs`, `updatedAt`).
9. `paymentRequests/{requestId}` — Annual subscription M-Pesa payment notifications (`targetType`, `businessId`, `listingId`, `listingSlug`, `listingName`, `directoryId` (`'__business__'` for standalone), `directoryName`, `ownerUid`, `ownerEmail`, `amountKES`, `mpesaReference`, `hasDraft`, `draftEditCount`, `status`, `createdAt`, approval/rejection audit fields).
10. `wallets/{ownerUid}` — One shared SMS wallet per business owner (`ownerUid`, `ownerEmail`, `balanceKES`, `smsPriceKES` default `1.00`, `smsSentThisMonth`, `monthKey`, `lowWalletAlertSent`, `lastTopUpAt`, `createdAt`, `updatedAt`). Used ONLY for owner customer booking alerts (Admin does NOT use or need an SMS wallet for platform notifications).
11. `walletTransactions/{txId}` — Immutable M-Pesa-style usage statement (`ownerUid`, `type: 'credit'|'debit'`, `amountKES`, `balanceAfterKES`, `description`, `refId`, `bookingId`, `createdAt`).
12. `walletTopUpRequests/{requestId}` — Manual M-Pesa SMS wallet top-up notifications (`ownerUid`, `ownerEmail`, `amountKES`, `mpesaReference`, `status`, `createdAt`, approval/rejection audit fields).
13. `bookings/{bookingId}` — Customer booking requests (`bookingRef` `BK-YYYY-NNNN`, `targetType`, `directoryId`, `listingId`, `listingSlug`, `businessId`, `businessName`, `nicheSlug`, `nicheDisplay`, `ownerUid`, `ownerPhone`, `ownerPhoneDisplay`, `ownerWhatsapp`, `customerName`, `customerPhone`, `customerPhoneDisplay`, `customerEmail`, `notes`, `nicheAnswers`, `selectedItems`, `estimatedTotalKES`, `paymentPreference`, `customerMpesaCode`, `acceptedRules`, `ownerPaymentConfig`, `formSchemaSnapshot`, `summaryLine`, `status: 'pending'|'confirmed'|'declined'|'completed'|'cancelled'|'expired'`, `expiredReason`, `smsOwnerStatus`, `smsCustomerStatus`, `createdAt`, `respondedAt`, `updatedAt`).
14. `bookingRateLimits/{limitId}` — Server-only anti-spam cooldown docs (`lastBookingAtMs`, `updatedAt`) keyed by `${sha256(ip).slice(0,20)}_${targetKey}`.
15. `chatRateLimits/{ipHash}` — Server-only AI chat rate-limit docs (`windowStartMs`, `count`, `updatedAtMs`) keyed by `sha256(ip).slice(0,24)`.
16. `workers/{uid}` — Admin-provisioned marketing worker accounts (`uid`, `email`, `name`, `phone`, `active: boolean`, `createdAt`, `createdBy`, `lastSeenAt`, `updatedAt`).
17. `workerNotes/{noteId}` — Worker follow-up notes (`workerUid`, `targetType: 'directory'|'listing'|'business'`, `directoryId`, `targetId`, `note` <= 1000 chars, `createdAt`, `updatedAt`).
18. `workerNotifications/{id}` — Worker alerts (`workerUid`, `type: 'page_claimed'|'page_paid'|'renewal_due'|'page_creation_failed'`, `targetType`, `directoryId`, `targetId`, `targetName`, `message`, `errorDetail`, `read`, `createdAt`, `readAt`).
19. `ownerNotifications/{id}` — Owner alerts (`ownerUid`, `type: 'page_creation_failed'|'trial_expiring'|'renewal_upcoming'|'subscription_expired'`, `targetType`, `targetId`, `message`, `errorDetail`, `read`, `createdAt`, `readAt`).
20. `adminNotifications/{id}` — Automatic Admin event alerts (`type`: `'new_claim'|'new_submission'|'payment_submitted'|'wallet_topup_submitted'|'worker_created_page'|'worker_created_niche'|'directory_opportunity'|'creation_failed'|'broken_asset_detected'|'mpesa_auto_approved'`, `title`, `message`, `targetType`, `directoryId`, `targetId`, `targetName`, `ownerPhone`, `url`, `actionTab`, `meta`, `smsSent`, `smsStatus`, `read`, `createdAt`, `readAt`).
21. `adminConfig/{docId}` — Private Admin configuration (`adminConfig/alerts`: `smsEnabled` default `true`, `adminPhone` default `+254741986556`, `smsEvents`, `updatedAt`; `adminConfig/opp_{key}`: directory opportunity deduplication markers).
22. `workerRateLimits/{limitId}` — Server-only anti-spam worker rate-limit docs (`windowStartMs`, `count`, `newNichesCount`, `lastCreatedAtMs`, `lastDispatchAtMs`, `updatedAt`).
23. `analyticsTotals/{entityKey}` — Pre-aggregated all-time traffic & lead counters (`dir__{dirId}__{listingId}`, `biz__{bizId}`, `hub__{dirId}`, `site__home`, `site__global`; fields: `entityKey`, `entityType`, `directoryId`, `listingId`, `businessId`, `slug`, `name`, `nicheSlug`, `nicheDisplay`, `locationSlug`, `locationDisplay`, `ownerUid`, `createdByWorkerUid`, `views`, `callClicks`, `whatsappClicks`, `mapClicks`, `websiteClicks`, `bookClicks`, `chatOpens`, `chatMessages`, `bookingsSubmitted`, `lastEventAt`, `updatedAt`). Server-only (`allow read, write: if false`).
24. `analyticsDaily/{YYYY-MM-DD__{entityKey}}` — Daily EAT (`Africa/Nairobi`) pre-aggregated counters plus `${YYYY-MM-DD}__SITE` global daily rollup (`date`, `month`, `entityKey`, `entityType`, `directoryId`, `listingId`, `businessId`, `ownerUid`, `createdByWorkerUid`, `views`, `callClicks`, `whatsappClicks`, `mapClicks`, `websiteClicks`, `bookClicks`, `chatOpens`, `chatMessages`, `bookingsSubmitted`, `updatedAt`). Indexed by `(entityKey ASC, date ASC)`. Server-only (`allow read, write: if false`).

ANALYTICS & PAGE HEALTH ENGINE (V4.8 / V4.9 — PHASES 5A & 5C)
Module: `functions/analytics.js`
- **Public Event Collector (`trackAnalyticsEvent`, `onRequest`):**
  - CORS restricted to `kedirectory.co.ke` (plus local Astro dev ports), accepts `POST` JSON & `sendBeacon` string payloads, filters empty/bot User-Agents, validates `eventType` strictly against `{view, call, whatsapp, map, website, book_open, chat_open, chat_message, booking_submit}`.
  - Uses a 5-minute in-memory published entity metadata cache (`directories` & `businesses`) to validate targets and resolve authoritative `ownerUid`/`createdByWorkerUid`/`name`/`niche`/`location` without trusting client-sent ownership fields.
  - Deduplicates bursts per `sha256(ip|ua)` hash (`15m` for `view`, `2m` for click actions, `5s` for `chat_message`), then atomically commits `FieldValue.increment(1)` to `analyticsTotals/{entityKey}`, `analyticsTotals/site__global`, `analyticsDaily/${dateStr}__${entityKey}`, and `analyticsDaily/${dateStr}__SITE` in EAT (`Africa/Nairobi`).
- **Deterministic Page Health Score (`computePageHealth`, 0–100):**
  - Evaluates Phone (`+10`), WhatsApp (`+5`), Hours (`+5`), Cover Photo (`+12`), Gallery Photos (`+8` for `>=3` / `+4` for `1–2`), Google Maps Pin (`+10`), Written Directions (`+5`), Summary (`+8`), Niche-Specific Fields (`+7`), Owner Story E-E-A-T (`+5`), Website/Socials (`+5`), Active Standing (`+10`), and Online Bookings Setup (`+10` with items / `+5` enabled), returning `{ score, grade, tips[] }` with exact fix points & deep-link steps (adapted fairly for worker-editable fields in worker mode).
- **Scoped Analytics Callables:**
  - `adminGetAnalytics({ days })` (`isAdmin`): Computes System Health Score (`0–100` + actionable `checks[]` across Build Status, Broken Assets, AI Failures, Pending Queues, Locked Ratio, Visitor Tracking, and Pending Bookings), Inventory & Standing breakdown (`avgPageHealthScore`, `zeroViewPagesCount`), Money Collected & Revenue Health (`totalCashCollectedKES`, `collectedThisMonthKES`, `collectedLastMonthKES`, `collectedAnnualThisMonthKES`, `collectedTopUpsThisMonthKES`, `upcomingRenewal30dCount`, `upcomingRenewal30dKES`, `potentialAnnualKES`, `activePayingAnnualKES`, `totalWalletBalanceKES`), Bookings Funnel (`conversionRatePct`, `estimatedKES`), 7–90 day traffic trends + `claimedVsUnclaimed` split, Top 25 Businesses, Top 10 Directories/Towns/Niches, `underperformingPages` (0-view watchlist), and Employee Leaderboard (`pagesCreated`, `claimedCount`, `claimRatePct`, `paidCount`, `paidRatePct`, `views`, `leads`).
  - `ownerGetAnalytics({ days })` (`context.auth`): Queries owned directory listings & `businesses` by `ownerUid`/`coOwnerUids` and fetches historical `analyticsTotals` + `analyticsDaily` by `entityKey` (preserving pre-claim traffic), returning overview KPIs, bookings funnel, SMS wallet health, daily chart series, and per-business Page Health Scores + missing fix tips.
  - `workerGetAnalytics({ days })` (`requireActiveWorker`): Returns personal work health (`totalCreated`, `liveOnSite`, `pendingBuild`, `claimRatePct`, `paidRatePct`, `avgQualityScore`, `createdToday`, `createdLast7d`, `createdLast30d`, `dailyCap: 25`, `totalBookClicksPeriod`, `totalChatOpensPeriod`, `totalBookingsPeriod`, `claimedViewsAllTime`, `claimedLeadsAllTime`, `unclaimedViewsAllTime`, `unclaimedLeadsAllTime`, `bestPageName`, `bestPageViews`), daily traffic chart, and per-page quality tips + post-claim views/leads + `daysRemaining` when claimed (zero sensitive owner email or financial leaks).

SELF-CREATION, BRAIN MATCHER & UNIFIED PIPELINE (V4.5 / V4.7)
- **Live Duplicate Detector (`checkBusinessDuplicate`):** Checks `directories`, `businesses`, and pending `listingSubmissions` by normalized Kenyan phone (last 9 digits) and name + town match. Returns `claimDirectoryId` (`'__business__'` for standalone `businesses` docs or `directoryId` for listings) and `claimListingId` so owners/workers are prompted to claim or open the existing listing instead of duplicating.
- **Minimal Submission (`submitNewBusinessListing`):** Validates minimal business form, enforces Hindi = Lamu County rule, enforces `submissionRateLimits` (60s cooldown, max 5 per 24h, max 3 pending per owner), runs Brain Matcher, and writes `listingSubmissions`. (Does NOT require `nicheFields/{slug}` to pre-exist so Owner custom niches submit freely.)
- **Admin Approval (`adminApproveListingSubmission`):** Enforces strict server-side duplicate URL guard across BOTH `directories` and `businesses` (`inspectUrlAvailability`), validates/generates niche via `nicheEngine.ensureNicheSafe` (with `validateNicheArtifacts`), defaults `annualPriceKES` to `DEFAULT_ANNUAL_PRICE_KES = 2000` (unless overridden by Admin), generates initial Summary + FAQs + Blog in **1 single AI call** via `generateListingContentBundle` (~60% fewer input tokens), writes `ownerNotifications` + `adminNotifications` on failure, and marks `system/build_status.dirty = true` on success. Supports `existing_directory` and `standalone` (`businesses/{routeDirectory}__{slug}` with `routeType: 'niche_location'`).
- **Unified Owner & Claim Pipeline (`functions/index.js`):** `verifyListingOwnership`, `adminApproveClaim`, `runOwnerUpdatePipeline`, `uploadGalleryPhotoToImages`, `sanitizeOwnerInput`, `sanitizeOwnerStory`, `submitPaymentRequest`, `approvePayment`, `adminSetListingStanding`, `adminHandleDraft`, and `askDirectoryAssistant` all support BOTH directory listings AND standalone `businesses` documents (`directoryId === '__business__'` or `targetType === 'business'`).

DYNAMIC NICHES, SHARED NICHE ENGINE & VALIDATOR (V4.5)
Module: `functions/niche-engine.js`
- Niche type is free text; zero hardcoded niche arrays in `js/form-engine.js`, Owner Dashboard, Worker App, or Astro Engine.
- **Conservative Niche Matching (`findMatchingNiche`):** Matches by exact `nicheSlug`, case-insensitive `nicheName`, hyphen/space/plural normalization, and `CONSERVATIVE_ALIAS_MAP` (`carwash`/`car-wash`/`car-washing`, `kinyozi`/`barbershop`, `chemist`/`pharmacy`, etc.) — **never** overwrites an existing `nicheFields/{slug}` doc.
- **Shared Generators (`ensureNicheSafe`):** Generates `fields` (6–8 niche-specific fields with `nicheSpecificKey = fieldName`, excluding price/location/contact/toggle/`"Other"`), `layout` (`directoryCard` max 5 keys + `listingPage` sections), `bookingFormFields` (1–6 customer fields), `bookingCatalogTemplate`, and `galleryCategories` (deterministic Core-5 or 4–6 AI folders). Uses atomic `.create()` (catches `ALREADY_EXISTS` code `6` cleanly if two workers submit concurrently) and logs `worker_created_niche` to `adminNotifications`.
- **Structural Validator (`validateNicheArtifacts` — *"fail closed on structure, fail open on quality"*):** Validates element shapes of `fields[]`, ensures `nicheSpecificKey` is populated, repairs comma-separated `layout.directoryCard` strings, normalizes `layout.listingPage` sections strictly to `{hero, primary_actions, photos, decision_facts, details_table, location, deep_content}` (requires `hero`), and backfills safe fallbacks (`[Preferred Date, Preferred Time]`, `'Prices, Menu & Booking'`, fallback `galleryCategories`) on older or missing docs.

AI ENGINE SYSTEM, 6-PROVIDER ROUTER & SINGLE-CALL BUNDLES (V4.5)
Modules: `functions/hybrid-search.js` + `functions/ai-bundles.js`
- `hybrid-search.js` implements a 5-provider task router (`groq`, `deepseek`, `gemini`, `openai`, `mistral`) that skips any unconfigured key and walks ordered fallback chains (`query_rewrite`, `chat_reply`, `content_gen`, `moderation_typo`). Currently **DeepSeek** and **Gemini** are active (`content_gen`/`chat_reply` → DeepSeek primary, Gemini fallback; `query_rewrite`/`moderation_typo` → Gemini primary, DeepSeek fallback).
- `ai-bundles.js` adds `callTaskRoutedAI` with an extensible **6th provider slot** (`OPENROUTER_API_KEY` / `ANTHROPIC_API_KEY`) ready whenever extra keys are added.
- **3-in-1 & 2-in-1 Cost-Saving Bundles:**
  - `generateListingContentBundle`: Generates `{ summary, faqs[3], blog: { title, excerpt, body } }` in **1 single JSON call** (~60% input token savings, ~7s latency vs ~25s, prevents duplicate phrasing across sections).
  - `generateDirectoryContentBundle`: Generates `{ locationDescription, globalFaqs[3] }` in **1 single JSON call**.
- **URL / Text Smart Auto-Filler (`extractBusinessDetails`):** `isAdmin` / `isWorker` callable (30/hr rate limit). Google Maps URLs route to `resolveGoogleMapUrl` ($0 AI cost); business websites are fetched via SSRF-safe `fetchSafePublicWebpage` (extracts `<title>`, meta descriptions, JSON-LD `schema.org`, `tel:`/`mailto:`/`wa.me`/social links + clean visible text) and parsed via `moderation_typo`; login-walled social URLs (Facebook/Instagram/TikTok/LinkedIn) return `blockedBySite: true` guiding the user to paste copied About text into the same box.
- **Embedding:** Single consistent model (`gemini-embedding-001`, 768 dimensions) — never mixed across providers.

GEO LINK RESOLVER & KENYA COUNTY AUTO-FILL (V4.5 / V4.6)
Module: `functions/utils-geo.js` + Frontend `js/utils.js`
- `resolveMapLink` (`onCall`, Auth, 30/10m per-UID): Parses `!3dLAT!4dLNG` pin priority, `@LAT,LNG`, `?q=`/`ll=`/`center=`, `/search/`, and `/place/<Name>` (`suggestedName`). Safely follows up to 5 redirects strictly on Google Maps domains (`maps.app.goo.gl`, `goo.gl`, `g.co`, `share.google`, `google.com`, `google.co.ke`) + HTML `staticmap`/`og:title` fallback, and flags `outsideKenyaWarning` outside `lat -5.2..5.5, lng 33.5..42.2`. **$0.00 Google Maps API cost.** Frontend `extractCoordsFromMapsUrl` resolves full Google Maps URLs locally in browser ($0 Cloud Function call) before falling back to `resolveMapLink` for short links.
- `lookupKenyaCounty`: Static ~200 Kenyan towns/estates lookup (`Hindi → Lamu County`, `Ruaka → Kiambu County`, `Kitengela → Kajiado County`, `Mlolongo → Machakos County`, `Diani → Kwale County`, etc.) shared across `utils-geo.js` and `js/utils.js`.
- `fetchSafePublicWebpage`: DNS-verified SSRF protection (`dns.lookup(..., { all: true })` blocking loopback, private LANs, and GCP metadata IP `169.254.169.254` on every redirect hop, 8.5s timeout, 1.5 MB cap).

WORKER APP BACKEND & HYBRID PIPELINE (V4.5 / V4.7)
Module: `functions/worker.js`
- **Identity & Instant Revocation (`requireActiveWorker`):** Verifies `context.auth.token.worker === true` AND `workers/{uid}.active === true` on every worker callable (updates throttled `lastSeenAt`). `adminSetWorkerActive(false)` strips the `worker` claim (preserving other claims) and calls `admin.auth().revokeRefreshTokens(uid)`. `adminCreateWorker` blocks Master Admin UID/email, merges custom claims (`{ ...existing, worker: true }`), creates `workers/{uid}`, and returns a one-time readable temp password for Admin 1-tap WhatsApp handoff.
- **Completeness Gate & Strict Allowlist (`sanitizeWorkerBusinessPayload`):** Workers fill ONLY E-E-A-T, Google Maps, online contact, dynamic `nicheSpecific`, and single Business Cover Photo fields (`name`, `nicheName`, `nicheSlug`, `locationDisplay`, `county`, `phone`, `phoneDisplay`, `whatsapp`, `email`, `website`, `summary`, `directions`, `hours`, `coordinates`, `socialLinks`, `nicheSpecific`, `thumbnail`, `thumbnailAlt`). **Strictly stripped/excluded:** `bookings*`, `gallery`, `ownerStory`, `ownerUid`, `coOwnerUids`, `verified`, `actionsLocked`, `actionsUnlockedUntil`, `trial*`, `annualPriceKES`, `directoryPosition`, `paymentHistory`, `aiUpdateCount`, `draft`, `status`, `slug`, `routeDirectory`, `routeType`.
- **Hybrid Business Creation (`workerCreateBusinessPage`):** Enforces rate limit (`workerRateLimits`: 60s cooldown, 25/day), runs `findDuplicateMatches`, resolves/creates niche via `ensureNicheSafe`, runs Brain Matcher, runs 3-in-1 `generateListingContentBundle` **in memory first** (on AI failure: logs `workerNotifications` `page_creation_failed` + `adminNotifications` `creation_failed`, writes ZERO half-baked pages to Firestore!), checks cross-collection URL uniqueness (`inspectUrlAvailability`), and commits atomically with `annualPriceKES: 2000` (`DEFAULT_ANNUAL_PRICE_KES`):
  - Matched published directory → `db.runTransaction()` appends unclaimed listing (`verified: false`, `ownerUid: null`, `annualPriceKES: 2000`, `createdByWorkerUid: uid`, `workerSource: 'worker_app'`) and adds `uid` to `directories/{dirId}.workerUids`.
  - No matching directory → `.create()` writes unclaimed standalone `businesses/{routeDirectory}__{slug}` (`routeType: 'niche_location'`, `status: 'published'`, `annualPriceKES: 2000`, `verified: false`, `ownerUid: null`).
  - Alerts Admin (`worker_created_page` + `directory_opportunity` when 3+ standalone pages accumulate) and sets `system/build_status.dirty = true`.
- **Directory Creation (`workerCreateDirectory`):** Mirrors `js/directories.js` slug (`{nicheSlug}[-{categoryTag}]-{locationSlug}`), checks for duplicate directory upfront, runs 2-in-1 `generateDirectoryContentBundle` (+ optional 1st listing `generateListingContentBundle` with `annualPriceKES: 2000`) **in memory first**, creates published `directories/{slug}` (`workerUids: [uid]`), and alerts Admin.
- **Cover/Hero Photo Upload (`workerUploadPhoto`, 512MB, 120s):** Uploads single WebP (`1400px` q85 via `sharp`) to `kedirectory-images` under `owners/worker-uploads/{uid}/`, sets `makePublic()`, generates AI alt text, capped at 25/hour and 8 MB.
- **Smart-Diff Updates (`workerUpdatePage`):** Allowed only when `ownerUid == null && verified !== true && createdByWorkerUid === uid`. Uses `db.runTransaction` for directory listings. Contact/pin/cover-photo edits run **0 AI calls**; substantive text edits (`name`, `summary`, `directions`, `hours`, `nicheSpecific`) re-run the 3-in-1 bundle (capped at 3 regens via `workerAiUpdateCount`).
- **Pipeline (`workerGetMyPipeline`) & Publish (`workerTriggerPublish`):** Queries `directories` via `workerUids array-contains uid` + `businesses` via `createdByWorkerUid == uid`, derives `liveOnSite` by comparing against `system/build_status.lastDeployedAt`, derives `standingStatus` (`unclaimed | trial | paid | renewal_due`) with zero sensitive financial/owner-email leaks, and debounces manual GitHub dispatch (15-min per-worker & global).

LIFECYCLE SCHEDULER, ADMIN ALERTS & M-PESA AUTO-MATCHER (V4.5 / V4.7)
Module: `functions/lifecycle.js`
- **Admin Alerts + Direct SMS (`adminNotifications`):** Instant Firestore `onCreate` triggers on `claims`, `listingSubmissions`, `paymentRequests` (uses `DEFAULT_ANNUAL_PRICE_KES = 2000` fallback), and `walletTopUpRequests` create `adminNotifications` docs and automatically send TalkSasa/TextBee SMS to `DEFAULT_ADMIN_PHONE` (`+254741986556`) when `adminConfig/alerts.smsEnabled !== false` (ON by default out of the box; configurable via `adminGetAlertSettings` / `adminSaveAlertSettings`; **does NOT require or use an SMS wallet**).
- **Daily Lifecycle Scheduler (`runDailyLifecycleChecks`, `0 9 * * *` `Africa/Nairobi`):**
  - Trial Day 11 (`actionsLocked === null`, `trialEndsAt` within 3 days, `!trial3dNoticeSent`) → `ownerNotifications` (`trial_expiring`) + direct TalkSasa SMS (uses `annualPriceKES` or `DEFAULT_ANNUAL_PRICE_KES = 2000`).
  - Annual Renewal -7d (`actionsLocked === false`, `actionsUnlockedUntil` within 7 days, `!renewal7dNoticeSent`) → `ownerNotifications` (`renewal_upcoming`) + direct TalkSasa SMS (uses `annualPriceKES` or `DEFAULT_ANNUAL_PRICE_KES = 2000`).
  - Newly Locked (`isListingLocked === true`, `!expiredNoticeSent`) → `ownerNotifications` (`subscription_expired`) + `workerNotifications` (`renewal_due`, if `createdByWorkerUid`).
  - Stale Pending Bookings Hygiene: closes `pending` bookings > 14 days old to `status: 'expired'`.
  - Opportunity Check: alerts Admin (`directory_opportunity`) when standalone `niche_location` pages hit 3+ in a `(nicheSlug, locationSlug)` group (`adminGetDirectoryOpportunities` / `adminPromoteDirectoryOpportunity`).
- **M-Pesa SMS Auto-Reconciler (`reconcileMpesaMessages` & `textbeeMpesaWebhook`):** Parses Kenyan M-Pesa confirmation SMS messages (`UA94K72P1Q Confirmed. Ksh2,000.00 received from...`), matches pending `paymentRequests` and `walletTopUpRequests` by exact `mpesaReference` + `amountKES`, and atomically approves matches (crediting `wallets` + `walletTransactions` or unlocking annual plans with `DEFAULT_ANNUAL_PRICE_KES = 2000` fallback + running drafts + notifying workers).

LOCATION CLARITY RULE (V3.3 / V4.5)
Every text-generating prompt and index normalizer enforces: "If the location name is 'Hindi', it refers to the town of Hindi in Lamu County, Kenya. ALWAYS write in English (or the visitor's Swahili/Sheng tone), never in the Hindi language."

HYBRID AI BRAIN & PRE-COMPUTED SEARCH INDEX (V4.2 / V4.4)
Module: `functions/hybrid-search.js` + `firestore.indexes.json` (4 deployed 768-dim `flat` COSINE vector indexes on `searchIndex`: `embedding`, `locationSlug + embedding`, `nicheSlug + embedding`, `locationSlug + nicheSlug + embedding`, plus 5 composite indexes for `workerNotes`, `workerNotifications`, `ownerNotifications`, and `analyticsDaily`).
- Incremental Sync: `onDirectoryWriteSyncIndex` and `onBusinessWriteSyncIndex` triggers update `searchIndex`, `system/directory_overview`, and mark `system/build_status.dirty = true` whenever published docs change; `rebuildSemanticIndex` performs full re-sync and deletes stale docs.
- `buildBusinessIndexPayload` supports both legacy `/business/{slug}/` and `routeType: 'niche_location'` (`/{routeDirectory}/{slug}/`) URLs.
- SHA-256 `embeddingHash` skips re-embedding unchanged listings. Zero-Read Intent Gate + Query Rewriter + Dual Hybrid Retrieval + RRF Fusion pass top 7 `factSheet`s to `chat_reply`.

SECURITY & HARDENING ARCHITECTURE (V3.6 / V4.5 / V4.8)
Identity & Admin Authority:
- Fixed Master Admin UID: `HeFAnMcMYmezlygWylwOSga7OEv1` | Email: `stevemacharia356@gmail.com`
- `isAdmin()` checks custom claim `admin == true` with UID fallback in `firestore.rules`, `storage.rules`, and `functions/index.js`.
Firestore Rules (`firestore.rules` — 24 collections):
- `directories/{directoryId}` & `businesses/{businessId}` & `nicheFields/{nicheSlug}` & `system/{documentId}`: `allow read: if true; allow write: if isAdmin();` — zero direct user/worker writes.
- `claims/{claimId}`: `create` requires `request.auth != null`, exact 7-key allowlist (`directoryId`, `listingId`, `listingName`, `ownerUid`, `ownerEmail`, `status`, `createdAt`), `ownerUid == request.auth.uid`, `status == 'pending'`, email match, string size caps (`directoryId` <= 120 chars supports `'__business__'`).
- `listingSubmissions`, `paymentRequests`, `walletTopUpRequests`: `create: if false`; `read` by `isAdmin()` or owning `ownerUid`; `update, delete: if isAdmin()`.
- `wallets/{ownerUid}`, `walletTransactions/{txId}`: `read` by `isAdmin()` or owning `ownerUid`; `write: if false`.
- `bookings/{bookingId}`: `create: if false`; `read` by `isAdmin()` or owning `ownerUid`; `update, delete: if isAdmin()`.
- `workers/{workerUid}`: `read` by `isAdmin()` or `uid == workerUid`; `write: if false`.
- `workerNotes/{noteId}`, `workerNotifications/{notifId}`: `read` by `isAdmin()` or (`token.worker == true && resource.data.workerUid == uid`); `write: if false`.
- `ownerNotifications/{notifId}`: `read` by `isAdmin()` or `resource.data.ownerUid == uid`; `write: if false`.
- `adminNotifications/{notifId}`, `adminConfig/{docId}`: `read` by `isAdmin()`; `write: if false`.
- `searchIndex`, `bookingRateLimits`, `submissionRateLimits`, `chatRateLimits`, `workerRateLimits`, `analyticsTotals`, `analyticsDaily`: server-only (`write: if false` / `read, write: if false`).
Storage Rules (`storage.rules`):
- `allow read: if true; allow write: if isAdmin();` (owners and workers upload exclusively via Cloud Functions to `kedirectory-images` with 8 MB cap and `sharp` WebP re-encoding).
Cloud Functions Security:
- `isAdmin(context)` strictly enforced on all Admin callables (`adminCreateWorker`, `adminListWorkers`, `adminSetWorkerActive`, `adminListNotifications`, `adminMarkNotificationRead`, `adminGetAlertSettings`, `adminSaveAlertSettings`, `adminGetDirectoryOpportunities`, `adminPromoteDirectoryOpportunity`, `reconcileMpesaMessages`, `adminGetAnalytics`, plus all existing Admin callables).
- `context.auth` + strict `ownerUid`/`coOwnerUids` scoping enforced on `ownerGetAnalytics`.
- `requireActiveWorker(context)` enforced on all Worker callables (`workerResolveNiche`, `workerUploadPhoto`, `workerCreateBusinessPage`, `workerCreateDirectory`, `workerUpdatePage`, `workerGetMyPipeline`, `workerTriggerPublish`, `workerAddNote`, `workerListNotes`, `workerListNotifications`, `workerMarkNotificationRead`, `workerGetAnalytics`).
- `trackAnalyticsEvent` enforces CORS origin allowlist, bot UA filtering, strict event allowlist, published entity verification via server cache, and IP+UA dedup windows.
- `extractBusinessDetails` (`isAdmin` or `requireActiveWorker`) enforces SSRF DNS-IP validation, 3-hop redirect limits, 1.5 MB download cap, and 30/hr rate limit.
- `resolveMapLink` (`context.auth`, 30/10m) restricts fetches strictly to Google Maps domains.
- `textbeeMpesaWebhook` verifies `MPESA_WEBHOOK_SECRET` with `crypto.timingSafeEqual`.
- `sanitizeOwnerUpdatePayload` & `askDirectoryAssistant` hardening remain fully active.

STANDING, TRIAL, PAYMENT & DRAFT SYSTEM (V3.6 — Phase A / V4.5 / V4.7)
Canonical Lock Rule (`isListingLocked(listing, now)`): Unclaimed (`verified !== true`) → `false`; `actionsLocked === true` → `true`; `actionsLocked === false` → unlocked unless `actionsUnlockedUntil` expired; `actionsLocked == null` → 14-day `trialEndsAt` decides.
Default Annual Subscription Price (`DEFAULT_ANNUAL_PRICE_KES = 2000`): Across `functions/index.js` (`submitPaymentRequest`, `approvePayment`), `functions/self-creation.js` (`adminApproveListingSubmission`), `functions/worker.js` (`workerCreateBusinessPage`, `workerCreateDirectory`), `functions/lifecycle.js` (`onPaymentRequestCreatedNotifyAdmin`, `approveMatchedAnnualPayment`, `runDailyLifecycleChecks`), `functions/analytics.js`, and Admin UI (`js/listings.js`, `js/claims.js`, `js/payments.js`), pages default to **KES 2,000 / year** after the 14-day free trial unless Admin sets a custom `annualPriceKES`.
Draft Mode (`runOwnerUpdatePipeline`): Saves edits into `draft` when locked (keeping `thumbnail`/`thumbnailAlt` live). `approvePayment` / `adminHandleDraft('approve')` apply draft via `applyOwnerUpdateAndAI`, and `approvePayment` unlocks +1 year, clears warning flags, and notifies recruiting worker (`page_paid`).

GALLERY & SECOND FIREBASE PROJECT (V3.7 — Phase B / V4.5)
Dedicated bucket: `kedirectory-images.firebasestorage.app` (`functions/serviceAccountImages.json`, gitignored).
- `uploadGalleryPhotoToImages` (`512MB`, `120s`): owner/admin gallery & booking item WebP uploads (`owners/{dir}/{listing}/{category}-{id}.webp`).
- `workerUploadPhoto` (`512MB`, `120s`): worker single cover/hero photo WebP uploads (`owners/worker-uploads/{uid}/{role}-{id}.webp`, 25/hr cap).

OWNER STORY — E-E-A-T AUTOMATIC AI CHAIN (V3.8 — Phase C)
`applyOwnerUpdateAndAI` cleans `ownerStory` (`ownerStoryRaw` backup + `ownerStoryCleanedAt`) and chains Summary → FAQs → Blog (5/month quota). Workers NEVER see or edit `ownerStory`.

BOOKING & SMS WALLET SYSTEM (V4.1 — Phase E+, `functions/booking-wallet.js` 100% untouched)
Visual Catalog (`bookingItems` max 50, 0–3 photos/item), Direct Payments (`bookingPaymentConfig`), Booking Rules (`bookingRulesConfig`), 30-day HMAC-verified `checkBookingStatus`, anti-abuse `getBookingChallenge` + `submitBooking`, Shared Owner SMS Wallet (`wallets/{ownerUid}` + `walletTransactions`), and Multi-Provider SMS (`TalkSasa` active, `TextBee` & `Africa's Talking` backups).

COMPLETE CLOUD FUNCTIONS INVENTORY (81 DEPLOYED)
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
11. `askDirectoryAssistant` (`onCall`, Public, IP rate-limited) — Homepage hybrid AI, Directory comparison, Sales-Rep Listing AI.
12. `adminGetClaims` (`onCall`, Admin) — Fetches pending claims.
13. `adminApproveClaim` (`onCall`, Admin) — Sets `ownerUid`, `verified: true`, 14-day trial across `directories` AND `__business__`, marks build dirty, sends `workerNotifications` (`page_claimed`).
14. `setAdminClaim` (`onCall`, Master Admin UID+Email) — Sets `{ admin: true }` custom claim (preserves `worker` if set).
15. `sanitizeOwnerInput` (`onCall`, Owner/Admin) — Proofreads owner text fields (`moderation_typo`).
16. `runOwnerUpdatePipeline` (`onCall`, Owner/Admin, 300s) — Allowlisted live AI pipeline or locked Draft Mode.
17. `submitPaymentRequest` (`onCall`, Owner/Admin) — Submits/updates annual subscription M-Pesa notification (defaults `amountKES` to `2000` when no custom `annualPriceKES` is set).
18. `adminGetPaymentRequests` (`onCall`, Admin) — Lists last 100 payment requests.
19. `approvePayment` (`onCall`, Admin, 300s) — Unlocks +1 year, applies draft via AI, logs `paymentHistory` (defaults `amountPaid` fallback to `2000`), marks build dirty, sends `workerNotifications` (`page_paid`).
20. `rejectPayment` (`onCall`, Admin) — Rejects payment notification (keeps draft).
21. `adminSetListingStanding` (`onCall`, Admin) — Manual lock/unlock override.
22. `adminHandleDraft` (`onCall`, Admin, 300s) — Direct approve/reject of pending draft.
23. `uploadGalleryPhotoToImages` (`onCall`, Owner/Admin, 512MB) — Uploads WebP to `kedirectory-images` + AI alt text.
24. `getNicheGalleryCategories` (`onCall`, Authenticated) — Returns/generates niche gallery folders.
25. `sanitizeOwnerStory` (`onCall`, Owner/Admin) — Standalone owner story cleaner.
26. `onDirectoryWriteSyncIndex` (Firestore `onWrite`) — Syncs `searchIndex`, `directory_overview`, and marks `system/build_status.dirty = true` on published changes.
27. `onBusinessWriteSyncIndex` (Firestore `onWrite`) — Syncs `searchIndex`, `directory_overview`, and marks `system/build_status.dirty = true` on published changes.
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
42. `checkBusinessDuplicate` (`onCall`, Authenticated) — Live duplicate check across `directories`, `businesses` (with `__business__` claim link metadata), and pending `listingSubmissions`.
43. `submitNewBusinessListing` (`onCall`, Authenticated) — Rate-limited minimal submission + Hindi/Lamu rule + Brain Matcher.
44. `adminGetListingSubmissions` (`onCall`, Admin) — Fetches last 100 submissions + directory catalog list.
45. `adminApproveListingSubmission` (`onCall`, Admin, 300s) — Duplicate URL guard + `nicheEngine.ensureNicheSafe` (`validateNicheArtifacts`) + `DEFAULT_ANNUAL_PRICE_KES = 2000` (Admin-overridable) + 3-in-1 `generateListingContentBundle` + `ownerNotifications` on failure + `markBuildDirty` on success.
46. `adminRejectListingSubmission` (`onCall`, Admin) — Rejects submission with optional reason.
Geo, AI Extraction, Lifecycle, Alerts & Worker App (`utils-geo.js`, `ai-bundles.js`, `lifecycle.js`, `worker.js` — 31 functions):
47. `resolveMapLink` (`onCall`, Auth, 30/10m) — Extracts `lat`, `lng`, `suggestedName` from Google Maps links ($0 AI cost).
48. `extractBusinessDetails` (`onCall`, Admin/Active Worker, 30/hr) — SSRF-safe webpage / text / Maps auto-fill extractor.
49. `onClaimCreatedNotifyAdmin` (Firestore `onCreate`) — Logs `adminNotifications` + sends Admin SMS on new claim.
50. `onSubmissionCreatedNotifyAdmin` (Firestore `onCreate`) — Logs `adminNotifications` + sends Admin SMS on new submission.
51. `onPaymentRequestCreatedNotifyAdmin` (Firestore `onCreate`) — Logs `adminNotifications` + sends Admin SMS on new payment.
52. `onWalletTopUpCreatedNotifyAdmin` (Firestore `onCreate`) — Logs `adminNotifications` + sends Admin SMS on new top-up.
53. `adminListNotifications` (`onCall`, Admin) — Lists recent `adminNotifications` + `unreadCount`.
54. `adminMarkNotificationRead` (`onCall`, Admin) — Marks one or all `adminNotifications` read.
55. `adminGetAlertSettings` (`onCall`, Admin) — Reads `adminConfig/alerts` (defaults SMS ON to `+254741986556`).
56. `adminSaveAlertSettings` (`onCall`, Admin) — Updates Admin SMS alert phone, toggle, and event list.
57. `ownerListNotifications` (`onCall`, Auth) — Lists owner's `ownerNotifications` + `unreadCount`.
58. `ownerMarkNotificationRead` (`onCall`, Auth) — Marks one or all `ownerNotifications` read.
59. `adminGetDirectoryOpportunities` (`onCall`, Admin) — Detects 3+ standalone `niche_location` groups ready for a Directory Hub.
60. `adminPromoteDirectoryOpportunity` (`onCall`, Admin, 300s) — 1-click creates published Directory Hub via `generateDirectoryContentBundle`.
61. `reconcileMpesaMessages` (`onCall`, Admin, 300s) — Parses pasted M-Pesa confirmation SMS messages and auto-approves exact payment/top-up matches.
62. `textbeeMpesaWebhook` (`onRequest`, `MPESA_WEBHOOK_SECRET`) — Optional automated M-Pesa SMS webhook reconciler.
63. `runDailyLifecycleChecks` (Scheduled `0 9 * * *` `Africa/Nairobi`, 300s) — Trial Day-11 SMS/alert, Renewal -7d SMS/alert (using `annualPriceKES` or `2000`), expiry `ownerNotifications` + worker `renewal_due`, 14-day stale booking cleanup, 3+ opportunity alerts.
64. `workerResolveNiche` (`onCall`, Active Worker) — Matches existing `nicheFields` at 0 AI cost or generates & caches a new niche safely.
65. `workerUploadPhoto` (`onCall`, Active Worker, 512MB, 120s) — Uploads cover/hero WebP (`1400px`) to `kedirectory-images` + AI alt text.
66. `workerCreateBusinessPage` (`onCall`, Active Worker, 300s) — Hybrid Brain Matcher creation (in-memory 3-in-1 bundle + transaction directory insert or standalone `niche_location`, defaulting `annualPriceKES: 2000`).
67. `workerCreateDirectory` (`onCall`, Active Worker, 300s) — Mirrors `js/directories.js` directory creation + 2-in-1 bundle + optional 1st listing (`annualPriceKES: 2000`).
68. `workerUpdatePage` (`onCall`, Active Worker, 300s) — Updates unclaimed worker-created pages (`ownerUid == null`), smart-diff AI capped at 3 regens.
69. `workerGetMyPipeline` (`onCall`, Active Worker) — Indexed pipeline query (`workerUids` + `createdByWorkerUid`), real `liveOnSite` status, stripped standing projection & counters.
70. `workerTriggerPublish` (`onCall`, Active Worker) — 15-min per-worker & global debounced GitHub build dispatch.
71. `workerAddNote` (`onCall`, Active Worker) — Adds follow-up note to `workerNotes`.
72. `workerListNotes` (`onCall`, Active Worker) — Lists worker's own notes.
73. `workerListNotifications` (`onCall`, Active Worker) — Lists worker's own `workerNotifications` + `unreadCount`.
74. `workerMarkNotificationRead` (`onCall`, Active Worker) — Marks one or all `workerNotifications` read.
75. `adminCreateWorker` (`onCall`, Admin) — Creates/updates worker Auth account (merges claims, blocks Master Admin), writes `workers/{uid}`, returns one-time temp password for WhatsApp handoff.
76. `adminListWorkers` (`onCall`, Admin) — Lists all workers with pages created/claimed stats + worker-created `nicheFields` list.
77. `adminSetWorkerActive` (`onCall`, Admin) — Activates/deactivates worker (`workers/{uid}.active`, claim merge/strip, `revokeRefreshTokens`).
Analytics & Page Health (`functions/analytics.js` — 4 functions):
78. `trackAnalyticsEvent` (`onRequest`, Public CORS + Bot-filtered + Deduped) — Records visitor views and Call/WhatsApp/Map/Website/Book/Chat/Booking events into `analyticsTotals` & `analyticsDaily`.
79. `adminGetAnalytics` (`onCall`, Admin, 120s, 512MB) — Returns System Health Score, Inventory & Page Health Avg, Revenue & Monthly Cash Collected, Queues, Bookings Funnel, 7–90d Traffic Trends & Claimed vs. Unclaimed split, Top 25 Businesses, Top 10 Directories/Towns/Niches, 0-View Watchlist, and Employee Leaderboard.
80. `ownerGetAnalytics` (`onCall`, Authenticated Owner, 120s) — Returns Owner overview KPIs, bookings & wallet health, daily trend series, and per-business 0–100 Page Health Score + fix tips.
81. `workerGetAnalytics` (`onCall`, Active Worker, 120s) — Returns Employee work health, conversion rates, E-E-A-T quality scores, weekly pace, daily traffic series, and post-claim per-page views/leads.

RUNTIME CONFIG & SECRETS (`functions.config()` / ENV)
- AI Keys: `deepseek.key`, `gemini.key` (active now); optional `groq.key`, `openai.key`, `mistral.key`, `OPENROUTER_API_KEY`/`openrouter.key`, `ANTHROPIC_API_KEY`/`anthropic.key`
- CI/CD: `github.token` (triggers `stevemacharia356-lgtm/directory-engine` repository dispatch)
- SMS: `sms.provider`, `talksasa.token`, `talksasa.sender_id` (`TALK-SASA`), `textbee.key`, `textbee.device_id`, `textbee.sim_slot`, `africastalking.*`
- Booking Security: `booking.secret` (or `BOOKING_CAPTCHA_SECRET`) for HMAC math challenge & 30-day `trackingToken`
- M-Pesa Auto-Matcher Webhook (optional): `mpesa.webhook_secret` (`MPESA_WEBHOOK_SECRET`)
- `.gitignore`: excludes `serviceAccountKey.json`, `serviceAccountImages.json`, `functions/serviceAccountImages.json`, `firebase-debug*.log`, `*.backup`.

FOLDER STRUCTURE
directory-dashboard/
├── index.html — Admin login page
├── dashboard.html — Main dashboard (2-row responsive header, 9 nav tabs + Header Notification Bell + Live Alerts Drawer + SMS Alert Settings + #hash persistence)
├── css/styles.css — Responsive dashboard styles (desktop & horizontally scrollable mobile pill nav, overflow-x: clip, clean sub-tabs, and `.an-*` mobile/desktop Analytics & SVG Chart styles)
├── js/ — `firebase-config.js`, `auth.js`, `utils.js` (Google Maps Link extractor, ~200 Kenya town→county lookup, 1-tap WhatsApp outreach, Smart Auto-Fill modal, 9-tab navigation helpers), `form-engine.js`, `image-upload.js`, `directories.js`, `listings.js` (default `annualPriceKES: 2000`), `business.js`, `publish.js`, `claims.js` (default `annualPriceKES: 2000`), `payments.js` (`2000` fallback & placeholder), `bookings.js`, `wallet.js`, `workers.js`, `analytics.js` (System Health, Money Collected, SVG Traffic Chart, Page Performance & Employee Leaderboard)
├── functions/index.js — 25 Core Cloud Functions + 2 Hybrid Search triggers + wires all modules (`DEFAULT_ANNUAL_PRICE_KES = 2000`)
├── functions/hybrid-search.js — Pre-computed Hybrid Search Index, 5-provider AI task router, Query Rewriter, Zero-Read Intent Gate & RRF Fusion
├── functions/booking-wallet.js — 14 Booking, Visual Catalog, Direct Payments, Rules, 30-Day Tracker, Wallet, Statement & Multi-Provider SMS Cloud Functions (untouched)
├── functions/self-creation.js — 5 Self-Creation, Live Duplicate Detection, Brain Matcher & Admin Approval Cloud Functions (`DEFAULT_ANNUAL_PRICE_KES = 2000`)
├── functions/utils-geo.js — `resolveMapLink`, ~200 Kenya Town→County lookup, SSRF-safe webpage fetcher
├── functions/niche-engine.js — Conservative niche matcher, shared niche generators, `validateNicheArtifacts`, atomic `.create()`
├── functions/ai-bundles.js — 3-in-1 & 2-in-1 AI bundles, `extractBusinessDetails` URL/text auto-filler, 6-provider extensible wrapper
├── functions/lifecycle.js — `adminNotifications` + SMS, `ownerNotifications`, Directory Hub Opportunity detector, M-Pesa SMS auto-reconciler, `runDailyLifecycleChecks` (`DEFAULT_ANNUAL_PRICE_KES = 2000`)
├── functions/worker.js — 14 Worker App & Admin Worker Provisioning Cloud Functions (`DEFAULT_ANNUAL_PRICE_KES = 2000`)
├── functions/analytics.js — 4 Analytics & Page Health Cloud Functions (`trackAnalyticsEvent`, `adminGetAnalytics`, `ownerGetAnalytics`, `workerGetAnalytics`)
├── functions/serviceAccountImages.json — Private key for `kedirectory-images` (gitignored!)
├── firebase.json — Hosting (with HTTP security headers) + Firestore (`rules` + `indexes`) + Storage rules config
├── firestore.rules — Hardened security rules (24 collections)
├── firestore.indexes.json — 4 Firestore Vector Indexes (`768` dims, `flat`) on `searchIndex` + 5 Composite Indexes
├── storage.rules — Admin-only write Storage rules
└── DASHBOARD-KNOWLEDGE.md — This file (V4.9)

OPERATIONAL NOTES
- Deploy timeout on flaky/IPv6 networks: run `set NODE_OPTIONS=--dns-result-order=ipv4first` before deploying.
- Functions discovery timeout: run `set FUNCTIONS_DISCOVERY_TIMEOUT=60` before `firebase deploy --only functions[:name]`.
- Firebase Functions CLI skips unchanged code hashes even after `functions:config:set`; touch a comment in target module whenever updating runtime config keys.
- Deploy rules/indexes: `firebase deploy --only firestore:rules`, `firebase deploy --only storage`, `firebase deploy --only firestore:indexes`.
- Hosting deploy: `firebase deploy --only hosting`.

CONTACT
WhatsApp: 0741 986 556
Email: stevemacharia356@gmail.com