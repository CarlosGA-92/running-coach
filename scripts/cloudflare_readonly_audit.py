#!/usr/bin/env python3
"""Read-only Cloudflare Workers audit. Never persists or prints downloaded code."""
import hashlib
import json
import os
import subprocess
import sys
import urllib.error
import urllib.request

API = "https://api.cloudflare.com/client/v4"
TARGETS = {"cool-base-171a": "worker.js", "running-coach-mcp": None}
PR4_REVIEWED_SHA = "3df427a1d6010b17ea0f0ea8851d69613256a640"


class AuditError(Exception):
    pass


def api_get(account_id, token, path):
    request = urllib.request.Request(
        f"{API}/accounts/{account_id}/workers/{path}",
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/json, application/javascript, text/plain",
            "User-Agent": "running-coach-readonly-audit",
        },
        method="GET",
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return response.status, response.read()
    except urllib.error.HTTPError as exc:
        raise AuditError(f"Cloudflare API respondió HTTP {exc.code}.") from None
    except (urllib.error.URLError, TimeoutError):
        raise AuditError("No se pudo completar una consulta a Cloudflare.") from None


def api_json(account_id, token, path):
    status, body = api_get(account_id, token, path)
    if status != 200:
        raise AuditError(f"Cloudflare API respondió HTTP {status}.")
    try:
        payload = json.loads(body)
    except (ValueError, UnicodeDecodeError):
        raise AuditError("Cloudflare devolvió una respuesta JSON no válida.") from None
    if payload.get("success") is not True:
        raise AuditError("Cloudflare rechazó una consulta; revisa el alcance del token.")
    return payload.get("result")


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def normalize_line_endings(data):
    # Only normalize CRLF/CR to LF; do not strip whitespace or alter source text.
    return data.replace(b"\\r\\n", b"\\n").replace(b"\\r", b"\\n")


def git_file(revision, path):
    try:
        return subprocess.check_output(
            ["git", "show", f"{revision}:{path}"],
            stderr=subprocess.DEVNULL,
        )
    except subprocess.CalledProcessError:
        return None


def as_list(value):
    if isinstance(value, list):
        return value
    if isinstance(value, dict):
        # Cloudflare wraps these paginated collections in result.items/deployments.
        for key in ("items", "deployments"):
            if isinstance(value.get(key), list):
                return value[key]
        return [value]
    return []


def audit_worker(account_id, token, script_name, main_source, candidate_source):
    status, remote_source = api_get(
        account_id, token, f"scripts/{script_name}/content/v2"
    )
    if status != 200 or not remote_source:
        raise AuditError(f"No se pudo descargar el contenido de {script_name}.")

    # Cloudflare documents a second GET endpoint for the original, non-JSON-encoded
    # script. Compare both representations without persisting or printing either body.
    original_status, original_source = api_get(
        account_id, token, f"scripts/{script_name}"
    )
    if original_status != 200 or not original_source:
        raise AuditError(f"No se pudo descargar la representación original de {script_name}.")

    remote_hash = sha256(remote_source)
    original_hash = sha256(original_source)
    remote_normalized_hash = sha256(normalize_line_endings(remote_source))
    original_normalized_hash = sha256(normalize_line_endings(original_source))

    def compare(local_source):
        if local_source is None:
            return {
                "resultado": "sin contraparte local",
                "coincidencia_bytes_content_v2": None,
                "coincidencia_bytes_original": None,
                "coincidencia_normalizada_original": None,
            }
        return {
            "resultado": "idéntico" if original_source == local_source else "DIFERENTE",
            "coincidencia_bytes_content_v2": remote_source == local_source,
            "coincidencia_bytes_original": original_source == local_source,
            "coincidencia_normalizada_original": (
                normalize_line_endings(original_source) == normalize_line_endings(local_source)
            ),
        }

    main_match = compare(main_source)
    candidate_match = compare(candidate_source)

    # Query only the two pre-approved script names. Never enumerate the account's Workers.
    settings = api_json(account_id, token, f"scripts/{script_name}/settings") or {}
    deployments = api_json(account_id, token, f"scripts/{script_name}/deployments")
    versions = api_json(account_id, token, f"scripts/{script_name}/versions?per_page=5")

    deployment_list = as_list(deployments)
    active_deployment = deployment_list[0] if deployment_list else {}
    active_versions = []
    for item in as_list(active_deployment.get("versions")):
        active_versions.append({
            "version_id": item.get("version_id") or item.get("id") or "no disponible",
            "percentage": item.get("percentage"),
        })

    version_summary = []
    for item in as_list(versions)[:5]:
        meta = item.get("metadata") or {}
        version_summary.append({
            "id": item.get("id", "no disponible"),
            "number": item.get("number"),
            "created_on": meta.get("created_on"),
            "source": meta.get("source"),
        })

    bindings = []
    for binding in as_list(settings.get("bindings")):
        name, kind = binding.get("name"), binding.get("type")
        if isinstance(name, str) and isinstance(kind, str):
            bindings.append({"name": name, "type": kind})

    return {
        "worker": script_name,
        "sha256_cloudflare_content_v2": remote_hash,
        "sha256_cloudflare_original": original_hash,
        "sha256_cloudflare_content_v2_normalized": remote_normalized_hash,
        "sha256_cloudflare_original_normalized": original_normalized_hash,
        "bytes_content_v2": len(remote_source),
        "bytes_original": len(original_source),
        "representaciones_cloudflare_identicas": remote_source == original_source,
        "comparacion_main_worker_js": main_match,
        "comparacion_pr4_worker_js": candidate_match,
        "deployment_activo": {
            "id": active_deployment.get("id"),
            "created_on": active_deployment.get("created_on"),
            "source": active_deployment.get("source"),
            "versions": active_versions,
        },
        "versiones_recientes": version_summary,
        "compatibility_date": settings.get("compatibility_date"),
        "compatibility_flags": settings.get("compatibility_flags") or [],
        "usage_model": settings.get("usage_model"),
        "bindings_solo_nombre_y_tipo": bindings,
    }


def main():
    account_id = os.environ.get("CF_ACCOUNT_ID", "").strip()
    token = os.environ.get("CF_API_TOKEN", "")
    if not account_id or not token:
        raise AuditError("Falta CF_ACCOUNT_ID o CF_API_TOKEN en el entorno protegido.")

    actual_pr4 = subprocess.check_output(
        ["git", "rev-parse", "refs/remotes/origin/pr-4"],
        text=True,
        stderr=subprocess.DEVNULL,
    ).strip()
    if actual_pr4 != PR4_REVIEWED_SHA:
        raise AuditError("El commit de PR #4 no coincide con la revisión fijada; auditoría cancelada.")

    main_source = git_file("origin/main", "worker.js")
    candidate_source = git_file(PR4_REVIEWED_SHA, "worker.js")
    results = []
    for name, local_path in TARGETS.items():
        has_repo_source = local_path is not None
        try:
            results.append(audit_worker(
                account_id,
                token,
                name,
                main_source if has_repo_source else None,
                candidate_source if has_repo_source else None,
            ))
        except AuditError as exc:
            if "HTTP 404" in str(exc):
                results.append({"worker": name, "resultado": "no encontrado o no autorizado"})
                continue
            raise

    report = {
        "resultado": "completado",
        "alcance": "solo lectura; sin D1, secretos, valores de variables ni código fuente",
        "workers_auditados": results,
    }
    rendered = json.dumps(report, ensure_ascii=False, indent=2)
    summary_path = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary_path:
        with open(summary_path, "a", encoding="utf-8") as summary:
            summary.write("## Auditoría Cloudflare de solo lectura\n\n")
            summary.write("```json\n")
            summary.write(rendered)
            summary.write("\n```\n")
    print("Auditoría completada. Solo se publicaron metadatos filtrados y hashes; no se guardó ni publicó código descargado.")


if __name__ == "__main__":
    try:
        main()
    except AuditError as exc:
        print(f"AUDITORÍA CANCELADA: {exc}", file=sys.stderr)
        sys.exit(1)
