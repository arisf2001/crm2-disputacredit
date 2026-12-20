# CRM3 — Motor de disputa

Motor determinístico de disputas de crédito para el CRM3 (Clearpath). Comparte
la biblioteca jurídica de 58 plantillas del CRM2, pero está escrito en Python
para integrarse con el backend Python del CRM3.

El motor no llama a una IA y no escribe en la base de datos. Recibe el
expediente del cliente, las plantillas activas y las respuestas previas de los
burós; devuelve un plan completo que el CRM puede previsualizar, aprobar y
guardar.

## Qué decide el motor

- **Ronda**: R1, R2 (Verified / Partial / Frivolous / MOV) y R3.
- **Destinatario**: buró (CRA), acreedor original (FURNISHER), cobrador
  (DEBT_COLLECTOR) o regulador (CFPB).
- **Plantilla**: selección determinística por categoría, ronda, destinatario y
  respuesta previa.
- **Agrupación**: por buró + plantilla, por cuenta, por acreedor o una sola
  carta de escalación.
- **Control de calidad**: 11 controles bloqueantes (DLA vs. Last Reported,
  Last Verified, fraude sin reporte, pago sin prueba, documentos fantasma,
  cuentas positivas, contrato original, ley improcedente, Metro 2, acuerdo
  auto-derrotante, partidas ya eliminadas).
- **Expediente**: reporta documentos faltantes y bloquea cartas que no pueden
  sostenerse con evidencia.

## Uso como librería

```python
from dispute_engine import build_dispute_plan

plan = build_dispute_plan(
    client={
        "id": "client-1",
        "fullName": "Patria Peralta",
        "address": "221 E Court St",
        "city": "Allentown",
        "state": "PA",
        "zip": "18109",
        "ssnLast4": "8754",
        "dob": "1981-11-01",
        "currentRound": 2,
        "documents": [
            {"type": "ID_FRONT", "fileName": "lic.jpeg"},
            {"type": "PROOF_OF_ADDRESS", "fileName": "bill.jpg"},
        ],
        "items": [
            {
                "id": "item-1",
                "bureau": "EQUIFAX",
                "creditorName": "JPMCB CARD",
                "accountNumber": "****7590",
                "category": "CHARGE_OFF",
                "statusText": "Closed (01/01/2024) | Payment Status: Collection/Chargeoff",
                "balance": "$2,450",
                "dla": "01/01/2024",
            }
        ],
        "responses": [
            {"round": 1, "bureau": "EQUIFAX", "outcome": "VERIFIED", "receivedAt": "2026-12-01"}
        ],
    }
)

for letter in plan["letters"]:
    print(letter["title"], letter["templateCode"], letter["blocked"])
```

`build_dispute_plan` acepta tanto `camelCase` como `snake_case` en las partidas
y en el cliente, para adaptarse al modelo de datos existente del CRM3.

## Uso como servicio HTTP

```bash
PYTHONPATH=crm3 python -m dispute_engine --host 127.0.0.1 --port 8010
# equivalente: python -m dispute_engine.service
```

Abre `http://127.0.0.1:8010/` para probar el motor con un expediente de
ejemplo. Endpoints:

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET | `/` | Página de prueba con expediente de ejemplo. |
| GET | `/health` | Estado y número de plantillas. |
| GET | `/templates?round=2&target=CRA` | Catálogo filtrable. |
| POST | `/process` | Recibe `{client}` y devuelve el paso del área de disputa: agregar reporte, analizar, esperar o generar cartas. |
| POST | `/plan` | Recibe `{client, templates?, options?}` y devuelve `{plan}`. |
| POST | `/validate` | Recibe `{letterText, templateCode, targetEntity, ...}` y devuelve el QC. |

Protección opcional con `DISPUTE_ENGINE_TOKEN`; el cliente debe enviar
`Authorization: Bearer <token>`.

## Integración en el backend del CRM3

El servidor Python del CRM3 puede importar el paquete directamente:

```python
from dispute_engine import build_dispute_plan, dispute_process_state

def api_dispute_engine_plan(client_id: int) -> dict:
    client = load_client_bundle(client_id)  # client + reports + items + docs + responses
    return build_dispute_plan(client=client, options={"groupingMode": "AUTO"})

def api_dispute_area(client_id: int) -> dict:
    client = load_client_bundle(client_id)
    return dispute_process_state(client)
```

`dispute_process_state` devuelve `stage` y `nextAction` para que el área de
disputa no quede vacía:

- `ADD_REPORT` / `add_report`: el cliente no tiene reporte.
- `ANALYZE_REPORT` / `analyze_report`: hay reporte cargado sin analizar.
- `ANALYZING` / `wait`: el análisis está en curso.
- `NO_DISPUTABLE_ITEMS` / `review_items`: el reporte se analizó sin partidas disputables.
- `READY_FOR_LETTERS` / `generate_letters`: hay partidas para generar cartas.

El bundle debe incluir `reports` con `status` (`LOADED`, `ANALYZING`,
`ANALYZED` o `FAILED`) y `items` con `isDisputable` y `selected`.

Y para persistir las cartas aprobadas, el CRM3 debe crear su tabla de cartas
(o reutilizar la de documentos) con, como mínimo:

```sql
CREATE TABLE IF NOT EXISTS dispute_letters (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id INTEGER NOT NULL,
    round INTEGER NOT NULL,
    title TEXT NOT NULL,
    recipient_type TEXT NOT NULL,
    recipient_name TEXT NOT NULL,
    recipient_address TEXT,
    bureau TEXT,
    template_code TEXT NOT NULL,
    item_ids_json TEXT NOT NULL,
    body_text TEXT NOT NULL,
    quality_json TEXT,
    approval_status TEXT NOT NULL DEFAULT 'draft',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
```

## Pruebas

```bash
PYTHONPATH=crm3 python -m unittest discover -s crm3/tests -v
```

La suite cubre la biblioteca, selección por ronda, destinatarios, cuentas
positivas, contradicciones entre burós (ignorando la normalización día-01),
controles de calidad y el plan completo.

## Nota jurídica

El motor aplica FCRA, FDCPA y Reg V según hechos verificables del reporte. No
sustituye la revisión de un abogado licenciado ni garantiza resultados. Las
cartas se crean en borrador y deben aprobarse antes de enviarse.
