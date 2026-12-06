(function (root) {
  "use strict";

  // Texto recuado → árvore (docs/24-mapa-mental.md, "Colar texto recuado").
  // Entende recuo por espaços ou tabulação, marcadores, numeração 1.2.3,
  // títulos Markdown e caixas de tarefa [ ] e [x].

  const MAX_LINES = 500;
  const TEXT_LIMIT = 300;
  const NOTE_LIMIT = 5000;
  const TAB_WIDTH = 4;

  const HEADING = /^(#{1,6})\s+(.*)$/;
  const MULTI_NUMBER = /^(\d+(?:\.\d+)+)\.?\s+(.*)$/;
  const SIMPLE_NUMBER = /^(?:\d+|[a-zA-Z]|[ivxIVX]+)[.)]\s+(.*)$/;
  const BULLET = /^[-*+•◦▪▫‣·●○■□–—]\s+(.*)$/;
  const CHECKBOX = /^\[( |x|X)\]\s*(.*)$/;

  function leadingWidth(line) {
    let width = 0;
    for (const char of line) {
      if (char === " " || char === " ") width += 1;
      else if (char === "\t") width += TAB_WIDTH;
      else break;
    }
    return width;
  }

  function readLine(raw) {
    const indent = leadingWidth(raw);
    let text = raw.trim();
    let heading = 0;
    let depth = 0;
    let status = null;
    let marked = false;

    const headingMatch = text.match(HEADING);
    if (headingMatch) {
      heading = headingMatch[1].length;
      text = headingMatch[2].trim();
    } else {
      const multi = text.match(MULTI_NUMBER);
      if (multi) {
        depth = multi[1].split(".").length - 1;
        text = multi[2].trim();
        marked = true;
      } else {
        const bullet = text.match(BULLET);
        if (bullet) { text = bullet[1].trim(); marked = true; }
        else {
          const simple = text.match(SIMPLE_NUMBER);
          if (simple) { text = simple[1].trim(); marked = true; }
        }
      }
    }
    const box = text.match(CHECKBOX);
    if (box) {
      status = box[1] === " " ? "todo" : "done";
      text = box[2].trim();
      marked = true;
    }
    text = text.replace(/^\*\*(.*)\*\*$/, "$1").replace(/\s+/g, " ").trim();
    return { indent, heading, depth, status, marked, text };
  }

  function lineCount(text) {
    return String(text || "").split(/\r\n|\r|\n/).filter((line) => line.trim()).length;
  }

  // Duas ou mais linhas com conteúdo viram estrutura; uma linha é texto comum.
  function isStructured(text) {
    return lineCount(text) >= 2;
  }

  function parse(text) {
    const rawLines = String(text || "").split(/\r\n|\r|\n/).filter((line) => line.trim());
    if (rawLines.length > MAX_LINES) {
      return { roots: [], count: 0, error: "O texto colado tem " + rawLines.length + " linhas. O limite é " + MAX_LINES + " por colagem." };
    }
    const lines = rawLines.map(readLine).filter((line) => line.text);
    // Recuo comum a todas as linhas não conta como nível.
    const base = lines.length ? Math.min.apply(null, lines.map((line) => line.indent)) : 0;
    lines.forEach((line) => { line.indent -= base; });
    const indents = lines.map((line) => line.indent).filter((value) => value > 0);
    const unit = indents.length ? Math.min.apply(null, indents) : 1;
    // Primeira linha sem marcador seguida só de itens marcados é o título:
    // os itens ficam abaixo dela.
    if (lines.length > 1 && !lines[0].heading && !lines[0].marked && lines[0].indent === 0 &&
        lines.slice(1).every((line) => line.marked && !line.heading)) {
      lines[0].heading = 1;
    }

    const roots = [];
    const stack = [];
    let headingLevel = -1;
    let previous = -1;
    lines.forEach((line) => {
      let level;
      if (line.heading) {
        level = line.heading - 1;
      } else {
        const base = headingLevel >= 0 ? headingLevel + 1 : 0;
        level = base + Math.round(line.indent / unit) + line.depth;
      }
      // Um nível que salta vira o seguinte ao anterior.
      level = Math.max(0, Math.min(level, previous + 1));
      if (line.heading) headingLevel = level;
      previous = level;

      const full = line.text;
      const node = {
        text: full.length > TEXT_LIMIT ? full.slice(0, TEXT_LIMIT) : full,
        note: full.length > TEXT_LIMIT ? full.slice(0, NOTE_LIMIT) : null,
        status: line.status,
        children: [],
      };
      stack.length = level;
      if (level === 0) roots.push(node);
      else stack[level - 1].children.push(node);
      stack[level] = node;
    });
    return { roots, count: lines.length, error: null };
  }

  const api = Object.freeze({ parse, isStructured, lineCount, MAX_LINES, TEXT_LIMIT, NOTE_LIMIT });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.CorexOutline = api;
})(typeof window !== "undefined" ? window : this);
