# ZK ClipProof 🎬🔐

[![CI](https://github.com/IBcoast/zk-clipproof/actions/workflows/ci.yml/badge.svg)](https://github.com/IBcoast/zk-clipproof/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**Prove your clip earned it. Reveal nothing else. Get paid on Stellar.**

![ZK ClipProof dashboard illustration: judge quickstart, campaign rules, private clipper panel, brand PASS panel](docs/screenshot.png)

*Dashboard illustration rendered from the demo UI.*

Clipping campaigns pay creators per 1,000 views — one live campaign we
participate in had 186 approved clips, 12.9M views and over $10,000 paid out
of a $27,333 budget (checked 2026-12-24). But today a clipper must hand the
brand their exact analytics and handle, then wait days in an opaque manual
review queue (our own three submitted clips sat pending with $0 earnings),
while brands have no cryptographic guarantee that a payout matched the rules
or that the same clip wasn't claimed twice.

ZK ClipProof fixes the trust gap with a zero-knowledge proof:

- The **clipper** privately proves, with a Groth16 proof (BN254, Circom):
  *views ≥ campaign minimum*, *US-view share ≥ required %*, and *payout is
  exactly `floor(views × rate / 1000)`, capped at the campaign max* —
  without revealing exact views, US share, or handle.
- The proof carries an **anti-replay nullifier**
  `Poseidon(secret, campaignId, clipHash)`. The demo server also tracks
  used clip hashes per campaign, so replaying a proof — or re-proving the
  same clip with a different secret — is blocked within a server run
  (registries are in-memory; production would persist them, ideally
  on-chain).
- The **brand** sees **PASS/FAIL + payout + nullifier + clip hash**
  (public signals), verifies the
  proof against its published campaign parameters, and pays through a
  **Stellar claimable balance** with the evidence hash bound in the
  transaction memo — an auditable on-chain receipt.

Built for **Stellar Hacks: Full Orbit** (deadline extended to Jan 1, 2027, 18:00 WAT). Testnet only.

**Live demo:** https://zk-clipproof.onrender.com (free tier — first load after idle can take ~50s to wake)

**Demo video:** https://youtu.be/JJkej3nS8hM — note: the video shows an
earlier proof run with the campaign terms in effect when it was recorded;
the current terms ($5.00/1,000 views, 1,000-view minimum, $750 cap,
≥40% US) and current landed proof (8.455) are in this README, PROOF.md
and the live demo.

## Judge quickstart (60 seconds)

```bash
npm install && npm start
# → http://localhost:4173
```

1. Valid clip is preloaded (1,691 private views, 55% US; $5.00/1K, 1,000-view min, $750 cap, ≥40% US). **Generate ZK proof** → proof created.
2. **Submit proof to brand** → **PASS**, payout 8.455, nullifier shown.
   Exact metrics are not sent to the brand panel (an exact uncapped
   payout can still imply views at a known rate — see limitations).
3. **Replay same proof** → `FAIL — REPLAYED_NULLIFIER`.
4. **Tamper payout & submit** → `FAIL — INVALID_PROOF`.
5. Try the **Below minimum** / **US% too low** presets → proof generation
   itself fails; a rule-breaking clip has nothing submittable.
6. **Pay clipper on Stellar testnet** → claimable balance created + claimed,
   with stellar.expert explorer links.

Other commands:

```bash
npm test        # 18 tests: Sprint 1 engine (8) + ZK layer (10)
npm run proof   # end-to-end: ZK prove → brand verify → testnet payout → PROOF.md
npm run setup:zk  # regenerate zk/ artifacts from circuits/clipproof.circom (needs circom 2.1.9)
```

On first use the app generates throwaway **testnet** brand + clipper accounts,
funds them via Friendbot, and stores keys in `.clippay-accounts.json`
(gitignored, mode 0600). No real funds, no mainnet, ever. A public demo can
be deployed from the included `render.yaml` (binds `PORT`, no secrets/DB).

## Testnet proof (landed, verifiable)

`npm run proof` on 2026-12-30: ZK claim verified **PASS**, payout
**8.455 testnet XLM** via claimable balance. Full detail in
[PROOF.md](PROOF.md).

- Create claimable balance (ledger 6525482):
  [`39e673de…3b572b`](https://stellar.expert/explorer/testnet/tx/39e673de3ab919831e47202c5444f42bbcf9156451e51f11faa12b52fb3b572b)
- Clipper claim (ledger 6525483):
  [`b964aac6…fb33`](https://stellar.expert/explorer/testnet/tx/b964aac6f84d6a8f98e1dd49661ef8eed2c98497c9193632dae87561a8e7fb33)
- Nullifier: `1236434452090675302910590633194434229946251191296243857704120477994904152079`

## How it works

```
Clipper (private metrics)                Brand (sees PASS + payout only)
─────────────────────────                ───────────────────────────────
views, US%, secret ─► Groth16 proof ───► verify vs published params
                      + public signals   check nullifier unused
                      (params, payout,   ─► createClaimableBalance ─► clipper claims
                       nullifier)            evidence hash in memo        │
                                                                          ▼
                                                                       receipt
```

- `circuits/clipproof.circom` — the claim circuit (733 constraints).
  Private: `views, usBps, secret, remainder, capped`. Public: campaign
  parameters, `payoutMilli`, `nullifier`. Range bounds on every input
  prevent field-overflow tricks; capped and uncapped payout arithmetic are
  both constrained exactly.
- `zk/` — committed proving artifacts (`clipproof.wasm`,
  `clipproof_final.zkey`, `verification_key.json`) so judges can prove and
  verify with only `npm install`. Regenerate with `npm run setup:zk`.
- `src/zk.js` — clipper-side `proveClaim()` and brand-side `verifyClaim()`
  (also rejects proofs made against easier campaign parameters).
- `src/clippay.js` — Sprint 1 decision engine for public-metadata gates
  (hashtags/mention/window), duplicate detection, anomaly flags, payout math.
- `src/stellar.js` — testnet accounts (Friendbot), claimable-balance payout:
  clipper claims immediately, brand can reclaim only after 7 days.
  Ambiguous submit failures are checked by tx hash before giving up, so a
  network hiccup can't double-pay.
- `src/server.js` + `public/` — dashboard with separate clipper/brand
  panels, nullifier registry, double-payout blocking.

Payout amounts are campaign currency units paid 1:1 in testnet XLM for this
demo (1,691 views at $5.00/1,000 → 8.455 test XLM).

## Honest scope / limitations

- **The proof guarantees rule satisfaction and exact payout arithmetic for
  the claimed metrics — not that the metrics are true.** Metrics are
  submitted/demo data; there is no live TikTok/YouTube verification yet.
  Production needs platform-signed analytics (API/OAuth exports or an
  oracle attestation bound into the circuit as a public input).
- **Demo trusted setup.** The Groth16 keys in `zk/` come from a
  single-party ceremony (`scripts/setup-zk.sh`). Production requires a
  multi-party ceremony or a universal-setup proof system.
- In this demo the prover runs behind `/api/prove` for judge convenience;
  the same wasm prover is designed to run in the clipper's browser so
  private metrics never leave their device.
- Nullifier/clip-hash registries and campaign state are in-memory per
  server run and reset on restart; production would persist them
  (ideally on-chain) and add brand onboarding/auth. Caption/hashtag/
  window gates are public-metadata checks outside the circuit.
- **Payout privacy is partial:** at a known rate, an exact uncapped
  payout implies exact views (8.455 ÷ $5/1K = 1,691), and the public
  `clipHash` is derived from the clip URL, so it is guessable for a
  known clip. Production could bucket/round payouts and use a salted
  clip commitment.
- Testnet XLM only. Mainnet would pay a stablecoin (e.g. USDC on Stellar)
  with brand-wallet signing instead of server-held demo keys.
- Anomaly flags (Sprint 1 engine) are heuristics that route to manual
  review, not proof of fraud.
