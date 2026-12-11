(function () {
  "use strict";
  window.CorexScreens = window.CorexScreens || {};

  const ETAPAS = ["Abordado", "Em conversa", "Qualificado", "Call agendada", "No-show", "Fechado", "Perdido", "Indicação", "Desqualificada"];
  const ICPS = ["ICP 1 - Mentoria", "ICP 2 - Assessoria", "Indefinido"];
  const ORIGENS = ["Tráfego pago", "Orgânico", "Instagram do Gerson"];
  const TEXT_FIELDS = [
    ["cidade", "Cidade"],
    ["proximo_passo", "Próximo passo"],
    ["momento", "Momento"],
    ["experiencia", "Experiência"],
    ["capital", "Capital"],
    ["decisores", "Decisores"],
    ["maior_dificuldade", "Maior dificuldade"],
    ["dor_nas_palavras_do_lead", "Dor nas palavras do lead"],
    ["objecoes", "Objeções"],
    ["ja_investiu_em_capacitacao", "Já investiu em capacitação"],
  ];
  const LONG_FIELDS = new Set(["proximo_passo", "maior_dificuldade", "dor_nas_palavras_do_lead", "objecoes", "decisores", "momento", "experiencia", "capital", "ja_investiu_em_capacitacao"]);

  function options(list) {
    return list.map((value) => ({ value, label: value }));
  }

  function formatCall(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(date);
  }

  function leadForm(context, lead, onSaved) {
    const ui = window.CorexSdr;
    const isNew = !lead;
    const data = lead || {};
    const form = context.make("form", "panel-form");
    const section = context.make("section", "form-section");
    const name = ui.input("am-nome", "text", data.nome || "", true);
    const phone = ui.input("am-telefone", "tel", data.telefone || "", false);
    const origem = ui.select("am-origem", options(ORIGENS), data.origem || "", true);
    origem.firstChild.textContent = "Não informada";
    const icp = ui.select("am-icp", options(ICPS), data.icp || "Indefinido");
    const etapa = ui.select("am-etapa", options(ETAPAS), data.etapa || "", true);
    etapa.firstChild.textContent = "Sem etapa";
    const call = ui.input("am-data-call", "datetime-local", data.data_da_call ? ui.localInputValue(data.data_da_call) : "", false);
    [["Nome", name], ["Telefone", phone], ["Origem", origem], ["ICP", icp], ["Etapa", etapa], ["Data da call", call]].forEach(([label, control]) => ui.field(context, section, label, control));

    const details = context.make("section", "form-section");
    details.appendChild(context.make("h3", "", "Qualificação"));
    const controls = {};
    TEXT_FIELDS.forEach(([key, label]) => {
      const control = LONG_FIELDS.has(key) ? document.createElement("textarea") : document.createElement("input");
      if (LONG_FIELDS.has(key)) control.rows = 2;
      control.id = "am-" + key;
      control.name = control.id;
      control.value = data[key] || "";
      controls[key] = control;
      ui.field(context, details, label, control);
    });

    const actions = context.make("div", "form-actions");
    const cancel = context.make("button", "button button-secondary", "Cancelar");
    cancel.type = "button";
    cancel.addEventListener("click", context.closePanel);
    const submit = context.make("button", "button button-primary", isNew ? "Salvar lead" : "Salvar alterações");
    submit.type = "submit";
    actions.append(cancel, submit);
    if (!isNew) {
      const remove = context.make("button", "button button-danger", "Excluir");
      remove.type = "button";
      remove.addEventListener("click", async () => {
        if (!window.confirm("Excluir o lead " + data.nome + "? Ele será arquivado no Notion.")) return;
        remove.disabled = true;
        try {
          await context.api.deleteAmLead(data.id);
          context.closePanel();
          await onSaved();
        } catch (error) {
          remove.disabled = false;
          context.toast(error.message, "error");
        }
      });
      actions.prepend(remove);
    }
    form.append(section, details, actions);

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      const payload = {
        nome: name.value.trim(),
        telefone: phone.value.trim() || null,
        origem: origem.value || null,
        icp: icp.value,
        etapa: etapa.value || null,
        data_da_call: call.value ? new Date(call.value).toISOString() : null,
      };
      TEXT_FIELDS.forEach(([key]) => { payload[key] = controls[key].value.trim() || null; });
      submit.disabled = true;
      submit.textContent = "Salvando...";
      try {
        if (isNew) await context.api.createAmLead(payload);
        else await context.api.updateAmLead(data.id, payload);
        context.closePanel();
        await onSaved();
      } catch (error) {
        submit.disabled = false;
        submit.textContent = isNew ? "Salvar lead" : "Salvar alterações";
        context.toast(error.message, "error");
      }
    });
    return form;
  }

  async function render(context) {
    const ui = window.CorexSdr;
    context.clear(context.workspace);
    context.workspace.appendChild(context.make("div", "loading-state", "Carregando leads..."));
    let leads;
    try {
      leads = await context.api.listAmLeads();
    } catch (error) {
      context.clear(context.workspace);
      context.workspace.appendChild(context.make("div", "empty-state", error.message));
      return;
    }
    context.clear(context.workspace);

    const toolbar = context.make("div", "screen-toolbar");
    const copy = context.make("div", "screen-toolbar-copy");
    copy.append(context.make("h2", "", "CRM de Leads"), context.make("p", "", "Qualificação e andamento dos leads da mentoria."));
    const create = context.make("button", "button button-primary", "Novo lead");
    create.type = "button";
    toolbar.append(copy, create);

    const filters = context.make("div", "filter-bar surface-card");
    const search = ui.input("am-search", "search", "", false);
    search.placeholder = "Buscar nome, telefone ou cidade";
    const etapaFilter = ui.select("am-filter-etapa", options(ETAPAS), "", true);
    etapaFilter.firstChild.textContent = "Todas as etapas";
    const icpFilter = ui.select("am-filter-icp", options(ICPS), "", true);
    icpFilter.firstChild.textContent = "Todos os ICPs";
    const origemFilter = ui.select("am-filter-origem", options(ORIGENS), "", true);
    origemFilter.firstChild.textContent = "Todas as origens";
    const count = context.make("span", "result-count");
    filters.append(search, etapaFilter, icpFilter, origemFilter, count);

    const host = context.make("div");
    context.workspace.append(toolbar, filters, host);

    async function reload() {
      leads = await context.api.listAmLeads();
      draw();
    }

    function open(lead) {
      context.openPanel(lead ? lead.nome : "Novo lead", leadForm(context, lead, reload));
    }

    function draw() {
      context.clear(host);
      const text = search.value.trim().toLowerCase();
      const digits = text.replace(/\D/g, "");
      const filtered = leads.filter((lead) => {
        const matchesText = !text
          || (lead.nome || "").toLowerCase().includes(text)
          || (lead.cidade || "").toLowerCase().includes(text)
          || (digits && (lead.telefone || "").replace(/\D/g, "").includes(digits));
        return matchesText && (!etapaFilter.value || lead.etapa === etapaFilter.value) && (!icpFilter.value || lead.icp === icpFilter.value) && (!origemFilter.value || lead.origem === origemFilter.value);
      });
      count.textContent = filtered.length === 1 ? "1 lead" : filtered.length + " leads";
      const shell = context.make("div", "table-shell");
      if (!filtered.length) {
        shell.appendChild(context.make("div", "empty-state", leads.length ? "Nenhum lead encontrado." : "Nenhum lead cadastrado."));
        host.appendChild(shell);
        return;
      }
      const table = context.make("table", "data-table");
      const head = document.createElement("thead");
      const headRow = document.createElement("tr");
      ["Nome", "Telefone", "Etapa", "ICP", "Origem", "Data da call", "Próximo passo", "Atualizado"].forEach((label) => headRow.appendChild(context.make("th", "", label)));
      head.appendChild(headRow);
      const body = document.createElement("tbody");
      filtered.forEach((lead) => {
        const row = document.createElement("tr");
        row.className = "clickable-row";
        row.tabIndex = 0;
        [lead.nome, lead.telefone || "", lead.etapa || "", lead.icp || "", lead.origem || "", formatCall(lead.data_da_call), lead.proximo_passo || "", ui.formatDate(lead.updated_at, false)].forEach((value, index) => {
          const cell = document.createElement("td");
          if (index === 2 && value) cell.appendChild(context.make("span", "badge neutral", value));
          else cell.textContent = value;
          row.appendChild(cell);
        });
        const edit = () => open(lead);
        row.addEventListener("click", edit);
        row.addEventListener("keydown", (event) => { if (event.key === "Enter") edit(); });
        body.appendChild(row);
      });
      table.append(head, body);
      shell.appendChild(table);
      host.appendChild(shell);
    }

    create.addEventListener("click", () => open(null));
    [search, etapaFilter, icpFilter, origemFilter].forEach((control) => control.addEventListener("input", draw));
    draw();
  }

  window.CorexScreens.amLeads = { render };
})();
