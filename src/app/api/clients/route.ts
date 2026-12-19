import { NextResponse } from "next/server";
import { getCurrentAuth, encryptText } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { saveUploadedFile } from "@/lib/storage";
import { addBusinessDays } from "@/lib/format";
import { hasPermission, maskSsnForRole } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";

export async function GET(req: Request) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "").trim().toLowerCase();
  const assignedTo = searchParams.get("assignedTo") || "ALL";
  const statusFilter = searchParams.get("status") || "ALL";
  const roundFilter = searchParams.get("round") || "ALL";
  const onlyNew = searchParams.get("onlyNew") === "1";
  const unfinishedOnly = searchParams.get("unfinished") === "1";
  const duplicatesOnly = searchParams.get("duplicates") === "1";

  const where: Record<string, unknown> = {};
  if (assignedTo === "UNASSIGNED") {
    where.assignedToId = null;
  } else if (assignedTo && assignedTo !== "ALL") {
    where.assignedToId = assignedTo;
  }
  if (statusFilter && statusFilter !== "ALL") {
    where.status = statusFilter;
  }
  if (roundFilter && roundFilter !== "ALL") {
    const rn = parseInt(roundFilter, 10);
    if (!Number.isNaN(rn)) where.currentRound = rn;
  }
  if (onlyNew) {
    where.isNewClient = true;
  }
  if (unfinishedOnly) {
    where.status = { in: ["WAITING_REPORT", "READY_FOR_ROUND", "IN_ROUND"] };
  }

  const allClients = await prisma.client.findMany({
    where,
    orderBy: { createdAt: "desc" },
    include: {
      assignedTo: { select: { id: true, name: true } },
      _count: {
        select: { documents: true, reports: true, letters: true },
      },
    },
  });

  // Compute duplicate groups across all clients (by email, phone digits, or normalized full name)
  const emailMap = new Map<string, string[]>();
  const phoneMap = new Map<string, string[]>();
  const nameMap = new Map<string, string[]>();
  for (const c of allClients) {
    if (c.email) {
      const k = c.email.trim().toLowerCase();
      emailMap.set(k, [...(emailMap.get(k) || []), c.id]);
    }
    if (c.phone) {
      const d = c.phone.replace(/\D/g, "");
      if (d.length >= 7) phoneMap.set(d, [...(phoneMap.get(d) || []), c.id]);
    }
    const nk = c.fullName.trim().toLowerCase().replace(/\s+/g, " ");
    nameMap.set(nk, [...(nameMap.get(nk) || []), c.id]);
  }
  const dupIds = new Set<string>();
  for (const m of [emailMap, phoneMap, nameMap]) {
    for (const ids of m.values()) {
      if (ids.length > 1) ids.forEach((id) => dupIds.add(id));
    }
  }

  const canSsnSearch = hasPermission(auth.employee, "ssn_search");
  let filtered = allClients;
  if (duplicatesOnly) {
    filtered = filtered.filter((c) => dupIds.has(c.id));
  }
  if (q) {
    const digits = q.replace(/\D/g, "");
    filtered = filtered.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        (c.email || "").toLowerCase().includes(q) ||
        (c.phone || "").toLowerCase().includes(q) ||
        (canSsnSearch && digits.length === 4 && c.ssnLast4 === digits)
    );
  }

  const safeClients = filtered.map((c) => ({
    ...c,
    ssnLast4: maskSsnForRole(c.ssnLast4, auth.employee),
  }));

  const unfinishedCount = await prisma.client.count({
    where: {
      status: { in: ["WAITING_REPORT", "READY_FOR_ROUND", "IN_ROUND"] },
    },
  });

  return NextResponse.json({
    clients: safeClients,
    totalCount: allClients.length,
    unfinishedCount,
    duplicateCount: dupIds.size,
  });
}

export async function POST(req: Request) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const contentType = req.headers.get("content-type") || "";
  let fields: Record<string, string> = {};
  const filesToSave: Array<{ type: string; file: File }> = [];

  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData();
    for (const [k, v] of form.entries()) {
      if (typeof v === "string") {
        fields[k] = v;
      } else if (v instanceof File && v.size > 0) {
        filesToSave.push({ type: k, file: v });
      }
    }
  } else {
    const json = await req.json().catch(() => ({}));
    for (const [k, v] of Object.entries(json)) {
      if (v !== null && v !== undefined) fields[k] = String(v);
    }
  }

  const fullName = (fields.fullName || "").trim();
  if (!fullName) {
    return NextResponse.json(
      { error: "El nombre completo es obligatorio." },
      { status: 400 }
    );
  }

  const ssnClean = (fields.ssnLast4 || "").replace(/\D/g, "").slice(-4);
  const startDate = fields.startDate ? new Date(fields.startDate) : new Date();
  const currentRound = Math.max(1, parseInt(fields.currentRound || "1", 10) || 1);

  const client = await prisma.client.create({
    data: {
      fullName,
      email: fields.email?.trim() || null,
      phone: fields.phone?.trim() || null,
      address: fields.address?.trim() || null,
      apartment: fields.apartment?.trim() || null,
      city: fields.city?.trim() || null,
      state: fields.state?.trim().toUpperCase() || null,
      zip: fields.zip?.trim() || null,
      dob: fields.dob?.trim() || null,
      ssnLast4: ssnClean || null,
      assignedToId: fields.assignedToId || auth.employee.id,
      sellerId: fields.sellerId || auth.employee.id,
      startDate: Number.isNaN(startDate.getTime()) ? new Date() : startDate,
      currentRound,
      status: "WAITING_REPORT",
      isNewClient: fields.isNewClient === "true",
      cancellationDeadline:
        fields.withCancellationWindow === "true"
          ? addBusinessDays(new Date(), 3)
          : null,
      monitoringPlatform: fields.monitoringPlatform || "NONE",
      monitoringEmail: fields.monitoringEmail?.trim() || null,
      monitoringPassEnc: fields.monitoringPassword
        ? encryptText(fields.monitoringPassword)
        : null,
      notes: fields.notes?.trim() || null,
    },
  });

  const docTypeMap: Record<string, string> = {
    idFront: "ID_FRONT",
    ssnCard: "SSN_CARD",
    proofOfAddress: "PROOF_OF_ADDRESS",
    signedContract: "SIGNED_CONTRACT",
  };

  for (const item of filesToSave) {
    const docType = docTypeMap[item.type] || "OTHER";
    const buf = Buffer.from(await item.file.arrayBuffer());
    const saved = await saveUploadedFile("client-docs", item.file.name, buf);
    await prisma.clientDocument.create({
      data: {
        clientId: client.id,
        type: docType,
        fileName: item.file.name,
        mimeType: item.file.type || "application/octet-stream",
        fileSize: buf.length,
        filePath: saved.relPath,
      },
    });
  }

  return NextResponse.json({ client }, { status: 201 });
}
