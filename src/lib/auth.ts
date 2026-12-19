import crypto from "crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { cookies, headers } from "next/headers";
import { prisma } from "./prisma";

const SESSION_COOKIE = "crm2_session";
const INACTIVITY_MS = 12 * 60 * 60 * 1000; // 12 hours per Vaelloo spec

function getSecret(): string {
  return process.env.JWT_SECRET || "crm2-dev-fallback-secret-change-in-prod";
}

function getEncKey(): Buffer {
  const raw = process.env.DATA_ENCRYPTION_KEY || getSecret();
  return crypto.createHash("sha256").update(raw).digest();
}

export function encryptText(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getEncKey(), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64")}:${tag.toString("base64")}:${enc.toString("base64")}`;
}

export function decryptText(box: string | null | undefined): string {
  if (!box) return "";
  if (!box.startsWith("v1:")) return box;
  try {
    const [, ivB64, tagB64, encB64] = box.split(":");
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      getEncKey(),
      Buffer.from(ivB64, "base64")
    );
    decipher.setAuthTag(Buffer.from(tagB64, "base64"));
    const dec = Buffer.concat([
      decipher.update(Buffer.from(encB64, "base64")),
      decipher.final(),
    ]);
    return dec.toString("utf8");
  } catch {
    return "";
  }
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(
  password: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function parseDeviceLabel(ua: string | null): string {
  if (!ua) return "Navegador desconocido";
  const browser = ua.includes("Edg")
    ? "Edge"
    : ua.includes("Chrome")
      ? "Chrome"
      : ua.includes("Firefox")
        ? "Firefox"
        : ua.includes("Safari")
          ? "Safari"
          : "Navegador";
  const os = ua.includes("iPhone")
    ? "iPhone"
    : ua.includes("iPad")
      ? "iPad"
      : ua.includes("Android")
        ? "Android"
        : ua.includes("Mac OS")
          ? "Mac"
          : ua.includes("Windows")
            ? "Windows"
            : ua.includes("Linux")
              ? "Linux"
              : "Escritorio";
  return `${browser} en ${os}`;
}

export async function createSession(employeeId: string) {
  const hdrs = await headers();
  const ua = hdrs.get("user-agent");
  const ip =
    hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    hdrs.get("x-real-ip") ||
    "127.0.0.1";

  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + INACTIVITY_MS);

  const session = await prisma.userSession.create({
    data: {
      employeeId,
      tokenHash,
      deviceLabel: parseDeviceLabel(ua),
      userAgent: ua || undefined,
      ipAddress: ip,
      lastActivityAt: now,
      expiresAt,
    },
  });

  const signed = jwt.sign({ sid: session.id, tok: rawToken }, getSecret(), {
    expiresIn: "7d",
  });

  const jar = await cookies();
  jar.set(SESSION_COOKIE, signed, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 7 * 24 * 60 * 60,
  });

  return session;
}

export async function getCurrentAuth() {
  const jar = await cookies();
  const raw = jar.get(SESSION_COOKIE)?.value;
  if (!raw) return null;

  try {
    const payload = jwt.verify(raw, getSecret()) as {
      sid: string;
      tok: string;
    };
    const tokenHash = crypto
      .createHash("sha256")
      .update(payload.tok)
      .digest("hex");
    const session = await prisma.userSession.findUnique({
      where: { tokenHash },
      include: { employee: true },
    });
    if (!session || session.revokedAt) return null;
    const now = Date.now();
    if (
      session.expiresAt.getTime() < now ||
      now - session.lastActivityAt.getTime() > INACTIVITY_MS
    ) {
      await prisma.userSession.update({
        where: { id: session.id },
        data: { revokedAt: new Date() },
      });
      return null;
    }
    if (session.employee.status !== "ACTIVE") return null;

    // Touch lastActivityAt every 60s to avoid excessive DB writes
    if (now - session.lastActivityAt.getTime() > 60_000) {
      await prisma.userSession.update({
        where: { id: session.id },
        data: {
          lastActivityAt: new Date(now),
          expiresAt: new Date(now + INACTIVITY_MS),
        },
      });
    }

    return { session, employee: session.employee };
  } catch {
    return null;
  }
}

export async function clearSession() {
  const auth = await getCurrentAuth();
  if (auth) {
    await prisma.userSession.update({
      where: { id: auth.session.id },
      data: { revokedAt: new Date() },
    });
  }
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}
