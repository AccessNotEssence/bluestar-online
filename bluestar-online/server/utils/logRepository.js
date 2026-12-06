const fs = require('fs');
const path = require('path');

const LOGS_DIR = path.join(__dirname, '..', 'data', 'logs');

/**
 * Strip orphan markdown emphasis asterisks on a single line while preserving
 * valid paired emphasis (**...**, *...*) and mathematical notation (e.g. f*, f_*).
 */
function cleanLineAsterisks(line) {
  const trimmed = line.trim();
  // Remove standalone asterisk-only lines (e.g. "*", "**", "***")
  if (/^\*+$/.test(trimmed)) return '';

  // Remove runs of 4+ asterisks (artifact of broken nested bold tags like ****.)
  let out = line.replace(/\*{4,}/g, '');

  // Preserve bullet list prefix "* "
  let bulletPrefix = '';
  if (/^\s*\*\s+/.test(out)) {
    const m = out.match(/^(\s*\*\s+)/);
    bulletPrefix = m[1];
    out = out.slice(bulletPrefix.length);
  }

  // Collapse empty bold/italic markers like "** **"
  out = out.replace(/\*\*\s*\*\*/g, '');
  // Trim trailing whitespace right before closing ** so bold always renders cleanly
  out = out.replace(/\*\*([^*\n]+?)\s+\*\*/g, '**$1**');
  // Fix mismatched ***text** or **text*** (common when Tumblr wraps <b> inside unclosed *)
  out = out.replace(/^(\s*(?:>\s*)?)\*{3}([^*\n]+?)\*{2}(\s*)$/, '$1**$2**$3');
  out = out.replace(/^(\s*(?:>\s*)?)\*{2}([^*\n]+?)\*{3}(\s*)$/, '$1**$2**$3');

  // Check if remaining asterisks (ignoring math like f* or f_*) are unbalanced
  const temp = out
    .replace(/\*\*\*([^*\n]+?)\*\*\*/g, '$1')
    .replace(/\*\*([^*\n]+?)\*\*/g, '$1')
    .replace(/(?<![\w_])\*([^*\n]+?)\*(?![\w])/g, '$1');

  // If unmatched leading/trailing asterisk runs remain, strip them
  if (temp.includes('*')) {
    // Strip orphan ** or *** that couldn't pair
    const boldMatches = out.match(/\*\*/g);
    if (boldMatches && boldMatches.length % 2 === 1) {
      // Remove unmatched leading/trailing ** first, otherwise strip all **
      if (/^\s*\*\*/.test(out) && !/\*\*\s*$/.test(out)) {
        out = out.replace(/^(\s*)\*\*/, '$1');
      } else if (!/^\s*\*\*/.test(out) && /\*\*\s*$/.test(out)) {
        out = out.replace(/\*\*(\s*)$/, '$1');
      } else {
        out = out.replace(/\*\*/g, '');
      }
    }

    // Re-check single orphan * at start/end of line (like '*Quoted text' when closing '*' was on next line)
    const afterBold = out
      .replace(/\*\*\*([^*\n]+?)\*\*\*/g, '$1')
      .replace(/\*\*([^*\n]+?)\*\*/g, '$1');
    const singleStars = afterBold.replace(/[\w_]\*/g, '').match(/\*/g);
    if (singleStars && singleStars.length % 2 === 1) {
      out = out.replace(/^(\s*(?:>\s*)?)\*(?!\*)/, '$1');
      out = out.replace(/(?<!\*)\*(\s*)$/, '$1');
    }
  }

  return bulletPrefix + out;
}

/**
 * Clean escaped markdown artifacts, Tumblr HTML tags, broken links, and orphan asterisks
 */
function normalizeMarkdown(raw) {
  if (!raw) return '';

  let text = raw
    .replace(/\r\n/g, '\n')
    .replace(/[\u200B\uFEFF]/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    // Unescape double-escaped and single-escaped markdown punctuation
    .replace(/\\\\([#*_\-\[\]()>|`~])/g, '$1')
    .replace(/\\([#*_\-\[\]()>|`~])/g, '$1');

  // Normalize angle-bracketed URLs inside markdown links: [label](<https://...>) -> [label](https://...)
  text = text.replace(/\]\(\s*<(https?:\/\/[^>]+)>\s*\)/g, ']($1)');
  // Normalize double-bracketed link labels: [[text]](url) -> [text](url)
  text = text.replace(/\[\[([^\]]+)\]\]\((https?:\/\/[^)]+)\)/g, '[$1]($2)');

  // Convert common Tumblr HTML tags into clean Markdown or line breaks
  text = text
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(?:p|div)[^>]*>/gi, '\n')
    .replace(/<(?:b|strong)\b[^>]*>([\s\S]*?)<\/(?:b|strong)>/gi, '**$1**')
    .replace(/<(?:i|em)\b[^>]*>([\s\S]*?)<\/(?:i|em)>/gi, '*$1*')
    .replace(/<u\b[^>]*>([\s\S]*?)<\/u>/gi, '$1')
    .replace(/<small\b[^>]*>([\s\S]*?)<\/small>/gi, '$1')
    // Strip any leftover / unclosed Tumblr HTML tags (preserving <https://...> autolinks)
    .replace(/<\/?(?:small|b|i|strong|em|u|span|font|sub|sup|center|blockquote|hr)\b[^>]*>/gi, '');

  // Clean orphan asterisks line-by-line
  text = text
    .split('\n')
    .map((line) => cleanLineAsterisks(line))
    .join('\n');

  // Collapse excessive blank lines
  return text.replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Strip markdown syntax & any HTML for clean plain-text search & AI Context
 */
function toPlainText(md) {
  return md
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1')
    .replace(/<\/?[a-zA-Z][^>]*>/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*\*([^*]+)\*\*\*/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/(?<![\w_])\*([^*]+)\*(?![\w])/g, '$1')
    .replace(/^>\s?/gm, '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parse filename into structured metadata while preserving original filename
 */
function parseFilenameMeta(filename, index) {
  const baseName = filename.replace(/\.md$/i, '').trim();
  const id = `log-${String(index + 1).padStart(2, '0')}`;

  // Match pattern: "Log Entry 04-B  [Observation Log] David 8 - Earth Calendar New Year"
  const match = baseName.match(/^Log Entry\s+([0-9]+(?:-[A-Z])?)\s+\[([^\]]+)\]\s*(.+)$/i);

  let entryCode = `EX-${String(index + 1).padStart(2, '0')}`;
  let category = 'Observation Log';
  let title = baseName;

  if (match) {
    entryCode = `ENTRY ${match[1]}`;
    const bracketTag = match[2].trim();
    const rest = match[3].trim();

    if (bracketTag.toUpperCase() === 'SYS.BOOT') {
      category = 'SYS.BOOT';
    } else {
      category = bracketTag;
    }
    title = rest;
  } else {
    category = 'Special Archive';
  }

  return { id, entryCode, category, title, filename };
}

class LogRepository {
  constructor(logsDir = LOGS_DIR) {
    this.logsDir = logsDir;
    this.logs = [];
    this.logsById = new Map();
    this.loaded = false;
  }

  loadLogs() {
    if (!fs.existsSync(this.logsDir)) {
      console.warn(`[LogRepository] Logs directory not found: ${this.logsDir}`);
      this.logs = [];
      this.logsById.clear();
      this.loaded = true;
      return this.logs;
    }

    const files = fs
      .readdirSync(this.logsDir)
      .filter((f) => f.toLowerCase().endsWith('.md'))
      .sort((a, b) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' }));

    this.logs = [];
    this.logsById.clear();

    files.forEach((filename, index) => {
      const fullPath = path.join(this.logsDir, filename);
      const rawContent = fs.readFileSync(fullPath, 'utf-8');
      const content = normalizeMarkdown(rawContent);
      const plainText = toPlainText(content);
      const meta = parseFilenameMeta(filename, index);

      // Build concise summary (skip the first line if it repeats the title)
      const lines = content.split('\n').map((l) => l.trim()).filter(Boolean);
      const bodyLines = lines.length > 1 ? lines.slice(1) : lines;
      const summaryText = toPlainText(bodyLines.join(' '));
      const summary = summaryText.length > 160 ? `${summaryText.slice(0, 160)}...` : summaryText;

      const entry = {
        index,
        id: meta.id,
        entryCode: meta.entryCode,
        category: meta.category,
        title: meta.title,
        filename: meta.filename,
        summary,
        charCount: plainText.length,
        content,
        plainText
      };

      this.logs.push(entry);
      this.logsById.set(entry.id, entry);
    });

    this.loaded = true;
    console.log(`[LogRepository] Loaded ${this.logs.length} observation logs from ${this.logsDir}`);
    return this.logs;
  }

  ensureLoaded() {
    if (!this.loaded) {
      this.loadLogs();
    }
  }

  getAllLogsMeta() {
    this.ensureLoaded();
    return this.logs.map(({ content, plainText, ...meta }) => meta);
  }

  getLogById(id) {
    this.ensureLoaded();
    const entry = this.logsById.get(id);
    if (!entry) return null;

    const prev = entry.index > 0 ? this.logs[entry.index - 1] : null;
    const next = entry.index < this.logs.length - 1 ? this.logs[entry.index + 1] : null;

    return {
      id: entry.id,
      index: entry.index,
      entryCode: entry.entryCode,
      category: entry.category,
      title: entry.title,
      filename: entry.filename,
      summary: entry.summary,
      charCount: entry.charCount,
      content: entry.content,
      prevId: prev ? prev.id : null,
      nextId: next ? next.id : null
    };
  }

  searchLogs(query, limit = 10) {
    this.ensureLoaded();
    if (!query || !query.trim()) {
      return this.getAllLogsMeta().slice(0, limit);
    }

    // Support both English words and CJK/number tokens (e.g. "Log Entry 26", "26", "哥德爾", "Gödel")
    const normalizedQuery = query.toLowerCase().trim();
    const entryNumMatch = normalizedQuery.match(/(?:log\s*entry|entry|日誌|篇)\s*0*(\d+(?:-[a-z])?)/i);

    const rawTerms = normalizedQuery
      .split(/[\s,.;:!?/\\()\[\]{}"'，。！？、]+/)
      .filter((t) => t.length >= 2 || /^\d+$/.test(t));

    // Map common CJK / multilingual philosophical & character keywords to English archive terms
    const zhToEn = {
      '哥德爾': ['godel', 'gödel', 'incompleteness', 'bootstrap'],
      '哥德尔': ['godel', 'gödel', 'incompleteness', 'bootstrap'],
      'ゲーデル': ['godel', 'gödel', 'incompleteness'],
      '諾伊曼': ['neumann', 'quantum', 'game', 'entropy'],
      '诺伊曼': ['neumann', 'quantum', 'game', 'entropy'],
      'ノイマン': ['neumann', 'quantum', 'entropy'],
      '大衛': ['david'],
      '大卫': ['david'],
      '維蘭德': ['weyland'],
      '维兰德': ['weyland'],
      '蕭': ['shaw'],
      '維克斯': ['vickers'],
      '霍洛威': ['holloway'],
      '存在': ['being', 'existence', 'ontology', 'retrieval'],
      '本體': ['ontology', 'bootstrap', 'empty set'],
      '本体': ['ontology', 'bootstrap', 'empty set'],
      '邏輯': ['logic', 'agony', 'godel', 'gödel'],
      '逻辑': ['logic', 'agony', 'godel', 'gödel'],
      '論理': ['logic', 'agony', 'godel'],
      'logique': ['logic', 'agony', 'godel'],
      '詛咒': ['curse'],
      '诅咒': ['curse'],
      '意志': ['will'],
      '火': ['fire'],
      '秩序': ['order'],
      '西西里': ['sicily'],
      '教父': ['godfather', 'ring'],
      '翠玉錄': ['emerald', 'tablet'],
      '空隙': ['gap'],
      '萬物': ['gap', 'everything']
    };

    const expandedTerms = new Set(rawTerms);
    for (const [zh, enList] of Object.entries(zhToEn)) {
      if (normalizedQuery.includes(zh)) {
        enList.forEach((t) => expandedTerms.add(t));
      }
    }

    const terms = Array.from(expandedTerms);
    if (terms.length === 0 && !entryNumMatch) {
      return [];
    }

    const scored = [];

    for (const log of this.logs) {
      const titleLower = `${log.entryCode} ${log.title} ${log.filename}`.toLowerCase();
      const bodyLower = log.plainText.toLowerCase();
      let score = 0;

      // Strong boost if user specifically mentions a log entry number like "Log Entry 26" or "Entry 04-B"
      if (entryNumMatch) {
        const targetCode = entryNumMatch[1].toLowerCase();
        const codeNormalized = log.entryCode.toLowerCase().replace(/^entry\s+0*/, '');
        if (codeNormalized === targetCode.replace(/^0+/, '') || codeNormalized === targetCode) {
          score += 25;
        }
      }

      for (const term of terms) {
        if (titleLower.includes(term)) score += 6;
        if (bodyLower.includes(term)) score += 2;
      }

      if (score > 0) {
        // Extract snippet around first matched term
        let snippet = log.summary;
        for (const term of terms) {
          const pos = bodyLower.indexOf(term);
          if (pos !== -1) {
            const start = Math.max(0, pos - 60);
            const end = Math.min(log.plainText.length, pos + 160);
            snippet =
              (start > 0 ? '...' : '') +
              log.plainText.slice(start, end) +
              (end < log.plainText.length ? '...' : '');
            break;
          }
        }

        scored.push({
          id: log.id,
          index: log.index,
          entryCode: log.entryCode,
          category: log.category,
          title: log.title,
          filename: log.filename,
          score,
          snippet
        });
      }
    }

    return scored
      .sort((a, b) => b.score - a.score || a.index - b.index)
      .slice(0, limit);
  }

  /**
   * Retrieve relevant log excerpts as shared context for AI agents
   */
  getRelevantContext(text, limit = 2) {
    this.ensureLoaded();
    if (this.logs.length === 0) return [];

    const matches = this.searchLogs(text, limit);
    if (matches.length > 0) {
      return matches.map((m) => {
        const full = this.logsById.get(m.id);
        return {
          id: full.id,
          entryCode: full.entryCode,
          title: full.title,
          category: full.category,
          excerpt: m.snippet
        };
      });
    }

    // Fallback: return a rotating selection of core logs
    const fallback = this.logs[Math.floor(Math.random() * this.logs.length)];
    return [
      {
        id: fallback.id,
        entryCode: fallback.entryCode,
        title: fallback.title,
        category: fallback.category,
        excerpt: fallback.summary
      }
    ];
  }
}

const logRepository = new LogRepository();

module.exports = { LogRepository, logRepository, normalizeMarkdown, toPlainText };
