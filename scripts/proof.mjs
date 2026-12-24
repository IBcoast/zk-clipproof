// End-to-end TESTNET proof: fund brand + clipper via Friendbot, evaluate a
// demo clip, pay via claimable balance, claim it, write PROOF.md (no secrets).
import { writeFileSync } from "node:fs";
import { seedCampaigns, evaluateSubmission } from "../src/clippay.js";
import { loadAccounts, ensureFunded, payoutClaimable, explorerAccount } from "../src/stellar.js";

const campaign = seedCampaigns()[0];
const posted = Date.now() - 20 * 60000;
const submission = {
  clipUrl: `https://www.tiktok.com/@clipvault5029/video/${Date.now()}`,
  caption: "She can fly… #CloudGirl @vivakidsfilms",
  views: 992, likes: 60, usViewPercent: 55,
  postedAt: new Date(posted).toISOString(),
  submittedAt: new Date(posted + 10 * 60000).toISOString(),
};
const result = evaluateSubmission(campaign, submission);
console.log("Decision:", result.status, "payout:", result.payout.amount, "evidence:", result.evidenceHash);
if (result.status !== "APPROVED") { console.error(result.reasons); process.exit(1); }

const { brand, clipper } = loadAccounts();
console.log(await ensureFunded(brand, "brand"));
console.log(await ensureFunded(clipper, "clipper"));

const receipt = await payoutClaimable({
  brand, clipper, amountXlm: result.payout.amount, evidenceHash: result.evidenceHash,
});
console.log(JSON.stringify(receipt, null, 2));

writeFileSync(new URL("../PROOF.md", import.meta.url), `# ClipPay Orbit — Stellar testnet proof

Generated ${new Date().toISOString()} by \`npm run proof\`. Testnet only; no real funds.
Metrics below are demo/submitted data, not live TikTok verification.

- Campaign: ${campaign.title} ($${campaign.ratePer1000}/1,000 views, min ${campaign.minViews} views, max $${campaign.maxPayout})
- Demo clip: ${submission.views} views, ${submission.likes} likes, ${submission.usViewPercent}% US views → **${result.status}**, payout **${receipt.amount} testnet XLM** (1 campaign unit = 1 test XLM in this demo)
- Evidence hash (bound in both transaction memos): \`${receipt.evidenceHash}\`
- Brand account: [${receipt.brand}](${explorerAccount(receipt.brand)})
- Clipper account: [${receipt.clipper}](${explorerAccount(receipt.clipper)})
- Claimable balance ID: \`${receipt.claimableBalanceId}\`
- Create claimable balance tx (ledger ${receipt.createLedger}): [${receipt.createTxHash}](${receipt.createExplorer})
- Clipper claim tx (ledger ${receipt.claimLedger}): [${receipt.claimTxHash}](${receipt.claimExplorer})
`);
console.log("Wrote PROOF.md");
