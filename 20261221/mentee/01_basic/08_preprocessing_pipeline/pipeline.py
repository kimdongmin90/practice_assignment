"""8교시 전처리 통합 파이프라인 실행 모듈."""

from pathlib import Path
import sys
import tempfile
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from common.config import PERIODS, output, write_json, save_csv, sha256
from common.context import get_context, load_stage
from check_progress import inspect_tasks
from manifest import init_manifest, collect_and_verify_files, record_failure, save_manifest
from plotting import draw_comparison

# 숫자로 시작하는 교시 폴더는 일반 import 문에서 패키지명이 될 수 없습니다.
# 각 교시의 구현 파일을 재사용하기 위해 폴더를 명시적으로 추가합니다.
for period in [3, 4, 5, 6, 7]:
    period_path = str(ROOT / PERIODS[period - 1])
    if period_path not in sys.path:
        sys.path.insert(0, period_path)

from clean_data import clean_project
from merge_labels import merge_labels
from aggregate import aggregate
from make_features import make_features, feature_plot
from quality_check import assess, save_report


def run(project=None, compare_previous=False, *, destination=None):
    out = Path(
        tempfile.mkdtemp(
            prefix="preprocess_",
            dir=destination if destination is not None else output(8),
        )
    )
    manifest = init_manifest(out)
    try:
        # 사전 점검은 이번 교시의 미완성 위치를 번호순으로 한 번에 알려 줍니다.
        manifest["stage"] = "preflight"
        _, unfinished = inspect_tasks(8, start=8)
        if unfinished:
            raise ValueError("8교시 미완성 또는 문법 오류 — " + " / ".join(unfinished))

        manifest["stage"] = "load"
        ctx = get_context(project)
        manifest.update(ctx.evidence())

        manifest["stage"] = "clean"
        clean, rejected, candidates = clean_project(ctx, out)
        if clean.empty:
            raise ValueError("정제 후 빈 데이터: 내보내기 중단")

        manifest["stage"] = "integrate"
        merged, merge_report = merge_labels(clean, ctx.schema)
        save_csv(merged, out / "merged.csv")
        write_json(out / "merge_report.json", merge_report)
        aggregate(merged, ctx.schema, out)

        manifest["stage"] = "features"
        processed = make_features(merged, ctx.schema)

        manifest["stage"] = "validate"
        result = assess(ctx, clean, rejected, candidates, processed)
        save_report(result, out)
        if result["status"] == "failed":
            raise ValueError("필수 품질 기준 실패: processed.csv 미생성")

        if compare_previous:
            manifest["stage"] = "compare"
            previous = load_stage(ctx, 6, "features.csv")
            pd.testing.assert_frame_equal(
                previous, processed, check_dtype=False, rtol=1e-9, atol=1e-10
            )
            manifest["previous_stage_comparison"] = "pass"
        else:
            manifest["previous_stage_comparison"] = "not_requested"

        manifest["stage"] = "export"
        draw_comparison(ctx, result, out)
        feature_plot(processed, ctx.schema, out)

        # 마지막 순간까지 원천이 바뀌지 않았는지 확인합니다.
        if sha256(ctx.source) != ctx.source_hash:
            raise ValueError("원천 변경: 내보내기 중단")
        save_csv(processed, out / "processed.csv")

        manifest["stage"] = "evidence"
        manifest["files"] = collect_and_verify_files(out)
        manifest.update(
            status=result["status"],
            stage="completed",
            input_rows=result["input_rows"],
            processed_rows=result["processed_rows"],
            processed_columns=result["processed_columns"],
            rejected_rows=result["rejected_rows"],
            duplicate_candidates=result["duplicate_candidates"],
            delivery="review_only",
            approved=False,
        )
    except Exception as exc:
        record_failure(manifest, out, exc)

    save_manifest(manifest, out)
    return out, manifest