/*
 * 本地存储层。
 * 全部数据保存在当前浏览器、当前来源（协议 + 域名 + 端口）的 localStorage 中；
 * 不依赖 IndexedDB，也不发送任何网络请求。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.QuizStore = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var STORAGE_KEY = 'quizlocal.state.v1';
  var APP_ID = 'shuati-local';
  var VERSION = 1;
  var TYPES = ['单选题', '多选题', '填空题', '判断题', '简答题'];
  var TYPE_SET = new Set(TYPES);
  var CHOICE_TYPES = new Set(['单选题', '多选题']);

  function emptyState() {
    return {
      version: VERSION,
      banks: [],
      currentBankId: null,
      progress: {},
      wrong: {},
      settings: {
        shuffle: false,
        autoNext: false
      }
    };
  }

  function isPlainObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  function toText(value) {
    return value == null ? '' : String(value);
  }

  function normalizeOptions(options) {
    if (!Array.isArray(options)) return [];
    var normalized = [];
    options.forEach(function (option) {
      if (!isPlainObject(option)) return;
      var key = toText(option.key).trim();
      var text = toText(option.text).trim();
      if (!key || !text) return;
      normalized.push({ key: key, text: text });
    });
    return normalized;
  }

  function normalizeJudgeOptions() {
    return [
      { key: '正确', text: '正确' },
      { key: '错误', text: '错误' }
    ];
  }

  function normalizeQuestion(question) {
    if (!isPlainObject(question)) return null;
    if (!TYPE_SET.has(question.type)) return null;
    var text = toText(question.question).trim();
    var answer = toText(question.answer).trim();
    if (!text) return null;

    var options;
    if (question.type === '判断题') {
      options = normalizeJudgeOptions();
    } else if (CHOICE_TYPES.has(question.type)) {
      options = normalizeOptions(question.options);
      if (options.length < 2) return null;
    } else {
      options = [];
    }

    var id = toText(question.id).trim();
    if (!id) return null;

    return {
      id: id,
      type: question.type,
      question: text,
      options: options,
      answer: answer,
      source: toText(question.source)
    };
  }

  function normalizePending(item) {
    if (!isPlainObject(item)) return null;
    var raw = toText(item.raw).trim();
    var text = toText(item.question).trim();
    if (!raw && !text) return null;
    return {
      id: toText(item.id).trim() || ('p_recovered_' + Math.random().toString(36).slice(2)),
      type: '待校对',
      question: text || raw,
      options: normalizeOptions(item.options),
      answer: toText(item.answer).trim(),
      raw: raw || text,
      guessType: TYPE_SET.has(item.guessType) ? item.guessType : '简答题',
      reason: toText(item.reason) || '无法确定题型',
      source: toText(item.source)
    };
  }

  function uniqueId(base, used) {
    var id = base;
    var n = 2;
    while (used.has(id)) {
      id = base + '_' + n;
      n += 1;
    }
    used.add(id);
    return id;
  }

  function normalizeBank(bank, index, usedBankIds) {
    if (!isPlainObject(bank)) return null;
    var baseId = toText(bank.id).trim() || ('bank_recovered_' + index);
    var id = uniqueId(baseId, usedBankIds);
    var createdAt = Number(bank.createdAt);
    if (!Number.isFinite(createdAt)) createdAt = Date.now();

    var usedQuestionIds = new Set();
    var questions = [];
    (Array.isArray(bank.questions) ? bank.questions : []).forEach(function (question) {
      var normalized = normalizeQuestion(question);
      if (!normalized) return;
      normalized.id = uniqueId(normalized.id, usedQuestionIds);
      questions.push(normalized);
    });

    var pending = [];
    (Array.isArray(bank.pending) ? bank.pending : []).forEach(function (item) {
      var normalized = normalizePending(item);
      if (!normalized) return;
      normalized.id = uniqueId(normalized.id, usedQuestionIds);
      pending.push(normalized);
    });

    return {
      id: id,
      name: toText(bank.name).trim() || '未命名题库',
      createdAt: createdAt,
      sourceFile: toText(bank.sourceFile),
      importedAt: Number.isFinite(Number(bank.importedAt)) ? Number(bank.importedAt) : createdAt,
      questions: questions,
      pending: pending
    };
  }

  function normalizeState(input) {
    var source = isPlainObject(input) ? input : {};
    var usedBankIds = new Set();
    var banks = [];
    (Array.isArray(source.banks) ? source.banks : []).forEach(function (bank, index) {
      var normalized = normalizeBank(bank, index, usedBankIds);
      if (normalized) banks.push(normalized);
    });

    var validBankIds = new Set(banks.map(function (bank) { return bank.id; }));
    var questionsByBank = {};
    banks.forEach(function (bank) {
      questionsByBank[bank.id] = new Set(bank.questions.map(function (question) { return question.id; }));
    });

    var progress = {};
    var wrong = {};

    if (isPlainObject(source.progress)) {
      Object.keys(source.progress).forEach(function (bankId) {
        if (!validBankIds.has(bankId)) return;
        var bankProgress = source.progress[bankId];
        if (!isPlainObject(bankProgress)) return;
        var cleaned = {};
        Object.keys(bankProgress).forEach(function (questionId) {
          if (!questionsByBank[bankId].has(questionId)) return;
          var entry = bankProgress[questionId];
          if (!isPlainObject(entry) || typeof entry.correct !== 'boolean') return;
          cleaned[questionId] = {
            correct: entry.correct,
            selected: Array.isArray(entry.selected) ? entry.selected.map(toText).filter(Boolean) : [],
            at: Number.isFinite(Number(entry.at)) ? Number(entry.at) : Date.now()
          };
        });
        if (Object.keys(cleaned).length) progress[bankId] = cleaned;
      });
    }

    if (isPlainObject(source.wrong)) {
      Object.keys(source.wrong).forEach(function (bankId) {
        if (!validBankIds.has(bankId)) return;
        var bankWrong = source.wrong[bankId];
        if (!isPlainObject(bankWrong)) return;
        var cleaned = {};
        Object.keys(bankWrong).forEach(function (questionId) {
          if (!questionsByBank[bankId].has(questionId)) return;
          var entry = bankWrong[questionId];
          cleaned[questionId] = {
            at: entry && Number.isFinite(Number(entry.at)) ? Number(entry.at) : Date.now()
          };
        });
        if (Object.keys(cleaned).length) wrong[bankId] = cleaned;
      });
    }

    var currentBankId = toText(source.currentBankId);
    if (!validBankIds.has(currentBankId)) {
      currentBankId = banks.length ? banks[0].id : null;
    }

    var settings = isPlainObject(source.settings) ? source.settings : {};
    return {
      version: VERSION,
      banks: banks,
      currentBankId: currentBankId,
      progress: progress,
      wrong: wrong,
      settings: {
        shuffle: settings.shuffle === true,
        autoNext: settings.autoNext === true
      }
    };
  }

  function isAvailable() {
    try {
      if (typeof localStorage === 'undefined') return false;
      var testKey = 'quizlocal.__test__';
      localStorage.setItem(testKey, '1');
      localStorage.removeItem(testKey);
      return true;
    } catch (error) {
      return false;
    }
  }

  function loadState() {
    try {
      if (typeof localStorage === 'undefined') {
        return { state: emptyState(), error: '当前浏览器不支持本地存储，本次数据无法保存。' };
      }
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { state: emptyState(), error: null };
      var parsed = JSON.parse(raw);
      if (!isPlainObject(parsed) || !Array.isArray(parsed.banks)) {
        return { state: emptyState(), error: '本地题库数据格式异常，已按空数据启动。' };
      }
      return { state: normalizeState(parsed), error: null };
    } catch (error) {
      return { state: emptyState(), error: '读取本地题库失败，已按空数据启动。原始数据仍保留在浏览器中。' };
    }
  }

  function saveState(state) {
    try {
      if (typeof localStorage === 'undefined') {
        return { ok: false, error: '当前浏览器不支持本地存储。' };
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: error && error.name === 'QuotaExceededError'
          ? '浏览器本地存储空间不足。'
          : '写入浏览器本地存储失败。'
      };
    }
  }

  function exportState(state) {
    return {
      app: APP_ID,
      version: VERSION,
      exportedAt: Date.now(),
      data: JSON.parse(JSON.stringify(state))
    };
  }

  function summarizeState(state) {
    var summary = {
      banks: state.banks.length,
      questions: 0,
      answered: 0,
      wrong: 0,
      pending: 0
    };
    state.banks.forEach(function (bank) {
      summary.questions += bank.questions.length;
      summary.pending += bank.pending.length;
      var bankProgress = state.progress[bank.id] || {};
      var bankWrong = state.wrong[bank.id] || {};
      summary.answered += bank.questions.filter(function (question) {
        return Object.prototype.hasOwnProperty.call(bankProgress, question.id);
      }).length;
      summary.wrong += bank.questions.filter(function (question) {
        return Object.prototype.hasOwnProperty.call(bankWrong, question.id);
      }).length;
    });
    return summary;
  }

  function parseBackupText(text) {
    var parsed;
    try {
      parsed = JSON.parse(text);
    } catch (error) {
      throw new Error('备份文件不是有效的 JSON。');
    }

    if (!isPlainObject(parsed)) throw new Error('备份文件结构不正确。');
    if (parsed.app && parsed.app !== APP_ID) throw new Error('这不是本应用导出的备份文件。');

    var source = isPlainObject(parsed.data) ? parsed.data : parsed;
    if (!Array.isArray(source.banks)) throw new Error('备份文件中缺少题库列表。');
    if (parsed.version && Number(parsed.version) > VERSION) {
      throw new Error('备份文件来自更新版本的应用，当前版本无法读取。');
    }

    var state = normalizeState(source);
    return {
      state: state,
      summary: summarizeState(state)
    };
  }

  var api = {
    STORAGE_KEY: STORAGE_KEY,
    APP_ID: APP_ID,
    VERSION: VERSION,
    TYPES: TYPES,
    emptyState: emptyState,
    normalizeState: normalizeState,
    isAvailable: isAvailable,
    loadState: loadState,
    saveState: saveState,
    exportState: exportState,
    parseBackupText: parseBackupText,
    summarizeState: summarizeState
  };

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  return api;
});
