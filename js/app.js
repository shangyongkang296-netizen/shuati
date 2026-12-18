/*
 * 刷题本：界面、交互与状态管理。
 * 运行方式：纯静态前端；题库保存在 localStorage；.docx 在浏览器本地用 mammoth.js 解析。
 */
(function () {
  'use strict';

  const Parser = window.QuizParser;
  const Store = window.QuizStore;
  const Importer = window.QuizImporter;
  const TYPES = Parser.TYPES;
  const TYPE_SET = Parser.TYPE_SET;
  const CHOICE_TYPES = Parser.CHOICE_TYPES;
  const AUTO_NEXT_DELAY = 900;
  const OBJECTIVE_TYPES = new Set(['单选题', '多选题', '判断题']);

  const TYPE_HINTS = {
    '单选题': '请选出唯一正确答案',
    '多选题': '多选题：选出所有正确选项',
    '判断题': '请判断下列说法是否正确',
    '填空题': '先回忆，再看参考答案',
    '简答题': '先回忆，再看参考答案'
  };

  const ICONS = {
    alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    chevronLeft: '<path d="m15 18-6-6 6-6"/>',
    chevronRight: '<path d="m9 18 6-6-6-6"/>',
    chevronDown: '<path d="m6 9 6 6 6-6"/>',
    arrowRight: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    check: '<path d="m20 6-11 11-5-5"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
    library: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/>',
    trash: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="m19 6-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    play: '<path d="m7 4 13 8-13 8V4z"/>',
    help: '<circle cx="12" cy="12" r="9.2"/><path d="M9.3 9.2a2.8 2.8 0 0 1 5.4.9c0 1.9-2.7 2-2.7 3.7"/><path d="M12 17h.01"/>',
    lock: '<rect x="4" y="10" width="16" height="11" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    info: '<circle cx="12" cy="12" r="9.2"/><path d="M12 11v6"/><path d="M12 7h.01"/>'
  };

  const SCREEN_IDS = {
    home: 'screen-home',
    quiz: 'screen-quiz',
    library: 'screen-library',
    pending: 'screen-pending',
    preview: 'screen-preview'
  };

  let dom = {};
  let state = null;
  let currentScreen = 'home';
  let storageAvailable = true;

  // 每次刷题会话是临时的；持久化的只有答案进度、错题和设置。
  let quizSession = null;
  let previewState = null;
  let importContext = null;
  let pendingContext = null;
  let pendingEditorContext = null;
  let autoNextTimer = null;
  let toastTimer = null;
  let dialogResolver = null;
  let modalState = null;
  let lastFocusedBeforeModal = null;
  let viewportSyncQueued = false;

  // ---------------------------------------------------------------------------
  // 通用工具
  // ---------------------------------------------------------------------------

  function hasOwn(object, key) {
    return Object.prototype.hasOwnProperty.call(object || {}, key);
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (char) {
      return {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
      }[char];
    });
  }

  function icon(name, size) {
    const body = ICONS[name];
    if (!body) return '';
    const px = size || 20;
    return '<svg class="icon" width="' + px + '" height="' + px + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';
  }

  function uid(prefix) {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return prefix + '_' + window.crypto.randomUUID();
    }
    return prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
  }

  function formatDate(timestamp) {
    const date = new Date(Number(timestamp));
    if (Number.isNaN(date.getTime())) return '';
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return date.getFullYear() + '/' + month + '/' + day;
  }

  function dateStamp() {
    const date = new Date();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return date.getFullYear() + month + day;
  }

  function delay(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function prefersReducedMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function sortedBanks() {
    return state.banks.slice().sort(function (a, b) {
      return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);
    });
  }

  function getBank(bankId) {
    return state.banks.find(function (bank) { return bank.id === bankId; }) || null;
  }

  function currentBank() {
    if (!state.currentBankId) return null;
    return getBank(state.currentBankId);
  }

  function ensureCurrentBank() {
    const existing = currentBank();
    if (existing) return existing;
    const first = sortedBanks()[0] || null;
    state.currentBankId = first ? first.id : null;
    return first;
  }

  function countTypeDistribution(bank) {
    const counts = {};
    TYPES.forEach(function (type) { counts[type] = 0; });
    (bank.questions || []).forEach(function (question) {
      if (hasOwn(counts, question.type)) counts[question.type] += 1;
    });
    return counts;
  }

  function bankStats(bank) {
    const progressMap = state.progress[bank.id] || {};
    const wrongMap = state.wrong[bank.id] || {};
    let answered = 0;
    let wrong = 0;
    bank.questions.forEach(function (question) {
      if (hasOwn(progressMap, question.id)) answered += 1;
      if (hasOwn(wrongMap, question.id)) wrong += 1;
    });
    const total = bank.questions.length;
    return {
      total: total,
      answered: answered,
      wrong: wrong,
      pending: bank.pending.length,
      percent: total ? Math.round((answered / total) * 100) : 0,
      counts: countTypeDistribution(bank)
    };
  }

  function typeCountsFromParsed(parsed) {
    const counts = {};
    TYPES.forEach(function (type) { counts[type] = 0; });
    parsed.questions.forEach(function (question) {
      if (hasOwn(counts, question.type)) counts[question.type] += 1;
    });
    return counts;
  }

  function typeChipHtml(type) {
    return '<span class="type-chip" data-type="' + escapeHtml(type) + '">' + escapeHtml(type) + '</span>';
  }

  function typeGridHtml(counts) {
    return '<div class="type-grid" aria-label="题型分布">' + TYPES.map(function (type) {
      return '<div class="type-cell" data-type="' + type + '">' +
        '<span class="type-cell-dot" aria-hidden="true"></span>' +
        '<strong class="type-cell-count">' + (counts[type] || 0) + '</strong>' +
        '<span class="type-cell-label">' + type + '</span>' +
        '</div>';
    }).join('') + '</div>';
  }

  function normalizedSelected(selected, options) {
    const order = new Map();
    (options || []).forEach(function (option, index) { order.set(option.key, index); });
    const picked = new Set((selected || []).map(String).filter(function (key) { return order.has(key); }));
    return Array.from(picked).sort(function (a, b) {
      return order.get(a) - order.get(b);
    });
  }

  function getQuestionOptions(question) {
    if (question.type === '判断题') {
      return [
        { key: '正确', text: '正确' },
        { key: '错误', text: '错误' }
      ];
    }
    return Array.isArray(question.options) ? question.options : [];
  }

  function optionBadgeLabel(question, key) {
    if (question.type === '判断题') return key === '正确' ? '对' : '错';
    return key;
  }

  function uniqueBankName(name, excludeId) {
    const base = String(name == null ? '' : name).trim().slice(0, 60) || '未命名题库';
    let candidate = base;
    let suffix = 2;
    while (state.banks.some(function (bank) {
      return bank.id !== excludeId && bank.name === candidate;
    })) {
      candidate = base + ' (' + suffix + ')';
      suffix += 1;
    }
    return candidate;
  }

  function commit() {
    // 如果浏览器禁用了本地存储，本次会话仍可继续使用，但首页会一直提示无法持久化。
    if (!storageAvailable) return true;
    const result = Store.saveState(state);
    if (!result.ok) {
      showToast(result.error || '保存到本地失败。', { type: 'error', duration: 3600 });
      return false;
    }
    return true;
  }

  function snapshotState() {
    return JSON.stringify(state);
  }

  function restoreSnapshot(snapshot) {
    state = JSON.parse(snapshot);
  }

  // ---------------------------------------------------------------------------
  // Toast / 加载层 / 弹层
  // ---------------------------------------------------------------------------

  function showToast(message, options) {
    if (!dom.toast) return;
    const opts = options || {};
    dom.toast.textContent = message;
    dom.toast.className = 'toast' + (opts.type ? ' toast--' + opts.type : '');
    const active = dom.screens[currentScreen];
    const hasActionBar = active && active.querySelector('.action-bar');
    dom.toast.style.bottom = hasActionBar ? 'calc(92px + env(safe-area-inset-bottom))' : '';
    requestAnimationFrame(function () {
      dom.toast.classList.add('is-visible');
    });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      dom.toast.classList.remove('is-visible');
    }, opts.duration || 2200);
  }

  function hideToast() {
    clearTimeout(toastTimer);
    toastTimer = null;
    if (dom.toast) dom.toast.classList.remove('is-visible');
  }

  function showLoading(text) {
    dom.loadingText.textContent = text || '正在处理…';
    dom.loadingOverlay.hidden = false;
  }

  function hideLoading() {
    dom.loadingOverlay.hidden = true;
  }

  function focusablesInModal() {
    if (!dom.modalPanel) return [];
    const selector = 'a[href], button:not([disabled]):not([hidden]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
    return Array.from(dom.modalPanel.querySelectorAll(selector)).filter(function (element) {
      return element.offsetParent !== null;
    });
  }

  function openModal(options) {
    const opts = options || {};
    hideToast();

    if (modalState) {
      const previousResolver = dialogResolver;
      dialogResolver = null;
      closeModal({ reason: 'programmatic', restoreFocus: false });
      if (previousResolver) previousResolver(false);
    }

    lastFocusedBeforeModal = document.activeElement;
    modalState = {
      kind: opts.kind || 'generic',
      onDismiss: typeof opts.onDismiss === 'function' ? opts.onDismiss : null,
      closable: opts.closable !== false,
      context: opts.context || null
    };

    dom.modalTitle.textContent = opts.title || '';
    dom.modalBody.innerHTML = opts.body || '';
    dom.modalFoot.innerHTML = opts.foot || '';
    dom.modalFoot.hidden = !opts.foot;
    dom.modalCloseBtn.hidden = !modalState.closable;
    dom.modalPanel.className = 'modal-panel' + (opts.panelClass ? ' ' + opts.panelClass : '');
    dom.modalLayer.hidden = false;

    Object.keys(dom.screens).forEach(function (name) {
      dom.screens[name].inert = true;
    });

    requestAnimationFrame(function () {
      if (!modalState) return;
      const selector = opts.initialFocus;
      const target = selector ? dom.modalPanel.querySelector(selector) : null;
      const focusTarget = target || dom.modalPanel;
      try {
        focusTarget.focus({ preventScroll: true });
      } catch (error) {
        focusTarget.focus();
      }
    });
  }

  function closeModal(options) {
    const opts = options || {};
    if (!modalState) return;

    const previous = modalState;
    modalState = null;
    pendingEditorContext = null;
    dom.modalLayer.hidden = true;
    dom.modalBody.innerHTML = '';
    dom.modalFoot.innerHTML = '';
    dom.modalTitle.textContent = '';

    Object.keys(dom.screens).forEach(function (name) {
      dom.screens[name].inert = false;
    });

    if (opts.restoreFocus !== false) {
      const target = lastFocusedBeforeModal;
      if (target && document.contains(target) && target.offsetParent !== null) {
        try {
          target.focus({ preventScroll: true });
        } catch (error) {
          // 忽略焦点恢复失败。
        }
      }
    }
    lastFocusedBeforeModal = null;

    if (opts.reason === 'dismiss' && previous.onDismiss) {
      previous.onDismiss();
    }
  }

  function dismissModal() {
    if (!modalState || !modalState.closable) return;
    closeModal({ reason: 'dismiss' });
  }

  function confirmDialog(options) {
    const opts = options || {};
    return new Promise(function (resolve) {
      const details = Array.isArray(opts.details) && opts.details.length
        ? '<ul class="confirm-list">' + opts.details.map(function (item) {
          return '<li>' + escapeHtml(item) + '</li>';
        }).join('') + '</ul>'
        : '';
      const body =
        '<div class="confirm-dialog">' +
        '<div class="confirm-icon' + (opts.tone === 'info' ? ' confirm-icon-info' : '') + '">' + icon('alert', 23) + '</div>' +
        '<p class="confirm-message">' + escapeHtml(opts.message || '').replace(/\n/g, '<br>') + '</p>' +
        details +
        '</div>';
      const foot =
        '<button type="button" class="btn btn-secondary" id="dialogCancelBtn" data-action="dialog-cancel">' + escapeHtml(opts.cancelLabel || '取消') + '</button>' +
        '<button type="button" class="btn ' + (opts.danger === false ? 'btn-primary' : 'btn-danger') + '" data-action="dialog-confirm">' + escapeHtml(opts.confirmLabel || '确认') + '</button>';

      openModal({
        kind: 'confirm',
        title: opts.title || '请确认',
        body: body,
        foot: foot,
        panelClass: 'modal-panel--confirm',
        initialFocus: '#dialogCancelBtn',
        onDismiss: function () {
          const resolver = dialogResolver;
          dialogResolver = null;
          if (resolver) resolver(false);
        }
      });
      // openModal 可能先关闭了一个旧弹窗；新的 resolver 必须等它完成后再赋值，
      // 否则会被 openModal 当成旧确认框的回调立即 resolve(false)。
      dialogResolver = resolve;
    });
  }

  function handleDialog(result) {
    const resolver = dialogResolver;
    dialogResolver = null;
    if (modalState && modalState.kind === 'confirm') {
      closeModal({ reason: 'programmatic' });
    }
    if (resolver) resolver(result);
  }

  function openFormatHelp() {
    const template = document.getElementById('formatHelpTemplate');
    openModal({
      kind: 'help',
      title: '支持的 Word 格式',
      body: template ? template.innerHTML : '',
      foot: '<button type="button" class="btn btn-primary btn-block" data-action="modal-close">我知道了</button>',
      panelClass: 'modal-panel--help'
    });
  }

  function showParseError(message) {
    const body =
      '<div class="info-message">' +
      '<div class="confirm-icon confirm-icon-info">' + icon('alert', 23) + '</div>' +
      '<p>' + escapeHtml(message || '读取文件时发生未知错误。') + '</p>' +
      '<p class="form-hint">如果文件是旧版 .doc，请先在 Word 中另存为 .docx；也可以查看格式说明，确认 Word 中的题型标题、选项和答案是否符合要求。</p>' +
      '</div>';
    const foot =
      '<button type="button" class="btn btn-secondary" data-action="parse-error-help">查看格式说明</button>' +
      '<button type="button" class="btn btn-primary" data-action="modal-close">知道了</button>';
    openModal({ kind: 'info-error', title: '无法解析这个文件', body: body, foot: foot });
  }

  // ---------------------------------------------------------------------------
  // 页面切换
  // ---------------------------------------------------------------------------

  function activateScreen(name) {
    hideToast();
    currentScreen = name;
    Object.keys(SCREEN_IDS).forEach(function (key) {
      dom.screens[key].hidden = key !== name;
    });
    dom.app.dataset.screen = name;
    const scroller = dom.screens[name].querySelector('.screen-scroll');
    if (scroller) scroller.scrollTop = 0;
  }

  function clearAutoNext() {
    if (autoNextTimer) {
      clearTimeout(autoNextTimer);
      autoNextTimer = null;
    }
  }

  function goHome(focusSelector) {
    clearAutoNext();
    quizSession = null;
    pendingContext = null;
    previewState = null;
    importContext = null;
    renderHome();
    activateScreen('home');
    if (focusSelector) {
      const target = dom.screens.home.querySelector(focusSelector);
      if (target) target.focus({ preventScroll: true });
    }
  }

  function goLibrary() {
    clearAutoNext();
    quizSession = null;
    pendingContext = null;
    previewState = null;
    renderLibrary();
    activateScreen('library');
  }

  function goPending(bankId, returnTo) {
    const bank = getBank(bankId);
    if (!bank) {
      showToast('题库不存在或已被删除。', { type: 'error' });
      goHome();
      return;
    }
    clearAutoNext();
    quizSession = null;
    previewState = null;
    if (state.currentBankId !== bankId) {
      state.currentBankId = bankId;
      commit();
    }
    pendingContext = { bankId: bankId, returnTo: returnTo === 'library' ? 'library' : 'home' };
    renderPending(bankId);
    activateScreen('pending');
  }

  function leavePending() {
    const returnTo = pendingContext ? pendingContext.returnTo : 'home';
    pendingContext = null;
    if (returnTo === 'library') goLibrary(); else goHome();
  }

  // ---------------------------------------------------------------------------
  // 首页
  // ---------------------------------------------------------------------------

  function noticeHtml(type, message) {
    return '<div class="notice notice-' + type + '">' + icon(type === 'success' ? 'check' : 'alert', 18) +
      '<div>' + escapeHtml(message) + '</div></div>';
  }

  function homeNotices() {
    let html = '';
    if (window.location.protocol === 'file:') {
      html += noticeHtml('warn', '当前以本地文件方式打开。导入与刷题可直接试用，但浏览器可能限制本地文件的数据保存；建议通过本地 HTTP 服务访问，以便稳定保存、添加到主屏幕和离线缓存。');
    }
    if (!storageAvailable) {
      html += noticeHtml('warn', '浏览器禁用了本地存储，本次刷题进度在刷新后会丢失。请关闭无痕模式，或允许此站点保存数据后重试。');
    }
    return html;
  }

  function renderHome(options) {
    const opts = options || {};
    const bank = ensureCurrentBank();
    let html = homeNotices();

    if (!bank) {
      html += renderHomeEmpty();
      dom.homeContent.innerHTML = html;
      return;
    }

    const stats = bankStats(bank);
    const banks = sortedBanks();
    const total = stats.total;
    const percent = stats.percent;

    const titleHtml = banks.length > 1
      ? '<div class="bank-select-wrap">' +
          '<select id="bankSelect" class="bank-select" data-change="switch-bank" aria-label="切换当前题库">' +
          banks.map(function (item) {
            return '<option value="' + escapeHtml(item.id) + '"' + (item.id === bank.id ? ' selected' : '') + '>' + escapeHtml(item.name) + '</option>';
          }).join('') +
          '</select>' + icon('chevronDown', 20) +
        '</div>'
      : '<h2 class="bank-title">' + escapeHtml(bank.name) + '</h2>';

    html +=
      '<section class="summary-card" aria-label="当前题库概览">' +
        '<div class="summary-top">' +
          '<span class="summary-label">当前题库</span>' +
          (banks.length > 1 ? '<span class="summary-switch-hint">点按名称可切换</span>' : '') +
        '</div>' +
        titleHtml +
        '<div class="summary-progress">' +
          '<div class="progress-ring" style="--p:' + percent + '" role="img" aria-label="刷题进度 ' + percent + '%">' +
            '<div class="progress-ring-inner"><strong>' + percent + '%</strong><span>已完成</span></div>' +
          '</div>' +
          '<div class="summary-numbers">' +
            '<div class="summary-number">' +
              '<span class="summary-number-label">已刷</span>' +
              '<div class="summary-number-value">' + stats.answered + '<span class="summary-number-denom"> / ' + total + '</span></div>' +
            '</div>' +
            '<div class="summary-number">' +
              '<span class="summary-number-label">错题</span>' +
              '<div class="summary-number-value summary-number-danger">' + stats.wrong + '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
        typeGridHtml(stats.counts) +
      '</section>' +

      '<div class="home-cta">' +
        '<button type="button" class="btn btn-primary btn-xl btn-block" data-action="start-quiz"' + (total ? '' : ' disabled') + '>' +
          (total ? '开始刷题' + icon('arrowRight', 20) : '暂无可刷题目') +
        '</button>' +
        '<p class="cta-note">' +
          (total
            ? (stats.answered ? '已刷 ' + stats.answered + ' 题，继续保持' : '共 ' + total + ' 题，准备好就开始')
            : '请先处理待校对内容，或进入题库管理重新导入') +
        '</p>' +
      '</div>' +

      '<div class="home-tiles">' +
        '<button type="button" class="home-tile home-tile-wrong" data-action="wrong-practice"' + (stats.wrong ? '' : ' disabled') + '>' +
          '<span class="tile-icon">' + icon('refresh', 20) + '</span>' +
          '<span class="tile-copy"><span class="tile-title">错题重练</span><span class="tile-sub">' +
            (stats.wrong ? stats.wrong + ' 道错题' : '暂无错题') +
          '</span></span>' +
          (stats.wrong ? '<span class="tile-badge">' + stats.wrong + '</span>' : '') +
        '</button>' +
        '<button type="button" class="home-tile home-tile-import" data-action="import-word">' +
          '<span class="tile-icon">' + icon('upload', 20) + '</span>' +
          '<span class="tile-copy"><span class="tile-title">导入 Word</span><span class="tile-sub">.docx 本地解析</span></span>' +
        '</button>' +
        '<button type="button" class="home-tile home-tile-library home-tile-wide" data-action="open-library">' +
          '<span class="tile-icon">' + icon('library', 20) + '</span>' +
          '<span class="tile-copy"><span class="tile-title">题库管理</span><span class="tile-sub">切换、删除、重新导入与数据备份</span></span>' +
          '<span class="tile-arrow">' + icon('chevronRight', 18) + '</span>' +
        '</button>' +
      '</div>' +

      (stats.pending
        ? '<button type="button" class="pending-banner" data-action="open-pending">' +
            '<span class="pending-banner-icon">' + icon('alert', 20) + '</span>' +
            '<span class="pending-banner-copy"><strong>' + stats.pending + ' 段内容待校对</strong><small>已保留 Word 原文，可修改后加入题库</small></span>' +
            '<span class="pending-banner-arrow">' + icon('chevronRight', 18) + '</span>' +
          '</button>'
        : '') +

      '<section class="card settings-card" aria-label="刷题设置与学习记录">' +
        '<h3 class="card-title">刷题设置</h3>' +
        settingRowHtml('shuffle', '乱序刷题', '每次开始刷题时随机打乱题目，下次开始生效', state.settings.shuffle) +
        settingRowHtml('autoNext', '答题后自动进入下一题', '选择题提交、主观题自评后自动跳转；默认关闭', state.settings.autoNext) +
        '<div class="settings-divider"></div>' +
        '<div class="record-actions">' +
          '<button type="button" class="text-action" data-action="clear-wrong"' + (stats.wrong ? '' : ' disabled') + '>' +
            icon('trash', 15) + '清空错题本' +
          '</button>' +
          '<button type="button" class="text-action text-action-danger" data-action="clear-progress"' + ((stats.answered || stats.wrong) ? '' : ' disabled') + '>' +
            icon('refresh', 15) + '清空进度和错题' +
          '</button>' +
        '</div>' +
      '</section>' +

      '<p class="storage-note">' + icon('lock', 14) + '<span>题库、进度与错题只保存在当前浏览器，可到“题库管理”导出备份。</span></p>';

    dom.homeContent.innerHTML = html;

    if (opts.focusSelector) {
      const target = dom.homeContent.querySelector(opts.focusSelector);
      if (target) target.focus({ preventScroll: true });
    }
  }

  function settingRowHtml(key, title, description, checked) {
    return '<button type="button" class="setting-row" role="switch" aria-checked="' + (checked ? 'true' : 'false') + '" data-action="toggle-setting" data-setting="' + key + '">' +
      '<span class="setting-copy"><span class="setting-title">' + escapeHtml(title) + '</span><span class="setting-desc">' + escapeHtml(description) + '</span></span>' +
      '<span class="switch-ui" aria-hidden="true"></span>' +
    '</button>';
  }

  function renderHomeEmpty() {
    return '<div class="home-empty">' +
      '<section class="empty-hero">' +
        '<div class="empty-art">' + icon('upload', 38) + '</div>' +
        '<p class="eyebrow">本地刷题 · 无需登录</p>' +
        '<h2>把 Word 题库<br>装进口袋</h2>' +
        '<p class="empty-lead">导入 .docx 题库，自动识别选择题、判断题、填空题和简答题。所有数据只保存在这台设备上。</p>' +
        '<div class="empty-points">' +
          '<span>' + icon('lock', 14) + '不上传服务器</span>' +
          '<span>' + icon('check', 14) + '自动判分</span>' +
          '<span>' + icon('refresh', 14) + '错题重练</span>' +
        '</div>' +
        '<button type="button" class="btn btn-primary btn-xl btn-block" data-action="import-word">' + icon('upload', 20) + '导入 Word 题库</button>' +
        '<div class="empty-secondary">' +
          '<button type="button" class="btn btn-secondary" data-action="open-format-help">' + icon('help', 18) + '格式说明</button>' +
          '<button type="button" class="btn btn-ghost" data-action="open-library">' + icon('library', 18) + '题库管理</button>' +
        '</div>' +
      '</section>' +
      '<section class="empty-tip">' +
        '<div class="empty-tip-icon">' + icon('info', 17) + '</div>' +
        '<div><strong>识别不了也不会丢题</strong><p>格式不确定或缺少答案的内容会进入“待校对”，可手动修改题型、题干和答案后再加入题库。</p></div>' +
      '</section>' +
    '</div>';
  }

  function toggleSetting(key) {
    if (!hasOwn(state.settings, key)) return;
    const previous = state.settings[key];
    state.settings[key] = !previous;
    if (!commit()) {
      state.settings[key] = previous;
      return;
    }
    renderHome({ focusSelector: '[data-setting="' + key + '"]' });
  }

  async function clearWrongBook() {
    const bank = currentBank();
    if (!bank) return;
    const stats = bankStats(bank);
    if (!stats.wrong) {
      showToast('错题本已经是空的。');
      return;
    }
    const ok = await confirmDialog({
      title: '清空错题本？',
      message: '将清空《' + bank.name + '》的错题本，答题进度会保留，题目不会删除。此操作不可撤销。',
      details: ['错题 ' + stats.wrong + ' 道'],
      confirmLabel: '确认清空',
      danger: true
    });
    if (!ok) return;
    const previous = state.wrong[bank.id] || {};
    state.wrong[bank.id] = {};
    if (!commit()) {
      state.wrong[bank.id] = previous;
      return;
    }
    renderHome();
    showToast('错题本已清空', { type: 'success' });
  }

  async function clearProgressAndWrong() {
    const bank = currentBank();
    if (!bank) return;
    const stats = bankStats(bank);
    if (!stats.answered && !stats.wrong) {
      showToast('当前题库还没有学习记录。');
      return;
    }
    const ok = await confirmDialog({
      title: '清空学习记录？',
      message: '将清空《' + bank.name + '》的答题进度和错题本，题目和待校对内容不会删除。此操作不可撤销。',
      details: ['已刷 ' + stats.answered + ' 题', '错题 ' + stats.wrong + ' 道', '题目 ' + stats.total + ' 道保持不变'],
      confirmLabel: '确认清空',
      danger: true
    });
    if (!ok) return;
    const previousProgress = state.progress[bank.id] || {};
    const previousWrong = state.wrong[bank.id] || {};
    state.progress[bank.id] = {};
    state.wrong[bank.id] = {};
    if (!commit()) {
      state.progress[bank.id] = previousProgress;
      state.wrong[bank.id] = previousWrong;
      return;
    }
    renderHome();
    showToast('已清空当前题库的进度和错题', { type: 'success' });
  }

  // ---------------------------------------------------------------------------
  // 刷题
  // ---------------------------------------------------------------------------

  function shuffleInPlace(list) {
    for (let i = list.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const temp = list[i];
      list[i] = list[j];
      list[j] = temp;
    }
    return list;
  }

  function startQuiz(mode) {
    clearAutoNext();
    const bank = currentBank();
    if (!bank) {
      showToast('请先导入一个 Word 题库。');
      return;
    }

    let ids;
    if (mode === 'wrong') {
      const wrongMap = state.wrong[bank.id] || {};
      ids = bank.questions.filter(function (question) {
        return hasOwn(wrongMap, question.id);
      }).map(function (question) { return question.id; });
      if (!ids.length) {
        showToast('错题本是空的，先去做几道题吧。');
        return;
      }
    } else {
      ids = bank.questions.map(function (question) { return question.id; });
      if (!ids.length) {
        showToast('当前题库暂无题目，请先处理待校对或重新导入。');
        return;
      }
    }

    if (state.settings.shuffle) shuffleInPlace(ids);

    let startIndex = 0;
    if (mode === 'all') {
      const progressMap = state.progress[bank.id] || {};
      const firstUnanswered = ids.findIndex(function (questionId) {
        return !hasOwn(progressMap, questionId);
      });
      if (firstUnanswered >= 0) startIndex = firstUnanswered;
    }

    quizSession = {
      bankId: bank.id,
      mode: mode === 'wrong' ? 'wrong' : 'all',
      ids: ids,
      index: startIndex,
      drafts: {},
      // 本轮新作答的结果。错题重练时会忽略旧的进度，必须依赖这里的本轮结果。
      results: {}
    };
    previewState = null;
    pendingContext = null;
    importContext = null;
    renderQuiz();
    activateScreen('quiz');
  }

  function currentQuizQuestion() {
    if (!quizSession) return null;
    const bank = getBank(quizSession.bankId);
    if (!bank) return null;
    const id = quizSession.ids[quizSession.index];
    const question = bank.questions.find(function (item) { return item.id === id; });
    if (!question) return null;
    return { bank: bank, question: question };
  }

  function quizEntryFor(questionId) {
    if (!quizSession) return null;
    if (hasOwn(quizSession.results, questionId)) return quizSession.results[questionId];
    // 错题重练时，错题本里的题目都已有旧的错误记录；这里必须按“未作答”重新开始。
    if (quizSession.mode === 'wrong') return null;
    const progressMap = state.progress[quizSession.bankId] || {};
    return hasOwn(progressMap, questionId) ? progressMap[questionId] : null;
  }

  function renderQuiz(options) {
    const opts = options || {};
    if (!quizSession) return;
    const bank = getBank(quizSession.bankId);
    if (!bank) {
      quizSession = null;
      goHome();
      return;
    }
    if (!quizSession.ids.length) {
      quizSession = null;
      goHome();
      return;
    }
    if (quizSession.index < 0) quizSession.index = 0;
    if (quizSession.index > quizSession.ids.length - 1) quizSession.index = quizSession.ids.length - 1;

    const questionId = quizSession.ids[quizSession.index];
    const question = bank.questions.find(function (item) { return item.id === questionId; });
    if (!question) {
      showToast('这道题在题库中已不存在，已返回首页。', { type: 'error' });
      quizSession = null;
      goHome();
      return;
    }

    const total = quizSession.ids.length;
    const index = quizSession.index;
    const isObjective = OBJECTIVE_TYPES.has(question.type);
    const questionOptions = getQuestionOptions(question);
    const draft = quizSession.drafts[question.id] || {};
    const entry = quizEntryFor(question.id);

    let selected = [];
    let submitted = false;
    let correct = null;
    let revealed = false;
    let marked = null;
    let recall = typeof draft.recall === 'string' ? draft.recall : '';

    if (isObjective) {
      if (entry) {
        selected = normalizedSelected(entry.selected, questionOptions);
        submitted = true;
        correct = entry.correct === true;
      } else if (Array.isArray(draft.selected)) {
        selected = normalizedSelected(draft.selected, questionOptions);
      }
    } else if (entry) {
      revealed = true;
      marked = entry.correct === true;
    } else if (draft.revealed) {
      revealed = true;
    }

    // 顶部信息与进度。
    dom.quizBankName.textContent = bank.name;
    dom.quizBankName.title = bank.name;
    dom.quizTypeChip.dataset.type = question.type;
    dom.quizTypeChip.textContent = question.type;
    dom.quizCounter.textContent = (index + 1) + ' / ' + total;
    const progressPercent = Math.round(((index + 1) / total) * 100);
    dom.quizProgress.setAttribute('aria-valuenow', String(progressPercent));
    dom.quizProgressBar.style.width = progressPercent + '%';

    const prevScroll = dom.quizBody.scrollTop;
    let cardHtml = '<div class="question-hint">' + icon('info', 15) + '<span>' + escapeHtml(TYPE_HINTS[question.type] || '') + '</span></div>';
    const longStem = question.question.length > 90 || question.question.indexOf('\n') !== -1;
    cardHtml += '<h2 class="question-text' + (longStem ? ' question-text-long' : '') + '">' + escapeHtml(question.question) + '</h2>';

    if (isObjective) {
      const correctKeys = Parser.getCorrectKeys(question);
      cardHtml += '<div class="options" role="group" aria-label="选项">' + questionOptions.map(function (option) {
        const isChosen = selected.indexOf(option.key) !== -1;
        const isCorrectOption = correctKeys.indexOf(option.key) !== -1;
        let stateClass = '';
        let mark = '';
        if (submitted) {
          if (isCorrectOption) {
            stateClass = ' is-correct';
            mark = icon('check', 18);
          } else if (isChosen) {
            stateClass = ' is-wrong';
            mark = icon('x', 18);
          }
        } else if (isChosen) {
          stateClass = ' is-selected';
        }
        return '<button type="button" class="option-btn' + stateClass + '" data-action="select-option" data-key="' + escapeHtml(option.key) + '" aria-pressed="' + (isChosen ? 'true' : 'false') + '"' + (submitted ? ' disabled' : '') + '>' +
          '<span class="option-letter">' + escapeHtml(optionBadgeLabel(question, option.key)) + '</span>' +
          '<span class="option-text">' + escapeHtml(option.text) + '</span>' +
          (mark ? '<span class="option-mark">' + mark + '</span>' : '') +
        '</button>';
      }).join('') + '</div>';

      if (submitted) {
        cardHtml += renderObjectiveResult(question, selected, correct, correctKeys);
      }
    } else if (!revealed) {
      const placeholder = question.type === '填空题' ? '写下你的答案（不判分，仅作回忆）' : '写下关键词或答题要点（不判分）';
      const rows = question.type === '简答题' ? 4 : 3;
      cardHtml +=
        '<div class="recall-box">' +
          '<label class="recall-label" for="recallInput">' + (question.type === '填空题' ? '先写下你的答案（可选）' : '先写下答题要点（可选）') + '</label>' +
          '<textarea id="recallInput" class="recall-input" rows="' + rows + '" placeholder="' + escapeHtml(placeholder) + '" autocomplete="off">' + escapeHtml(recall) + '</textarea>' +
          '<p class="recall-hint">想好后点击下方“显示答案”，再对照参考答案自评。</p>' +
        '</div>';
    } else {
      if (recall.trim()) {
        cardHtml +=
          '<div class="recall-preview">' +
            '<span class="recall-preview-label">我的回忆</span>' +
            '<p class="recall-preview-text">' + escapeHtml(recall) + '</p>' +
          '</div>';
      }
      cardHtml +=
        '<section class="reference-box" aria-label="参考答案">' +
          '<div class="reference-head"><span class="reference-label">参考答案</span><span class="reference-note">来自原文档</span></div>' +
          '<div class="reference-text">' + escapeHtml(question.answer) + '</div>' +
        '</section>';
      if (marked === true) {
        cardHtml += '<div class="self-status self-status-correct">已标记“我会了”，已从错题本移除</div>';
      } else if (marked === false) {
        cardHtml += '<div class="self-status self-status-wrong">已标记“还不会”，已加入错题本</div>';
      } else {
        cardHtml += '<p class="self-hint">对照参考答案后，在下方选择“我会了”或“还不会”。</p>';
      }
    }

    dom.quizBody.innerHTML = '<article class="question-card">' + cardHtml + '</article>';
    dom.quizBody.scrollTop = opts.preserveScroll ? prevScroll : 0;

    renderQuizActions(question, selected, submitted, correct, revealed, marked);

    if (opts.focusOptionKey) {
      const target = dom.quizBody.querySelector('.option-btn[data-key="' + cssEscape(opts.focusOptionKey) + '"]');
      if (target) {
        try {
          target.focus({ preventScroll: true });
        } catch (error) {
          // 忽略。
        }
      }
    }

    if (opts.scrollToSelector) {
      const target = dom.quizBody.querySelector(opts.scrollToSelector);
      if (target) {
        requestAnimationFrame(function () {
          try {
            target.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
          } catch (error) {
            // 忽略。
          }
        });
      }
    }
  }

  function cssEscape(value) {
    if (window.CSS && typeof window.CSS.escape === 'function') return window.CSS.escape(String(value));
    return String(value).replace(/["\\]/g, '\\$&');
  }

  function renderObjectiveResult(question, selected, correct, correctKeys) {
    const yourLabel = selected.length
      ? selected.join('、')
      : '未作答';
    const correctLabel = correctKeys.length
      ? correctKeys.join('、')
      : '未能识别';
    const sub = '你的选择：' + yourLabel + (correct ? '' : ' · 已加入错题本');
    return (
      '<div class="result-banner ' + (correct ? 'result-correct' : 'result-wrong') + '">' +
        '<div class="result-icon">' + icon(correct ? 'check' : 'x', 17) + '</div>' +
        '<div class="result-copy"><strong class="result-title">' + (correct ? '回答正确' : '回答错误') + '</strong><span class="result-sub">' + escapeHtml(sub) + '</span></div>' +
      '</div>' +
      '<div class="answer-box">' +
        '<div class="answer-row"><span class="answer-label">正确答案</span><span class="answer-value">' + escapeHtml(correctLabel) + '</span></div>' +
        '<div class="answer-row"><span class="answer-label">原文档答案</span><span class="answer-original">' + escapeHtml(question.answer) + '</span></div>' +
      '</div>'
    );
  }

  function renderQuizActions(question, selected, submitted, correct, revealed, marked) {
    const last = quizSession.index === quizSession.ids.length - 1;
    const isObjective = OBJECTIVE_TYPES.has(question.type);
    let center = '';

    if (isObjective) {
      if (submitted) {
        center = '<div class="result-pill ' + (correct ? 'result-pill-correct' : 'result-pill-wrong') + '">' +
          icon(correct ? 'check' : 'x', 18) + (correct ? '已答对' : '已答错') + '</div>';
      } else {
        center = '<button type="button" class="btn btn-primary btn-submit" data-action="submit-answer"' + (selected.length ? '' : ' disabled') + '>提交答案</button>';
      }
    } else if (!revealed) {
      center = '<button type="button" class="btn btn-primary" data-action="show-answer">显示答案</button>';
    } else {
      center =
        '<div class="self-actions">' +
          '<button type="button" class="btn btn-self btn-self-wrong' + (marked === false ? ' is-active' : '') + '" data-action="self-wrong" aria-pressed="' + (marked === false ? 'true' : 'false') + '">还不会</button>' +
          '<button type="button" class="btn btn-self btn-self-correct' + (marked === true ? ' is-active' : '') + '" data-action="self-correct" aria-pressed="' + (marked === true ? 'true' : 'false') + '">我会了</button>' +
        '</div>';
    }

    dom.quizActions.innerHTML =
      '<div class="action-inner">' +
        '<button type="button" class="btn-nav btn-nav-prev" data-action="prev-question" aria-label="上一题"' + (quizSession.index === 0 ? ' disabled' : '') + '>' +
          icon('chevronLeft', 16) + '上一题' +
        '</button>' +
        '<div class="action-center">' + center + '</div>' +
        '<button type="button" class="btn-nav btn-nav-next" data-action="next-question" aria-label="' + (last ? '完成本轮' : '下一题') + '">' +
          (last ? '完成' : '下一题') + icon(last ? 'check' : 'chevronRight', 16) +
        '</button>' +
      '</div>';
  }

  function selectOption(key) {
    if (!quizSession) return;
    const context = currentQuizQuestion();
    if (!context) return;
    const question = context.question;
    if (!OBJECTIVE_TYPES.has(question.type)) return;
    if (quizEntryFor(question.id)) return;

    const options = getQuestionOptions(question);
    const draft = quizSession.drafts[question.id] || {};
    let selected = Array.isArray(draft.selected) ? normalizedSelected(draft.selected, options) : [];
    if (question.type === '多选题') {
      if (selected.indexOf(key) !== -1) {
        selected = selected.filter(function (item) { return item !== key; });
      } else if (options.some(function (option) { return option.key === key; })) {
        selected = normalizedSelected(selected.concat(key), options);
      }
    } else {
      if (!options.some(function (option) { return option.key === key; })) return;
      selected = [key];
    }
    quizSession.drafts[question.id] = Object.assign({}, draft, { selected: selected });
    renderQuiz({ preserveScroll: true, focusOptionKey: key });
  }

  function recordResult(question, correct, selected) {
    if (!quizSession) return false;
    const bankId = quizSession.bankId;
    const now = Date.now();
    const snapshot = snapshotState();
    const resultsSnapshot = JSON.stringify(quizSession.results);
    if (!state.progress[bankId]) state.progress[bankId] = {};
    if (!state.wrong[bankId]) state.wrong[bankId] = {};
    const entry = {
      correct: !!correct,
      selected: Array.isArray(selected) ? selected.slice() : [],
      at: now
    };
    state.progress[bankId][question.id] = entry;
    quizSession.results[question.id] = entry;
    if (correct) {
      delete state.wrong[bankId][question.id];
    } else {
      state.wrong[bankId][question.id] = { at: now };
    }
    if (!commit()) {
      restoreSnapshot(snapshot);
      quizSession.results = JSON.parse(resultsSnapshot);
      return false;
    }
    return true;
  }

  function submitObjective() {
    if (!quizSession) return;
    const context = currentQuizQuestion();
    if (!context) return;
    const question = context.question;
    if (!OBJECTIVE_TYPES.has(question.type)) return;
    if (quizEntryFor(question.id)) return;

    const draft = quizSession.drafts[question.id] || {};
    const selected = normalizedSelected(draft.selected, getQuestionOptions(question));
    if (!selected.length) {
      showToast('请先选择答案。');
      return;
    }

    const correctKeys = Parser.getCorrectKeys(question);
    const selectedSet = new Set(selected);
    const correctSet = new Set(correctKeys);
    const correct = correctKeys.length > 0 && selectedSet.size === correctSet.size && selected.every(function (key) {
      return correctSet.has(key);
    });
    if (!recordResult(question, correct, selected)) return;

    renderQuiz({
      preserveScroll: true,
      scrollToSelector: '.result-banner'
    });
    scheduleAutoNext();
  }

  function showReference() {
    if (!quizSession) return;
    const context = currentQuizQuestion();
    if (!context) return;
    const question = context.question;
    if (OBJECTIVE_TYPES.has(question.type)) return;
    const draft = quizSession.drafts[question.id] || {};
    quizSession.drafts[question.id] = Object.assign({}, draft, { revealed: true });
    renderQuiz({
      preserveScroll: true,
      scrollToSelector: '.reference-box'
    });
  }

  function selfAssess(correct) {
    if (!quizSession) return;
    const context = currentQuizQuestion();
    if (!context) return;
    const question = context.question;
    if (OBJECTIVE_TYPES.has(question.type)) return;
    const progressMap = state.progress[context.bank.id] || {};
    const hadSessionResult = hasOwn(quizSession.results, question.id);
    const hadProgressBefore = hasOwn(progressMap, question.id);
    const shouldAutoNext = !hadSessionResult && (quizSession.mode === 'wrong' || !hadProgressBefore);
    if (!recordResult(question, !!correct, [])) return;

    renderQuiz({ preserveScroll: true });
    if (shouldAutoNext) scheduleAutoNext();
  }

  function scheduleAutoNext() {
    clearAutoNext();
    if (!state.settings.autoNext || !quizSession) return;
    autoNextTimer = setTimeout(function () {
      autoNextTimer = null;
      if (currentScreen !== 'quiz' || !quizSession || modalState) return;
      advanceQuiz();
    }, AUTO_NEXT_DELAY);
  }

  function advanceQuiz() {
    clearAutoNext();
    if (!quizSession) return;
    if (quizSession.index < quizSession.ids.length - 1) {
      quizSession.index += 1;
      renderQuiz();
    } else {
      finishSession();
    }
  }

  function previousQuestion() {
    clearAutoNext();
    if (!quizSession || quizSession.index <= 0) return;
    quizSession.index -= 1;
    renderQuiz();
  }

  function finishSession() {
    clearAutoNext();
    if (!quizSession) return;
    const session = quizSession;
    const bank = getBank(session.bankId);
    if (!bank) {
      quizSession = null;
      goHome();
      return;
    }

    const progressMap = state.progress[bank.id] || {};
    const validIds = session.ids.filter(function (id) {
      return bank.questions.some(function (question) { return question.id === id; });
    });
    const results = session.results || {};
    const answeredNow = validIds.filter(function (id) {
      return hasOwn(results, id);
    }).length;
    const correctNow = validIds.filter(function (id) {
      return hasOwn(results, id) && results[id].correct === true;
    }).length;
    const unansweredRemaining = validIds.filter(function (id) {
      if (hasOwn(results, id)) return false;
      if (session.mode === 'wrong') return true; // 错题重练中，本轮重新作答前都视为未完成。
      return !hasOwn(progressMap, id);
    }).length;
    const stats = bankStats(bank);
    const wrongRemaining = stats.wrong;

    let note;
    if (unansweredRemaining > 0) {
      note = '还有 ' + unansweredRemaining + ' 题未作答，已提交的进度已保存。';
    } else if (wrongRemaining > 0) {
      note = '还有 ' + wrongRemaining + ' 道错题待巩固，可以趁热再练一轮。';
    } else {
      note = '本轮题目已完成，当前题库没有待巩固的错题。';
    }

    const body =
      '<div class="complete-summary">' +
        '<div class="complete-badge">' + icon('check', 31) + '</div>' +
        '<p class="complete-lead">' + escapeHtml(bank.name) + ' · ' + (session.mode === 'wrong' ? '错题重练' : '本轮刷题') + '</p>' +
        '<div class="complete-stats">' +
          '<div class="complete-stat"><strong>' + answeredNow + '</strong><span>本轮新答</span></div>' +
          '<div class="complete-stat"><strong class="text-green">' + correctNow + '</strong><span>答对 / 掌握</span></div>' +
          '<div class="complete-stat"><strong class="' + (wrongRemaining ? 'text-orange' : '') + '">' + wrongRemaining + '</strong><span>错题剩余</span></div>' +
        '</div>' +
        '<p class="complete-note">' + escapeHtml(note) + '</p>' +
      '</div>';

    const foot = wrongRemaining > 0
      ? '<button type="button" class="btn btn-secondary" data-action="finish-home">返回首页</button>' +
        '<button type="button" class="btn btn-primary" data-action="finish-wrong">再练错题</button>'
      : '<button type="button" class="btn btn-primary btn-block" data-action="finish-home">返回首页</button>';

    openModal({
      kind: 'complete',
      title: '本轮完成',
      body: body,
      foot: foot,
      panelClass: 'modal-panel--complete',
      initialFocus: wrongRemaining > 0 ? '[data-action="finish-wrong"]' : '[data-action="finish-home"]'
    });
  }

  // ---------------------------------------------------------------------------
  // 题库管理 / 备份
  // ---------------------------------------------------------------------------

  function renderLibrary() {
    const banks = sortedBanks();
    let html = '<div class="library-top">' +
      '<button type="button" class="btn btn-primary btn-block" data-action="import-word" data-from="library">' + icon('upload', 19) + '导入 Word 题库</button>' +
      '<p class="library-help">支持 .docx；导入后先预览，确认后才会写入本机浏览器。</p>' +
    '</div>';

    if (!banks.length) {
      html += '<div class="empty-panel">' +
        '<div class="empty-panel-icon">' + icon('library', 27) + '</div>' +
        '<h3>还没有题库</h3>' +
        '<p>导入一份 Word 题库开始刷题。格式不确定的内容会保留到“待校对”，不会丢题。</p>' +
        '<button type="button" class="btn btn-primary" data-action="import-word">' + icon('upload', 18) + '导入 Word 题库</button>' +
      '</div>';
    } else {
      html += banks.map(function (bank) {
        const stats = bankStats(bank);
        const isCurrent = bank.id === state.currentBankId;
        const metaParts = [];
        if (bank.sourceFile) metaParts.push(bank.sourceFile);
        if (bank.importedAt) metaParts.push('导入于 ' + formatDate(bank.importedAt));
        return '<article class="bank-card" data-bank-id="' + escapeHtml(bank.id) + '">' +
          '<div class="bank-card-head">' +
            '<div class="bank-card-title-wrap">' +
              '<h3 class="bank-card-title">' + escapeHtml(bank.name) + '</h3>' +
              '<p class="bank-card-meta">' + escapeHtml(metaParts.join(' · ') || '本地题库') + '</p>' +
            '</div>' +
            (isCurrent ? '<span class="badge badge-current">' + icon('check', 12) + '当前</span>' : '') +
          '</div>' +
          '<div class="bank-card-stats">' +
            '<div class="bank-stat"><strong>' + stats.total + '</strong><span>题目</span></div>' +
            '<div class="bank-stat"><strong>' + stats.answered + '</strong><span>已刷</span></div>' +
            '<div class="bank-stat"><strong class="' + (stats.wrong ? 'text-red' : '') + '">' + stats.wrong + '</strong><span>错题</span></div>' +
            '<div class="bank-stat"><strong class="' + (stats.pending ? 'text-orange' : '') + '">' + stats.pending + '</strong><span>待校对</span></div>' +
          '</div>' +
          '<div class="bank-card-actions">' +
            (isCurrent ? '' : '<button type="button" class="btn btn-soft btn-sm" data-action="activate-bank" data-bank-id="' + escapeHtml(bank.id) + '">设为当前</button>') +
            (stats.pending ? '<button type="button" class="btn btn-warning-soft btn-sm" data-action="open-pending-bank" data-bank-id="' + escapeHtml(bank.id) + '">处理待校对 ' + stats.pending + '</button>' : '') +
            '<button type="button" class="btn btn-secondary btn-sm" data-action="reimport-bank" data-bank-id="' + escapeHtml(bank.id) + '">重新导入</button>' +
            '<button type="button" class="btn btn-danger-ghost btn-sm" data-action="delete-bank" data-bank-id="' + escapeHtml(bank.id) + '">删除</button>' +
          '</div>' +
        '</article>';
      }).join('');
    }

    html +=
      '<section class="card backup-card" aria-label="数据备份">' +
        '<div class="backup-head">' +
          '<div class="backup-icon">' + icon('download', 19) + '</div>' +
          '<div class="backup-copy"><h3>数据备份</h3><p>备份包含所有题库、进度、错题和设置，文件只保存在你选择的位置。恢复备份会覆盖本机现有数据。</p></div>' +
        '</div>' +
        '<div class="backup-actions">' +
          '<button type="button" class="btn btn-secondary" data-action="export-data">' + icon('download', 18) + '导出备份</button>' +
          '<button type="button" class="btn btn-secondary" data-action="restore-data">' + icon('refresh', 18) + '恢复备份</button>' +
        '</div>' +
      '</section>';

    dom.libraryBody.innerHTML = html;
  }

  function activateBank(bankId) {
    const bank = getBank(bankId);
    if (!bank) return;
    if (state.currentBankId === bankId) {
      goHome();
      return;
    }
    const previousBankId = state.currentBankId;
    state.currentBankId = bankId;
    quizSession = null;
    if (!commit()) {
      state.currentBankId = previousBankId;
      return;
    }
    renderLibrary();
    showToast('已切换到《' + bank.name + '》');
  }

  async function deleteBank(bankId) {
    const bank = getBank(bankId);
    if (!bank) return;
    const stats = bankStats(bank);
    const ok = await confirmDialog({
      title: '删除题库？',
      message: '将删除《' + bank.name + '》以及它的答题进度和错题记录，题目内容不会保留。此操作不可撤销，建议先导出备份。',
      details: ['题目 ' + stats.total + ' 道', '已刷 ' + stats.answered + ' 道', '错题 ' + stats.wrong + ' 道', '待校对 ' + stats.pending + ' 段'],
      confirmLabel: '确认删除',
      danger: true
    });
    if (!ok) return;
    const target = getBank(bankId);
    if (!target) return;
    const snapshot = snapshotState();
    state.banks = state.banks.filter(function (item) { return item.id !== bankId; });
    delete state.progress[bankId];
    delete state.wrong[bankId];
    if (state.currentBankId === bankId) {
      const nextBanks = sortedBanks();
      state.currentBankId = nextBanks.length ? nextBanks[0].id : null;
    }
    if (pendingContext && pendingContext.bankId === bankId) pendingContext = null;
    if (!commit()) {
      restoreSnapshot(snapshot);
      return;
    }
    renderLibrary();
    showToast('已删除《' + bank.name + '》', { type: 'success' });
  }

  function exportBackup() {
    try {
      const payload = Store.exportState(state);
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = '刷题本备份-' + dateStamp() + '.json';
      link.rel = 'noopener';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      showToast('备份文件已生成', { type: 'success' });
    } catch (error) {
      showToast('导出备份失败，请检查浏览器是否允许下载。', { type: 'error', duration: 3200 });
    }
  }

  async function handleBackupFileSelected() {
    const file = dom.backupInput.files && dom.backupInput.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = Store.parseBackupText(text);
      const summary = parsed.summary;
      const ok = await confirmDialog({
        title: '恢复这份备份？',
        message: '将用备份文件替换当前浏览器里的全部数据，覆盖后无法撤销。',
        details: ['题库 ' + summary.banks + ' 个', '题目 ' + summary.questions + ' 道', '已刷 ' + summary.answered + ' 道', '错题 ' + summary.wrong + ' 道'],
        confirmLabel: '确认恢复',
        danger: true
      });
      if (!ok) return;
      const snapshot = snapshotState();
      state = parsed.state;
      quizSession = null;
      previewState = null;
      if (!commit()) {
        restoreSnapshot(snapshot);
        return;
      }
      goHome();
      showToast('已恢复备份', { type: 'success' });
    } catch (error) {
      openModal({
        kind: 'info-error',
        title: '备份文件无法读取',
        body:
          '<div class="info-message">' +
            '<div class="confirm-icon confirm-icon-info">' + icon('alert', 23) + '</div>' +
            '<p>' + escapeHtml(error && error.message ? error.message : '备份文件格式不正确。') + '</p>' +
            '<p class="form-hint">请选择由本应用“导出备份”生成的 .json 文件。</p>' +
          '</div>',
        foot: '<button type="button" class="btn btn-primary btn-block" data-action="modal-close">知道了</button>'
      });
    } finally {
      dom.backupInput.value = '';
    }
  }

  // ---------------------------------------------------------------------------
  // 导入与预览
  // ---------------------------------------------------------------------------

  function beginImport(mode, bankId, returnTo) {
    if (mode === 'replace') {
      const target = getBank(bankId);
      if (!target) {
        showToast('要替换的题库不存在。', { type: 'error' });
        return;
      }
    }
    importContext = {
      mode: mode === 'replace' ? 'replace' : 'new',
      bankId: mode === 'replace' ? bankId : null,
      returnTo: returnTo === 'library' ? 'library' : 'home'
    };
    dom.docxInput.value = '';
    dom.docxInput.click();
  }

  async function handleDocxFileSelected() {
    const file = dom.docxInput.files && dom.docxInput.files[0];
    const context = importContext || { mode: 'new', bankId: null, returnTo: 'home' };
    importContext = null;
    dom.docxInput.value = '';
    if (!file) return;
    if (context.mode === 'replace' && !getBank(context.bankId)) {
      showToast('要替换的题库已不存在。', { type: 'error' });
      return;
    }

    showLoading('正在解析 Word 文档…');
    await delay(60);
    try {
      const imported = await Importer.importDocxFile(file);
      hideLoading();
      const targetBank = context.mode === 'replace' ? getBank(context.bankId) : null;
      const suggestedName = targetBank
        ? targetBank.name
        : (file.name.replace(/\.docx$/i, '').trim() || '未命名题库');
      previewState = {
        mode: context.mode === 'replace' ? 'replace' : 'new',
        targetBankId: targetBank ? targetBank.id : null,
        returnTo: context.returnTo,
        sourceName: file.name,
        suggestedName: suggestedName,
        parsed: imported.parsed,
        messages: imported.messages
      };
      clearAutoNext();
      quizSession = null;
      renderPreview();
      activateScreen('preview');
    } catch (error) {
      hideLoading();
      showParseError(error && error.message ? error.message : '解析文件时发生未知错误。');
    }
  }

  function cancelPreview() {
    const returnTo = previewState ? previewState.returnTo : 'home';
    previewState = null;
    if (returnTo === 'library') goLibrary(); else goHome();
  }

  function previewNameCardHtml(mode, suggestedName, oldName, total, pending) {
    const hint = mode === 'replace'
      ? '将替换《' + oldName + '》的题目和待校对内容；内容相同的题目会保留原有进度。'
      : '导入后可在题库管理中切换或重新导入；名称重复时会自动追加序号。';
    return '<section class="card preview-name-card">' +
      '<div class="form-field">' +
        '<label class="form-label" for="previewNameInput">题库名称</label>' +
        '<input class="form-control" id="previewNameInput" type="text" maxlength="60" autocomplete="off" enterkeyhint="done" value="' + escapeHtml(suggestedName) + '">' +
        '<p class="form-hint">' + escapeHtml(hint) + '</p>' +
        '<p class="form-error" id="previewNameError" role="alert" hidden></p>' +
      '</div>' +
    '</section>';
  }

  function previewQuestionHtml(question, index) {
    const options = getQuestionOptions(question);
    const optionsHtml = options.length
      ? '<ul class="preview-q-options">' + options.map(function (option) {
          return '<li>' + escapeHtml(option.key) + '. ' + escapeHtml(option.text) + '</li>';
        }).join('') + '</ul>'
      : '';
    return '<article class="preview-question">' +
      '<div class="preview-question-head">' + typeChipHtml(question.type) + '<span class="preview-q-index">#' + (index + 1) + '</span></div>' +
      '<p class="preview-q-stem">' + escapeHtml(question.question) + '</p>' +
      optionsHtml +
      '<p class="preview-q-answer"><span>答案</span><span class="preview-q-answer-text">' + escapeHtml(question.answer) + '</span></p>' +
    '</article>';
  }

  function renderPreview() {
    if (!previewState) {
      goHome();
      return;
    }
    const preview = previewState;
    const parsed = preview.parsed;
    const total = parsed.questions.length;
    const pendingCount = parsed.pending.length;
    const hasPending = pendingCount > 0;
    const counts = typeCountsFromParsed(parsed);
    const warnings = parsed.warnings || [];
    const messages = preview.messages || [];
    const isReplace = preview.mode === 'replace';
    const canImport = total > 0 || hasPending;
    const existing = isReplace ? getBank(preview.targetBankId) : null;
    const oldName = existing ? existing.name : preview.suggestedName;

    dom.previewTitle.textContent = isReplace ? '重新导入预览' : '导入预览';

    let html = '';
    let nameHtml = '';

    if (canImport) {
      nameHtml = previewNameCardHtml(preview.mode, preview.suggestedName, oldName, total, pendingCount);
    }

    if (total === 0) {
      const warningList = warnings.filter(function (warning) {
        return !(hasPending && warning.indexOf('没有识别出完整题目') === 0);
      });
      html +=
        '<div class="preview-warning">' +
          '<div class="preview-warning-icon">' + icon('alert', 22) + '</div>' +
          '<div class="preview-warning-copy">' +
            '<h3>没有识别出完整题目</h3>' +
            '<p>' + (hasPending
              ? '这些内容的格式无法确认，因此没有生成可判分的题目。原文已保留在“待校对”中，可继续导入后手动编辑。'
              : '没有识别到题目，也没有可保留的待校对内容。请检查 Word 文件是否符合格式说明。') + '</p>' +
            (warningList.length ? '<ul class="preview-warning-list">' + warningList.map(function (warning) { return '<li>' + escapeHtml(warning) + '</li>'; }).join('') + '</ul>' : '') +
          '</div>' +
        '</div>';
      html += nameHtml;
      if (hasPending) {
        html += '<div class="preview-stats">' +
          '<div class="preview-stat"><span>识别题目</span><strong>0</strong></div>' +
          '<div class="preview-stat is-warning"><span>待校对</span><strong>' + pendingCount + '</strong></div>' +
        '</div>';
      }
    } else {
      if (total > 0) {
        html += '<div class="notice notice-success">' + icon('check', 18) +
          '<div><strong>解析完成，确认后才会写入本机</strong><span>请检查题目数量、题型分布和预览内容。目前尚未导入。</span></div>' +
        '</div>';
      }
      html += nameHtml;
      if (total > 0) {
        html += '<div class="preview-stats">' +
          '<div class="preview-stat"><span>识别题目</span><strong>' + total + '</strong></div>' +
          '<div class="preview-stat' + (hasPending ? ' is-warning' : '') + '"><span>待校对</span><strong>' + pendingCount + '</strong></div>' +
        '</div>';
        html += '<section class="card preview-card">' +
          '<div class="section-head"><h3>题型分布</h3><span class="muted">可判分题目</span></div>' +
          typeGridHtml(counts) +
        '</section>';
      }
      if (warnings.length) {
        html += '<div class="notice notice-warn">' + icon('alert', 18) +
          '<div><strong>请留意</strong><ul>' + warnings.map(function (warning) { return '<li>' + escapeHtml(warning) + '</li>'; }).join('') + '</ul></div>' +
        '</div>';
      }
      if (total > 0) {
        const previewQuestions = parsed.questions.slice(0, 5);
        html += '<section class="preview-section">' +
          '<div class="section-head"><h3>前几道题</h3><span class="muted">预览 ' + previewQuestions.length + ' / ' + total + '</span></div>' +
          previewQuestions.map(function (question, index) { return previewQuestionHtml(question, index); }).join('') +
          (total > previewQuestions.length ? '<p class="form-hint preview-more-note">仅展示前 5 道；确认导入后可在题库中查看全部题目。</p>' : '') +
        '</section>';
      }
    }

    if (hasPending) {
      const pendingPreview = parsed.pending.slice(0, 3);
      html += '<section class="preview-section">' +
        '<div class="section-head"><h3>待校对</h3><span class="muted">' + (pendingCount > 3 ? '预览 3 / ' + pendingCount : pendingCount + ' 段') + '</span></div>' +
        pendingPreview.map(function (item) {
          return '<article class="preview-question">' +
            '<div class="preview-question-head">' + typeChipHtml('待校对') + '<span class="preview-q-index">' + escapeHtml(item.reason) + '</span></div>' +
            '<pre class="pending-raw pending-raw-sm">' + escapeHtml(item.raw) + '</pre>' +
          '</article>';
        }).join('') +
        (pendingCount > pendingPreview.length ? '<p class="form-hint preview-more-note">仅展示前 3 段；导入后可在“待校对”中逐条编辑。</p>' : '') +
      '</section>';
    }

    if (messages.length) {
      html += '<details class="mammoth-details"><summary>Word 解析提示（' + messages.length + ' 条）</summary><ul>' +
        messages.slice(0, 6).map(function (message) { return '<li>' + escapeHtml(message) + '</li>'; }).join('') +
        '</ul></details>';
    }

    html += '<div class="preview-help-row"><button type="button" class="btn btn-secondary btn-sm" data-action="open-format-help">' + icon('help', 17) + '查看格式说明</button></div>';
    dom.previewBody.innerHTML = html;

    if (canImport) {
      const confirmLabel = total === 0 ? '仅保存为待校对' : (isReplace ? '替换题库' : '确认导入');
      dom.previewActions.innerHTML =
        '<div class="action-inner">' +
          '<button type="button" class="btn btn-secondary btn-grow" data-action="cancel-preview">取消</button>' +
          '<button type="button" class="btn btn-primary btn-grow" data-action="confirm-import">' + confirmLabel + '</button>' +
        '</div>';
    } else {
      dom.previewActions.innerHTML =
        '<div class="action-inner">' +
          '<button type="button" class="btn btn-secondary btn-grow" data-action="open-format-help">格式说明</button>' +
          '<button type="button" class="btn btn-primary btn-grow" data-action="cancel-preview">返回</button>' +
        '</div>';
    }
  }

  function showPreviewNameError(message) {
    const errorElement = document.getElementById('previewNameError');
    const input = document.getElementById('previewNameInput');
    if (errorElement) {
      errorElement.textContent = message;
      errorElement.hidden = !message;
    }
    if (input) {
      if (message) {
        input.focus({ preventScroll: false });
        const card = input.closest('.preview-name-card');
        if (card) card.scrollIntoView({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
      }
    }
  }

  async function confirmPreviewImport() {
    if (!previewState) return;
    const preview = previewState;
    const parsed = preview.parsed;
    const total = parsed.questions.length;
    const pendingCount = parsed.pending.length;
    if (total === 0 && pendingCount === 0) {
      previewState = null;
      goHome();
      return;
    }

    const nameInput = document.getElementById('previewNameInput');
    const rawName = nameInput ? nameInput.value.trim() : preview.suggestedName;
    if (!rawName) {
      showPreviewNameError('题库名称不能为空。');
      return;
    }
    showPreviewNameError('');

    const isReplace = preview.mode === 'replace';
    const existing = isReplace ? getBank(preview.targetBankId) : null;
    if (isReplace && !existing) {
      showToast('要替换的题库已不存在。', { type: 'error' });
      return;
    }

    if (isReplace && total === 0 && pendingCount > 0) {
      const confirmed = await confirmDialog({
        title: '只保存待校对内容？',
        message: '这次没有识别出完整题目。继续会清空《' + existing.name + '》现有的 ' + existing.questions.length + ' 道题，并丢弃对应的答题进度，只保留 ' + pendingCount + ' 段待校对原文。',
        confirmLabel: '仍然替换',
        danger: true
      });
      if (!confirmed) return;
    }

    const finalName = uniqueBankName(rawName, isReplace ? preview.targetBankId : null);
    const snapshot = snapshotState();
    const now = Date.now();
    let successMessage = '';
    let preservedCount = 0;

    if (isReplace) {
      const bank = getBank(preview.targetBankId);
      const newIds = new Set(parsed.questions.map(function (question) { return question.id; }));
      const oldProgress = state.progress[bank.id] || {};
      const oldWrong = state.wrong[bank.id] || {};
      const keptProgress = {};
      const keptWrong = {};
      Object.keys(oldProgress).forEach(function (questionId) {
        if (newIds.has(questionId)) keptProgress[questionId] = oldProgress[questionId];
      });
      Object.keys(oldWrong).forEach(function (questionId) {
        if (newIds.has(questionId)) keptWrong[questionId] = oldWrong[questionId];
      });
      preservedCount = Object.keys(keptProgress).length;
      bank.name = finalName;
      bank.sourceFile = preview.sourceName || bank.sourceFile || '';
      bank.questions = parsed.questions;
      bank.pending = parsed.pending;
      bank.importedAt = now;
      state.progress[bank.id] = keptProgress;
      state.wrong[bank.id] = keptWrong;
      if (!commit()) {
        restoreSnapshot(snapshot);
        return;
      }
      successMessage = total > 0
        ? '已更新《' + finalName + '》：' + total + ' 道题' + (pendingCount ? '，' + pendingCount + ' 段待校对' : '') + (preservedCount ? '，保留了 ' + preservedCount + ' 道题的进度' : '')
        : '已更新《' + finalName + '》的待校对内容（暂无完整题目）';
    } else {
      const bankId = uid('bank');
      const newBank = {
        id: bankId,
        name: finalName,
        createdAt: now,
        importedAt: now,
        sourceFile: preview.sourceName || '',
        questions: parsed.questions,
        pending: parsed.pending
      };
      state.banks.push(newBank);
      state.progress[bankId] = {};
      state.wrong[bankId] = {};
      state.currentBankId = bankId;
      if (!commit()) {
        restoreSnapshot(snapshot);
        return;
      }
      successMessage = total > 0
        ? '已导入《' + finalName + '》：' + total + ' 道题' + (pendingCount ? '，' + pendingCount + ' 段待校对' : '')
        : '已保存《' + finalName + '》的 ' + pendingCount + ' 段待校对内容';
    }

    const returnTo = preview.returnTo;
    previewState = null;
    importContext = null;
    if (returnTo === 'library') goLibrary(); else goHome();
    showToast(successMessage, { type: 'success', duration: 2800 });
  }

  // ---------------------------------------------------------------------------
  // 待校对
  // ---------------------------------------------------------------------------

  function renderPending(bankId) {
    const bank = getBank(bankId);
    if (!bank) {
      pendingContext = null;
      goHome();
      return;
    }
    if (!bank.pending.length) {
      dom.pendingBody.innerHTML =
        '<div class="empty-panel">' +
          '<div class="empty-panel-icon">' + icon('check', 27) + '</div>' +
          '<h3>没有待校对内容</h3>' +
          '<p>《' + escapeHtml(bank.name) + '》里的内容都已经处理完毕。</p>' +
          '<button type="button" class="btn btn-primary" data-action="pending-back">返回</button>' +
        '</div>';
      return;
    }

    let html =
      '<div class="pending-summary">' +
        '<div class="pending-summary-icon">' + icon('alert', 19) + '</div>' +
        '<div>' +
          '<strong>' + bank.pending.length + ' 段内容等待校对</strong>' +
          '<p>这些内容没有可确认的题型或答案，但 Word 原文已完整保留。修改题型、题干、选项和答案后，即可加入《' + escapeHtml(bank.name) + '》。</p>' +
        '</div>' +
      '</div>';

    html += bank.pending.map(function (item, index) {
      return '<article class="pending-card">' +
        '<div class="pending-card-head">' +
          '<span class="pending-index">待校对 ' + (index + 1) + '</span>' +
          '<span class="pending-reason">' + escapeHtml(item.reason) + '</span>' +
        '</div>' +
        '<pre class="pending-raw">' + escapeHtml(item.raw) + '</pre>' +
        '<div class="pending-actions">' +
          '<button type="button" class="btn btn-primary btn-sm" data-action="edit-pending" data-id="' + escapeHtml(item.id) + '">' + icon('edit', 17) + '编辑并入库</button>' +
          '<button type="button" class="btn btn-danger-ghost btn-sm" data-action="delete-pending" data-id="' + escapeHtml(item.id) + '">' + icon('trash', 17) + '删除</button>' +
        '</div>' +
      '</article>';
    }).join('');

    dom.pendingBody.innerHTML = html;
  }

  function pendingEditorTypeOptions(selectedType) {
    return TYPES.map(function (type) {
      return '<option value="' + type + '"' + (type === selectedType ? ' selected' : '') + '>' + type + '</option>';
    }).join('');
  }

  function openPendingEditor(pendingId) {
    const bankId = pendingContext ? pendingContext.bankId : state.currentBankId;
    const bank = getBank(bankId);
    if (!bank) return;
    const item = bank.pending.find(function (pending) { return pending.id === pendingId; });
    if (!item) {
      showToast('这段待校对内容已不存在。');
      renderPending(bankId);
      return;
    }

    const guessedType = TYPE_SET.has(item.guessType) ? item.guessType : '简答题';
    const optionsText = item.options.map(function (option) {
      return option.key + '. ' + option.text;
    }).join('\n');
    const optionsFieldHidden = CHOICE_TYPES.has(guessedType) ? '' : ' hidden';

    const body =
      '<div class="editor-form">' +
        '<p id="pendingEditError" class="form-error" role="alert" hidden></p>' +
        '<div class="form-field">' +
          '<label class="form-label" for="pendingEditType">题型</label>' +
          '<select id="pendingEditType" class="form-control">' + pendingEditorTypeOptions(guessedType) + '</select>' +
        '</div>' +
        '<div class="form-field">' +
          '<label class="form-label" for="pendingEditQuestion">题干</label>' +
          '<textarea id="pendingEditQuestion" class="form-control" rows="5">' + escapeHtml(item.question || item.raw) + '</textarea>' +
        '</div>' +
        '<div class="form-field" id="pendingOptionsField"' + optionsFieldHidden + '>' +
          '<label class="form-label" for="pendingEditOptions">选项</label>' +
          '<textarea id="pendingEditOptions" class="form-control" rows="6" placeholder="每行一个选项，例如：\nA. 选项一\nB. 选项二">' + escapeHtml(optionsText) + '</textarea>' +
          '<p class="form-hint">每行一个，以 A. / B. 开头；选择题至少两个选项。</p>' +
        '</div>' +
        '<div class="form-field">' +
          '<label class="form-label" for="pendingEditAnswer">答案 / 参考答案</label>' +
          '<textarea id="pendingEditAnswer" class="form-control" rows="5" placeholder="选择题填 A 或 A, B, C；判断题填 正确 / 错误；填空题和简答题填参考答案">' + escapeHtml(item.answer || '') + '</textarea>' +
          '<p class="form-hint">选择题只填选项字母；判断题支持正确/错误、对/错、T/F、√/×。</p>' +
        '</div>' +
        '<details class="raw-details"><summary>查看原始文本</summary><pre class="raw-pre">' + escapeHtml(item.raw) + '</pre></details>' +
      '</div>';
    const foot =
      '<button type="button" class="btn btn-secondary" data-action="modal-close">取消</button>' +
      '<button type="button" class="btn btn-primary" data-action="save-pending-edit">保存并入库</button>';

    pendingEditorContext = { bankId: bankId, pendingId: pendingId };
    openModal({
      kind: 'pending-editor',
      title: '编辑待校对题目',
      body: body,
      foot: foot,
      panelClass: 'modal-panel--editor',
      context: pendingEditorContext
    });
  }

  function hidePendingEditorError() {
    const element = document.getElementById('pendingEditError');
    if (element) element.hidden = true;
  }

  function showPendingEditorError(message) {
    const element = document.getElementById('pendingEditError');
    if (!element) {
      showToast(message, { type: 'error' });
      return;
    }
    element.textContent = message;
    element.hidden = false;
    dom.modalBody.scrollTop = 0;
  }

  function handlePendingTypeChange(select) {
    const field = document.getElementById('pendingOptionsField');
    if (field) field.hidden = !CHOICE_TYPES.has(select.value);
    hidePendingEditorError();
  }

  function savePendingEdit() {
    if (!modalState || modalState.kind !== 'pending-editor' || !modalState.context) return;
    const context = modalState.context;
    const bank = getBank(context.bankId);
    if (!bank) {
      closeModal({ reason: 'programmatic' });
      return;
    }
    const pendingIndex = bank.pending.findIndex(function (item) { return item.id === context.pendingId; });
    if (pendingIndex === -1) {
      showPendingEditorError('这段待校对内容已不存在，请关闭弹窗后重试。');
      return;
    }
    const item = bank.pending[pendingIndex];
    const type = document.getElementById('pendingEditType').value;
    const questionText = document.getElementById('pendingEditQuestion').value;
    const optionsText = document.getElementById('pendingEditOptions').value;
    const answer = document.getElementById('pendingEditAnswer').value;

    const built = Parser.buildQuestionFromFields({
      type: type,
      question: questionText,
      optionsText: optionsText,
      answer: answer,
      source: item.source || bank.sourceFile || ''
    });
    if (!built.ok) {
      showPendingEditorError(built.error || '请检查填写内容。');
      return;
    }

    const question = built.question;
    const usedIds = new Set(bank.questions.map(function (existing) { return existing.id; }));
    let uniqueQuestionId = question.id;
    let suffix = 2;
    while (usedIds.has(uniqueQuestionId)) {
      uniqueQuestionId = question.id + '_' + suffix;
      suffix += 1;
    }
    question.id = uniqueQuestionId;

    const snapshot = snapshotState();
    bank.pending.splice(pendingIndex, 1);
    bank.questions.push(question);
    if (!commit()) {
      restoreSnapshot(snapshot);
      return;
    }

    closeModal({ reason: 'programmatic' });
    if (pendingContext) {
      renderPending(pendingContext.bankId);
    }
    showToast('已加入《' + bank.name + '》题库', { type: 'success' });
  }

  async function deletePendingItem(pendingId) {
    const bankId = pendingContext ? pendingContext.bankId : state.currentBankId;
    const bank = getBank(bankId);
    if (!bank) return;
    const item = bank.pending.find(function (pending) { return pending.id === pendingId; });
    if (!item) {
      renderPending(bankId);
      return;
    }
    const ok = await confirmDialog({
      title: '删除这段待校对内容？',
      message: '这段内容的 Word 原文也会一起删除，无法恢复。如果它其实是一道题，建议先“编辑并入库”。',
      confirmLabel: '确认删除',
      danger: true
    });
    if (!ok) return;
    const targetBank = getBank(bankId);
    if (!targetBank) return;
    const snapshot = snapshotState();
    targetBank.pending = targetBank.pending.filter(function (pending) { return pending.id !== pendingId; });
    if (!commit()) {
      restoreSnapshot(snapshot);
      return;
    }
    renderPending(bankId);
    showToast('已删除待校对内容');
  }

  // ---------------------------------------------------------------------------
  // 事件绑定与启动
  // ---------------------------------------------------------------------------

  function handleAction(action, element) {
    const bankId = element && element.dataset ? element.dataset.bankId : '';
    const itemId = element && element.dataset ? element.dataset.id : '';

    switch (action) {
      case 'open-format-help':
        openFormatHelp();
        return undefined;
      case 'open-library':
        goLibrary();
        return undefined;
      case 'import-word': {
        const from = element && element.dataset ? element.dataset.from : '';
        const returnTo = from === 'library' || currentScreen === 'library' ? 'library' : 'home';
        beginImport('new', null, returnTo);
        return undefined;
      }
      case 'start-quiz':
        startQuiz('all');
        return undefined;
      case 'wrong-practice':
        startQuiz('wrong');
        return undefined;
      case 'open-pending': {
        const bank = currentBank();
        if (bank) goPending(bank.id, 'home');
        return undefined;
      }
      case 'toggle-setting': {
        const settingKey = element && element.dataset ? element.dataset.setting : '';
        toggleSetting(settingKey);
        return undefined;
      }
      case 'clear-wrong':
        return clearWrongBook();
      case 'clear-progress':
        return clearProgressAndWrong();
      case 'quiz-back':
        goHome();
        return undefined;
      case 'select-option':
        selectOption(element.dataset.key);
        return undefined;
      case 'submit-answer':
        submitObjective();
        return undefined;
      case 'show-answer':
        showReference();
        return undefined;
      case 'self-correct':
        selfAssess(true);
        return undefined;
      case 'self-wrong':
        selfAssess(false);
        return undefined;
      case 'prev-question':
        previousQuestion();
        return undefined;
      case 'next-question':
        advanceQuiz();
        return undefined;
      case 'library-back':
        goHome();
        return undefined;
      case 'activate-bank':
        activateBank(bankId);
        return undefined;
      case 'delete-bank':
        return deleteBank(bankId);
      case 'reimport-bank':
        beginImport('replace', bankId, 'library');
        return undefined;
      case 'open-pending-bank':
        goPending(bankId, 'library');
        return undefined;
      case 'export-data':
        exportBackup();
        return undefined;
      case 'restore-data':
        dom.backupInput.value = '';
        dom.backupInput.click();
        return undefined;
      case 'pending-back':
        leavePending();
        return undefined;
      case 'edit-pending':
        openPendingEditor(itemId);
        return undefined;
      case 'delete-pending':
        return deletePendingItem(itemId);
      case 'cancel-preview':
        cancelPreview();
        return undefined;
      case 'confirm-import':
        return confirmPreviewImport();
      case 'modal-close':
        dismissModal();
        return undefined;
      case 'save-pending-edit':
        savePendingEdit();
        return undefined;
      case 'dialog-cancel':
        handleDialog(false);
        return undefined;
      case 'dialog-confirm':
        handleDialog(true);
        return undefined;
      case 'parse-error-help':
        closeModal({ reason: 'programmatic' });
        openFormatHelp();
        return undefined;
      case 'finish-home':
        closeModal({ reason: 'programmatic' });
        goHome();
        return undefined;
      case 'finish-wrong':
        closeModal({ reason: 'programmatic' });
        startQuiz('wrong');
        return undefined;
      default:
        return undefined;
    }
  }

  function handleActionError(error) {
    console.error(error);
    showToast('操作失败，请重试。', { type: 'error' });
  }

  function handleClick(event) {
    const actionElement = event.target.closest('[data-action]');
    if (!actionElement) return;
    if (actionElement.disabled) return;
    const action = actionElement.dataset.action;
    if (!action) return;
    // 背景弹层/遮罩上的关闭动作，不应该拦截面板内部按钮的事件。
    if (action === 'modal-close' && event.target.classList && event.target.classList.contains('modal-backdrop')) {
      // 允许点击遮罩关闭。
    }
    try {
      const result = handleAction(action, actionElement);
      if (result && typeof result.then === 'function') {
        result.catch(handleActionError);
      }
    } catch (error) {
      handleActionError(error);
    }
  }

  function handleChange(event) {
    const target = event.target;
    if (!target) return;
    if (target.id === 'docxInput') {
      handleDocxFileSelected().catch(handleActionError);
      return;
    }
    if (target.id === 'backupInput') {
      handleBackupFileSelected().catch(handleActionError);
      return;
    }
    if (target.dataset && target.dataset.change === 'switch-bank') {
      const bank = getBank(target.value);
      if (!bank) return;
      const previousBankId = state.currentBankId;
      state.currentBankId = bank.id;
      quizSession = null;
      if (!commit()) {
        state.currentBankId = previousBankId;
        return;
      }
      renderHome();
      showToast('已切换到《' + bank.name + '》');
      return;
    }
    if (target.id === 'pendingEditType') {
      handlePendingTypeChange(target);
    }
  }

  function handleInput(event) {
    const target = event.target;
    if (!target) return;
    if (target.id === 'recallInput' && quizSession) {
      const context = currentQuizQuestion();
      if (!context) return;
      const draft = quizSession.drafts[context.question.id] || {};
      draft.recall = target.value;
      quizSession.drafts[context.question.id] = draft;
      return;
    }
    if (target.closest && target.closest('.editor-form')) {
      hidePendingEditorError();
    }
    if (target.id === 'previewNameInput') {
      const errorElement = document.getElementById('previewNameError');
      if (errorElement) errorElement.hidden = true;
    }
  }

  function handleKeydown(event) {
    if (!modalState) return;
    if (event.key === 'Escape') {
      if (modalState.closable) {
        event.preventDefault();
        dismissModal();
      }
      return;
    }
    if (event.key !== 'Tab') return;

    const focusables = focusablesInModal();
    if (!focusables.length) {
      event.preventDefault();
      dom.modalPanel.focus();
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;

    if (event.shiftKey) {
      if (active === first || active === dom.modalPanel || !dom.modalPanel.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (active === last || !dom.modalPanel.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  }

  function cacheDom() {
    dom = {
      app: document.getElementById('app'),
      screens: {
        home: document.getElementById('screen-home'),
        quiz: document.getElementById('screen-quiz'),
        library: document.getElementById('screen-library'),
        pending: document.getElementById('screen-pending'),
        preview: document.getElementById('screen-preview')
      },
      homeContent: document.getElementById('homeContent'),
      quizBody: document.getElementById('quizBody'),
      quizActions: document.getElementById('quizActions'),
      quizBankName: document.getElementById('quizBankName'),
      quizTypeChip: document.getElementById('quizTypeChip'),
      quizCounter: document.getElementById('quizCounter'),
      quizProgress: document.getElementById('quizProgress'),
      quizProgressBar: document.getElementById('quizProgressBar'),
      libraryBody: document.getElementById('libraryBody'),
      pendingBody: document.getElementById('pendingBody'),
      previewBody: document.getElementById('previewBody'),
      previewActions: document.getElementById('previewActions'),
      previewTitle: document.getElementById('previewTitle'),
      modalLayer: document.getElementById('modalLayer'),
      modalPanel: document.getElementById('modalPanel'),
      modalTitle: document.getElementById('modalTitle'),
      modalCloseBtn: document.getElementById('modalCloseBtn'),
      modalBody: document.getElementById('modalBody'),
      modalFoot: document.getElementById('modalFoot'),
      toast: document.getElementById('toast'),
      loadingOverlay: document.getElementById('loadingOverlay'),
      loadingText: document.getElementById('loadingText'),
      docxInput: document.getElementById('docxInput'),
      backupInput: document.getElementById('backupInput')
    };
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
    if (window.location.protocol !== 'http:' && window.location.protocol !== 'https:') return;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(function (error) {
        console.warn('Service Worker 注册失败（不影响在线刷题）：', error);
      });
    });
  }

  function syncViewportWithKeyboard() {
    const viewport = window.visualViewport;
    if (!viewport) return;

    function apply() {
      if (viewportSyncQueued) return;
      viewportSyncQueued = true;
      requestAnimationFrame(function () {
        viewportSyncQueued = false;
        const isPhoneWidth = window.matchMedia('(max-width: 699px)').matches;
        const zoomed = Math.abs(viewport.scale - 1) > 0.02;
        const keyboardOpen = isPhoneWidth && !zoomed && viewport.height < (window.innerHeight - 120);
        if (keyboardOpen) {
          // iOS Safari 弹出键盘时布局视口可能不变；把应用缩到可视区域，避免底部操作栏被键盘挡住。
          dom.app.style.height = viewport.height + 'px';
          dom.app.style.transform = 'translateY(' + viewport.offsetTop + 'px)';
        } else {
          dom.app.style.height = '';
          dom.app.style.transform = '';
        }
      });
    }

    viewport.addEventListener('resize', apply);
    viewport.addEventListener('scroll', apply);
    window.addEventListener('orientationchange', function () { setTimeout(apply, 250); });
    apply();
  }

  function init() {
    cacheDom();
    if (!Parser || !Store || !Importer) {
      document.body.innerHTML = '<div style="padding:24px;font-family:sans-serif">页面资源加载失败，请刷新重试。</div>';
      return;
    }

    const loaded = Store.loadState();
    state = loaded.state;
    storageAvailable = Store.isAvailable();

    document.addEventListener('click', handleClick);
    document.addEventListener('change', handleChange);
    document.addEventListener('input', handleInput);
    document.addEventListener('keydown', handleKeydown);

    renderHome();
    activateScreen('home');
    syncViewportWithKeyboard();
    registerServiceWorker();

    dom.app.dataset.ready = 'true';
    if (loaded.error) {
      showToast(loaded.error, { type: 'error', duration: 4200 });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
