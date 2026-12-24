const $ = (id) => document.getElementById(id);
let campaigns = [], evaluationId = null, clipSeq = 1;

async function load() {
  campaigns = (await (await fetch("/api/campaigns")).json()).campaigns;
  $("campaign").innerHTML = campaigns.map(c => `<option value="${c.id}">${c.title} — ${c.brand}</option>`).join("");
  showRules();
  const { accounts } = await (await fetch("/api/accounts")).json();
  $("accounts").innerHTML = accounts.map(a =>
    `${a.label}: <a href="${a.explorer}" target="_blank">${a.publicKey}</a> · ${a.balance.toLocaleString()} test XLM`).join("<br>");
}
function campaign() { return campaigns.find(c => c.id === $("campaign").value); }
function showRules() {
  const c = campaign(); if (!c) return;
  $("rules").innerHTML = `<b>$${c.ratePer1000} per 1,000 views</b> · minimum ${c.minViews} views · max payout $${c.maxPayout}
    · ≥${c.minUsViewPercent}% US views · caption must include ${c.requiredHashtags.join(" ")} ${c.requiredMention}
    · submit link within ${c.submitWithinMinutes} min of posting`;
  $("caption").value = `Great clip ${c.requiredHashtags.join(" ")} ${c.requiredMention}`;
}
$("campaign").onchange = showRules;

document.querySelectorAll("[data-preset]").forEach(b => b.onclick = () => {
  const p = b.dataset.preset;
  $("clipUrl").value = `https://www.tiktok.com/@clipvault5029/video/70000000000000000${++clipSeq}`;
  if (p === "reject") { $("views").value = 300; $("likes").value = 12; $("us").value = 20; }
  if (p === "flag") { $("views").value = 5000; $("likes").value = 4000; $("us").value = 60; }
  if (p === "big") { $("views").value = 900000; $("likes").value = 40000; $("us").value = 70; $("postedAgo").value = 600; $("submitAfter").value = 15; }
  if (p !== "big") { $("postedAgo").value = 20; $("submitAfter").value = 10; }
});

$("evaluate").onclick = async () => {
  const now = Date.now();
  const posted = now - Number($("postedAgo").value) * 60000;
  const submission = {
    clipUrl: $("clipUrl").value, caption: $("caption").value,
    views: Number($("views").value), likes: Number($("likes").value),
    usViewPercent: Number($("us").value),
    postedAt: new Date(posted).toISOString(),
    submittedAt: new Date(posted + Number($("submitAfter").value) * 60000).toISOString(),
  };
  const r = await (await fetch("/api/evaluate", { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ campaignId: $("campaign").value, submission }) })).json();
  evaluationId = r.evaluationId;
  const cls = r.status === "APPROVED" ? "ok" : r.status === "FLAGGED" ? "warn" : "bad";
  $("decision").innerHTML = `<h3 class="${cls}">${r.status}</h3>
    <p>Payout: <b>${r.payout.amount}</b> (raw ${r.payout.raw}${r.payout.capApplied ? ", capped at campaign max" : ""}) — paid 1:1 in testnet XLM for this demo</p>
    <ul>${r.checks.map(c => `<li class="${c.pass ? "ok" : "bad"}">${c.pass ? "✓" : "✗"} ${c.code} — ${c.detail}</li>`).join("")}</ul>
    <p>Evidence hash: <code>${r.evidenceHash}</code></p>`;
  $("pay").disabled = r.status !== "APPROVED";
  $("receipt").textContent = "Payout receipt will appear here.";
};

$("pay").onclick = async () => {
  $("pay").disabled = true; $("receipt").textContent = "Creating claimable balance on Stellar testnet, then claiming…";
  const res = await fetch("/api/payout", { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ evaluationId }) });
  const r = await res.json();
  if (!res.ok) { $("receipt").innerHTML = `<span class="bad">${r.error}</span>`; return; }
  const x = r.receipt;
  $("receipt").innerHTML = `<h3 class="ok">✅ Paid ${x.amount} ${x.asset}</h3>
    <p>Brand → clipper via claimable balance <code>${x.claimableBalanceId}</code></p>
    <p>Create tx: <a href="${x.createExplorer}" target="_blank">${x.createTxHash}</a> (ledger ${x.createLedger})</p>
    <p>Claim tx: <a href="${x.claimExplorer}" target="_blank">${x.claimTxHash}</a> (ledger ${x.claimLedger})</p>
    <p>Evidence hash bound in both tx memos: <code>${x.evidenceHash}</code></p>`;
};
load();
