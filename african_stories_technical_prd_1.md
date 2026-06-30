# African Stories — Technical & Architecture PRD

**Version:** 0.1 (Draft for review)
**Status:** Pre-build — supersedes the v1.0 product brief on architecture and monetization mechanics
**Owner:** Founder / Engineering
**Last updated:** June 2026

---

## 0. How to read this document

This is the engineering counterpart to the product brief. The product brief said *what* African Stories is; this says *how it is built and why each structural decision was made*. Where this document and the original PRD disagree (notably: per-chapter card payments, "review every chapter manually," and a six-microservice topology), this document wins, and the rationale is stated inline.

Functional requirements are tagged `FR-<area>-<n>` for traceability. Non-functional requirements are tagged `NFR-<n>`. Open decisions that need a human call before or during build are tagged `[DECISION]`.

### 0.1 Foundational assumptions (change these deliberately, not by accident)

| # | Assumption | Why | How to change it |
|---|------------|-----|------------------|
| A1 | **Azure-native** cloud | Matches the team's existing Azure depth; keeps one IaC/identity/SIEM toolchain | Architecture is cloud-portable; swap managed-service names in §6.4 |
| A2 | **Python / FastAPI** backend, **PostgreSQL** primary store | Team familiarity; Postgres covers relational + full-text + vector (pgvector) for MVP | Backend language is isolated behind the API contract (§10) |
| A3 | **Web-first PWA**, native apps deferred to Phase 3 | Lowest cost to first users; PWA gives offline reading without app-store friction | Native clients reuse the same API |
| A4 | **Nigeria-first, diaspora-second** rollout | Largest initial supply of writers; diaspora is the highest-ARPU paying segment | Multi-currency design is built in from v1 (§9) |
| A5 | **Prepaid wallet ("Coins")**, never per-chapter card checkout | Card-per-chapter is fatal on fees and UX (see §9.1) | N/A — this is load-bearing |

---

## 1. Product thesis and the one hard truth

African Stories is a two-sided reading-and-publishing marketplace: African writers and poets on the supply side, readers (on-continent and diaspora) on the demand side, with a prepaid-wallet monetization layer and a 60/40-style revenue split.

The hard truth that shapes every technical priority: **the binding constraint is not features, it is paying-reader volume and ARPU.** Nigeria's pioneer platform, OkadaBooks, had 400k+ readers and 8,000+ writers, took a *gentler* 30% cut than this platform proposes, and still shut down in 2023 citing macro conditions and a thin reading culture. The lesson for engineering: every system that touches a reader (onboarding, payment, reading, notifications) must minimize friction obsessively, because we are fighting for a scarce behavior, not assuming it. "Make it trivially easy to start reading and trivially easy to pay" is a non-functional requirement, not a nicety.

### 1.1 Goals

- A reading experience that works on cheap Android phones and unreliable data — including **offline** (FR-READ-*).
- A payment layer that a Nigerian reader actually trusts and a creator actually gets paid through, with a **provably correct money ledger** (§9).
- A content pipeline where a serialized writer can publish a chapter and have it live in minutes, not days, via **automated moderation** with human escalation (§11).
- Headline metrics that predict survival: **monthly paying readers** and **ARPU** (§3.3).

### 1.2 Non-goals (Phase 1)

Audio; native mobile apps; translation; recommendation ML beyond heuristics; ads; print/POD; creator contests. All deferred (§13).

---

## 2. Personas and roles

A single account holds additive **capabilities**, not separate accounts. Everyone begins as a Reader; Writer and Poet capabilities are self-activated; Moderator and Admin are granted.

| Role/Capability | Granted how | Core rights |
|---|---|---|
| Reader | Default on signup | Read, buy Coins, unlock chapters, subscribe, follow, comment, like, library |
| Writer | Self-activate (KYC required before first payout) | Create works, publish chapters, set prices, view analytics, withdraw earnings |
| Poet | Self-activate (KYC required before first payout) | Publish poems, collections, subscriber tiers, sell single poems, analytics, withdraw |
| Moderator | Admin-granted | Review moderation queue, action reports, remove content, no payment rights |
| Admin | Admin-granted | All of the above + user suspension, payout approval, taxonomy, platform config |

**FR-ROLE-01** A user may hold Reader + Writer + Poet simultaneously on one identity.
**FR-ROLE-02** Writer/Poet activation is instant for *publishing*, but **withdrawal of earnings is gated on KYC** (BVN/NIN verification — §9.5, §12).
**FR-ROLE-03** Role grants and revocations are written to the immutable audit log (§12.3).

---

## 3. Scope and success metrics

### 3.1 Phase 1 MVP scope (build this)

Accounts & auth; reader discovery/search; library & reading (incl. offline); follows/comments/likes; notifications; writer publishing (works → chapters, drafts, locked-chapter pricing); poet publishing (poems, collections, subscriptions, single-poem sales); **Coins wallet** (top-up, spend, ledger); chapter unlock & subscription billing; **moderation pipeline** (auto + human); creator earnings dashboard & payouts; admin + moderation console.

### 3.2 Explicitly out of MVP

See §1.2. Plus: in-app messaging, gifting/tipping, referral program (Phase 2 candidates).

### 3.3 Success metrics (the dashboard that matters)

| Tier | Metric | Why it's here |
|---|---|---|
| **Headline** | Monthly paying readers; ARPU (₦/paying reader/mo) | These two predict survival (see economics model) |
| **Headline** | Break-even paying-reader count vs current run-rate | Single viability number for the whole business |
| Supply | Active writers/poets (published in last 30d); chapters published/wk | Marketplace liquidity |
| Engagement | D1/D7/D30 reader retention; chapters read/reader/wk; continue-reading rate | Whether the reading habit is forming |
| Funnel | Signup→first-read; first-read→first-top-up; top-up→repeat-top-up | Where readers fall out of monetization |
| Trust | Moderation auto-approve rate; median time-to-publish; payout success rate; dispute/chargeback rate | Health of the two operational pipelines |

Vanity counts from the brief (total registered readers, total stories) are retained but demoted to a secondary panel.

---

## 4. Architecture principles

1. **Modular monolith first, services later.** The original brief's six microservices are premature for a pre-PMF team — they multiply ops, networking, and failure modes while we have no scale to justify them. We build one deployable backend with hard internal module boundaries (Accounts, Content, Reading, Social, Payments, Moderation, Notifications, Analytics) and clean interfaces, so any module can be extracted into its own service once a real scaling or team-boundary reason appears. `[DECISION]` confirm before build.
2. **The money ledger is the source of truth and is sacred.** Append-only, double-entry, idempotent, reconciled (§9).
3. **Friction is the enemy.** Every reader-facing path is measured in taps and milliseconds and on a budget for both.
4. **Offline-tolerant by default.** Assume the network drops mid-chapter.
5. **Automate moderation; reserve humans for judgment.** (§11)
6. **Portable, but not abstractly so.** Use managed Azure services directly; isolate only the two things we genuinely expect to swap — the payment processor and the LLM provider — behind internal interfaces.
7. **Multi-currency and multi-rail from day one in the data model**, even if only NGN + Paystack ship in v1.

---

## 5. Logical architecture

### 5.1 Component view

```mermaid
flowchart TB
  subgraph Clients
    PWA[React PWA<br/>web + offline reader]
    NAT[Native apps<br/>Phase 3]
  end

  subgraph Edge
    AFD[Azure Front Door + WAF<br/>TLS, caching, rate limit]
  end

  subgraph App[Backend — modular monolith on Azure Container Apps]
    API[FastAPI API gateway / BFF]
    ACC[Accounts & Auth]
    CON[Content & Catalog]
    RDX[Reading & Library]
    SOC[Social graph]
    PAY[Payments & Wallet Ledger]
    MOD[Moderation pipeline]
    NOT[Notifications]
    ANA[Analytics & Earnings]
  end

  subgraph Async[Async / background]
    Q[Azure Service Bus<br/>queues + topics]
    WRK[Workers / jobs]
  end

  subgraph Data
    PG[(PostgreSQL<br/>+ pgvector)]
    RDS[(Azure Cache for Redis)]
    BLOB[(Blob Storage<br/>chapter bodies, media)]
    SRCH[(Search:<br/>Postgres FTS → Azure AI Search)]
  end

  subgraph External
    PSP[Payment processor<br/>Paystack → +Flutterwave]
    LLM[LLM / Content Safety<br/>moderation + similarity]
    PUSH[Push/email/SMS providers]
  end

  PWA --> AFD --> API
  NAT --> AFD
  API --> ACC & CON & RDX & SOC & PAY & MOD & NOT & ANA
  PAY <--> PSP
  MOD <--> LLM
  CON --> Q --> WRK --> MOD
  NOT --> PUSH
  ACC & CON & RDX & SOC & PAY & MOD & ANA --> PG
  RDX & SOC & ANA --> RDS
  CON --> BLOB
  CON --> SRCH
  WRK --> PG & BLOB & SRCH
```

### 5.2 Why these stores

- **PostgreSQL (Flexible Server)** is the relational core *and* covers MVP full-text search and vector similarity (pgvector) for plagiarism/recsys, avoiding a second datastore until scale demands Azure AI Search.
- **Blob Storage** holds chapter/poem bodies and media; the DB holds metadata + pointers. Keeps the DB lean and content cacheable at the edge.
- **Redis** for sessions, feed/timeline caching, rate limiting, and the hot "continue reading" / unlock-status lookups.
- **Service Bus** decouples publish→moderation, payout batching, and notification fan-out from the request path.

---

## 6. Technology stack and deployment

### 6.1 Stack

| Layer | Choice | Notes |
|---|---|---|
| Web client | React (Vite) PWA + service worker | Offline reading, installable, data-saver mode |
| Mobile (P3) | React Native | Reuses API |
| Backend | Python 3.12 + FastAPI | Async; Pydantic contracts |
| Workers | Same codebase, queue-triggered | Moderation, payouts, notifications, reconciliation |
| DB | Azure Database for PostgreSQL Flexible Server | + pgvector, + logical backups |
| Cache | Azure Cache for Redis | |
| Object store | Azure Blob Storage | Lifecycle tiers for old media |
| Messaging | Azure Service Bus | Queues + topics |
| Search | Postgres FTS (MVP) → Azure AI Search | |
| Identity | Microsoft Entra External ID (CIAM) | Social + email OTP; see §7 + cost caveat |
| Secrets | Azure Key Vault | |
| IaC | Bicep | One pipeline, multi-env |
| CI/CD | GitHub Actions | Build, test, scan, deploy |
| Observability | Azure Monitor + App Insights + OpenTelemetry; Microsoft Sentinel (SIEM) | |
| CDN/WAF | Azure Front Door (Premium) | |

### 6.2 Compute topology

Azure Container Apps (Consumption + minimum-replica for the API) running two app types from one image: the **API** (HTTP) and the **worker** (queue-triggered, scale-to-zero). This keeps idle cost near the floor — essential given the thin margins the economics model shows.

### 6.3 Environments

`dev` → `staging` → `prod`, each a Bicep-provisioned resource group. Prod single-region at launch (closest low-latency Azure region serving West Africa; `[DECISION]` confirm region and CDN PoP coverage for Lagos). Multi-region is a Phase 3 reliability item, not an MVP cost.

### 6.4 Indicative MVP infra cost

Designed to sit in the low hundreds of USD/month at launch (Container Apps consumption, burstable Postgres, Front Door, Service Bus basic, Redis basic). Entra External ID and any LLM moderation calls are the two variable costs that scale with users/content and must be watched (§7.2, §11.5). Tie the running infra figure to the break-even metric in §3.3.

---

## 7. Identity & access (Accounts module)

### 7.1 Authentication

Entra External ID (CIAM) with email + OTP and Google social login (lowest signup friction for the market). OIDC Authorization Code + PKCE from the PWA; the backend validates tokens and issues its own short-lived session/access semantics for API calls.

- **FR-ACC-01** Sign up with email (OTP) or Google.
- **FR-ACC-02** Secure login; password reset / passwordless OTP.
- **FR-ACC-03** Every new account is a Reader (§2).
- **FR-ACC-04** Self-service Writer/Poet activation (publishing enabled immediately; payout gated on KYC).
- **FR-ACC-05** Session revocation and device list.

### 7.2 `[DECISION]` Cost caveat on Entra External ID

CIAM is MAU-priced. For a mass-consumer African app aiming at large free-reader counts, monitor the MAU bill closely; if it outpaces revenue, the fallback is a leaner auth (self-managed OIDC, or Supabase/Auth0 tier). Auth is isolated behind the Accounts module so this is swappable without touching other modules.

### 7.3 Authorization

Capability-based RBAC enforced at the API boundary and re-checked in each module. Resource ownership checks on every write (a writer can only edit their own works). Admin/Moderator actions require elevated scope and are audited.

---

## 8. Content domain

### 8.1 Core entities (simplified)

| Entity | Key fields | Notes |
|---|---|---|
| `work` | id, author_id, type(novel/collection), title, synopsis, cover_blob, category_ids, status, lang, created_at | A novel or a poetry collection |
| `chapter` | id, work_id, index, title, body_blob, word_count, is_locked, price_coins, status, published_at, version | Body in Blob; metadata in DB |
| `poem` | id, author_id, collection_id?, title, body_blob, access(free/subscriber/paid), price_coins, status | Standalone or in a collection |
| `category` | id, parent_id, name, slug | Hierarchical taxonomy (African settings/genres) |
| `content_version` | id, content_ref, body_snapshot, editor_id, created_at | Edit history for drafts/published |
| `moderation_case` | id, content_ref, state, signals(json), assignee?, decided_by?, reason | §11 |

### 8.2 Requirements

- **FR-CON-01** Writers create works and add ordered chapters; drafts are private and freely editable.
- **FR-CON-02** Publishing a chapter/poem **enqueues a moderation case**; content becomes public only on approval (§11).
- **FR-CON-03** Per-chapter lock + price (in Coins); first N chapters free is a configurable hook.
- **FR-CON-04** Poems: free, subscriber-only, or single-purchase.
- **FR-CON-05** Collections group poems; subscription grants access to a poet's subscriber-tier content.
- **FR-CON-06** Edits to *published* content create a new version and re-enter moderation if the change exceeds a configurable threshold.
- **FR-CON-07** Categories are admin-managed and hierarchical; content can carry multiple categories and an explicit "African setting" tag set.

---

## 9. Payments, wallet, and the money ledger

This is the highest-risk subsystem and the one with the most novel design. It encodes the decisions from the economics analysis.

### 9.1 Why a prepaid wallet ("Coins"), restated as a requirement

**NFR-PAY-architecture:** readers **never** pay per chapter at a card/processor. They buy **Coins** (platform currency) in top-ups, and spend Coins against locked chapters/poems from an in-app balance.

Rationale (load-bearing):
- **Diaspora flat-fee trap.** International cards cost 3.9% + ₦100 with no waiver and no cap. A ₦200 chapter on a foreign card is >50% fees. A ₦10,000 top-up is ~4.9%. The wallet is the *only* way diaspora monetizes — and diaspora is the highest-ARPU segment.
- **Method reality.** Bank transfer is the trusted rail in Nigeria; card-on-file/recurring is unreliable. One payment touch per top-up beats one per chapter.
- **UX friction** = direct enemy of the scarce reading behavior (§1).

### 9.2 The double-entry ledger (source of truth)

All value movement is recorded as **balanced journal entries** in an **append-only** ledger. No row is ever mutated; corrections are reversing entries. Every money operation carries an **idempotency key**.

Account types (internal ledger accounts, not bank accounts):

| Account | Nature | Meaning |
|---|---|---|
| `reader_wallet:{user}` | Liability | Coins we owe a reader |
| `creator_payable:{user}` | Liability | Earnings we owe a creator |
| `platform_revenue` | Income | Platform's share |
| `processor_clearing` | Asset | Funds in transit at the PSP |
| `processing_fees` | Expense | PSP fees + VAT |
| `tax_payable` | Liability | VAT/WHT to remit |

**Canonical flows** (debits = credits in every transaction):

*Top-up of ₦T (net of fee F to Coins C):*
```
Dr processor_clearing   T
   Cr reader_wallet      C
   Cr processing_fees    F     (incl. 7.5% VAT)
```

*Chapter unlock for price P Coins (split S to creator):*
```
Dr reader_wallet        P
   Cr creator_payable    P*S
   Cr platform_revenue   P*(1-S)
```

*Payout of E to creator (transfer fee Ftr, stamp duty D where applicable):*
```
Dr creator_payable      E
   Cr processor_clearing E
Dr processing_fees      Ftr + D
   Cr processor_clearing Ftr + D
```

### 9.3 Split policy (the decision the brief left vague)

**`[DECISION]` Stated explicitly:** creators receive their share of the **cover price (gross)**; the **platform absorbs processing fees out of its own share.** Pitch to writers becomes "you keep 60% of the price, full stop."

**Launch ramp (recommended):** start at **70/30 or 80/20 in favour of creators** to win the first supply cohort, then step to 60/40 once there's audience to justify it. The split is a config value with an effective-dated history table, not a hard-coded constant.

- **FR-PAY-01** Buy Coins via Paystack (card, bank transfer; USSD later).
- **FR-PAY-02** Spend Coins to unlock chapters / buy poems; balance never goes negative (atomic check-and-debit).
- **FR-PAY-03** Poet subscriptions: recurring Coin debit on renewal; grace + dunning on failure.
- **FR-PAY-04** Idempotent top-up confirmation via PSP **webhook** (never trust the client redirect alone).
- **FR-PAY-05** Creator earnings accrue to `creator_payable` in real time on each unlock/purchase.
- **FR-PAY-06** Payouts are **batched** (monthly or on-threshold, min ₦5,000) to amortize transfer fees and the ₦50 stamp duty on transfers ≥₦10,000.
- **FR-PAY-07** Daily **reconciliation** job compares ledger `processor_clearing` to PSP settlement reports; discrepancies alert and block payouts until resolved.

### 9.4 Processor abstraction

A `PaymentProvider` interface (`initiate_topup`, `verify_webhook`, `create_transfer_recipient`, `payout`, `fetch_settlements`). Paystack adapter ships first; Flutterwave/USSD adapters slot in without touching the ledger.

### 9.5 KYC & payouts

Before a creator's **first withdrawal**, verify identity (BVN/NIN via the PSP's verification API) and bank account. AML screening on payout recipients. No KYC is required merely to publish — only to take money out — keeping supply friction low.

### 9.6 `[DECISION]` Regulatory — holding stored value

Coin balances are stored value, which edges toward CBN-regulated wallet/PSP territory. **Engineering posture for v1:** keep the **PSP as merchant of record**, keep customer funds reconcilable and segregated, and treat Coins as a prepaid balance against content — *with legal counsel sign-off before launch.* A licensed-wallet build or a licensed partner is a later, deliberate step, not an MVP assumption. Flag prominently to founders/counsel.

---

## 10. API conventions

REST/JSON under `/v1`. OAuth2 bearer tokens. Cursor-based pagination. `Idempotency-Key` header **required** on all money-mutating endpoints. Errors as `application/problem+json`. Webhooks are signature-verified and replay-protected. Representative surface:

| Method | Path | Purpose |
|---|---|---|
| POST | `/v1/auth/*` | Signup, OTP, refresh |
| GET | `/v1/works`, `/v1/works/{id}`, `/v1/works/{id}/chapters` | Catalog |
| GET | `/v1/chapters/{id}/content` | Returns body only if unlocked/free; else 402 + price |
| POST | `/v1/wallet/topups` | Initiate top-up → PSP redirect/intent |
| POST | `/v1/wallet/unlocks` | Spend Coins to unlock (idempotent) |
| POST | `/v1/subscriptions` | Subscribe to a poet |
| GET | `/v1/me/library`, `/v1/me/wallet`, `/v1/me/earnings` | Reader/creator state |
| POST | `/v1/works`, `/v1/chapters`, `/v1/chapters/{id}/publish` | Authoring |
| POST | `/v1/payouts` | Request withdrawal (KYC-gated) |
| GET | `/v1/admin/moderation/queue`, POST `/v1/admin/moderation/{id}/decision` | Moderation console |
| POST | `/v1/webhooks/psp` | PSP callbacks (signed) |

---

## 11. Moderation pipeline (replaces "review every chapter manually")

The brief's "all content reviewed before publication" by humans does not scale and breaks the serialized-writer experience. We invert it: **automate the common case, escalate the uncertain.**

### 11.1 Flow

```mermaid
flowchart LR
  PUB[Chapter/Poem<br/>published] --> Q[(Service Bus)]
  Q --> PRE[1. Pre-checks<br/>format, spam, length]
  PRE --> PLAG[2. Plagiarism<br/>embedding similarity<br/>pgvector + web check]
  PLAG --> SAFE[3. Harmful-content<br/>Azure AI Content Safety<br/>+ fine-tuned classifier]
  SAFE --> AIGC[4. AI-generated<br/>signal best-effort]
  AIGC --> SCORE{Confidence}
  SCORE -- clean/high --> AUTO[Auto-approve<br/>publish live]
  SCORE -- uncertain --> HUMAN[Human queue<br/>moderator decision]
  SCORE -- clear violation --> REJECT[Reject + reason<br/>appealable]
  HUMAN --> AUTO
  HUMAN --> REJECT
```

### 11.2 Requirements

- **FR-MOD-01** Publishing enqueues an async moderation case; writer sees status (Pending → Live / Needs review / Rejected).
- **FR-MOD-02** High-confidence-clean content auto-publishes within minutes (target median time-to-publish ≤ 10 min).
- **FR-MOD-03** Plagiarism check uses vector similarity against the platform corpus + an external web-similarity check; near-duplicates route to humans.
- **FR-MOD-04** Harmful-content classification covers the brief's categories (harmful, copyright, community-guideline) plus child-safety with the strictest threshold.
- **FR-MOD-05** Rejections are reasoned and **appealable**; appeals go to a human.
- **FR-MOD-06** Reader-reported content re-enters the pipeline.
- **FR-MOD-07** All moderation decisions (auto and human) are logged immutably with the signals that drove them.

### 11.3 Build-vs-buy and your edge

`[DECISION]` Use Azure AI Content Safety + an LLM for first-pass triage at launch (fastest path), and—given the team's SFT/fine-tuning capability—**fine-tune a small in-house classifier** for harmful-content and plagiarism-triage as volume grows, to cut per-item LLM cost (§11.5) and tune to African-language/context nuances the off-the-shelf models miss.

### 11.4 AI-generated content policy

Detection is best-effort and never the sole basis for rejection. Policy (free or restricted) is a product decision; the *signal* is captured regardless. `[DECISION]` set policy.

### 11.5 Cost control

LLM moderation cost scales with submissions — a real variable expense against thin margins. Mitigations: cheap deterministic pre-filters first; embeddings cached; in-house classifier for the bulk; reserve full LLM calls for the uncertain band.

---

## 12. Cross-cutting: security, compliance, observability

### 12.1 Security

OWASP ASVS baseline. TLS everywhere; Front Door WAF; per-user and per-IP rate limiting; input validation via Pydantic; secrets only in Key Vault; least-privilege managed identities; encryption at rest (platform-managed keys, customer-managed `[DECISION]`); signed, replay-protected webhooks; row-level ownership checks. Money and admin endpoints get stricter rate limits and step-up checks.

### 12.2 Compliance

| Area | Requirement |
|---|---|
| **NDPA 2023 (Nigeria Data Protection Act)** | Lawful basis + consent capture; data-subject rights (access, deletion, portability); appoint/contract a DPO; data-processing register; breach process |
| **CBN / stored value** | §9.6 — PSP as merchant of record for v1; counsel sign-off; segregated, reconcilable funds |
| **KYC/AML** | BVN/NIN + bank verification before payout; recipient screening |
| **Tax** | 7.5% VAT on the platform fee; assess WHT on creator payments; remit and report |
| **Child safety** | Strictest moderation threshold; clear reporting; zero tolerance |
| **Copyright/DMCA-equivalent** | Takedown + counter-notice workflow; repeat-infringer policy |

### 12.3 Observability & audit

Structured logs, OpenTelemetry traces, RED/USE metrics to Azure Monitor/App Insights; Sentinel as SIEM. **Two immutable audit logs are mandatory:** the money ledger (§9.2) and the moderation/admin-action log (§11.7, §2). Dashboards for the §3.3 headline metrics on day one.

### 12.4 Non-functional targets (MVP)

| ID | Target |
|---|---|
| NFR-1 | Availability ≥ 99.5% (MVP); ≥ 99.9% by Phase 3 |
| NFR-2 | API p95 < 300 ms (cached reads), < 800 ms (writes) |
| NFR-3 | Reader content open p95 < 1.5 s on a 3G profile |
| NFR-4 | Time-to-publish (clean content) median ≤ 10 min |
| NFR-5 | RPO ≤ 24 h, RTO ≤ 4 h (MVP); ledger backed up + point-in-time restore |
| NFR-6 | Zero money-ledger imbalance tolerated; reconciliation must pass daily |

---

## 13. Reading experience, offline, and anti-piracy

### 13.1 Offline / low-data (a market necessity, not a luxury)

- **FR-READ-01** PWA service worker caches the app shell and **downloaded chapters** for offline reading.
- **FR-READ-02** Data-saver mode: defer covers/images, text-first.
- **FR-READ-03** "Continue reading" persists position per work, synced when online.
- **FR-READ-04** Reading history and library survive offline and reconcile on reconnect.

### 13.2 Anti-piracy (pragmatic, not absolute)

Perfect DRM is impossible for text; the goal is to raise effort and enable tracing.

- **FR-PIRACY-01** Locked content is served only to authenticated, entitled clients; no bulk export.
- **FR-PIRACY-02** **Per-user invisible watermarking** of delivered chapter text (zero-width/typographic fingerprint) to trace leaks back to an account.
- **FR-PIRACY-03** Download/throughput rate limits to deter scraping; anomaly detection on mass-read patterns.
- **FR-PIRACY-04** Takedown workflow for leaks found off-platform (ties to §12.2 copyright).

---

## 14. Notifications, social, discovery

- **FR-SOC-01** Follow writers/poets; **FR-SOC-02** comment (moderated, reportable); **FR-SOC-03** like; **FR-SOC-04** share links.
- **FR-NOT-01** Notify on: followed creator publishes; author replies to your comment; subscription renewal/failure; payout completed. Channels: in-app + push (email digest fallback). Fan-out is async via Service Bus.
- **FR-DIS-01** Browse by category, search by title/author/category (Postgres FTS → Azure AI Search), trending (engagement-weighted, recency-decayed heuristic for MVP — **no ML recsys in Phase 1**).

---

## 15. Phased delivery and the cold-start plan

The two-sided cold-start is a product risk the brief ignores. Engineering supports a deliberate sequence:

| Phase | Focus | Key build items |
|---|---|---|
| **Phase 0 — Seed (pre-launch)** | Solve cold-start by hand | Closed beta; hand-recruit 20–50 writers + seed their backlog; run a launch contest/anthology to generate supply; invite-only |
| **Phase 1 — MVP** | The scope in §3.1 | Accounts, content, **wallet+ledger**, unlock/subscription, **moderation pipeline**, social, notifications, earnings + payouts, admin/mod console, offline reading |
| **Phase 2** | Deepen | Audio stories/poetry; verification badges; better discovery; in-house moderation classifier; referrals/tipping |
| **Phase 3** | Scale & reach | Native apps; translation; contests/events; multi-region; ML recommendations |

---

## 16. Risk register

| Risk | Severity | Mitigation |
|---|---|---|
| Thin reading culture / low paying-reader volume (the OkadaBooks killer) | **Critical** | Free hook chapters; serialized cliffhangers; diaspora focus (higher ARPU); obsessive friction reduction; track §3.3 headline metrics weekly |
| Two-sided cold-start | High | Phase 0 hand-seeding + contest; launch-period favourable split (§9.3) |
| Payment friction / trust | High | Wallet + bank transfer + USSD; local-language clarity; transparent pricing |
| Money-ledger correctness | High | Double-entry, append-only, idempotent, daily reconciliation, no-imbalance NFR |
| Regulatory (stored value / NDPA / tax) | High | §9.6 + §12.2; counsel sign-off **before** launch |
| Moderation cost or failure at scale | Medium | Tiered pipeline; in-house classifier; human escalation only on the uncertain band |
| Margin too thin to fund team | Medium | Volume + ARPU focus; lean infra (§6.4); split ramp; revisit take rate with data |
| Content piracy | Medium | Watermarking + rate limits + takedown (§13.2) |

---

## 17. Open decisions (resolve before/at build start)

1. `[DECISION]` Confirm modular monolith over microservices for MVP (§4).
2. `[DECISION]` Azure region + Lagos PoP/latency validation (§6.3).
3. `[DECISION]` Entra External ID vs leaner auth, with MAU-cost ceiling (§7.2).
4. `[DECISION]` Split ramp values and effective dates (§9.3).
5. `[DECISION]` CBN/stored-value posture — counsel sign-off (§9.6).
6. `[DECISION]` Moderation build-vs-buy timeline; AI-generated-content policy (§11.3–11.4).
7. `[DECISION]` Customer-managed keys vs platform-managed (§12.1).
8. `[DECISION]` Bank-transfer-in fee (verify on PSP dashboard; feeds the economics model).

---

## 18. Appendix — key sequence flows

**Top-up (wallet credit):**
```mermaid
sequenceDiagram
  participant R as Reader (PWA)
  participant API
  participant PSP
  participant L as Ledger
  R->>API: POST /wallet/topups (amount, Idempotency-Key)
  API->>PSP: initiate_topup
  PSP-->>R: hosted payment (card/transfer)
  PSP-->>API: webhook: success (signed)
  API->>L: Dr processor_clearing / Cr reader_wallet + processing_fees
  API-->>R: balance updated (Coins)
```

**Chapter unlock:**
```mermaid
sequenceDiagram
  participant R as Reader
  participant API
  participant L as Ledger
  R->>API: POST /wallet/unlocks (chapter_id, Idempotency-Key)
  API->>L: atomic: check balance, Dr reader_wallet / Cr creator_payable + platform_revenue
  API-->>R: entitlement granted -> GET content returns body
```

**Monthly payout batch:**
```mermaid
sequenceDiagram
  participant J as Payout job
  participant L as Ledger
  participant PSP
  J->>L: select creators with payable >= threshold (KYC ok)
  J->>PSP: bulk transfer
  PSP-->>J: per-transfer result
  J->>L: Dr creator_payable / Cr processor_clearing (+ fee + stamp duty)
  J->>J: reconcile vs settlement report
```

---

*End of PRD v0.1. Sections tagged `[DECISION]` are deliberately unresolved and need a human call. The companion unit-economics calculator drives the numbers behind §3.3, §6.4, and §9.*
