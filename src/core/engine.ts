import crypto from "crypto";
import { AgentConfig, ExecutionRecord, X402Receipt } from "../types";
import { X402PaymentHandler } from "../x402/client";

/**
 * AgentGovernanceOracle
 * Automated DAO Proposal Sentiment Analyzer and Autonomous Execution Delegate Bot
 */
export class AgentGovernanceOracle {
  private readonly config: AgentConfig;
  private readonly records: Map<string, ExecutionRecord> = new Map();
  private readonly paymentHandler: X402PaymentHandler;

  constructor(config: AgentConfig, privateKey: string) {
    this.config = config;
    this.paymentHandler = new X402PaymentHandler(privateKey, config.accountAddress);
  }

  public initialize(): void {
    console.log(`[AgentGovernanceOracle] Initialized for agent ${this.config.agentId} on Kite Network (chainId: 2368)`);
  }

  public processOperation(payload: Record<string, unknown>, receipt?: X402Receipt): ExecutionRecord {
    const id = `op_${crypto.randomBytes(8).toString("hex")}`;
    const payloadStr = JSON.stringify(payload);
    const digest = crypto.createHash("sha256").update(payloadStr).digest("hex");

    const record: ExecutionRecord = {
      id,
      status: receipt ? "VERIFIED" : "PENDING",
      timestamp: Date.now(),
      payloadDigest: digest,
      receipt,
    };

    this.records.set(id, record);
    return record;
  }

  public getRecord(id: string): ExecutionRecord | undefined {
    return this.records.get(id);
  }

  public getStats(): { totalRecords: number; verifiedCount: number } {
    let verified = 0;
    for (const rec of this.records.values()) {
      if (rec.status === "VERIFIED") verified++;
    }
    return { totalRecords: this.records.size, verifiedCount: verified };
  }

  /**
   * Lightweight edge-case self-check for processOperation.
   * Verifies digest stability and receipt-driven status transitions.
   */
  public _selfTest(): void {
    const payload = { proposalId: 42, vote: "for" };
    const expectedDigest = crypto
      .createHash("sha256")
      .update(JSON.stringify(payload))
      .digest("hex");

    const pending = this.processOperation(payload);
    if (pending.status !== "PENDING") {
      throw new Error("_selfTest: expected PENDING status without receipt");
    }
    if (pending.payloadDigest !== expectedDigest) {
      throw new Error("_selfTest: payload digest mismatch");
    }

    const verified = this.processOperation(payload, { txHash: "0xdeadbeef" } as X402Receipt);
    if (verified.status !== "VERIFIED") {
      throw new Error("_selfTest: expected VERIFIED status with receipt");
    }

    const stats = this.getStats();
    if (stats.verifiedCount < 1 || stats.totalRecords < 2) {
      throw new Error("_selfTest: stats did not account for processed records");
    }
  }
}
