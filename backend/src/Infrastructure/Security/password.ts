import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";

const ROUNDS = 10;

export const hashPassword = (plain: string) => bcrypt.hash(plain, ROUNDS);
export const verifyPassword = (plain: string, hash: string) => bcrypt.compare(plain, hash);

/** Readable one-time password for new accounts and resets, e.g. "Apex-k3Jd9xQa2m". */
export function generateTemporaryPassword() {
  return `Apex-${randomBytes(9).toString("base64url").slice(0, 10)}`;
}
