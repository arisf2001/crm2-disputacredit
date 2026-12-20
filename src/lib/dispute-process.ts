export type DisputeStage =
  | "ADD_REPORT"
  | "ANALYZE_REPORT"
  | "ANALYZING"
  | "NO_DISPUTABLE_ITEMS"
  | "READY_FOR_LETTERS";

export type DisputeNextAction =
  | "add_report"
  | "analyze_report"
  | "wait"
  | "review_items"
  | "generate_letters";

export interface DisputeProcessReport {
  id?: string;
  status?: string | null;
}

export interface DisputeProcessItem {
  isDisputable?: boolean;
  selected?: boolean;
}

export interface DisputeProcessState {
  stage: DisputeStage;
  nextAction: DisputeNextAction;
  message: string;
  hasReport: boolean;
  hasAnalysis: boolean;
  analyzing: boolean;
  reportId: string | null;
  reports: number;
  analyzedReports: number;
  disputableItems: number;
}

function reportStatus(report: DisputeProcessReport): string {
  return (report.status || "").toUpperCase();
}

export function disputeProcessState(client: {
  reports?: DisputeProcessReport[];
  items?: DisputeProcessItem[];
}): DisputeProcessState {
  const reports = client.reports ?? [];
  const items = client.items ?? [];

  const analyzed = reports.filter((r) => reportStatus(r) === "ANALYZED");
  const analyzing = reports.filter((r) => reportStatus(r) === "ANALYZING");
  const disputable = items.filter(
    (i) => i.isDisputable !== false && i.selected !== false
  );

  let stage: DisputeStage;
  let nextAction: DisputeNextAction;
  let message: string;

  if (reports.length === 0) {
    stage = "ADD_REPORT";
    nextAction = "add_report";
    message =
      "El cliente no tiene reporte. Importa el PDF o HTML del buró para analizarlo.";
  } else if (analyzed.length === 0 && analyzing.length > 0) {
    stage = "ANALYZING";
    nextAction = "wait";
    message =
      "El reporte se está analizando. Espera a que termine para revisar las partidas.";
  } else if (analyzed.length === 0) {
    stage = "ANALYZE_REPORT";
    nextAction = "analyze_report";
    message =
      "El reporte está cargado pero no analizado. Ejecuta el análisis para extraer las partidas.";
  } else if (disputable.length === 0) {
    stage = "NO_DISPUTABLE_ITEMS";
    nextAction = "review_items";
    message =
      "El reporte fue analizado, pero no hay partidas disputables seleccionadas.";
  } else {
    stage = "READY_FOR_LETTERS";
    nextAction = "generate_letters";
    message = `${disputable.length} partida(s) disputable(s) lista(s). Genera el plan por ronda y revisa las cartas antes de aprobarlas.`;
  }

  const focus = analyzed[0] ?? reports[0];
  return {
    stage,
    nextAction,
    message,
    hasReport: reports.length > 0,
    hasAnalysis: analyzed.length > 0,
    analyzing: analyzing.length > 0,
    reportId: focus?.id ?? null,
    reports: reports.length,
    analyzedReports: analyzed.length,
    disputableItems: disputable.length,
  };
}
