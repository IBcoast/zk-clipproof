# ZK ClipProof — Stellar testnet proof

Generated 2026-12-24T22:15:19.577Z by `npm run proof`. Testnet only; no real funds.
Metrics below are demo/submitted data, not live TikTok verification.

## ZK claim

- Campaign: Cloud Girl Movie Clipping ($3.5/1,000 views, min 715 views, ≥40% US views, max $500)
- Clipper privately proved (Groth16/BN254, circuit `circuits/clipproof.circom`): views ≥ 715, US share ≥ 40%, payout exactly computed and capped — without revealing exact metrics.
- Brand verification: **PASS**, payout **3.4720000 testnet XLM** (1 campaign unit = 1 test XLM in this demo)
- Anti-replay nullifier: `13893024036223939828007750609694518355288963360363152723383319066473430069119`
- Evidence hash (sha256 of campaign + nullifier + payout, bound in both tx memos): `c58bb6f31694f512996ca7dd0fb59b376d9587f7b943115d1e89815a02bd65c0`

## Stellar payout

- Brand account: [GCUFYASZLIJB67N6I6GDMT43QJ37RB4C4DEB3HHGJXTKFSXEATDJCXFF](https://stellar.expert/explorer/testnet/account/GCUFYASZLIJB67N6I6GDMT43QJ37RB4C4DEB3HHGJXTKFSXEATDJCXFF)
- Clipper account: [GCSL7OMCSA67QPTLVBMJZIPYLX7Y5JWKAGAMDFVX6DZQOITYRQGZCXK2](https://stellar.expert/explorer/testnet/account/GCSL7OMCSA67QPTLVBMJZIPYLX7Y5JWKAGAMDFVX6DZQOITYRQGZCXK2)
- Claimable balance ID: `00000000503a5a60a475f5f25daf9090eaa9a66fb3a5338d5764b3c3f0b4f119e89ba271`
- Create claimable balance tx (ledger 6425371): [e18b8e144d8b43b7b923e6c3ededf22dbe3da85930b5cd1bc21a91010d9af5fa](https://stellar.expert/explorer/testnet/tx/e18b8e144d8b43b7b923e6c3ededf22dbe3da85930b5cd1bc21a91010d9af5fa)
- Clipper claim tx (ledger 6425372): [597d0c3a911a626ea947e9a28c7d416deaa490826c91955352dd8b45fa457051](https://stellar.expert/explorer/testnet/tx/597d0c3a911a626ea947e9a28c7d416deaa490826c91955352dd8b45fa457051)
