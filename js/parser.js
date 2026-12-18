/*
 * Word 题库解析器（纯函数，不依赖 DOM，可在浏览器和 Node 中运行）。
 *
 * 设计目标：
 * 1. 尽量识别常见题型和多种答案写法；
 * 2. 对无法确认的内容不丢弃，统一进入 pending（待校对）；
 * 3. 题目 ID 由内容哈希生成，同一份文档重复导入时进度可以沿用。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.QuizParser = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var TYPES = ['单选题', '多选题', '填空题', '判断题', '简答题'];
  var TYPE_SET = new Set(TYPES);
  var CHOICE_TYPES = new Set(['单选题', '多选题']);
  var JUDGE_OPTIONS = [
    { key: '正确', text: '正确' },
    { key: '错误', text: '错误' }
  ];

  // 题型标题的常见别名；"实操题"归入简答题，答案继续按简答题规则合并续行。
  var TYPE_ALIASES = {
    '单选题': '单选题',
    '单项选择题': '单选题',
    '单项选择': '单选题',
    '单选': '单选题',
    '多选题': '多选题',
    '多项选择题': '多选题',
    '多项选择': '多选题',
    '多选': '多选题',
    '填空题': '填空题',
    '填空': '填空题',
    '判断题': '判断题',
    '是非题': '判断题',
    '判断': '判断题',
    '正误题': '判断题',
    '简答题': '简答题',
    '问答题': '简答题',
    '实操题': '简答题',
    '案例题': '简答题',
    '案例分析题': '简答题'
  };

  var OPTION_RE = /^\s*(?:[（(]\s*([A-Ha-h])\s*[)）]|([A-Ha-h])\s*[.．、)）:：])\s*(.*)$/;
  var ANSWER_RE = /^(?:【\s*)?(?:(正确|参考|标准)\s*)?(答案|答)\s*(?:】\s*)?[：:]\s*(.*)$/;
  var CASE_RE = /^案例\s*[：:]/;

  function normalizeLine(value) {
    return String(value == null ? '' : value)
      .replace(/\u00a0/g, ' ')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/\t/g, ' ')
      .replace(/\r\n?/g, '\n')
      .trim();
  }

  function normalizeText(value) {
    return String(value == null ? '' : value).replace(/\r\n?/g, '\n').trim();
  }

  /**
   * 识别 "单选题" / "一、单选题" / "（二）多项选择题（共10题）" / "实操题" 等标题。
   * 只有整行基本等于题型标题时才成立，避免把 "单选题是什么" 误判为标题。
   */
  function detectTypeHeading(text) {
    var s = normalizeLine(text).replace(/\s+/g, '');
    if (!s) return null;

    s = s.replace(/^[（(]?[一二三四五六七八九十百]+[）)]?[、.．:：]?/, '');
    s = s.replace(/^第[一二三四五六七八九十百\d]+(?:部分|大题|章|节|题)?[、.．:：]?/, '');
    s = s.replace(/^[（(]?\d+[）)]?[、.．:：]?/, '');
    s = s.replace(/[（(][^（）()]*[）)]$/, '');
    s = s.replace(/[：:]+$/, '');

    return TYPE_ALIASES[s] || null;
  }

  function parseOptionLine(line) {
    var m = OPTION_RE.exec(normalizeLine(line));
    if (!m) return null;
    return {
      key: (m[1] || m[2]).toUpperCase(),
      text: (m[3] || '').trim()
    };
  }

  function parseAnswerLine(line) {
    var m = ANSWER_RE.exec(normalizeLine(line));
    if (!m) return null;
    return {
      prefix: m[1] || '',
      word: m[2],
      text: (m[3] || '').trim()
    };
  }

  /**
   * 把 "A" / "A,B" / "A, B, C." / "A、B、C" / "ABC" 解析成选项字母数组。
   * 不是纯选项字母时返回 null，宁可不猜也不误判。
   */
  function parseChoiceAnswer(raw) {
    var s = String(raw == null ? '' : raw).trim().toUpperCase();
    if (!s) return null;
    s = s.replace(/[和及与]/g, ',');
    s = s.replace(/[。.；;，,、\s]+$/g, '');
    if (!/^[A-H](?:[\s,，、;；.。\/|]*[A-H])*$/.test(s)) return null;

    var keys = [];
    for (var i = 0; i < s.length; i += 1) {
      if (/[A-H]/.test(s[i]) && keys.indexOf(s[i]) === -1) keys.push(s[i]);
    }
    return keys.length ? keys : null;
  }

  /**
   * 判断题答案归一化：正确/错误、对/错、T/F、√/× 等。
   */
  function parseJudgeAnswer(raw) {
    var s = String(raw == null ? '' : raw).trim();
    if (!s) return null;
    s = s.replace(/\s+/g, '').replace(/[。.，,；;!！]+$/g, '');
    s = s.replace(/[（(][^（）()]*[）)]/g, '');
    var upper = s.toUpperCase();
    var truthy = ['正确', '对', '是', 'T', 'TRUE', '√', '✓', '✔', 'Y', 'YES'];
    var falsy = ['错误', '错', '否', 'F', 'FALSE', '×', '✗', '✘', 'X', 'N', 'NO', '不对', '不正确'];
    if (truthy.indexOf(upper) !== -1) return '正确';
    if (falsy.indexOf(upper) !== -1) return '错误';
    return null;
  }

  /**
   * 去掉题干前的题号，如 "1." / "1、" / "1)" / "（1）" / "第3题"。
   * 注意 "1.5G" 这类以小数开头的题干不会被误切。
   */
  function cleanStem(text) {
    var s = normalizeText(text);
    s = s.replace(/^第\s*\d+\s*题\s*[.、．:：)）]?\s*/, '');
    s = s.replace(/^[（(]\s*\d+\s*[)）]\s*/, '');
    s = s.replace(/^\d+\s*[.、．)）]\s*(?!\d)\s*/, '');
    return s.trim();
  }

  function hasBlank(text) {
    return /_{2,}|＿{2,}/.test(text);
  }

  function headlessJudgeOptions() {
    return JUDGE_OPTIONS.map(function (option) {
      return { key: option.key, text: option.text };
    });
  }

  function getCorrectKeys(question) {
    if (!question) return [];
    if (CHOICE_TYPES.has(question.type)) {
      return parseChoiceAnswer(question.answer) || [];
    }
    if (question.type === '判断题') {
      var verdict = parseJudgeAnswer(question.answer);
      return verdict ? [verdict] : [];
    }
    return [];
  }

  function hashString(str) {
    var h1 = 0x811c9dc5;
    var h2 = 0x9e3779b9;
    for (var i = 0; i < str.length; i += 1) {
      var code = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ code, 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ code, 0x85ebca6b) >>> 0;
    }
    return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
  }

  function questionFingerprint(question) {
    var optionText = (question.options || []).map(function (option) {
      return option.key + '\u001f' + option.text;
    }).join('\u001e');
    return question.type + '\u001d' + question.question + '\u001d' + optionText + '\u001d' + question.answer;
  }

  function makeQuestionId(question) {
    return 'q_' + hashString(questionFingerprint(question)).slice(0, 14);
  }

  function uniqueId(base, usedIds) {
    var id = base;
    var n = 2;
    while (usedIds.has(id)) {
      id = base + '_' + n;
      n += 1;
    }
    usedIds.add(id);
    return id;
  }

  function expandBlocks(blocks) {
    var lines = [];
    (blocks || []).forEach(function (block) {
      var text = typeof block === 'string' ? block : (block && block.text) || '';
      var heading = !!(block && typeof block === 'object' && block.heading);
      String(text).replace(/\r\n?/g, '\n').split('\n').forEach(function (part) {
        lines.push({ text: normalizeLine(part), heading: heading });
      });
    });
    return lines;
  }

  /**
   * 核心解析函数。
   * @param {Array<string|{text:string, heading?:boolean}>} blocks
   * @param {{source?: string}} options
   * @returns {{questions: Array, pending: Array, stats: Object, warnings: Array<string>}}
   */
  function parseBlocks(blocks, options) {
    var source = options && options.source ? String(options.source) : '';
    var lines = expandBlocks(blocks);

    var questions = [];
    var pending = [];
    var usedIds = new Set();
    var typeHeadingCount = 0;
    var sectionType = null;
    var current = null;

    function addQuestion(fields) {
      var question = {
        id: uniqueId(makeQuestionId(fields), usedIds),
        type: fields.type,
        question: fields.question,
        options: fields.options || [],
        answer: fields.answer,
        source: source
      };
      questions.push(question);
      return question;
    }

    function addPending(fields) {
      var raw = normalizeText(fields.raw);
      if (!raw) return;
      var base = 'p_' + hashString('p\u001d' + raw + '\u001d' + (fields.reason || '')).slice(0, 14);
      pending.push({
        id: uniqueId(base, usedIds),
        type: '待校对',
        question: normalizeText(fields.question || raw),
        options: (fields.options || []).map(function (option) {
          return { key: option.key, text: option.text };
        }),
        answer: normalizeText(fields.answer || ''),
        raw: raw,
        guessType: fields.guessType || '简答题',
        reason: fields.reason || '无法确定题型',
        source: source
      });
    }

    function startCandidate(line, isCase) {
      current = {
        stemLines: [line],
        options: [],
        answerLines: [],
        answerStarted: false,
        answerWord: '',
        forcedType: isCase ? '简答题' : null,
        rawLines: [line],
        separator: false
      };
    }

    function finalizeCurrent() {
      if (!current) return;
      var c = current;
      current = null;

      var raw = c.rawLines.join('\n').trim();
      if (!raw) return;

      var stemText = c.stemLines.join('\n').trim();
      var stem = cleanStem(stemText);
      var answer = c.answerLines.join('\n').trim();
      var parsedOptions = c.options.map(function (option) {
        return { key: option.key, text: normalizeText(option.text) };
      }).filter(function (option) {
        return option.text !== '';
      });

      var type = c.forcedType || sectionType;
      var typeWasInferred = false;

      if (!type) {
        typeWasInferred = true;
        if (parsedOptions.length) {
          var guessedKeys = parseChoiceAnswer(answer);
          type = guessedKeys && guessedKeys.length > 1 ? '多选题' : '单选题';
        } else if (hasBlank(stem)) {
          type = '填空题';
        } else {
          type = '简答题';
        }
      }

      if (CHOICE_TYPES.has(type)) {
        var keys = parseChoiceAnswer(answer);
        var optionKeys = parsedOptions.map(function (option) { return option.key; });
        var problem = '';
        if (!stem) problem = '缺少题干';
        else if (parsedOptions.length < 2) problem = '选择题缺少选项';
        else if (new Set(optionKeys).size !== optionKeys.length) problem = '选项字母重复';
        else if (!answer) problem = '没有识别到答案';
        else if (!keys) problem = '答案无法识别为选项字母';
        else if (keys.some(function (key) { return optionKeys.indexOf(key) === -1; })) problem = '答案包含不存在的选项';
        else if (type === '单选题' && keys.length !== 1) problem = '单选题答案包含多个选项';

        if (!problem) {
          addQuestion({
            type: type,
            question: stem,
            options: parsedOptions,
            answer: answer
          });
        } else {
          addPending({
            raw: raw,
            question: stem || stemText || raw,
            options: parsedOptions,
            answer: answer,
            guessType: type,
            reason: problem
          });
        }
        return;
      }

      if (type === '判断题') {
        var verdict = parseJudgeAnswer(answer);
        var judgeProblem = '';
        if (!stem) judgeProblem = '缺少题干';
        else if (!answer) judgeProblem = '没有识别到答案';
        else if (!verdict) judgeProblem = '判断题答案无法识别';

        if (!judgeProblem) {
          addQuestion({
            type: '判断题',
            question: stem,
            options: headlessJudgeOptions(),
            answer: answer
          });
        } else {
          addPending({
            raw: raw,
            question: stem || stemText || raw,
            options: [],
            answer: answer,
            guessType: '判断题',
            reason: judgeProblem
          });
        }
        return;
      }

      // 填空题 / 简答题：没有选项，答案允许跨行（尤其是简答题和 SQL 续行）。
      var subjectiveProblem = '';
      if (!stem) subjectiveProblem = '缺少题干';
      else if (!answer) subjectiveProblem = parsedOptions.length ? '没有识别到答案' : '未识别到答案或选项';

      if (!subjectiveProblem) {
        addQuestion({
          type: type,
          question: stem,
          options: [],
          answer: answer
        });
      } else {
        addPending({
          raw: raw,
          question: stem || stemText || raw,
          options: parsedOptions,
          answer: answer,
          guessType: type,
          reason: subjectiveProblem,
          note: typeWasInferred ? '未标注题型，按内容猜测为简答题' : ''
        });
      }
    }

    for (var i = 0; i < lines.length; i += 1) {
      var line = lines[i].text;

      // 空行：主观题答案通常以空行结束；其他未完成题目延迟到下一行再判断，
      // 从而兼容“题干 / 空行 / 选项”这类排版。
      if (!line) {
        if (current) {
          current.rawLines.push('');
          if (current.answerStarted) {
            finalizeCurrent();
          } else {
            current.separator = true;
          }
        }
        continue;
      }

      // 题型标题优先于一切，先结束当前题目。
      var headingType = detectTypeHeading(line);
      if (headingType) {
        finalizeCurrent();
        sectionType = headingType;
        typeHeadingCount += 1;
        continue;
      }

      // "案例：..." 在简答/实操部分即使没有空行也视为新题；
      // 放在答案续行判断之前，避免把下一个案例并入上一题答案。
      if (CASE_RE.test(line)) {
        if (current) finalizeCurrent();
        startCandidate(line, true);
        continue;
      }

      // 简答题答案开始后，后续所有非空行都并入答案，直到空行、题型标题或下一个“案例：”。
      // 这保证了 SQL / 代码续行不会被误识别成新题；选项样式的行也不会被当作选项。
      if (current && current.answerStarted) {
        current.answerLines.push(line);
        current.rawLines.push(line);
        continue;
      }

      // 选项行只在未标注题型或选择题部分生效；其他题型的整行文本按题干/答案处理。
      var option = null;
      if (!sectionType || CHOICE_TYPES.has(sectionType)) {
        option = parseOptionLine(line);
      }

      if (option) {
        if (current && current.separator) current.separator = false;
        if (!current) {
          current = {
            stemLines: [],
            options: [],
            answerLines: [],
            answerStarted: false,
            answerWord: '',
            forcedType: sectionType || null,
            rawLines: [],
            separator: false
          };
        }
        current.options.push(option);
        current.rawLines.push(line);
        continue;
      }

      var answerLine = parseAnswerLine(line);
      if (answerLine) {
        if (!current) {
          addPending({
            raw: line,
            question: line,
            options: [],
            answer: '',
            guessType: sectionType || '简答题',
            reason: '答案前缺少对应题目'
          });
          continue;
        }

        current.separator = false;
        current.answerStarted = true;
        current.answerWord = answerLine.word;
        current.rawLines.push(line);
        if (answerLine.text) current.answerLines.push(answerLine.text);

        var resolvedType = sectionType || current.forcedType;
        var keepOpen = false;

        if (!resolvedType) {
          if (current.options.length) {
            // 未标注题型的选择题：由答案字母个数推断单选/多选，交给 finalize 处理。
            keepOpen = false;
          } else {
            var stemDraft = cleanStem(current.stemLines.join('\n'));
            if (answerLine.text && answerLine.word === '答案' && !hasBlank(stemDraft) && parseJudgeAnswer(answerLine.text)) {
              current.forcedType = '判断题';
              keepOpen = false;
            } else if (answerLine.text && hasBlank(stemDraft)) {
              current.forcedType = '填空题';
              keepOpen = false;
            } else {
              current.forcedType = '简答题';
              keepOpen = true;
            }
          }
        } else if (resolvedType === '简答题') {
          keepOpen = true;
        }

        if (!keepOpen) finalizeCurrent();
        continue;
      }

      // 普通文本行。
      if (!current) {
        startCandidate(line, false);
        continue;
      }

      if (current.separator) {
        // 空行后出现新的普通段落：上一段视为未完成/非题目内容，保留待校对。
        finalizeCurrent();
        startCandidate(line, false);
        continue;
      }

      if (current.options.length > 0 && (!sectionType || CHOICE_TYPES.has(sectionType))) {
        // 选项文字换行：归并到最后一个选项。
        var lastOption = current.options[current.options.length - 1];
        lastOption.text += '\n' + line;
        current.rawLines.push(line);
        continue;
      }

      current.stemLines.push(line);
      current.rawLines.push(line);
    }

    finalizeCurrent();

    var counts = {};
    TYPES.forEach(function (type) { counts[type] = 0; });
    questions.forEach(function (question) { counts[question.type] += 1; });

    var warnings = [];
    if (typeHeadingCount === 0 && questions.length > 0) {
      warnings.push('未检测到“单选题”等题型标题，已根据选项和答案自动推断题型，请抽查确认。');
    }
    if (!questions.length && !pending.length) {
      warnings.push('没有识别到任何题目或待校对内容。请确认文件不是扫描图片、空文档或加密文档。');
    }
    if (pending.length && questions.length === 0) {
      warnings.push('没有识别出完整题目，但原文已保留在“待校对”中，可手动编辑后加入题库。');
    } else if (pending.length > questions.length && pending.length > 2) {
      warnings.push('有较多内容无法确定题型，导入后请到“待校对”逐条核对。');
    }

    return {
      questions: questions,
      pending: pending,
      stats: {
        total: questions.length,
        pending: pending.length,
        counts: counts
      },
      warnings: warnings
    };
  }

  function parseText(text, options) {
    return parseBlocks(String(text == null ? '' : text).split(/\r\n?|\n/), options);
  }

  /**
   * 把“待校对”编辑器里的字段转换为标准题目。
   * 选择题答案只接受选项字母；判断题写正确/错误（或对/错、T/F、√/×）。
   */
  function buildQuestionFromFields(fields) {
    var type = fields && fields.type;
    if (!TYPE_SET.has(type)) return { ok: false, error: '请选择题型。' };

    var question = normalizeText(fields.question);
    if (!question) return { ok: false, error: '题干不能为空。' };

    var answer = normalizeText(fields.answer);
    var options = [];

    if (CHOICE_TYPES.has(type)) {
      var optionLines = String(fields.optionsText == null ? '' : fields.optionsText)
        .replace(/\r\n?/g, '\n')
        .split('\n')
        .map(function (line) { return line.trim(); })
        .filter(Boolean);

      for (var i = 0; i < optionLines.length; i += 1) {
        var parsed = parseOptionLine(optionLines[i]);
        if (!parsed) {
          return { ok: false, error: '选项格式有误。请每行填写一个选项，例如“A. 选项内容”。' };
        }
        if (!parsed.text) {
          return { ok: false, error: '选项内容不能为空。' };
        }
        options.push(parsed);
      }

      if (options.length < 2) return { ok: false, error: '选择题至少需要两个选项。' };
      var optionKeys = options.map(function (option) { return option.key; });
      if (new Set(optionKeys).size !== optionKeys.length) {
        return { ok: false, error: '选项字母不能重复。' };
      }

      var correctKeys = parseChoiceAnswer(answer);
      if (!correctKeys) {
        return { ok: false, error: '选择题答案需填写选项字母，例如“A”或“A, B, C”。' };
      }
      if (correctKeys.some(function (key) { return optionKeys.indexOf(key) === -1; })) {
        return { ok: false, error: '答案中包含不存在的选项字母。' };
      }
      if (type === '单选题' && correctKeys.length !== 1) {
        return { ok: false, error: '单选题只能有一个正确选项。' };
      }
    } else if (type === '判断题') {
      if (!answer) return { ok: false, error: '请填写判断题答案（正确 / 错误）。' };
      if (!parseJudgeAnswer(answer)) {
        return { ok: false, error: '判断题答案需为正确/错误、对/错、T/F 或 √/×。' };
      }
      options = headlessJudgeOptions();
    } else {
      if (!answer) return { ok: false, error: '参考答案不能为空。' };
    }

    var questionObject = {
      type: type,
      question: question,
      options: options,
      answer: answer,
      source: (fields && fields.source) || ''
    };
    questionObject.id = (fields && fields.id) || makeQuestionId(questionObject);

    return { ok: true, question: questionObject };
  }

  return {
    TYPES: TYPES,
    TYPE_SET: TYPE_SET,
    CHOICE_TYPES: CHOICE_TYPES,
    detectTypeHeading: detectTypeHeading,
    parseOptionLine: parseOptionLine,
    parseAnswerLine: parseAnswerLine,
    parseChoiceAnswer: parseChoiceAnswer,
    parseJudgeAnswer: parseJudgeAnswer,
    cleanStem: cleanStem,
    hasBlank: hasBlank,
    getCorrectKeys: getCorrectKeys,
    hashString: hashString,
    makeQuestionId: makeQuestionId,
    parseBlocks: parseBlocks,
    parseText: parseText,
    buildQuestionFromFields: buildQuestionFromFields
  };
});
