const $ = (id) => document.getElementById(id);
let campaigns = [], current = null, claimId = null, clipSeq = 1;

async function load() {
  campaigns = (await (await fetch("/api/campaigns")).json()).campaigns;
  $("campaign").innerHTML = campaigns.map(c => `<option value="${c.id}">${c.title} — ${c.brand}</option>`).join("");
  showRules();
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch("/api/accounts");
      if (!r.ok) throw new Error("accounts " + r.status);
      const { accounts } = await r.json();
      if (!accounts?.length) throw new Error("accounts empty");
      $("accounts").innerHTML = accounts.map(a =>
        `${a.label}: <a href="${a.explorer}" target="_blank">${a.publicKey}</a> · ${a.balance.toLocaleString()} test XLM`).join("<br>");
      break;
    } catch {
      if (i == 2) $("accounts").textContent = "Testnet accounts are waking up — refresh in a few seconds.";
      else await new Promise(resolve => setTimeout(resolve, 2000));
    }
  }
}
function campaign() { return campaigns.find(c => c.id === $("campaign").value); }
function showRules() {
  const c = campaign(); if (!c) return;
  $("rules").innerHTML = `<b>$${c.ratePer1000} per 1,000 views</b> · minimum ${c.minViews} views · max payout $${c.maxPayout}
    · ≥${c.minUsViewPercent}% US views · caption must include ${c.requiredHashtags.join(" ")} ${c.requiredMention}
    · submit link within ${c.submitWithinMinutes} min of posting`;
}
$("campaign").onchange = showRules;

document.querySelectorAll("[data-preset]").forEach(b => b.onclick = () => {
  const p = b.dataset.preset;
  $("clipUrl").value = `https://www.tiktok.com/@clipvault5029/video/70000000000000000${++clipSeq}`;
  if (p === "below") { $("views").value = 300; $("us").value = 55; }
  if (p === "lowus") { $("views").value = 5000; $("us").value = 20; }
  if (p === "big") { $("views").value = 900000; $("us").value = 70; }
  if (p === "valid") { $("views").value = 1691; $("us").value = 55; }
});

const short = (s) => String(s).slice(0, 18) + "…";

$("prove").onclick = async () => {
  $("proofBox").textContent = "Generating Groth16 proof (private metrics stay on clipper side)…";
  const res = await fetch("/api/prove", { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ campaignId: $("campaign").value, clipUrl: $("clipUrl").value,
      views: Number($("views").value), usViewPercent: Number($("us").value), secret: $("secret").value }) });
  const r = await res.json();
  if (!res.ok) {
    current = null;
    $("proofBox").innerHTML = `<span class="bad">✗ Proof generation failed.</span> ${r.error}<br>
      A clip that breaks the rules cannot produce a valid proof — there is nothing to submit.`;
    $("claim").disabled = $("replay").disabled = $("tamper").disabled = true;
    return;
  }
  current = r;
  $("proofBox").innerHTML = `<span class="ok">✓ ZK proof generated</span> (Groth16, BN254)<br>
    Public payout: <b>${r.payoutMilli / 1000}</b> · Nullifier: <code>${short(r.nullifier)}</code><br>
    Exact views / US% / handle are <b>not</b> in the proof or public signals.`;
  $("claim").disabled = $("replay").disabled = $("tamper").disabled = false;
  $("decision").textContent = "Proof ready. Submit it to the brand.";
};

async function submitClaim(proof, publicSignals, label) {
  const res = await fetch("/api/claims", { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ campaignId: $("campaign").value, proof, publicSignals }) });
  const r = await res.json();
  if (!res.ok) {
    $("decision").innerHTML = `<h3 class="bad">FAIL — ${r.reason || "ERROR"}</h3><p>${label}: ${r.message || r.error}</p>`;
    return;
  }
  claimId = r.claimId;
  $("decision").innerHTML = `<h3 class="ok">PASS</h3>
    <p>${r.message}</p>
    <p>Payout: <b>${r.payoutAmount}</b> (paid 1:1 in testnet XLM for this demo)</p>
    <p>Nullifier: <code>${short(r.nullifier)}</code> · Evidence hash: <code>${short(r.evidenceHash)}</code></p>
    <p class="muted">Brand learned nothing about exact views, US share, or handle.</p>`;
  $("pay").disabled = false;
  $("receipt").textContent = "Payout receipt will appear here.";
}
$("claim").onclick = () => current && submitClaim(current.proof, current.publicSignals, "Claim");
$("replay").onclick = () => current && submitClaim(current.proof, current.publicSignals, "Replay attempt");
$("tamper").onclick = () => {
  if (!current) return;
  const signals = [...current.publicSignals];
  signals[6] = "750000"; // try to inflate payout to the cap
  submitClaim(current.proof, signals, "Tampered claim");
};

$("pay").onclick = async () => {
  $("pay").disabled = true; $("receipt").textContent = "Creating claimable balance on Stellar testnet, then claiming…";
  const res = await fetch("/api/payout", { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ claimId }) });
  const r = await res.json();
  if (!res.ok) { $("receipt").innerHTML = `<span class="bad">${r.error}</span>`; $("pay").disabled = false; return; }
  const x = r.receipt;
  $("receipt").innerHTML = `<h3 class="ok">✅ Paid ${x.amount} ${x.asset}</h3>
    <p>Brand → clipper via claimable balance <code>${short(x.claimableBalanceId)}</code></p>
    <p>Create tx: <a href="${x.createExplorer}" target="_blank">${x.createTxHash}</a> (ledger ${x.createLedger})</p>
    <p>Claim tx: <a href="${x.claimExplorer}" target="_blank">${x.claimTxHash}</a> (ledger ${x.claimLedger})</p>
    <p>Evidence hash (bound to nullifier + payout) in both tx memos: <code>${x.evidenceHash}</code></p>`;
};
load();
