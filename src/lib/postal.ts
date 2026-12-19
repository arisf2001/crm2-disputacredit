import crypto from "crypto";
import nodemailer from "nodemailer";
import { readStoredFile } from "./storage";
import { decryptSecretField } from "./crypto-config";

export interface PostalSendResult {
  ok: boolean;
  provider: string;
  trackingNumber?: string;
  error?: string;
}

function parseAddressLines(raw: string | null | undefined) {
  const lines = (raw || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const street = lines[0] || "P.O. Box 740256";
  const last = lines[lines.length - 1] || "Atlanta, GA 30374";
  const m = last.match(/^([^,]+),\s*([A-Z]{2})\s+(\d{5}(?:-\d{4})?)/i);
  return {
    address1: street,
    city: m?.[1]?.trim() || "Atlanta",
    state: m?.[2]?.toUpperCase() || "GA",
    zip: m?.[3] || "30374",
  };
}

export async function sendLetterViaLetterStream(opts: {
  apiId?: string | null;
  apiKey?: string | null;
  pdfRelPath: string;
  title: string;
  senderName: string;
  senderAddress: string;
  senderCity: string;
  senderState: string;
  senderZip: string;
  recipientName: string;
  recipientAddress: string;
}): Promise<PostalSendResult> {
  const apiId = opts.apiId || process.env.LETTERSTREAM_API_ID;
  const apiKey = decryptSecretField(opts.apiKey) || process.env.LETTERSTREAM_API_KEY;
  if (!apiId || !apiKey) {
    return {
      ok: false,
      provider: "LetterStream",
      error: "Faltan credenciales de LetterStream en Conexión.",
    };
  }

  try {
    const pdfBuf = await readStoredFile(opts.pdfRelPath);
    const dest = parseAddressLines(opts.recipientAddress);
    const uniqueId = String(Date.now());
    const hashBase = `${uniqueId.slice(-6)}${apiKey}${uniqueId.slice(0, 6)}`;
    const aHash = crypto
      .createHash("md5")
      .update(Buffer.from(hashBase).toString("base64"))
      .digest("hex");

    const form = new FormData();
    form.append("a", apiId);
    form.append("h", aHash);
    form.append("t", uniqueId);
    form.append("job", opts.title.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 40));
    form.append("mailtype", "firstclass");
    form.append("from", `${opts.senderName}:${opts.senderAddress}::${opts.senderCity}:${opts.senderState}:${opts.senderZip}`);
    form.append(
      "to[]",
      `${uniqueId}:${opts.recipientName}::${dest.address1}::${dest.city}:${dest.state}:${dest.zip}`
    );
    form.append(
      "single_file",
      new Blob([new Uint8Array(pdfBuf)], { type: "application/pdf" }),
      opts.title
    );

    const res = await fetch("https://www.letterstream.com/apis/index.php", {
      method: "POST",
      body: form,
    });
    const text = await res.text();
    const codeMatch = text.match(/<code>(-?\d+)<\/code>/i);
    const batchMatch = text.match(/<batch>([^<]+)<\/batch>/i);
    const msgMatch = text.match(/<details>([^<]+)<\/details>/i);
    const code = codeMatch ? parseInt(codeMatch[1], 10) : -1;

    if (res.ok && code === 100 && batchMatch) {
      return {
        ok: true,
        provider: "LetterStream",
        trackingNumber: `LS-${batchMatch[1]}`,
      };
    }

    return {
      ok: false,
      provider: "LetterStream",
      error: msgMatch?.[1] || `LetterStream respondió HTTP ${res.status} (código ${code})`,
    };
  } catch (err) {
    return {
      ok: false,
      provider: "LetterStream",
      error: err instanceof Error ? err.message : "Error enviando carta postal",
    };
  }
}

export async function sendTrackingEmail(opts: {
  smtpHost?: string | null;
  smtpPort?: number | null;
  smtpUser?: string | null;
  smtpPass?: string | null;
  smtpFrom?: string | null;
  to: string;
  subject: string;
  html: string;
}) {
  const host = opts.smtpHost || "smtp.ionos.com";
  const port = opts.smtpPort || 587;
  const user = opts.smtpUser || process.env.IONOS_SMTP_USER;
  const pass = decryptSecretField(opts.smtpPass) || process.env.IONOS_SMTP_PASS;
  if (!user || !pass || !opts.to) return;

  try {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
    });
    await transporter.sendMail({
      from: opts.smtpFrom || user,
      to: opts.to,
      subject: opts.subject,
      html: opts.html,
    });
  } catch (err) {
    console.error("sendTrackingEmail error:", err);
  }
}
