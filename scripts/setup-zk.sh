#!/usr/bin/env bash
# Regenerate the ZK artifacts in zk/ from circuits/clipproof.circom.
# Requires: circom 2.1.9 binary (https://github.com/iden3/circom/releases)
# on PATH or CIRCOM=/path/to/circom, plus `npm install` (snarkjs, circomlib).
# NOTE: this is a single-party demo trusted setup. A production deployment
# must use a multi-party ceremony (or a universal-setup proof system).
set -euo pipefail
cd "$(dirname "$0")/.."
CIRCOM="${CIRCOM:-circom}"
B="$(mktemp -d)"
trap 'rm -rf "$B"' EXIT

"$CIRCOM" circuits/clipproof.circom --r1cs --wasm -o "$B" -l node_modules
npx snarkjs powersoftau new bn128 12 "$B/pot0.ptau"
npx snarkjs powersoftau contribute "$B/pot0.ptau" "$B/pot1.ptau" --name="zk-clipproof demo" -e="$(head -c 64 /dev/urandom | base64)"
npx snarkjs powersoftau prepare phase2 "$B/pot1.ptau" "$B/pot_final.ptau"
npx snarkjs groth16 setup "$B/clipproof.r1cs" "$B/pot_final.ptau" "$B/clipproof_0.zkey"
npx snarkjs zkey contribute "$B/clipproof_0.zkey" "$B/clipproof_final.zkey" --name="zk-clipproof demo" -e="$(head -c 64 /dev/urandom | base64)"
npx snarkjs zkey export verificationkey "$B/clipproof_final.zkey" "$B/verification_key.json"

mkdir -p zk
cp "$B/clipproof_js/clipproof.wasm" zk/clipproof.wasm
cp "$B/clipproof_final.zkey" zk/clipproof_final.zkey
cp "$B/verification_key.json" zk/verification_key.json
echo "Wrote zk/clipproof.wasm, zk/clipproof_final.zkey, zk/verification_key.json"
