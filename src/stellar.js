import * as StellarSdk from "@stellar/stellar-sdk";
import https from "node:https";
import { existsSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

export const HORIZON = "https://horizon-testnet.stellar.org";
export const FRIENDBOT = "https://friendbot.stellar.org";
export const explorerTx = (h) => `https://stellar.expert/explorer/testnet/tx/${h}`;
export const explorerAccount = (a) => `https://stellar.expert/explorer/testnet/account/${a}`;
const server = new StellarSdk.Horizon.Server(HORIZON);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const storePath = join(root, ".clippay-accounts.json");

/** Load throwaway testnet keypairs, generating + persisting (gitignored, 0600) if absent. */
export function loadAccounts() {
  if (process.env.BRAND_SECRET_KEY && process.env.CLIPPER_SECRET_KEY) {
    return {
      brand: StellarSdk.Keypair.fromSecret(process.env.BRAND_SECRET_KEY),
      clipper: StellarSdk.Keypair.fromSecret(process.env.CLIPPER_SECRET_KEY),
    };
  }
  if (existsSync(storePath)) {
    const j = JSON.parse(readFileSync(storePath, "utf8"));
    return { brand: StellarSdk.Keypair.fromSecret(j.brandSecret), clipper: StellarSdk.Keypair.fromSecret(j.clipperSecret) };
  }
  const brand = StellarSdk.Keypair.random(), clipper = StellarSdk.Keypair.random();
  writeFileSync(storePath, JSON.stringify({ brandSecret: brand.secret(), clipperSecret: clipper.secret() }, null, 2));
  try { chmodSync(storePath, 0o600); } catch {}
  return { brand, clipper };
}

export async function ensureFunded(kp, label) {
  try {
    const acct = await server.loadAccount(kp.publicKey());
    const xlm = Number(acct.balances.find(b => b.asset_type === "native")?.balance || 0);
    if (xlm > 100) return { label, publicKey: kp.publicKey(), balance: xlm, funded: false };
  } catch (e) { if (e?.response?.status !== 404) throw e; }
  const res = await fetch(`${FRIENDBOT}?addr=${kp.publicKey()}`, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`Friendbot failed for ${label}: HTTP ${res.status}`);
  await res.json().catch(() => ({}));
  const acct = await server.loadAccount(kp.publicKey());
  return { label, publicKey: kp.publicKey(), balance: Number(acct.balances[0].balance), funded: true };
}

/**
 * POST a signed envelope to Horizon via node:https.
 * (The SDK's fetch-based submitTransaction dies with UND_ERR_SOCKET through
 * some egress proxies on POST, while https.request works; same endpoint,
 * same payload the SDK would send.)
 */
function submitEnvelope(xdr) {
  return new Promise((resolve, reject) => {
    const body = `tx=${encodeURIComponent(xdr)}`;
    const req = https.request(`${HORIZON}/transactions`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "content-length": Buffer.byteLength(body) },
    }, (res) => {
      let d = ""; res.on("data", c => d += c);
      res.on("end", () => {
        let j = {}; try { j = JSON.parse(d); } catch {}
        if (res.statusCode >= 200 && res.statusCode < 300) return resolve(j);
        const codes = j?.extras?.result_codes;
        reject(new Error(`Horizon HTTP ${res.statusCode}: ${j.title || d.slice(0, 200)}${codes ? " " + JSON.stringify(codes) : ""}`));
      });
    });
    req.on("error", reject);
    req.end(body);
  });
}

async function submit(kp, buildOps, memoHashHex) {
  const account = await server.loadAccount(kp.publicKey());
  let fee = StellarSdk.BASE_FEE;
  try {
    const stats = await server.feeStats();
    fee = String(Math.min(Math.max(Number(stats.fee_charged.p90) || 100, 100), 100000));
  } catch {}
  const builder = new StellarSdk.TransactionBuilder(account, {
    fee, networkPassphrase: StellarSdk.Networks.TESTNET,
  });
  for (const op of buildOps()) builder.addOperation(op);
  if (memoHashHex) builder.addMemo(StellarSdk.Memo.hash(memoHashHex));
  const tx = builder.setTimeout(180).build();
  tx.sign(kp);
  try {
    const result = await submitEnvelope(tx.toEnvelope().toXDR("base64"));
    return { tx, hash: result.hash, ledger: result.ledger };
  } catch (e) {
    // A network failure mid-submit is ambiguous: the tx may still land.
    // Check by hash before giving up, and never blindly resubmit (double-pay risk).
    const hash = Buffer.from(tx.hash()).toString("hex");
    for (let i = 0; i < 6; i++) {
      await new Promise(r => setTimeout(r, 3000));
      try {
        const found = await server.transactions().transaction(hash).call();
        if (found.successful) return { tx, hash, ledger: found.ledger };
      } catch {}
    }
    throw new Error(`submit failed (${e.message}); tx ${hash} not found on Horizon after polling`);
  }
}

/**
 * Create a claimable balance brand -> clipper (clipper can claim immediately;
 * brand can reclaim only after 7 days), evidence hash bound in the memo.
 * Then the clipper claims it, so the demo ends with funds actually received.
 */
export async function payoutClaimable({ brand, clipper, amountXlm, evidenceHash }) {
  const amount = Number(amountXlm).toFixed(7);
  const reclaimAfter = String(Math.floor(Date.now() / 1000) + 7 * 86400);
  let balanceId = null;
  const created = await submit(brand, () => [StellarSdk.Operation.createClaimableBalance({
    asset: StellarSdk.Asset.native(),
    amount,
    claimants: [
      new StellarSdk.Claimant(clipper.publicKey(), StellarSdk.Claimant.predicateUnconditional()),
      new StellarSdk.Claimant(brand.publicKey(),
        StellarSdk.Claimant.predicateNot(StellarSdk.Claimant.predicateBeforeAbsoluteTime(reclaimAfter))),
    ],
  })], evidenceHash);
  try { balanceId = created.tx.getClaimableBalanceId(0); } catch {}
  if (!balanceId) throw new Error("Could not derive claimable balance ID");

  const claimed = await submit(clipper, () => [
    StellarSdk.Operation.claimClaimableBalance({ balanceId }),
  ], evidenceHash);

  return {
    network: "testnet", asset: "XLM (testnet)", amount,
    brand: brand.publicKey(), clipper: clipper.publicKey(),
    claimableBalanceId: balanceId, evidenceHash,
    createTxHash: created.hash, createLedger: created.ledger,
    claimTxHash: claimed.hash, claimLedger: claimed.ledger,
    createExplorer: explorerTx(created.hash), claimExplorer: explorerTx(claimed.hash),
  };
}
