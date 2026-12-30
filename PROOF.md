# ZK ClipProof — Stellar testnet proof

Generated 2026-12-30T17:17:57.643Z by `npm run proof`. Testnet only; no real funds.
Metrics below are demo/submitted data, not live TikTok verification.

## ZK claim

- Campaign: Cloud Girl Movie Clipping ($5/1,000 views, min 1000 views, ≥40% US views, max $750)
- Clipper privately proved (Groth16/BN254, circuit `circuits/clipproof.circom`): views ≥ 1000, US share ≥ 40%, payout exactly computed and capped — without revealing exact metrics.
- Brand verification: **PASS**, payout **8.4550000 testnet XLM** (1 campaign unit = 1 test XLM in this demo)
- Anti-replay nullifier: `1236434452090675302910590633194434229946251191296243857704120477994904152079`
- Evidence hash (sha256 of campaign + nullifier + payout, bound in both tx memos): `03350fede36480edf3d7afaf931e320e7a1bb29911dd3e9a665d839932df07fc`

## Stellar payout

- Brand account: [GCUFYASZLIJB67N6I6GDMT43QJ37RB4C4DEB3HHGJXTKFSXEATDJCXFF](https://stellar.expert/explorer/testnet/account/GCUFYASZLIJB67N6I6GDMT43QJ37RB4C4DEB3HHGJXTKFSXEATDJCXFF)
- Clipper account: [GCSL7OMCSA67QPTLVBMJZIPYLX7Y5JWKAGAMDFVX6DZQOITYRQGZCXK2](https://stellar.expert/explorer/testnet/account/GCSL7OMCSA67QPTLVBMJZIPYLX7Y5JWKAGAMDFVX6DZQOITYRQGZCXK2)
- Claimable balance ID: `000000005b2aedf7f20993b2548d2bedec1637abea7b480ee1c49b08182f5e8049c8a2dc`
- Create claimable balance tx (ledger 6525482): [39e673de3ab919831e47202c5444f42bbcf9156451e51f11faa12b52fb3b572b](https://stellar.expert/explorer/testnet/tx/39e673de3ab919831e47202c5444f42bbcf9156451e51f11faa12b52fb3b572b)
- Clipper claim tx (ledger 6525483): [b964aac6f84d6a8f98e1dd49661ef8eed2c98497c9193632dae87561a8e7fb33](https://stellar.expert/explorer/testnet/tx/b964aac6f84d6a8f98e1dd49661ef8eed2c98497c9193632dae87561a8e7fb33)
