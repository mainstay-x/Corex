(function () {
  "use strict";
  window.CorexScreens = window.CorexScreens || {};

  // Mapa mental (docs/24-mapa-mental.md, Fase A). Os tópicos ficam em corex_mindmap_nodes;
  // a posição de cada tópico é sempre calculada pelo layout automático.

  const MIN_ZOOM = 0.25;
  const MAX_ZOOM = 4;
  const ZOOM_STEPS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4];
  const HISTORY_LIMIT = 200;
  const SAVE_DELAY = 1000;
  const MAX_NODES = 2000;
  const TEXT_LIMIT = 300;
  const NOTE_LIMIT = 5000;
  const H_GAP = 56;
  const V_GAP = 12;
  const V_GAP_ROOT = 22;
  const ROOT_COLOR = "#0d1b2e";
  // Temas prontos: cor do tema central e cores dos ramos principais, em ordem.
  // Tema "Normal": cor reservada que o banco guarda como qualquer cor e a tela desenha sem formatação.
  const PLAIN = "#fffffe";
  const PLAIN_SHOWN = "#8a96a8";
  const THEMES = [
    { name: "Normal", plain: true, root: PLAIN, branches: [PLAIN] },
    { name: "Oceano", root: "#0b3b66", branches: ["#0878e8", "#0e9aa7", "#4aa3df", "#1f6f9c", "#2bb3a3", "#5b8def"] },
    { name: "Floresta", root: "#1d4d36", branches: ["#2f8f4e", "#7a9a2e", "#a0713a", "#5c8a5a", "#c19a3b", "#6b4f3a"] },
    { name: "Pôr do sol", root: "#7a1f3d", branches: ["#f08c00", "#ee6a55", "#c2365a", "#f4b13c", "#d9534f", "#a8325e"] },
    { name: "Aurora", root: "#3d2a7a", branches: ["#9c36b5", "#d6459b", "#5b6ee1", "#7b4fd1", "#e36fb0", "#3f8fe0"] },
    { name: "Neon", root: "#4d8fa8", branches: ["#8b5cf6", "#22b0e8", "#ec3a8b", "#20b89a", "#f59e0b", "#5b7cfa"] },
    { name: "Grafite", root: "#2b3340", branches: ["#6b7a90", "#4f6b8a", "#8a96a8", "#3f4a5c", "#7c8aa0", "#5a6a7a"] },
  ];
  const BRANCH_COLORS = ["#0878e8", "#1f9d55", "#f08c00", "#e03131", "#9c36b5", "#0e9aa7", "#6b7a90"];
  const MARKERS = {
    priority: [
      { value: 1, label: "Prioridade 1", glyph: "1" },
      { value: 2, label: "Prioridade 2", glyph: "2" },
      { value: 3, label: "Prioridade 3", glyph: "3" },
    ],
    status: [
      { value: "todo", label: "A fazer", glyph: "☐" },
      { value: "done", label: "Feito", glyph: "✓" },
      { value: "blocked", label: "Bloqueado", glyph: "⛔" },
    ],
    flag: [
      { value: "star", label: "Estrela", glyph: "★" },
      { value: "alert", label: "Alerta", glyph: "⚠" },
      { value: "question", label: "Dúvida", glyph: "?" },
    ],
  };
  // Símbolos desenhados em SVG: ficam nítidos em qualquer tamanho e não dependem da fonte do tópico.
  const SVG_NS = "http://www.w3.org/2000/svg";
  const MARKER_SHAPES = {
    "priority-1": { fill: "#e03131", text: "1" },
    "priority-2": { fill: "#f08c00", text: "2" },
    "priority-3": { fill: "#0878e8", text: "3" },
    "status-todo": { body: '<rect x="4.5" y="4.5" width="15" height="15" rx="3" fill="#fff" stroke="#51607a" stroke-width="2"/>' },
    "status-done": { body: '<circle cx="12" cy="12" r="10" fill="#1f9d55"/><path d="M6.8 12.4l3.6 3.7 6.9-7.6" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>' },
    "status-blocked": { body: '<circle cx="12" cy="12" r="10" fill="#e03131"/><rect x="6" y="10.4" width="12" height="3.2" rx="1.2" fill="#fff"/>' },
    "flag-star": { body: '<path d="M12 2.6l2.95 6.1 6.7.9-4.9 4.7 1.2 6.6L12 17.7l-5.95 3.2 1.2-6.6-4.9-4.7 6.7-.9z" fill="#f5a300" stroke="#c77f00" stroke-width="1" stroke-linejoin="round"/>' },
    "flag-alert": { body: '<path d="M12 2.8l10 17.4H2z" fill="#e03131" stroke="#e03131" stroke-width="2" stroke-linejoin="round"/><rect x="10.8" y="9" width="2.4" height="6" rx="1.1" fill="#fff"/><circle cx="12" cy="17.6" r="1.35" fill="#fff"/>' },
    "flag-question": { fill: "#6b7a90", text: "?" },
  };
  function markerIcon(group, value, mono) {
    const shape = MARKER_SHAPES[group + "-" + value];
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("class", "mm-marker-svg");
    svg.setAttribute("aria-hidden", "true");
    if (!shape) return svg;
    const ink = (html) => (mono ? html.replace(/#(?!fff")[0-9a-fA-F]{6}/g, "currentColor") : html);
    if (shape.body) svg.innerHTML = ink(shape.body);
    else svg.innerHTML = ink('<circle cx="12" cy="12" r="10" fill="' + shape.fill + '"/><text x="12" y="17.2" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="15" fill="#fff">' + shape.text + "</text>");
    return svg;
  }

  // Fontes do mapa e dos Quadros (classes cx-font-* em styles.css).
  const FONTS = [
    { id: "padrao", label: "Padrão" },
    { id: "titulo", label: "Títulos" },
    { id: "mao", label: "À mão" },
    { id: "caneta", label: "Caneta" },
    { id: "serifa", label: "Serifada" },
    { id: "meutraco", label: "Meu Traço" },
  ];
  // Tamanhos fixos do texto do tópico; "normal" é gravado como null (classes mm-size-* em styles.css).
  const SIZES = [
    { id: "pequena", label: "Pequena" },
    { id: "normal", label: "Normal" },
    { id: "media", label: "Média" },
    { id: "grande", label: "Grande" },
    { id: "enorme", label: "Muito grande" },
  ];
  const MARKER_TITLES = { priority: "Prioridade", status: "Situação", flag: "Destaque" };
  const SYNC_LABELS = { saved: "Salvo", saving: "Salvando…", offline: "Sem conexão", error: "Erro ao salvar" };

  function uuid() {
    if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
    return hex.slice(0, 8) + "-" + hex.slice(8, 12) + "-" + hex.slice(12, 16) + "-" + hex.slice(16, 20) + "-" + hex.slice(20);
  }

  function clone(value) {
    return value === null || value === undefined ? null : JSON.parse(JSON.stringify(value));
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function svgEl(tag, attrs) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.entries(attrs || {}).forEach(([key, value]) => node.setAttribute(key, String(value)));
    return node;
  }

  function cleanText(value, limit) {
    return String(value || "").replace(/\s+/g, " ").trim().slice(0, limit);
  }

  function fromRow(row) {
    return {
      id: row.id,
      parentId: row.parent_id || null,
      sortOrder: Number(row.sort_order) || 0,
      side: row.side || null,
      text: row.text || "",
      note: row.note || null,
      color: row.color || null,
      bold: Boolean(row.bold),
      font: FONTS.some((item) => item.id === row.font) ? row.font : null,
      fontSize: SIZES.some((item) => item.id === row.font_size && item.id !== "normal") ? row.font_size : null,
      collapsed: Boolean(row.collapsed),
      markers: row.markers && typeof row.markers === "object" ? row.markers : {},
    };
  }

  function toRow(boardId, node) {
    return {
      id: node.id,
      board_id: boardId,
      parent_id: node.parentId,
      sort_order: node.sortOrder,
      side: node.parentId ? node.side : null,
      text: node.text,
      note: node.note,
      color: node.color,
      bold: node.bold,
      font: node.font || null,
      font_size: node.fontSize || null,
      collapsed: node.collapsed,
      markers: node.markers || {},
    };
  }

  // Cor da letra do tema central: clara ou escura, conforme o fundo que aparece na tela (degradê sobre o fundo do mapa).
  function readableOn(hex) {
    const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const mix = (a, b, t) => a.map((v, i) => v * t + b[i] * (1 - t));
    const lum = (c) => { const f = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
    const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const color = rgb(hex);
    const page = [247, 249, 252];
    const stops = [mix(color, page, 0.82), mix(mix(color, [74, 143, 216], 0.6), page, 0.82)].map(lum);
    const light = Math.min(...stops.map((l) => contrast(1, l)));
    const dark = Math.min(...stops.map((l) => contrast(l, lum(rgb("#0d1b2e")))));
    return light >= 3 || light >= dark ? "#fff" : "#0d1b2e";
  }

  function newNode(parentId, sortOrder, fields) {
    return Object.assign({ id: uuid(), parentId, sortOrder, side: null, text: "", note: null, color: null, bold: false, font: null, fontSize: null, collapsed: false, markers: {} }, fields || {});
  }

  // Modelo do mapa (claro ou escuro): escolha de cada pessoa, guardada por mapa neste navegador.
  const LAYOUT_KEY = "corex-mindmap-modelo-";

  function readLayout(boardId) {
    try { return window.localStorage.getItem(LAYOUT_KEY + boardId) === "escuro"; } catch (_e) { return false; }
  }

  const RECORDING_KEY = "corex-mindmap-gravacao";

  function readRecordingPrefs() {
    try { return JSON.parse(window.localStorage.getItem(RECORDING_KEY) || "null") || {}; } catch (_e) { return {}; }
  }

  function cameraError(error) {
    if (error.name === "NotAllowedError") return "O navegador bloqueou a câmera. Libere a câmera para o COREX no cadeado ao lado do endereço.";
    if (error.name === "NotFoundError" || error.name === "OverconstrainedError") return "Nenhuma câmera encontrada.";
    if (error.name === "NotReadableError" || error.name === "AbortError") return "A câmera está em uso por outro programa. No OBS, tire a câmera da cena e grave só a tela.";
    return "Não foi possível abrir a câmera.";
  }

  // Texto colado na lista ou num quadro livre: os tópicos entram no mapa novo ao abrir.
  const queuedOutlines = new Map();

  function queueOutline(boardId, roots) {
    if (roots && roots.length) queuedOutlines.set(boardId, roots);
  }

  async function render(ctx, boardId) {
    const { workspace, make, clear, api, navigate, onLeave } = ctx;
    clear(workspace);
    workspace.appendChild(make("div", "loading-state", "Abrindo mapa…"));
    let data;
    try {
      data = await api.getMindmap(boardId);
    } catch (error) {
      clear(workspace);
      const empty = make("div", "empty-state");
      const back = make("button", "button button-secondary", "Voltar aos quadros");
      back.type = "button";
      back.addEventListener("click", () => navigate("boards"));
      empty.append(make("p", "", error.message), back);
      workspace.appendChild(empty);
      return;
    }
    clear(workspace);
    workspace.classList.add("wb-mode");
    const map = new MindMap({ ctx, data, boardId });
    workspace.appendChild(map.root);
    if (ctx.dockTopbar) ctx.dockTopbar(map.dock); else map.root.prepend(map.dock);
    map.mount();
    onLeave(() => {
      map.destroy();
      workspace.classList.remove("wb-mode");
    });
  }

  function MindMap(options) {
    this.o = options;
    this.ctx = options.ctx;
    this.make = options.ctx.make;
    this.api = options.ctx.api;
    this.boardId = options.boardId;
    this.boardName = options.data.board.name;
    this.role = options.data.role || "viewer";
    this.canEdit = this.role === "owner" || this.role === "editor";
    this.nodes = new Map();
    options.data.nodes.forEach((row) => { const node = fromRow(row); this.nodes.set(node.id, node); });
    const vp = options.data.viewport;
    this.view = vp ? { x: Number(vp.x), y: Number(vp.y), zoom: clamp(Number(vp.zoom) || 1, MIN_ZOOM, MAX_ZOOM) } : null;
    this.kids = new Map();
    this.pos = new Map();
    this.els = new Map();
    this.selected = null;
    this.selection = new Set();
    this.marquee = null;
    this.editing = null;
    this.history = [];
    this.future = [];
    this.dirty = new Set();
    this.saving = false;
    this.saveTimer = null;
    this.viewTimer = null;
    this.sync = navigator.onLine ? "saved" : "offline";
    this.press = null;
    this.drag = null;
    this.pan = null;
    this.spaceDown = false;
    this.listeners = [];
    this.pendingKey = "corex-mindmap-pending-" + this.boardId;
    this.dark = readLayout(this.boardId);
    this.loadPending();
    this.build();
  }

  MindMap.prototype.on = function (target, type, handler, opts) {
    target.addEventListener(type, handler, opts);
    this.listeners.push(() => target.removeEventListener(type, handler, opts));
  };

  // Estrutura da árvore

  MindMap.prototype.rootId = function () {
    for (const node of this.nodes.values()) if (!node.parentId) return node.id;
    return null;
  };

  MindMap.prototype.index = function () {
    this.kids = new Map();
    this.nodes.forEach((node) => {
      if (!node.parentId) return;
      if (!this.kids.has(node.parentId)) this.kids.set(node.parentId, []);
      this.kids.get(node.parentId).push(node.id);
    });
    this.kids.forEach((list) => list.sort((a, b) => this.nodes.get(a).sortOrder - this.nodes.get(b).sortOrder));
  };

  MindMap.prototype.children = function (id) {
    return this.kids.get(id) || [];
  };

  MindMap.prototype.visibleChildren = function (id) {
    const node = this.nodes.get(id);
    if (!node || (node.collapsed && node.parentId)) return [];
    return this.children(id);
  };

  MindMap.prototype.depth = function (id) {
    let depth = 0;
    let node = this.nodes.get(id);
    while (node && node.parentId) { depth += 1; node = this.nodes.get(node.parentId); }
    return depth;
  };

  MindMap.prototype.topAncestor = function (id) {
    let node = this.nodes.get(id);
    while (node && node.parentId && this.nodes.get(node.parentId) && this.nodes.get(node.parentId).parentId) node = this.nodes.get(node.parentId);
    return node;
  };

  MindMap.prototype.sideOf = function (id) {
    const node = this.nodes.get(id);
    if (!node || !node.parentId) return "center";
    const top = this.topAncestor(id);
    return top && top.side === "left" ? "left" : "right";
  };

  MindMap.prototype.descendants = function (id) {
    const out = [];
    const walk = (current) => this.children(current).forEach((child) => { out.push(child); walk(child); });
    walk(id);
    return out;
  };

  MindMap.prototype.shownColor = function (id) {
    const color = this.colorOf(id);
    return color === PLAIN ? PLAIN_SHOWN : color;
  };

  MindMap.prototype.colorOf = function (id) {
    let node = this.nodes.get(id);
    if (!node) return ROOT_COLOR;
    if (!node.parentId) return node.color || ROOT_COLOR;
    while (node) {
      if (node.color) return node.color;
      const parent = this.nodes.get(node.parentId);
      if (!parent || !parent.parentId) {
        const index = this.children(node.parentId).indexOf(node.id);
        return BRANCH_COLORS[Math.max(index, 0) % BRANCH_COLORS.length];
      }
      node = parent;
    }
    return BRANCH_COLORS[0];
  };

  // A fonte vem do próprio tópico ou do primeiro acima que tiver uma.
  MindMap.prototype.fontOf = function (id) {
    let node = this.nodes.get(id);
    while (node) {
      if (node.font) return node.font;
      node = node.parentId ? this.nodes.get(node.parentId) : null;
    }
    return "padrao";
  };

  MindMap.prototype.nextBranchColor = function () {
    const root = this.rootId();
    return BRANCH_COLORS[this.children(root).length % BRANCH_COLORS.length];
  };

  // Irmãos no mesmo lado (os filhos do tema central se dividem em esquerda e direita).
  MindMap.prototype.siblings = function (id) {
    const node = this.nodes.get(id);
    if (!node || !node.parentId) return [id];
    const list = this.children(node.parentId);
    const parent = this.nodes.get(node.parentId);
    if (parent.parentId) return list;
    const side = this.sideOf(id);
    return list.filter((other) => this.sideOf(other) === side);
  };

  MindMap.prototype.orderBetween = function (parentId, beforeId, afterId) {
    const a = beforeId ? this.nodes.get(beforeId).sortOrder : null;
    const b = afterId ? this.nodes.get(afterId).sortOrder : null;
    if (a === null && b === null) return 1;
    if (a === null) return b - 1;
    if (b === null) return a + 1;
    if (Math.abs(b - a) < 1e-6) {
      // Ordem muito apertada: renumera os irmãos antes de inserir.
      this.children(parentId).forEach((id, i) => { this.nodes.get(id).sortOrder = (i + 1) * 1024; });
      return (this.nodes.get(beforeId).sortOrder + this.nodes.get(afterId).sortOrder) / 2;
    }
    return (a + b) / 2;
  };

  // Histórico: cada ação compara o antes e o depois de todos os tópicos.

  MindMap.prototype.snapshot = function () {
    const snap = new Map();
    this.nodes.forEach((node, id) => snap.set(id, JSON.stringify(node)));
    return snap;
  };

  MindMap.prototype.commit = function (snap, label) {
    const before = new Map();
    const after = new Map();
    const ids = new Set([...snap.keys(), ...this.nodes.keys()]);
    ids.forEach((id) => {
      const old = snap.has(id) ? snap.get(id) : null;
      const current = this.nodes.has(id) ? JSON.stringify(this.nodes.get(id)) : null;
      if (old !== current) {
        before.set(id, old ? JSON.parse(old) : null);
        after.set(id, current ? JSON.parse(current) : null);
      }
    });
    if (!before.size) { this.renderAll(); return null; }
    const entry = { before, after, label: label || null };
    this.history.push(entry);
    if (this.history.length > HISTORY_LIMIT) this.history.shift();
    this.future = [];
    this.markDirty(after.keys());
    this.renderAll();
    this.updateHistoryButtons();
    return entry;
  };

  MindMap.prototype.change = function (mutate, label) {
    if (!this.canEdit) return null;
    const snap = this.snapshot();
    mutate();
    this.index();
    return this.commit(snap, label);
  };

  MindMap.prototype.applyStates = function (states) {
    states.forEach((value, id) => {
      if (value) this.nodes.set(id, clone(value));
      else this.nodes.delete(id);
    });
    this.markDirty(states.keys());
    this.index();
    if (this.selected && !this.nodes.has(this.selected)) this.selected = this.rootId();
    this.selection = new Set([...this.selection].filter((item) => this.nodes.has(item)));
    if (this.selected && !this.selection.size) this.selection.add(this.selected);
    this.renderAll();
  };

  MindMap.prototype.undo = function () {
    if (!this.canEdit) return;
    this.finishEditing();
    const entry = this.history.pop();
    if (!entry) return;
    this.future.push(entry);
    this.applyStates(entry.before);
    this.updateHistoryButtons();
  };

  MindMap.prototype.redo = function () {
    if (!this.canEdit) return;
    this.finishEditing();
    const entry = this.future.pop();
    if (!entry) return;
    this.history.push(entry);
    this.applyStates(entry.after);
    this.updateHistoryButtons();
  };

  MindMap.prototype.updateHistoryButtons = function () {
    this.undoButton.disabled = !this.history.length;
    this.redoButton.disabled = !this.future.length;
  };

  // Salvamento (mesmo modelo dos Quadros: fila local e envio 1 s após a última alteração)

  MindMap.prototype.loadPending = function () {
    let pending = null;
    try { pending = JSON.parse(window.localStorage.getItem(this.pendingKey) || "null"); } catch (_e) { pending = null; }
    if (!pending) return;
    Object.values(pending.upserts || {}).forEach((row) => { const node = fromRow(row); this.nodes.set(node.id, node); this.dirty.add(node.id); });
    (pending.deletes || []).forEach((id) => { this.nodes.delete(id); this.dirty.add(id); });
  };

  MindMap.prototype.storePending = function () {
    const upserts = {};
    const deletes = [];
    this.dirty.forEach((id) => {
      const node = this.nodes.get(id);
      if (node) upserts[id] = toRow(this.boardId, node);
      else deletes.push(id);
    });
    try {
      if (!deletes.length && !Object.keys(upserts).length) window.localStorage.removeItem(this.pendingKey);
      else window.localStorage.setItem(this.pendingKey, JSON.stringify({ upserts, deletes }));
    } catch (_e) {
      // Sem armazenamento local, a fila fica só em memória.
    }
  };

  MindMap.prototype.markDirty = function (ids) {
    if (!this.canEdit) return;
    for (const id of ids) this.dirty.add(id);
    this.storePending();
    this.setSync(navigator.onLine ? "saving" : "offline");
    this.scheduleSave(SAVE_DELAY);
  };

  MindMap.prototype.scheduleSave = function (delay) {
    window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.flush(), delay);
  };

  MindMap.prototype.flush = async function () {
    if (this.saving || !this.dirty.size) return;
    if (!navigator.onLine) { this.setSync("offline"); return; }
    if (this.editing) { this.scheduleSave(SAVE_DELAY); return; }
    const ids = [...this.dirty];
    this.dirty.clear();
    const upserts = [];
    const deletes = [];
    ids.forEach((id) => {
      const node = this.nodes.get(id);
      if (node) upserts.push(toRow(this.boardId, node));
      else deletes.push(id);
    });
    this.saving = true;
    this.setSync("saving");
    try {
      await this.api.saveMindmapNodes(upserts, deletes);
      this.saving = false;
      this.storePending();
      if (this.dirty.size) this.scheduleSave(SAVE_DELAY);
      else this.setSync("saved");
    } catch (error) {
      this.saving = false;
      ids.forEach((id) => this.dirty.add(id));
      this.storePending();
      if (this.sync !== "error" && navigator.onLine) this.ctx.toast(error.message, "error");
      this.setSync(navigator.onLine ? "error" : "offline");
      this.scheduleSave(5000);
    }
  };

  MindMap.prototype.setSync = function (state) {
    this.sync = state;
    if (!this.canEdit) { this.syncBadge.textContent = "Somente leitura"; this.syncBadge.dataset.state = "readonly"; return; }
    this.syncBadge.textContent = SYNC_LABELS[state];
    this.syncBadge.dataset.state = state;
  };

  MindMap.prototype.scheduleViewportSave = function () {
    window.clearTimeout(this.viewTimer);
    this.viewTimer = window.setTimeout(() => this.saveViewport(), SAVE_DELAY);
  };

  MindMap.prototype.saveViewport = function () {
    if (!navigator.onLine || !this.view) return;
    this.api.saveBoardViewport(this.boardId, this.view).catch(() => {});
  };

  // Montagem da tela

  MindMap.prototype.iconButton = function (icon, title, handler) {
    const button = this.make("button", "wb-icon-button", icon);
    button.type = "button";
    button.title = title;
    button.setAttribute("aria-label", title);
    button.addEventListener("click", handler);
    return button;
  };

  MindMap.prototype.build = function () {
    const make = this.make;
    this.root = make("div", "wb-root mm-app");
    this.stage = make("div", "wb-stage mm-stage");
    this.stage.tabIndex = 0;
    this.stage.setAttribute("role", "application");
    this.stage.setAttribute("aria-label", "Mapa mental");
    this.world = make("div", "mm-world");
    this.links = svgEl("svg", { class: "mm-links", width: 1, height: 1 });
    this.layer = make("div", "mm-nodes");
    this.world.append(this.links, this.layer);
    this.stage.appendChild(this.world);
    this.root.appendChild(this.stage);

    const header = make("div", "wb-panel wb-header");
    const back = make("button", "wb-icon-button", "←");
    back.type = "button";
    back.title = "Voltar aos quadros";
    back.addEventListener("click", () => this.ctx.navigate("boards"));
    this.nameButton = make("button", "wb-name", this.boardName);
    this.nameButton.type = "button";
    this.nameButton.title = this.canEdit ? "Renomear mapa" : this.boardName;
    if (this.canEdit) this.nameButton.addEventListener("click", () => this.editName());
    this.syncBadge = make("span", "wb-sync");
    header.append(back, make("span", "badge neutral mm-kind", "Mapa mental"), this.nameButton, this.syncBadge);
    const presentButton = this.iconButton("Apresentar", "Apresentar o mapa em tela cheia, sem os controles", () => this.startPresentation());
    presentButton.classList.add("mm-text-button");
    header.appendChild(presentButton);
    const recordButton = this.iconButton("Gravar", "Modo gravação: a câmera em tela cheia com o mapa por cima", () => this.startRecording());
    recordButton.classList.add("mm-text-button");
    header.appendChild(recordButton);
    this.layoutButton = this.iconButton("", "Trocar entre o modelo claro e o escuro", () => this.setDark(!this.dark));
    this.layoutButton.classList.add("mm-text-button");
    header.appendChild(this.layoutButton);
    this.paintLayout();
    const exportButton = this.iconButton("Exportar", "Exportar o mapa como OPML", () => this.exportOpml());
    exportButton.classList.add("mm-text-button");
    header.appendChild(exportButton);
    if (this.canEdit) {
      const importButton = this.iconButton("Importar", "Importar um OPML neste mapa (entra abaixo do tópico selecionado)", () => this.importOpml());
      importButton.classList.add("mm-text-button");
      header.appendChild(importButton);
      this.themeButton = this.iconButton("Temas", "Aplicar um tema de cores ao mapa", () => this.openThemePicker());
      this.themeButton.classList.add("mm-text-button");
      header.appendChild(this.themeButton);
    }

    const historyPanel = make("div", "wb-panel wb-history");
    this.undoButton = this.iconButton("↶", "Desfazer (Ctrl+Z)", () => this.undo());
    this.redoButton = this.iconButton("↷", "Refazer (Ctrl+Y)", () => this.redo());
    const selectAll = this.iconButton("⬚", "Selecionar tudo (Ctrl+A)", () => this.selectAll());
    historyPanel.append(this.undoButton, this.redoButton, selectAll);
    if (!this.canEdit) historyPanel.hidden = true;

    this.bar = make("div", "wb-panel wb-toolbar mm-bar");
    this.popover = make("div", "wb-panel mm-popover");
    this.popover.hidden = true;

    const zoomPanel = make("div", "wb-panel wb-zoom");
    const zoomOut = this.iconButton("−", "Diminuir zoom (Ctrl+-)", () => this.stepZoom(-1));
    this.zoomLabel = make("span", "wb-zoom-label mm-zoom-label", "100%");
    const zoomIn = this.iconButton("+", "Aumentar zoom (Ctrl+=)", () => this.stepZoom(1));
    const center = this.iconButton("◎", "Centralizar no tema (Ctrl+0)", () => this.centerRoot());
    const fit = this.iconButton("⤢", "Enquadrar o mapa", () => this.fitAll());
    zoomPanel.append(zoomOut, this.zoomLabel, zoomIn, center, fit);

    const layers = make("div", "wb-panel mm-layers");
    const collapseAll = this.iconButton("Recolher tudo", "Recolher todos os ramos, deixando só a primeira camada", () => this.setLayer(1));
    collapseAll.classList.add("mm-text-button");
    this.layerLess = this.iconButton("−", "Recolher a camada mais profunda", () => this.setLayer(this.visibleLayer() - 1));
    this.layerLabel = make("span", "wb-zoom-label mm-layer-label", "Camada 1");
    this.layerLabel.title = "Camadas visíveis no mapa";
    this.layerMore = this.iconButton("+", "Expandir a próxima camada", () => this.setLayer(this.visibleLayer() + 1));
    const expandAll = this.iconButton("Expandir tudo", "Expandir todos os ramos", () => this.setLayer(this.layerCount()));
    expandAll.classList.add("mm-text-button");
    layers.append(collapseAll, this.layerLess, this.layerLabel, this.layerMore, expandAll);

    this.presentExit = make("div", "mm-present-exit");
    this.presentExit.hidden = true;
    const exit = make("button", "mm-present-exit-button", "Sair da apresentação");
    exit.type = "button";
    exit.addEventListener("click", () => this.stopPresentation());
    this.presentExit.append(exit, make("span", "mm-present-exit-hint", "← → camadas · Home recolhe · End expande · Esc sai"));

    this.dock = make("div", "wb-dock");
    this.dock.append(header, historyPanel, layers);
    this.buildRecording();
    this.root.append(this.bar, this.popover, zoomPanel, this.presentExit, this.recPanel);
  };

  MindMap.prototype.paintLayout = function () {
    this.root.classList.toggle("mm-dark", this.dark);
    this.layoutButton.textContent = this.dark ? "Modelo claro" : "Modelo escuro";
  };

  MindMap.prototype.setDark = function (dark) {
    this.finishEditing();
    this.dark = dark;
    try { window.localStorage.setItem(LAYOUT_KEY + this.boardId, dark ? "escuro" : "claro"); } catch (_e) { /* sem armazenamento local */ }
    this.paintLayout();
    this.renderAll();
    this.fitAll();
    this.stage.focus({ preventScroll: true });
  };

  // Número do ramo principal no modelo escuro: lado direito de cima para baixo, depois o esquerdo.
  // Título que já começa com número fica sem.
  MindMap.prototype.branchNumber = function (id) {
    if (/^\s*\d/.test(this.nodes.get(id).text)) return "";
    const all = this.children(this.rootId());
    const ordered = all.filter((kid) => this.sideOf(kid) !== "left").concat(all.filter((kid) => this.sideOf(kid) === "left"));
    return String(ordered.indexOf(id) + 1).padStart(2, "0") + ".";
  };

  MindMap.prototype.mount = function () {
    this.index();
    this.on(this.stage, "pointerdown", (e) => this.onPointerDown(e));
    this.on(window, "pointermove", (e) => this.onPointerMove(e));
    this.on(window, "pointerup", (e) => this.onPointerUp(e));
    this.on(window, "pointercancel", (e) => this.onPointerUp(e));
    this.on(this.stage, "wheel", (e) => this.onWheel(e), { passive: false });
    this.on(this.stage, "dblclick", (e) => this.onDoubleClick(e));
    this.on(document, "keydown", (e) => this.onKeyDown(e));
    this.on(document, "keyup", (e) => { if (e.key === " ") { this.spaceDown = false; this.stage.classList.remove("is-space"); } });
    this.on(document, "paste", (e) => this.onPaste(e));
    this.on(document, "fullscreenchange", () => this.onFullscreenChange());
    this.on(this.root, "mousemove", () => this.showPresentExit());
    this.on(document, "pointerdown", (e) => {
      if (!this.popover.contains(e.target) && !this.bar.contains(e.target) && !(this.themeButton && this.themeButton.contains(e.target))) this.popover.hidden = true;
    });
    this.on(window, "online", () => { this.setSync(this.dirty.size ? "saving" : "saved"); this.scheduleSave(0); });
    this.on(window, "offline", () => this.setSync("offline"));
    this.on(window, "resize", () => this.updateView(true));
    this.on(window, "beforeunload", () => this.storePending());
    this.renderAll();
    if (!this.view) {
      const rect = this.stage.getBoundingClientRect();
      this.view = { x: -rect.width / 2, y: -rect.height / 2, zoom: 1 };
      this.centerRoot(true);
    }
    this.updateView(true);
    this.updateHistoryButtons();
    this.setSync(this.sync);
    if (this.dirty.size) this.scheduleSave(0);
    const root = this.rootId();
    this.select(root);
    this.stage.focus({ preventScroll: true });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (this.root.isConnected && !this.editing) this.renderAll(); });
    // Fonte que chega depois muda o tamanho dos tópicos: refaz o layout.
    if (document.fonts && document.fonts.addEventListener) this.on(document.fonts, "loadingdone", () => { if (!this.editing) this.renderAll(); });
    const queued = queuedOutlines.get(this.boardId);
    queuedOutlines.delete(this.boardId);
    if (queued && this.canEdit && root) {
      this.insertOutline(root, queued);
      this.select(root);
      this.fitAll();
      return;
    }
    // Mapa recém-criado: o tema central já abre em edição.
    if (this.canEdit && this.nodes.size === 1 && root) this.startEditing(root, { selectAll: true });
  };

  MindMap.prototype.destroy = function () {
    if (this.presenting) this.stopPresentation();
    this.stopCamera();
    this.finishEditing();
    this.listeners.splice(0).forEach((off) => off());
    window.clearTimeout(this.viewTimer);
    this.saveViewport();
    window.clearTimeout(this.saveTimer);
    if (this.dirty.size) { this.storePending(); this.flush(); }
  };

  MindMap.prototype.editName = function () {
    const input = this.make("input", "wb-name-input");
    input.value = this.boardName;
    input.maxLength = 120;
    this.nameButton.replaceWith(input);
    input.focus();
    input.select();
    let done = false;
    const finish = async (save) => {
      if (done) return;
      done = true;
      const value = input.value.trim();
      input.replaceWith(this.nameButton);
      if (!save || !value || value === this.boardName) return;
      const previous = this.boardName;
      this.boardName = value;
      this.nameButton.textContent = value;
      try {
        await this.api.renameBoard(this.boardId, value);
      } catch (error) {
        this.boardName = previous;
        this.nameButton.textContent = previous;
        this.ctx.toast(error.message, "error");
      }
    };
    input.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") finish(true);
      if (e.key === "Escape") finish(false);
    });
    input.addEventListener("blur", () => finish(true));
  };

  // Desenho

  MindMap.prototype.nodeElement = function (id) {
    let el = this.els.get(id);
    if (el) return el;
    el = this.make("div", "mm-node");
    el.dataset.id = id;
    el.setAttribute("role", "treeitem");
    const markers = this.make("span", "mm-markers");
    const text = this.make("span", "mm-text");
    const note = this.make("button", "mm-note-icon", "≡");
    note.type = "button";
    note.title = "Nota do tópico";
    note.tabIndex = -1;
    note.addEventListener("pointerdown", (e) => e.stopPropagation());
    note.addEventListener("click", (e) => { e.stopPropagation(); this.select(id); this.openNote(id); });
    const toggle = this.make("button", "mm-toggle");
    toggle.type = "button";
    toggle.tabIndex = -1;
    toggle.addEventListener("pointerdown", (e) => e.stopPropagation());
    toggle.addEventListener("click", (e) => { e.stopPropagation(); this.toggleCollapse(id); });
    const add = this.make("button", "mm-add", "+");
    add.type = "button";
    add.tabIndex = -1;
    add.title = "Adicionar tópico filho (Tab)";
    add.addEventListener("pointerdown", (e) => e.stopPropagation());
    add.addEventListener("click", (e) => { e.stopPropagation(); this.addChild(id, "right"); });
    // Só o tema central mostra este segundo +, do lado esquerdo.
    const addLeft = this.make("button", "mm-add mm-add-left", "+");
    addLeft.type = "button";
    addLeft.tabIndex = -1;
    addLeft.title = "Adicionar tópico à esquerda";
    addLeft.addEventListener("pointerdown", (e) => e.stopPropagation());
    addLeft.addEventListener("click", (e) => { e.stopPropagation(); this.addChild(id, "left"); });
    el.append(markers, text, note, toggle, add, addLeft);
    el._parts = { markers, text, note, toggle, add, addLeft };
    this.layer.appendChild(el);
    this.els.set(id, el);
    return el;
  };

  MindMap.prototype.paintNode = function (id) {
    const node = this.nodes.get(id);
    const el = this.nodeElement(id);
    const parts = el._parts;
    const depth = this.depth(id);
    const side = this.sideOf(id);
    const kids = this.children(id);
    el.className = "mm-node " + (depth === 0 ? "mm-root" : depth === 1 ? "mm-l1" : "mm-ln");
    el.classList.toggle("is-bold", node.bold);
    const font = this.fontOf(id);
    if (font !== "padrao") el.classList.add("cx-font-" + font);
    if (node.fontSize) el.classList.add("mm-size-" + node.fontSize);
    el.classList.toggle("is-selected", this.selection.has(id));
    el.classList.toggle("is-editing", Boolean(this.editing && this.editing.id === id));
    el.classList.toggle("has-toggle", Boolean(kids.length && depth > 0));
    el.dataset.side = side;
    const plain = this.colorOf(id) === PLAIN;
    el.classList.toggle("mm-plain", plain);
    el.style.setProperty("--mm-color", this.shownColor(id));
    const number = this.dark && depth === 1 ? this.branchNumber(id) : "";
    if (number) parts.text.dataset.number = number;
    else delete parts.text.dataset.number;
    if (depth === 0 && !plain && !this.dark) el.style.color = readableOn(this.colorOf(id));
    else el.style.color = "";
    el.setAttribute("aria-label", node.text || "Tópico sem texto");
    if (!(this.editing && this.editing.id === id)) parts.text.textContent = node.text;
    parts.text.classList.toggle("is-empty", !node.text);
    parts.markers.textContent = "";
    ["priority", "status", "flag"].forEach((group) => {
      const value = node.markers && node.markers[group];
      if (value === undefined || value === null) return;
      const def = MARKERS[group].find((item) => item.value === value);
      if (!def) return;
      const chip = this.make("span", "mm-marker");
      chip.appendChild(markerIcon(group, value));
      chip.title = def.label;
      parts.markers.appendChild(chip);
    });
    parts.markers.hidden = !parts.markers.childNodes.length;
    parts.note.hidden = !node.note;
    parts.toggle.hidden = !(kids.length && depth > 0);
    if (kids.length) {
      parts.toggle.classList.toggle("is-open", !node.collapsed);
      parts.toggle.textContent = node.collapsed ? String(this.descendants(id).length) : "−";
      parts.toggle.title = node.collapsed ? "Expandir ramo (Espaço)" : "Recolher ramo (Espaço)";
    }
    parts.add.hidden = !(this.canEdit && this.selected === id && this.selection.size === 1 && !this.editing);
    parts.addLeft.hidden = parts.add.hidden || Boolean(this.nodes.get(id).parentId);
  };

  MindMap.prototype.renderAll = function () {
    this.index();
    const visible = new Set();
    const root = this.rootId();
    const walk = (id) => {
      visible.add(id);
      this.visibleChildren(id).forEach(walk);
    };
    if (root) walk(root);
    this.els.forEach((el, id) => {
      if (!visible.has(id)) { el.remove(); this.els.delete(id); }
    });
    visible.forEach((id) => this.paintNode(id));
    this.layout(visible);
    this.renderBar();
    this.updateLayers();
  };

  // Camadas: a camada 1 são os ramos ligados ao tema central; a 2, os filhos deles, e assim por diante.

  MindMap.prototype.layerCount = function () {
    let max = 1;
    const walk = (id, depth) => {
      max = Math.max(max, depth);
      this.children(id).forEach((child) => walk(child, depth + 1));
    };
    const root = this.rootId();
    if (root) walk(root, 0);
    return max;
  };

  MindMap.prototype.visibleLayer = function () {
    let max = 1;
    const walk = (id, depth) => {
      max = Math.max(max, depth);
      this.visibleChildren(id).forEach((child) => walk(child, depth + 1));
    };
    const root = this.rootId();
    if (root) walk(root, 0);
    return max;
  };

  MindMap.prototype.updateLayers = function () {
    if (!this.layerLabel) return;
    const total = this.layerCount();
    const shown = this.visibleLayer();
    this.layerLabel.textContent = "Camada " + shown + " de " + total;
    this.layerLess.disabled = shown <= 1;
    this.layerMore.disabled = shown >= total;
  };

  // Mostra até a camada indicada: recolhe os tópicos dessa camada e das mais fundas, expande os de cima.
  MindMap.prototype.setLayer = function (layer) {
    const root = this.rootId();
    if (!root) return;
    this.finishEditing();
    const target = Math.max(1, Math.min(layer, this.layerCount()));
    const apply = () => {
      const walk = (id, depth) => {
        const node = this.nodes.get(id);
        const kids = this.children(id);
        if (node.parentId) node.collapsed = kids.length > 0 && depth >= target;
        kids.forEach((child) => walk(child, depth + 1));
      };
      walk(root, 0);
    };
    if (this.canEdit) this.change(apply);
    else { apply(); this.renderAll(); }
    if (this.selected && !this.els.has(this.selected)) {
      let id = this.selected;
      while (id && !this.els.has(id)) { const node = this.nodes.get(id); id = node ? node.parentId : null; }
      this.select(id || root);
    }
  };

  MindMap.prototype.layout = function (visibleSet) {
    const root = this.rootId();
    if (!root) return;
    const visible = visibleSet || new Set(this.els.keys());
    const hGap = this.dark ? 72 : H_GAP;
    const vGap = this.dark ? 18 : V_GAP;
    const hGapRoot = this.dark ? 110 : H_GAP;
    const vGapRoot = this.dark ? 72 : V_GAP_ROOT;
    const size = new Map();
    visible.forEach((id) => {
      const el = this.els.get(id);
      size.set(id, { w: el.offsetWidth, h: el.offsetHeight });
    });
    const sub = new Map();
    const subtree = (id) => {
      const kids = this.visibleChildren(id);
      const own = size.get(id).h;
      if (!kids.length) { sub.set(id, own); return own; }
      const gap = this.nodes.get(id).parentId ? vGap : vGapRoot;
      const total = kids.reduce((sum, kid) => sum + subtree(kid), 0) + gap * (kids.length - 1);
      const value = Math.max(own, total);
      sub.set(id, value);
      return value;
    };
    this.pos = new Map();
    const place = (id, edgeX, centerY, dir) => {
      const s = size.get(id);
      const x = dir === "right" ? edgeX : edgeX - s.w;
      this.pos.set(id, { x, y: centerY - s.h / 2, w: s.w, h: s.h, dir });
      const kids = this.visibleChildren(id);
      if (!kids.length) return;
      const total = kids.reduce((sum, kid) => sum + sub.get(kid), 0) + vGap * (kids.length - 1);
      let cursor = centerY - total / 2;
      kids.forEach((kid) => {
        const h = sub.get(kid);
        place(kid, dir === "right" ? x + s.w + hGap : x - hGap, cursor + h / 2, dir);
        cursor += h + vGap;
      });
    };
    const rs = size.get(root);
    this.pos.set(root, { x: -rs.w / 2, y: -rs.h / 2, w: rs.w, h: rs.h, dir: "center" });
    const rootKids = this.visibleChildren(root);
    ["right", "left"].forEach((side) => {
      const list = rootKids.filter((id) => (this.nodes.get(id).side === "left" ? "left" : "right") === side);
      if (!list.length) return;
      list.forEach((id) => subtree(id));
      const total = list.reduce((sum, id) => sum + sub.get(id), 0) + vGapRoot * (list.length - 1);
      let cursor = -total / 2;
      list.forEach((id) => {
        const h = sub.get(id);
        place(id, side === "right" ? rs.w / 2 + hGapRoot : -rs.w / 2 - hGapRoot, cursor + h / 2, side);
        cursor += h + vGapRoot;
      });
    });
    this.pos.forEach((p, id) => {
      const el = this.els.get(id);
      el.style.transform = "translate(" + Math.round(p.x) + "px, " + Math.round(p.y) + "px)";
    });
    this.drawLinks();
  };

  MindMap.prototype.drawLinks = function () {
    while (this.links.firstChild) this.links.removeChild(this.links.firstChild);
    this.pos.forEach((c, id) => {
      const node = this.nodes.get(id);
      if (!node.parentId) return;
      const p = this.pos.get(node.parentId);
      if (!p) return;
      const right = c.dir === "right";
      const inset = this.recording || this.dark ? 0 : 6;
      const sx = p.dir === "center" ? (right ? p.x + p.w - inset : p.x + inset) : (right ? p.x + p.w : p.x);
      const sy = p.y + p.h / 2;
      const ex = right ? c.x : c.x + c.w;
      const ey = c.y + c.h / 2;
      const dx = (ex - sx) / 2;
      const depth = this.depth(id);
      const path = svgEl("path", {
        d: this.dark && p.dir === "center" && (ey < p.y || ey > p.y + p.h)
          ? this.rootCurve(p, ex, ey, right)
          : "M" + sx + " " + sy + " C" + (sx + dx) + " " + sy + " " + (ex - dx) + " " + ey + " " + ex + " " + ey,
        fill: "none",
        stroke: this.shownColor(id),
        "stroke-width": depth === 1 ? 2 : depth === 2 ? 1.5 : 1,
        "stroke-linecap": "round",
      });
      path.style.setProperty("--mm-color", this.shownColor(id));
      this.links.appendChild(path);
    });
  };

  // Modelo escuro: o ramo acima ou abaixo do tema central sai do topo ou da base dele.
  MindMap.prototype.rootCurve = function (p, ex, ey, right) {
    const sx = right ? p.x + p.w - Math.min(p.w * 0.3, 90) : p.x + Math.min(p.w * 0.3, 90);
    const sy = ey < p.y ? p.y : p.y + p.h;
    return "M" + sx + " " + sy + " C" + (sx + (ex - sx) * 0.3) + " " + (sy + (ey - sy) * 0.3) + " " + (sx + (ex - sx) * 0.4) + " " + ey + " " + ex + " " + ey;
  };

  // Vista

  MindMap.prototype.toWorld = function (clientX, clientY) {
    const rect = this.stage.getBoundingClientRect();
    return { x: (clientX - rect.left) / this.view.zoom + this.view.x, y: (clientY - rect.top) / this.view.zoom + this.view.y };
  };

  MindMap.prototype.updateView = function (skipSave) {
    const z = this.view.zoom;
    this.world.style.transform = "scale(" + z + ") translate(" + -this.view.x + "px, " + -this.view.y + "px)";
    let gap = this.dark ? 48 : 24;
    while (gap * z < 12) gap *= 4;
    while (gap * z > 96) gap /= 4;
    const size = gap * z;
    this.stage.style.backgroundSize = size + "px " + size + "px";
    this.stage.style.backgroundPosition = (-this.view.x * z % size) + "px " + (-this.view.y * z % size) + "px";
    this.zoomLabel.textContent = Math.round(z * 100) + "%";
    if (!skipSave) this.scheduleViewportSave();
  };

  MindMap.prototype.zoomAt = function (zoom, sx, sy) {
    const next = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
    const wx = sx / this.view.zoom + this.view.x;
    const wy = sy / this.view.zoom + this.view.y;
    this.view.zoom = next;
    this.view.x = wx - sx / next;
    this.view.y = wy - sy / next;
    this.updateView();
  };

  MindMap.prototype.stepZoom = function (direction) {
    const z = this.view.zoom;
    const next = direction > 0
      ? ZOOM_STEPS.find((step) => step > z + 0.001) || MAX_ZOOM
      : ZOOM_STEPS.slice().reverse().find((step) => step < z - 0.001) || MIN_ZOOM;
    const rect = this.stage.getBoundingClientRect();
    this.zoomAt(next, rect.width / 2, rect.height / 2);
  };

  MindMap.prototype.centerOn = function (wx, wy, skipSave) {
    const rect = this.stage.getBoundingClientRect();
    this.view.x = wx - rect.width / 2 / this.view.zoom;
    this.view.y = wy - rect.height / 2 / this.view.zoom;
    this.updateView(skipSave);
  };

  MindMap.prototype.centerRoot = function (skipSave) {
    const p = this.pos.get(this.rootId());
    if (p) this.centerOn(p.x + p.w / 2, p.y + p.h / 2, skipSave);
  };

  MindMap.prototype.fitAll = function () {
    if (!this.pos.size) return;
    let x1 = Infinity; let y1 = Infinity; let x2 = -Infinity; let y2 = -Infinity;
    this.pos.forEach((p) => { x1 = Math.min(x1, p.x); y1 = Math.min(y1, p.y); x2 = Math.max(x2, p.x + p.w); y2 = Math.max(y2, p.y + p.h); });
    const rect = this.stage.getBoundingClientRect();
    const pad = 80;
    this.view.zoom = clamp(Math.min((rect.width - pad * 2) / Math.max(x2 - x1, 1), (rect.height - pad * 2) / Math.max(y2 - y1, 1)), MIN_ZOOM, this.recording ? 2 : 1);
    this.centerOn((x1 + x2) / 2, (y1 + y2) / 2);
  };

  MindMap.prototype.ensureVisible = function (id) {
    const p = this.pos.get(id);
    if (!p) return;
    const rect = this.stage.getBoundingClientRect();
    const z = this.view.zoom;
    const sx = (p.x - this.view.x) * z;
    const sy = (p.y - this.view.y) * z;
    const margin = 60;
    if (sx < margin || sy < margin || sx + p.w * z > rect.width - margin || sy + p.h * z > rect.height - margin) {
      this.centerOn(p.x + p.w / 2, p.y + p.h / 2);
    }
  };

  // Seleção e barra de ações

  // Seleção: um tópico principal (this.selected) e o conjunto marcado (this.selection).
  // Shift+clique soma ou tira um tópico; Shift+arrastar no fundo marca uma área; Ctrl+A marca tudo.
  MindMap.prototype.select = function (id, opts) {
    const before = new Set(this.selection);
    const valid = id && this.nodes.has(id) ? id : null;
    if (opts && opts.toggle && valid) {
      if (this.selection.has(valid) && this.selection.size > 1) {
        this.selection.delete(valid);
        if (this.selected === valid) this.selected = [...this.selection].pop();
      } else {
        this.selection.add(valid);
        this.selected = valid;
      }
    } else {
      this.selection = new Set(valid ? [valid] : []);
      this.selected = valid;
    }
    this.repaintSelection(before);
  };

  MindMap.prototype.selectMany = function (ids, add) {
    const before = new Set(this.selection);
    const list = ids.filter((item) => this.nodes.has(item));
    if (!add) this.selection = new Set();
    list.forEach((item) => this.selection.add(item));
    if (list.length) this.selected = list[list.length - 1];
    else if (!this.selection.size) this.selected = null;
    this.repaintSelection(before);
  };

  MindMap.prototype.selectAll = function () {
    this.finishEditing();
    this.selectMany([...this.els.keys()], false);
    this.stage.focus({ preventScroll: true });
  };

  MindMap.prototype.repaintSelection = function (before) {
    new Set([...before, ...this.selection]).forEach((item) => { if (this.els.has(item)) this.paintNode(item); });
    this.popover.hidden = true;
    this.renderBar();
  };

  MindMap.prototype.selectedIds = function () {
    return [...this.selection].filter((item) => this.nodes.has(item));
  };

  MindMap.prototype.renderBar = function () {
    const bar = this.bar;
    bar.textContent = "";
    const id = this.selected;
    const node = id ? this.nodes.get(id) : null;
    if (!node) {
      bar.appendChild(this.make("span", "mm-hint", this.canEdit ? "Selecione um tópico. Tab cria filho, Enter cria irmão." : "Selecione um tópico para ver a nota."));
      return;
    }
    const isRoot = !node.parentId;
    const kids = this.children(id).length;
    const add = (button) => bar.appendChild(button);
    const sep = () => bar.appendChild(this.make("span", "wb-sep"));
    const many = this.selectedIds();
    if (many.length > 1) {
      bar.appendChild(this.make("span", "mm-hint", many.length + " tópicos"));
      if (this.canEdit) {
        sep();
        const fontButton = this.iconButton("Aa", "Fonte", () => this.openFontPicker(many));
        fontButton.classList.add("mm-font-button");
        add(fontButton);
        add(this.iconButton("A↕", "Tamanho da fonte", () => this.openSizePicker(many)));
        const allBold = many.every((item) => this.nodes.get(item).bold);
        const bold = this.iconButton("B", "Negrito", () => this.change(() => { many.forEach((item) => { this.nodes.get(item).bold = !allBold; }); }));
        bold.classList.add("mm-bold-button");
        bold.classList.toggle("active", allBold);
        add(bold);
      }
      sep();
      add(this.iconButton("✕", "Limpar seleção (Esc)", () => this.select(null)));
      return;
    }
    if (this.canEdit) {
      if (isRoot) {
        add(this.iconButton("⇠", "Adicionar tópico à esquerda", () => this.addChild(id, "left")));
        add(this.iconButton("⇢", "Adicionar tópico à direita (Tab)", () => this.addChild(id, "right")));
      } else add(this.iconButton("＋", "Adicionar filho (Tab)", () => this.addChild(id)));
      if (!isRoot) add(this.iconButton("↧", "Adicionar irmão (Enter)", () => this.addSibling(id, 1)));
      sep();
      {
        const color = this.iconButton("", isRoot ? "Cor do tema central" : "Cor do ramo", () => this.openColorPicker(id));
        const dot = this.make("span", "mm-color-dot");
        dot.style.background = this.shownColor(id);
        if (this.colorOf(id) === PLAIN) dot.classList.add("mm-color-dot-plain");
        color.appendChild(dot);
        add(color);
      }
      const fontButton = this.iconButton("Aa", "Fonte", () => this.openFontPicker(id));
      fontButton.classList.add("mm-font-button", "cx-font-" + this.fontOf(id));
      add(fontButton);
      add(this.iconButton("A↕", "Tamanho da fonte", () => this.openSizePicker([id])));
      const bold = this.iconButton("B", "Negrito", () => this.change(() => { node.bold = !node.bold; }));
      bold.classList.add("mm-bold-button");
      bold.classList.toggle("active", node.bold);
      add(bold);
      ["priority", "status", "flag"].forEach((group, index) => {
        if (index) sep();
        const current = (node.markers || {})[group];
        MARKERS[group].forEach((def) => {
          const active = def.value === current;
          const button = this.iconButton("", MARKER_TITLES[group] + ": " + def.label + (active ? " (clique para remover)" : ""), () => this.setMarker(id, group, active ? null : def.value));
          button.appendChild(markerIcon(group, def.value, true));
          button.classList.add("mm-marker-button");
          button.classList.toggle("active", active);
          add(button);
        });
      });
      if (this.depth(id) === 1) add(this.iconButton("⇄", this.sideOf(id) === "left" ? "Mover ramo para a direita" : "Mover ramo para a esquerda", () => this.setSide(id, this.sideOf(id) === "left" ? "right" : "left")));
      sep();
    }
    if (kids && !isRoot) add(this.iconButton(node.collapsed ? "▸" : "▾", node.collapsed ? "Expandir ramo (Espaço)" : "Recolher ramo (Espaço)", () => this.toggleCollapse(id)));
    const note = this.iconButton("≡", node.note ? "Ver nota" : "Adicionar nota", () => this.openNote(id));
    note.classList.toggle("active", Boolean(node.note));
    if (this.canEdit || node.note) add(note);
    if (this.canEdit && !isRoot) add(this.iconButton("🗑", "Excluir tópico e ramo (Delete)", () => this.deleteNode(id)));
  };

  MindMap.prototype.openColorPicker = function (id) {
    const pop = this.popover;
    pop.textContent = "";
    const node = this.nodes.get(id);
    pop.appendChild(this.make("p", "wb-popover-title", node.parentId ? "Cor do ramo" : "Cor do tema central"));
    const row = this.make("div", "mm-swatches");
    BRANCH_COLORS.concat([ROOT_COLOR]).forEach((color) => {
      const b = this.make("button", "wb-swatch" + ((node.color || (node.parentId ? null : ROOT_COLOR)) === color ? " active" : ""));
      b.type = "button";
      b.title = color;
      b.style.background = color;
      b.addEventListener("click", () => { pop.hidden = true; this.change(() => { node.color = color; }); });
      row.appendChild(b);
    });
    pop.appendChild(row);
    const auto = this.make("button", "wb-menu-item", node.parentId ? "Usar a cor do ramo acima" : "Usar a cor padrão");
    auto.type = "button";
    auto.addEventListener("click", () => { pop.hidden = true; this.change(() => { node.color = null; }); });
    if (this.depth(id) !== 1) pop.appendChild(auto);
    pop.hidden = false;
  };

  MindMap.prototype.openThemePicker = function () {
    const pop = this.popover;
    if (!pop.hidden && pop.firstChild && pop.firstChild.textContent === "Temas de cores") { pop.hidden = true; return; }
    pop.textContent = "";
    pop.appendChild(this.make("p", "wb-popover-title", "Temas de cores"));
    THEMES.forEach((theme) => {
      const b = this.make("button", "wb-menu-item mm-theme-option");
      b.type = "button";
      b.appendChild(this.make("span", "", theme.name));
      const chips = this.make("span", "mm-theme-chips");
      [theme.root].concat(theme.branches.slice(0, 5)).forEach((color) => {
        const chip = this.make("span", "mm-theme-chip" + (color === PLAIN ? " mm-theme-chip-plain" : ""));
        if (color !== PLAIN) chip.style.background = color;
        chips.appendChild(chip);
      });
      b.appendChild(chips);
      b.addEventListener("click", () => { pop.hidden = true; this.applyTheme(theme); });
      pop.appendChild(b);
    });
    pop.hidden = false;
  };

  // Um único Desfazer volta tudo: as cores escolhidas à mão também são trocadas.
  MindMap.prototype.applyTheme = function (theme) {
    const root = this.rootId();
    if (!root) return;
    this.change(() => {
      this.nodes.forEach((node) => { node.color = null; });
      this.nodes.get(root).color = theme.root;
      this.children(root).forEach((id, i) => { this.nodes.get(id).color = theme.branches[i % theme.branches.length]; });
    });
  };

  MindMap.prototype.openFontPicker = function (target) {
    const pop = this.popover;
    pop.textContent = "";
    const ids = (Array.isArray(target) ? target : [target]).filter((item) => this.nodes.has(item));
    if (!ids.length) return;
    const nodes = ids.map((item) => this.nodes.get(item));
    const fonts = new Set(ids.map((item) => this.fontOf(item)));
    const current = fonts.size === 1 ? [...fonts][0] : null;
    const single = ids.length === 1 ? nodes[0] : null;
    pop.appendChild(this.make("p", "wb-popover-title", single ? (single.parentId ? "Fonte do ramo" : "Fonte do mapa") : "Fonte dos " + ids.length + " tópicos"));
    const list = this.make("div", "mm-font-list");
    FONTS.forEach((font) => {
      const b = this.make("button", "wb-menu-item mm-font-option cx-font-" + font.id + (current === font.id ? " active" : ""), font.label);
      b.type = "button";
      b.addEventListener("click", () => { pop.hidden = true; this.change(() => { nodes.forEach((node) => { node.font = font.id; }); }); });
      list.appendChild(b);
    });
    pop.appendChild(list);
    if (nodes.some((node) => node.parentId)) {
      const inherit = this.make("button", "wb-menu-item", "Usar a fonte do tópico acima");
      inherit.type = "button";
      inherit.addEventListener("click", () => { pop.hidden = true; this.change(() => { nodes.forEach((node) => { if (node.parentId) node.font = null; }); }); });
      pop.appendChild(inherit);
    }
    if (single && !single.parentId) pop.appendChild(this.make("p", "mm-popover-hint", "Vale para todos os tópicos que não têm fonte própria."));
    pop.hidden = false;
  };

  MindMap.prototype.openSizePicker = function (target) {
    const pop = this.popover;
    pop.textContent = "";
    const ids = target.filter((item) => this.nodes.has(item));
    if (!ids.length) return;
    const nodes = ids.map((item) => this.nodes.get(item));
    const sizes = new Set(nodes.map((node) => node.fontSize || "normal"));
    const current = sizes.size === 1 ? [...sizes][0] : null;
    pop.appendChild(this.make("p", "wb-popover-title", ids.length === 1 ? "Tamanho da fonte" : "Tamanho dos " + ids.length + " tópicos"));
    const list = this.make("div", "mm-font-list");
    SIZES.forEach((size) => {
      const b = this.make("button", "wb-menu-item mm-size-option mm-size-sample-" + size.id + (current === size.id ? " active" : ""), size.label);
      b.type = "button";
      b.addEventListener("click", () => { pop.hidden = true; this.change(() => { nodes.forEach((node) => { node.fontSize = size.id === "normal" ? null : size.id; }); }); });
      list.appendChild(b);
    });
    pop.appendChild(list);
    pop.hidden = false;
  };

  MindMap.prototype.cycleMarker = function (id, group) {
    const node = this.nodes.get(id);
    const list = MARKERS[group];
    const current = (node.markers || {})[group];
    const index = list.findIndex((item) => item.value === current);
    const next = index + 1 < list.length ? list[index + 1].value : null;
    this.change(() => {
      const markers = Object.assign({}, node.markers || {});
      if (next === null) delete markers[group];
      else markers[group] = next;
      node.markers = markers;
    });
  };

  MindMap.prototype.setMarker = function (id, group, value) {
    const node = this.nodes.get(id);
    if (!node) return;
    this.change(() => {
      const markers = Object.assign({}, node.markers || {});
      if (value === null) delete markers[group];
      else markers[group] = value;
      node.markers = markers;
    });
  };

  MindMap.prototype.openNote = function (id) {
    const node = this.nodes.get(id);
    if (!node) return;
    const form = this.make("form", "panel-form");
    const area = this.make("textarea", "mm-note-area");
    area.value = node.note || "";
    area.maxLength = NOTE_LIMIT;
    area.rows = 12;
    area.readOnly = !this.canEdit;
    const title = this.make("p", "eyebrow", node.text || "Tópico sem texto");
    form.append(title, area);
    if (this.canEdit) {
      const save = this.make("button", "button button-primary", "Salvar nota");
      save.type = "submit";
      form.appendChild(save);
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const value = area.value.trim().slice(0, NOTE_LIMIT) || null;
        if (this.nodes.has(id)) this.change(() => { this.nodes.get(id).note = value; });
        this.ctx.closePanel();
        this.stage.focus({ preventScroll: true });
      });
    }
    this.ctx.openPanel("Nota do tópico", form);
    if (this.canEdit) area.focus();
  };

  // Edição de tópicos

  // Filho do tema central vai para a direita, salvo quando side = "left" (botão + da esquerda).
  MindMap.prototype.addChild = function (parentId, side) {
    if (!this.canEdit || !this.nodes.has(parentId)) return;
    this.finishEditing();
    if (this.nodes.size >= MAX_NODES) { this.ctx.toast("O mapa chegou ao limite de " + MAX_NODES + " tópicos.", "error"); return; }
    const parent = this.nodes.get(parentId);
    let created = null;
    this.change(() => {
      if (parent.collapsed) parent.collapsed = false;
      const kids = this.children(parentId);
      const isRootChild = !parent.parentId;
      const fields = isRootChild ? { side: side === "left" ? "left" : "right", color: this.nextBranchColor() } : {};
      created = newNode(parentId, this.orderBetween(parentId, kids[kids.length - 1] || null, null), fields);
      this.nodes.set(created.id, created);
    }, "create");
    this.select(created.id);
    this.ensureVisible(created.id);
    this.startEditing(created.id, { created: true });
  };

  MindMap.prototype.addSibling = function (id, direction) {
    const node = this.nodes.get(id);
    if (!this.canEdit || !node) return;
    if (!node.parentId) { this.addChild(id); return; }
    this.finishEditing();
    if (this.nodes.size >= MAX_NODES) { this.ctx.toast("O mapa chegou ao limite de " + MAX_NODES + " tópicos.", "error"); return; }
    const parent = this.nodes.get(node.parentId);
    const all = this.children(node.parentId);
    const index = all.indexOf(id);
    let created = null;
    this.change(() => {
      const before = direction > 0 ? id : all[index - 1] || null;
      const after = direction > 0 ? all[index + 1] || null : id;
      const fields = parent.parentId ? {} : { side: node.side || "right", color: this.nextBranchColor() };
      created = newNode(node.parentId, this.orderBetween(node.parentId, before, after), fields);
      this.nodes.set(created.id, created);
    }, "create");
    this.select(created.id);
    this.ensureVisible(created.id);
    this.startEditing(created.id, { created: true });
  };

  MindMap.prototype.deleteNode = function (id) {
    const node = this.nodes.get(id);
    if (!this.canEdit || !node) return;
    if (!node.parentId) { this.ctx.toast("O tema central não pode ser excluído.", "error"); return; }
    this.finishEditing();
    const branch = this.descendants(id);
    if (branch.length + 1 > 5 && !window.confirm("Excluir este tópico e os " + branch.length + " tópicos do ramo?")) return;
    const siblings = this.siblings(id);
    const index = siblings.indexOf(id);
    const next = siblings[index + 1] || siblings[index - 1] || node.parentId;
    this.change(() => {
      branch.forEach((item) => this.nodes.delete(item));
      this.nodes.delete(id);
    });
    this.select(next);
  };

  MindMap.prototype.toggleCollapse = function (id) {
    const node = this.nodes.get(id);
    if (!node || !node.parentId || !this.children(id).length) return;
    this.finishEditing();
    if (this.canEdit) this.change(() => { node.collapsed = !node.collapsed; });
    else { node.collapsed = !node.collapsed; this.renderAll(); }
    if (this.selected && !this.els.has(this.selected)) this.select(id);
  };

  MindMap.prototype.setSide = function (id, side) {
    const node = this.nodes.get(id);
    if (!node || this.depth(id) !== 1) return;
    this.change(() => {
      node.side = side;
      const list = this.children(node.parentId).filter((other) => other !== id && this.sideOf(other) === side);
      node.sortOrder = this.orderBetween(node.parentId, list[list.length - 1] || null, null);
    });
    this.ensureVisible(id);
  };

  // Muda pai, ordem e lado de um tópico. Ao virar filho direto do tema central recebe
  // cor e lado; ao sair, volta a herdar a cor do novo ramo.
  MindMap.prototype.reparent = function (node, parentId, sortOrder, side) {
    const parent = this.nodes.get(parentId);
    const wasTop = this.depth(node.id) === 1;
    node.parentId = parentId;
    node.sortOrder = sortOrder;
    if (!parent.parentId) {
      node.side = side || node.side || "right";
      if (!wasTop || !node.color) node.color = node.color || this.nextBranchColor();
    } else {
      node.side = null;
      if (wasTop) node.color = null;
    }
    if (parent.collapsed) parent.collapsed = false;
  };

  MindMap.prototype.isInside = function (id, ancestorId) {
    let node = this.nodes.get(id);
    while (node) {
      if (node.id === ancestorId) return true;
      node = node.parentId ? this.nodes.get(node.parentId) : null;
    }
    return false;
  };

  MindMap.prototype.moveTo = function (id, targetId, mode, side) {
    const node = this.nodes.get(id);
    const target = this.nodes.get(targetId);
    if (!this.canEdit || !node || !target || !node.parentId || this.isInside(targetId, id)) return;
    if (mode === "center") { this.promoteToRoot(id); return; }
    this.change(() => {
      if (mode === "child" || !target.parentId) {
        const kids = this.children(targetId).filter((other) => other !== id && (target.parentId || !side || this.sideOf(other) === side));
        this.reparent(node, targetId, this.orderBetween(targetId, kids[kids.length - 1] || null, null), side);
        return;
      }
      const list = this.children(target.parentId).filter((other) => other !== id);
      const index = list.indexOf(targetId);
      const before = mode === "before" ? list[index - 1] || null : targetId;
      const after = mode === "before" ? targetId : list[index + 1] || null;
      this.reparent(node, target.parentId, this.orderBetween(target.parentId, before, after), target.side);
    });
    this.select(id);
    this.ensureVisible(id);
  };

  MindMap.prototype.canPromote = function (id) {
    const node = this.nodes.get(id);
    return !!(this.canEdit && node && node.parentId);
  };

  // O tópico arrastado vira o tema central, com todos os seus ramos. A linha do tema central
  // no banco continua a mesma (só pode existir uma sem pai, e ela não pode ser excluída):
  // o conteúdo dos dois tópicos é trocado e os ramos do tópico passam para o tema central.
  // O conteúdo do centro antigo some se for vazio (texto padrão, sem nota); senão fica
  // num ramo do novo centro.
  const CONTENT_FIELDS = ["text", "note", "bold", "font", "fontSize", "markers"];

  MindMap.prototype.promoteToRoot = function (id) {
    const node = this.nodes.get(id);
    const rootId = this.rootId();
    const root = this.nodes.get(rootId);
    if (!this.canPromote(id) || !root || rootId === id) return;
    this.finishEditing();
    this.change(() => {
      this.index();
      const text = (root.text || "").trim();
      const empty = (!text || text === "Tema central") && !root.note && !Object.keys(root.markers || {}).length;
      const ownKids = this.children(id);
      const rootKids = this.children(rootId).filter((other) => other !== id);
      const used = { right: 0, left: 0 };
      rootKids.forEach((kidId) => { used[this.sideOf(kidId)] += 1; });
      let order = rootKids.length ? this.nodes.get(rootKids[rootKids.length - 1]).sortOrder : 0;
      let colors = rootKids.length;
      const adopt = (kidId) => {
        const kid = this.nodes.get(kidId);
        const side = used.right <= used.left ? "right" : "left";
        used[side] += 1;
        kid.parentId = rootId;
        kid.side = side;
        kid.color = kid.color || BRANCH_COLORS[colors++ % BRANCH_COLORS.length];
        kid.sortOrder = (order += 1024);
      };
      const saved = {};
      CONTENT_FIELDS.forEach((field) => { saved[field] = root[field]; root[field] = node[field]; });
      root.collapsed = false;
      ownKids.forEach(adopt);
      if (empty) { this.nodes.delete(id); return; }
      CONTENT_FIELDS.forEach((field) => { node[field] = saved[field]; });
      node.color = null;
      node.collapsed = false;
      adopt(id);
    });
    this.select(rootId);
    this.ensureVisible(rootId);
  };

  // Alt+setas: cima e baixo trocam a ordem; para fora vira filho do irmão de cima;
  // para dentro sobe um nível (no primeiro nível, troca de lado).
  MindMap.prototype.moveByKey = function (id, key) {
    const node = this.nodes.get(id);
    if (!this.canEdit || !node || !node.parentId) return;
    const siblings = this.siblings(id);
    const index = siblings.indexOf(id);
    if (key === "ArrowUp" || key === "ArrowDown") {
      const other = siblings[key === "ArrowUp" ? index - 1 : index + 1];
      if (!other) return;
      this.change(() => {
        const a = this.nodes.get(other).sortOrder;
        this.nodes.get(other).sortOrder = node.sortOrder;
        node.sortOrder = a;
      });
      return;
    }
    const side = this.sideOf(id);
    const outward = (side === "right" && key === "ArrowRight") || (side === "left" && key === "ArrowLeft");
    if (outward) {
      const above = siblings[index - 1];
      if (!above) return;
      const kids = this.children(above);
      this.change(() => this.reparent(node, above, this.orderBetween(above, kids[kids.length - 1] || null, null)));
    } else {
      const parent = this.nodes.get(node.parentId);
      if (!parent.parentId) { this.setSide(id, side === "right" ? "left" : "right"); return; }
      const list = this.children(parent.parentId);
      const at = list.indexOf(parent.id);
      this.change(() => this.reparent(node, parent.parentId, this.orderBetween(parent.parentId, parent.id, list[at + 1] || null), parent.side));
    }
    this.ensureVisible(id);
  };

  MindMap.prototype.navigate = function (id, key) {
    const node = this.nodes.get(id);
    if (!node) return;
    const p = this.pos.get(id);
    const nearest = (ids) => {
      let best = null;
      ids.forEach((other) => {
        const q = this.pos.get(other);
        if (!q) return;
        const d = Math.abs(q.y + q.h / 2 - (p.y + p.h / 2));
        if (!best || d < best.d) best = { id: other, d };
      });
      return best ? best.id : null;
    };
    let target = null;
    if (!node.parentId) {
      const want = key === "ArrowLeft" ? "left" : key === "ArrowRight" ? "right" : null;
      if (want) target = nearest(this.visibleChildren(id).filter((other) => this.sideOf(other) === want));
    } else if (key === "ArrowUp" || key === "ArrowDown") {
      const siblings = this.siblings(id);
      target = siblings[siblings.indexOf(id) + (key === "ArrowUp" ? -1 : 1)] || null;
      if (!target) {
        let best = null;
        this.pos.forEach((q, other) => {
          if (other === id) return;
          const dy = q.y + q.h / 2 - (p.y + p.h / 2);
          if ((key === "ArrowUp" && dy >= 0) || (key === "ArrowDown" && dy <= 0)) return;
          const score = Math.abs(dy) + Math.abs(q.x - p.x) * 2;
          if (!best || score < best.score) best = { id: other, score };
        });
        target = best ? best.id : null;
      }
    } else {
      const side = this.sideOf(id);
      const outward = (side === "right" && key === "ArrowRight") || (side === "left" && key === "ArrowLeft");
      if (outward) {
        if (node.collapsed && this.children(id).length) { this.toggleCollapse(id); return; }
        target = nearest(this.visibleChildren(id));
      } else target = node.parentId;
    }
    if (target) { this.select(target); this.ensureVisible(target); }
  };

  MindMap.prototype.startEditing = function (id, opts) {
    if (!this.canEdit || !this.nodes.has(id)) return;
    this.finishEditing();
    const options = opts || {};
    const node = this.nodes.get(id);
    const el = this.els.get(id);
    if (!el) return;
    const span = el._parts.text;
    this.editing = { id, original: node.text, created: Boolean(options.created) };
    try { span.contentEditable = "plaintext-only"; } catch (_e) { span.contentEditable = "true"; }
    if (span.contentEditable !== "plaintext-only") span.contentEditable = "true";
    if (options.replaceWith !== undefined) span.textContent = options.replaceWith;
    span.classList.remove("is-empty");
    this.paintNode(id);
    this.layout();
    span.focus({ preventScroll: true });
    const range = document.createRange();
    range.selectNodeContents(span);
    if (!options.selectAll) range.collapse(false);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    const onKey = (e) => {
      e.stopPropagation();
      if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); this.finishEditing(); return; }
      if (e.key === "Escape") { e.preventDefault(); this.finishEditing(true); return; }
      if (e.key === "Tab") { e.preventDefault(); this.finishEditing(); this.addChild(id); }
    };
    const onInput = () => {
      if (span.textContent.length > TEXT_LIMIT) span.textContent = span.textContent.slice(0, TEXT_LIMIT);
      this.layout();
    };
    const onPaste = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const text = cleanText(e.clipboardData ? e.clipboardData.getData("text/plain") : "", TEXT_LIMIT);
      document.execCommand("insertText", false, text);
    };
    const onBlur = () => this.finishEditing();
    span.addEventListener("keydown", onKey);
    span.addEventListener("input", onInput);
    span.addEventListener("paste", onPaste);
    span.addEventListener("blur", onBlur);
    this.editing.cleanup = () => {
      span.removeEventListener("keydown", onKey);
      span.removeEventListener("input", onInput);
      span.removeEventListener("paste", onPaste);
      span.removeEventListener("blur", onBlur);
      span.contentEditable = "false";
      span.removeAttribute("contenteditable");
    };
  };

  MindMap.prototype.finishEditing = function (cancel) {
    const editing = this.editing;
    if (!editing) return;
    this.editing = null;
    editing.cleanup();
    const node = this.nodes.get(editing.id);
    const el = this.els.get(editing.id);
    const value = el ? cleanText(el._parts.text.innerText, TEXT_LIMIT) : editing.original;
    const removeCreated = () => {
      const last = this.history[this.history.length - 1];
      if (last && last.label === "create" && last.after.has(editing.id)) {
        this.history.pop();
        this.applyStates(last.before);
        this.updateHistoryButtons();
        this.select(node && node.parentId && this.nodes.has(node.parentId) ? node.parentId : this.rootId());
        return true;
      }
      return false;
    };
    if (!node) { this.renderAll(); return; }
    if (cancel || !value) {
      if (editing.created && !editing.original && removeCreated()) { this.stage.focus({ preventScroll: true }); return; }
      if (el) el._parts.text.textContent = node.text;
      this.renderAll();
    } else if (value !== node.text) {
      this.change(() => { node.text = value; });
    } else this.renderAll();
    if (document.activeElement === document.body || (el && el.contains(document.activeElement))) this.stage.focus({ preventScroll: true });
  };

  // Colar texto recuado

  MindMap.prototype.insertOutline = function (targetId, roots) {
    const outline = window.CorexOutline;
    const target = this.nodes.get(targetId);
    if (!target) return 0;
    const count = (list) => list.reduce((sum, item) => sum + 1 + count(item.children), 0);
    const total = count(roots);
    if (this.nodes.size + total > MAX_NODES) {
      this.ctx.toast("O mapa tem " + this.nodes.size + " tópicos e a colagem traria mais " + total + ". O limite é " + MAX_NODES + ".", "error");
      return 0;
    }
    let first = null;
    this.change(() => {
      if (target.collapsed) target.collapsed = false;
      const addAll = (parentId, items) => {
        const parent = this.nodes.get(parentId);
        items.forEach((item) => {
          this.index();
          const kids = this.children(parentId);
          const fields = { text: item.text.slice(0, outline ? outline.TEXT_LIMIT : TEXT_LIMIT), note: item.note || null, markers: item.status ? { status: item.status } : {} };
          if (!parent.parentId) Object.assign(fields, { side: "right", color: this.nextBranchColor() });
          const created = newNode(parentId, this.orderBetween(parentId, kids[kids.length - 1] || null, null), fields);
          this.nodes.set(created.id, created);
          if (!first) first = created.id;
          addAll(created.id, item.children);
        });
      };
      addAll(targetId, roots);
    });
    if (first) { this.select(first); this.ensureVisible(first); }
    return total;
  };

  // Apresentação: tela cheia só com o mapa. A edição fica desligada e o recolher e expandir
  // valem só na tela; ao sair, os ramos voltam como estavam.

  MindMap.prototype.startPresentation = function () {
    if (this.presenting) return;
    this.finishEditing();
    this.select(null);
    this.popover.hidden = true;
    this.presenting = true;
    this.presentState = { canEdit: this.canEdit, collapsed: new Map([...this.nodes].map(([id, node]) => [id, node.collapsed])) };
    this.canEdit = false;
    this.fsEntered = false;
    this.root.classList.add("is-presenting");
    this.presentExit.hidden = false;
    this.showPresentExit();
    if (this.root.requestFullscreen) this.root.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
    this.renderAll();
    this.stage.focus({ preventScroll: true });
    window.setTimeout(() => { if (this.presenting) this.fitAll(); }, 250);
  };

  MindMap.prototype.stopPresentation = function () {
    if (!this.presenting) return;
    this.presenting = false;
    window.clearTimeout(this.presentExitTimer);
    this.root.classList.remove("is-presenting", "show-exit");
    if (this.recording) this.endRecording();
    this.presentExit.hidden = true;
    const state = this.presentState;
    this.presentState = null;
    this.canEdit = state.canEdit;
    state.collapsed.forEach((collapsed, id) => { const node = this.nodes.get(id); if (node) node.collapsed = collapsed; });
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    this.renderAll();
    window.setTimeout(() => { if (!this.presenting) this.fitAll(); }, 250);
    this.stage.focus({ preventScroll: true });
  };

  MindMap.prototype.onFullscreenChange = function () {
    if (!this.presenting) return;
    if (document.fullscreenElement === this.root) { this.fsEntered = true; window.setTimeout(() => { if (this.presenting) this.fitAll(); }, 150); return; }
    if (this.fsEntered) this.stopPresentation();
  };

  MindMap.prototype.showPresentExit = function () {
    if (!this.presenting) return;
    if (this.recording) { this.wakeCursor(); return; }
    this.root.classList.add("show-exit");
    window.clearTimeout(this.presentExitTimer);
    this.presentExitTimer = window.setTimeout(() => this.root.classList.remove("show-exit"), 2500);
  };

  // Modo gravação: a apresentação do mapa sobre a câmera ao vivo. Nada é gravado nem enviado
  // pelo COREX; o programa de gravação (OBS) captura a tela.

  MindMap.prototype.buildRecording = function () {
    const make = this.make;
    this.recPrefs = Object.assign({ fade: 60, block: 60, white: false, mirror: false, camera: "" }, readRecordingPrefs());
    this.recCamera = make("div", "mm-rec-camera");
    this.recCamera.hidden = true;
    this.recVideo = make("video", "mm-rec-video");
    this.recVideo.muted = true;
    this.recVideo.autoplay = true;
    this.recVideo.playsInline = true;
    this.recCamera.append(this.recVideo, make("div", "mm-rec-veil"));
    this.root.prepend(this.recCamera);

    this.recPanel = make("div", "mm-rec-panel");
    this.recPanel.hidden = true;
    const field = (label, control) => {
      const row = make("label", "mm-rec-field");
      row.append(make("span", "", label), control);
      return row;
    };
    const button = (label, handler) => {
      const el = make("button", "mm-rec-button", label);
      el.type = "button";
      el.addEventListener("click", () => { handler(); this.stage.focus({ preventScroll: true }); });
      return el;
    };
    this.recSelect = make("select", "mm-rec-select");
    this.recSelect.addEventListener("change", () => { this.switchCamera(this.recSelect.value); this.stage.focus({ preventScroll: true }); });
    this.recFade = make("input", "mm-rec-range");
    this.recFade.type = "range";
    this.recFade.min = "0";
    this.recFade.max = "95";
    this.recFade.step = "5";
    this.recFade.addEventListener("input", () => this.setRecording({ fade: Number(this.recFade.value) }));
    this.recFade.addEventListener("change", () => this.stage.focus({ preventScroll: true }));
    this.recBlock = make("input", "mm-rec-range");
    this.recBlock.type = "range";
    this.recBlock.min = "0";
    this.recBlock.max = "100";
    this.recBlock.step = "5";
    this.recBlock.title = "Fundo dos blocos no mapa branco: à esquerda transparente, à direita escuro";
    this.recBlock.addEventListener("input", () => this.setRecording({ block: Number(this.recBlock.value) }));
    this.recBlock.addEventListener("change", () => this.stage.focus({ preventScroll: true }));
    this.recBlockField = field("Blocos", this.recBlock);
    this.recMapButton = button("", () => this.toggleRecordingMap());
    this.recColorButton = button("", () => this.setRecording({ white: !this.recPrefs.white }));
    this.recMirrorButton = button("", () => this.setRecording({ mirror: !this.recPrefs.mirror }));
    this.recFullButton = button("Tela cheia", () => this.enterFullscreen());
    this.recFullButton.classList.add("mm-rec-button-full");
    const hide = button("Esconder controles (C)", () => { this.recPanel.hidden = true; });
    const exit = button("Sair (Esc)", () => this.stopPresentation());
    const actions = make("div", "mm-rec-actions");
    actions.append(this.recMapButton, this.recColorButton, this.recMirrorButton, this.recFullButton, hide, exit);
    this.recPanel.append(
      make("strong", "", "Modo gravação"),
      field("Câmera", this.recSelect),
      field("Esmaecer", this.recFade),
      this.recBlockField,
      actions,
      make("span", "mm-rec-hint", "M mapa · B colorido ou branco · ↑ ↓ esmaecer · ← → camadas · F enquadra · C controles · Esc sai")
    );
  };

  MindMap.prototype.startRecording = async function () {
    if (this.presenting || this.recStarting) return;
    this.recStarting = true;
    try {
      const opened = await this.openCamera(this.recPrefs.camera);
      if (!opened) return;
      this.recording = true;
      this.recMapHidden = false;
      this.recCamera.hidden = false;
      this.recPanel.hidden = false;
      this.root.classList.add("is-recording");
      this.setRecording({});
      this.startPresentation();
      this.listCameras();
      this.wakeCursor();
    } finally {
      this.recStarting = false;
    }
  };

  MindMap.prototype.endRecording = function () {
    this.recording = false;
    window.clearTimeout(this.recCursorTimer);
    this.root.classList.remove("is-recording", "is-rec-white", "is-rec-clear", "is-rec-mirror", "is-rec-idle");
    this.recCamera.hidden = true;
    this.recPanel.hidden = true;
    this.stopCamera();
  };

  // Abre a câmera pedida; a atual só é desligada depois que a nova responde.
  MindMap.prototype.openCamera = async function (deviceId) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.ctx.toast("Este navegador não dá acesso à câmera.", "error");
      return false;
    }
    const video = { width: { ideal: 1920 }, height: { ideal: 1080 } };
    const ask = (id) => navigator.mediaDevices.getUserMedia({ audio: false, video: id ? Object.assign({ deviceId: { exact: id } }, video) : video });
    const request = this.recRequest = (this.recRequest || 0) + 1;
    let stream;
    try {
      stream = await ask(deviceId).catch((error) => {
        if (deviceId && !this.recording && (error.name === "OverconstrainedError" || error.name === "NotFoundError")) return ask("");
        throw error;
      });
    } catch (error) {
      if (request === this.recRequest && this.root.isConnected) this.recordingMessage(cameraError(error));
      return false;
    }
    if (request !== this.recRequest || !this.root.isConnected) {
      stream.getTracks().forEach((track) => track.stop());
      return false;
    }
    const previous = this.recStream;
    this.recStream = stream;
    this.recVideo.srcObject = stream;
    this.recVideo.play().catch(() => {});
    if (previous) previous.getTracks().forEach((track) => track.stop());
    stream.getVideoTracks()[0].addEventListener("ended", () => {
      if (this.recStream === stream) this.recordingMessage("A câmera foi desligada. Escolha a câmera de novo nos controles.");
    });
    return true;
  };

  MindMap.prototype.stopCamera = function () {
    this.recRequest = (this.recRequest || 0) + 1;
    if (!this.recStream) return;
    this.recStream.getTracks().forEach((track) => track.stop());
    this.recStream = null;
    this.recVideo.srcObject = null;
  };

  // Em tela cheia o aviso comum do COREX fica atrás do mapa: a mensagem vai para os controles.
  MindMap.prototype.recordingMessage = function (text) {
    if (!this.recording) { this.ctx.toast(text, "error"); return; }
    this.recPanel.hidden = false;
    const old = this.recPanel.querySelector(".mm-rec-error");
    if (old) old.remove();
    if (!text) return;
    const box = this.make("span", "mm-rec-error", text);
    box.setAttribute("role", "alert");
    this.recPanel.appendChild(box);
  };

  MindMap.prototype.listCameras = async function () {
    const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
    if (!this.recording) return;
    this.recSelect.textContent = "";
    devices.filter((device) => device.kind === "videoinput").forEach((device, index) => {
      const option = this.make("option", "", device.label || "Câmera " + (index + 1));
      option.value = device.deviceId;
      this.recSelect.appendChild(option);
    });
    this.markCamera();
  };

  MindMap.prototype.markCamera = function () {
    const track = this.recStream && this.recStream.getVideoTracks()[0];
    const id = track && track.getSettings().deviceId;
    if (id) this.recSelect.value = id;
  };

  MindMap.prototype.switchCamera = async function (deviceId) {
    const opened = await this.openCamera(deviceId);
    if (!this.recording) return;
    if (opened) {
      this.setRecording({ camera: deviceId });
      const old = this.recPanel.querySelector(".mm-rec-error");
      if (old) old.remove();
    }
    this.markCamera();
  };

  MindMap.prototype.setRecording = function (changes) {
    const prefs = Object.assign(this.recPrefs, changes);
    prefs.fade = clamp(Number(prefs.fade) || 0, 0, 95);
    this.root.classList.toggle("is-rec-white", prefs.white);
    this.root.classList.toggle("is-rec-mirror", prefs.mirror);
    this.root.classList.toggle("is-rec-clear", Boolean(this.recMapHidden));
    this.recCamera.style.setProperty("--mm-rec-fade", String(prefs.fade / 100));
    this.recFade.value = String(prefs.fade);
    prefs.block = clamp(Number(prefs.block) || 0, 0, 100);
    this.root.style.setProperty("--mm-rec-block", String(prefs.block / 100));
    this.recBlock.value = String(prefs.block);
    this.recBlockField.hidden = !prefs.white;
    this.recMapButton.textContent = this.recMapHidden ? "Mostrar mapa (M)" : "Esconder mapa (M)";
    this.recColorButton.textContent = prefs.white ? "Mapa colorido (B)" : "Mapa branco (B)";
    this.recMirrorButton.textContent = prefs.mirror ? "Não espelhar" : "Espelhar";
    try { window.localStorage.setItem(RECORDING_KEY, JSON.stringify(prefs)); } catch (_e) { /* sem armazenamento local */ }
  };

  MindMap.prototype.toggleRecordingMap = function () {
    this.recMapHidden = !this.recMapHidden;
    this.setRecording({});
  };

  MindMap.prototype.enterFullscreen = function () {
    if (this.root.requestFullscreen && !document.fullscreenElement) this.root.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
  };

  MindMap.prototype.wakeCursor = function () {
    this.root.classList.remove("is-rec-idle");
    window.clearTimeout(this.recCursorTimer);
    this.recCursorTimer = window.setTimeout(() => { if (this.recording) this.root.classList.add("is-rec-idle"); }, 2000);
  };

  // Devolve true quando a tecla é do modo gravação; as demais seguem para a apresentação.
  MindMap.prototype.onRecordingKey = function (e) {
    if (e.key === "Escape") return false;
    if (e.ctrlKey || e.metaKey || e.altKey) return true;
    if (this.recPanel.contains(e.target)) return true;
    const key = e.key.toLowerCase();
    const actions = {
      m: () => this.toggleRecordingMap(),
      b: () => this.setRecording({ white: !this.recPrefs.white }),
      c: () => { this.recPanel.hidden = !this.recPanel.hidden; },
      arrowup: () => this.setRecording({ fade: this.recPrefs.fade + 5 }),
      arrowdown: () => this.setRecording({ fade: this.recPrefs.fade - 5 }),
    };
    if (!actions[key]) return false;
    e.preventDefault();
    if (!e.repeat || key.startsWith("arrow")) actions[key]();
    return true;
  };

  // OPML

  MindMap.prototype.exportOpml = function () {
    this.finishEditing();
    this.index();
    const rootId = this.rootId();
    if (!rootId || !window.CorexOpml) return;
    const tree = (id) => {
      const node = this.nodes.get(id);
      return { text: node.text, note: node.note || null, status: node.markers && node.markers.status ? node.markers.status : null, children: this.children(id).map(tree) };
    };
    window.CorexOpml.download(this.boardName, tree(rootId));
  };

  MindMap.prototype.importOpml = async function () {
    if (!this.canEdit || !window.CorexOpml) return;
    try {
      const file = await window.CorexOpml.pickFile();
      if (!file) return;
      const parsed = window.CorexOpml.parse(file.text);
      if (parsed.error) { this.ctx.toast(parsed.error, "error"); return; }
      const rootId = this.rootId();
      const base = rootId ? this.nodes.get(rootId) : null;
      const blank = base && this.nodes.size === 1 && !base.note && !(base.text || "").trim().replace(/^Tema central$/, "");
      let added;
      if (blank && parsed.roots.length === 1 && (!this.selected || this.selected === rootId)) {
        const top = parsed.roots[0];
        const limit = window.CorexOutline ? window.CorexOutline.TEXT_LIMIT : TEXT_LIMIT;
        this.change(() => {
          base.text = (top.text || "").slice(0, limit);
          base.note = top.note || null;
          base.markers = top.status ? { status: top.status } : {};
        });
        added = top.children.length ? this.insertOutline(rootId, top.children) : 0;
        added += 1;
      } else added = this.insertOutline(this.selected || rootId, parsed.roots);
      if (added) this.ctx.toast(added + (added === 1 ? " tópico importado." : " tópicos importados."), "success");
    } catch (error) {
      this.ctx.toast(error.message, "error");
    }
  };

  MindMap.prototype.onPaste = function (e) {
    if (!this.root.isConnected || this.editing || !this.canEdit) return;
    const target = e.target;
    if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
    if (document.activeElement && document.activeElement !== document.body && !this.root.contains(document.activeElement)) return;
    const text = e.clipboardData ? e.clipboardData.getData("text/plain") : "";
    if (!text || !text.trim()) return;
    e.preventDefault();
    const outline = window.CorexOutline;
    let roots;
    if (outline && outline.isStructured(text)) {
      const parsed = outline.parse(text);
      if (parsed.error) { this.ctx.toast(parsed.error, "error"); return; }
      roots = parsed.roots;
    } else {
      const full = cleanText(text, NOTE_LIMIT);
      roots = [{ text: full.slice(0, TEXT_LIMIT), note: full.length > TEXT_LIMIT ? full : null, status: null, children: [] }];
    }
    const added = this.insertOutline(this.selected || this.rootId(), roots);
    if (added > 1) this.ctx.toast(added + " tópicos colados.", "success");
  };

  // Teclado

  MindMap.prototype.onKeyDown = function (e) {
    if (this.presenting && this.root.isConnected) {
      const key = e.key;
      if (this.recording && this.onRecordingKey(e)) return;
      if (key === "Escape") { e.preventDefault(); this.stopPresentation(); }
      else if (key === "ArrowRight" || key === "PageDown") { e.preventDefault(); this.setLayer(this.visibleLayer() + 1); }
      else if (key === "ArrowLeft" || key === "PageUp") { e.preventDefault(); this.setLayer(this.visibleLayer() - 1); }
      else if (key === "Home") { e.preventDefault(); this.setLayer(1); }
      else if (key === "End") { e.preventDefault(); this.setLayer(this.layerCount()); }
      else if (key === "f" || key === "F") { e.preventDefault(); this.fitAll(); }
      return;
    }
    if (!this.root.isConnected || this.editing) return;
    const target = e.target;
    if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
    if (document.activeElement && document.activeElement !== document.body && !this.root.contains(document.activeElement)) return;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (mod && key === "z" && !e.shiftKey) { e.preventDefault(); this.undo(); return; }
    if ((mod && key === "z" && e.shiftKey) || (mod && key === "y")) { e.preventDefault(); this.redo(); return; }
    if (mod && key === "0") { e.preventDefault(); this.centerRoot(); return; }
    if (mod && key === "a") { e.preventDefault(); this.selectAll(); return; }
    if (mod && (key === "=" || key === "+")) { e.preventDefault(); this.stepZoom(1); return; }
    if (mod && (key === "-" || key === "_")) { e.preventDefault(); this.stepZoom(-1); return; }
    if (mod || e.altKey && !key.startsWith("Arrow")) return;
    if (key === " " && !this.selected) { e.preventDefault(); this.spaceDown = true; this.stage.classList.add("is-space"); return; }
    const id = this.selected;
    if (this.selection.size > 1) {
      if (key === "Escape") { e.preventDefault(); this.select(null); }
      return;
    }
    if (!id) {
      if (["Tab", "Enter", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(key)) { e.preventDefault(); this.select(this.rootId()); }
      return;
    }
    if (key === "Escape") { e.preventDefault(); this.select(null); return; }
    if (key === "Tab") { e.preventDefault(); this.addChild(id); return; }
    if (key === "Enter") { e.preventDefault(); this.addSibling(id, e.shiftKey ? -1 : 1); return; }
    if (key === "F2") { e.preventDefault(); this.startEditing(id, { selectAll: true }); return; }
    if (key === "Delete" || key === "Backspace") { e.preventDefault(); this.deleteNode(id); return; }
    if (key === " ") { e.preventDefault(); this.toggleCollapse(id); return; }
    if (key.startsWith("Arrow")) { e.preventDefault(); if (e.altKey) this.moveByKey(id, key); else this.navigate(id, key); return; }
    if (this.canEdit && e.key.length === 1 && !e.altKey) { e.preventDefault(); this.startEditing(id, { replaceWith: e.key }); }
  };

  // Ponteiro: clique seleciona, arrastar tópico muda de lugar, arrastar o fundo move a vista.

  MindMap.prototype.nodeFromEvent = function (e) {
    const el = e.target && e.target.closest ? e.target.closest(".mm-node") : null;
    return el && this.layer.contains(el) ? el.dataset.id : null;
  };

  MindMap.prototype.onPointerDown = function (e) {
    if (e.button === 1 || (e.button === 0 && this.spaceDown)) { this.startPan(e); return; }
    if (e.button !== 0) return;
    const id = this.nodeFromEvent(e);
    if (this.editing && id === this.editing.id) return;
    this.finishEditing();
    if (!id && e.shiftKey) { this.startMarquee(e); return; }
    if (!id) {
      this.press = { background: true, x: e.clientX, y: e.clientY };
      this.startPan(e);
      return;
    }
    e.preventDefault();
    this.stage.focus({ preventScroll: true });
    if (e.shiftKey) { this.select(id, { toggle: true }); return; }
    this.select(id);
    this.press = { id, x: e.clientX, y: e.clientY };
  };

  MindMap.prototype.startMarquee = function (e) {
    e.preventDefault();
    this.stage.focus({ preventScroll: true });
    const box = this.make("div", "mm-marquee");
    this.stage.appendChild(box);
    this.marquee = { x: e.clientX, y: e.clientY, box };
    this.updateMarquee(e);
  };

  MindMap.prototype.updateMarquee = function (e) {
    const m = this.marquee;
    const rect = this.stage.getBoundingClientRect();
    m.left = Math.min(m.x, e.clientX);
    m.top = Math.min(m.y, e.clientY);
    m.right = Math.max(m.x, e.clientX);
    m.bottom = Math.max(m.y, e.clientY);
    Object.assign(m.box.style, { left: m.left - rect.left + "px", top: m.top - rect.top + "px", width: m.right - m.left + "px", height: m.bottom - m.top + "px" });
  };

  MindMap.prototype.finishMarquee = function () {
    const m = this.marquee;
    this.marquee = null;
    m.box.remove();
    if (m.right - m.left < 4 && m.bottom - m.top < 4) return;
    const hits = [];
    this.els.forEach((el, id) => {
      const r = el.getBoundingClientRect();
      if (r.right >= m.left && r.left <= m.right && r.bottom >= m.top && r.top <= m.bottom) hits.push(id);
    });
    this.selectMany(hits, true);
  };

  MindMap.prototype.startPan = function (e) {
    e.preventDefault();
    this.pan = { x: e.clientX, y: e.clientY, viewX: this.view.x, viewY: this.view.y, moved: false };
    this.stage.classList.add("is-panning");
  };

  MindMap.prototype.onPointerMove = function (e) {
    if (this.marquee) { this.updateMarquee(e); return; }
    if (this.pan) {
      const dx = e.clientX - this.pan.x;
      const dy = e.clientY - this.pan.y;
      if (Math.hypot(dx, dy) > 3) this.pan.moved = true;
      this.view.x = this.pan.viewX - dx / this.view.zoom;
      this.view.y = this.pan.viewY - dy / this.view.zoom;
      this.updateView();
      return;
    }
    if (!this.press || !this.press.id) return;
    if (!this.drag) {
      if (!this.canEdit || Math.hypot(e.clientX - this.press.x, e.clientY - this.press.y) < 6) return;
      const node = this.nodes.get(this.press.id);
      if (!node || !node.parentId) return;
      this.drag = { id: node.id, ghost: this.make("div", "mm-ghost", node.text || "Tópico"), target: null };
      document.body.appendChild(this.drag.ghost);
      const el = this.els.get(node.id);
      if (el) el.classList.add("is-dragging");
    }
    this.drag.ghost.style.left = e.clientX + 12 + "px";
    this.drag.ghost.style.top = e.clientY + 12 + "px";
    this.updateDropTarget(e);
  };

  MindMap.prototype.updateDropTarget = function (e) {
    if (this.drag.target) {
      const old = this.els.get(this.drag.target.id);
      if (old) old.classList.remove("mm-drop-child", "mm-drop-before", "mm-drop-after", "mm-drop-left", "mm-drop-right", "mm-drop-center");
    }
    this.drag.target = null;
    this.drag.ghost.textContent = this.nodes.get(this.drag.id).text || "Tópico";
    this.drag.ghost.classList.remove("is-center");
    const els = document.elementsFromPoint(e.clientX, e.clientY);
    for (const item of els) {
      const el = item.closest ? item.closest(".mm-node") : null;
      if (!el || !this.layer.contains(el)) continue;
      const id = el.dataset.id;
      if (this.isInside(id, this.drag.id)) continue;
      const node = this.nodes.get(id);
      const rect = el.getBoundingClientRect();
      let mode = "child";
      let side = null;
      if (!node.parentId) {
        const rel = (e.clientX - rect.left) / rect.width;
        if (this.canPromote(this.drag.id) && rel > 0.3 && rel < 0.7) mode = "center";
        else side = e.clientX < rect.left + rect.width / 2 ? "left" : "right";
      } else {
        const rel = (e.clientY - rect.top) / rect.height;
        if (rel < 0.25) mode = "before";
        else if (rel > 0.75) mode = "after";
      }
      this.drag.target = { id, mode, side };
      el.classList.add(mode === "center" ? "mm-drop-center" : mode === "child" ? (side ? "mm-drop-" + side : "mm-drop-child") : "mm-drop-" + mode);
      this.drag.ghost.textContent = mode === "center" ? "Vira o tema central" : (this.nodes.get(this.drag.id).text || "Tópico");
      this.drag.ghost.classList.toggle("is-center", mode === "center");
      break;
    }
  };

  MindMap.prototype.onPointerUp = function () {
    if (this.marquee) { this.finishMarquee(); return; }
    if (this.pan) {
      const clickedBackground = this.press && this.press.background && !this.pan.moved;
      this.pan = null;
      this.stage.classList.remove("is-panning");
      if (clickedBackground) this.select(null);
      this.press = null;
      return;
    }
    if (this.drag) {
      const drag = this.drag;
      this.drag = null;
      drag.ghost.remove();
      const el = this.els.get(drag.id);
      if (el) el.classList.remove("is-dragging");
      if (drag.target) {
        const target = this.els.get(drag.target.id);
        if (target) target.classList.remove("mm-drop-child", "mm-drop-before", "mm-drop-after", "mm-drop-left", "mm-drop-right", "mm-drop-center");
        this.moveTo(drag.id, drag.target.id, drag.target.mode, drag.target.side);
      }
    }
    this.press = null;
  };

  MindMap.prototype.onDoubleClick = function (e) {
    const id = this.nodeFromEvent(e);
    if (id && this.canEdit) { e.preventDefault(); this.startEditing(id, { selectAll: true }); }
  };

  MindMap.prototype.onWheel = function (e) {
    e.preventDefault();
    const rect = this.stage.getBoundingClientRect();
    const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
    this.zoomAt(this.view.zoom * factor, e.clientX - rect.left, e.clientY - rect.top);
  };

  window.CorexScreens.mindmap = Object.freeze({ render, queueOutline });
})();
