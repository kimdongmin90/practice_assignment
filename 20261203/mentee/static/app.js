/* 보고서 관리 · Day34 CRUD Frontend (Vanilla JS)
 * - 같은 서버의 상대 URL(/api/v1/reports)만 사용한다. API Key 불필요.
 * - 서버 응답의 값(report_id, revision, editable 등)을 그대로 사용하고 하드코딩하지 않는다.
 * - 사용자 입력/서버 문자열은 textContent / value 로만 넣는다. (innerHTML 미사용)
 */
(() => {
  'use strict';

  const API = '/api/v1/reports';
  const PAGE_SIZE = 20;
  const TITLE_PREFIX = /^\[D33-[^\]]*\]\s*/; // 서버가 붙이는 실습용 제목 prefix

  /* 유형별 details 정의 (API 명세서 5장) */
  const CATEGORIES = {
    EXPERIMENT: {
      label: '실험',
      fields: [
        { key: 'experiment_date', label: '실험일자', type: 'date' },
        { key: 'hypothesis', label: '가설', type: 'textarea', wide: true },
        { key: 'result_summary', label: '결과 요약', type: 'textarea', wide: true },
      ],
    },
    DAILY_WORK: {
      label: '일일업무',
      fields: [
        { key: 'work_date', label: '업무일자', type: 'date' },
        { key: 'progress', label: '진행상황', type: 'text' },
        { key: 'blockers', label: '장애요인', type: 'text', optional: true, wide: true },
      ],
    },
    RESEARCH_PLAN: {
      label: '연구계획',
      fields: [
        { key: 'research_goal', label: '연구 목표', type: 'textarea', wide: true },
        { key: 'methodology', label: '연구 방법', type: 'textarea', wide: true },
        { key: 'target_date', label: '목표일', type: 'date' },
      ],
    },
    DATA_PROCESSING: {
      label: '데이터처리',
      fields: [
        { key: 'dataset_name', label: '데이터셋명', type: 'text', wide: true },
        { key: 'processing_steps', label: '처리 과정', type: 'textarea', wide: true },
        { key: 'quality_notes', label: '품질 메모', type: 'textarea', optional: true, wide: true },
      ],
    },
    PROMPT: {
      label: '프롬프트',
      fields: [
        { key: 'purpose', label: '목적', type: 'textarea', wide: true },
        {
          key: 'prompt_text', label: '프롬프트 원문', type: 'textarea', wide: true,
          hint: '원문을 바꾸면 프롬프트 버전이 서버에서 자동으로 올라갑니다.',
        },
      ],
    },
    MEETING: {
      label: '회의록',
      fields: [
        { key: 'meeting_at', label: '회의 일시', type: 'datetime' },
        { key: 'attendees', label: '참석자', type: 'text' },
        { key: 'decisions', label: '결정사항', type: 'textarea', wide: true },
      ],
    },
  };
  const DEFAULT_CATEGORY = 'DAILY_WORK';
  const INDEX_LABEL = { pending: '대기', ready: '완료', failed: '실패' };

  const FALLBACK_MESSAGE = {
    0: '서버에 연결할 수 없습니다. 서버가 실행 중인지 확인하세요.',
    403: '허용되지 않은 요청입니다. 기존 보고서이거나 다른 출처의 요청일 수 있습니다.',
    404: '보고서를 찾을 수 없습니다.',
    409: '보고서가 다른 곳에서 변경되었습니다. 다시 조회하세요.',
    422: '입력값을 확인하세요.',
    500: '서버 내부 오류가 발생했습니다. 서버 로그를 확인하세요.',
    503: '서버, DB 또는 설정에 문제가 있습니다. 서버를 점검하세요.',
  };

  /* ---------- 상태 ---------- */
  const state = {
    category: '',        // 목록 필터
    keyword: '',
    page: 1,
    total: 0,
    rows: [],
    selected: null,      // 서버에서 받은 ReportDetail
    mode: 'empty',       // empty | view | create | edit
    busy: false,
    dirty: false,
    meetingOffset: null, // 회의 일시의 시간대 (예: +09:00)
    listSeq: 0,          // 늦게 도착한 응답 무시용
    detailSeq: 0,
  };

  const $ = (id) => document.getElementById(id);
  const els = {
    searchForm: $('search-form'),
    filterCategory: $('filter-category'),
    filterKeyword: $('filter-keyword'),
    btnSearch: $('btn-search'),
    btnNew: $('btn-new'),
    rows: $('report-rows'),
    totalCount: $('total-count'),
    btnPrev: $('btn-prev'),
    btnNext: $('btn-next'),
    pageInfo: $('page-info'),
    modeBadge: $('mode-badge'),
    emptyMsg: $('detail-empty'),
    form: $('report-form'),
    meta: $('meta'),
    readonlyNote: $('readonly-note'),
    formCategory: $('f-category'),
    title: $('f-title'),
    author: $('f-author'),
    content: $('f-content'),
    overview: $('f-overview'),
    detailFields: $('detail-fields'),
    btnEdit: $('btn-edit'),
    btnDelete: $('btn-delete'),
    btnSave: $('btn-save'),
    btnCancel: $('btn-cancel'),
    status: $('status'),
  };

  /* ---------- 작은 도우미 ---------- */
  function h(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (value === false || value == null) continue;
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value === true ? '' : value);
    }
    for (const child of children.flat()) {
      if (child != null) node.append(child); // 문자열은 텍스트 노드로 들어간다
    }
    return node;
  }

  const categoryLabel = (code) => (CATEGORIES[code] ? CATEGORIES[code].label : code);
  const lastPage = () => Math.max(1, Math.ceil(state.total / PAGE_SIZE));
  const stripPrefix = (title) => title.replace(TITLE_PREFIX, '');

  function setStatus(type, message) {
    els.status.dataset.type = type; // info | success | error | busy
    els.status.textContent = message;
  }

  /* ---------- API ---------- */
  class ApiError extends Error {
    constructor(status, code, message) {
      super(message);
      this.status = status;
      this.code = code;
    }
  }

  function errorMessage(status, data) {
    if (data && data.error && data.error.message) return data.error.message;
    if (data && Array.isArray(data.detail)) {
      return data.detail.map((d) => d.msg).filter(Boolean).join(', ');
    }
    return FALLBACK_MESSAGE[status] || `요청에 실패했습니다. (HTTP ${status})`;
  }

  async function request(path, options = {}) {
    const headers = { Accept: 'application/json' };
    if (options.body) headers['Content-Type'] = 'application/json';

    let response;
    try {
      response = await fetch(path, { ...options, headers });
    } catch (err) {
      throw new ApiError(0, 'NETWORK', FALLBACK_MESSAGE[0]);
    }

    let data = null;
    try {
      data = await response.json();
    } catch (err) {
      data = null;
    }

    if (!response.ok) {
      const code = data && data.error ? data.error.code : undefined;
      throw new ApiError(response.status, code, errorMessage(response.status, data));
    }
    return data;
  }

  async function withBusy(task) {
    state.busy = true;
    updateControls();
    try {
      await task();
    } finally {
      state.busy = false;
      updateControls();
    }
  }

  /* ---------- 목록 ---------- */
  async function loadList() {
    const seq = ++state.listSeq;
    const params = new URLSearchParams({ page: state.page, page_size: PAGE_SIZE });
    if (state.category) params.set('category_code', state.category);
    if (state.keyword) params.set('keyword', state.keyword);

    const data = await request(`${API}?${params}`);
    if (seq !== state.listSeq) return; // 더 최신 요청이 있으면 무시

    state.rows = data.rows;
    state.total = data.total;
    state.page = data.page;

    // 마지막 항목을 지워 현재 페이지가 비었으면 이전 페이지로 이동
    if (data.rows.length === 0 && data.total > 0 && state.page > lastPage()) {
      state.page = lastPage();
      await loadList();
      return;
    }
    renderList();
  }

  function renderList() {
    const selectedId = state.selected ? state.selected.report_id : null;

    if (state.rows.length === 0) {
      els.rows.replaceChildren(
        h('tr', {}, h('td', { colspan: 5, class: 'empty-cell', text: '조회된 보고서가 없습니다.' }))
      );
    } else {
      els.rows.replaceChildren(
        ...state.rows.map((row) =>
          h('tr', { class: row.report_id === selectedId ? 'is-selected' : null },
            h('td', { class: 'num', text: String(row.report_id) }),
            h('td', { class: 'cell-title', text: row.title }),
            h('td', { text: categoryLabel(row.category_code) }),
            h('td', { class: 'num', text: String(row.revision) }),
            h('td', {},
              h('button', {
                type: 'button',
                class: 'btn btn-small btn-view',
                text: '조회',
                'aria-label': `${row.report_id}번 보고서 조회`,
                onclick: () => selectReport(row.report_id),
              })
            )
          )
        )
      );
    }

    els.totalCount.textContent = `총 ${state.total}건`;
    els.pageInfo.textContent = `${state.page} / ${lastPage()}`;
    updateControls();
  }

  async function runSearch(message) {
    await withBusy(async () => {
      setStatus('busy', '목록을 불러오는 중입니다…');
      try {
        await loadList();
        setStatus(
          'info',
          message || (state.total === 0 ? '조건에 맞는 보고서가 없습니다.' : `${state.total}건을 조회했습니다.`)
        );
      } catch (err) {
        setStatus('error', `목록 조회에 실패했습니다: ${err.message}`);
      }
    });
  }

  /* ---------- 상세 / 폼 모드 ---------- */
  function confirmDiscard() {
    const editing = state.mode === 'create' || state.mode === 'edit';
    if (!editing || !state.dirty) return true;
    return window.confirm('작성 중인 내용이 사라집니다. 계속할까요?');
  }

  async function selectReport(reportId) {
    if (state.busy || !confirmDiscard()) return;
    const seq = ++state.detailSeq;

    await withBusy(async () => {
      setStatus('busy', `${reportId}번 보고서를 불러오는 중입니다…`);
      try {
        const detail = await request(`${API}/${reportId}`);
        if (seq !== state.detailSeq) return;
        openView(detail);
        setStatus('info', `${detail.report_id}번 보고서를 불러왔습니다.`);
      } catch (err) {
        setStatus('error', `상세 조회에 실패했습니다: ${err.message}`);
        if (err.status === 404) {
          if (state.selected && state.selected.report_id === reportId) closeDetail();
          try { await loadList(); } catch (listErr) { /* 목록 오류는 위 메시지를 우선 */ }
        }
      }
    });
  }

  function openView(detail) {
    state.selected = detail;
    state.mode = 'view';
    fillForm(detail, false);
    applyMode();
  }

  function openEdit() {
    if (!state.selected || !state.selected.editable) return;
    state.mode = 'edit';
    fillForm(state.selected, true); // 편집 폼에서는 서버 prefix를 제거한 제목을 사용
    applyMode();
    els.title.focus();
  }

  function openCreate() {
    state.selected = null;
    state.mode = 'create';
    state.meetingOffset = null;
    els.form.reset();
    els.formCategory.value = DEFAULT_CATEGORY;
    renderDetailFields(DEFAULT_CATEGORY, {}, true);
    applyMode();
    els.formCategory.focus();
  }

  function closeDetail() {
    state.selected = null;
    state.mode = 'empty';
    state.meetingOffset = null;
    applyMode();
  }

  function fillForm(report, stripTitlePrefix) {
    state.meetingOffset = null;
    els.formCategory.value = report.category_code;
    els.title.value = stripTitlePrefix ? stripPrefix(report.title) : report.title;
    els.author.value = report.author;
    els.content.value = report.content;
    els.overview.value = report.overview;
    renderDetailFields(report.category_code, report.details || {}, state.mode === 'edit');
  }

  function applyMode() {
    const { mode, selected } = state;
    const empty = mode === 'empty';
    const editing = mode === 'create' || mode === 'edit';

    els.emptyMsg.hidden = !empty;
    els.form.hidden = empty;
    els.modeBadge.hidden = empty;
    els.modeBadge.textContent = { view: '조회', create: '새 보고서', edit: '수정 중' }[mode] || '';

    state.dirty = false;
    clearInvalid();

    // 유형은 등록할 때만 고를 수 있다 (수정 화면에서는 유지)
    els.formCategory.disabled = mode !== 'create';
    setReadOnly(editing);

    els.readonlyNote.hidden = !(mode === 'view' && selected && !selected.editable);
    renderMeta();
    renderList();
  }

  function setReadOnly(editing) {
    els.form.querySelectorAll('input, textarea').forEach((control) => {
      control.readOnly = !editing;
    });
  }

  function renderMeta() {
    const r = state.selected;
    if (!r || state.mode === 'create' || state.mode === 'empty') {
      els.meta.replaceChildren();
      els.meta.hidden = true;
      return;
    }
    const items = [
      ['ID', String(r.report_id)],
      ['Revision', String(r.revision)],
      ['인덱스', INDEX_LABEL[r.index_status] || r.index_status],
      ['임베딩 최신', r.embedding_fresh ? '예' : '아니오'],
      ['수정 가능', r.editable ? '예' : '아니오'],
    ];
    if (r.active_version_no != null) items.push(['프롬프트 버전', `v${r.active_version_no}`]);

    els.meta.replaceChildren(
      ...items.map(([name, value]) => h('div', {}, h('dt', { text: name }), h('dd', { text: value })))
    );
    els.meta.hidden = false;
  }

  function updateControls() {
    const { busy, mode, selected } = state;
    const editable = Boolean(selected && selected.editable);

    els.btnSearch.disabled = busy;
    els.btnNew.disabled = busy;
    els.btnPrev.disabled = busy || state.page <= 1;
    els.btnNext.disabled = busy || state.page * PAGE_SIZE >= state.total;
    document.querySelectorAll('.btn-view').forEach((button) => { button.disabled = busy; });

    els.btnEdit.hidden = mode !== 'view';
    els.btnDelete.hidden = mode !== 'view';
    els.btnSave.hidden = !(mode === 'create' || mode === 'edit');
    els.btnCancel.hidden = !(mode === 'create' || mode === 'edit');

    // editable=false 인 기존 보고서는 수정/삭제 불가
    els.btnEdit.disabled = busy || !editable;
    els.btnDelete.disabled = busy || !editable;
    els.btnSave.disabled = busy;
    els.btnCancel.disabled = busy;
  }

  /* ---------- 유형별 details 폼 ---------- */
  function renderDetailFields(category, values, editing) {
    const spec = CATEGORIES[category];
    els.detailFields.replaceChildren(
      ...spec.fields.map((field) => buildDetailField(field, values[field.key] || ''))
    );
    setReadOnly(editing);
  }

  function buildDetailField(field, rawValue) {
    const id = `d-${field.key}`;
    let value = rawValue;

    let control;
    if (field.type === 'textarea') {
      control = h('textarea', { id, class: 'control', rows: 3, maxlength: 20000 });
    } else if (field.type === 'datetime') {
      control = h('input', { id, class: 'control', type: 'datetime-local' });
      const parsed = parseMeeting(rawValue);
      value = parsed.local;
      state.meetingOffset = parsed.offset; // 저장할 때 원래 시간대를 유지
    } else {
      control = h('input', {
        id, class: 'control', type: field.type, autocomplete: 'off',
        maxlength: field.type === 'text' ? 20000 : null,
      });
    }
    control.dataset.key = field.key;
    control.value = value;

    return h('div', { class: field.wide ? 'field wide' : 'field' },
      h('label', { for: id }, field.label, field.optional ? h('span', { class: 'opt', text: ' (선택)' }) : null),
      control,
      field.hint ? h('p', { class: 'field-hint', text: field.hint }) : null
    );
  }

  function readDetailValues() {
    const values = {};
    els.detailFields.querySelectorAll('[data-key]').forEach((control) => {
      values[control.dataset.key] = control.value;
    });
    return values;
  }

  /* 회의 일시: 서버는 시간대가 포함된 ISO 8601 문자열을 요구한다 */
  function localOffset() {
    const minutes = -new Date().getTimezoneOffset();
    const sign = minutes >= 0 ? '+' : '-';
    const abs = Math.abs(minutes);
    const hh = String(Math.floor(abs / 60)).padStart(2, '0');
    const mm = String(abs % 60).padStart(2, '0');
    return `${sign}${hh}:${mm}`;
  }

  function parseMeeting(value) {
    const local = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})/.exec(value || '');
    if (!local) return { local: '', offset: null };
    const tz = /(Z|[+-]\d{2}:?\d{2})$/.exec(value);
    let offset = null;
    if (tz) {
      offset = tz[1] === 'Z' ? '+00:00' : tz[1].length === 5 ? `${tz[1].slice(0, 3)}:${tz[1].slice(3)}` : tz[1];
    }
    return { local: local[1], offset };
  }

  function toIsoWithOffset(localValue) {
    const base = localValue.length === 16 ? `${localValue}:00` : localValue;
    return base + (state.meetingOffset || localOffset());
  }

  /* ---------- 입력 수집 / 검증 ---------- */
  function collectForm() {
    const category = els.formCategory.value;
    const details = {};
    for (const field of CATEGORIES[category].fields) {
      const control = $(`d-${field.key}`);
      let value = control.value.trim();
      if (field.type === 'datetime' && value) value = toIsoWithOffset(value);
      details[field.key] = value;
    }
    return {
      category_code: category,
      title: els.title.value.trim(),
      author: els.author.value.trim(),
      content: els.content.value.trim(),
      overview: els.overview.value.trim(),
      details,
    };
  }

  function isRealDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const d = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
  }

  function validate(payload) {
    const errors = [];
    const check = (id, ok, message) => { if (!ok) errors.push({ id, message }); };
    const within = (text, min, max) => text.length >= min && text.length <= max;

    check('f-title', within(payload.title, 1, 170), '제목은 1~170자로 입력하세요.');
    check('f-author', within(payload.author, 1, 100), '작성자는 1~100자로 입력하세요.');
    check('f-content', within(payload.content, 1, 20000), '본문을 입력하세요. (최대 20,000자)');
    check('f-overview', within(payload.overview, 10, 1000), '검색용 개요는 10~1,000자로 입력하세요.');

    for (const field of CATEGORIES[payload.category_code].fields) {
      const value = payload.details[field.key];
      const id = `d-${field.key}`;
      if (!value) {
        check(id, field.optional === true, `${field.label}을(를) 입력하세요.`);
        continue;
      }
      check(id, value.length <= 20000, `${field.label}은(는) 20,000자 이하로 입력하세요.`);
      if (field.type === 'date') {
        check(id, isRealDate(value), `${field.label}은(는) 올바른 YYYY-MM-DD 날짜여야 합니다.`);
      }
    }
    return errors;
  }

  function clearInvalid() {
    els.form.querySelectorAll('[aria-invalid]').forEach((control) => control.removeAttribute('aria-invalid'));
  }

  /* ---------- 등록 / 수정 ---------- */
  async function saveReport() {
    if (state.busy) return;
    clearInvalid();

    const payload = collectForm();
    const errors = validate(payload);
    if (errors.length > 0) {
      errors.forEach((e) => $(e.id).setAttribute('aria-invalid', 'true'));
      setStatus('error', `입력을 확인하세요: ${errors.map((e) => e.message).join(' ')}`);
      $(errors[0].id).focus();
      return;
    }

    const creating = state.mode === 'create';

    await withBusy(async () => {
      setStatus('busy', creating ? '등록하는 중입니다…' : '저장하는 중입니다…');

      let saved;
      try {
        if (creating) {
          saved = await request(API, { method: 'POST', body: JSON.stringify(payload) });
        } else {
          const { report_id: id, revision } = state.selected;
          saved = await request(`${API}/${id}`, {
            method: 'PUT',
            body: JSON.stringify({ ...payload, revision }), // 현재 상세 응답의 revision
          });
        }
      } catch (err) {
        await handleWriteError(err, creating ? '등록' : '수정');
        return;
      }

      // 저장 성공: 서버 응답의 새 값을 그대로 표시하고 목록을 다시 조회한다
      openView(saved);
      const doneText = creating
        ? `${saved.report_id}번 보고서를 등록했습니다.`
        : `${saved.report_id}번 보고서를 수정했습니다. (Revision ${saved.revision})`;
      try {
        await loadList();
        setStatus('success', doneText);
      } catch (err) {
        setStatus('error', `${doneText} 하지만 목록을 새로 불러오지 못했습니다: ${err.message}`);
      }
    });
  }

  /* ---------- 삭제 ---------- */
  async function deleteReport() {
    const report = state.selected;
    if (state.busy || !report || !report.editable) return;

    const ok = window.confirm(
      `'${report.title}' 보고서를 삭제할까요?\n삭제한 보고서는 되돌릴 수 없습니다.`
    );
    if (!ok) return;

    await withBusy(async () => {
      setStatus('busy', '삭제하는 중입니다…');
      try {
        await request(`${API}/${report.report_id}?revision=${encodeURIComponent(report.revision)}`, {
          method: 'DELETE',
        });
      } catch (err) {
        await handleWriteError(err, '삭제');
        return;
      }

      closeDetail();
      const doneText = `${report.report_id}번 보고서를 삭제했습니다.`;
      try {
        await loadList();
        setStatus('success', doneText);
      } catch (err) {
        setStatus('error', `${doneText} 하지만 목록을 새로 불러오지 못했습니다: ${err.message}`);
      }
    });
  }

  /* 쓰기 요청 실패 공통 처리 (명세서 7장) */
  async function handleWriteError(err, action) {
    const report = state.selected;

    if (err.status === 409 && report) {
      // revision 충돌/유형 변경: 자동으로 덮어쓰지 않고 최신 내용을 다시 조회해 보여준다
      try {
        const latest = await request(`${API}/${report.report_id}`);
        openView(latest);
        await loadList();
        setStatus('error', `${err.message} 최신 내용을 불러왔습니다. 변경 내용을 확인한 뒤 다시 ${action}하세요.`);
      } catch (refreshErr) {
        setStatus('error', `${err.message} (최신 내용을 불러오지 못했습니다: ${refreshErr.message})`);
      }
      return;
    }

    if (err.status === 404 && report) {
      closeDetail();
      try { await loadList(); } catch (listErr) { /* 아래 메시지를 우선 표시 */ }
      setStatus('error', `${err.message} 목록을 새로 고쳤습니다.`);
      return;
    }

    // 422, 403, 503, 500 등: 입력은 그대로 두고 서버 메시지를 보여준다
    // (503일 때는 자동으로 재등록하지 않는다)
    setStatus('error', `${action}에 실패했습니다: ${err.message}`);
  }

  /* ---------- 이벤트 연결 ---------- */
  function bindEvents() {
    els.searchForm.addEventListener('submit', (event) => {
      event.preventDefault();
      if (state.busy) return;
      state.category = els.filterCategory.value;
      state.keyword = els.filterKeyword.value.trim();
      state.page = 1;
      runSearch();
    });

    els.btnNew.addEventListener('click', () => {
      if (state.busy || !confirmDiscard()) return;
      openCreate();
      setStatus('info', '새 보고서를 작성하세요. 모든 항목(선택 표시 제외)이 필수입니다.');
    });

    els.btnPrev.addEventListener('click', () => {
      if (state.page <= 1) return;
      state.page -= 1;
      runSearch();
    });
    els.btnNext.addEventListener('click', () => {
      if (state.page * PAGE_SIZE >= state.total) return;
      state.page += 1;
      runSearch();
    });

    els.formCategory.addEventListener('change', () => {
      // 등록 화면에서 유형을 바꾸면 해당 유형의 details 입력 항목으로 교체
      if (state.mode !== 'create') return;
      const kept = readDetailValues(); // 같은 키가 있으면 입력값 유지
      renderDetailFields(els.formCategory.value, kept, true);
    });

    els.form.addEventListener('input', () => {
      if (state.mode === 'create' || state.mode === 'edit') state.dirty = true;
    });

    els.form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (state.mode === 'create' || state.mode === 'edit') saveReport();
    });

    els.btnEdit.addEventListener('click', () => {
      openEdit();
      setStatus('info', '내용을 수정한 뒤 저장을 누르세요. 유형은 바꿀 수 없습니다.');
    });
    els.btnDelete.addEventListener('click', deleteReport);

    els.btnCancel.addEventListener('click', () => {
      if (state.busy || !confirmDiscard()) return;
      if (state.mode === 'edit' && state.selected) openView(state.selected);
      else closeDetail();
      setStatus('info', '작업을 취소했습니다.');
    });
  }

  /* ---------- 시작 ---------- */
  function init() {
    const filterOptions = [h('option', { value: '', text: '전체 유형' })];
    const formOptions = [];
    for (const [code, spec] of Object.entries(CATEGORIES)) {
      filterOptions.push(h('option', { value: code, text: spec.label }));
      formOptions.push(h('option', { value: code, text: spec.label }));
    }
    els.filterCategory.replaceChildren(...filterOptions);
    els.formCategory.replaceChildren(...formOptions);

    bindEvents();
    applyMode();
    runSearch();
  }

  init();
})();
