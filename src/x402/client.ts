import crypto from "crypto";
import { X402PaymentRequirement, X402Receipt } from "../types";

/**
 * Handles the client side of the x402 payment flow.
 *
 * An x402 challenge is delivered by a server as an HTTP `402 Payment Required`
 * response carrying a `WWW-Authenticate` header. This class parses that header
 * into a typed {@link X402PaymentRequirement}, produces a signed
 * {@link X402Receipt} the payer can attach to the retried request, and offers a
 * payee-side structural check for incoming receipts.
 *
 * @example
 * ```ts
 * const handler = new X402PaymentHandler(privateKey, accountAddress);
 * const req = handler.parseChallenge(wwwAuthenticateHeader);
 * const receipt = handler.generateReceipt(req);
 * ```
 */
export class X402PaymentHandler {
  private readonly privateKey: string;
  public readonly accountAddress: string;

  /**
   * @param privateKey   Secret used as the HMAC key when signing receipts.
   * @param accountAddress Payer address recorded on generated receipts.
   */
  constructor(privateKey: string, accountAddress: string) {
    this.privateKey = privateKey;
    this.accountAddress = accountAddress;
  }

  /**
   * Parse the `WWW-Authenticate` header from an HTTP 402 Payment Required response.
   *
   * The header is expected to be a comma-separated list of `key=value` pairs,
   * optionally with surrounding double quotes on the value, for example:
   * `x402 payee=0xabc, amount=1000, token=0xdef, nonce=n1, expiry=1700000000000`.
   *
   * Recognized keys: `payee`, `amount`, `token`, `nonce`, `expiry`. Unknown keys
   * are ignored. `scheme`, `chainId`, and `network` are populated with the
   * Kite testnet defaults and may be overridden by callers afterwards.
   *
   * @param headerValue Raw `WWW-Authenticate` header value.
   * @returns The parsed payment requirement.
   * @throws Error if the header is empty, any part is malformed, `amount` or
   *   `expiry` cannot be parsed, or a required field (`payee`, `amount`,
   *   `nonce`) is missing.
   */
  public parseChallenge(headerValue: string): X402PaymentRequirement {
    if (typeof headerValue !== "string" || headerValue.trim().length === 0) {
      throw new Error("Invalid x402 challenge: empty WWW-Authenticate header");
    }

    const parts = headerValue.split(",").map((s) => s.trim()).filter((s) => s.length > 0);
    const result: Partial<X402PaymentRequirement> = {
      scheme: "x402",
      chainId: 2368,
      network: "kite-testnet",
    };

    for (const part of parts) {
      const [key, val] = this.parseChallengePart(part);
      if (key === "payee") result.payee = val;
      if (key === "amount") result.amount = this.parseAmount(val);
      if (key === "token") result.tokenAddress = val;
      if (key === "nonce") result.nonce = val;
      if (key === "expiry") result.expiry = this.parseExpiry(val);
    }

    if (!result.payee || result.amount === undefined || !result.nonce) {
      throw new Error("Invalid x402 challenge: missing required payee, amount, or nonce");
    }

    return result as X402PaymentRequirement;
  }

  /**
   * Split a single `key=value` challenge part and strip optional quotes.
   *
   * @param part One comma-separated segment of the challenge header.
   * @returns A `[key, value]` tuple with surrounding whitespace and quotes removed.
   * @throws Error if the segment has no `=` separator or an empty key.
   */
  private parseChallengePart(part: string): [string, string] {
    const separatorIndex = part.indexOf("=");
    if (separatorIndex === -1) {
      throw new Error(`Invalid x402 challenge: malformed part "${part}"`);
    }

    const key = part.slice(0, separatorIndex).trim();
    const val = part.slice(separatorIndex + 1).trim().replace(/^"|"$/g, "");
    if (key.length === 0) {
      throw new Error(`Invalid x402 challenge: missing key in part "${part}"`);
    }

    return [key, val];
  }

  /**
   * Parse the challenge `amount` field as a non-negative integer.
   *
   * @param val Raw amount string.
   * @returns The amount as a `bigint`.
   * @throws Error if the value is empty or contains non-digit characters.
   */
  private parseAmount(val: string): bigint {
    if (!val || !/^\d+$/.test(val)) {
      throw new Error(`Invalid x402 challenge: malformed amount "${val}"`);
    }
    return BigInt(val);
  }

  /**
   * Parse the challenge `expiry` field as an epoch timestamp in milliseconds.
   *
   * @param val Raw expiry string.
   * @returns The expiry timestamp in milliseconds.
   * @throws Error if the value is not a finite integer.
   */
  private parseExpiry(val: string): number {
    const parsed = parseInt(val, 10);
    if (!Number.isFinite(parsed)) {
      throw new Error(`Invalid x402 challenge: malformed expiry "${val}"`);
    }
    return parsed;
  }

  /**
   * Generate a signed cryptographic receipt satisfying the x402 challenge.
   *
   * A random receipt id is minted and the signature is an HMAC-SHA256 over
   * `receiptId:payer:payee:amount:nonce:timestamp`, keyed with the configured
   * private key. The timestamp is milliseconds since the Unix epoch.
   *
   * @param req The challenge requirement the receipt is paying.
   * @returns A receipt containing the payer, payee, amount, signature, and timestamp.
   */
  public generateReceipt(req: X402PaymentRequirement): X402Receipt {
    const receiptId = `rcpt_${crypto.randomBytes(12).toString("hex")}`;
    const timestamp = Date.now();
    const digestPayload = `${receiptId}:${this.accountAddress}:${req.payee}:${req.amount}:${req.nonce}:${timestamp}`;
    const signature = crypto.createHmac("sha256", this.privateKey).update(digestPayload).digest("hex");

    return {
      receiptId,
      payer: this.accountAddress,
      payee: req.payee,
      amount: req.amount,
      signature,
      timestamp,
    };
  }

  /**
   * Verify receipt authenticity on the payee side.
   *
   * Performs structural and policy checks: the receipt must reference the same
   * payee as the requirement (case-insensitive), cover at least the required
   * amount, carry a non-empty signature, and the requirement must not be
   * expired. Note that this method does not recompute the HMAC signature; it
   * only asserts that a signature is present.
   *
   * @param receipt Receipt presented by the payer.
   * @param req The original challenge requirement.
   * @returns `true` if the receipt satisfies the requirement, otherwise `false`.
   */
  public verifyReceipt(receipt: X402Receipt, req: X402PaymentRequirement): boolean {
    if (!receipt || !req) return false;
    if (!receipt.payee || !req.payee) return false;
    if (typeof receipt.amount !== "bigint" || typeof req.amount !== "bigint") return false;
    if (receipt.amount < 0n || req.amount < 0n) return false;
    if (!Number.isFinite(req.expiry)) return false;
    if (receipt.payee.toLowerCase() !== req.payee.toLowerCase()) return false;
    if (receipt.amount < req.amount) return false;
    if (Date.now() > req.expiry) return false;
    return Boolean(receipt.signature && receipt.signature.length > 0);
  }
}
