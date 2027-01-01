import { test } from "node:test";
import assert from "node:assert/strict";
import { seedCampaigns } from "../src/clippay.js";
import { proveClaim, verifyClaim, decodePublicSignals } from "../src/zk.js";

const campaign = seedCampaigns()[0]; // $5.00/1k, min 1,000 views, 40% US, $750 cap
const clip = (n) => `https://www.tiktok.com/@clipvault5029/video/${n}`;

test("valid clip: proof verifies, brand sees payout but not metrics", async () => {
  const r = await proveClaim(campaign, { clipUrl: clip(111), views: 1691, usViewPercent: 55, secret: "123456789" });
  assert.equal(r.payoutMilli, 8455);
  const v = await verifyClaim(campaign, r.proof, r.publicSignals);
  assert.equal(v.valid, true);
  assert.equal(v.payoutAmount, 8.455);
  assert.equal(v.nullifier, r.nullifier);
  // Public signals contain no exact views (1691) or US bps (5500)
  assert.ok(!r.publicSignals.includes("1691") && !r.publicSignals.includes("5500"));
});

test("below minimum views cannot generate a proof", async () => {
  await assert.rejects(
    proveClaim(campaign, { clipUrl: clip(222), views: 300, usViewPercent: 55, secret: "1" }),
    /PROOF_GENERATION_FAILED/);
});

test("US share too low cannot generate a proof", async () => {
  await assert.rejects(
    proveClaim(campaign, { clipUrl: clip(333), views: 5000, usViewPercent: 20, secret: "1" }),
    /PROOF_GENERATION_FAILED/);
});

test("capped payout proof verifies at campaign max", async () => {
  const r = await proveClaim(campaign, { clipUrl: clip(444), views: 900000, usViewPercent: 70, secret: "42" });
  assert.equal(r.payoutMilli, 750000);
  assert.equal((await verifyClaim(campaign, r.proof, r.publicSignals)).valid, true);
});

test("tampered payout in public signals fails verification", async () => {
  const r = await proveClaim(campaign, { clipUrl: clip(555), views: 1691, usViewPercent: 55, secret: "7" });
  const signals = [...r.publicSignals];
  signals[6] = "750000"; // inflate payout to cap
  const v = await verifyClaim(campaign, r.proof, signals);
  assert.equal(v.valid, false);
  assert.equal(v.reason, "INVALID_PROOF");
});

test("proof against easier campaign params is rejected here", async () => {
  const easy = { ...campaign, id: "easy", minViews: 10, minUsViewPercent: 1 };
  const r = await proveClaim(easy, { clipUrl: clip(666), views: 50, usViewPercent: 5, secret: "7" });
  const v = await verifyClaim(campaign, r.proof, r.publicSignals);
  assert.equal(v.valid, false);
  assert.equal(v.reason, "PARAMS_MISMATCH");
});

test("same clip + secret + campaign gives same nullifier (replay detectable)", async () => {
  const a = await proveClaim(campaign, { clipUrl: clip(777), views: 1691, usViewPercent: 55, secret: "99" });
  const b = await proveClaim(campaign, { clipUrl: clip(777), views: 2000, usViewPercent: 60, secret: "99" });
  assert.equal(a.nullifier, b.nullifier);
  assert.equal(decodePublicSignals(a.publicSignals).nullifier, a.nullifier);
  const other = await proveClaim(campaign, { clipUrl: clip(778), views: 1691, usViewPercent: 55, secret: "99" });
  assert.notEqual(a.nullifier, other.nullifier);
});

test("boundary: 39.996% US does not round up to the 40% gate", async () => {
  await assert.rejects(
    proveClaim(campaign, { clipUrl: clip(888), views: 5000, usViewPercent: 39.996, secret: "1" }),
    /PROOF_GENERATION_FAILED/);
});

test("boundary: exactly 40% US and exactly minimum views pass", async () => {
  const r = await proveClaim(campaign, { clipUrl: clip(889), views: 1000, usViewPercent: 40, secret: "1" });
  assert.equal(r.payoutMilli, 5000);
  assert.equal((await verifyClaim(campaign, r.proof, r.publicSignals)).valid, true);
});

test("invalid inputs fail clearly, not as proof failures", async () => {
  await assert.rejects(
    proveClaim(campaign, { clipUrl: clip(890), views: 1691.5, usViewPercent: 55, secret: "1" }),
    /INVALID_INPUT: views/);
  await assert.rejects(
    proveClaim(campaign, { clipUrl: clip(891), views: 1691, usViewPercent: 101, secret: "1" }),
    /INVALID_INPUT: US/);
  await assert.rejects(
    proveClaim(campaign, { clipUrl: clip(892), views: 1691, usViewPercent: 55, secret: "abc" }),
    /INVALID_INPUT: secret/);
});
