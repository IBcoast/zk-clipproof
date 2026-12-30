import { test } from "node:test";
import assert from "node:assert/strict";
import { seedCampaigns, evaluateSubmission, calculatePayout, clipHash, normalizeClipUrl } from "../src/clippay.js";

const campaign = seedCampaigns()[0];
const good = (over = {}) => {
  const posted = Date.now() - 20 * 60000;
  return {
    clipUrl: "https://www.tiktok.com/@clipvault5029/video/111",
    caption: "She can fly #CloudGirl @vivakidsfilms",
    views: 1691, likes: 100, usViewPercent: 55,
    postedAt: new Date(posted).toISOString(),
    submittedAt: new Date(posted + 10 * 60000).toISOString(),
    ...over,
  };
};
const codes = (r) => r.reasons.map(x => x.code);

test("approves a clip that passes every gate, payout = views/1000 * rate", () => {
  const r = evaluateSubmission(campaign, good());
  assert.equal(r.status, "APPROVED");
  assert.equal(r.payout.amount, 8.455); // 1691/1000 * 5
  assert.match(r.evidenceHash, /^[0-9a-f]{64}$/);
});

test("payout is capped at campaign max", () => {
  assert.deepEqual(calculatePayout(campaign, 900000), { raw: 4500, amount: 750, capApplied: true });
  const r = evaluateSubmission(campaign, good({ views: 900000, likes: 40000,
    postedAt: new Date(Date.now() - 600 * 60000).toISOString(),
    submittedAt: new Date(Date.now() - 585 * 60000).toISOString() }));
  assert.equal(r.status, "APPROVED"); assert.equal(r.payout.amount, 750);
});

test("rejects below minimum views and low US share", () => {
  const r = evaluateSubmission(campaign, good({ views: 300, usViewPercent: 20 }));
  assert.equal(r.status, "REJECTED");
  assert.ok(codes(r).includes("BELOW_MIN_VIEWS") && codes(r).includes("US_VIEWS_TOO_LOW"));
  assert.equal(r.payout.amount, 0);
});

test("rejects missing hashtag / mention", () => {
  const r = evaluateSubmission(campaign, good({ caption: "nice movie" }));
  assert.ok(codes(r).includes("MISSING_HASHTAG") && codes(r).includes("MISSING_MENTION"));
});

test("rejects late submission and outside window", () => {
  const posted = Date.now() - 3 * 3600000;
  const late = evaluateSubmission(campaign, good({
    postedAt: new Date(posted).toISOString(),
    submittedAt: new Date(posted + 90 * 60000).toISOString() }));
  assert.ok(codes(late).includes("SUBMITTED_LATE"));
  const old = Date.now() - 30 * 864e5;
  const outside = evaluateSubmission(campaign, good({
    postedAt: new Date(old).toISOString(),
    submittedAt: new Date(old + 10 * 60000).toISOString() }));
  assert.ok(codes(outside).includes("OUTSIDE_WINDOW"));
});

test("duplicate clip URL is rejected, tracking params do not evade it", () => {
  const seen = new Set([clipHash(good().clipUrl)]);
  const r = evaluateSubmission(campaign,
    good({ clipUrl: "https://tiktok.com/@clipvault5029/video/111/?utm_source=share&_r=1" }), seen);
  assert.equal(r.status, "REJECTED"); assert.ok(codes(r).includes("DUPLICATE_CLIP"));
  assert.equal(normalizeClipUrl("not a url"), null);
});

test("anomalous engagement is flagged for review, not paid", () => {
  const r = evaluateSubmission(campaign, good({ views: 5000, likes: 4000 }));
  assert.equal(r.status, "FLAGGED");
  assert.ok(codes(r).includes("ANOMALY_ENGAGEMENT")); assert.equal(r.payout.amount, 0);
});

test("anomalous view velocity is flagged", () => {
  const posted = Date.now() - 5 * 60000;
  const r = evaluateSubmission(campaign, good({ views: 100000, likes: 5000,
    postedAt: new Date(posted).toISOString(),
    submittedAt: new Date(posted + 5 * 60000).toISOString() }));
  assert.equal(r.status, "FLAGGED"); assert.ok(codes(r).includes("ANOMALY_VELOCITY"));
});
