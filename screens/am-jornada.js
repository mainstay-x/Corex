(function () {
  "use strict";
  window.CorexScreens = window.CorexScreens || {};
  const am = window.CorexScreens.amLeads;

  // Caminho até a venda e saídas laterais do funil da mentoria.
  const CAMINHO = ["Abordado", "Em conversa", "Qualificado", "Call agendada", "Fechado"];
  const SAIDAS = ["No-show", "Perdido", "Indicação", "Desqualificada"];
  const MAX_NOMES = 6;

  async function render(context) {
    const ui = window.CorexSdr;
    const readers = [() => context.api.listAmLeads(), () => context.api.listAmOwners()];
    const loaded = await am.load(context, readers);
    if (!loaded) return;
    let [leads, owners] = loaded;
    let selected = null;

    const toolbar = am.crmToolbar(context, () => open(null));
    const filters = context.make("div", "filter-bar surface-card");
    const ownerFilter = ui.select("am-jornada-dono", am.ownerOptions(owners).concat({ value: "sem", label: "Sem dono" }), "", true);
    ownerFilter.firstChild.textContent = "Todos os donos";
    const count = context.make("span", "result-count");
    filters.append(ownerFilter, count);
    const host = context.make("div", "am-stack");
    context.workspace.append(toolbar, filters, host);

    async function reload() {
      try {
        [leads, owners] = await Promise.all(readers.map((reader) => reader()));
        draw();
      } catch (error) {
        context.toast(error.message, "error");
      }
    }

    function open(lead) {
      context.openPanel(lead ? lead.nome : "Novo lead", am.leadForm(context, lead, owners, reload));
    }

    function chip(lead) {
      const node = context.make("button", "am-journey-chip", lead.nome);
      node.type = "button";
      node.title = "Abrir " + lead.nome;
      node.addEventListener("click", (event) => { event.stopPropagation(); open(lead); });
      return node;
    }

    function names(items, etapa) {
      const box = context.make("div", "am-journey-names");
      items.slice(0, MAX_NOMES).forEach((lead) => box.appendChild(chip(lead)));
      if (items.length > MAX_NOMES) {
        const more = context.make("button", "am-journey-more", "+" + (items.length - MAX_NOMES) + " ver todos");
        more.type = "button";
        more.addEventListener("click", () => { selected = etapa; draw(); });
        box.appendChild(more);
      }
      if (!items.length) box.appendChild(context.make("span", "am-journey-none", "Nenhum lead"));
      return box;
    }

    function draw() {
      context.clear(host);
      const shown = leads.filter((lead) => !ownerFilter.value || (ownerFilter.value === "sem" ? !lead.dono_id : lead.dono_id === ownerFilter.value));
      const inStage = (etapa) => shown.filter((lead) => lead.etapa === etapa);
      const naJornada = CAMINHO.slice(0, -1).reduce((sum, etapa) => sum + inStage(etapa).length, 0);
      count.textContent = naJornada === 1 ? "1 lead na jornada" : naJornada + " leads na jornada";

      const card = context.make("section", "surface-card am-journey");
      card.append(context.make("h3", "", "Jornada até a venda"), context.make("p", "", "Clique numa etapa para ver todos os leads dela."));
      const funnel = context.make("div", "am-journey-funnel");
      CAMINHO.forEach((etapa, index) => {
        const items = inStage(etapa);
        const row = context.make("div", "am-journey-row" + (selected === etapa ? " is-selected" : ""));
        row.style.setProperty("--stage-color", am.corDaEtapa(etapa));
        const top = 100 - index * 14, bottom = 100 - (index + 1) * 14;
        const layer = context.make("button", "am-journey-layer");
        layer.type = "button";
        layer.style.setProperty("--top", top + "%");
        layer.style.setProperty("--bottom", bottom + "%");
        layer.setAttribute("aria-label", etapa + ": " + items.length + (items.length === 1 ? " lead" : " leads"));
        layer.append(context.make("span", "am-journey-stage", etapa), context.make("b", "am-journey-count", String(items.length)));
        layer.addEventListener("click", () => { selected = selected === etapa ? null : etapa; draw(); });
        row.append(layer, names(items, etapa));
        funnel.appendChild(row);
      });
      card.appendChild(funnel);

      const exits = context.make("div", "am-journey-exits");
      exits.appendChild(context.make("span", "am-journey-exits-title", "Saíram do caminho"));
      SAIDAS.forEach((etapa) => {
        const items = inStage(etapa);
        const exit = context.make("button", "am-journey-exit" + (selected === etapa ? " is-selected" : ""));
        exit.type = "button";
        exit.style.setProperty("--stage-color", am.corDaEtapa(etapa));
        exit.append(context.make("i", "am-stage-dot"), document.createTextNode(etapa + " "), context.make("b", "", String(items.length)));
        exit.addEventListener("click", () => { selected = selected === etapa ? null : etapa; draw(); });
        exits.appendChild(exit);
      });
      card.appendChild(exits);
      const semEtapa = shown.filter((lead) => !lead.etapa);
      if (semEtapa.length) card.appendChild(context.make("p", "am-journey-note", semEtapa.length + (semEtapa.length === 1 ? " lead está sem etapa." : " leads estão sem etapa.")));
      host.appendChild(card);

      if (selected) {
        const items = inStage(selected);
        const list = context.make("section", "surface-card");
        list.style.setProperty("--stage-color", am.corDaEtapa(selected));
        list.appendChild(context.make("h3", "", selected + " (" + items.length + ")"));
        list.appendChild(items.length ? am.dataTable(context, ["Lead", "Dono", "Próximo passo", "Call"], items.map((lead) => ({
          cells: [lead.nome, am.ownerName(owners, lead.dono_id) || "Sem dono", lead.proximo_passo || "", am.formatCall(lead.data_da_call)],
          open: () => open(lead),
        }))) : context.make("div", "empty-state", "Nenhum lead nesta etapa."));
        host.appendChild(list);
      }
    }

    ownerFilter.addEventListener("input", draw);
    draw();
  }

  window.CorexScreens.amJornada = { render, CAMINHO, SAIDAS };
})();
