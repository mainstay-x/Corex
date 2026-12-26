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

    const toolbar = context.make("div", "screen-toolbar");
    const copy = context.make("div", "screen-toolbar-copy");
    copy.append(context.make("h2", "", "Funil de leads"), context.make("p", "", "Arraste o card para mudar a etapa do lead."));
    const create = context.make("button", "button button-primary", "Novo lead");
    create.type = "button";
    create.addEventListener("click", () => open(null));
    toolbar.append(copy, create);
    const filters = context.make("div", "filter-bar surface-card");
    const search = ui.input("am-funil-search", "search", "", false);
    search.placeholder = "Buscar nome, telefone ou cidade";
    const ownerFilter = ui.select("am-funil-dono", am.ownerOptions(owners).concat({ value: "sem", label: "Sem dono" }), "", true);
    ownerFilter.firstChild.textContent = "Todos os donos";
    const count = context.make("span", "result-count");
    filters.append(search, ownerFilter, count);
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
      const columns = leads.some((lead) => !lead.etapa) ? [null].concat(am.ETAPAS) : am.ETAPAS;
      columns.forEach((etapa) => {
        const items = shown.filter((lead) => (lead.etapa || null) === etapa);
        const column = context.make("section", "kanban-column");
        column.setAttribute("aria-label", etapa || "Sem etapa");
        const head = context.make("div", "kanban-column-head");
        head.append(context.make("span", "kanban-column-title", etapa || "Sem etapa"), context.make("span", "kanban-column-count", String(items.length)));
        const list = context.make("div", "kanban-column-list");
        items.forEach((lead) => list.appendChild(card(lead)));
        if (!items.length) list.appendChild(context.make("p", "kanban-empty", "Nenhum lead"));
        column.append(head, list);
        if (etapa) {
          column.addEventListener("dragover", (event) => { if (dragging && dragging.etapa !== etapa) { event.preventDefault(); column.classList.add("is-over"); } });
          column.addEventListener("dragleave", (event) => { if (!column.contains(event.relatedTarget)) column.classList.remove("is-over"); });
          column.addEventListener("drop", (event) => {
            event.preventDefault();
            column.classList.remove("is-over");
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
