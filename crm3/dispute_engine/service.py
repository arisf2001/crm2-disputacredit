"""Dependency-free HTTP service exposing the CRM3 dispute engine.

Run it next to CRM3 and call it from the CRM backend or directly from the
frontend behind your authenticated proxy:

    PYTHONPATH=crm3 python -m dispute_engine.service --port 8010

Optional shared-secret protection:

    DISPUTE_ENGINE_TOKEN=... PYTHONPATH=crm3 python -m dispute_engine.service
"""

from __future__ import annotations

import argparse
import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

from .engine import TEMPLATES, build_dispute_plan, validate_letter
from .process import dispute_process_state

TOKEN = os.environ.get("DISPUTE_ENGINE_TOKEN", "")
STATIC_DIR = Path(__file__).with_name("static")


def _template_catalog() -> list[dict[str, Any]]:
    return [
        {
            "code": t["template_id"],
            "name": t["template_name"],
            "category": t["dispute_category"],
            "subcategory": t["dispute_subcategory"],
            "targetEntity": t["target_entity"],
            "round": t["dispute_round"],
            "bodyText": t["bodyText"],
        }
        for t in TEMPLATES
    ]


class DisputeEngineHandler(BaseHTTPRequestHandler):
    server_version = "CreditRepairCRM-DisputeEngine/0.1"

    def _send_json(self, status: int, payload: Any) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _send_html(self, path: Path) -> None:
        body = path.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _authorized(self) -> bool:
        if not TOKEN:
            return True
        header = self.headers.get("Authorization", "")
        return header == f"Bearer {TOKEN}"

    def _read_json(self) -> dict[str, Any]:
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def do_GET(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        if parsed.path in {"/", "/index.html"}:
            self._send_html(STATIC_DIR / "index.html")
            return
        if parsed.path == "/health":
            self._send_json(200, {"ok": True, "templates": len(TEMPLATES)})
            return
        if parsed.path == "/templates":
            query = parse_qs(parsed.query)
            catalog = _template_catalog()
            if query.get("round"):
                try:
                    wanted = int(query["round"][0])
                except ValueError:
                    self._send_json(400, {"error": "round must be an integer."})
                    return
                catalog = [t for t in catalog if t["round"] == wanted]
            if query.get("target"):
                wanted = query["target"][0].upper()
                catalog = [t for t in catalog if t["targetEntity"] == wanted]
            if query.get("category"):
                wanted = query["category"][0].upper()
                catalog = [t for t in catalog if t["category"] == wanted]
            self._send_json(200, {"templates": catalog})
            return
        self._send_json(404, {"error": "Not found."})

    def do_POST(self) -> None:  # noqa: N802
        if not self._authorized():
            self._send_json(401, {"error": "Unauthorized."})
            return
        parsed = urlparse(self.path)
        try:
            payload = self._read_json()
        except (ValueError, json.JSONDecodeError):
            self._send_json(400, {"error": "Invalid JSON body."})
            return
        if not isinstance(payload, dict):
            self._send_json(400, {"error": "JSON body must be an object."})
            return

        if parsed.path == "/process":
            client = payload.get("client")
            if not isinstance(client, dict):
                self._send_json(400, {"error": "Missing client object."})
                return
            for key in ("items", "reports"):
                rows = client.get(key) or []
                if not isinstance(rows, list) or any(not isinstance(row, dict) for row in rows):
                    self._send_json(400, {"error": f"client.{key} must be an array of objects."})
                    return
            self._send_json(200, {"process": dispute_process_state(client)})
            return

        if parsed.path == "/plan":
            client = payload.get("client")
            if not isinstance(client, dict):
                self._send_json(400, {"error": "Missing client object."})
                return
            for key in ("items", "documents", "responses"):
                rows = client.get(key) or []
                if not isinstance(rows, list) or any(not isinstance(row, dict) for row in rows):
                    self._send_json(400, {"error": f"client.{key} must be an array of objects."})
                    return
            templates = payload.get("templates")
            if templates is not None and (
                not isinstance(templates, list)
                or any(not isinstance(template, dict) for template in templates)
            ):
                self._send_json(400, {"error": "templates must be an array of objects."})
                return
            options = payload.get("options") or {}
            if not isinstance(options, dict):
                self._send_json(400, {"error": "options must be an object."})
                return
            try:
                plan = build_dispute_plan(
                    client=client,
                    templates=templates,
                    options=options,
                )
            except (TypeError, ValueError) as exc:
                self._send_json(400, {"error": str(exc) or "Invalid plan request."})
                return
            self._send_json(200, {"plan": plan})
            return

        if parsed.path == "/validate":
            required = ("letterText", "templateCode", "targetEntity")
            missing = [key for key in required if not payload.get(key)]
            if missing:
                self._send_json(400, {"error": f"Missing fields: {', '.join(missing)}"})
                return
            for key in ("items", "docs", "priorResponses"):
                rows = payload.get(key) or []
                if not isinstance(rows, list) or any(not isinstance(row, dict) for row in rows):
                    self._send_json(400, {"error": f"{key} must be an array of objects."})
                    return
            try:
                result = validate_letter(
                    letter_text=payload["letterText"],
                    template_code=payload["templateCode"],
                    target_entity=payload["targetEntity"],
                    round_number=int(payload.get("round") or 1),
                    items=payload.get("items") or [],
                    docs=payload.get("docs") or [],
                    prior_responses=payload.get("priorResponses") or [],
                )
            except (TypeError, ValueError) as exc:
                self._send_json(400, {"error": str(exc) or "Invalid validation request."})
                return
            self._send_json(200, result)
            return

        self._send_json(404, {"error": "Not found."})

    def log_message(self, fmt: str, *args: Any) -> None:
        print(f"[dispute-engine] {self.address_string()} - {fmt % args}")


def main() -> None:
    parser = argparse.ArgumentParser(description="CRM3 dispute engine HTTP service")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8010)
    args = parser.parse_args()
    server = ThreadingHTTPServer((args.host, args.port), DisputeEngineHandler)
    print(f"CRM3 dispute engine listening on http://{args.host}:{args.port}")
    server.serve_forever()


if __name__ == "__main__":
    main()
