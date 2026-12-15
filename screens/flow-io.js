(function (root) {
  "use strict";

  // Importar e exportar Fluxos.
  //  - JSON do Corex (.corexflow.json): guarda tudo, serve de backup e de modelo.
  //  - Mermaid (flowchart): só importa, para transformar texto em fluxo.

  const FORMAT = "corex-fluxo";
  const VERSION = 1;
  const MAX_NODES = 300;
  const MAX_EDGES = 600;
  const MAX_OPTIONS = 12;
  const MAX_BYTES = 1024 * 1024;
  const KINDS = ["pergunta", "condicao", "acao", "redirecionar"];

  const clip = (value, limit) => String(value == null ? "" : value).slice(0, limit);
  const norm = (value) => String(value || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

  function portsOf(props) {
    if (props.kind === "pergunta") {
      const options = (props.options || []).filter((item) => String(item).trim());
      return options.length ? options.map((label, index) => ({ id: "o" + index, label })) : [{ id: "next", label: "Próxima" }];
    }
    if (props.kind === "condicao") return [{ id: "true", label: "Verdadeiro" }, { id: "false", label: "Falso" }];
    if (props.kind === "acao") return [{ id: "next", label: "Depois" }];
    return [];
  }

  function cleanProps(raw) {
    const kind = KINDS.includes(raw.kind) ? raw.kind : "acao";
    const props = { kind, title: clip(raw.title, 200), text: clip(raw.text, 2000) };
    if (kind === "pergunta") {
      props.required = raw.required !== false;
      props.options = (Array.isArray(raw.options) ? raw.options : []).map((item) => clip(item, 120)).filter((item) => item.trim()).slice(0, MAX_OPTIONS);
    }
    if (kind === "redirecionar") props.url = clip(raw.url, 500);
    return props;
  }

  // ---------- JSON do Corex ----------

  function serializeJson(name, nodes, edges) {
    const data = {
      format: FORMAT,
      version: VERSION,
      name: name || "Fluxo",
      nodes: nodes.map((node) => {
        const p = node.props;
        const out = { id: node.id, kind: p.kind, title: p.title || "", text: p.text || "" };
        if (p.kind === "pergunta") { out.required = p.required !== false; out.options = p.options || []; }
        if (p.kind === "redirecionar") out.url = p.url || "";
        out.x = Math.round(node.x);
        out.y = Math.round(node.y);
        return out;
      }),
      edges: edges.map((edge) => ({ from: edge.props.from, port: edge.props.port, to: edge.props.to })),
    };
    return JSON.stringify(data, null, 2) + "\n";
  }

  function parseJson(text) {
    let data;
    try { data = JSON.parse(text); } catch (_error) { return { error: "O arquivo não é um JSON válido." }; }
    if (!data || data.format !== FORMAT) return { error: "O arquivo não é um fluxo do Corex (campo format ausente ou diferente de " + FORMAT + ")." };
    if (Number(data.version) > VERSION) return { error: "O arquivo foi criado numa versão mais nova do Corex." };
    if (!Array.isArray(data.nodes) || !data.nodes.length) return { error: "O fluxo não tem nenhum nó." };
    if (data.nodes.length > MAX_NODES) return { error: "O fluxo tem mais de " + MAX_NODES + " nós." };
    const warnings = [];
    const byId = new Map();
    const nodes = [];
    data.nodes.forEach((raw, index) => {
      if (!raw || typeof raw !== "object") return;
      const key = String(raw.id == null ? "n" + index : raw.id);
      if (byId.has(key)) { warnings.push("Nó repetido ignorado: " + key); return; }
      const node = { key, props: cleanProps(raw), x: Number.isFinite(Number(raw.x)) && raw.x !== null ? Number(raw.x) : null, y: Number.isFinite(Number(raw.y)) && raw.y !== null ? Number(raw.y) : null };
      if (!node.props.title && !node.props.text) node.props.title = "Sem título";
      byId.set(key, node);
      nodes.push(node);
    });
    const edges = [];
    const used = new Set();
    (Array.isArray(data.edges) ? data.edges : []).slice(0, MAX_EDGES).forEach((raw) => {
      const from = raw && byId.get(String(raw.from));
      const to = raw && byId.get(String(raw.to));
      if (!from || !to || from === to) { warnings.push("Ligação ignorada: nó inexistente ou ligado a si mesmo."); return; }
      const ports = portsOf(from.props);
      let port = ports.find((item) => item.id === raw.port) || ports.find((item) => norm(item.label) === norm(raw.port));
      if (!port) { warnings.push("Ligação ignorada: saída \"" + clip(raw.port, 40) + "\" não existe em \"" + clip(from.props.title, 40) + "\"."); return; }
      const slot = from.key + "\u0000" + port.id;
      if (used.has(slot)) { warnings.push("Ligação repetida ignorada em \"" + clip(from.props.title, 40) + "\"."); return; }
      used.add(slot);
      edges.push({ from: from.key, port: port.id, to: to.key });
    });
    return { name: clip(data.name, 120), nodes, edges, warnings, error: null };
  }

  // ---------- Mermaid ----------

  const SHAPES = [
    ["(((", [")))"]], ["((", ["))"]], ["([", ["])"]], ["[[", ["]]"]], ["[(", [")]"]],
    ["[/", ["/]", "\\]"]], ["[\\", ["\\]", "/]"]], ["{{", ["}}"]], ["{", ["}"]], ["(", [")"]], ["[", ["]"]], [">", ["]"]],
  ];
  const IGNORED = /^(?:%%|flowchart\b|graph\b|subgraph\b|end\b|direction\b|style\b|classDef\b|class\b|linkStyle\b|click\b|accTitle\b|accDescr\b|---|title:)/i;
  const PLAIN_LINK = /^(?:-{2,}>|-{3,}|={2,}>|={3,}|-\.+->|-\.+-|--[ox]|~~~)/;
  const LABELED_LINK = /^(?:--|==|-\.)\s*(.+?)\s*(?:-{2,}>|-{3,}|={2,}>|={3,}|\.+->|\.+-)/;
  const ID = /^[A-Za-z0-9_À-ɏ][A-Za-z0-9_À-ɏ-]*/;

  function decode(value) {
    let text = String(value || "").trim();
    if (text.length > 1 && text[0] === "\"" && text[text.length - 1] === "\"") text = text.slice(1, -1);
    if (text.length > 1 && text[0] === "`" && text[text.length - 1] === "`") text = text.slice(1, -1);
    return text.replace(/<br\s*\/?>/gi, "\n").replace(/&quot;/g, "\"").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#35;/g, "#").trim();
  }

  // Lê um nó ("A", "A[texto]", "A{texto}") a partir de pos. Devolve { id, text, shape, next } ou null.
  function readNode(source, pos) {
    const match = source.slice(pos).match(ID);
    if (!match) return null;
    let at = pos + match[0].length;
    const id = match[0];
    for (const [open, closers] of SHAPES) {
      if (!source.startsWith(open, at)) continue;
      const start = at + open.length;
      let quoted = false;
      for (let i = start; i < source.length; i++) {
        if (source[i] === "\"") quoted = !quoted;
        if (quoted) continue;
        const closer = closers.find((item) => source.startsWith(item, i));
        if (closer) return { id, text: decode(source.slice(start, i)), shape: open, next: i + closer.length };
      }
      return null;
    }
    return { id, text: null, shape: null, next: at };
  }

  const KIND_PREFIX = [["pergunta", "pergunta"], ["condicao", "condicao"], ["acao", "acao"], ["redirecionar", "redirecionar"], ["redirecionamento", "redirecionar"]];

  function nodeProps(text, shape, id) {
    let kind = null;
    let body = text == null ? id : text;
    const prefix = body.match(/^([A-Za-zÀ-ÿ]+)\s*:\s*([\s\S]*)$/);
    if (prefix) {
      const found = KIND_PREFIX.find(([word]) => word === norm(prefix[1]));
      if (found) { kind = found[1]; body = prefix[2]; }
    }
    const url = body.match(/https?:\/\/[^\s<>"')]+/i);
    if (!kind) {
      if (shape === "{" || shape === "{{") kind = "condicao";
      else if (url) kind = "redirecionar";
      else if (/\?\s*$/.test(body.split("\n")[0])) kind = "pergunta";
      else kind = "acao";
    }
    const lines = body.split("\n").map((line) => line.trim()).filter(Boolean);
    const props = { kind, title: lines[0] || id, text: lines.slice(1).join("\n") };
    if (kind === "pergunta") { props.required = true; props.options = []; }
    if (kind === "redirecionar") {
      props.url = url ? url[0] : "";
      if (url) {
        props.title = props.title.replace(url[0], "").trim() || "Redirecionar";
        props.text = props.text.replace(url[0], "").trim();
      }
    }
    return props;
  }

  function parseMermaid(text) {
    const source = String(text || "");
    const nodes = new Map();
    const links = [];
    const ensure = (ref) => {
      let node = nodes.get(ref.id);
      if (!node) { node = { key: ref.id, text: null, shape: null }; nodes.set(ref.id, node); }
      if (ref.text !== null && ref.text !== undefined) { node.text = ref.text; node.shape = ref.shape; }
      return node;
    };

    const statements = [];
    source.split(/\r\n|\r|\n/).forEach((line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      // ";" separa instruções, exceto dentro de aspas.
      let current = "";
      let quoted = false;
      for (const char of trimmed) {
        if (char === "\"") quoted = !quoted;
        if (char === ";" && !quoted) { if (current.trim()) statements.push(current.trim()); current = ""; } else current += char;
      }
      if (current.trim()) statements.push(current.trim());
    });

    const skipped = [];
    for (const statement of statements) {
      if (IGNORED.test(statement)) continue;
      let pos = 0;
      const refs = [];
      const found = [];
      const skip = () => { while (pos < statement.length && /\s/.test(statement[pos])) pos++; };
      const group = () => {
        const out = [];
        for (;;) {
          skip();
          const ref = readNode(statement, pos);
          if (!ref) return null;
          pos = ref.next;
          refs.push(ref);
          out.push(ref.id);
          skip();
          if (statement[pos] === "&") { pos++; continue; }
          return out;
        }
      };
      let ok = true;
      let previous = group();
      if (!previous) ok = false;
      while (ok) {
        skip();
        if (pos >= statement.length) break;
        const rest = statement.slice(pos);
        let label = null;
        let linkLength = 0;
        const plain = rest.match(PLAIN_LINK);
        if (plain) {
          linkLength = plain[0].length;
          const piped = rest.slice(linkLength).match(/^\s*\|([^|]*)\|/);
          if (piped) { label = decode(piped[1]); linkLength += piped[0].length; }
        } else {
          const labeled = rest.match(LABELED_LINK);
          if (!labeled) { ok = false; break; }
          linkLength = labeled[0].length;
          label = decode(labeled[1]);
        }
        pos += linkLength;
        const next = group();
        if (!next) { ok = false; break; }
        previous.forEach((from) => next.forEach((to) => found.push({ from, to, label })));
        previous = next;
      }
      if (!ok) { skipped.push(statement); continue; }
      refs.forEach(ensure);
      found.forEach((link) => links.push(link));
    }

    if (!nodes.size) return { error: "Não encontrei nenhum nó. Use a sintaxe do Mermaid, por exemplo: flowchart TD\n  A[Qual o seu e-mail?] --> B[Ação]." };
    if (nodes.size > MAX_NODES) return { error: "O fluxo tem mais de " + MAX_NODES + " nós." };
    if (links.length > MAX_EDGES) return { error: "O fluxo tem mais de " + MAX_EDGES + " ligações." };

    const warnings = skipped.slice(0, 5).map((line) => "Linha ignorada (sintaxe não reconhecida): " + clip(line, 60));
    const list = [];
    const byKey = new Map();
    nodes.forEach((node) => {
      const item = { key: node.key, props: nodeProps(node.text, node.shape, node.key), x: null, y: null };
      byKey.set(node.key, item);
      list.push(item);
    });

    // Cada ligação ocupa uma saída do nó de origem. O rótulo vira a opção (pergunta) ou Verdadeiro/Falso (condição).
    const edges = [];
    const outgoing = new Map();
    links.forEach((link) => {
      const info = outgoing.get(link.from) || { labeled: 0, unlabeled: 0 };
      if (link.label) info.labeled++; else info.unlabeled++;
      outgoing.set(link.from, info);
    });
    const taken = new Map();
    const takenSet = (key) => { if (!taken.has(key)) taken.set(key, new Set()); return taken.get(key); };
    const YES = /^(sim|verdadeiro|true|yes|s)$/;
    const NO = /^(nao|falso|false|no|n)$/;
    links.forEach((link) => {
      const from = byKey.get(link.from);
      const to = byKey.get(link.to);
      if (!from || !to || from === to) { if (from === to) warnings.push("Ligação de um nó a ele mesmo ignorada."); return; }
      const used = takenSet(from.key);
      const kind = from.props.kind;
      let port = null;
      const info = outgoing.get(from.key);
      if (kind === "pergunta" && !info.labeled && info.unlabeled === 1) {
        port = "next";
      } else if (kind === "pergunta") {
        const options = from.props.options;
        let label = link.label;
        if (!label) label = "Opção " + (options.length + 1);
        let index = options.findIndex((item) => norm(item) === norm(label));
        if (index < 0) {
          if (options.length >= MAX_OPTIONS) { warnings.push("\"" + from.props.title + "\" passou de " + MAX_OPTIONS + " opções; ligação ignorada."); return; }
          options.push(clip(label, 120));
          index = options.length - 1;
        }
        port = "o" + index;
      } else if (kind === "condicao") {
        const label = norm(link.label);
        if (YES.test(label)) port = "true";
        else if (NO.test(label)) port = "false";
        else port = !used.has("true") ? "true" : "false";
      } else if (kind === "acao") port = "next";
      else { warnings.push("\"" + from.props.title + "\" (Redirecionar) não tem saída; ligação ignorada."); return; }
      if (used.has(port)) { warnings.push("\"" + from.props.title + "\" já tem uma ligação na saída \"" + (link.label || port) + "\"; ligação ignorada."); return; }
      used.add(port);
      edges.push({ from: from.key, port, to: to.key });
    });
    return { name: "", nodes: list, edges, warnings, error: null };
  }

  function parse(text) {
    const source = String(text || "").replace(/^﻿/, "");
    if (source.length > MAX_BYTES) return { error: "O arquivo passa de 1 MB." };
    if (!source.trim()) return { error: "O arquivo está vazio." };
    return source.trim()[0] === "{" ? parseJson(source) : parseMermaid(source);
  }

  function fileName(name) {
    const base = String(name || "fluxo").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
    return (base || "fluxo") + ".corexflow.json";
  }

  function download(name, nodes, edges) {
    const blob = new Blob([serializeJson(name, nodes, edges)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName(name);
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function pickFile() {
    return new Promise((resolve, reject) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".json,.mmd,.mermaid,.md,.txt,application/json,text/plain";
      input.addEventListener("change", () => {
        const file = input.files && input.files[0];
        if (!file) { resolve(null); return; }
        if (file.size > MAX_BYTES) { reject(new Error("O arquivo passa de 1 MB.")); return; }
        const reader = new FileReader();
        reader.onload = () => resolve({ text: String(reader.result || ""), name: file.name.replace(/\.corexflow\.json$|\.[^.]+$/i, "") });
        reader.onerror = () => reject(new Error("Não foi possível ler o arquivo."));
        reader.readAsText(file);
      });
      input.click();
    });
  }

  const api = Object.freeze({ parse, parseJson, parseMermaid, serializeJson, download, pickFile, fileName, portsOf });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.CorexFlowIO = api;
})(typeof window !== "undefined" ? window : this);
