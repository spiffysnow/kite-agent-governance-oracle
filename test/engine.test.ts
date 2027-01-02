import assert from "assert";
import { AgentGovernanceOracle } from "../src/core/engine";
import { X402PaymentHandler } from "../src/x402/client";
import { X402PaymentRequirement } from "../src/types";

/**
 * Determine whether an x402 payment requirement has expired.
 *
 * A requirement is considered expired if its `expiry` field is missing,
 * non-numeric, non-finite, or less than or equal to `now`. Callers rely on
 * this fail-closed behavior so malformed requirements can never be accepted
 * as still valid.
 *
 * @param requirement - The x402 payment requirement to inspect.
 * @param now - Current timestamp in milliseconds; defaults to `Date.now()`.
 * @returns `true` when the requirement is expired or has an invalid expiry.
 */
function isExpired(requirement: X402PaymentRequirement, now: number = Date.now()): boolean {
  if (typeof requirement.expiry !== "number" || !Number.isFinite(requirement.expiry)) {
    return true;
  }
  return requirement.expiry <= now;
}

/**
 * Execute the end-to-end test suite for kite-agent-governance-oracle.
 *
 * Covers three flows:
 * 1. Operation processing creates a `PENDING` record with an `op_` prefixed id.
 * 2. x402 receipt generation and verification for valid, expired, and
 *    malformed payment requirements (expired/malformed must not verify).
 * 3. Processing an operation with a verified receipt transitions it to
 *    `VERIFIED` and updates aggregate engine stats.
 */
function runTests() {
  console.log("Running test suite for kite-agent-governance-oracle...");

  const config = {
    agentId: "test-agent-001",
    accountAddress: "0x1111111111111111111111111111111111111111",
    rpcEndpoint: "https://rpc-testnet.gokite.ai",
    settlementThreshold: 1000000n,
    timeoutMs: 5000,
  };

  const engine = new AgentGovernanceOracle(config, "mock-private-key-12345");
  engine.initialize();

  // Test 1: Operation processing
  const op = engine.processOperation({ action: "test_inference", query: "kite-protocol" });
  assert.strictEqual(op.status, "PENDING");
  assert.ok(op.id.startsWith("op_"));

  // Test 2: x402 receipt generation & verification
  const handler = new X402PaymentHandler("test-key", config.accountAddress);
  const requirement: X402PaymentRequirement = {
    scheme: "x402",
    network: "kite-testnet",
    chainId: 2368,
    payee: "0x2222222222222222222222222222222222222222",
    amount: 500000n,
    tokenAddress: "0x0000000000000000000000000000000000000000",
    nonce: "nonce-9988",
    expiry: Date.now() + 60000,
  };

  assert.strictEqual(isExpired(requirement), false);

  const receipt = handler.generateReceipt(requirement);
  assert.strictEqual(receipt.payer, config.accountAddress);
  assert.ok(handler.verifyReceipt(receipt, requirement));

  // Test 2b: Expired requirement must not verify
  const expiredRequirement: X402PaymentRequirement = {
    ...requirement,
    nonce: "nonce-expired",
    expiry: Date.now() - 1000,
  };
  assert.strictEqual(isExpired(expiredRequirement), true);
  const expiredReceipt = handler.generateReceipt(expiredRequirement);
  assert.strictEqual(handler.verifyReceipt(expiredReceipt, expiredRequirement), false);

  // Test 2c: Missing/non-numeric expiry must be treated as expired
  const malformedRequirement: X402PaymentRequirement = {
    ...requirement,
    nonce: "nonce-malformed",
    expiry: undefined as unknown as number,
  };
  assert.strictEqual(isExpired(malformedRequirement), true);
  const malformedReceipt = handler.generateReceipt(malformedRequirement);
  assert.strictEqual(handler.verifyReceipt(malformedReceipt, malformedRequirement), false);

  // Test 3: Verified operation processing
  const verifiedOp = engine.processOperation({ action: "paid_execution" }, receipt);
  assert.strictEqual(verifiedOp.status, "VERIFIED");

  const stats = engine.getStats();
  assert.strictEqual(stats.totalRecords, 2);
  assert.strictEqual(stats.verifiedCount, 1);

  console.log("✅ All kite-agent-governance-oracle test assertions passed successfully!");
}

runTests();
