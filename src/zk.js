import * as snarkjs from "snarkjs";
import { buildPoseidon } from "circomlibjs";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import { sha256, clipHash, calculatePayout } from "./clippay.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const WASM = join(root, "zk", "clipproof.wasm");
const ZKEY = join(root, "zk", "clipproof_final.zkey");
const vkey = JSON.parse(readFileSync(join(root, "zk", "verification_key.json"), "utf8"));

let poseidonPromise = null;
const getPoseidon = () => (poseidonPromise ??= buildPoseidon());

/** First 31 bytes of a sha256 hex digest as a BN254 field element (< 2^248). */
export const fieldFromHash = (hex) => BigInt("0x" + hex.slice(0, 62)).toString();
export const campaignIdField = (campaign) => fieldFromHash(sha256(campaign.id));
export const clipHashField = (clipUrl) => {
  const h = clipHash(clipUrl);
  return h ? fieldFromHash(h) : null;
};
export const randomSecret = () => BigInt("0x" + randomBytes(16).toString("hex")).toString();

/** Public parameters a brand publishes for a campaign (milli-units). */
export function publicParams(campaign) {
  return {
    minViews: String(campaign.minViews),
    minUsBps: String(Math.round(campaign.minUsViewPercent * 100)),
    rateMilli: String(Math.round(campaign.ratePer1000 * 1000)),
    maxPayoutMilli: String(Math.round(campaign.maxPayout * 1000)),
    campaignId: campaignIdField(campaign),
  };
}

export async function computeNullifier(secret, campaign, clipUrl) {
  const poseidon = await getPoseidon();
  const out = poseidon([BigInt(secret), BigInt(campaignIdField(campaign)), BigInt(clipHashField(clipUrl))]);
  return poseidon.F.toObject(out).toString();
}

/**
 * Clipper-side proving. Private inputs (views, usBps, secret) never need to
 * leave the clipper in production (the wasm prover runs client-side); in this
 * demo the same code runs behind /api/prove for convenience.
 * Throws if the private metrics do not satisfy the circuit constraints —
 * i.e. a below-minimum or low-US clip cannot produce a valid proof at all.
 */
export async function proveClaim(campaign, { clipUrl, views, usViewPercent, secret }) {
  const chf = clipHashField(clipUrl);
  if (!chf) throw new Error("INVALID_URL: clip URL is missing or not a valid http(s) URL");
  const v = Number(views), us = Number(usViewPercent);
  if (!Number.isInteger(v) || v < 0)
    throw new Error("INVALID_INPUT: views must be a non-negative whole number");
  if (!Number.isFinite(us) || us < 0 || us > 100)
    throw new Error("INVALID_INPUT: US view percent must be between 0 and 100");
  if (secret !== undefined && secret !== null && secret !== "" && !/^\d+$/.test(String(secret)))
    throw new Error("INVALID_INPUT: secret must be a non-negative whole number");
  const sec = secret ? String(secret) : randomSecret();
  const payout = calculatePayout(campaign, views);
  const payoutMilli = Math.round(payout.amount * 1000);
  const rateMilli = Math.round(campaign.ratePer1000 * 1000);
  const gross = Number(views) * rateMilli;
  const capped = payout.capApplied ? 1 : 0;
  const input = {
    ...publicParams(campaign),
    clipHash: chf,
    payoutMilli: String(payoutMilli),
    nullifier: await computeNullifier(sec, campaign, clipUrl),
    views: String(v),
    usBps: String(Math.floor(us * 100 + 1e-9)), // floor: 39.996% must not round up to a 40% gate
    secret: sec,
    remainder: String(capped ? 0 : gross - payoutMilli * 1000),
    capped: String(capped),
  };
  let proof, publicSignals;
  try {
    ({ proof, publicSignals } = await snarkjs.groth16.fullProve(input, WASM, ZKEY));
  } catch (e) {
    throw new Error(`PROOF_GENERATION_FAILED: private metrics do not satisfy campaign rules (${e.message.split("\n")[0]})`);
  }
  return { proof, publicSignals, payoutMilli, nullifier: input.nullifier, secretUsed: sec };
}

/** Order of publicSignals, matching `component main {public [...]}`. */
export const PUBLIC_SIGNAL_ORDER = [
  "minViews", "minUsBps", "rateMilli", "maxPayoutMilli",
  "campaignId", "clipHash", "payoutMilli", "nullifier",
];
export const decodePublicSignals = (publicSignals) =>
  Object.fromEntries(PUBLIC_SIGNAL_ORDER.map((k, i) => [k, String(publicSignals[i])]));

/**
 * Brand-side verification. Sees only the proof + public signals.
 * Also checks the public signals actually match this campaign's published
 * parameters, so a proof made against easier rules cannot be replayed here.
 */
export async function verifyClaim(campaign, proof, publicSignals) {
  const decoded = decodePublicSignals(publicSignals || []);
  const expected = publicParams(campaign);
  const paramsMatch = ["minViews", "minUsBps", "rateMilli", "maxPayoutMilli", "campaignId"]
    .every((k) => decoded[k] === expected[k]);
  if (!paramsMatch) {
    return { valid: false, reason: "PARAMS_MISMATCH", decoded,
      message: "Public signals do not match this campaign's published parameters" };
  }
  let valid = false;
  try { valid = await snarkjs.groth16.verify(vkey, publicSignals, proof); } catch { valid = false; }
  return {
    valid,
    reason: valid ? "OK" : "INVALID_PROOF",
    message: valid
      ? "ZK proof verified: views, US share and payout satisfy campaign rules (exact metrics hidden)"
      : "ZK proof verification failed (tampered proof or public signals)",
    decoded,
    payoutMilli: Number(decoded.payoutMilli),
    payoutAmount: Number(decoded.payoutMilli) / 1000,
    nullifier: decoded.nullifier,
  };
}
