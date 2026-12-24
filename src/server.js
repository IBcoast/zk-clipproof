import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { seedCampaigns, evaluateSubmission } from "./clippay.js";
import { loadAccounts, ensureFunded, payoutClaimable, explorerAccount } from "./stellar.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const campaigns = seedCampaigns();
const seenByCampaign = new Map(campaigns.map(c => [c.id, new Set()]));
const evaluations = new Map(); // id -> {campaign, submission, result, paid}
let accounts = null, accountInfo = null;

async function getAccounts() {
  if (!accounts) {
    accounts = loadAccounts();
    accountInfo = [
      await ensureFunded(accounts.brand, "brand"),
      await ensureFunded(accounts.clipper, "clipper"),
    ].map(a => ({ ...a, explorer: explorerAccount(a.publicKey) }));
  }
  return accounts;
}

const send = (res, code, body, type = "application/json") => {
  res.writeHead(code, { "content-type": type });
  res.end(type === "application/json" ? JSON.stringify(body) : body);
};
const readJson = (req) => new Promise((resolve, reject) => {
  let d = ""; req.on("data", c => d += c);
  req.on("end", () => { try { resolve(JSON.parse(d || "{}")); } catch (e) { reject(e); } });
});

export const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname === "/api/campaigns") return send(res, 200, { campaigns });
    if (url.pathname === "/api/accounts") { await getAccounts(); return send(res, 200, { accounts: accountInfo }); }

    if (url.pathname === "/api/evaluate" && req.method === "POST") {
      const { campaignId, submission } = await readJson(req);
      const campaign = campaigns.find(c => c.id === campaignId);
      if (!campaign) return send(res, 404, { error: "campaign not found" });
      const seen = seenByCampaign.get(campaign.id);
      const result = evaluateSubmission(campaign, submission, seen);
      if (result.clipHash && result.status !== "REJECTED") seen.add(result.clipHash);
      else if (result.clipHash && !result.reasons.some(r => r.code === "DUPLICATE_CLIP")) seen.add(result.clipHash);
      const id = randomUUID();
      evaluations.set(id, { campaign, submission, result, paid: false });
      return send(res, 200, { evaluationId: id, ...result });
    }

    if (url.pathname === "/api/payout" && req.method === "POST") {
      const { evaluationId } = await readJson(req);
      const ev = evaluations.get(evaluationId);
      if (!ev) return send(res, 404, { error: "evaluation not found; evaluate first" });
      if (ev.result.status !== "APPROVED") return send(res, 422, { error: `cannot pay a ${ev.result.status} submission` });
      if (ev.paid) return send(res, 409, { error: "already paid; duplicate payout blocked" });
      ev.paid = true; // lock before submitting so a double-click cannot double-pay
      try {
        const { brand, clipper } = await getAccounts();
        const receipt = await payoutClaimable({
          brand, clipper,
          amountXlm: ev.result.payout.amount,
          evidenceHash: ev.result.evidenceHash,
        });
        ev.receipt = receipt;
        return send(res, 200, { receipt, evidence: ev.result.evidence });
      } catch (e) {
        ev.paid = false;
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
  server.listen(port, () => console.log(`ClipPay Orbit → http://localhost:${port}  (Stellar TESTNET only)`));
}
