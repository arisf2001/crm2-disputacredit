"""Dispute workflow state for the CRM3 client area.

The CRM3 backend can call this before showing the dispute screen so the UI
asks for a report, runs the analysis, or opens the letter engine instead of
showing an empty dispute list.
"""

from __future__ import annotations

from typing import Any


def _report_status(report: dict[str, Any]) -> str:
    return str(report.get("status") or "").upper()


def _is_disputable(item: dict[str, Any]) -> bool:
    return item.get("isDisputable") is not False and item.get("selected") is not False


def dispute_process_state(client: dict[str, Any]) -> dict[str, Any]:
    reports = [r for r in (client.get("reports") or []) if isinstance(r, dict)]
    items = [i for i in (client.get("items") or []) if isinstance(i, dict)]

    analyzed = [r for r in reports if _report_status(r) == "ANALYZED"]
    analyzing = [r for r in reports if _report_status(r) == "ANALYZING"]
    disputable = [i for i in items if _is_disputable(i)]

    if not reports:
        stage = "ADD_REPORT"
        next_action = "add_report"
        message = "El cliente no tiene reporte. Importa el PDF o HTML del buró para analizarlo."
    elif not analyzed and analyzing:
        stage = "ANALYZING"
        next_action = "wait"
        message = "El reporte se está analizando. Espera a que termine para revisar las partidas."
    elif not analyzed:
        stage = "ANALYZE_REPORT"
        next_action = "analyze_report"
        message = "El reporte está cargado pero no analizado. Ejecuta el análisis para extraer las partidas."
    elif not disputable:
        stage = "NO_DISPUTABLE_ITEMS"
        next_action = "review_items"
        message = "El reporte fue analizado, pero no hay partidas disputables seleccionadas."
    else:
        stage = "READY_FOR_LETTERS"
        next_action = "generate_letters"
        message = (
            f"{len(disputable)} partida(s) disputable(s) lista(s). "
            "Genera el plan por ronda y revisa las cartas antes de aprobarlas."
        )

    focus = analyzed[0] if analyzed else (reports[0] if reports else None)
    return {
        "stage": stage,
        "nextAction": next_action,
        "message": message,
        "hasReport": bool(reports),
        "hasAnalysis": bool(analyzed),
        "analyzing": bool(analyzing),
        "reportId": (focus or {}).get("id"),
        "reports": len(reports),
        "analyzedReports": len(analyzed),
        "disputableItems": len(disputable),
    }
