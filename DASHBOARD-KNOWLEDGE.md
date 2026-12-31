# KNOWLEDGE.md — KEDIRECTORY DASHBOARD V5.6 (PHASE 0B COMPLETE: ADMIN PWA, BRANDED PNG ICONS, NETWORK-FIRST SW & OFFLINE BANNER)

PROJECT OVERVIEW
Vanilla JS mobile-friendly Admin Dashboard and Firebase Cloud Functions backend for managing Kedirectory directory listings, standalone business pages, self-created business submissions, marketing-worker pages, ownership claims, annual subscriptions, customer bookings/orders, SMS wallets, automated lifecycle/M-Pesa/Admin SMS alerts, automated daily Firestore backups, Hybrid AI Search & Marketplace Shopkeeper Brain, and Ecosystem Analytics & Page Health. Connects to the same Firebase project (`directory-engine-7a41f`) as the Owner Dashboard (`owners.kedirectory.co.ke`), Worker App (`employee.kedirectory.co.ke`), and the Public Astro SSG Engine (`kedirectory.co.ke`).
Admin Dashboard URL: `https://admin-dashboard-dc821.web.app`

TECH STACK & RUNTIME
- Frontend: Vanilla HTML/CSS/JS + PWA (`manifest.webmanifest`, `sw.js`, `js/pwa.js`, PNG app icon set) + Firebase JS SDK v10.12.0 (Auth, Firestore, Storage, Functions) on Firebase Hosting
- Backend: Firebase Cloud Functions (Node.js 22 runtime, `firebase-functions ^4.9.0`, `firebase-admin ^12.7.0`, 86 exported functions across `functions/index.js`, `functions/hybrid-search.js`, `functions/booking-wallet.js`, `functions/self-creation.js`, `functions/utils-geo.js`, `functions/utils-banner.js` [helper module], `functions/niche-engine.js`, `functions/ai-bundles.js`, `functions/lifecycle.js`, `functions/worker.js`, and `functions/analytics.js`)
- Image Processing & Branded Banners: `sharp ^0.35.3` (auto-orient + resize + WebP conversion), `@resvg/resvg-js` (SVG rasterizer), `dejavu-fonts-ttf` (`DejaVuSans.ttf` & `DejaVuSans-Bold.ttf` bundled TrueType fonts for Linux Cloud Functions — zero tofu boxes)
- Databases & Storage: Cloud Firestore (4 Vector Indexes + 5 Composite Indexes), Primary Bucket (`directory-engine-7a41f.firebasestorage.app`), Secondary Image Bucket (`kedirectory-images.firebasestorage.app`), Private Daily Firestore Backup Bucket (`directory-engine-7a41f-firestore-backup`)

PROGRESSIVE WEB APP (PWA) & SMART OFFLINE SHELL (PHASE 0B — V5.6)
- **Branded PNG Icon Set (`icons/`):** Generated via `sharp` (temporary `generate-pwa-icons.js` verified & removed) — deep indigo `#1e1b4b` KE Admin badge with sky accent dot & `ADMIN` pill: `icon-192.png` (192×192), `icon-512.png` (512×512), `icon-maskable-512.png` (512×512 full-bleed safe zone), `apple-touch-icon.png` (180×180 opaque iOS icon).
- **Manifest (`manifest.webmanifest`):** `id: '/admin-app'`, `name: 'Kedirectory Admin'`, `short_name: 'KE Admin'`, `start_url: '/dashboard.html'`, `scope: '/'`, `display: 'standalone'`, `orientation: 'portrait-primary'`, `theme_color: '#1e1b4b'`, `background_color: '#f8fafc'`, referencing `any` + `maskable` icons.
- **Network-First Service Worker (`sw.js`, cache `'ke-admin-shell-v1'`):** Pre-caches app shell (`index.html`, `dashboard.html`, `css/styles.css`, all `js/*.js` incl. `js/pwa.js`, `manifest.webmanifest`, and `icons/*.png`). Uses Network-First with cached-page/shell + inline offline fallback HTML (never Chrome's dinosaur) for HTML navigations and JS/CSS, and Stale-While-Revalidate for `/icons/` and `/manifest.webmanifest`. Explicitly bypasses `/sw.js`, `/__/`, `/api/`, POST requests, and all cross-origin Firebase/Cloud Functions/Firestore calls.
- **Offline Banner & Snapshot Manager (`js/pwa.js`):** Registers `/sw.js`, displays calm amber top banner (`"You are offline — showing saved info. Turn on mobile data or Wi-Fi to load latest updates or send orders."`), pauses live mutation/submit buttons while offline (`data-ke-offline-paused="1"`) without disabling navigation tabs/drawers, saves read-only `#content` snapshot in `localStorage` (`ke_admin_last_snapshot_v1`), restores snapshot if loaded offline with empty/loading view, and seamlessly refreshes via `window.renderView(tab)` + `window.loadAdminNotifications(false)` on reconnect with green toast. Admin UI intentionally has no intrusive install bar (native Chrome WebAPK install only, verified installed on desktop).
- **HTML & Hosting Updates:** `index.html` and `dashboard.html` include `theme-color`, `apple-mobile-web-app-*`, `manifest.webmanifest`, `icon-192.png`, `apple-touch-icon.png`, and `js/pwa.js` (`dashboard.html` also exposes `window.renderView = renderView`). `firebase.json` adds `*.md` to `ignore`, `X-Robots-Tag: noindex, nofollow`, `/sw.js` `Cache-Control: no-cache, no-store, must-revalidate`, `/manifest.webmanifest` `Content-Type: application/manifest+json` (`max-age=3600`), and `**/*.html` `no-cache, no-store, must-revalidate`.

ADMIN DASHBOARD TABS & GLOBAL ALERTS (FRONTEND UI — V4.7 / MOBILE POLISH V4.8 / ANALYTICS V4.9 / V5.0 / V5.4 / V5.6)
- **Mobile & Responsive Header (`dashboard.html`, `css/styles.css`):** Two-row sticky header separating `.header-top` (back button, title, `#adminAlertBellBtn` with readable `#f1f5f9`/`#0f172a` contrast, and `.nav-logout-btn`) from `.dashboard-nav` (9 section pills that wrap cleanly on desktop and scroll horizontally with `scroll-snap-type` + `scrollIntoView` active centering on `<= 768px` with zero clipped text). Preserves initial `#hash` tab on page reload (`normalizeAdminTabName`), `.tabs` / `.tab.active` uses `overflow-y: hidden` + `inset` underline to prevent sub-tab vertical scrollbars, and `html, body` uses `overflow-x: clip` to keep sticky headers working without horizontal page wobble.
- **Header Notification Bell & Live Alerts Drawer (`dashboard.html`):** `#adminAlertBellBtn` + live unread badge `#adminAlertBadge` polling `adminListNotifications({ limit: 50 })` every 60s when visible. Slide-over `#adminAlertsDrawer` displays unread highlights, `SMS Sent` pills, 1-tap tab jump (`openAlertActionTab` normalizes `'wallet' → 'wallets'` and `'overview' → 'directories'`), 1-tap WhatsApp outreach (`openCustomWhatsApp`) when `ownerPhone` is present, external live link (`View ↗`), single/bulk mark-read (`adminMarkNotificationRead`), and an **⚙ SMS Settings** panel (`adminGetAlertSettings` / `adminSaveAlertSettings` — TalkSasa direct Admin SMS ON by default to `+254741986556`, backend `DEFAULT_ADMIN_SMS_EVENTS` and frontend `ADMIN_ALERT_EVENT_LABELS` both have all 11 events including `'hot_lead_milestone'`, zero SMS wallet required).
1. **Directories (`js/directories.js`, `js/listings.js`)** —
   - **Directory Hub Opportunities Panel:** Calls `adminGetDirectoryOpportunities({ minCount: 3 })` to detect 3+ standalone `niche_location` pages sharing `(nicheSlug, locationSlug)` and offers **`🚀 1-Click Promote Hub`** (`adminPromoteDirectoryOpportunity`) to create a published Directory Hub with 2-in-1 AI content.
   - Create/edit/publish/delete directory pages with **Town → County auto-fill** (`lookupKenyaCounty`, enforcing Hindi = `Lamu County`) saving `county` and `subCounty`, `👷 Worker` and `🚀 Promoted Hub` badges on cards, clean `onSnapshot` listener cleanup (`window._dirUnsub`), and 1-tap WhatsApp buttons on directory listings. Directory slug format: `[nicheSlug, categoryTag?, locationSlug].filter(Boolean).join('-')`.
   - Manage listings (`js/listings.js`) with deep-copy save (`Object.assign({}, base, ...)` preserves `createdByWorkerUid`, `workerSource`, `createdAt`, `workerAiUpdateCount`), **`⚡ Smart Auto-Fill (URL / Text)`** (`openSmartAutoFillModal` → `extractBusinessDetails`), **Google Maps Link Extractor** (`resolveGoogleMapLinkInput` → `extractCoordsFromMapsUrl` / `resolveMapLink`), `👷 Created by Marketing Worker` badge, 1-tap WhatsApp outreach (`openCustomWhatsApp`, pre-filling `claim.html` link if unclaimed), editable `email`, `website`, `hours`, `socialLinks`, quick `annualPriceKES` (defaults to `2000`, Admin-overridable) & `directoryPosition` controls, Standing status, pending Draft preview, Bookings/Wallet summary, and read-only Owner Story view.
2. **Business Pages (`js/business.js`)** — Create/edit/publish/delete standalone `/business/{slug}/` and `/{nicheSlug}-{locationSlug}/{slug}/` (`niche_location`) pages + `bookingsEnabled` toggle, **`⚡ Smart Auto-Fill (URL / Text)`**, **Google Maps Link Extractor**, **Town → County auto-fill** (`#bizCounty`), locked URL slug & route warning on `niche_location` and existing business edits (never overwriting `docId`, `slug`, or `routeDirectory`), `👷 Worker` and `Standalone Hub` badges on cards & edit header, 1-tap WhatsApp outreach (`?dir=__business__&id=...` claim link if unclaimed), `summary`/`email`/`website`/`hours`/`socialLinks`/`thumbnail` sync, and clean `onSnapshot` listener cleanup (`window._bizUnsub`).
3. **Claims & New Businesses (`js/claims.js`)** — Three sub-tabs:
   - Pending Claims: Review owner claims across BOTH `directories` AND standalone `__business__` docs (reads `businesses/{listingId}` when `claim.directoryId === '__business__'`), showing `Standalone` and `👷 Worker Page` badges, business phone, 1-tap WhatsApp outreach, and Approve (`adminApproveClaim` — 45-day trial + 20 free welcome SMS credit) / Reject.
   - New Businesses: Review self-created `listingSubmissions` (`adminGetListingSubmissions`) with Pending/Approved/Rejected/All filters, duplicate-warning alerts, Bulletproof Brain Matcher recommendation box (`eligibleForAutoMatch: true` only if exact town `50` + exact/synonym niche `>=40` totaling `>=90`), Existing Directory selector, editable URL preview (`/{routeDirectory}/{slug}/`), annual price setting (defaults to `2000`, Admin-overridable), 1-tap WhatsApp owner outreach, and 3 Admin actions (`adminApproveListingSubmission` as `existing_directory` or `standalone` — 45-day trial, 20 free welcome SMS credit, auto town-center GPS fallback, and branded cover banner if missing, or `adminRejectListingSubmission`).
   - Claimed Listings: Unified view across both `directories` and claimed standalone `businesses` docs; filter by All / Active / Locked / Has Draft; `👷 Worker` badges, 1-tap WhatsApp outreach (pre-filling renewal prompt when locked), quick Position, Price (defaults to `2000`, Admin-overridable via `💰 Price`), direct `Edit Business` (`editBusiness`) / `Edit / Manage` (`showListingForm`), Lock/Unlock (`adminSetListingStanding`), and Draft Approve/Reject (`adminHandleDraft`).
4. **Payments (`js/payments.js`)** — Includes **M-Pesa SMS Auto-Matcher** panel (`reconcileMpesaMessages` with `🔍 Preview Matches` and `⚡ Auto-Match & Approve`, `Ksh2,000.00` placeholder), 1-tap WhatsApp confirmation on both Pending Requests and Payment History rows (resolves owner phone from request, `businesses`, or `directories` on demand; `2000` fallback), review owner annual subscription payment notifications (`adminGetPaymentRequests`), preview pending drafts (`View Draft` for both directory listings and standalone `businesses` docs), approve & unlock for +1 year + run draft through AI pipeline (`approvePayment`), reject while preserving draft (`rejectPayment`), and inspect Payment History.
5. **Bookings (`js/bookings.js`)** — Cross-platform Bookings Overview (`adminGetBookings`): status pills, search by customer/phone/ref/business/M-Pesa ref/item name, filter by business, customer `selectedItems` & `estimatedTotalKES`, payment preference & M-Pesa ref badges, rules accepted pill, dynamic niche answers, `[Resend Owner SMS]`, `[Resend Customer SMS]` (`adminResendBookingSms`), and `[Cancel Booking]` (`adminCancelBooking`).
6. **SMS Wallets (`js/wallet.js`)** — Includes **M-Pesa SMS Auto-Matcher** panel (`reconcileMpesaMessages`), 1-tap WhatsApp outreach on Pending Top-Ups, Owner SMS Wallets (auto low-balance prompt when balance `<= KES 5`), and Top-Up History, approve/reject manual M-Pesa wallet top-ups (`adminGetWalletTopUps`, `adminHandleWalletTopUp`), credit/debit any owner wallet (`adminAdjustWallet`), customize per-owner `smsPriceKES`, inspect each owner's immutable M-Pesa-style `walletTransactions` usage statement, and index owners & phones across both `directories` and `businesses` in `fetchClaimedOwnersLookup()`.
7. **Workers (`js/workers.js`)** — Provision & manage marketing workers for `employee.kedirectory.co.ke`: stats strip (Total Workers, Active Workers, Pages Created, Pages Claimed, Worker Niches), **`+ Add Worker`** modal (`adminCreateWorker`, returns `loginUrl: 'https://employee.kedirectory.co.ke'`) displaying one-time temporary password with Copy Credentials + 1-tap WhatsApp handoff, search/status filter (`All`/`Active`/`Deactivated`), **`Activate / Deactivate`** (`adminSetWorkerActive` with instant `revokeRefreshTokens`), **`Reset Password`**, **`View Pages`** modal (queries worker's directory listings via `workerUids` + standalone `businesses` via `createdByWorkerUid` with live URLs & claim status), **`💬 WhatsApp`**, and **Worker-Created Niches** sub-list displaying `validatorWarnings`.
8. **Analytics (`js/analytics.js`, V4.9 / V5.0) — Phase 5 Complete** — Mobile-friendly System Health & Ecosystem Analytics powered by `adminGetAnalytics`: 7d/30d/90d period selector, **System Health Score (`0–100`)** banner with clickable health checks jumping straight to target tabs, Top KPI cards (`Total Cash Collected`, `Visitor Views`, `Customer Leads & CTR`, `Business Pages & Claim %`), interactive inline SVG Daily Traffic & Leads chart (tap/hover tooltips), **Money Collected & Revenue Health** (`totalCashCollectedKES`, `collectedThisMonthKES`, `collectedLastMonthKES`, `collectedAnnualKES`, `collectedWalletTopUpsKES`, `pendingPaymentsKES`, `upcomingRenewal30dKES`, `activePayingAnnualKES`, `potentialAnnualKES`, `totalWalletBalanceKES`), **Standing & Claimed vs. Unclaimed Performance Comparison**, Visitor Actions channel bars, Online Bookings Funnel, searchable/filterable **Page Performance & Health Leaderboard** (Top 25 pages + `Claimed Only` / `Unclaimed Only` / `0-View Watchlist` filters showing Views, Calls, WhatsApp, Maps, Book, AI Chat, Leads, Bookings, Standing & Health Score), **Employee Performance Leaderboard**, and Top Directory Hubs / Towns / Niches.
9. **Build Status (`js/publish.js`)** — Reads Firestore `system/build_status` (`dirty`, `lastDirtyAt`, `lastDirtyReason`, `lastDeployedAt`) to show Unpublished Changes vs Up-to-Date status alongside GitHub Actions Astro SSG run status and manual `triggerPublish` button.

FIRESTORE DATA MODEL & COLLECTIONS (25 COLLECTIONS)
1. `directories/{directoryId}` — Directory page doc (`directory`, `nicheSlug`, `nicheDisplay`, `location`, `locationDisplay`, `locationDescription`, `county`, `subCounty`, `heroImage`, `heroImageAlt`, `heroImageStatus`, `status: 'published'|'draft'`, `categoryTag`, `globalFaqs`, `listings: Listing[]` [supporting optional `commerceMode: 'order'|'booking'|'both'`, `coordinatesSource: 'exact_pin'|'town_center'`, `thumbnailSource: 'uploaded'|'generated_banner'`], `workerUids: string[]`, `createdByWorkerUid`, `workerSource`, `promotedFromStandalone`, `createdAt`, `lastModified`, `lastEditedAt`).
2. `businesses/{businessId}` — Standalone business page doc (`id`, `slug`, `routeType: 'niche_location'|undefined`, `routeDirectory`, `name`, `category`, `nicheSlug`, `nicheDisplay`, `tagline`, `summary`, `description`, `location`, `locationDisplay`, `locationSlug`, `county`, `phone`, `phoneDisplay`, `whatsapp`, `email`, `website`, `socialLinks`, `services`, `nicheSpecific`, `hours`, `openingHours`, `directions`, `coordinates`, `coordinatesSource: 'exact_pin'|'town_center'`, `thumbnail`, `thumbnailAlt`, `thumbnailStatus`, `thumbnailSource: 'uploaded'|'generated_banner'`, `heroImage`, `heroImageAlt`, `gallery`, `faqs`, `blog`, `ownerStory`, `ownerStoryRaw`, `ownerStoryCleanedAt`, `status`, `ownerUid`, `ownerEmail`, `verified`, `commerceMode: 'order'|'booking'|'both'`, `bookingsEnabled`, `bookingItems`, `bookingPageIntro`, `bookingPaymentConfig`, `bookingRulesConfig`, `actionsLocked`, `actionsUnlockedUntil`, `trialStartedAt`, `trialEndsAt` [45-day trial], `aiUpdateCount`, `aiUpdateResetAt`, `workerAiUpdateCount`, `annualPriceKES`, `directoryPosition`, `paymentHistory`, `draft`, `source`, `submissionId`, `createdByWorkerUid`, `workerSource`, `trial3dNoticeSent`, `renewal7dNoticeSent`, `expiredNoticeSent`, `createdAt`, `lastEditedAt`).
3. `nicheFields/{nicheSlug}` — Firestore-first niche blueprints (`nicheSlug`, `nicheName`, `commerceMode: 'order'|'booking'|'both'`, `commerceLabels: { ctaLabel, sectionTitle, itemNoun, actionVerb }`, `commerceUpgradedAt`, `fields` with `fieldName`, `nicheSpecificKey`, `label`, `inputType`, `required`, `options`, `layout: { directoryCard, listingPage }`, `galleryCategories`, `bookingFormFields` [natural 2–4 retail/service checkout fields], `bookingCatalogTemplate`, `validatorWarnings`, `createdByWorkerUid`, `workerSource`, `createdAt`, `updatedAt`).
4. `system/{documentId}` — System metadata docs:
   - `system/directory_overview` — Pre-computed town/category map (`compactPromptSummary`, `locations`, `niches`, `directoryLinks`, `businessLinks`) cached in Cloud Function RAM for 5 minutes.
   - `system/semantic_index` — Index rebuild status metadata (`mode: 'hybrid_searchIndex_v2_marketplace'`, `lastUpdated`, `totalDirectories`, `listingsIndexed`, `businessesIndexed`).
   - `system/build_status` — Dirty-flag & publish truth tracker (`dirty`, `lastDirtyAt`, `lastDirtyReason`, `lastDeployedAt`, `lastManualDispatchAtMs`, `lastManualDispatchAt`, `lastDispatchBy`).
   - `system/backup_status` — Automated daily Firestore export tracker (`lastBackupAt`, `lastAttemptAt`, `lastBackupPath`, `operationName`, `lastStatus`, `triggeredBy`, `lastError`).
5. `searchIndex/{docId}` — Pre-computed hybrid search & Marketplace docs (`dir_{dir}__{listing}` and `biz_{bizId}`) containing `entityType`, `sourceId`, `directorySlug`, `listingId`, `slug`, `name`, `url` (`/{dir}/{slug}/`, `/{routeDirectory}/{slug}/`, or `/business/{slug}/`), `directoryUrl`, `nicheSlug`, `nicheDisplay`, `locationSlug`, `locationDisplay`, `county`, `locationAliases`, `minPriceKES`, `maxPriceKES`, `priceCategory`, `bookingsEnabled`, `commerceMode`, `paymentSummary: { payOnArrival, payAfterConfirm, directMpesa, serviceMode }`, `verified`, `isGated`, `directoryPosition`, `phone`, `phoneDisplay`, `whatsapp`, `topBookingItems`, `catalogItems` (up to 50 active items with `id`, `name`, `priceKES`, `priceUnit`, `category`, `description`, `photo` when `!isGated`), `searchTokens`, `factSheet`, `embeddingHash`, native Firestore `FieldValue.vector(768)` `embedding`, `updatedAt`.
6. `claims/{claimId}` — Ownership claim requests (`directoryId` — supports both `directories/{dirId}` and `'__business__'` — `listingId`, `listingName`, `ownerUid`, `ownerEmail`, `status: 'pending'|'approved'|'rejected'`, `createdAt`, `approvedAt`).
7. `listingSubmissions/{submissionId}` — Self-created business submissions created exclusively via `submitNewBusinessListing` (`name`, `nicheSlug`, `nicheDisplay`, `isCustomNiche`, `location`, `locationSlug`, `county`, `phone`, `phoneDisplay`, `whatsapp`, `summary`, `directions`, `hours`, `coordinates`, `coordinatesSource`, `ownerUid`, `ownerEmail`, `status: 'pending'|'approved'|'rejected'`, `brainMatch`, `duplicateWarnings`, `approvedMode`, `approvedTarget`, `createdAt`, `updatedAt`, `approvedAt`, `approvedBy`, `rejectedAt`, `rejectedBy`, `rejectionReason`).
8. `submissionRateLimits/{ownerUid}` — Server-only anti-spam submission tracking (`windowStartMs`, `count`, `lastSubmittedAtMs`, `updatedAt`).
9. `paymentRequests/{requestId}` — Annual subscription M-Pesa payment notifications (`targetType`, `businessId`, `listingId`, `listingSlug`, `listingName`, `directoryId` (`'__business__'` for standalone), `directoryName`, `ownerUid`, `ownerEmail`, `amountKES`, `mpesaReference`, `hasDraft`, `draftEditCount`, `status`, `createdAt`, approval/rejection audit fields).
10. `wallets/{ownerUid}` — One shared SMS wallet per business owner (`ownerUid`, `ownerEmail`, `balanceKES`, `smsPriceKES` default `1.00`, `smsSentThisMonth`, `monthKey`, `lowWalletAlertSent`, `welcomeSmsCredited`, `welcomeSmsCreditedAt`, `welcomeSmsCount`, `lastTopUpAt`, `createdAt`, `updatedAt`). Used ONLY for owner customer booking/order alerts (Admin does NOT use or need an SMS wallet for platform notifications).
11. `walletTransactions/{txId}` — Immutable M-Pesa-style usage statement (`ownerUid`, `type: 'credit'|'debit'`, `amountKES`, `balanceAfterKES`, `description`, `refId`, `bookingId`, `createdAt`).
12. `walletTopUpRequests/{requestId}` — Manual M-Pesa SMS wallet top-up notifications (`ownerUid`, `ownerEmail`, `amountKES`, `mpesaReference`, `status`, `createdAt`, approval/rejection audit fields).
13. `bookings/{bookingId}` — Customer booking/order requests (`bookingRef` `BK-YYYY-NNNN`, `targetType`, `directoryId`, `listingId`, `listingSlug`, `businessId`, `businessName`, `nicheSlug`, `nicheDisplay`, `ownerUid`, `ownerPhone`, `ownerPhoneDisplay`, `ownerWhatsapp`, `customerName`, `customerPhone`, `customerPhoneDisplay`, `customerEmail`, `notes`, `nicheAnswers`, `selectedItems`, `estimatedTotalKES`, `paymentPreference`, `customerMpesaCode`, `acceptedRules`, `ownerPaymentConfig`, `formSchemaSnapshot`, `summaryLine`, `status: 'pending'|'confirmed'|'declined'|'completed'|'cancelled'|'expired'`, `expiredReason`, `smsOwnerStatus`, `smsCustomerStatus`, `createdAt`, `respondedAt`, `updatedAt`).
14. `bookingRateLimits/{limitId}` — Server-only anti-spam cooldown docs (`lastBookingAtMs`, `updatedAt`) keyed by `${sha256(ip).slice(0,20)}_${targetKey}`.
15. `chatRateLimits/{ipHash}` — Server-only AI chat rate-limit docs (`windowStartMs`, `count`, `updatedAtMs`) keyed by `sha256(ip).slice(0,24)`.
16. `workers/{uid}` — Admin-provisioned marketing worker accounts (`uid`, `email`, `name`, `phone`, `active: boolean`, `createdAt`, `createdBy`, `lastSeenAt`, `updatedAt`).
17. `workerNotes/{noteId}` — Worker follow-up notes (`workerUid`, `targetType: 'directory'|'listing'|'business'`, `directoryId`, `targetId`, `note` <= 1000 chars, `createdAt`, `updatedAt`).
18. `workerNotifications/{id}` — Worker alerts (`workerUid`, `type: 'page_claimed'|'page_paid'|'renewal_due'|'page_creation_failed'|'hot_lead_milestone'`, `targetType`, `directoryId`, `targetId`, `targetName`, `message`, `errorDetail`, `read`, `createdAt`, `readAt`).
19. `ownerNotifications/{id}` — Owner alerts (`ownerUid`, `type: 'page_creation_failed'|'trial_expiring'|'renewal_upcoming'|'subscription_expired'`, `targetType`, `targetId`, `message`, `errorDetail`, `read`, `createdAt`, `readAt`).
20. `adminNotifications/{id}` — Automatic Admin event alerts (`type`: `'new_claim'|'new_submission'|'payment_submitted'|'wallet_topup_submitted'|'worker_created_page'|'worker_created_niche'|'directory_opportunity'|'creation_failed'|'broken_asset_detected'|'mpesa_auto_approved'|'hot_lead_milestone'`, `title`, `message`, `targetType`, `directoryId`, `targetId`, `targetName`, `ownerPhone`, `url`, `actionTab`, `meta`, `smsSent`, `smsStatus`, `read`, `createdAt`, `readAt`).
21. `adminConfig/{docId}` — Private Admin configuration (`adminConfig/alerts`: `smsEnabled` default `true`, `adminPhone` default `+254741986556`, `smsEvents` [11 defaults incl. `'hot_lead_milestone'`], `updatedAt`; `adminConfig/opp_{key}`: directory opportunity deduplication markers).
22. `workerRateLimits/{limitId}` — Server-only anti-spam worker rate-limit docs (`windowStartMs`, `count`, `newNichesCount`, `lastCreatedAtMs`, `lastDispatchAtMs`, `updatedAt`).
23. `analyticsTotals/{entityKey}` — Pre-aggregated all-time traffic & lead counters (`dir__{dirId}__{listingId}`, `biz__{bizId}`, `hub__{dirId}`, `site__home`, `site__global`; fields: `entityKey`, `entityType`, `directoryId`, `listingId`, `businessId`, `slug`, `name`, `nicheSlug`, `nicheDisplay`, `locationSlug`, `locationDisplay`, `ownerUid`, `createdByWorkerUid`, `views`, `callClicks`, `whatsappClicks`, `mapClicks`, `websiteClicks`, `bookClicks`, `chatOpens`, `chatMessages`, `bookingsSubmitted`, `hotLead5AlertSent`, `hotLead5AlertSentAt`, `hotLead5Count`, `lastEventAt`, `updatedAt`). Server-only (`allow read, write: if false`).
24. `analyticsDaily/{YYYY-MM-DD__{entityKey}}` — Daily EAT (`Africa/Nairobi`) pre-aggregated counters plus `${YYYY-MM-DD}__SITE` global daily rollup (`date`, `month`, `entityKey`, `entityType`, `directoryId`, `listingId`, `businessId`, `ownerUid`, `createdByWorkerUid`, `views`, `callClicks`, `whatsappClicks`, `mapClicks`, `websiteClicks`, `bookClicks`, `chatOpens`, `chatMessages`, `bookingsSubmitted`, `updatedAt`). Indexed by `(entityKey ASC, date ASC)`. Server-only (`allow read, write: if false`).
25. `townCoords/{cacheKey}` — Permanent server-side cache of unlimited Kenyan town/trading center GPS coordinates resolved via free OpenStreetMap Nominatim (`town`, `county`, `lat`, `lng`, `matchedPlace`, `source: 'osm_nominatim'`, `updatedAt`). Explicitly locked server-only (`allow read, write: if false;`) in `firestore.rules` and written strictly via Admin SDK inside `functions/utils-geo.js`.
HYBRID AI SEARCH, MARKETPLACE SHOPKEEPER AI & URL ROUTING (V5.2 / V5.5)
Module: `functions/hybrid-search.js`
- **Phase 0A Task Routing & AI Cost Protection (V5.5):** `TASK_CHAINS` puts **DeepSeek (`deepseek-flash`, DeepSeek-V4.1-Flash-1214)** #1 across **ALL 5 chains** (`query_rewrite`, `chat_reply`, `content_gen`, `moderation_typo`, `vision`), passing `extraBody: { reasoning_effort: 'low' }` exclusively on DeepSeek `query_rewrite` (4200ms timeout) and `moderation_typo` calls for fast sub-second responses without touching OpenAI/Groq/Mistral fallback calls. #2 Gemini backup upgraded off deprecated `gemini-3.5-flash` to `gemini-3.5-flash-lite` (fast text/chat) and `gemini-3.8-flash` (vision/heavy). Vector embeddings remain on `gemini-embedding-001` (`768` dims).
- **`rebuildDirectoryOverview()` Coverage & Standalone URLs:** Indexes BOTH `directoryLinks` (`Active Directories`, top 100) AND `businessLinks` (`Standalone Business Pages`, top 100) into `system/directory_overview` (`compactPromptSummary` with up to 60 towns & 80 categories) so standalone `niche_location` and `/business/` URLs are always visible to Homepage AI.
- **Query Rewriter & Intent Gate (`rewriteUserQuery`, `shouldClarifyBeforeSearch`):** Supplies up to 60 towns and 80 niches (preserving count-1 niches) to the Query Rewriter, and prevents `"is there [service] in [town]"` queries from short-circuiting to `answerWithoutSearchReads` whenever a town + category/search term is present.
- **Anti-Crowding Keyword Arm (`runKeywordArm`):** Strips matched town and `LOCATION_ALIASES` tokens out of the `searchTokens` `array-contains-any` query (limit 35) while running `locationSlug` queries in parallel (limit 50), so high-density towns never crowd out service-specific matches. `STOP_WORDS` filters `'provider'`, and `SYNONYM_GROUPS` includes signage/branding/printing terms plus Kenyan retail/marketplace terms (`hardware`, `cement`, `saruji`, `mabati`, `boutique`, `viatu`, `nguo`, `electronics`, `simu`, `furniture`, `delivery`, `pickup`).
- **`vision` AI Task Chain (`['deepseek', 'gemini', 'openai', 'mistral']`):** Used by photo alt-text generation (`generatePhotoAltText`, `uploadGalleryPhotoToImages`) and the 3-way AI Price-List Photo Catalog Importer (`ownerBuildCatalogWithAI`).
- **Marketplace Shopkeeper Salesperson AI (`answerMarketplaceQuery`, V5.2):** Triggered via `askDirectoryAssistant({ mode: 'marketplace', buyerTown })`. Handles `"near me"` naturally by resolving `buyerTown` / chat memory or asking warmly once; queries `searchIndex` (`bookingsEnabled == true` + vector/keyword arms); scores up to 50 `catalogItems` per active non-gated shop deterministically in JS (`scoreMarketplaceItems`) for keyword match, town/nearby town, budget (`maxPriceKES`), delivery, and pay-on-arrival fit; presents max 3 pre-ranked grounded options (`Best Price` / `Top Match` / `Nearby`) with zero repeated `"Karibu!"`, concise scannable lines, explicit payment terms, clickable `?item=...#shop` Order/View, WhatsApp, and Shop Profile links, plus verified Directory shop fallback when no priced item exists yet.

PER-NICHE COMMERCE INTELLIGENCE & 3-WAY AI CATALOG IMPORTER (V5.2)
- **`functions/niche-engine.js`:** `inferCommerceModeHeuristic` + `buildCommerceLabels` + upgraded `generateBookingArtifactsCore` & `ensureNicheCommerceBlueprint` automatically determine whether a niche is `'order'`, `'booking'`, or `'both'`, generate natural 2–3 field checkout schemas (`Pickup or Delivery + Delivery Area` for retail vs `Date/Time/Guests` for services) and Kenyan catalog/unit templates, and save them **permanently** in `nicheFields/{nicheSlug}` (cached once, never re-generated per business or visitor). `validateNicheArtifacts` repairs and preserves `commerceMode` & `commerceLabels`.
- **`functions/ai-bundles.js` (`buildMarketplaceCatalogFromInput` / `ownerBuildCatalogWithAI`):** Lets authenticated owners/Admin upload a **price-list/menu photo** (`vision` OCR, `<= 6 MB` JPG/PNG/WebP), upload a **POS `.csv`/`.txt` export**, or paste **raw WhatsApp price lists**; processes up to 50 items in parallel 15-item batches to generate clean Kenyan units, categories, and E-E-A-T buyer descriptions, returning preview-ready items before saving (`15/hr` owner rate limit).

BULLETPROOF BRAIN MATCHER & UNIFIED SELF-CREATION (V5.0 / V5.3)
Module: `functions/self-creation.js`
- **Fail-Closed to Standalone Philosophy:** A business is auto-matched into an existing directory ONLY when there is 100% mathematical certainty (`STRICT_AUTO_MATCH_THRESHOLD = 90`). Otherwise, it safely creates a clean standalone `niche_location` page (`/{nicheSlug}-{locationSlug}/{slug}/`), which Admin can always promote to a hub later.
- **Strict Location Rule:** Only exact town matches earn `locScore = 50`. Nearby towns in `LOCATION_GROUPS` earn only `15` pts (acting as manual recommendation hints but physically impossible to auto-match on their own).
- **Strict Noise & Stop-Word Stripping (`NICHE_STOP_WORDS`):** Strips 60+ generic words before evaluating niche similarity.
- **Pure Concept-Group Matching (`NICHE_CONCEPT_GROUPS`):** Categorizes niches into 30+ mutually distinct concepts. Auto-match triggers (`nicheScore = 40`) ONLY if both businesses belong to EXACTLY ONE concept group AND it is the SAME group.
- **Auto-Match Scoring Breakdown:** Exact Slug (`50`), Singularized Canonical Slug (`50`), Exact Meaningful Word Set (`45`), Pure Same-Concept Synonym (`40`), Partial Word Overlap (`<= 20`). Target directory must be `status === 'published'`.
- **Slug Normalization:** Strictly sanitized with `.filter(Boolean).join('-')` and `slugify()`.
- **Phase 7 Onboarding & Zero-Incomplete-Pages Upgrades (V5.3):**
  - `TRIAL_DAYS = 45` (45-day free trial on approved submissions).
  - `submitNewBusinessListing` validates and forwards optional `coordinates` (`sanitizeIncomingCoords`, Kenya-bounds locked) tagged `coordinatesSource: 'exact_pin' | null`.
  - `adminApproveListingSubmission` (both `existing_directory` and `standalone`) auto-resolves **Town-Center GPS** via `resolveKenyaTownCenterAsync` (`coordinatesSource: 'town_center'`) when no exact pin exists, auto-generates a **1400×788 WebP Branded Cover Banner** (`generateAndUploadBrandedBanner`, `thumbnailSource: 'generated_banner'`) when no photo exists, and credits **20 free welcome SMS alerts** once per owner via `lifecycleHelpers.creditWelcomeSmsIfEligible`. Includes `notifyOwnerFailure(targetType, targetId, errMsg)` wrapping `ensureNicheFieldsExist` and `generateInitialContent` in `try/catch` inside both `existing_directory` and `standalone` approval paths (writing `ownerNotifications` `type: 'page_creation_failed'` and `adminNotifications` `type: 'creation_failed'`, `actionTab: 'claims'` before rethrowing `HttpsError`).

GOOGLE MAPS LINK EXTRACTOR & UNLIMITED TOWN-CENTER GPS RESOLVER (V5.0 / V5.3)
Module: `functions/utils-geo.js` + Frontend `js/utils.js`
- **Instant Browser Extraction (`extractCoordsFromMapsUrl`):** Supports exact pin (`!3dLAT!4dLNG`), dropped pin in path, query params, viewport center (`@LAT,LNG`), and raw pasted coordinate pairs.
- **Server Short-Link Resolver (`resolveGoogleMapUrl`):** Follows up to 7 redirects within Google Maps domains.
- **Anti-Iowa Guard (`isUsServerCenterFallback`):** Blocks Google's default US server viewport center (`41.xx, -93.xx`).
- **Kenya Boundary Validation (`isWithinKenyaBounds`):** Validates lat `-5.2..5.5` and lng `33.5..42.2`.
- **Unlimited Town-Center GPS Fallback (`lookupKenyaTownCenter` & `resolveKenyaTownCenterAsync`, V5.3):**
  1. Instant `0ms` verified local map (`KENYA_TOWN_CENTER_COORDS`, ~110 towns/estates incl. Hindi, Lamu County `-2.176789, 40.814631`).
  2. Permanent Firestore cache (`townCoords/{cacheKey}`) so every new Kenyan town is queried only once ever.
  3. Free OpenStreetMap Nominatim lookup (`countrycodes=ke`, `User-Agent: Kedirectory/1.0 (+https://kedirectory.co.ke; info@kedirectory.co.ke)`, 5s timeout, Kenya-bounds verified — zero API key, zero AI coordinate hallucination).
  4. Final fallback: `KENYA_COUNTY_CENTER_COORDS` (all 47 Kenyan counties).

DETERMINISTIC BRANDED COVER BANNER GENERATOR (V5.3 / V5.5)
Module: `functions/utils-banner.js` (helper module — not a Cloud Function)
- Renders crisp **1400×788 WebP** cover banners using **`@resvg/resvg-js`** + bundled **`dejavu-fonts-ttf`** (`DejaVuSans.ttf` & `DejaVuSans-Bold.ttf`, `loadSystemFonts: false` so Linux Cloud Functions never render blank tofu boxes) → piped into `sharp` WebP (`quality: 86`).
- **Phase 0A Pixel-Fit & Punctuation Cleanup (V5.5):** `cleanDisplayText()` strips stray trailing punctuation/periods (`.,;:!?`) and collapses orphan spaces; `estimateTextWidthPx()`, `wrapLinesToMaxWidth()`, and `fitTitleLayout()` wrap titles dynamically (`72 → 62 → 54 → 48px`) inside `MAX_TITLE_PIXEL_WIDTH = 930px` (leaving an `84px` safety gutter left of `EMBLEM_X = 1122`) so long business names never overlap the right-side emblem box; adaptive `pillFontSize` (`22 → 19px`) and accurate `pillWidth` calculation prevent niche pills from overflowing.
- Deterministic color palette hash per niche + business name, strict XML escaping (`escapeXml`), initials emblem, niche pill, town/county row, and `"KE kedirectory.co.ke"` branding strip.
- Uploads to `kedirectory-images.firebasestorage.app` under `owners/generated-banners/{safeDir}/{safeSlug}-{ts}.webp`, sets `makePublic()`, returns `{ url, altText, thumbnailSource: 'generated_banner' }`.
- Invoked automatically when no photo is provided in `adminApproveListingSubmission` (`self-creation.js`), `workerCreateBusinessPage`, and `workerCreateDirectory` first listing (`worker.js`).

ANALYTICS, PAGE HEALTH & HOT LEAD MILESTONE ALERTS (V4.8 / V4.9 / V5.0 / V5.3)
Module: `functions/analytics.js`
- **Public Event Collector (`trackAnalyticsEvent`, `onRequest`):** CORS restricted to `kedirectory.co.ke`, filters bots, validates `eventType`, 5-minute entity metadata cache (caching `verified`, `actionsLocked`, `actionsUnlockedUntil`, `trialEndsAt`, `phoneDisplay`, `url` with case-insensitive `byDirListingSlug` & `byRouteSlug` lookup and `__id__` fallback for standalone `businesses` pages), IP+UA dedup windows, atomic `FieldValue.increment(1)` to `analyticsTotals` and `analyticsDaily` in EAT.
- **Hot Lead Milestone Alert (`maybeSendHotLead5Alert`, V5.3):** Whenever a **trial** business (`verified === true`, `standing.status === 'trial'`) triggers any of `HOT_LEAD_EVENTS` (`call`, `whatsapp`, `map`, `book_open`, `chat_open`, `booking_submit`) and crosses **`>= 5` total leads** (`callClicks + whatsappClicks + mapClicks + bookClicks + chatOpens + bookingsSubmitted`), runs an atomic transaction setting `hotLead5AlertSent: true` (`hotLead5AlertSentAt`, `hotLead5Count`) on `analyticsTotals/{entityKey}` (0 unnecessary Astro rebuilds!) and fires ONE-TIME alert (`type: 'hot_lead_milestone'`) to `adminNotifications` (+ Admin TalkSasa SMS if enabled) and `workerNotifications` (if `createdByWorkerUid` exists).
- **Deterministic Page Health Score (`computePageHealth`, 0–100):** Evaluates contacts, photos (`+12` real uploaded cover vs **`+6` auto `generated_banner`**; worker mode `+8` vs `+4`), map pin (`+10` `'exact_pin'` vs **`+5` `'town_center'`**), directions, summary, niche fields, owner story, website/socials, standing, and online shop/booking catalog.
- **Scoped Callables:** `adminGetAnalytics`, `ownerGetAnalytics`, `workerGetAnalytics`.

SECURITY & HARDENING ARCHITECTURE (V3.6 / V4.5 / V4.8 / V5.0 / V5.2 / V5.3 / V5.5 / V5.6)
Identity & Admin Authority:
- Fixed Master Admin UID: `HeFAnMcMYmezlygWylwOSga7OEv1` | Email: `stevemacharia356@gmail.com`
- `isAdmin()` checks custom claim `admin == true` with UID fallback in `firestore.rules`, `storage.rules`, and `functions/index.js`.
Firestore Rules (`firestore.rules` — all 25 collections explicitly ruled; `townCoords/{cacheKey}` explicitly locked `allow read, write: if false;`) & Storage Rules (`storage.rules` — Admin-only write, owners/workers upload via Cloud Functions to `kedirectory-images` with `sharp` WebP).
Cloud Functions Security:
- `isAdmin(context)` on all Admin callables; `verifyListingOwnership` on `ownerBuildCatalogWithAI` (`15/hr` rate limit, `6 MB` image cap) & `saveListingCommerceMode`; `requireActiveWorker` on Worker callables; `trackAnalyticsEvent` origin/bot/dedup guards; `extractBusinessDetails` SSRF DNS-IP validation; `resolveMapLink` Maps-domain guard; `textbeeMpesaWebhook` timing-safe secret check.
Hosting Hardening (`firebase.json`, V5.6): `X-Robots-Tag: noindex, nofollow`, `*.md` ignored from Hosting deploy, `no-cache, no-store, must-revalidate` on `/sw.js`, JS, CSS, and HTML.

STANDING, TRIAL, PAYMENT & DRAFT SYSTEM (V3.6 — Phase A / V4.5 / V4.7 / V5.3)
Canonical Lock Rule (`isListingLocked(listing, now)`): Unclaimed (`verified !== true`) → `false`; `actionsLocked === true` → `true`; `actionsLocked === false` → unlocked unless `actionsUnlockedUntil` expired; `actionsLocked == null` → **45-day `trialEndsAt`** decides (Day 42 reminder = 3 days before expiry in `runDailyLifecycleChecks`).
Welcome SMS Gift (`creditWelcomeSmsIfEligible` in `functions/lifecycle.js`): Atomically credits **`WELCOME_SMS_COUNT = 20`** free SMS alerts (`20 * smsPriceKES`, logged in `walletTransactions`) ONCE per owner wallet (guarded by `welcomeSmsCredited: true` on `wallets/{ownerUid}`) on **both `adminApproveClaim` AND `adminApproveListingSubmission`**.
Default Annual Subscription Price (`DEFAULT_ANNUAL_PRICE_KES = 2000`).
Draft Mode (`runOwnerUpdatePipeline`): Saves edits into `draft` when locked (keeping `thumbnail`/`thumbnailAlt` live). Updating coordinates via `sanitizeOwnerUpdatePayload` tags `coordinatesSource: 'exact_pin'`. Saving a real non-generated `thumbnail` via `applyOwnerUpdateAndAI` or both locked/draft paths (`businesses` and `listings`) in `runOwnerUpdatePipeline` sets `thumbnailSource: 'uploaded'` server-side (while `thumbnailSource` remains blocked from arbitrary client input in `sanitizeOwnerUpdatePayload`).

COMPLETE CLOUD FUNCTIONS INVENTORY (86 DEPLOYED)
Core & AI (`functions/index.js` — 27 core/triggers + 2 Marketplace helpers; `callDeepSeek` defaults to `deepseek-flash` w/ safe `functions.config()` fallback; `callGemini` upgraded off deprecated `gemini-3.5-flash` to `gemini-3.5-flash-lite` text / `gemini-3.8-flash` vision):
1. `processImage` (Storage `onFinalize`) — Legacy `-raw.` thumbnail/hero WebP processor.
2. `triggerPublish` (`onCall`, Admin) — Dispatches GitHub Actions `manual-deploy` (`process.env.GITHUB_TOKEN` first, `functions.config()?.github?.token` fallback).
3. `rebuildSemanticIndex` (`onCall`, Admin, 300s) — Full rebuild of `searchIndex` + `directory_overview`.
4. `getNicheFields` (`onCall`, Admin) — Generates niche form fields.
5. `generateLocationDescription` (`onCall`, Admin) — Generates 2-paragraph location intro.
6. `generateBusinessSummary` (`onCall`, Owner/Admin) — Generates 60–100 word E-E-A-T summary.
7. `generateBlog` (`onCall`, Owner/Admin) — Generates `[BLOG TITLE]`/`[BLOG EXCERPT]`/`[BLOG BODY]`.
8. `generateFAQs` (`onCall`, Owner/Admin) — Generates 3 JSON FAQs.
9. `generatePhotoAltText` (`onCall`, Owner/Admin) — Vision alt-text generator (`vision` chain).
10. `generateNicheLayout` (`onCall`, Admin) — Generates `directoryCard` & `listingPage` JSON layout.
11. `askDirectoryAssistant` (`onCall`, Public, IP rate-limited) — Homepage hybrid AI, Directory comparison, Sales-Rep Listing AI (commerce-aware), and Marketplace Shopkeeper AI (`mode: 'marketplace'`).
12. `adminGetClaims` (`onCall`, Admin) — Fetches pending claims.
13. `adminApproveClaim` (`onCall`, Admin) — Sets `ownerUid`, `verified: true`, **45-day trial**, credits **20 free welcome SMS** (`creditWelcomeSmsIfEligible`) across `directories` AND `__business__`, marks build dirty, sends `workerNotifications` (`page_claimed`).
14. `setAdminClaim` (`onCall`, Master Admin UID+Email) — Sets `{ admin: true }` custom claim (preserves `worker` if set).
15. `sanitizeOwnerInput` (`onCall`, Owner/Admin) — Proofreads owner text fields (`moderation_typo`).
16. `runOwnerUpdatePipeline` (`onCall`, Owner/Admin, 300s) — Allowlisted live AI pipeline or locked Draft Mode (`coordinatesSource: 'exact_pin'` on pin updates; `thumbnailSource: 'uploaded'` server-side on real cover photo uploads across live & locked/draft paths).
17. `submitPaymentRequest` (`onCall`, Owner/Admin) — Submits/updates annual subscription M-Pesa notification (defaults `amountKES` to `2000`).
18. `adminGetPaymentRequests` (`onCall`, Admin) — Lists last 100 payment requests.
19. `approvePayment` (`onCall`, Admin, 300s) — Unlocks +1 year, applies draft via AI, logs `paymentHistory`, marks build dirty, sends `workerNotifications` (`page_paid`).
20. `rejectPayment` (`onCall`, Admin) — Rejects payment notification (keeps draft).
21. `adminSetListingStanding` (`onCall`, Admin) — Manual lock/unlock override.
22. `adminHandleDraft` (`onCall`, Admin, 300s) — Direct approve/reject of pending draft.
23. `uploadGalleryPhotoToImages` (`onCall`, Owner/Admin, 512MB) — Uploads WebP to `kedirectory-images` + AI alt text (`vision` chain).
24. `getNicheGalleryCategories` (`onCall`, Authenticated) — Returns/generates niche gallery folders.
25. `sanitizeOwnerStory` (`onCall`, Owner/Admin) — Standalone owner story cleaner.
26. `onDirectoryWriteSyncIndex` (Firestore `onWrite`) — Syncs `searchIndex`, `directory_overview`, and marks `system/build_status.dirty = true` on published changes.
27. `onBusinessWriteSyncIndex` (Firestore `onWrite`) — Syncs `searchIndex`, `directory_overview`, and marks `system/build_status.dirty = true` on published changes.

Booking & Wallet (`functions/booking-wallet.js` — 14 functions, 100% untouched):
28. `getOrGenerateBookingForm` — Loads/generates niche booking checkout form fields.
29. `saveListingBookingItems` — Saves catalog items, welcome intro, direct payments & rules.
30. `getBookingChallenge` — Issues HMAC-signed math security challenge.
31. `submitBooking` — Validates challenge/honeypot/rate-limit, saves booking & deducts/sends owner SMS.
32. `checkBookingStatus` — 30-day HMAC-token live status lookup for buyer tracker.
33. `toggleListingBookings` — Enables/disables online orders/bookings on listing/business.
34. `ownerRespondBooking` — Owner confirms/declines/completes booking & sends customer SMS.
35. `submitWalletTopUp` — Submits manual M-Pesa SMS wallet top-up notification.
36. `adminGetWalletTopUps` — Lists wallet top-up requests for Admin review.
37. `adminHandleWalletTopUp` — Approves/rejects manual SMS wallet top-up & logs ledger tx.
38. `adminAdjustWallet` — Credits/debits owner SMS wallet & updates custom `smsPriceKES`.
39. `adminGetBookings` — Lists cross-platform orders & bookings for Admin overview.
40. `adminCancelBooking` — Admin cancellation of booking/order.
41. `adminResendBookingSms` — Admin resend of owner/customer booking SMS alert.

Self-Creation & Brain Matcher (`functions/self-creation.js` — 5 functions):
42. `checkBusinessDuplicate` — Live duplicate detection across directories, businesses & submissions.
43. `submitNewBusinessListing` — Rate-limited self-creation submission forwarding validated `coordinates` & `coordinatesSource`.
44. `adminGetListingSubmissions` — Fetches owner-submitted business listings for review.
45. `adminApproveListingSubmission` — Approves into `existing_directory` or `standalone` (`45-day trial`, `20 free welcome SMS`, auto town-center GPS fallback, branded cover banner fallback, `notifyOwnerFailure` error alerts on niche/AI failure).
46. `adminRejectListingSubmission` — Rejects submission with reason.

Geo, AI Extraction, Lifecycle, Alerts & Worker App (`utils-geo.js`, `ai-bundles.js`, `lifecycle.js`, `worker.js` — 31 functions):
47. `resolveMapLink` — Follows Google Maps redirects & validates Kenya coordinates.
48. `extractBusinessDetails` — SSRF-safe webpage/text/Maps auto-filler.
49. `onClaimCreatedNotifyAdmin` — Firestore trigger alerting Admin + SMS on new claim.
50. `onSubmissionCreatedNotifyAdmin` — Firestore trigger alerting Admin + SMS on new submission.
51. `onPaymentRequestCreatedNotifyAdmin` — Firestore trigger alerting Admin + SMS on payment notification.
52. `onWalletTopUpCreatedNotifyAdmin` — Firestore trigger alerting Admin + SMS on wallet top-up request.
53. `adminListNotifications` — Fetches Admin notifications & unread badge count.
54. `adminMarkNotificationRead` — Marks one or all Admin notifications read.
55. `adminGetAlertSettings` — Fetches TalkSasa Admin SMS settings & subscribed events.
56. `adminSaveAlertSettings` — Saves Admin phone, SMS toggle & subscribed events.
57. `ownerListNotifications` — Fetches Owner notifications & unread count.
58. `ownerMarkNotificationRead` — Marks one or all Owner notifications read.
59. `adminGetDirectoryOpportunities` — Scans for 3+ standalone `niche_location` pages ready to promote.
60. `adminPromoteDirectoryOpportunity` — 1-click promotes standalone group into published Directory Hub.
61. `reconcileMpesaMessages` — Parses pasted M-Pesa SMS & matches/approves pending payments/top-ups.
62. `textbeeMpesaWebhook` — Timing-safe HTTP webhook for automated M-Pesa SMS reconciliation.
63. `runDailyLifecycleChecks` — 9:00 AM EAT cron (Day 42 trial reminder, -7d renewal, expired notices, stale bookings, opportunities, wrapped in `try/catch` to alert Admin on failure).
64. `workerResolveNiche` — Resolves existing niche or generates/validates new niche safely.
65. `workerUploadPhoto` — Single cover/hero WebP upload (`sharp` 1400px + AI alt text) to `kedirectory-images`.
66. `workerCreateBusinessPage` — Creates unclaimed page via Brain Matcher w/ auto town-center GPS & branded cover banner.
67. `workerCreateDirectory` — Creates published Directory Hub (+ optional 1st listing w/ auto GPS & banner).
68. `workerUpdatePage` — Edits unclaimed worker-created pages w/ smart-diff 3-regen AI cap (`coordinatesSource: 'exact_pin'` & `thumbnailSource: 'uploaded'`).
69. `workerGetMyPipeline` — Fetches worker's created pages, claim/paid standing & live-on-site status.
70. `workerTriggerPublish` — Debounced (15 min) GitHub Actions deploy trigger.
71. `workerAddNote` — Appends follow-up note to `workerNotes`.
72. `workerListNotes` — Reads worker's own follow-up notes.
73. `workerListNotifications` — Fetches worker alerts (`page_claimed`, `page_paid`, `renewal_due`, `page_creation_failed`, `hot_lead_milestone`).
74. `workerMarkNotificationRead` — Marks one or all worker notifications read.
75. `adminCreateWorker` — Provisions Employee Portal user (`loginUrl: 'https://employee.kedirectory.co.ke'`).
76. `adminListWorkers` — Lists provisioned workers & status.
77. `adminSetWorkerActive` — Activates/deactivates worker (`revokeRefreshTokens` on disable).

Analytics & Page Health (`functions/analytics.js` — 4 functions):
78. `trackAnalyticsEvent` — CORS/bot/dedup-guarded public collector w/ hardened standalone matching & one-time 5-lead Hot Lead Milestone alert incl. `chatOpens`.
79. `adminGetAnalytics` — Ecosystem revenue, traffic, funnel, standing & health leaderboard for Admin.
80. `ownerGetAnalytics` — Owner traffic, leads, ROI & 0–100 Page Health checklist.
81. `workerGetAnalytics` — Employee Work Health & pre/post-claim page performance analytics.

Marketplace Per-Niche Commerce, Catalog AI & Daily Backups (`functions/index.js`, `functions/ai-bundles.js`, `functions/lifecycle.js` — 5 functions):
82. `ownerBuildCatalogWithAI` (`onCall`, Owner/Admin, 120s, 512MB, `15/hr` limit) — 3-way AI catalog importer (Price-list/Menu Photo via `vision`, POS `.csv`/`.txt`, or pasted WhatsApp text) with chunked E-E-A-T polishing returning preview-ready items.
83. `getNicheCommerceBlueprint` (`onCall`, Auth, 120s) — Loads or performs one-time permanent upgrade of `nicheFields/{nicheSlug}` (`commerceMode`, `commerceLabels`, natural checkout `bookingFormFields`, `bookingCatalogTemplate`).
84. `saveListingCommerceMode` (`onCall`, Owner/Admin) — Saves owner's explicit `commerceMode` (`order` | `booking` | `both`) override on listing/business.
85. `runDailyFirestoreBackup` (`pubsub.schedule('0 2 * * *')`, `Africa/Nairobi`, 180s) — Daily automated Firestore export to `gs://directory-engine-7a41f-firestore-backup/daily/{YYYY-MM-DD}` via Firestore REST `exportDocuments` (`Cloud Datastore Import Export Admin` + `Storage Object Admin`), logs `system/backup_status`, and fires `creation_failed` Admin notification + SMS on failure.
86. `adminRunBackupNow` (`onCall`, Admin, 180s) — Manual Firestore backup trigger & status check.

RUNTIME CONFIG & SECRETS (`functions.config()` / ENV)
- AI Keys: `deepseek.key` / `DEEPSEEK_API_KEY`, `gemini.key` / `GEMINI_API_KEY` (active now); optional `groq.key`, `openai.key`, `mistral.key`, `OPENROUTER_API_KEY`/`openrouter.key`, `ANTHROPIC_API_KEY`/`anthropic.key`; optional model overrides `DEEPSEEK_MODEL`, `GEMINI_MODEL`, `GEMINI_FAST_MODEL`
- CI/CD: `GITHUB_TOKEN` / `github.token` (triggers `stevemacharia356-lgtm/directory-engine` repository dispatch)
- Backup Bucket Override: `FIRESTORE_BACKUP_BUCKET` (defaults to `gs://directory-engine-7a41f-firestore-backup`)
- SMS: `sms.provider`, `talksasa.token`, `talksasa.sender_id` (`TALK-SASA`), `textbee.key`, `textbee.device_id`, `textbee.sim_slot`, `africastalking.*`
- Booking Security: `booking.secret` (or `BOOKING_CAPTCHA_SECRET`) for HMAC math challenge & 30-day `trackingToken`
- M-Pesa Auto-Matcher Webhook (optional): `mpesa.webhook_secret` (`MPESA_WEBHOOK_SECRET`)
- `.gitignore`: excludes `serviceAccountKey.json`, `serviceAccountImages.json`, `functions/serviceAccountImages.json`, `firebase-debug*.log`, `*.backup`.

FOLDER STRUCTURE
directory-dashboard/
├── index.html — Admin login page (PWA meta tags, manifest, icons, `js/pwa.js`)
├── dashboard.html — Main dashboard (PWA meta tags, manifest, icons, `js/pwa.js`, `window.renderView`, 2-row responsive header, 9 nav tabs + Header Notification Bell + Live Alerts Drawer + SMS Alert Settings [all 11 events incl. `hot_lead_milestone`] + #hash persistence)
├── manifest.webmanifest — KE Admin PWA web app manifest (`#1e1b4b`, `start_url: '/dashboard.html'`)
├── sw.js — Network-First Service Worker (`ke-admin-shell-v1`, offline fallback HTML, bypasses Firebase/Cloud Functions/APIs)
├── icons/ — Branded PNG app icon set (`icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png`)
├── css/styles.css — Responsive dashboard styles (desktop & horizontally scrollable mobile pill nav, overflow-x: clip, clean sub-tabs, and `.an-*` mobile/desktop Analytics & SVG Chart styles)
├── js/ — `firebase-config.js`, `auth.js`, `utils.js`, `form-engine.js`, `image-upload.js`, `directories.js`, `listings.js`, `business.js`, `publish.js`, `claims.js`, `payments.js`, `bookings.js`, `wallet.js`, `workers.js`, `analytics.js`, `pwa.js` (SW registration, calm amber offline banner, button pause, read-only snapshot & reconnect refresh)
├── functions/index.js — 27 Core functions/triggers + 2 Marketplace helpers + wires all modules (`DEFAULT_ANNUAL_PRICE_KES = 2000`, 45-day trial + 20 free welcome SMS on claims, `coordinatesSource: 'exact_pin'`, `thumbnailSource: 'uploaded'` server-side on real owner cover uploads, `GITHUB_TOKEN` env support, `callGemini` `gemini-3.5-flash-lite`/`gemini-3.8-flash`)
├── functions/hybrid-search.js — Pre-computed Hybrid Search Index (`catalogItems`, `commerceMode`, `paymentSummary`), 5-provider AI task router (`deepseek-flash` #1 across all 5 chains w/ `reasoning_effort: 'low'` on fast tasks, `gemini-3.5-flash-lite`/`gemini-3.8-flash` backup), Query Rewriter, Zero-Read Intent Gate, `answerHomepageQuery`, and `answerMarketplaceQuery` (Shopkeeper Salesperson AI)
├── functions/booking-wallet.js — 14 Booking, Visual Catalog, Direct Payments, Rules, 30-Day Tracker, Wallet, Statement & Multi-Provider SMS Cloud Functions (100% untouched)
├── functions/self-creation.js — 5 Self-Creation, Live Duplicate Detection, Bulletproof Brain Matcher (`STRICT_AUTO_MATCH_THRESHOLD = 90`), 45-day trial, 20 free SMS, `coordinates` forwarding, auto town-center GPS & branded cover banner, and `notifyOwnerFailure` alerts in `adminApproveListingSubmission`
├── functions/utils-geo.js — `resolveMapLink`, ~200 Kenya Town→County lookup, ~110 verified `KENYA_TOWN_CENTER_COORDS` + 47 county centers + unlimited `resolveKenyaTownCenterAsync` (Firestore `townCoords` cache + free OpenStreetMap Nominatim), SSRF-safe webpage fetcher
├── functions/utils-banner.js — Deterministic Branded Cover Banner generator (1400×788 WebP via `@resvg/resvg-js` + bundled `dejavu-fonts-ttf` + `sharp`, zero tofu boxes, pixel-width line wrapping w/ 84px emblem gutter, accurate pill sizing, stray punctuation cleanup)
├── functions/niche-engine.js — Conservative niche matcher, shared niche generators, `inferCommerceModeHeuristic`, `buildCommerceLabels`, `ensureNicheCommerceBlueprint`, `validateNicheArtifacts`, atomic `.create()`
├── functions/ai-bundles.js — 3-in-1 & 2-in-1 AI bundles, `extractBusinessDetails`, `buildMarketplaceCatalogFromInput` / `ownerBuildCatalogWithAI`, 6-provider extensible wrapper
├── functions/lifecycle.js — `creditWelcomeSmsIfEligible` (20 free SMS gift), `adminNotifications` + SMS (11 events incl. `hot_lead_milestone`), `ownerNotifications`, Directory Hub Opportunity detector, M-Pesa SMS auto-reconciler, `runDailyLifecycleChecks` (45-day trial Day 42 reminder + failure alert), `runDailyFirestoreBackup` (2:00 AM EAT export), `adminRunBackupNow`
├── functions/worker.js — 14 Worker App & Admin Worker Provisioning Cloud Functions (w/ auto town-center GPS & branded cover banner + `loginUrl: 'https://employee.kedirectory.co.ke'`)
├── functions/analytics.js — 4 Analytics & Page Health Cloud Functions (w/ 5-lead Hot Lead Milestone alerts incl. `chatOpens`, partial health points for `town_center` & `generated_banner`, hardened standalone matching)
├── functions/package.json — Includes `sharp ^0.35.3`, `@resvg/resvg-js`, `dejavu-fonts-ttf`
├── functions/serviceAccountImages.json — Private key for `kedirectory-images` (gitignored!)
├── firebase.json — Hosting (`*.md` ignored, `X-Robots-Tag: noindex, nofollow`, `/sw.js` + HTML/JS/CSS no-cache, `/manifest.webmanifest` content-type) + Firestore (`rules` + `indexes`) + Storage rules config
├── firestore.rules — Hardened security rules (all 25 collections explicitly ruled incl. server-only `townCoords`)
├── firestore.indexes.json — 4 Firestore Vector Indexes (`768` dims, `flat`) on `searchIndex` + 5 Composite Indexes
├── storage.rules — Admin-only write Storage rules
└── DASHBOARD-KNOWLEDGE.md — This file (V5.6)

OPERATIONAL NOTES
- Deploy timeout on flaky/IPv6 networks: run `set NODE_OPTIONS=--dns-result-order=ipv4first` before deploying.
- Functions discovery timeout: run `set FUNCTIONS_DISCOVERY_TIMEOUT=60` before `firebase deploy --only functions[:name]`.
- Firebase Functions CLI skips unchanged code hashes even after `functions:config:set`; touch a comment in target module whenever updating runtime config keys.
- Deploy rules/indexes: `firebase deploy --only firestore:rules`, `firebase deploy --only storage`, `firebase deploy --only firestore:indexes`.
- Hosting deploy: `firebase deploy --only hosting`.
- Daily Firestore Backups require private GCS bucket `directory-engine-7a41f-firestore-backup` + `Cloud Datastore Import Export Admin` & `Storage Object Admin` roles on `directory-engine-7a41f@appspot.gserviceaccount.com`.

CONTACT
WhatsApp: 0741 986 556
Email: stevemacharia356@gmail.com