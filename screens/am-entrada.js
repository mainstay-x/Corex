(function () {
  "use strict";
  window.CorexScreens = window.CorexScreens || {};
  const rules = window.CorexAmRegras;
  const am = window.CorexScreens.amLeads;

  async function render(context) {
    const ui = window.CorexSdr;
    const boletim = window.CorexScreens.amBoletim;
    const admin = am.isAdmin(context);
    const readers = [() => context.api.listAmLeads(), () => context.api.listAmOwners()];
    const loaded = await am.load(context, readers);
    if (!loaded) return;
    let [leads, owners] = loaded;

    const toolbar = context.make("div", "screen-toolbar");
    const copy = context.make("div", "screen-toolbar-copy");
    copy.append(context.make("h2", "", "Controle de leads"), context.make("p", "", "Entrada e dono de cada lead. O dono define quem recebe a comissão quando a venda fecha."));
    const create = context.make("button", "button button-primary", "Novo lead");
    create.type = "button";
    create.addEventListener("click", () => open(null));
    toolbar.append(copy, create);
    const filters = context.make("div", "filter-bar surface-card");
    const search = ui.input("am-entrada-search", "search", "", false);
    search.placeholder = "Buscar nome ou telefone";
    const ownerFilter = ui.select("am-entrada-dono", am.ownerOptions(owners).concat({ value: "sem", label: "Sem dono" }), "", true);
    ownerFilter.firstChild.textContent = "Todos os donos";
    const months = [...new Set(leads.map((lead) => rules.monthOf(lead.data_entrada)))].sort().reverse();
    const monthFilter = ui.select("am-entrada-mes", months.map((value) => ({ value, label: boletim.monthLabel(value) })), "", true);
    monthFilter.firstChild.textContent = "Todas as entradas";
    const count = context.make("span", "result-count");
    filters.append(search, ownerFilter, monthFilter, count);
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

    async function save(lead, changes) {
      try {
        Object.assign(lead, await context.api.updateAmLead(lead.id, changes));
      } catch (error) {
        context.toast(error.message, "error");
      }
      draw();
    }

    function inlineSelect(lead, options, value, emptyLabel, label, onChange) {
      const node = ui.select("", options, value || "", true);
      node.firstChild.textContent = emptyLabel;
      node.className = "am-inline";
      node.setAttribute("aria-label", label + " de " + lead.nome);
      node.addEventListener("change", () => { node.disabled = true; onChange(node.value || null); });
      return node;
    }

    function draw() {
      context.clear(host);
      const text = search.value.trim().toLowerCase();
      const digits = text.replace(/\D/g, "");
      const base = leads.filter((lead) => (!text || lead.nome.toLowerCase().includes(text) || (digits && String(lead.telefone || "").replace(/\D/g, "").includes(digits)))
        && (!monthFilter.value || rules.monthOf(lead.data_entrada) === monthFilter.value));
      const shown = base.filter((lead) => !ownerFilter.value || (ownerFilter.value === "sem" ? !lead.dono_id : lead.dono_id === ownerFilter.value))
        .sort((a, b) => b.data_entrada.localeCompare(a.data_entrada));
      count.textContent = shown.length === 1 ? "1 lead" : shown.length + " leads";
      host.appendChild(boletim.metrics(context, am.activeOwners(owners).map((owner) => [owner.nome, String(base.filter((lead) => lead.dono_id === owner.id).length)])
        .concat([["Sem dono", String(base.filter((lead) => !lead.dono_id).length)]])));
      if (!shown.length) {
        host.appendChild(context.make("div", "empty-state", "Nenhum lead encontrado."));
        return;
      }
      host.appendChild(am.dataTable(context, ["Entrada", "Lead", "Telefone", "Origem", "Etapa", "Dono", "Quem captou", "Protegido até"], shown.map((lead) => {
        const owner = owners.find((item) => item.id === lead.dono_id);
        const isSdr = owner && owner.tipo === "sdr";
        const captacao = am.CAPTACAO.find((item) => item.value === lead.captacao);
        const ownerCell = admin ? inlineSelect(lead, am.ownerOptions(owners), lead.dono_id, "Sem dono", "Dono", (value) => save(lead, { dono_id: value, captacao: null })) : owner ? owner.nome : "Sem dono";
        const captacaoCell = !isSdr ? "" : admin ? inlineSelect(lead, am.CAPTACAO, lead.captacao, "Marcar…", "Quem captou", (value) => save(lead, { captacao: value })) : captacao ? captacao.label : "";
        const limit = rules.protectedUntil(lead, owner);
        return { cells: [boletim.day(lead.data_entrada), lead.nome, lead.telefone || "", lead.origem || "", lead.etapa || "", ownerCell, captacaoCell, boletim.day(limit)], open: () => open(lead) };
      })));
    }

    [search, ownerFilter, monthFilter].forEach((control) => control.addEventListener("input", draw));
    draw();
  }

  window.CorexScreens.amEntrada = { render };
})();
