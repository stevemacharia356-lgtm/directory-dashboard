# KNOWLEDGE.md — KEDIRECTORY DASHBOARD V3.0 (COMPLETE)

## PROJECT OVERVIEW
Vanilla JS mobile-friendly dashboard for managing directory listings and business pages. Connects to same Firestore and Storage as the engine. Deployed to admin-dashboard-dc821.web.app. Public site at kedirectory.co.ke.

## STACK
Vanilla HTML/CSS/JS + Firebase SDK (Auth, Firestore, Storage, Functions) + Firebase Hosting

## URL
admin-dashboard-dc821.web.app

## TABS
1. Directories — Manage directory pages (create, edit, publish, delete)
2. Business Pages — Manage standalone business pages (create, edit, publish, delete)
3. Claims — Review and approve business owner claims (NEW)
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
- **Mechanism:** `functions/index.js` includes `callDeepSeek()` and `callGemini()` helpers.
- **Timeouts:** All AI functions now use `.runWith({ timeoutSeconds: 120 })` to prevent 60s cutoffs.

## 🧠 SEMANTIC INDEX & PURE AI SEARCH (V2.7)
- **The Brain:** `rebuildSemanticIndex` builds a JSON file containing category, location, URL, price, amenities, AND sample phone numbers. Saved to `system/semantic_index`.
- **Pure AI Reasoning:** The Homepage chatbot sends the ENTIRE JSON index to DeepSeek.
- **Conversation Memory:** The ChatWidget sends the last 5 messages (`chatHistory`) to the backend, allowing the AI to understand context.
- **Clickable Links:** The AI is strictly prompted to output HTML `<a>` tags for phone numbers (`tel:`), WhatsApp (`wa.me`), and business pages.

## 🔒 SECURITY & OWNER PREPARATION (V3.0 - NEW)
To prepare for the Business Owner Dashboard, strict security rules have been deployed:
- **Firestore Rules:** Master Admin (`heFanMcMYmez1ygwy1wDsga7OEv1`) has full write access. Public has read access. Authenticated users (future owners) can ONLY update the `listings` array, and cannot modify core directory fields.
- **Storage Rules:** Public can read images. Admin can write anywhere. Future owners can only write to `owners/{uid}/`.
- **Cloud Function Guards:** All AI functions (`generateBusinessSummary`, `generateBlog`, etc.) now include an `ownerUid` check. Owners can only generate content for their own listings. Admin bypasses this check.
- **Schema Prep:** All existing listings now have `ownerUid: null` and `coOwnerUids: []` by default, ready for claiming.
- **The Claim Workflow:** 
  - Unclaimed Listings: `ownerUid: null`, `verified: false`. Public engine shows "Claim this business" button.
  - Claimed Listings: `ownerUid: <UID>`, `verified: true`. Public engine shows blue checkmark and unlocks actions for **14 days**.
  - After 14 days: Actions (Call, WhatsApp, Map, Photos) lock again unless the owner pays.

## AI ASSISTANT (V2.7 - CONVERSATIONAL + PREMIUM SLOTS)
- **Cloud Function:** `askDirectoryAssistant`.
- **Listing Mode:** Reads ONLY the specific listing's data. Uses DeepSeek to format clickable phone/WhatsApp buttons.
- **Directory Mode:** Reads ALL listings in the directory. Uses DeepSeek to compare prices/amenities.
- **Homepage Mode:** Reads the `semantic_index` JSON to match category/location.
- **THE DIRECTOR RULE (Monetization Ready):** If a user asks for "contacts":
  - If 1-3 listings exist, it lists them all.
  - If 4+ listings exist, it lists ONLY the FIRST 3 (Premium slots) and adds a clickable link to "View Full Directory".

## CLOUD FUNCTIONS (13 TOTAL)
1. processImage — Converts images to WebP.
2. triggerPublish — GitHub repository_dispatch proxy.
3. rebuildSemanticIndex — Builds the JSON "Brain" file.
4. getNicheFields — AI generates clean fields.
5. generateLocationDescription — Generates max 100 words.
6. generateBusinessSummary — Generates summaries with EEAT rules.
7. generateBlog — Generates blogs with niche tone rules.
8. askDirectoryAssistant — Conversational RAG assistant.
9. generateNicheLayout — Generates `directoryCard` and `listingPage` JSON.
10. generateFAQs — Generates exactly 3 Q&As.
11. generatePhotoAltText — AI Vision. Generates ≤15-word alt text.
12. migrateAddOwnerFields — One-time migration to add `ownerUid` to listings.
13. generateDynamicDirectoryImage — Generates unique AI hero images for owner-created directories.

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