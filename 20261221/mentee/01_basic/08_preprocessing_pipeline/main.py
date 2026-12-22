"""8교시 전처리 파이프라인 실행 진입점.
실행: python 08_preprocessing_pipeline/main.py [--project PATH] [--compare-previous]
"""

from pathlib import Path
import sys
import argparse

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from common.config import logical_path
from pipeline import run


def main():
    parser = argparse.ArgumentParser(description="8교시 데이터 전처리 통합 파이프라인")
    parser.add_argument("--project", type=Path, help="프로젝트 설정 JSON 경로 (선택)")
    parser.add_argument(
        "--compare-previous",
        action="store_true",
        help="6교시 features.csv 결과와 일치 여부 비교",
    )
    args = parser.parse_args()

    out, manifest = run(project=args.project, compare_previous=args.compare_previous)
    print("상태:", manifest["status"], "경로:", logical_path(out))
    if manifest["status"] == "failed":
        print("오류:", manifest.get("error"))
        raise SystemExit(1)
    print("검토용 데이터입니다. 승인 전 실제 학습/적재하지 않습니다.")


if __name__ == "__main__":
    main()