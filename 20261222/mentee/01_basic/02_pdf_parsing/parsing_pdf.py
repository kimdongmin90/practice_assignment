import json
import shutil
from pathlib import Path

import fitz  # PyMuPDF
from PIL import Image
import pytesseract

# Windows에서 Tesseract가 PATH에 없을 경우 주석 해제 후 경로 수정
# pytesseract.pytesseract.tesseract_cmd = r"C:\Program Files\Tesseract-OCR\tesseract.exe"

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
INPUT_DIR = DATA_DIR / "input"
OUTPUT_DIR = DATA_DIR / "output"
HYBRID_DIR = DATA_DIR / "hybrid"

# 판별 임계값 (데이터 특성에 맞게 조정 가능)
MIN_TEXT_CHARS = 20        # 페이지 내 이 글자 수 이상이면 '텍스트 있음'으로 판단
OCR_LANG = "kor+eng"       # 한글+영문 OCR (영어만 필요하면 "eng")
OCR_DPI = 200              # 스캔 페이지 렌더링 해상도


def classify_pdf(pdf_path: Path) -> tuple[str, dict]:
    """
    PDF의 각 페이지를 검사하여 'vector', 'image', 'hybrid' 중 하나로 판별합니다.
    - vector : 모든 페이지에 텍스트가 충분히 존재하고 이미지 전용 페이지가 없음
    - image  : 텍스트가 거의 없고 이미지(스캔)로 구성된 페이지들만 존재
    - hybrid : 텍스트 페이지와 이미지(스캔) 페이지가 섞여 있거나, 한 페이지에 텍스트와 이미지가 혼재
    """
    doc = fitz.open(pdf_path)
    total_pages = len(doc)
    text_only_pages = 0
    image_only_pages = 0
    mixed_pages = 0
    page_details = []

    for idx, page in enumerate(doc, start=1):
        text = page.get_text("text").strip()
        char_count = len(text)
        image_count = len(page.get_images(full=True))

        has_text = char_count >= MIN_TEXT_CHARS
        has_image = image_count > 0

        if has_text and has_image:
            page_type = "mixed"
            mixed_pages += 1
        elif has_text and not has_image:
            page_type = "text"
            text_only_pages += 1
        elif not has_text and has_image:
            page_type = "image"
            image_only_pages += 1
        else:
            page_type = "empty"

        page_details.append({
            "page": idx,
            "type": page_type,
            "char_count": char_count,
            "image_count": image_count,
        })

    doc.close()

    if mixed_pages > 0 or (text_only_pages > 0 and image_only_pages > 0):
        pdf_type = "hybrid"
    elif image_only_pages > 0 and text_only_pages == 0:
        pdf_type = "image"
    else:
        pdf_type = "vector"

    summary = {
        "total_pages": total_pages,
        "text_only_pages": text_only_pages,
        "image_only_pages": image_only_pages,
        "mixed_pages": mixed_pages,
        "pages": page_details,
    }
    return pdf_type, summary


def parse_vector_pdf(pdf_path: Path) -> list[dict]:
    """벡터 PDF에서 페이지별 텍스트를 직접 추출합니다."""
    doc = fitz.open(pdf_path)
    contents = []
    for idx, page in enumerate(doc, start=1):
        contents.append({
            "page": idx,
            "method": "vector_text",
            "text": page.get_text("text").strip(),
        })
    doc.close()
    return contents


def parse_image_pdf_with_ocr(pdf_path: Path) -> list[dict]:
    """이미지(스캔) PDF의 각 페이지를 이미지로 렌더링한 뒤 OCR로 텍스트를 추출합니다."""
    doc = fitz.open(pdf_path)
    contents = []
    zoom = OCR_DPI / 72
    matrix = fitz.Matrix(zoom, zoom)

    for idx, page in enumerate(doc, start=1):
        pix = page.get_pixmap(matrix=matrix)
        img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
        ocr_text = pytesseract.image_to_string(img, lang=OCR_LANG).strip()
        contents.append({
            "page": idx,
            "method": "ocr",
            "text": ocr_text,
        })
    doc.close()
    return contents


def process_all_pdfs() -> None:
    INPUT_DIR.mkdir(parents=True, exist_ok=True)
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    HYBRID_DIR.mkdir(parents=True, exist_ok=True)

    pdf_files = sorted(INPUT_DIR.glob("*.pdf"))
    if not pdf_files:
        print(f"[안내] 입력 폴더에 PDF 파일이 없습니다: {INPUT_DIR}")
        return

    for pdf_path in pdf_files:
        print(f"\n[검사 시작] {pdf_path.name}")
        pdf_type, summary = classify_pdf(pdf_path)
        print(
            f"  -> 판별 결과: {pdf_type.upper()} "
            f"(전체 {summary['total_pages']}p | "
            f"텍스트 {summary['text_only_pages']}p, "
            f"이미지 {summary['image_only_pages']}p, "
            f"혼합 {summary['mixed_pages']}p)"
        )

        # 4. 복합(하이브리드) PDF는 처리하지 않고 별도 폴더에 격리
        if pdf_type == "hybrid":
            quarantine_pdf = HYBRID_DIR / pdf_path.name
            shutil.copy2(pdf_path, quarantine_pdf)

            meta_path = HYBRID_DIR / f"{pdf_path.stem}_hybrid.json"
            with meta_path.open("w", encoding="utf-8") as f:
                json.dump(
                    {
                        "source_file": pdf_path.name,
                        "pdf_type": "hybrid",
                        "status": "quarantined",
                        "reason": "텍스트와 이미지가 혼재된 복합 PDF로 격리됨",
                        "summary": summary,
                    },
                    f,
                    ensure_ascii=False,
                    indent=2,
                )
            print(f"  -> [격리 완료] {quarantine_pdf}")
            continue

        # 2. 이미지(스캔) PDF -> OCR 수행
        if pdf_type == "image":
            contents = parse_image_pdf_with_ocr(pdf_path)
        # 3. 벡터 PDF -> 내부 텍스트 직접 추출
        else:
            contents = parse_vector_pdf(pdf_path)

        # 7. data/output 폴더에 JSON 저장
        output_path = OUTPUT_DIR / f"{pdf_path.stem}.json"
        result = {
            "source_file": pdf_path.name,
            "pdf_type": pdf_type,
            "status": "parsed",
            "summary": {
                "total_pages": summary["total_pages"],
                "text_only_pages": summary["text_only_pages"],
                "image_only_pages": summary["image_only_pages"],
                "mixed_pages": summary["mixed_pages"],
            },
            "content": contents,
        }
        with output_path.open("w", encoding="utf-8") as f:
            json.dump(result, f, ensure_ascii=False, indent=2)

        print(f"  -> [저장 완료] {output_path}")


if __name__ == "__main__":
    process_all_pdfs()