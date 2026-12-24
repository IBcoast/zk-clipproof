pragma circom 2.1.9;

include "circomlib/circuits/comparators.circom";
include "circomlib/circuits/bitify.circom";
include "circomlib/circuits/poseidon.circom";

// ZK ClipProof claim circuit (Groth16 / BN254).
//
// Private (clipper only): views, usBps, secret, remainder, capped.
// Public (brand sees): campaign parameters, payoutMilli, nullifier,
//   campaignId, clipHash.
//
// Proves, without revealing views / US share / handle:
//   1. views >= minViews
//   2. minUsBps <= usBps <= 10000
//   3. payoutMilli is exactly floor(views * rateMilli / 1000), capped at
//      maxPayoutMilli (rateMilli = milli-units paid per 1,000 views)
//   4. nullifier = Poseidon(secret, campaignId, clipHash)  (anti-replay)
//
// It does NOT prove the metrics are true (no platform attestation yet);
// it proves the claimed private metrics satisfy the campaign rules and
// that the payout arithmetic is correct. See README "Honest scope".
template ClipProof() {
    // ---- public inputs ----
    signal input minViews;
    signal input minUsBps;
    signal input rateMilli;
    signal input maxPayoutMilli;
    signal input campaignId;
    signal input clipHash;
    signal input payoutMilli;
    signal input nullifier;

    // ---- private inputs ----
    signal input views;
    signal input usBps;
    signal input secret;
    signal input remainder;
    signal input capped;

    // ---- range bounds (prevent field-overflow tricks) ----
    component viewsBits = Num2Bits(31);
    viewsBits.in <== views;
    component usBits = Num2Bits(14);
    usBits.in <== usBps;
    component secretBits = Num2Bits(128);
    secretBits.in <== secret;
    component payoutBits = Num2Bits(32);
    payoutBits.in <== payoutMilli;
    component rateBits = Num2Bits(20);
    rateBits.in <== rateMilli;
    component maxBits = Num2Bits(32);
    maxBits.in <== maxPayoutMilli;
    component minViewsBits = Num2Bits(31);
    minViewsBits.in <== minViews;
    component minUsBits = Num2Bits(14);
    minUsBits.in <== minUsBps;

    // ---- 1. views >= minViews ----
    component geViews = GreaterEqThan(32);
    geViews.in[0] <== views;
    geViews.in[1] <== minViews;
    geViews.out === 1;

    // ---- 2. minUsBps <= usBps <= 10000 ----
    component geUs = GreaterEqThan(14);
    geUs.in[0] <== usBps;
    geUs.in[1] <== minUsBps;
    geUs.out === 1;
    component leUs = LessEqThan(14);
    leUs.in[0] <== usBps;
    leUs.in[1] <== 10000;
    leUs.out === 1;

    // ---- 3. payout arithmetic, with cap ----
    capped * (capped - 1) === 0;

    signal gross;
    gross <== views * rateMilli;

    component remLt = LessThan(10);
    remLt.in[0] <== remainder;
    remLt.in[1] <== 1000;
    remLt.out === 1;
    component remBits = Num2Bits(10);
    remBits.in <== remainder;

    // Uncapped: gross == payoutMilli * 1000 + remainder, 0 <= remainder < 1000
    signal uncappedEq;
    uncappedEq <== gross - payoutMilli * 1000 - remainder;
    (1 - capped) * uncappedEq === 0;

    // Capped: payoutMilli == maxPayoutMilli and gross >= maxPayoutMilli * 1000
    signal capDiff;
    capDiff <== payoutMilli - maxPayoutMilli;
    capped * capDiff === 0;

    signal capThreshold;
    capThreshold <== maxPayoutMilli * 1000;
    component geCap = GreaterEqThan(52);
    geCap.in[0] <== gross;
    geCap.in[1] <== capThreshold;
    capped * (1 - geCap.out) === 0;

    // Payout never exceeds the cap, capped or not.
    component lePayout = LessEqThan(32);
    lePayout.in[0] <== payoutMilli;
    lePayout.in[1] <== maxPayoutMilli;
    lePayout.out === 1;

    // ---- 4. anti-replay nullifier ----
    component poseidon = Poseidon(3);
    poseidon.inputs[0] <== secret;
    poseidon.inputs[1] <== campaignId;
    poseidon.inputs[2] <== clipHash;
    nullifier === poseidon.out;
}

component main {public [minViews, minUsBps, rateMilli, maxPayoutMilli, campaignId, clipHash, payoutMilli, nullifier]} = ClipProof();
