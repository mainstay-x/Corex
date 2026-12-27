(function () {
  "use strict";
  window.CorexScreens = window.CorexScreens || {};
  const am = window.CorexScreens.amLeads;

  async function render(context) {
    const ui = window.CorexSdr;
    const admin = am.isAdmin(context);
    const readers = [() => context.api.listAmLeads(), () => context.api.listAmOwners(), () => (admin ? context.api.listAmSales() : [])];
    const loaded = await am.load(context, readers);
    if (!loaded) return;
    let [leads, owners, sales] = loaded;
    let dragging = null;
    let draggingColumn = null;
    const ORDER_KEY = "corex-am-funil-ordem";
    const savedOrder = () => {
      let list = [];
      try { list = JSON.parse(localStorage.getItem(ORDER_KEY) || "[]"); } catch (_error) { list = []; }
      const known = Array.isArray(list) ? list.filter((etapa) => am.ETAPAS.includes(etapa)) : [];
      return known.concat(am.ETAPAS.filter((etapa) => !known.includes(etapa)));
    };
    let order = savedOrder();
    function saveOrder(next) {
      order = next;
      try { localStorage.setItem(ORDER_KEY, JSON.stringify(order)); } catch (_error) { /* sem armazenamento local */ }
      draw();
    }
    function moveColumn(etapa, toIndex) {
      const next = order.filter((item) => item !== etapa);
      next.splice(Math.max(0, Math.min(toIndex, next.length)), 0, etapa);
      if (next.join("|") !== order.join("|")) saveOrder(next);
    }

    const toolbar = am.crmToolbar(context, () => open(null));
    const filters = context.make("div", "filter-bar surface-card");
    const search = ui.input("am-funil-search", "search", "", false);
    search.placeholder = "Buscar nome, telefone ou cidade";
    const ownerFilter = ui.select("am-funil-dono", am.ownerOptions(owners).concat({ value: "sem", label: "Sem dono" }), "", true);
    ownerFilter.firstChild.textContent = "Todos os donos";
    const count = context.make("span", "result-count");
    const reset = context.make("button", "button button-secondary", "Ordem padrão das colunas");
    reset.type = "button";
    reset.addEventListener("click", () => saveOrder(am.ETAPAS.slice()));
    filters.append(search, ownerFilter, count, reset);
    const host = context.make("div");
    context.workspace.append(toolbar, filters, host);

    async function reload() {
      try {
        [leads, owners, sales] = await Promise.all(readers.map((reader) => reader()));
        draw();
      } catch (error) {
        context.toast(error.message, "error");
      }
    }

    function open(lead) {
      context.openPanel(lead ? lead.nome : "Novo lead", am.leadForm(context, lead, owners, reload));
    }

    async function move(lead, etapa) {
      const previous = lead.etapa;
      if (previous === etapa) return;
      lead.etapa = etapa;
      draw();
      try {
        const saved = await context.api.updateAmLead(lead.id, { etapa });
        Object.assign(lead, saved);
        draw();
        if (admin && etapa === "Fechado" && host.isConnected && !sales.some((sale) => sale.lead_id === lead.id)) {
          context.openPanel("Venda: " + lead.nome, window.CorexScreens.amBoletim.saleForm(context, lead, null, reload));
        }
      } catch (error) {
        lead.etapa = previous;
        draw();
        context.toast(error.message, "error");
      }
    }

    function card(lead) {
      const item = context.make("article", "kanban-card is-draggable");
      item.style.setProperty("--card-line", am.corDaEtapa(lead.etapa));
      item.tabIndex = 0;
      item.draggable = true;
      item.dataset.id = lead.id;
      item.append(context.make("b", "kanban-card-name", lead.nome), context.make("span", "kanban-card-course", [lead.icp, lead.origem].filter(Boolean).join(" · ")));
      const meta = context.make("div", "kanban-card-meta");
      meta.appendChild(context.make("span", "badge " + (lead.dono_id ? "success" : "neutral"), am.ownerName(owners, lead.dono_id) || "Sem dono"));
      if (lead.data_da_call) meta.appendChild(context.make("span", "badge neutral", "Call " + am.formatCall(lead.data_da_call)));
      item.appendChild(meta);
      const target = ui.select("", am.ETAPAS.filter((etapa) => etapa !== lead.etapa).map((value) => ({ value, label: value })), "", true);
      target.firstChild.textContent = "Mover para…";
      target.className = "kanban-move";
      target.setAttribute("aria-label", "Mover " + lead.nome + " para outra etapa");
      ["click", "pointerdown", "mousedown", "keydown"].forEach((type) => target.addEventListener(type, (event) => event.stopPropagation()));
      target.addEventListener("change", () => { if (target.value) move(lead, target.value); });
      item.appendChild(target);
      item.addEventListener("click", () => open(lead));
      item.addEventListener("keydown", (event) => { if (event.key === "Enter") open(lead); });
      item.addEventListener("dragstart", (event) => {
        dragging = lead;
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", lead.id);
        // Mudar estilos dentro do dragstart faz o Chrome encerrar o arrasto: aplica no próximo ciclo.
        window.setTimeout(() => item.classList.add("is-dragging"), 0);
      });
      item.addEventListener("dragend", () => { dragging = null; item.classList.remove("is-dragging"); });
      return item;
    }

    function draw() {
      const old = host.querySelector(".kanban-board");
      const left = old ? old.scrollLeft : 0;
      const top = window.scrollY;
      context.clear(host);
      const text = search.value.trim().toLowerCase();
      const digits = text.replace(/\D/g, "");
      const shown = leads.filter((lead) => (!text || [lead.nome, lead.cidade].some((value) => String(value || "").toLowerCase().includes(text)) || (digits && String(lead.telefone || "").replace(/\D/g, "").includes(digits)))
        && (!ownerFilter.value || (ownerFilter.value === "sem" ? !lead.dono_id : lead.dono_id === ownerFilter.value)));
      count.textContent = shown.length === 1 ? "1 lead" : shown.length + " leads";
      const board = context.make("div", "kanban-board");
      reset.hidden = order.join("|") === am.ETAPAS.join("|");
      const columns = leads.some((lead) => !lead.etapa) ? [null].concat(order) : order;
      columns.forEach((etapa) => {
        const items = shown.filter((lead) => (lead.etapa || null) === etapa);
        const column = context.make("section", "kanban-column am-stage-column");
        column.style.setProperty("--stage-color", am.corDaEtapa(etapa));
        column.setAttribute("aria-label", etapa || "Sem etapa");
        const head = context.make("div", "kanban-column-head");
        const title = context.make("span", "kanban-column-title");
        title.append(context.make("i", "am-stage-dot"), document.createTextNode(etapa || "Sem etapa"));
        head.append(title, context.make("span", "kanban-column-count", String(items.length)));
        if (etapa) {
          const index = order.indexOf(etapa);
          const arrows = context.make("span", "am-col-arrows");
          [["‹", -1, "para a esquerda"], ["›", 1, "para a direita"]].forEach(([label, step, where]) => {
            const arrow = context.make("button", "am-col-arrow", label);
            arrow.type = "button";
            arrow.title = "Mover coluna " + where;
            arrow.setAttribute("aria-label", "Mover a coluna " + etapa + " " + where);
            arrow.disabled = index + step < 0 || index + step >= order.length;
            arrow.addEventListener("click", (event) => { event.stopPropagation(); moveColumn(etapa, index + step); });
            arrows.appendChild(arrow);
          });
          head.appendChild(arrows);
          head.draggable = true;
          head.title = "Arraste para mudar a coluna de lugar";
          head.classList.add("is-movable");
          head.addEventListener("dragstart", (event) => {
            draggingColumn = etapa;
            event.dataTransfer.effectAllowed = "move";
            event.dataTransfer.setData("text/plain", "coluna:" + etapa);
            window.setTimeout(() => column.classList.add("is-dragging-column"), 0);
          });
          head.addEventListener("dragend", () => { draggingColumn = null; column.classList.remove("is-dragging-column"); });
        }
        const list = context.make("div", "kanban-column-list");
        items.forEach((lead) => list.appendChild(card(lead)));
        if (!items.length) list.appendChild(context.make("p", "kanban-empty", "Nenhum lead"));
        column.append(head, list);
        if (etapa) {
          column.addEventListener("dragover", (event) => {
            if ((dragging && dragging.etapa !== etapa) || (draggingColumn && draggingColumn !== etapa)) { event.preventDefault(); column.classList.add("is-over"); }
          });
          column.addEventListener("dragleave", (event) => { if (!column.contains(event.relatedTarget)) column.classList.remove("is-over"); });
          column.addEventListener("drop", (event) => {
            event.preventDefault();
            column.classList.remove("is-over");
            if (draggingColumn) {
              const moving = draggingColumn;
              draggingColumn = null;
              moveColumn(moving, order.indexOf(etapa));
              return;
            }
            const lead = dragging;
            dragging = null;
            if (lead) move(lead, etapa);
          });
        }
        board.appendChild(column);
      });
      host.appendChild(board);
      board.scrollLeft = left;
      if (window.scrollY !== top) window.scrollTo(window.scrollX, top);
    }

    [search, ownerFilter].forEach((control) => control.addEventListener("input", draw));
    draw();
  }

  window.CorexScreens.amFunil = { render };
})();
