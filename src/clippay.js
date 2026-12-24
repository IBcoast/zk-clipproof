import { createHash } from "node:crypto";

export const REASONS = {
  OK: "All campaign gates passed",
  INVALID_URL: "Clip URL is missing or not a valid http(s) URL",
  DUPLICATE_CLIP: "This clip URL was already submitted to the campaign",
  BELOW_MIN_VIEWS: "Views are below the campaign minimum",
  US_VIEWS_TOO_LOW: "US-view share is below the campaign requirement",
  MISSING_HASHTAG: "Caption is missing a required hashtag",
  MISSING_MENTION: "Caption is missing the required brand mention",
  OUTSIDE_WINDOW: "Clip was posted outside the campaign window",
  SUBMITTED_LATE: "Clip link was submitted after the allowed submission window",
  ANOMALY_ENGAGEMENT: "Engagement ratio looks anomalous; held for manual review",
  ANOMALY_VELOCITY: "View velocity looks anomalous; held for manual review",
};

export function normalizeClipUrl(raw) {
  try {
    const u = new URL(String(raw).trim());
    if (!/^https?:$/.test(u.protocol)) return null;
    u.hash = "";
    for (const p of [...u.searchParams.keys()]) {
      if (/^(utm_|is_from_webapp|sender_device|_r|_t)/i.test(p)) u.searchParams.delete(p);
    }
    u.hostname = u.hostname.toLowerCase().replace(/^www\./, "");
    u.pathname = u.pathname.replace(/\/+$/, "") || "/";
    return u.toString().replace(/\/$/, "");
  } catch { return null; }
}

export const sha256 = (s) => createHash("sha256").update(String(s)).digest("hex");
export const clipHash = (url) => { const n = normalizeClipUrl(url); return n ? sha256(n) : null; };

/** Payout in campaign currency units, capped. Rounded down to 3dp (mills). */
export function calculatePayout(campaign, views) {
  const raw = (Number(views) / 1000) * Number(campaign.ratePer1000);
  const capped = Math.min(raw, Number(campaign.maxPayout));
  return {
    raw: round3(raw),
    amount: round3(capped),
    capApplied: raw > Number(campaign.maxPayout),
  };
}
const round3 = (n) => Math.floor(n * 1000) / 1000;

export function anomalyFlags(campaign, s) {
  const flags = [];
  const views = Number(s.views) || 0, likes = Number(s.likes) || 0;
  const ratio = views > 0 ? likes / views : 0;
  const maxRatio = campaign.anomaly?.maxLikeRatio ?? 0.35;
  const minRatio = campaign.anomaly?.minLikeRatio ?? 0.001;
  if (views >= 500 && (ratio > maxRatio || ratio < minRatio)) {
    flags.push({ code: "ANOMALY_ENGAGEMENT", detail: `likes/views=${ratio.toFixed(4)} outside [${minRatio}, ${maxRatio}]` });
  }
  const evaluatedAt = Date.parse(s.evaluatedAt) || Date.now();
  const hours = Math.max(0.01, (evaluatedAt - Date.parse(s.postedAt)) / 3.6e6);
  const vph = views / hours;
  const maxVph = campaign.anomaly?.maxViewsPerHour ?? 250000;
  if (Number.isFinite(vph) && vph > maxVph) {
    flags.push({ code: "ANOMALY_VELOCITY", detail: `${Math.round(vph).toLocaleString()} views/hour exceeds ${maxVph.toLocaleString()}` });
  }
  return flags;
}

/**
 * Evaluate one submission against campaign rules.
 * seenHashes: Set of clipHash values already submitted to this campaign.
 * Returns {status: APPROVED|REJECTED|FLAGGED, checks[], reasons[], payout, evidenceHash}
 */
export function evaluateSubmission(campaign, submission, seenHashes = new Set()) {
  const checks = [];
  const add = (code, pass, detail) => checks.push({ code, pass, detail });
  const s = submission;
  const normalized = normalizeClipUrl(s.clipUrl);
  const hash = normalized ? sha256(normalized) : null;

  add("INVALID_URL", !!normalized, normalized || "unparseable URL");
  if (normalized) add("DUPLICATE_CLIP", !seenHashes.has(hash), `clipHash=${hash.slice(0, 16)}…`);

  const views = Number(s.views);
  add("BELOW_MIN_VIEWS", Number.isFinite(views) && views >= campaign.minViews,
    `${views} views vs minimum ${campaign.minViews}`);

  const us = Number(s.usViewPercent);
  add("US_VIEWS_TOO_LOW", Number.isFinite(us) && us >= campaign.minUsViewPercent,
    `${us}% US views vs required ${campaign.minUsViewPercent}%`);

  const caption = String(s.caption || "").toLowerCase();
  for (const tag of campaign.requiredHashtags || []) {
    add("MISSING_HASHTAG", caption.includes(tag.toLowerCase()), `requires ${tag}`);
  }
  if (campaign.requiredMention) {
    add("MISSING_MENTION", caption.includes(campaign.requiredMention.toLowerCase()),
      `requires ${campaign.requiredMention}`);
  }

  const posted = Date.parse(s.postedAt), submitted = Date.parse(s.submittedAt);
  const start = Date.parse(campaign.startsAt), end = Date.parse(campaign.endsAt);
  add("OUTSIDE_WINDOW", posted >= start && posted <= end,
    `posted ${s.postedAt}, campaign ${campaign.startsAt} → ${campaign.endsAt}`);
  const mins = (submitted - posted) / 60000;
  add("SUBMITTED_LATE", Number.isFinite(mins) && mins >= 0 && mins <= campaign.submitWithinMinutes,
    `submitted ${Math.round(mins)} min after posting, limit ${campaign.submitWithinMinutes} min`);

  const flags = anomalyFlags(campaign, s);
  for (const f of flags) add(f.code, false, f.detail);

  const hardFail = checks.filter(c => !c.pass && !c.code.startsWith("ANOMALY_"));
  const payout = calculatePayout(campaign, views || 0);
  const status = hardFail.length ? "REJECTED" : flags.length ? "FLAGGED" : "APPROVED";

  const evidence = {
    campaignId: campaign.id, clipUrl: normalized, clipHash: hash,
    views, likes: Number(s.likes) || 0, usViewPercent: us,
    postedAt: s.postedAt, submittedAt: s.submittedAt,
    payoutAmount: status === "APPROVED" ? payout.amount : 0,
    status, reasonCodes: checks.filter(c => !c.pass).map(c => c.code),
  };
  return {
    status, checks, flags,
    reasons: checks.filter(c => !c.pass).map(c => ({ code: c.code, message: REASONS[c.code], detail: c.detail })),
    payout: status === "APPROVED" ? payout : { ...payout, amount: 0 },
    clipHash: hash, normalizedUrl: normalized,
    evidence, evidenceHash: sha256(JSON.stringify(evidence)),
  };
}

export const seedCampaigns = () => {
  const now = Date.now();
  const iso = (t) => new Date(t).toISOString();
  return [{
    id: "cloud-girl-clipping",
    brand: "Viva Kids Films (demo)",
    title: "Cloud Girl Movie Clipping",
    ratePer1000: 3.5, minViews: 715, maxPayout: 500,
    minUsViewPercent: 40,
    requiredHashtags: ["#CloudGirl"], requiredMention: "@vivakidsfilms",
    submitWithinMinutes: 30,
    startsAt: iso(now - 7 * 864e5), endsAt: iso(now + 14 * 864e5),
    anomaly: { maxLikeRatio: 0.35, minLikeRatio: 0.001, maxViewsPerHour: 250000 },
  }, {
    id: "indie-game-launch",
    brand: "Pixel Forge (demo)",
    title: "Indie Game Launch Clips",
    ratePer1000: 5, minViews: 1000, maxPayout: 250,
    minUsViewPercent: 25,
    requiredHashtags: ["#PixelForge"], requiredMention: "@pixelforge",
    submitWithinMinutes: 60,
    startsAt: iso(now - 3 * 864e5), endsAt: iso(now + 10 * 864e5),
    anomaly: { maxLikeRatio: 0.4, minLikeRatio: 0.001, maxViewsPerHour: 400000 },
  }];
};
