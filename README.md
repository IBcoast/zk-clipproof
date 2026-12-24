# ClipPay Orbit 🎬

**A creator/clipper campaign payout agent on Stellar.** Brands set clipping-campaign
rules (pay per 1,000 views, minimum views, max payout, required US-view share,
required hashtags/mention, submission window). A clipper submits a clip URL and
its metrics. The agent checks every gate, flags anomalies, and — if approved —
pays the clipper through a **Stellar claimable balance** with the evidence hash
bound into the transaction memo, producing an auditable on-chain receipt.

Built for **Stellar Hacks: Full Orbit** (deadline Dec 29, 2026). Testnet only.

## Who it's for

Clipping campaigns (brands paying clippers per 1,000 views) run today on
spreadsheets, manual review, and opaque payout queues. Clippers can't verify
why they were rejected or when they'll be paid; brands can't prove a payout
matched the rules. ClipPay makes the decision deterministic and the payment
verifiable: same inputs → same decision, every payout traceable to its evidence.

## Run it (one command)

```bash
npm install && npm start
# → http://localhost:4173
```

Then, in under two minutes: pick a campaign → **Evaluate clip** (try the
rejection / anomaly / capped-payout presets too) → **Pay clipper on Stellar
testnet** → open the explorer links in the receipt.

On first use the app generates throwaway **testnet** brand + clipper accounts,
funds them via Friendbot, and stores the keys in `.clippay-accounts.json`
(gitignored, mode 0600). No real funds, no mainnet, ever.

Other commands:

```bash
npm test     # unit tests: payout calc, caps, gates, duplicates, anomalies
npm run proof  # end-to-end testnet payout; writes PROOF.md with tx hashes
```

## How it works

```
Brand rules ─┐
             ├─► evaluateSubmission() ─► APPROVED ─► createClaimableBalance ─► clipper claims
Clip + metrics┘        │                                  (evidence hash in memo)      │
                       ├─► REJECTED (reason codes)                                     ▼
                       └─► FLAGGED  (anomaly → manual review, no payout)          receipt
```

- `src/clippay.js` — pure decision engine: eligibility gates with reason codes,
  payout calculation with caps, duplicate detection (normalized-URL hash, so
  tracking parameters can't evade it), anomaly flags (likes/views ratio,
  view velocity), and a SHA-256 evidence hash over the decision inputs.
- `src/stellar.js` — testnet accounts (Friendbot), claimable-balance payout:
  clipper can claim immediately, brand can reclaim only after 7 days if
  unclaimed. Submit failures are checked by tx hash before giving up, so a
  network hiccup can't cause a double payout.
- `src/server.js` + `public/` — zero-dependency Node server and dashboard.
  Double-payout is blocked server-side (an evaluation can be paid once).

Payout amounts are campaign currency units paid 1:1 in testnet XLM for this
demo (e.g. 992 views at $3.50/1,000 → 3.472 test XLM).

## Honest scope / limitations

- **Metrics are submitted/demo data.** There is no live TikTok/YouTube
  verification yet; a production version would pull metrics from platform APIs
  or signed analytics exports and re-check them at payout time.
- Campaigns are seeded in code; there is no brand onboarding, auth, or
  persistent database yet (state is in-memory per server run).
- Testnet XLM only. A mainnet version would pay a stablecoin (e.g. USDC on
  Stellar) and need real key custody (brand wallet signing, not server keys).
- Anomaly flags are simple heuristics, meant to route to manual review,
  not to prove fraud.

## Testnet proof

See [PROOF.md](PROOF.md) for funded testnet accounts and transaction hashes.
