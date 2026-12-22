# AI Agent 시스템이 움직이기 위해 필요한 모든 부품(설정, 데이터베이스, 검색기, 재순위기, AI 모델 등)을 한곳에 모아 조립하고 관리하는 '총괄 지휘본부(Runtime 클래스)'입니다.
# 프로그램이 시작될 때 모든 부품을 한 번에 조립해서 보관해 두는 Runtime이라는 조립 공장을 만들었습니다.
# 1. 부품 조립 순서 (아래층부터 위층으로):
# 	가장 기초가 되는 설정(settings)과 DB를 먼저 만들고, 그 위에 검색기(Retriever)를 얹고, 마지막에 가장 똑똑한 AgentService를 완성하는 순서로 차곡차곡 조립합니다.
# 2. 가짜 부품 끼워 넣기 가능 (의존성 주입, Dependency Injection):
# 	평소에는 실제 부품(Database, E5 등)을 쓰지만, 나중에 테스트할 때는 가짜 부품(Mock)을 외부에서 넣어줄 수 있도록 settings=None, repo=None...처럼 빈칸을 열어두었습니다.

from app.core.settings import load_settings
from app.db.connection import Database
from app.db.repository import Repository
from app.rag.embeddings import E5
from app.rag.retriever import Retriever
from app.rag.reranker import Reranker
from app.rag.pipeline import RagPipeline
from app.core.models import make_model
from app.services.rag_service import RagService
from app.core.preflight import preflight
from app.agent import AgentService

class Runtime: # 관련된 데이터(부품들)와 기능(함수들)을 하나로 묶어 찍어내는 클래스(설계도)입니다.

    # 모든 부품 조립하기 (초기화)
    def __init__(self, settings=None, repo=None, embedder=None,
                 reranker=None, model_factory=None): # def __init__(self, ...) 명령어로 설계도로 실제 물건(rt = Runtime())을 처음 만들 때 가장 먼저 자동 실행되는 준비 함수(생성자)입니다.
        self.settings = settings or load_settings() # [기초] 설정값 불러오기 (직접 준 게 없으면 기본 설정 파일에서 읽음)
                                                    # self 명령어로 자신(이 Runtime 객체)을 가리킵니다.
                                                    # self.repo = ...라고 적어두면, 나중에 health()나 close() 같은 다른 함수에서도 self.repo를 꺼내 쓸 수 있습니다.
                                                    # A or B(단축 평가 문법)로 settings or load_settings()는 "외부에서 받은 settings 값이 있으면 그걸 쓰고, 없으면(None) load_settings()를 실행해서 써라"고 명령합니다.
        self.db = None if repo is not None else Database(self.settings) # [저장소] DB 연결 및 데이터 창고(Repository) 준비
                                                                        # 외부에서 repo를 미리 주면 DB를 새로 안 열고, 없을 때만 실제 DB에 연결함
                                                                        # A if 조건 else B (삼항 연산자)는 한 줄로 줄여 쓴 if-else 문입니다.
                                                                        # repo if repo is not None else Repository(self.db)는 "repo가 비어있지 않으면 그 repo를 쓰고, 비어있으면 새로 만들어라"라는 뜻입니다.
        self.repo = repo if repo is not None else Repository(self.db) # [AI 검색 부품] 글자를 숫자로 바꾸는 임베딩기(E5)와 순위 재정렬기(Reranker) 준비
        self.embedder = embedder if embedder is not None else E5(self.settings)
        self.reranker = reranker if reranker is not None else Reranker(self.settings)
        self.model_factory = model_factory or (lambda: make_model(self.settings)) # [AI 두뇌 공장] 필요할 때마다 LLM 모델을 찍어내는 함수 준비
                                                                                  # lambda: make_model(self.settings)(람다 함수)로 모델을 지금 당장 만드는 것이 아니라, 나중에 model_factory()라고 부를 때마다 make_model(self.settings)를 실행해서 새 모델을 만들어주도록 "실행 방법"만 저장해 두는 역할입니다.
        # 기존 RAG 기능을 조립하고 신규 Service에 전달한다.
        self.pipeline = RagPipeline(
            self.settings, Retriever(self.repo, self.embedder),
            self.reranker, self.model_factory,
        ) # [파이프라인 합체] 검색기 + 재순위기 + AI 모델을 하나로 묶어 RAG 파이프라인 완성
        # BEGIN D31-B03-01
        # TODO D31-B03-01: Settings와 준비한 Pipeline으로 RagService를 생성하세요.
        self.rag_service = RagService(self.settings, self.pipeline) # [최종 서비스] 문서 검색 서비스(RagService)와 총괄 에이전트(AgentService) 완성
        # END D31-B03-01
        # Agent는 동일한 RagService와 Repository를 공유한다. 요청 처리 때 Agent를 구성한다.
        self.agent = AgentService(self.settings, self.repo, self.rag_service, self.model_factory)

    # 시스템 건강검진 하기
    def health(self):
        # BEGIN D31-B03-02
        # TODO D31-B03-02: 기존 preflight 함수로 Settings와 Repository의 준비 상태를 반환하세요.
        return preflight(self.settings, self.repo) # 조립해 둔 설정(self.settings)과 저장소(self.repo)가 정상 작동하는지 검사 결과를 돌려줌
        # END D31-B03-02

    # 안전하게 종료하기 (뒷정리)
    def close(self):
        if self.db: # 실제 DB 연결(self.db)을 열어둔 상태라면 연결을 안전하게 닫음
            self.db.close()
