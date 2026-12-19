import { encryptText, decryptText } from "./auth";

const PREFIX = "enc:v1:";

export function encryptSecretField(plain: string | null | undefined): string | null {
  if (!plain || !plain.trim()) return null;
  const trimmed = plain.trim();
  if (trimmed.startsWith(PREFIX)) return trimmed;
  return PREFIX + encryptText(trimmed);
}

export function decryptSecretField(stored: string | null | undefined): string {
  if (!stored) return "";
  if (stored.startsWith(PREFIX)) {
    return decryptText(stored.slice(PREFIX.length));
  }
  // Legacy plaintext value stored before encryption upgrade
  return stored;
}

export function maskSecretField(stored: string | null | undefined): string {
  const plain = decryptSecretField(stored);
  if (!plain) return "";
  if (plain.length <= 6) return "••••••";
  return `${plain.slice(0, 3)}••••${plain.slice(-3)}`;
}
