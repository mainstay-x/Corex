(function () {
  "use strict";
  window.CorexScreens = window.CorexScreens || {};

  // Fluxo (quadro do tipo "fluxo"): nós com tipo, saídas por resposta e setas entre eles.
  // Nós e setas ficam em corex_board_objects, com type flow_node e flow_edge.

  const HISTORY_LIMIT = 100;
  const NODE_W = 280;
  const MIN_ZOOM = 0.2;
  const MAX_ZOOM = 2;
  const SAVE_DELAY = 800;
  const MAX_OPTIONS = 12;
  const KINDS = {
    pergunta: { label: "Pergunta", icon: "?" },
    condicao: { label: "Condição", icon: "⑂" },
    acao: { label: "Ação", icon: "⚡" },
    redirecionar: { label: "Redirecionar", icon: "↗" },
  };

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const newId = () => (window.crypto && window.crypto.randomUUID ? window.crypto.randomUUID() : "f" + Date.now().toString(16) + Math.random().toString(16).slice(2));

  function portsOf(props) {
    if (props.kind === "pergunta") {
      const options = (props.options || []).filter((item) => String(item).trim());
      return options.length ? options.map((label, index) => ({ id: "o" + index, label })) : [{ id: "next", label: "Próxima" }];
    }
    if (props.kind === "condicao") return [{ id: "true", label: "Verdadeiro" }, { id: "false", label: "Falso" }];
    if (props.kind === "acao") return [{ id: "next", label: "Depois" }];
    return [];
  }

  function fromRow(row) {
    return { id: row.id, x: Number(row.x), y: Number(row.y), width: Number(row.width) || NODE_W, height: Number(row.height) || 80, props: row.props || {}, createdBy: row.created_by || null };
  }

  const pendingImports = new Map();

  async function render(ctx, boardId) {
    const { workspace, make, clear, api, toast, navigate, onLeave } = ctx;
    clear(workspace);
    workspace.appendChild(make("div", "loading-state", "Abrindo fluxo…"));
    let data;
    try {
      data = await api.getBoard(boardId);
      if (data.board.kind !== "fluxo") throw new Error("Fluxo não encontrado ou sem acesso.");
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
    const flow = new Flow(ctx, data, boardId);
    workspace.appendChild(flow.root);
    flow.mount();
    const queued = pendingImports.get(boardId);
    if (queued) {
      pendingImports.delete(boardId);
      requestAnimationFrame(() => requestAnimationFrame(() => flow.importParsed(queued)));
    }
    onLeave(() => {
      flow.destroy();
      workspace.classList.remove("wb-mode");
    });
  }

  function Flow(ctx, data, boardId) {
    this.ctx = ctx;
    this.make = ctx.make;
    this.api = ctx.api;
    this.boardId = boardId;
    this.boardName = data.board.name;
    this.userId = data.userId;
    this.canEdit = data.role === "owner" || data.role === "editor";
    this.nodes = new Map();
    this.edges = new Map();
    this.els = new Map();
    this.edgeEls = new Map();
    data.objects.forEach((row) => {
      if (row.type === "flow_node") this.nodes.set(row.id, fromRow(row));
      else if (row.type === "flow_edge") this.edges.set(row.id, { id: row.id, props: row.props || {}, createdBy: row.created_by || null });
    });
    const vp = data.viewport;
    this.view = vp ? { x: Number(vp.x), y: Number(vp.y), zoom: clamp(Number(vp.zoom) || 1, MIN_ZOOM, MAX_ZOOM) } : null;
    this.sel = null;
    this.dirty = new Set();
    this.deleted = new Set();
    this.saveTimer = null;
    this.viewTimer = null;
    this.saving = false;
    this.listeners = [];
    this.history = [];
    this.future = [];
    this.base = this.captureStates();
    this.checkpointTimer = null;
    this.build();
  }

  Flow.prototype.on = function (target, type, handler, options) {
    target.addEventListener(type, handler, options);
    this.listeners.push(() => target.removeEventListener(type, handler, options));
  };

  Flow.prototype.build = function () {
    const make = this.make;
    this.root = make("div", "wb-root fl-root");
    this.stage = make("div", "wb-stage fl-stage");
    this.stage.tabIndex = 0;
    this.world = make("div", "fl-world");
    const ns = "http://www.w3.org/2000/svg";
    this.svg = document.createElementNS(ns, "svg");
    this.svg.setAttribute("class", "fl-edges");
    this.svg.setAttribute("width", "1");
    this.svg.setAttribute("height", "1");
    this.svg.innerHTML = '<defs><marker id="fl-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#66758a"></path></marker><marker id="fl-arrow-sel" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#0878e8"></path></marker></defs>';
    this.edgeLayer = document.createElementNS(ns, "g");
    this.svg.appendChild(this.edgeLayer);
    this.tempPath = document.createElementNS(ns, "path");
    this.tempPath.setAttribute("class", "fl-edge-temp");
    this.tempPath.setAttribute("marker-end", "url(#fl-arrow-sel)");
    this.tempPath.style.display = "none";
    this.svg.appendChild(this.tempPath);
    this.nodeLayer = make("div", "fl-nodes");
    this.world.append(this.svg, this.nodeLayer);
    this.stage.appendChild(this.world);
    this.hint = make("div", "fl-hint", this.canEdit ? "Use a barra acima para adicionar o primeiro nó." : "Este fluxo ainda está vazio.");
    this.stage.appendChild(this.hint);
    this.buildToolbar();
    this.root.appendChild(this.stage);
    if (this.ctx.dockTopbar) this.ctx.dockTopbar(this.toolbar); else this.root.prepend(this.toolbar);
  };

  Flow.prototype.buildToolbar = function () {
    const make = this.make;
    const bar = make("div", "fl-toolbar");
    this.toolbar = bar;
    const name = make("input", "fl-name");
    name.value = this.boardName;
    name.maxLength = 120;
    name.disabled = !this.canEdit;
    name.setAttribute("aria-label", "Nome do fluxo");
    name.addEventListener("change", async () => {
      const value = name.value.trim() || "Fluxo sem título";
      name.value = value;
      try { await this.api.renameBoard(this.boardId, value); this.boardName = value; } catch (error) { this.ctx.toast(error.message, "error"); name.value = this.boardName; }
    });
    bar.appendChild(name);
    this.sync = make("span", "wb-sync fl-sync", "Salvo");
    bar.appendChild(this.sync);
    const button = (label, title, handler, className) => {
      const b = make("button", "fl-btn" + (className ? " " + className : ""), label);
      b.type = "button";
      b.title = title;
      b.addEventListener("click", handler);
      bar.appendChild(b);
      return b;
    };
    if (this.canEdit) {
      Object.keys(KINDS).forEach((kind) => button(KINDS[kind].icon + " " + KINDS[kind].label, "Adicionar " + KINDS[kind].label.toLowerCase(), () => this.addNode(kind), "fl-add fl-add-" + kind));
      bar.appendChild(make("span", "fl-sep"));
      this.undoButton = button("Desfazer", "Desfazer (Ctrl+Z)", () => this.undo());
      this.redoButton = button("Refazer", "Refazer (Ctrl+Shift+Z)", () => this.redo());
      this.updateHistoryButtons();
      bar.appendChild(make("span", "fl-sep"));
      button("Organizar", "Organizar da esquerda para a direita", () => this.autoLayout());
      this.deleteButton = button("Excluir", "Excluir a seleção (Delete)", () => this.deleteSelection(), "fl-danger");
      this.deleteButton.disabled = true;
    }
    button("Exportar", "Baixar o fluxo em JSON do Corex", () => this.exportFile(), "fl-text");
    if (this.canEdit) button("Importar", "Importar JSON do Corex ou Mermaid", () => this.importFile(), "fl-text");
    button("Ajustar", "Ajustar à tela", () => this.fit());
    button("−", "Diminuir", () => this.zoomBy(1 / 1.25));
    this.zoomLabel = make("span", "fl-zoom", "100%");
    bar.appendChild(this.zoomLabel);
    button("+", "Aumentar", () => this.zoomBy(1.25));
  };

  Flow.prototype.mount = function () {
    this.on(this.stage, "pointerdown", (e) => this.onPointerDown(e));
    this.on(this.stage, "wheel", (e) => this.onWheel(e), { passive: false });
    this.on(document, "keydown", (e) => this.onKey(e));
    this.on(window, "beforeunload", () => this.flushSync());
    this.nodes.forEach((node) => this.renderNode(node));
    requestAnimationFrame(() => {
      this.measureAll();
      if (!this.view) this.fit(); else this.applyView();
      this.updateEdges();
    });
    this.hint.hidden = this.nodes.size > 0;
  };

  Flow.prototype.destroy = function () {
    this.listeners.forEach((off) => off());
    this.listeners = [];
    if (this.saveTimer) { clearTimeout(this.saveTimer); this.save(); }
    if (this.viewTimer) { clearTimeout(this.viewTimer); this.persistView(); }
    this.ctx.closePanel();
  };

  Flow.prototype.flushSync = function () { if (this.saveTimer) { clearTimeout(this.saveTimer); this.save(); } };

  // ---- Visão (pan e zoom) ----
  Flow.prototype.applyView = function () {
    this.world.style.transform = "translate(" + this.view.x + "px," + this.view.y + "px) scale(" + this.view.zoom + ")";
    this.zoomLabel.textContent = Math.round(this.view.zoom * 100) + "%";
    this.stage.style.backgroundSize = 20 * this.view.zoom + "px " + 20 * this.view.zoom + "px";
    this.stage.style.backgroundPosition = this.view.x + "px " + this.view.y + "px";
    if (this.viewTimer) clearTimeout(this.viewTimer);
    this.viewTimer = setTimeout(() => this.persistView(), 1500);
  };

  Flow.prototype.persistView = function () {
    this.viewTimer = null;
    if (!this.view) return;
    this.api.saveBoardViewport(this.boardId, this.view).catch(() => {});
  };

  Flow.prototype.toWorld = function (clientX, clientY) {
    const rect = this.stage.getBoundingClientRect();
    return { x: (clientX - rect.left - this.view.x) / this.view.zoom, y: (clientY - rect.top - this.view.y) / this.view.zoom };
  };

  Flow.prototype.zoomAt = function (factor, clientX, clientY) {
    const rect = this.stage.getBoundingClientRect();
    const cx = clientX === undefined ? rect.left + rect.width / 2 : clientX;
    const cy = clientY === undefined ? rect.top + rect.height / 2 : clientY;
    const before = this.toWorld(cx, cy);
    this.view.zoom = clamp(this.view.zoom * factor, MIN_ZOOM, MAX_ZOOM);
    this.view.x = cx - rect.left - before.x * this.view.zoom;
    this.view.y = cy - rect.top - before.y * this.view.zoom;
    this.applyView();
  };

  Flow.prototype.zoomBy = function (factor) { this.zoomAt(factor); };

  Flow.prototype.onWheel = function (e) {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX)) this.zoomAt(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX, e.clientY);
    else { this.view.x -= e.deltaX; this.applyView(); }
  };

  Flow.prototype.fit = function () {
    const rect = this.stage.getBoundingClientRect();
    if (!this.nodes.size) { this.view = { x: rect.width / 2 - NODE_W / 2, y: rect.height / 3, zoom: 1 }; this.applyView(); return; }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    this.nodes.forEach((n) => { minX = Math.min(minX, n.x); minY = Math.min(minY, n.y); maxX = Math.max(maxX, n.x + n.width); maxY = Math.max(maxY, n.y + n.height); });
    const pad = 70;
    const zoom = clamp(Math.min((rect.width - pad * 2) / (maxX - minX), (rect.height - pad * 2 - 40) / (maxY - minY)), MIN_ZOOM, 1);
    this.view = { zoom, x: rect.width / 2 - ((minX + maxX) / 2) * zoom, y: rect.height / 2 + 20 - ((minY + maxY) / 2) * zoom };
    this.applyView();
  };

  // ---- Nós ----
  Flow.prototype.renderNode = function (node) {
    const make = this.make;
    const old = this.els.get(node.id);
    const p = node.props;
    const kind = KINDS[p.kind] || KINDS.pergunta;
    const el = make("div", "fl-node fl-k-" + p.kind);
    el.dataset.id = node.id;
    el.style.left = node.x + "px";
    el.style.top = node.y + "px";
    el.style.width = node.width + "px";
    const head = make("div", "fl-node-head");
    head.appendChild(make("span", "fl-node-icon", kind.icon));
    head.appendChild(make("span", "fl-node-title", p.title || kind.label));
    if (p.kind === "pergunta") head.appendChild(make("span", "fl-node-flag", p.required === false ? "Opcional" : "Obrigatório"));
    el.appendChild(head);
    const body = [p.text, p.kind === "redirecionar" ? p.url : ""].filter(Boolean).join("\n");
    if (body) el.appendChild(make("div", "fl-node-body", body));
    portsOf(p).forEach((port) => {
      const row = make("div", "fl-port-row");
      row.appendChild(make("span", "fl-port-label", port.label));
      const dot = make("span", "fl-port");
      dot.dataset.port = port.id;
      dot.title = "Arraste até outro nó para ligar";
      row.appendChild(dot);
      el.appendChild(row);
    });
    if (this.sel && this.sel.type === "node" && this.sel.id === node.id) el.classList.add("is-selected");
    if (old) old.replaceWith(el); else this.nodeLayer.appendChild(el);
    this.els.set(node.id, el);
    return el;
  };

  Flow.prototype.measureAll = function () {
    this.nodes.forEach((node) => this.measure(node));
  };

  Flow.prototype.measure = function (node) {
    const el = this.els.get(node.id);
    if (!el) return;
    const h = el.offsetHeight;
    if (h && Math.abs(h - node.height) > 1) { node.height = h; this.markDirty(node.id); }
  };

  Flow.prototype.addNode = function (kind) {
    const rect = this.stage.getBoundingClientRect();
    const selected = this.sel && this.sel.type === "node" ? this.nodes.get(this.sel.id) : null;
    const center = this.toWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
    const defaults = {
      pergunta: { title: "Nova pergunta", text: "", required: true, options: [] },
      condicao: { title: "Condição", text: "", },
      acao: { title: "Ação", text: "" },
      redirecionar: { title: "Redirecionar", text: "", url: "" },
    }[kind];
    const node = {
      id: newId(), x: selected ? selected.x + selected.width + 90 : Math.round(center.x - NODE_W / 2), y: selected ? selected.y : Math.round(center.y - 40),
      width: NODE_W, height: 80, props: { kind, ...defaults }, createdBy: this.userId,
    };
    this.nodes.set(node.id, node);
    this.renderNode(node);
    this.measure(node);
    this.markDirty(node.id);
    if (selected) {
      const first = portsOf(selected.props).find((port) => !this.edgeFrom(selected.id, port.id));
      if (first) this.setEdge(selected.id, first.id, node.id);
    }
    this.hint.hidden = true;
    this.select({ type: "node", id: node.id });
    this.updateEdges();
  };

  Flow.prototype.deleteNode = function (id) {
    this.nodes.delete(id);
    const el = this.els.get(id);
    if (el) el.remove();
    this.els.delete(id);
    this.deleted.add(id);
    this.dirty.delete(id);
    [...this.edges.values()].filter((edge) => edge.props.from === id || edge.props.to === id).forEach((edge) => this.deleteEdge(edge.id));
    this.hint.hidden = this.nodes.size > 0;
  };

  // ---- Setas ----
  Flow.prototype.edgeFrom = function (from, port) {
    return [...this.edges.values()].find((edge) => edge.props.from === from && edge.props.port === port) || null;
  };

  Flow.prototype.setEdge = function (from, port, to) {
    if (from === to || !this.nodes.has(from) || !this.nodes.has(to)) return;
    const existing = this.edgeFrom(from, port);
    if (existing) { existing.props = { from, port, to }; this.markDirty(existing.id); return; }
    const edge = { id: newId(), props: { from, port, to }, createdBy: this.userId };
    this.edges.set(edge.id, edge);
    this.markDirty(edge.id);
  };

  Flow.prototype.deleteEdge = function (id) {
    this.edges.delete(id);
    this.deleted.add(id);
    this.dirty.delete(id);
    const group = this.edgeEls.get(id);
    if (group) group.remove();
    this.edgeEls.delete(id);
    if (this.sel && this.sel.type === "edge" && this.sel.id === id) this.select(null);
  };

  Flow.prototype.pruneEdges = function (nodeId) {
    const node = this.nodes.get(nodeId);
    const valid = new Set(portsOf(node.props).map((port) => port.id));
    [...this.edges.values()].filter((edge) => edge.props.from === nodeId && !valid.has(edge.props.port)).forEach((edge) => this.deleteEdge(edge.id));
  };

  Flow.prototype.portPoint = function (nodeId, portId) {
    const node = this.nodes.get(nodeId);
    const el = this.els.get(nodeId);
    if (!node || !el) return null;
    const dot = [...el.querySelectorAll(".fl-port")].find((item) => item.dataset.port === portId);
    if (!dot) return null;
    const row = dot.parentElement;
    return { x: node.x + el.offsetWidth, y: node.y + row.offsetTop + row.offsetHeight / 2 };
  };

  const curve = (a, b) => {
    const dx = Math.max(50, Math.abs(b.x - a.x) / 2);
    return "M" + a.x + "," + a.y + " C" + (a.x + dx) + "," + a.y + " " + (b.x - dx) + "," + b.y + " " + b.x + "," + b.y;
  };

  Flow.prototype.updateEdges = function () {
    const ns = "http://www.w3.org/2000/svg";
    this.edges.forEach((edge) => {
      const from = this.portPoint(edge.props.from, edge.props.port);
      const target = this.nodes.get(edge.props.to);
      let group = this.edgeEls.get(edge.id);
      if (!from || !target) { if (group) group.style.display = "none"; return; }
      if (!group) {
        group = document.createElementNS(ns, "g");
        group.dataset.id = edge.id;
        const hit = document.createElementNS(ns, "path");
        hit.setAttribute("class", "fl-edge-hit");
        const line = document.createElementNS(ns, "path");
        line.setAttribute("class", "fl-edge");
        group.append(hit, line);
        this.edgeLayer.appendChild(group);
        this.edgeEls.set(edge.id, group);
      }
      group.style.display = "";
      const d = curve(from, { x: target.x, y: target.y + 22 });
      const paths = group.querySelectorAll("path");
      paths[0].setAttribute("d", d);
      paths[1].setAttribute("d", d);
      const selected = this.sel && this.sel.type === "edge" && this.sel.id === edge.id;
      paths[1].setAttribute("marker-end", "url(#" + (selected ? "fl-arrow-sel" : "fl-arrow") + ")");
      group.classList.toggle("is-selected", Boolean(selected));
    });
  };

  // ---- Seleção e painel ----
  Flow.prototype.select = function (sel) {
    this.sel = sel;
    this.els.forEach((el, id) => el.classList.toggle("is-selected", Boolean(sel && sel.type === "node" && sel.id === id)));
    if (this.deleteButton) this.deleteButton.disabled = !sel;
    this.updateEdges();
    if (sel && sel.type === "node") this.openPanel(this.nodes.get(sel.id)); else this.ctx.closePanel();
  };

  Flow.prototype.deleteSelection = function () {
    if (!this.canEdit || !this.sel) return;
    if (this.sel.type === "node") this.deleteNode(this.sel.id); else this.deleteEdge(this.sel.id);
    this.select(null);
    this.updateEdges();
    this.scheduleSave();
  };

  Flow.prototype.openPanel = function (node) {
    const make = this.make;
    const p = node.props;
    const form = make("div", "panel-form");
    const section = make("section", "form-section");
    section.appendChild(make("h3", "", KINDS[p.kind].label));
    const field = (label, control) => { const l = make("label", "", label); section.append(l, control); control.id = "fl-" + label; l.htmlFor = control.id; };
    const changed = (rebuild) => {
      this.renderNode(node);
      this.measure(node);
      if (rebuild) this.pruneEdges(node.id);
      this.markDirty(node.id);
      this.updateEdges();
    };
    const title = make("input");
    title.value = p.title || "";
    title.maxLength = 200;
    title.disabled = !this.canEdit;
    title.addEventListener("input", () => { p.title = title.value; changed(false); });
    field("Título", title);
    const text = make("textarea");
    text.rows = 3;
    text.maxLength = 2000;
    text.value = p.text || "";
    text.disabled = !this.canEdit;
    text.addEventListener("input", () => { p.text = text.value; changed(false); });
    field(p.kind === "condicao" ? "Regra da condição" : p.kind === "acao" ? "O que acontece" : "Descrição", text);
    if (p.kind === "pergunta") {
      const required = make("input");
      required.type = "checkbox";
      required.checked = p.required !== false;
      required.disabled = !this.canEdit;
      required.addEventListener("change", () => { p.required = required.checked; changed(false); });
      field("Resposta obrigatória", required);
      const options = make("textarea");
      options.rows = 5;
      options.value = (p.options || []).join("\n");
      options.disabled = !this.canEdit;
      options.placeholder = "Uma opção por linha. Cada opção ganha a sua saída.";
      options.addEventListener("input", () => { p.options = options.value.split("\n").slice(0, MAX_OPTIONS).map((item) => item.slice(0, 120)); changed(true); });
      field("Opções de resposta", options);
    }
    if (p.kind === "redirecionar") {
      const url = make("input");
      url.type = "url";
      url.value = p.url || "";
      url.placeholder = "https://";
      url.maxLength = 500;
      url.disabled = !this.canEdit;
      url.addEventListener("input", () => { p.url = url.value; changed(false); });
      field("Endereço de destino", url);
    }
    form.appendChild(section);
    if (this.canEdit) {
      const actions = make("div", "form-actions");
      const remove = make("button", "button button-danger", "Excluir nó");
      remove.type = "button";
      remove.addEventListener("click", () => this.deleteSelection());
      actions.appendChild(remove);
      form.appendChild(actions);
    }
    this.ctx.openPanel(KINDS[p.kind].label, form);
  };

  // ---- Mouse ----
  Flow.prototype.onPointerDown = function (e) {
    if (e.button !== 0) return;
    const portEl = e.target.closest(".fl-port");
    const nodeEl = e.target.closest(".fl-node");
    const edgeEl = e.target.closest(".fl-edge-hit");
    this.stage.focus({ preventScroll: true });
    if (portEl && this.canEdit) { this.startConnect(e, nodeEl.dataset.id, portEl.dataset.port); return; }
    if (nodeEl) { this.startDrag(e, nodeEl.dataset.id); return; }
    if (edgeEl) { this.select({ type: "edge", id: edgeEl.parentNode.dataset.id }); return; }
    this.startPan(e);
  };

  Flow.prototype.track = function (e, move, up) {
    const target = this.stage;
    target.setPointerCapture(e.pointerId);
    const onMove = (ev) => move(ev);
    const onUp = (ev) => {
      target.removeEventListener("pointermove", onMove);
      target.removeEventListener("pointerup", onUp);
      target.removeEventListener("pointercancel", onUp);
      try { target.releasePointerCapture(e.pointerId); } catch (_ignored) { /* já liberado */ }
      up(ev);
    };
    target.addEventListener("pointermove", onMove);
    target.addEventListener("pointerup", onUp);
    target.addEventListener("pointercancel", onUp);
  };

  Flow.prototype.startPan = function (e) {
    const start = { x: e.clientX, y: e.clientY, vx: this.view.x, vy: this.view.y };
    let moved = false;
    this.stage.classList.add("is-panning");
    this.track(e, (ev) => {
      if (Math.abs(ev.clientX - start.x) + Math.abs(ev.clientY - start.y) > 3) moved = true;
      this.view.x = start.vx + ev.clientX - start.x;
      this.view.y = start.vy + ev.clientY - start.y;
      this.applyView();
    }, () => {
      this.stage.classList.remove("is-panning");
      if (!moved) this.select(null);
    });
  };

  Flow.prototype.startDrag = function (e, id) {
    const node = this.nodes.get(id);
    this.select({ type: "node", id });
    if (!this.canEdit) return;
    const start = this.toWorld(e.clientX, e.clientY);
    const origin = { x: node.x, y: node.y };
    let moved = false;
    this.track(e, (ev) => {
      const p = this.toWorld(ev.clientX, ev.clientY);
      if (!moved && Math.abs(p.x - start.x) + Math.abs(p.y - start.y) < 3 / this.view.zoom) return;
      moved = true;
      node.x = Math.round(origin.x + p.x - start.x);
      node.y = Math.round(origin.y + p.y - start.y);
      const el = this.els.get(id);
      el.style.left = node.x + "px";
      el.style.top = node.y + "px";
      this.updateEdges();
    }, () => { if (moved) this.markDirty(id); });
  };

  Flow.prototype.startConnect = function (e, fromId, portId) {
    const from = this.portPoint(fromId, portId);
    this.tempPath.style.display = "";
    this.track(e, (ev) => {
      const p = this.toWorld(ev.clientX, ev.clientY);
      this.tempPath.setAttribute("d", curve(from, p));
    }, (ev) => {
      this.tempPath.style.display = "none";
      const under = document.elementFromPoint(ev.clientX, ev.clientY);
      const targetEl = under && under.closest ? under.closest(".fl-node") : null;
      if (targetEl && targetEl.dataset.id !== fromId) {
        this.setEdge(fromId, portId, targetEl.dataset.id);
        this.updateEdges();
      }
    });
  };

  Flow.prototype.onKey = function (e) {
    const tag = e.target && e.target.tagName;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag) || (e.target && e.target.isContentEditable)) return;
    if (!this.root.isConnected) return;
    const mod = e.ctrlKey || e.metaKey;
    const key = String(e.key).toLowerCase();
    if (mod && key === "z" && !e.shiftKey) { e.preventDefault(); this.undo(); return; }
    if ((mod && key === "z" && e.shiftKey) || (mod && key === "y")) { e.preventDefault(); this.redo(); return; }
    if ((e.key === "Delete" || e.key === "Backspace") && this.sel) { e.preventDefault(); this.deleteSelection(); }
    else if (e.key === "Escape") this.select(null);
  };

  // ---- Organização automática: camadas da esquerda para a direita ----
  Flow.prototype.autoLayout = function () {
    if (!this.nodes.size) return;
    this.layoutNodes([...this.nodes.keys()], 0, 0);
    this.updateEdges();
    this.fit();
  };

  Flow.prototype.layoutNodes = function (list, x0, y0) {
    const ids = list.slice();
    const inSet = new Set(ids);
    const depth = new Map(ids.map((id) => [id, 0]));
    for (let pass = 0; pass < ids.length; pass++) {
      let changed = false;
      this.edges.forEach((edge) => {
        const a = edge.props.from, b = edge.props.to;
        if (!inSet.has(a) || !inSet.has(b)) return;
        if (depth.get(b) < depth.get(a) + 1 && depth.get(a) + 1 < ids.length) { depth.set(b, depth.get(a) + 1); changed = true; }
      });
      if (!changed) break;
    }
    const layers = new Map();
    ids.sort((a, b) => this.nodes.get(a).y - this.nodes.get(b).y).forEach((id) => {
      const d = depth.get(id);
      if (!layers.has(d)) layers.set(d, []);
      layers.get(d).push(id);
    });
    const gapY = 50, gapX = 130;
    const heights = new Map();
    layers.forEach((items, d) => heights.set(d, items.reduce((sum, id) => sum + this.nodes.get(id).height + gapY, -gapY)));
    const tallest = Math.max(...heights.values());
    layers.forEach((items, d) => {
      let y = (tallest - heights.get(d)) / 2;
      items.forEach((id) => {
        const node = this.nodes.get(id);
        node.x = Math.round(x0 + d * (NODE_W + gapX));
        node.y = Math.round(y0 + y);
        y += node.height + gapY;
        const el = this.els.get(id);
        el.style.left = node.x + "px";
        el.style.top = node.y + "px";
        this.markDirty(id);
      });
    });
  };

  // ---- Exportar e importar ----
  Flow.prototype.exportFile = function () {
    window.CorexFlowIO.download(this.boardName, [...this.nodes.values()], [...this.edges.values()]);
  };

  Flow.prototype.importFile = async function () {
    try {
      const file = await window.CorexFlowIO.pickFile();
      if (!file) return;
      const parsed = window.CorexFlowIO.parse(file.text);
      if (parsed.error) { this.ctx.toast(parsed.error, "error"); return; }
      this.importParsed(parsed);
    } catch (error) {
      this.ctx.toast(error.message, "error");
    }
  };

  Flow.prototype.importParsed = function (parsed) {
    if (!this.canEdit) return;
    let minX = Infinity, minY = Infinity, maxX = -Infinity;
    this.nodes.forEach((n) => { minX = Math.min(minX, n.x); minY = Math.min(minY, n.y); maxX = Math.max(maxX, n.x + n.width); });
    const hadNodes = this.nodes.size > 0;
    const ids = new Map();
    const created = [];
    parsed.nodes.forEach((item) => {
      const id = newId();
      ids.set(item.key, id);
      const hasPos = Number.isFinite(item.x) && Number.isFinite(item.y);
      const node = { id, x: hasPos ? item.x : 0, y: hasPos ? item.y : 0, width: NODE_W, height: 80, props: item.props, createdBy: this.userId, hasPos };
      this.nodes.set(id, node);
      created.push(node);
      this.renderNode(node);
    });
    this.measureAll();
    let placed = created.filter((n) => n.hasPos);
    parsed.edges.forEach((edge) => {
      const from = ids.get(edge.from), to = ids.get(edge.to);
      if (from && to) this.setEdge(from, edge.port, to);
    });
    const startX = hadNodes ? maxX + 160 : 0;
    const startY = hadNodes ? minY : 0;
    if (placed.length === created.length) {
      const ox = Math.min(...created.map((n) => n.x)), oy = Math.min(...created.map((n) => n.y));
      created.forEach((n) => {
        n.x = Math.round(n.x - ox + startX);
        n.y = Math.round(n.y - oy + startY);
        const el = this.els.get(n.id);
        el.style.left = n.x + "px";
        el.style.top = n.y + "px";
        this.markDirty(n.id);
      });
    } else {
      this.layoutNodes(created.map((n) => n.id), startX, startY);
    }
    created.forEach((n) => delete n.hasPos);
    this.hint.hidden = true;
    this.updateEdges();
    this.fit();
    const skipped = (parsed.warnings || []).length;
    this.ctx.toast("Importados " + created.length + " nós e " + parsed.edges.length + " ligações" + (skipped ? " (" + skipped + " aviso" + (skipped > 1 ? "s" : "") + ": " + parsed.warnings[0] + ")" : "") + ".", skipped ? "error" : "success");
  };

  // ---- Desfazer e refazer ----
  Flow.prototype.captureStates = function () {
    const states = new Map();
    this.nodes.forEach((n, id) => states.set(id, { type: "node", x: n.x, y: n.y, width: n.width, height: n.height, props: JSON.parse(JSON.stringify(n.props)), createdBy: n.createdBy }));
    this.edges.forEach((e, id) => states.set(id, { type: "edge", props: JSON.parse(JSON.stringify(e.props)), createdBy: e.createdBy }));
    return states;
  };

  const stateKey = (st) => (st ? st.type + JSON.stringify([st.x, st.y, st.props]) : "");

  Flow.prototype.queueCheckpoint = function () {
    if (this.applying || this.checkpointTimer) return;
    this.checkpointTimer = setTimeout(() => { this.checkpointTimer = null; this.checkpoint(); }, 0);
  };

  Flow.prototype.checkpoint = function () {
    if (this.applying || !this.canEdit) return;
    const current = this.captureStates();
    const before = new Map();
    const after = new Map();
    new Set([...this.base.keys(), ...current.keys()]).forEach((id) => {
      const a = this.base.get(id) || null;
      const b = current.get(id) || null;
      if (stateKey(a) !== stateKey(b)) { before.set(id, a); after.set(id, b); }
    });
    this.base = current;
    if (!before.size) return;
    const last = this.history[this.history.length - 1];
    const sameIds = last && last.after.size === after.size && [...after.keys()].every((id) => last.after.has(id));
    const textEdit = [...after.keys()].every((id) => before.get(id) && after.get(id) && before.get(id).x === after.get(id).x && before.get(id).y === after.get(id).y);
    if (sameIds && textEdit && Date.now() - last.time < 1500) {
      last.after = after;
      last.time = Date.now();
    } else {
      this.history.push({ before, after, time: Date.now() });
      if (this.history.length > HISTORY_LIMIT) this.history.shift();
    }
    this.future = [];
    this.updateHistoryButtons();
  };

  Flow.prototype.applyStates = function (states) {
    this.applying = true;
    try {
      states.forEach((st, id) => {
        const isNode = st ? st.type === "node" : this.nodes.has(id);
        if (isNode) {
          if (!st) {
            this.nodes.delete(id);
            const el = this.els.get(id);
            if (el) el.remove();
            this.els.delete(id);
            this.deleted.add(id);
            this.dirty.delete(id);
          } else {
            const node = { id, x: st.x, y: st.y, width: st.width, height: st.height, props: JSON.parse(JSON.stringify(st.props)), createdBy: st.createdBy };
            this.nodes.set(id, node);
            this.renderNode(node);
            this.markDirty(id);
          }
        } else if (!st) {
          this.edges.delete(id);
          const group = this.edgeEls.get(id);
          if (group) group.remove();
          this.edgeEls.delete(id);
          this.deleted.add(id);
          this.dirty.delete(id);
        } else {
          this.edges.set(id, { id, props: JSON.parse(JSON.stringify(st.props)), createdBy: st.createdBy });
          this.markDirty(id);
        }
      });
      this.nodes.forEach((node) => this.measure(node));
      this.hint.hidden = this.nodes.size > 0;
      this.select(null);
      this.updateEdges();
      this.scheduleSave();
    } finally {
      this.applying = false;
      if (this.checkpointTimer) { clearTimeout(this.checkpointTimer); this.checkpointTimer = null; }
      this.base = this.captureStates();
    }
  };

  Flow.prototype.undo = function () {
    if (!this.canEdit) return;
    if (this.checkpointTimer) { clearTimeout(this.checkpointTimer); this.checkpointTimer = null; this.checkpoint(); }
    const entry = this.history.pop();
    if (!entry) return;
    this.future.push(entry);
    this.applyStates(entry.before);
    this.updateHistoryButtons();
  };

  Flow.prototype.redo = function () {
    if (!this.canEdit) return;
    const entry = this.future.pop();
    if (!entry) return;
    this.history.push(entry);
    this.applyStates(entry.after);
    this.updateHistoryButtons();
  };

  Flow.prototype.updateHistoryButtons = function () {
    if (this.undoButton) this.undoButton.disabled = !this.history.length;
    if (this.redoButton) this.redoButton.disabled = !this.future.length;
  };

  // ---- Salvamento ----
  Flow.prototype.markDirty = function (id) {
    this.deleted.delete(id);
    this.dirty.add(id);
    this.scheduleSave();
  };

  Flow.prototype.scheduleSave = function () {
    if (!this.canEdit) return;
    this.queueCheckpoint();
    this.sync.textContent = "Salvando…";
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.save(), SAVE_DELAY);
  };

  Flow.prototype.rowFor = function (id) {
    const node = this.nodes.get(id);
    if (node) return { id, board_id: this.boardId, type: "flow_node", x: node.x, y: node.y, width: node.width, height: node.height, rotation: 0, z_index: 0, props: node.props, locked: false, created_by: node.createdBy };
    const edge = this.edges.get(id);
    if (edge) return { id, board_id: this.boardId, type: "flow_edge", x: 0, y: 0, width: 1, height: 1, rotation: 0, z_index: 0, props: edge.props, locked: false, created_by: edge.createdBy };
    return null;
  };

  Flow.prototype.save = async function () {
    this.saveTimer = null;
    if (this.saving) { this.scheduleSave(); return; }
    const upserts = [...this.dirty].map((id) => this.rowFor(id)).filter(Boolean);
    const deletes = [...this.deleted];
    this.dirty.clear();
    this.deleted.clear();
    if (!upserts.length && !deletes.length) { this.sync.textContent = "Salvo"; return; }
    this.saving = true;
    try {
      // Nós antes das setas: uma seta nova aponta para nós que já existem.
      await this.api.saveBoardObjects(upserts.sort((a, b) => (a.type === "flow_node" ? 0 : 1) - (b.type === "flow_node" ? 0 : 1)), deletes);
      this.sync.textContent = this.dirty.size || this.deleted.size ? "Salvando…" : "Salvo";
    } catch (error) {
      upserts.forEach((row) => this.dirty.add(row.id));
      deletes.forEach((id) => this.deleted.add(id));
      this.sync.textContent = "Erro ao salvar";
      this.ctx.toast(error.message, "error");
    } finally {
      this.saving = false;
    }
  };

  window.CorexScreens.flow = Object.freeze({ render, queueImport: (boardId, parsed) => pendingImports.set(boardId, parsed) });
})();
