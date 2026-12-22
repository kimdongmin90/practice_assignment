# 데이터 엔지니어링 강의 요약 (2026.12.21–22)

2026년 12월 21일(DAY 02 · 정형 데이터 처리)과 12월 22일(DAY 03 · 비정형 데이터 처리) 동안 학습한 핵심 내용, 실무 문서 체계, 파이프라인 구조 및 현장 메모를 정리한 문서입니다.

---

## 목차

1. [전체 학습 로드맵](#1-전체-학습-로드맵)
2. [DAY 02 · 2026.12.21 — Structured Data Processing](#2-day-02--20261221--structured-data-processing)
3. [DAY 03 · 2026.12.22 — Unstructured Data Processing](#3-day-03--20261222--unstructured-data-processing)
4. [실무 문서 체계 및 작성 시점 비교](#4-실무-문서-체계-및-작성-시점-비교)
5. [강사 핵심 메모 및 현장 실무 원칙](#5-강사-핵심-메모-및-현장-실무-원칙)
6. [인수인계 및 일정 요약](#6-인수인계-및-일정-요약)

---

## 1. 전체 학습 로드맵

```text
[원천 보존 & SHA-256 해시 검증]
 ├── 정형/반정형 (DAY 02): Profiling → Schema & Quality → Missing/Duplicate → Outlier/Cleaning
 │                          → Integration/Aggregation → Transformation/Feature → Validation → Pipeline
 └── 비정형 (DAY 03): File Inspection (1교시)
                        ├── Document: PDF/HTML Parsing (2·3교시) → OCR (4교시) → Metadata/Chunking (7교시)
                        ├── Table: PDF 표 복원 (2교시) / Excel 시트·병합 분석 (3교시)
                        └── Image: Decode·RGB·Resize/Padding/Crop (5교시) → Label 검수·중복 확인 (6교시)
                        → 품질검증 Validation (7교시) → 통합 Pipeline Export & Handover (8교시)
```

* **공통 원칙:** 원천 데이터는 절대 훼손하지 않고 보존하며, 가공·격리(reject/exclusive)·승인 데이터를 분리 관리합니다.
* **역할 구분:** 코드(CSV/JSON/JSONL/PNG/Manifest)는 자동 생성하되, **기준 정의·판정·책임 증빙 문서(Word/Excel)**는 사람이 작성·검토합니다.
* **별도 시연 항목:** 합성 파형, 팬텀 기반 교육용 DICOM, MP4 프레임, OCR 비교는 형식별 처리 원리 확인용이며 대표 통합 경로에는 포함하지 않습니다.

---

## 2. DAY 02 · 2026.12.21 — Structured Data Processing

> 키워드: `Data Engineering` · `Profiling` · `Quality` · `Cleaning` · `Integration` · `Feature` · `Validation` · `Pipeline`  
> 중요 챕터: **2, 7, 8장** (품질관리 계획, 품질검증, 통합 파이프라인 및 인수인계)

### 01. Data Profiling
* **목적:** 원천 데이터의 구조와 품질을 조사한 뒤 데이터 사전(`data_dictionary.xlsx`)을 작성합니다.
* **원천 보존:** 12/18 수집 결과 및 출처·해시를 확인하고, 제공 데이터 또는 직접 수집 데이터를 선택합니다.
* **실제 원천:**
  * Iris (`150×5`), Wine (`178×14`), Dry Bean (`13,611×17`), 동일 Iris XLSX, GeoJSON (`58 Feature`)
* **탐색:** `shape` / `info` / `describe` / `isna` / `duplicated` / `nunique` (통계는 탐색용이며 첫 줄·필드 의미·단위 확인 후 Loader 설계)
* **산출물:**
  * 자동 생성: `data_profile.json`, `profile_report.csv`, `PNG`
  * 직접 작성: `data_dictionary.xlsx`, `data_profiling_report.docx`

### 02. Schema & Quality
* **Schema:** 기대 필드·자료형·범위·제약을 정의하며, 단순 `dtype`과 구분합니다.
* **품질 6개 관점:** 완전성, 유효성, 유일성, 일관성, 정확성, 적시성
* **Rule ID:** `COM-001`, `VAL-001/002`, `UNI-001`, `CON-001`, `REC-001`, `ACC-001`
* **산출물:** `data_quality_plan.docx`, `preprocessing_design.docx`, `schema.json`
* **주의:** 계획서에 없는 기준을 임의 적용하지 않으며, 정확성은 독립 원천 대조가 필요합니다.

### 03. Missing & Duplicate
* **결측 구분:** `NaN`, `None`, 빈 문자열, 특수 코드, `0`을 구분합니다. (`MCAR` / `MAR` / `MNAR`)
* **처리 정책:** 삭제·격리·대체·유지. 대체 통계 `fit`은 **Train에서만** 수행합니다.
* **실제 Iris:** 결측 0개, 동일 측정값 후보 2행, 초과 1행 (실제 개체 중복 여부 미확인)
* **산출물:** `missing_report.csv`, `duplicate_candidates.csv`, `rejected_rows.csv`
* **주의:** 실제 원천과 테스트 오류 사본을 분리하고 자동 삭제하지 않습니다.

### 04. Outlier & Cleaning
* **IQR:** `IQR = Q3 - Q1`, `[Q1 - k×IQR, Q3 + k×IQR]` 밖을 후보로 탐지합니다.
  * **실제 Wine:** `Q1=88`, `Q3=107`, `k=1.5` → `59.5~135.5`, 후보 `136, 139, 151, 162`
* **Z-score:** `(x - mean) / std` (`std=0`이면 계산 불가)
* **처리 정책:** 유지·격리·삭제·Clipping의 근거와 영향을 문서로 남기고, 정제 전후 행 수와 원천을 보존합니다.

### 05. Integration & Aggregation
* **Flattening:** GeoJSON `properties`를 펼쳐 58행 테이블 구성. API 응답은 시간·배열·단위 확인 필수.
* **Concat / Merge:** 독립 관측 행 연결 vs Key 기준 결합.
* **Cardinality:** `N:1 Lookup`, `merge(validate="many_to_one")`, `indicator` 활용.
* **GroupBy:** Class별 `count`·`mean`·`min`·`max` 산출. 분석 집계를 정답 기반 학습 입력으로 사용 금지.
* **주의:** Iris CSV와 XLSX는 같은 150개 측정값이므로 `300행`으로 합치지 않습니다.

### 06. Transformation & Feature Engineering
* **Feature:** 꽃잎 곱(면적 대용) 및 비율(분모 양수 보장) 생성 후 데이터 사전 갱신.
* **Encoding / Scaling:** One-Hot, Standardization, Min-Max (라벨과 입력 구분).
* **누수 방지:** Train·Validation·Test 분리 후 **Train만 `fit`**, 나머지는 `transform`.
* **산출물:** `features.csv`, Feature 정의서 / 전처리 설계서.
* **일정:** 행 단위 Feature 저장 후 **12/28**에 학습용 `fit`과 평가를 수행합니다.

### 07. Validation
* **실제 Iris 실행:** 150행 유지, 격리 0, 9개 열, `sample_id` 고유, 필수 검사 통과.
* **판정 (`review_required`):** 기술 기준 통과 상태이나 동일값 후보·출처·독립 정확성 검토 필요.
* **Fixture:** 잘못된 값·라벨·빈 파일·스키마 실패를 분리해 테스트.
* **산출물:** 직접 작성 `quality_assessment_report.docx` / 자동 생성 `quality_report.json`, `validation_results.csv`.

### 08. Structured Processing Pipeline
* **흐름:** `원천 → Loader → Clean → Mapping → Feature → Validate → Export`
* **실행:** `common/loaders.py`와 `run_preprocessing.py`를 작업 루트에 저장 후 실행.
* **기록:** 고유 실행 폴더, 원천 및 결과 SHA-256, 규칙 버전, 상태.
* **실제 결과:** `150×5 → 150×9`, 격리 0, 후보 2행 유지, 검토용 `processed.csv`.
* **인수인계:** Dry Bean은 `13,611행 × 18열`로 **12/23** 전달, **12/28**에는 검토 후 별도 사본의 측정값 16개를 학습에 활용.

---

## 3. DAY 03 · 2026.12.22 — Unstructured Data Processing

> 키워드: `Data Engineering` · `전처리 과정 및 실무 문서 개요`  
> 중요 챕터: **1, 7장** (전체 과정·품질검증) / 구현 난이도 높음: **2, 3장**

### 01. 전처리 전체 과정 및 산출물
| 단계 | 교시 | 주요 내용 | 대표 산출물 |
| :--- | :---: | :--- | :--- |
| File Inspection | 1교시 | 형식·구조·출처·이용조건·SHA-256 확인 및 품질 기준 정의 | 인벤토리·프로파일 |
| Document Parsing | 2·3교시 | PDF/HTML 텍스트·좌표·읽기 순서·표 구조·본문 복원 | `extracted_tables.csv`, `excel_records.jsonl` |
| OCR | 4교시 | 필요한 이미지 영역 문자 인식 | OCR 결과 |
| Image Processing | 5·6교시 | Decode·RGB·Resize/Padding/Crop, Label 정의·검수·중복 확인 | `images/`, `labels.csv` |
| Metadata & Chunking | 7교시 | Metadata 부여 및 분할 | `documents.jsonl`, `chunks.jsonl` |
| Validation | 7교시 | 파싱 누락·빈 Chunk·출처·Offset·라벨·원천 보존 검사 | 검증 결과·부적합 기록 |
| Export & Handover | 8교시 | 가공 데이터·품질검사 결과·Manifest·보고서·명세서 전달 | 12/23 ETL 및 RAG/AI 입력 후보 |

* **실제 대표 실행:** 문서 59개 · Chunk 427개(350자/50자) · PDF 표 41행 · Excel 150행 · 이미지 1장 (`review_required`).

### 02. 비정형 처리 주요 기술 포인트
* **PDF / Excel / HTML:** 텍스트 PDF와 벡터(텍스트) PDF·이미지 PDF 구분 명시. Excel은 60~70%가 정형, 나머지는 표·이미지가 섞인 비정형 가능성 존재. 파싱 불가 그림/픽토그램은 미분류 후속 개발로 분리.
* **OCR 전처리 & 지표:** 낙서·메모·음영 보정 후 `Grayscale`·노이즈 제거·`Thresholding`(픽셀 기준 이진화) 적용. 단, 무조건 성능 개선을 보장하지 않으므로 사람이 만든 Golden Set과 대조하고 **CER, WER, Confidence**를 확인.
* **신호 & Metadata:** 아날로그 신호 디지털 변환 순서 `표본화 → 양자화 → 부호화(복화)`. Metadata 임의 변경 금지, 이미지별 Metadata 도출.
* **Chunking & RAG:** 문장 단절 방지를 위해 마침표(`.`) 기준 경계 고려. `sliding window`는 중복(`duplication`)과 구분해 활용. `chunk size`·`overlap`이 커지면 정확도는 오르나 출력 토큰 감소, 너무 작으면 할루시네이션·문맥 손실 위험 증가.

---

## 4. 실무 문서 체계 및 작성 시점 비교

### DAY 02 기준 업무 문서
| 문서 / 저장 경로 | 형식 | 작성 시점 | 작성 목적 |
| :--- | :--- | :--- | :--- |
| `reports/data_dictionary.xlsx` | Excel | 1교시 직후 / 6교시 갱신 | 필드 의미·자료형·단위·허용값 공유 |
| `reports/data_profiling_report.docx` | Word | 1교시 탐색·시각화 후 | 탐색 수치·그래프·후속 검토 기록 |
| `reports/data_quality_plan.docx` | Word | 2교시 전처리 전 / 변경 시 갱신 | 검사 지표·목표·부적합 처리·승인 조건 |
| `reports/preprocessing_design.docx` | Word | 2교시 초안 → 3~6교시 갱신 | 원천 구조와 품질 기준을 파일·함수·순서로 연결 |
| `reports/data_mapping.xlsx` | Excel | 5교시 구현 전 / Key 변경 시 | 원천·목적지 필드 대응 및 결합 관계 (사전 통합 가능) |
| `reports/feature_definition.xlsx` | Excel | 6교시 구현 전 / 사전 갱신 | 파생 변수 의미·계산식·입력·제약 (AI 담당자 협업 가능) |
| `reports/quality_assessment_report.docx` | Word | 7교시 검사·재검사 후 | 계획 대비 실제 결과 비교 및 전달 판정 |
| `reports/preprocessing_report.docx` | Word | 8교시 Pipeline 실행 후 | 실제 처리량·전후 결과·오류·그래프·후속 조치 |
| `reports/dataset_specification.docx` | Word | 8교시 초안 → 인수인계 전 갱신 | 구조·활용 제한·버전 전달 (AI 엔지니어 대상) |

### DAY 03 기준 실무 문서 추가 사항
* `source_inventory.xlsx` (1교시 탐색 후): 파일 형식·구조·수량·출처와 탐색 결과
* `labeling_guideline.docx` (6교시 라벨링 전): Class 정의·라벨 단위·예외/제외 기준
* `label_review.xlsx` (6교시 라벨 확인 후): 파일별 라벨·검수 근거·판정·검토 상태
* `chunk_metadata_spec.xlsx` (7교시 구현 전·검증 후 갱신): 분할 단위·Size·Overlap·원천 위치·검사 규칙

---

## 5. 강사 핵심 메모 및 현장 실무 원칙

* **문서·거버넌스:**
  * 원래는 데이터 품질관리 계획서 작성 후 전처리 진행이 FM(2024년 이후 제도화 흐름).
  * 금융·대기업 감사 대비를 위해 **품질검증 결과보고서**는 필수(책임 소재·보안·성과 증빙).
  * **데이터 전처리 결과보고서**는 상사 보고 및 성과관리용, **데이터셋 명세서**는 AI 엔지니어 인계용.
  * 가상승인은 데이터 담당자 본인이 내리며, AI 초안은 반드시 검토 후 최종본을 직접 작성.
  * 개인정보 취급 시 **ISMS-P** 인증 관점의 품질관리 고려.
  * 문서 버전 관리: `v1(메이저).2(마이너)` — 큰 틀 변형은 메이저, 세부 변동은 마이너.
* **데이터 처리·모델링:**
  * `0`과 결측(`NaN`/`Null`) 구분 필수. 결측 약 15% 내외 중앙값 대체 고려 가능하나 그 이상은 편향 주의, 시계열은 대체 후 사유 명시.
  * 중복 값이 있어도 다른 개체일 수 있으므로 무조건 삭제 금지.
  * 삭제·제외 데이터도 격리 보관(`Rawdata`, `전처리 데이터`, `격리(reject/exclusive) 데이터`).
  * **분할 후 표준화** 원칙(표준화 후 분할 금지).
  * Data Augmentation은 무작위 적용하되 약 15% 내외 확대(강사 개인 견해).
  * 종합 판정에서 모델 학습·추가 수집·재수집 여부를 직접 결정.
* **코드·아키텍처·프롬프팅:**
  * `loader.py`는 파일 형태(`csv`, `xlsx`, `json` 등)별 폴더/모듈 분리 및 함수·클래스 단위 관리.
  * `schema.json`은 원본 파일명·일부 샘플을 제공해 코드로 생성하는 방식 활용.
  * TODO 스크립트를 무작정 넘기기보다 내 데이터 기반 구현 연습 권장.
  * **Apache Airflow** 등 오케스트레이션 도구 인지 및 패키지 모듈화.
  * LLM 프롬프팅 순서: **1. 현재 상황 설명 → 2. 해야 할 업무 → 3. 처리할 규칙**.
  * 포트폴리오에는 *인공지능 데이터 품질 관리 가이드라인* 관점 반영.

---

## 6. 인수인계 및 일정 요약

* **12/23:** Dry Bean (`13,611행 × 18열`) 전달 및 ETL 연계 준비.
* **12/28:** 검토 후 별도 사본의 측정값 16개를 학습에 활용하고 `fit`·평가 수행.
* **유지 자산:** 12/18 수집 계획·출처 검토·카탈로그·수집 결과보고서 및 코드·데이터·검증 근거·문서 동봉.
