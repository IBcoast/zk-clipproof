import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { seedCampaigns, evaluateSubmission, sha256 } from "./clippay.js";
import { proveClaim, verifyClaim } from "./zk.js";
import { loadAccounts, ensureFunded, payoutClaimable, explorerAccount } from "./stellar.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const campaigns = seedCampaigns();
const seenByCampaign = new Map(campaigns.map(c => [c.id, new Set()]));
const claims = new Map(); // claimId -> {campaign, nullifier, payoutAmount, evidenceHash, paid, receipt}
const usedNullifiers = new Set(); // anti-replay registry (in-memory demo)
const usedClipHashes = new Set(); // campaignId:clipHash — same clip, new secret still blocked (in-memory)
let accounts = null, accountInfo = null, accountsPromise = null;

async function getAccounts() {
  if (accountInfo) return accounts;
  if (!accountsPromise) {
    accountsPromise = (async () => {
      try {
        accounts = loadAccounts();
        accountInfo = [
          await ensureFunded(accounts.brand, "brand"),
          await ensureFunded(accounts.clipper, "clipper"),
        ].map(a => ({ ...a, explorer: explorerAccount(a.publicKey) }));
        return accounts;
      } catch (e) {
        accountsPromise = null;
        accountInfo = null;
        throw e;
      }
    })();
  }
  return accountsPromise;
}

const send = (res, code, body, type = "application/json") => {
  res.writeHead(code, { "content-type": type });
  res.end(type === "application/json" ? JSON.stringify(body) : body);
};
const readJson = (req) => new Promise((resolve, reject) => {
  let d = ""; req.on("data", c => d += c);
  req.on("end", () => { try { resolve(JSON.parse(d || "{}")); } catch (e) { reject(e); } });
});
const findCampaign = (id) => campaigns.find(c => c.id === id);

export const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname === "/api/campaigns") return send(res, 200, { campaigns });
    if (url.pathname === "/api/accounts") { await getAccounts(); return send(res, 200, { accounts: accountInfo }); }

    // ---- Clipper side: generate a ZK proof from private metrics ----
    // In production this prover runs in the clipper's browser (zk/clipproof.wasm);
    // the demo exposes it as an endpoint so judges need no extra tooling.
    if (url.pathname === "/api/prove" && req.method === "POST") {
      const { campaignId, clipUrl, views, usViewPercent, secret } = await readJson(req);
      const campaign = findCampaign(campaignId);
      if (!campaign) return send(res, 404, { error: "campaign not found" });
      try {
        const { proof, publicSignals, payoutMilli, nullifier } =
          await proveClaim(campaign, { clipUrl, views, usViewPercent, secret });
        return send(res, 200, { proof, publicSignals, payoutMilli, nullifier });
      } catch (e) {
        return send(res, 422, { error: e.message });
      }
    }

    // ---- Brand side: verify proof, enforce anti-replay nullifier ----
    // The brand receives only the proof + public signals: PASS/FAIL, payout,
    // nullifier. Exact views, US share and handle are never sent here.
    if (url.pathname === "/api/claims" && req.method === "POST") {
      const { campaignId, proof, publicSignals } = await readJson(req);
      const campaign = findCampaign(campaignId);
      if (!campaign) return send(res, 404, { error: "campaign not found" });
      const v = await verifyClaim(campaign, proof, publicSignals);
      if (!v.valid) return send(res, 422, { status: "FAIL", reason: v.reason, message: v.message });
      if (usedNullifiers.has(v.nullifier)) {
        return send(res, 409, { status: "FAIL", reason: "REPLAYED_NULLIFIER",
          message: "This nullifier was already claimed; replay blocked", nullifier: v.nullifier });
      }
      const clipKey = `${campaign.id}:${v.decoded.clipHash}`;
      if (usedClipHashes.has(clipKey)) {
        return send(res, 409, { status: "FAIL", reason: "DUPLICATE_CLIP",
          message: "This clip was already claimed in this campaign; duplicate blocked", nullifier: v.nullifier });
      }
      usedNullifiers.add(v.nullifier); // reserve before payout: one claim per clip
      usedClipHashes.add(clipKey);
      const claimId = randomUUID();
      const evidenceHash = sha256(JSON.stringify({
        campaignId: campaign.id, nullifier: v.nullifier, payoutMilli: v.payoutMilli,
      }));
      claims.set(claimId, { campaign, nullifier: v.nullifier, payoutAmount: v.payoutAmount, evidenceHash, paid: false });
      return send(res, 200, { status: "PASS", claimId, payoutAmount: v.payoutAmount,
        nullifier: v.nullifier, evidenceHash, message: v.message });
    }
    if (url.pathname === "/api/claims" && req.method === "GET") {
      // Claim IDs are payout capabilities — never list them.
      return send(res, 200, { claims: [...claims.values()].map((c) => ({
        campaignId: c.campaign.id, payoutAmount: c.payoutAmount,
        nullifier: c.nullifier, evidenceHash: c.evidenceHash, paid: c.paid,
        receipt: c.receipt || null,
      })) });
    }

    // ---- Legacy Sprint 1 evaluation (public-metadata gates + anomalies) ----
    if (url.pathname === "/api/evaluate" && req.method === "POST") {
      const { campaignId, submission } = await readJson(req);
      const campaign = findCampaign(campaignId);
      if (!campaign) return send(res, 404, { error: "campaign not found" });
      const seen = seenByCampaign.get(campaign.id);
      const result = evaluateSubmission(campaign, submission, seen);
      if (result.clipHash) seen.add(result.clipHash);
      // Read-only check: evaluations can never trigger a payout.
      return send(res, 200, result);
    }

    // ---- Payout on Stellar testnet (verified ZK claims only) ----
    if (url.pathname === "/api/payout" && req.method === "POST") {
      const { claimId } = await readJson(req);
      if (!claimId) return send(res, 422, { error: "claimId required; payouts need a verified ZK claim" });
      const record = claims.get(claimId);
      if (!record) return send(res, 404, { error: "claim not found; submit a verified proof first" });
      const amount = record.payoutAmount, evidenceHash = record.evidenceHash;
      if (record.paid) return send(res, 409, { error: "already paid; duplicate payout blocked" });
      record.paid = true; // lock before submitting so a double-click cannot double-pay
      try {
        const { brand, clipper } = await getAccounts();
        const receipt = await payoutClaimable({ brand, clipper, amountXlm: amount, evidenceHash });
        record.receipt = receipt;
        return send(res, 200, { receipt });
      } catch (e) {
        record.paid = false;
        return send(res, 502, { error: `Stellar testnet payout failed: ${e.message}` });
      }
    }

    const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    if (!/^[\w.-]+$/.test(file)) return send(res, 404, { error: "not found" });
    const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript" };
    const body = await readFile(join(root, "public", file));
    return send(res, 200, body, types[extname(file)] || "text/plain");
  } catch (e) {
    return send(res, 500, { error: e.message });
  }
});

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT || 4173);
  server.listen(port, () => console.log(`ZK ClipProof → http://localhost:${port}  (Stellar TESTNET only)`));
}
