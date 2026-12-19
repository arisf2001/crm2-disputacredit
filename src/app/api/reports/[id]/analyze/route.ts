import { NextResponse } from "next/server";
import { getCurrentAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { analyzeCreditReportWithAI } from "@/lib/analyzer";
import { decryptSecretField } from "@/lib/crypto-config";
import { logAudit, createNotification } from "@/lib/audit";
import { resolveActiveTemplateCode } from "@/lib/template-resolver";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await context.params;

  const body = await req.json().catch(() => ({}));
  const useAI = body.useAI !== false;

  const report = await prisma.creditReport.findUnique({
    where: { id },
    include: { client: true, prospect: true },
  });
  if (!report) {
    return NextResponse.json({ error: "Reporte no encontrado" }, { status: 404 });
  }

  await prisma.creditReport.update({
    where: { id },
    data: {
      status: "ANALYZING",
      progress: 15,
      progressMessage: useAI
        ? "Ejecutando motor determinístico + supervisión IA en los 3 burós..."
        : "Ejecutando motor determinístico en los 3 burós...",
    },
  });

  try {
    const config = await prisma.agencyConfig.findUnique({
      where: { id: "default" },
    });
    const round = report.client?.currentRound || 1;

    const result = await analyzeCreditReportWithAI({
      relPath: report.filePath,
      mimeType: report.mimeType,
      round,
      openaiApiKey: decryptSecretField(config?.openaiApiKey),
      openaiModel: config?.openaiModel,
      useAI,
    });

    await prisma.negativeItem.deleteMany({ where: { reportId: id } });
    // Deselect older reports' items so generating letters never mixes two different reports!
    if (report.clientId) {
      await prisma.negativeItem.updateMany({
        where: { clientId: report.clientId, reportId: { not: id } },
        data: { selected: false },
      });
    }

    if (result.items.length > 0) {
      const existingTpls = await prisma.letterTemplate.findMany({ select: { code: true } });
      const activeCodes = new Set(existingTpls.map((t) => t.code));
      await prisma.negativeItem.createMany({
        data: result.items.map((item) => ({
          reportId: id,
          clientId: report.clientId,
          bureau: item.bureau,
          creditorName: item.creditorName.slice(0, 180),
          creditorAddress: item.creditorAddress ? item.creditorAddress.slice(0, 180) : null,
          accountNumber: item.accountNumber ? item.accountNumber.slice(0, 180) : null,
          category: item.category,
          accountType: item.accountType ? item.accountType.slice(0, 180) : null,
          statusText: item.statusText || null,
          balance: item.balance ? item.balance.slice(0, 80) : null,
          dateOpened: item.dateOpened ? item.dateOpened.slice(0, 80) : null,
          dofd: item.dofd ? item.dofd.slice(0, 80) : null,
          dla: item.dla ? item.dla.slice(0, 80) : null,
          lastPaymentDate: item.lastPaymentDate ? item.lastPaymentDate.slice(0, 80) : null,
          complianceNotes: item.complianceNotes || null,
          isDisputable: item.isDisputable,
          nonDisputableReason: item.nonDisputableReason ? item.nonDisputableReason.slice(0, 180) : null,
          selected: item.isDisputable,
          approvalStatus: "PENDING",
          templateType:
            resolveActiveTemplateCode(item.templateType, item.category, round, activeCodes) ||
            item.templateType,
          reason: item.reason,
          instruction: item.instruction,
          round,
        })),
      });
    }

    const updatedReport = await prisma.creditReport.update({
      where: { id },
      data: {
        status: "ANALYZED",
        progress: 100,
        progressMessage: result.summaryNote,
        summaryJson: JSON.stringify({
          engineMode: result.engineMode,
          scores: result.scores,
          inconsistencies: result.inconsistencies,
          totalDetected: result.totalDetected,
          disputableCount: result.disputableCount,
          excludedCount: result.excludedCount,
          summaryNote: result.summaryNote,
        }),
      },
    });

    if (report.clientId) {
      await prisma.client.update({
        where: { id: report.clientId },
        data: { status: "IN_ROUND", onboardingStatus: "ONBOARDED" },
      });
      await logAudit({
        actorId: auth.employee.id,
        actorName: auth.employee.name,
        clientId: report.clientId,
        action: "AUDIT_COMPLETED",
        entityType: "CreditReport",
        entityId: id,
        summary: `Auditoría (${result.engineMode}) terminada: ${result.totalDetected} partidas (${result.disputableCount} disputables)`,
      });
      await createNotification({
        recipientId: report.client?.assignedToId,
        eventType: "AUDIT_COMPLETED",
        title: `Auditoría terminada: ${report.client?.fullName || "Cliente"}`,
        body: result.summaryNote,
        entityType: "CreditReport",
        entityId: id,
      });
    }
    if (report.prospectId) {
      await prisma.prospect.update({
        where: { id: report.prospectId },
        data: { analysisCount: { increment: 1 } },
      });
    }

    const items = await prisma.negativeItem.findMany({
      where: { reportId: id },
      orderBy: { createdAt: "asc" },
    });

    return NextResponse.json({
      report: updatedReport,
      items,
      summary: result,
    });
  } catch (err) {
    console.error("Report analyze error:", err);
    await prisma.creditReport.update({
      where: { id },
      data: {
        status: "FAILED",
        progress: 0,
        progressMessage:
          err instanceof Error ? err.message : "Error al analizar reporte",
      },
    });
    return NextResponse.json(
      { error: "No se pudo analizar el reporte." },
      { status: 500 }
    );
  }
}
