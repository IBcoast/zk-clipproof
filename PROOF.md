# ClipPay Orbit — Stellar testnet proof

Testnet only; no real funds. Metrics are demo/submitted data, not live TikTok verification.

## Funded testnet accounts (via Friendbot, 10,000 test XLM each)

- Brand: [GCUFYASZLIJB67N6I6GDMT43QJ37RB4C4DEB3HHGJXTKFSXEATDJCXFF](https://stellar.expert/explorer/testnet/account/GCUFYASZLIJB67N6I6GDMT43QJ37RB4C4DEB3HHGJXTKFSXEATDJCXFF)
- Clipper: [GCSL7OMCSA67QPTLVBMJZIPYLX7Y5JWKAGAMDFVX6DZQOITYRQGZCXK2](https://stellar.expert/explorer/testnet/account/GCSL7OMCSA67QPTLVBMJZIPYLX7Y5JWKAGAMDFVX6DZQOITYRQGZCXK2)

## End-to-end payout

`npm run proof` evaluates a demo clip (992 views, 60 likes, 55% US views →
APPROVED, 3.472 testnet XLM) and pays it via claimable balance + claim.

Status at Sprint 1 handoff: the first proof run funded both accounts, but the
claimable-balance submission failed with a network error (`fetch failed` from
Horizon) and a confirmation was declined, so it was **not retried**. Verified
read-only on Horizon afterwards: the payout transaction did not land (only the
Friendbot funding transaction is on the brand account). Re-running
`npm run proof` (with approval) will complete the payout and overwrite this
file with the create/claim tx hashes and explorer links.
