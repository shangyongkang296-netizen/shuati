const test = require('node:test');
const assert = require('node:assert/strict');

const Parser = require('../js/parser.js');

function parse(text) {
  return Parser.parseText(text, { source: '单元测试.docx' });
}

function typesOf(result) {
  return result.questions.map((question) => question.type);
}

test('识别题型标题：带序号、全角括号、说明文字和实操题别名', () => {
  assert.equal(Parser.detectTypeHeading('一、单选题'), '单选题');
  assert.equal(Parser.detectTypeHeading('（二）多项选择题（共10题）'), '多选题');
  assert.equal(Parser.detectTypeHeading('第3部分 判断题'), '判断题');
  assert.equal(Parser.detectTypeHeading('实操题'), '简答题');
  assert.equal(Parser.detectTypeHeading('单选题是什么题型？'), null);
  assert.equal(Parser.detectTypeHeading('单选题'), '单选题');
});

test('兼容 A. / A、 / A) / A． / （A） 等选项写法', () => {
  const result = parse([
    '单选题',
    '第一题',
    'A. 选项一',
    'B、选项二',
    'C) 选项三',
    'D．选项四',
    '答案：C',
    '第二题',
    '（A）选项甲',
    '（B）选项乙',
    '答案：B'
  ].join('\n'));

  assert.equal(result.stats.total, 2);
  assert.equal(result.stats.pending, 0);
  assert.deepEqual(result.questions[0].options.map((option) => option.key), ['A', 'B', 'C', 'D']);
  assert.equal(result.questions[0].options[3].text, '选项四');
  assert.equal(result.questions[0].answer, 'C');
  assert.equal(result.questions[1].options[0].key, 'A');
});

test('单选题支持答案前缀 答案 / 正确答案 / 答', () => {
  const result = parse([
    '单选题',
    '题目一',
    'A. 甲',
    'B. 乙',
    '答案：B',
    '题目二',
    'A. 甲',
    'B. 乙',
    '正确答案：A',
    '题目三',
    'A. 甲',
    'B. 乙',
    '答：A'
  ].join('\n'));

  assert.equal(result.stats.total, 3);
  assert.deepEqual(result.questions.map((question) => question.answer), ['B', 'A', 'A']);
});

test('多选题兼容逗号、顿号、中文顿号、无分隔和结尾标点', () => {
  const answers = ['A, B, C.', 'A,B.', 'A、B、C', 'ABC', 'A，B，C。'];
  assert.deepEqual(Parser.parseChoiceAnswer('A, B, C.'), ['A', 'B', 'C']);
  assert.deepEqual(Parser.parseChoiceAnswer('A、B、C'), ['A', 'B', 'C']);
  assert.deepEqual(Parser.parseChoiceAnswer('A，B，C。'), ['A', 'B', 'C']);
  assert.deepEqual(Parser.parseChoiceAnswer('ABC'), ['A', 'B', 'C']);
  assert.deepEqual(Parser.parseChoiceAnswer('D'), ['D']);
  assert.equal(Parser.parseChoiceAnswer('A. 选项内容'), null);
  assert.equal(Parser.parseChoiceAnswer(''), null);

  const lines = ['多选题'];
  answers.forEach((answer, index) => {
    lines.push(
      `多选题${index + 1}`,
      'A. 甲',
      'B. 乙',
      'C. 丙',
      `答案：${answer}`
    );
  });
  const result = parse(lines.join('\n'));
  assert.equal(result.stats.total, 5);
  assert.equal(result.stats.pending, 0);
  assert.deepEqual(result.questions[0].answer, 'A, B, C.');
  assert.deepEqual(Parser.getCorrectKeys(result.questions[3]), ['A', 'B', 'C']);
});

test('判断题兼容 正确/错误、对/错、T/F、√/× 与不同前缀', () => {
  const cases = [
    ['正确', '正确'],
    ['错误', '错误'],
    ['对', '正确'],
    ['错', '错误'],
    ['T', '正确'],
    ['F', '错误'],
    ['√', '正确'],
    ['×', '错误'],
    ['✓', '正确'],
    ['✗', '错误'],
    ['正确（√）', '正确'],
    ['错误（×）', '错误']
  ];
  cases.forEach(([raw, expected]) => {
    assert.equal(Parser.parseJudgeAnswer(raw), expected, raw);
  });
  assert.equal(Parser.parseJudgeAnswer('不太确定'), null);

  const result = parse([
    '判断题',
    '1.第一题。',
    '正确答案：错误',
    '2.第二题。',
    '答案：√',
    '3.第三题。',
    '正确答案：T',
    '4.第四题。',
    '答：对'
  ].join('\n'));
  assert.equal(result.stats.total, 4);
  assert.equal(result.stats.pending, 0);
  assert.equal(result.questions[0].question, '第一题。');
  assert.deepEqual(result.questions[0].options.map((option) => option.key), ['正确', '错误']);
  assert.equal(result.questions[0].answer, '错误');
  assert.deepEqual(Parser.getCorrectKeys(result.questions[2]), ['正确']);
});

test('填空题连续排列且没有空行时仍能逐题切分', () => {
  const result = parse([
    '填空题',
    'Spring Boot 的 ____ 可以定义 REST 接口。',
    '答案：@RestController',
    '40. Spring MVC 的 _______ 用于传递数据。',
    '答案：Model',
    '在 MyBatis 中使用 _________ 处理参数。',
    '答案：#{param}'
  ].join('\n'));

  assert.equal(result.stats.total, 3);
  assert.equal(result.stats.pending, 0);
  assert.equal(result.questions[0].answer, '@RestController');
  assert.equal(result.questions[1].question, 'Spring MVC 的 _______ 用于传递数据。');
  assert.equal(result.questions[2].answer, '#{param}');
});

test('简答题答案支持多行；空行结束一题', () => {
  const result = parse([
    '简答题',
    '什么是 Spring Boot？',
    '答：Spring Boot 是一个 Java 框架。',
    '它的特点包括自动配置。',
    '',
    '解释 IoC。',
    '答案：控制反转。',
    '依赖注入是它的实现方式。'
  ].join('\n'));

  assert.equal(result.stats.total, 2);
  assert.equal(result.questions[0].answer, 'Spring Boot 是一个 Java 框架。\n它的特点包括自动配置。');
  assert.equal(result.questions[1].answer, '控制反转。\n依赖注入是它的实现方式。');
});

test('实操题：案例 + 答案 + SQL 续行不会被误切为新题', () => {
  const result = parse([
    '简答题',
    '普通简答题',
    '答：普通答案',
    '',
    '实操题',
    '案例：为博客平台创建数据库。',
    '',
    '答案：可以使用以下 SQL 语句：',
    '1. CREATE TABLE Post (PostID INT PRIMARY KEY);',
    'A. 这行看起来像选项，但它是 SQL 说明',
    '2. CREATE TABLE Comment (CommentID INT PRIMARY KEY);',
    '',
    '案例：为商城创建数据库。',
    '',
    '答案：',
    'CREATE TABLE Product (ProductID INT PRIMARY KEY);',
    'CREATE TABLE `Order` (OrderID INT PRIMARY KEY);'
  ].join('\n'));

  assert.equal(result.stats.total, 3);
  assert.equal(result.stats.pending, 0);
  assert.equal(result.questions[1].type, '简答题');
  assert.equal(
    result.questions[1].answer,
    '可以使用以下 SQL 语句：\n1. CREATE TABLE Post (PostID INT PRIMARY KEY);\nA. 这行看起来像选项，但它是 SQL 说明\n2. CREATE TABLE Comment (CommentID INT PRIMARY KEY);'
  );
  assert.equal(
    result.questions[2].answer,
    'CREATE TABLE Product (ProductID INT PRIMARY KEY);\nCREATE TABLE `Order` (OrderID INT PRIMARY KEY);'
  );
});

test('“案例：”即使与上一题答案之间没有空行，也会开始新题', () => {
  const result = parse([
    '实操题',
    '案例：第一题',
    '答案：第一题答案',
    '案例：第二题',
    '答案：第二题答案'
  ].join('\n'));

  assert.equal(result.stats.total, 2);
  assert.equal(result.questions[0].answer, '第一题答案');
  assert.equal(result.questions[1].question, '案例：第二题');
});

test('没有题型标题时按格式推断单选、多选、判断、填空', () => {
  const result = parse([
    'Spring Boot 的核心注解？',
    'A. @SpringBootApplication',
    'B. @Service',
    '答案：A',
    '',
    '以下哪些是持久层框架？',
    'A. MyBatis',
    'B. Hibernate',
    'C. Vue',
    '答案：A、B',
    '',
    'Spring Boot 内置了 Tomcat。',
    '正确答案：对',
    '',
    'Spring Boot 的 ______ 用于配置端口。',
    '答案：server.port'
  ].join('\n'));

  assert.deepEqual(typesOf(result), ['单选题', '多选题', '判断题', '填空题']);
  assert.equal(result.stats.pending, 0);
  assert.equal(result.warnings.length, 1);
});

test('题干前的多种题号会被清理，小数开头的题干不被误切', () => {
  assert.equal(Parser.cleanStem('1. Spring Boot 是什么？'), 'Spring Boot 是什么？');
  assert.equal(Parser.cleanStem('100.数据库主键的作用'), '数据库主键的作用');
  assert.equal(Parser.cleanStem('3) 判断题'), '判断题');
  assert.equal(Parser.cleanStem('（4）填空题'), '填空题');
  assert.equal(Parser.cleanStem('第5题 简答题'), '简答题');
  assert.equal(Parser.cleanStem('1.5G 网络的特点是什么？'), '1.5G 网络的特点是什么？');
});

test('题干和选项之间有空行时仍能合并成一道题', () => {
  const result = parse([
    '单选题',
    '题目',
    '',
    'A. 甲',
    'B. 乙',
    '',
    '答案：A'
  ].join('\n'));

  assert.equal(result.stats.total, 1);
  assert.equal(result.questions[0].question, '题目');
  assert.equal(result.questions[0].answer, 'A');
});

test('异常题目进入待校对，而不是被静默丢弃', () => {
  const result = parse([
    '单选题',
    '答案有多个字母的单选题',
    'A. 甲',
    'B. 乙',
    'C. 丙',
    '答案：A、B',
    '',
    '答案指向不存在选项',
    'A. 甲',
    'B. 乙',
    '答案：D',
    '',
    '只有题干没有答案',
    'A. 甲',
    'B. 乙',
    '',
    '题型标题下的一段说明文字，没有选项也没有答案。'
  ].join('\n'));

  assert.equal(result.stats.total, 0);
  assert.equal(result.stats.pending, 4);
  assert.ok(result.warnings.some((warning) => warning.includes('待校对')));
  assert.ok(result.pending[0].raw.includes('答案：A、B'));
  assert.equal(result.pending[0].reason, '单选题答案包含多个选项');
  assert.equal(result.pending[1].reason, '答案包含不存在的选项');
  assert.equal(result.pending[2].reason, '没有识别到答案');
  assert.ok(result.pending[3].raw.includes('说明文字'));
});

test('没有答案前缀的笔记内容整段保留为待校对', () => {
  const result = parse([
    '单选题',
    '题目一',
    'A. 甲',
    'B. 乙',
    '答案：A',
    '',
    'IOC（控制反转）',
    '控制反转是一种设计思想。',
    'DI（依赖注入）',
    '依赖注入是实现 IoC 的方式。',
    '',
    'JWT',
    'JWT 是一种令牌格式。'
  ].join('\n'));

  assert.equal(result.stats.total, 1);
  assert.equal(result.stats.pending, 2);
  assert.ok(result.pending[0].raw.startsWith('IOC（控制反转）'));
  assert.ok(result.pending[0].raw.includes('依赖注入'));
  assert.equal(result.pending[0].answer, '');
  assert.equal(result.pending[1].raw, 'JWT\nJWT 是一种令牌格式。');
});

test('题目和待校对的 ID 稳定且重复内容会自动加后缀', () => {
  const text = [
    '单选题',
    '重复题',
    'A. 甲',
    'B. 乙',
    '答案：A',
    '重复题',
    'A. 甲',
    'B. 乙',
    '答案：A',
    '',
    '没有答案的段落',
    '',
    '没有答案的段落'
  ].join('\n');

  const first = parse(text);
  const second = parse(text);
  assert.deepEqual(first.questions.map((question) => question.id), second.questions.map((question) => question.id));
  assert.equal(first.stats.total, 2);
  assert.equal(first.stats.pending, 2);
  assert.notEqual(first.questions[0].id, first.questions[1].id);
  assert.notEqual(first.pending[0].id, first.pending[1].id);

  const bankIds = new Set([...first.questions, ...first.pending].map((item) => item.id));
  assert.equal(bankIds.size, 4);
});

test('手工编辑字段：合法选择题、判断题、填空简答题可以通过校验', () => {
  const single = Parser.buildQuestionFromFields({
    type: '单选题',
    question: '手工题',
    optionsText: 'A. 甲\nB. 乙\nC. 丙',
    answer: 'B',
    source: '手工.docx'
  });
  assert.equal(single.ok, true);
  assert.equal(single.question.type, '单选题');
  assert.equal(single.question.answer, 'B');
  assert.match(single.question.id, /^q_[0-9a-f]{14}$/);

  const judge = Parser.buildQuestionFromFields({
    type: '判断题',
    question: '手工判断题',
    answer: '对'
  });
  assert.equal(judge.ok, true);
  assert.deepEqual(judge.question.options.map((option) => option.key), ['正确', '错误']);
  assert.deepEqual(Parser.getCorrectKeys(judge.question), ['正确']);

  const short = Parser.buildQuestionFromFields({
    type: '简答题',
    question: '手工简答题',
    answer: '第一行\n第二行'
  });
  assert.equal(short.ok, true);
  assert.equal(short.question.answer, '第一行\n第二行');
});

test('手工编辑字段：非法输入返回中文错误信息', () => {
  assert.equal(Parser.buildQuestionFromFields({ type: '单选题', question: '', optionsText: 'A. 甲\nB. 乙', answer: 'A' }).ok, false);
  assert.match(
    Parser.buildQuestionFromFields({ type: '单选题', question: '题', optionsText: '甲\n乙', answer: 'A' }).error,
    /选项格式/
  );
  assert.match(
    Parser.buildQuestionFromFields({ type: '单选题', question: '题', optionsText: 'A. 甲\nB. 乙', answer: 'A、B' }).error,
    /单选题只能有一个/
  );
  assert.match(
    Parser.buildQuestionFromFields({ type: '判断题', question: '题', answer: '不知道' }).error,
    /判断题答案/
  );
  assert.match(
    Parser.buildQuestionFromFields({ type: '简答题', question: '题', answer: '' }).error,
    /参考答案不能为空/
  );
});
