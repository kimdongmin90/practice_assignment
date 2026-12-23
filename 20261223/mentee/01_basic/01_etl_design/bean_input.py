"""Dry Bean · 1교시. 난이도 폴더에서 지정한 명령으로 실행합니다."""
from common.storage import require


def check_size(sm):
    # TODO 20261223-B-01-03 · 원본 보존과 전달 열 수 검사 [필수]
    # 입력과 수행 · sm의 input_rows와 processed_rows가 모두 13,611이고 processed_columns가 18인지 require로 확인하세요.
    # 판단 기준 · 원천 17열에 sample_id 한 열만 붙였습니다. 정형 표에는 후보 136행이 모두 남아 있어야 합니다.
    # 확인 · 13,543행으로 미리 줄였다면 수신을 중단합니다.
    # BEGIN 20261223-B-01-03
    require(
        sm.get('input_rows') == 13611
        and sm.get('processed_rows') == 13611
        and sm.get('processed_columns') == 18,
        'Dry Bean 크기 불일치: input_rows/processed_rows=13611, processed_columns=18 필요',
    )
    # END 20261223-B-01-03
