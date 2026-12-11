import { createHmac, timingSafeEqual } from "node:crypto";
import type { BookingSigner, BookingSnapshotFields } from "./bookings.port";

function canonical(fields: BookingSnapshotFields): string {
  return [
    fields.eventId,
    fields.userId,
    fields.priceHistoryId,
    fields.tickets,
    fields.unitPriceCents,
    fields.totalCents,
  ].join("|");
}

export class HmacBookingSigner implements BookingSigner {
  private readonly secrets: Record<number, string>;
  private readonly currentVersion: number;

  constructor(secrets: Record<number, string>, currentVersion: number) {
    this.secrets = secrets;
    this.currentVersion = currentVersion;
  }

  sign(fields: BookingSnapshotFields): { hmac: string; keyVersion: number } {
    const secret = this.secrets[this.currentVersion];
    if (!secret) {
      throw new Error(`Unknown signing key version ${this.currentVersion}`);
    }
    const hmac = createHmac("sha256", secret)
      .update(canonical(fields))
      .digest("hex");
    return { hmac, keyVersion: this.currentVersion };
  }

  verify(
    fields: BookingSnapshotFields,
    hmac: string,
    keyVersion: number,
  ): boolean {
    const secret = this.secrets[keyVersion];
    if (!secret) return false;
    const expected = createHmac("sha256", secret)
      .update(canonical(fields))
      .digest("hex");
    const expectedBuf = Buffer.from(expected, "utf8");
    const actualBuf = Buffer.from(hmac, "utf8");
    if (expectedBuf.length !== actualBuf.length) return false;
    return timingSafeEqual(expectedBuf, actualBuf);
  }
}
