import { redirect } from "next/navigation";
import { getCurrentAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ensureSeeded } from "@/lib/seed";
import { CrmShell } from "@/components/CrmShell";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  await ensureSeeded();
  const auth = await getCurrentAuth();
  if (!auth) {
    redirect("/login");
  }

  const [config, newClientsCount, readyNotifCount] = await Promise.all([
    prisma.agencyConfig.findUnique({ where: { id: "default" } }),
    prisma.client.count({ where: { isNewClient: true } }),
    prisma.client.count({
      where: {
        status: "WAITING_30_DAYS",
        nextRoundDueAt: { lte: new Date() },
      },
    }),
  ]);

  return (
    <CrmShell
      initialMe={{
        employee: {
          id: auth.employee.id,
          name: auth.employee.name,
          email: auth.employee.email,
          role: auth.employee.role,
        },
        agency: {
          agencyName: config?.agencyName || "DISPUTA CREDIT",
          brandSubtitle:
            config?.brandSubtitle || "SISTEMA DE REPARACIÓN DE CRÉDITO",
          mailCostPerLetter: config?.mailCostPerLetter ?? 1.8,
        },
        badges: {
          newClients: newClientsCount,
          notifications: readyNotifCount,
        },
      }}
    />
  );
}
