# Security Summary

**Reviewed Files**: 22  
**Issues Resolved**: 6

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Cross-User Account Modification | `firestore.rules` | 698–727 | Any signed-in user could overwrite another user's `xp`, `level`, `modPoints`, `coins`, `dailyStats`, or wipe `purchasedItems`. | High | Fixed | Restricted cross-user updates strictly to ±1 `likesReceived`/`dislikesReceived` changes (never below 0) and single-item additions to `purchasedItems` (preserving existing items for gifting). |
| Arbitrary Arena Feed Overwrite | `firestore.rules` | 812–826 | Any signed-in user could overwrite `authorId`, `title`, `stake`, or `roomCode` on another member's arena feed post. | Medium | Fixed | Restricted `arenaFeed` create fields and limited non-moderator updates strictly to non-negative `votesA`, `votesB`, and `likes` while locking `authorId`. |
| Support Ticket Identity Binding | `firestore.rules` | 786–795 | Signed-in or guest ticket submissions did not bind `userId` to the authenticated caller or enforce initial `'pending'` status. | Medium | Fixed | Enforced `status == 'pending'` on creation and bound `userId` to `request.auth.uid` for signed-in callers or `'guest_user'` when signed out. |
| Unused High-Privilege Helper | `src/services/listService.ts` | 964 | An unused helper (`boostUserToMaxLevel`) existed in client code to grant max level, XP, coins, and mod points. | Low | Fixed | Removed the unused helper from client source. |
| Unthrottled Edge AI Chat Endpoint | `src/workerEntry.ts` | 847–863 | The Cloudflare Worker AI chat handler forwarded prompts to Gemini without per-IP request rate limiting. | Medium | Fixed | Added a sliding-window per-IP rate limiter (20 requests per minute with `429` + `Retry-After`) matching the Express backend. |
| Edge Outbound URL Filtering & Headers | `src/workerEntry.ts` | 152, 786–819 | Outbound URL checks on the Worker edge needed coverage for `0.0.0.0/8`, `127.0.0.0/8`, CGNAT `100.64.0.0/10`, mapped IPv6, and embedded URL credentials, and static HTML pages lacked defensive headers. | Medium | Fixed | Blocked private/reserved/credentialed addresses and single-label hosts, and added `X-Content-Type-Options`, `Referrer-Policy`, and `X-Frame-Options` headers on legal/info HTML responses. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Authentication & Admin Access | `src/workerEntry.ts`, `src/api/adminAuth.ts`, `firestore.rules` | Firebase Auth RS256 ID tokens are verified against Google JWKS certificates / `firebase-admin`, and privileged actions require verified owner/admin/moderator role checks. |
| Secrets & API Keys | `src/api/gemini.ts`, `src/workerEntry.ts`, `.env.example` | Private Gemini and service account keys live exclusively in server/worker environment variables (`process.env` / Cloudflare Worker secrets), never in client bundles. |
| Express API Throttling & Input Checks | `src/serverApp.ts`, `src/api/helpers/urlSafety.ts` | Express enforces tiered per-IP sliding-window rate limits (`strict`: 20 req/min, `heavy`: 60 req/min, `general`: 240 req/min with `Retry-After`), CORS controls, outbound redirect validation against internal networks, and filename sanitization. |
| Cross-Source ID Mapping & Backup | `src/services/idMappingService.ts`, `src/services/backupService.ts` | Links AniList/MAL/MangaDex IDs and Arabic source slugs in RAM + IndexedDB + `localStorage` snapshot with one-click JSON export/restore. |
| Client Rendering | `src/` | React JSX escapes user text by default with no raw HTML script injection sinks. |

---

## PoC Verification

### 1. Cross-User Wallet, XP, and Inventory Tampering
| Field | Value |
|---|---|
| Issue Type | Missing Ownership & Field-Delta Constraint in Security Rules |
| Impact | High |
| Affected File | `firestore.rules:698-727` |
| Test Scenario | Authenticated User B sends a Firestore `updateDoc` targeting `users/<User_A_UID>` with `{ coins: 999999, xp: 999999, modPoints: 500 }` or replaces `purchasedItems` with `[]`. |

#### How It Was Fixed
Split the cross-user exception into narrow per-field rules allowing only ±1 changes on `likesReceived`/`dislikesReceived` (minimum `0`) and monotonic 1-item `arrayUnion` additions on `purchasedItems` for legitimate store gifting.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | User B submits `{ coins: 999999 }` on `users/UserA`. `isOwner(UserA)` evaluates to `false`. | Falls through to cross-user clauses. |
| 2 | Each cross-user clause checks `incoming().diff(existing()).affectedKeys().hasOnly(...)` against `['likesReceived']`, `['dislikesReceived']`, and `['purchasedItems']`. | None match `coins`, `xp`, `level`, `modPoints`, or `dailyStats`. |
| 3 | User B attempts to wipe User A's `purchasedItems` to `[]`. Clause checks `incoming().purchasedItems.hasAll(existing().purchasedItems)`. | Rejected unless User A's prior items are preserved and at most 1 item is added. |

---

### 2. Arbitrary Arena Feed Post Modification
| Field | Value |
|---|---|
| Issue Type | Missing Field & Author Constraint on Document Update |
| Impact | Medium |
| Affected File | `firestore.rules:812-826` |
| Test Scenario | Non-moderator User B sends `updateDoc` on `arenaFeed/<postId>` modifying `{ title: "hijacked", authorId: UserB }`. |

#### How It Was Fixed
Locked `authorId` to `existing().authorId` and restricted non-moderator updates exclusively to non-negative `votesA`, `votesB`, and `likes` counters.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request enters `match /arenaFeed/{postId}` `allow update`. | `isModeratorAuth()` returns `false`. |
| 2 | Rule checks `incoming().authorId == existing().authorId` and `affectedKeys().hasOnly(['votesA', 'votesB', 'likes'])`. | Blocked by Firestore Rules before any data is written. |

---

### 3. Unthrottled Worker AI Endpoint & Reserved Host Requests
| Field | Value |
|---|---|
| Issue Type | Missing Request Rate Limit & Incomplete Internal Host Filtering |
| Impact | Medium |
| Affected File | `src/workerEntry.ts:786-863` |
| Test Scenario | Burst of 25 `POST /api/ai/chat` calls within 60 seconds from one IP, or passing `http://100.64.0.1/status` or `http://user:pass@127.0.0.1/` to `parseSafeHttpUrl`. |

#### How It Was Fixed
Added an in-memory per-IP sliding-window limiter (`checkEdgeAiRateLimit`) returning HTTP `429` above 20 requests/minute, and extended `parseSafeHttpUrl` / `isDisallowedPrivateHost` to reject embedded credentials, CGNAT `100.64.0.0/10`, `0.0.0.0/8`, `127.0.0.0/8`, mapped IPv6, and single-label hosts.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | 21st `POST /api/ai/chat` call hits `handleEdgeAiChat` -> `checkEdgeAiRateLimit(request)`. | `entry.count >= 20` triggers `allowed: false`; returns HTTP `429` with `Retry-After` before `GEMINI_API_KEY` is used. |
| 2 | `parseSafeHttpUrl("http://100.64.0.1/status")` extracts `hostname = "100.64.0.1"`. | `match100` matches second octet `64` (`64..127`) -> `isDisallowedPrivateHost` returns `true` -> returns `null`. |
