# kite-agent-governance-oracle

[![KiteAI Ecosystem](https://img.shields.io/badge/Ecosystem-KiteAI-blue.svg)](https://gokite.ai)
[![Protocol](https://img.shields.io/badge/Protocol-x402-purple.svg)](https://x402.org)
[![Network](https://img.shields.io/badge/Network-Kite_Testnet_(2368)-green.svg)](https://rpc-testnet.gokite.ai)
[![License](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

> Automated DAO Proposal Sentiment Analyzer and Autonomous Execution Delegate Bot

---

## 🌟 Overview

**`kite-agent-governance-oracle`** is an open-source, production-grade protocol component designed for the **KiteAI** autonomous agent economy. Built directly on top of the **HTTP 402 (x402)** micro-settlement standard and Kite Chain (`eip155:2368`), this module provides seamless, cryptographic payment verification, state synchronization, and verifiable computation for decentralized AI agents.

### 🎯 Key Highlights
* **Native x402 Integration**: Out-of-the-box support for RFC-compliant HTTP 402 payment challenges and instantaneous signed receipt generation.
* **Autonomous Agent Readiness**: Designed for unattended AI worker swarms, orchestrators, and automated DeFi / DePIN pipelines.
* **Tamper-Resistant Verification**: Cryptographically anchored digests ensuring data integrity across high-concurrency RPC invocations.
* **Zero External Bloat**: Clean TypeScript architecture with minimal dependencies, optimized for edge nodes and serverless runtimes.

---

## 🏗️ Architecture

```
[ AI Agent Client / Consumer ]
            |
            | 1. HTTP Request (No Payment)
            v
[ AgentGovernanceOracle Gateway ]
            |
            | 2. HTTP 402 Payment Required (WWW-Authenticate: x402 ...)
            v
[ Client signs x402 Receipt (Kite Chain) ]
            |
            | 3. Retry with X-Payment-Receipt: <signature>
            v
[ AgentGovernanceOracle Verified Execution & State Anchor ]
```

### 🔍 How Verification Works

Every protected operation follows the same three-step handshake, so integrators can reason about it deterministically:

1. **Challenge** — An unpaid request receives `402 Payment Required` with an `x402` challenge describing the required amount and settlement account.
2. **Receipt** — The client signs the challenge on Kite Chain and replays the request with the signature in the `X-Payment-Receipt` header. The header must contain exactly one non-empty signature value; empty, whitespace-only, or duplicated receipt headers are rejected before any operation runs.
3. **Anchor** — `AgentGovernanceOracle` verifies the receipt, executes the operation, and returns a `payloadDigest` that commits to the request parameters and result.

Assert on `result.payloadDigest` when you need an auditable, tamper-evident reference for a completed operation. A `payloadDigest` is only produced for verified executions — treat a missing digest as a failed verification rather than a successful no-op.

### 🛡️ Failure Handling

Each handshake step fails closed, so clients can branch on the outcome without guessing:

* **Challenge** — A missing or expired challenge is never treated as paid; the gateway re-issues `402 Payment Required`.
* **Receipt** — A malformed, empty, or duplicated `X-Payment-Receipt` header is rejected with a client error and no state change.
* **Anchor** — If verification cannot complete within `timeoutMs`, the operation is aborted and no digest is returned.

---

## 📦 Installation

```bash
# Clone the repository
git clone https://github.com/spiffysnow/kite-agent-governance-oracle.git
cd kite-agent-governance-oracle

# Install dependencies
npm install
```

---

## 🚀 Quick Start

```typescript
import { AgentGovernanceOracle, X402PaymentHandler } from "@spiffysnow/kite-agent-governance-oracle";

// 1. Configure the Agent
const config = {
  agentId: "agent-alpha-01",
  accountAddress: "0xYourKiteAddress...",
  rpcEndpoint: "https://rpc-testnet.gokite.ai",
  settlementThreshold: 1000000n,
  timeoutMs: 5000,
};

// 2. Initialize the Engine
const engine = new AgentGovernanceOracle(config, process.env.AGENT_PRIVATE_KEY!);
engine.initialize();

// 3. Process an autonomous task
const result = engine.processOperation({
  action: "agent_inference",
  parameters: { model: "deepseek-r1", context_window: 8192 }
});

console.log("Execution Digest:", result.payloadDigest);
```

---

## 🧪 Testing

Run the included unit test suite:

```bash
npx ts-node test/engine.test.ts
```

All core state transitions and x402 payment handshakes are fully covered with deterministic assertions.

---

## 📄 License

This project is licensed under the **MIT License** - see the [LICENSE](LICENSE) file for details. Built with ❤️ for the KiteAI Autonomous Economy.
