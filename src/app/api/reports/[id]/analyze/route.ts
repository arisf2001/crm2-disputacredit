import { NextResponse } from "next/server";
import { getCurrentAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { analyzeCreditReportWithAI } from "@/lib/analyzer";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await context.params;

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
      progressMessage: "Analizando Experian, Equifax y TransUnion en paralelo...",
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
      openaiApiKey: config?.openaiApiKey,
      openaiModel: config?.openaiModel,
    });

    // Clear previous items for this report on re-analyze
    await prisma.negativeItem.deleteMany({ where: { reportId: id } });

    if (result.items.length > 0) {
      await prisma.negativeItem.createMany({
        data: result.items.map((item) => ({
          reportId: id,
          clientId: report.clientId,
          bureau: item.bureau,
          creditorName: item.creditorName,
          creditorAddress: item.creditorAddress || null,
          accountNumber: item.accountNumber || null,
          category: item.category,
          accountType: item.accountType || null,
          statusText: item.statusText || null,
          balance: item.balance || null,
          dateOpened: item.dateOpened || null,
          isDisputable: item.isDisputable,
          nonDisputableReason: item.nonDisputableReason || null,
          selected: item.isDisputable,
          templateType: item.templateType,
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
          scores: result.scores,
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
        data: { status: "IN_ROUND" },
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
