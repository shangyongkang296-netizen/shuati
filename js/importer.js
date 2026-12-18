/*
 * .docx 导入层：用 mammoth.js 在浏览器本地把 Word 转成 HTML，
 * 再把段落/表格单元格展开成“每一行一个 block”的数组交给解析器。
 * 文档不会上传到任何服务器。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.QuizImporter = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var root = typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : {});
  var MAX_FILE_SIZE = 30 * 1024 * 1024;

  function textOf(node) {
    var text = '';
    var children = node && node.childNodes ? node.childNodes : [];
    for (var i = 0; i < children.length; i += 1) {
      var child = children[i];
      if (child.nodeType === 3) {
        text += child.nodeValue || '';
      } else if (child.nodeType === 1) {
        if (child.tagName === 'BR') {
          text += '\n';
        } else if (child.tagName !== 'IMG') {
          text += textOf(child);
        }
      }
    }
    return text;
  }

  function pushTextBlock(blocks, text, heading) {
    var lines = String(text == null ? '' : text).replace(/\u00a0/g, ' ').replace(/\r\n?/g, '\n').split('\n');
    lines.forEach(function (line) {
      blocks.push({ text: line, heading: !!heading });
    });
  }

  /**
   * 保留 Word 中显式空段落（mammoth 的 ignoreEmptyParagraphs: false），
   * 因为解析器需要依靠空段落区分“同一题答案的续行”和“下一题”。
   */
  function htmlToBlocks(html) {
    var parser = new DOMParser();
    var doc = parser.parseFromString(String(html || ''), 'text/html');
    var blocks = [];

    function collectTable(table) {
      var rows = table.rows || [];
      for (var r = 0; r < rows.length; r += 1) {
        var cells = rows[r].cells || [];
        for (var c = 0; c < cells.length; c += 1) {
          var cell = cells[c];
          if (cell.children && cell.children.length) {
            collectChildren(cell);
          } else {
            pushTextBlock(blocks, textOf(cell), false);
          }
        }
      }
    }

    function collectChildren(container) {
      var children = container.children || [];
      for (var i = 0; i < children.length; i += 1) {
        var child = children[i];
        var tag = child.tagName;
        if (tag === 'P') {
          pushTextBlock(blocks, textOf(child), false);
        } else if (/^H[1-6]$/.test(tag)) {
          pushTextBlock(blocks, textOf(child), true);
        } else if (tag === 'LI') {
          pushTextBlock(blocks, textOf(child), false);
        } else if (tag === 'TABLE') {
          collectTable(child);
        } else if (tag === 'UL' || tag === 'OL' || tag === 'BLOCKQUOTE' || tag === 'DIV' || tag === 'SECTION' || tag === 'ARTICLE') {
          collectChildren(child);
        }
      }
    }

    collectChildren(doc.body);
    return blocks;
  }

  function friendlyMessages(messages) {
    if (!Array.isArray(messages)) return [];
    var seen = new Set();
    var result = [];
    messages.forEach(function (message) {
      var text = message && message.message ? String(message.message).trim() : '';
      if (text && !seen.has(text)) {
        seen.add(text);
        result.push(text);
      }
    });
    return result;
  }

  async function importDocxFile(file) {
    if (!file) throw new Error('没有选择文件。');
    var name = String(file.name || '');
    if (/\.doc$/i.test(name)) {
      throw new Error('暂不支持旧版 .doc 文件。请在 Word 中“另存为” .docx 后再导入。');
    }
    if (!/\.docx$/i.test(name)) {
      throw new Error('仅支持 .docx 格式的 Word 文档。');
    }
    if (file.size === 0) throw new Error('文件是空的（0 字节），请重新导出后再试。');
    if (file.size > MAX_FILE_SIZE) {
      throw new Error('文件超过 30 MB，手机端解析可能失败。请压缩文档中的图片或拆分文档后重试。');
    }
    if (!root.mammoth || typeof root.mammoth.convertToHtml !== 'function') {
      throw new Error('Word 解析组件未加载。请刷新页面后重试。');
    }
    if (!root.QuizParser) {
      throw new Error('题库解析器未加载。请刷新页面后重试。');
    }

    var arrayBuffer = await file.arrayBuffer();
    var result;
    try {
      result = await root.mammoth.convertToHtml(
        { arrayBuffer: arrayBuffer },
        { ignoreEmptyParagraphs: false }
      );
    } catch (error) {
      // mammoth / JSZip 的底层报错通常是英文技术信息，不适合直接展示给用户。
      // 这里统一换成可操作的中文提示，底层细节只保留在浏览器控制台。
      if (typeof console !== 'undefined' && console.debug) {
        console.debug('mammoth import error:', error);
      }
      throw new Error('Word 文件读取失败。文件可能已损坏、已加密，或并不是真正的 .docx 文档。请在 Word 中重新“另存为” .docx 后再试。');
    }

    var blocks = htmlToBlocks(result.value);
    var parsed = root.QuizParser.parseBlocks(blocks, { source: name });

    return {
      blocks: blocks,
      parsed: parsed,
      messages: friendlyMessages(result.messages)
    };
  }

  return {
    MAX_FILE_SIZE: MAX_FILE_SIZE,
    htmlToBlocks: htmlToBlocks,
    importDocxFile: importDocxFile
  };
});
