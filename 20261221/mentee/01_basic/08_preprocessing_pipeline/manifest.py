"""8교시 전처리 실행 증빙(manifest) 관리 및 저장 모듈."""

from datetime import datetime, timezone
from common.config import write_json, sha256
from verify_outputs import verify_files, inventory


def init_manifest(out):
    return {
        "run_id": out.name,
        "started_at": datetime.now(timezone.utc).isoformat(),
        "status": "running",
        "approved": False,
        "stage": "load",
        "files": {},
    }


def collect_and_verify_files(out):
    files = {
        p.relative_to(out).as_posix(): sha256(p)
        for p in sorted(out.rglob("*"))
        if p.is_file() and p != out / "preprocessing_manifest.json"
    }
    # 기록 누락이나 잘못된 지문도 같은 실행 안에서 실패로 처리합니다.
    verify_files(out, files)
    return files


def record_failure(manifest, out, exc):
    # 가장 먼저 발생한 오류를 보존합니다. 미완성 과제를 다시 부르지 않습니다.
    manifest.update(
        status="failed",
        error_type=type(exc).__name__,
        error=str(exc),
        delivery="blocked",
        approved=False,
        files={},
    )
    try:
        (out / "processed.csv").unlink(missing_ok=True)
        for name in sorted(inventory(out)):
            manifest["files"][name] = sha256(out / name)
    except Exception as secondary:
        manifest["evidence_error"] = str(secondary)


def save_manifest(manifest, out):
    # 실패했을 때에도 학생 구현과 독립적으로 기록을 저장합니다.
    manifest["finished_at"] = datetime.now(timezone.utc).isoformat()
    temp_path = out / ".manifest.tmp"
    try:
        write_json(temp_path, manifest)
        temp_path.replace(out / "preprocessing_manifest.json")
    except OSError as err:
        (out / "processed.csv").unlink(missing_ok=True)
        raise OSError(
            f"실행 기록 저장 실패 — {manifest.get('error', '저장 경로와 권한 확인')}"
        ) from err