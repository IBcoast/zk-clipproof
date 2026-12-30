// End-to-end TESTNET proof: clipper generates a ZK proof of views/US share,
// brand verifies it (seeing only PASS + payout + nullifier), payout lands via
// Stellar claimable balance + claim. Writes PROOF.md (no secrets).
import { writeFileSync } from "node:fs";
import { seedCampaigns, sha256 } from "../src/clippay.js";
import { proveClaim, verifyClaim } from "../src/zk.js";
import { loadAccounts, ensureFunded, payoutClaimable, explorerAccount } from "../src/stellar.js";

const campaign = seedCampaigns()[0];
const demo = { views: 1691, usViewPercent: 55 }; // private demo metrics
const clipUrl = `https://www.tiktok.com/@clipvault5029/video/${Date.now()}`;

const { proof, publicSignals, payoutMilli, nullifier } =
  await proveClaim(campaign, { clipUrl, ...demo, secret: "123456789" });
const v = await verifyClaim(campaign, proof, publicSignals);
console.log("ZK verify:", v.valid, "payout:", v.payoutAmount, "nullifier:", nullifier);
if (!v.valid) { console.error("Proof did not verify:", v); process.exit(1); }

const evidenceHash = sha256(JSON.stringify({ campaignId: campaign.id, nullifier, payoutMilli }));
const { brand, clipper } = loadAccounts();
console.log(await ensureFunded(brand, "brand"));
console.log(await ensureFunded(clipper, "clipper"));

const receipt = await payoutClaimable({
  brand, clipper, amountXlm: v.payoutAmount, evidenceHash,
});
console.log(JSON.stringify(receipt, null, 2));

writeFileSync(new URL("../PROOF.md", import.meta.url), `# ZK ClipProof — Stellar testnet proof

Generated ${new Date().toISOString()} by \`npm run proof\`. Testnet only; no real funds.
Metrics below are demo/submitted data, not live TikTok verification.

## ZK claim

- Campaign: ${campaign.title} ($${campaign.ratePer1000}/1,000 views, min ${campaign.minViews} views, ≥${campaign.minUsViewPercent}% US views, max $${campaign.maxPayout})
- Clipper privately proved (Groth16/BN254, circuit \`circuits/clipproof.circom\`): views ≥ ${campaign.minViews}, US share ≥ ${campaign.minUsViewPercent}%, payout exactly computed and capped — without revealing exact metrics.
- Brand verification: **PASS**, payout **${receipt.amount} testnet XLM** (1 campaign unit = 1 test XLM in this demo)
- Anti-replay nullifier: \`${nullifier}\`
- Evidence hash (sha256 of campaign + nullifier + payout, bound in both tx memos): \`${receipt.evidenceHash}\`

## Stellar payout

- Brand account: [${receipt.brand}](${explorerAccount(receipt.brand)})
- Clipper account: [${receipt.clipper}](${explorerAccount(receipt.clipper)})
- Claimable balance ID: \`${receipt.claimableBalanceId}\`
- Create claimable balance tx (ledger ${receipt.createLedger}): [${receipt.createTxHash}](${receipt.createExplorer})
- Clipper claim tx (ledger ${receipt.claimLedger}): [${receipt.claimTxHash}](${receipt.claimExplorer})
`);
console.log("Wrote PROOF.md");
process.exit(0); // snarkjs worker threads would otherwise keep the process alive
