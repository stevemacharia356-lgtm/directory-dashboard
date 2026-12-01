# KNOWLEDGE.md — KEDIRECTORY DASHBOARD V3.1 (COMPLETE)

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

## 🔒 SECURITY & OWNER PREPARATION (V3.1 - COMPLETE)
- **Custom Admin Claims:** To bypass Firebase token propagation delays, the Admin is identified via a secure custom claim (`admin: true`) set on the Auth token. This avoids hardcoded UID limits.
- **Firestore Rules:** Owners can only update their own listing's `listings` array. Only Admins can create/delete directories. The `claims` collection is strictly locked down.
- **Cloud Functions (Claims):** 
  - `adminGetClaims` (Admin only): Safely fetches pending claims from the server.
  - `adminApproveClaim` (Admin only): Safely assigns the `ownerUid` to a listing and approves the claim.
  - `setAdminClaim` (One-time): Sets the custom admin claim for your account.
- **Schema Prep:** All listings have `ownerUid: null` and `coOwnerUids: []` by default. 
- **The Claim Workflow:** Unclaimed listings (`ownerUid: null`) show a Claim button on the public site. Once approved via the Admin Dashboard, the listing is linked to the owner and shows a blue checkmark.

## AI ASSISTANT (V2.7 - CONVERSATIONAL + PREMIUM SLOTS)
- **Cloud Function:** `askDirectoryAssistant`.
- **Listing Mode:** Reads ONLY the specific listing's data. Uses DeepSeek to format clickable phone/WhatsApp buttons.
- **Directory Mode:** Reads ALL listings in the directory. Uses DeepSeek to compare prices/amenities.
- **Homepage Mode:** Reads the `semantic_index` JSON to match category/location.
- **THE DIRECTOR RULE (Monetization Ready):** If a user asks for "contacts":
  - If 1-3 listings exist, it lists them all.
  - If 4+ listings exist, it lists ONLY the FIRST 3 (Premium slots) and adds a clickable link to "View Full Directory".

## CLOUD FUNCTIONS (16 TOTAL)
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
14. adminGetClaims — Securely fetches pending claims.
15. adminApproveClaim — Securely approves claims.
16. setAdminClaim — Sets the custom admin claim.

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