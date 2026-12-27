(function () {
  "use strict";
  window.CorexScreens = window.CorexScreens || {};

  const ETAPAS = ["Abordado", "Em conversa", "Qualificado", "Call agendada", "No-show", "Fechado", "Perdido", "Indicação", "Desqualificada"];
  const CORES = {
    Abordado: "#5b7db1", "Em conversa": "#2f8fd8", Qualificado: "#7b5cc4", "Call agendada": "#d08a1f", "No-show": "#d0662f",
    Fechado: "#2e9a5b", Perdido: "#c0433f", "Indicação": "#16999a", Desqualificada: "#8a9096",
  };
  const corDaEtapa = (etapa) => CORES[etapa] || "#8a9096";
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

  const isAdmin = (context) => Boolean(context.currentProfile && (context.currentProfile.role === "founder" || context.currentProfile.is_admin));
  const CAPTACAO = [{ value: "proprio", label: "Captado pelo SDR" }, { value: "repassado", label: "Repassado pela A&M" }];
  const isProspect = (owner) => owner.situacao === "prospecto";
  const activeOwners = (owners) => owners.filter((owner) => !isProspect(owner));
  const ownerOptions = (owners) => activeOwners(owners).map((owner) => ({ value: owner.id, label: owner.nome + (owner.tipo === "sdr" ? " · SDR" : " · Parceiro") }));

  const ownerName = (owners, id) => (owners.find((owner) => owner.id === id) || {}).nome || "";
  const money = (value) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
  const percent = (value) => new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 }).format(value);

  // Tabela simples: cada linha tem células (texto ou elemento) e, se abrir algo, a ação do clique.
  function dataTable(context, heads, rows) {
    const shell = context.make("div", "table-shell");
    const table = context.make("table", "data-table");
    const head = document.createElement("thead");
    const headRow = document.createElement("tr");
    heads.forEach((label) => headRow.appendChild(context.make("th", "", label)));
    head.appendChild(headRow);
    const body = document.createElement("tbody");
    rows.forEach(({ cells, open }) => {
      const row = document.createElement("tr");
      cells.forEach((value) => {
        const cell = document.createElement("td");
        if (value instanceof Node) cell.appendChild(value);
        else cell.textContent = value;
        row.appendChild(cell);
      });
      if (open) {
        row.className = "clickable-row";
        row.tabIndex = 0;
        row.addEventListener("click", (event) => { if (!event.target.closest("select, button, input")) open(); });
        row.addEventListener("keydown", (event) => { if (event.key === "Enter" && event.target === row) open(); });
      }
      body.appendChild(row);
    });
    table.append(head, body);
    shell.appendChild(table);
    return shell;
  }

  // Carrega os dados e só então desenha; erro de leitura aparece no lugar da tela.
  async function load(context, readers) {
    context.clear(context.workspace);
    const loading = context.make("div", "loading-state", "Carregando...");
    context.workspace.appendChild(loading);
    try {
      const data = await Promise.all(readers.map((reader) => reader()));
      if (!loading.isConnected) return null;
      context.clear(context.workspace);
      return data;
    } catch (error) {
      if (!loading.isConnected) return null;
      context.clear(context.workspace);
      context.workspace.appendChild(context.make("div", "empty-state", error.message));
      return null;
    }
  }

  function leadForm(context, lead, owners, onSaved) {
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
    const nextAt = ui.input("am-proximo-em", "datetime-local", data.proximo_passo_em ? ui.localInputValue(data.proximo_passo_em) : "", false);
    [["Nome", name], ["Telefone", phone], ["Origem", origem], ["ICP", icp], ["Etapa", etapa], ["Data da call", call], ["Data do próximo passo (entra no Briefing 48 horas antes)", nextAt]].forEach(([label, control]) => ui.field(context, section, label, control));

    const owner = ui.select("am-dono", ownerOptions(owners), data.dono_id || "", true);
    owner.firstChild.textContent = "Sem dono";
    const captacao = ui.select("am-captacao", CAPTACAO, data.captacao || "", true);
    captacao.firstChild.textContent = "Não informado";
    const entrada = ui.input("am-entrada", "date", data.data_entrada || ui.localInputValue().slice(0, 10), true);
    const canSetOwner = isNew || isAdmin(context);
    const reuniao = ui.input("am-reuniao", "date", data.reuniao_agendada_em || "", false);
    [owner, captacao, entrada, reuniao].forEach((control) => { control.disabled = !canSetOwner; });
    const captacaoWrap = context.make("div");
    ui.field(context, section, "Data de entrada", entrada);
    ui.field(context, section, "Dono do lead", owner);
    ui.field(context, captacaoWrap, "Quem captou", captacao);
    ui.field(context, captacaoWrap, "Reunião marcada em (início dos 90 dias do lead repassado)", reuniao);
    section.appendChild(captacaoWrap);
    const isSdr = () => owners.some((item) => item.id === owner.value && item.tipo === "sdr");
    const syncOwner = () => { captacaoWrap.hidden = !isSdr(); captacao.required = isSdr() && canSetOwner; };
    owner.addEventListener("change", syncOwner);
    syncOwner();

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
        proximo_passo_em: nextAt.value ? new Date(nextAt.value).toISOString() : null,
      };
      if (canSetOwner) Object.assign(payload, { dono_id: owner.value || null, captacao: isSdr() ? captacao.value : null, data_entrada: entrada.value, reuniao_agendada_em: reuniao.value || null });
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

  const VIEW_KEY = "corex.am.leads.view";
  let currentView = null;

  function savedView() {
    if (currentView) return currentView;
    try {
      const value = localStorage.getItem(VIEW_KEY);
      return value === "funil" || value === "jornada" ? value : "lista";
    } catch (_error) { return "lista"; }
  }

  // Cabeçalho comum às duas visualizações do CRM: lista e funil.
  function crmToolbar(context, onCreate) {
    const toolbar = context.make("div", "screen-toolbar");
    const copy = context.make("div", "screen-toolbar-copy");
    copy.append(context.make("h2", "", "CRM de Leads"), context.make("p", "", "Qualificação e andamento dos leads da mentoria."));
    const viewSwitch = context.make("div", "view-switch");
    viewSwitch.setAttribute("role", "group");
    viewSwitch.setAttribute("aria-label", "Forma de exibição");
    [["lista", "Lista"], ["funil", "Funil"], ["jornada", "Jornada"]].forEach(([id, label]) => {
      const active = savedView() === id;
      const button = context.make("button", "view-switch-button" + (active ? " active" : ""), label);
      button.type = "button";
      button.setAttribute("aria-pressed", String(active));
      button.addEventListener("click", () => {
        if (savedView() === id) return;
        currentView = id;
        try { localStorage.setItem(VIEW_KEY, id); } catch (_error) { /* sem armazenamento local */ }
        context.closePanel();
        render(context);
      });
      viewSwitch.appendChild(button);
    });
    const create = context.make("button", "button button-primary", "Novo lead");
    create.type = "button";
    create.addEventListener("click", onCreate);
    const actions = context.make("div", "screen-toolbar-actions");
    actions.append(viewSwitch, create);
    toolbar.append(copy, actions);
    return toolbar;
  }

  async function render(context) {
    if (savedView() === "funil") return window.CorexScreens.amFunil.render(context);
    if (savedView() === "jornada") return window.CorexScreens.amJornada.render(context);
    const ui = window.CorexSdr;
    const loaded = await load(context, [() => context.api.listAmLeads(), () => context.api.listAmOwners()]);
    if (!loaded) return;
    let leads = loaded[0];
    const owners = loaded[1];

    const toolbar = crmToolbar(context, () => open(null));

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
      context.openPanel(lead ? lead.nome : "Novo lead", leadForm(context, lead, owners, reload));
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
      ["Nome", "Telefone", "Etapa", "ICP", "Origem", "Dono", "Data da call", "Próximo passo", "Atualizado"].forEach((label) => headRow.appendChild(context.make("th", "", label)));
      head.appendChild(headRow);
      const body = document.createElement("tbody");
      filtered.forEach((lead) => {
        const row = document.createElement("tr");
        row.className = "clickable-row";
        row.tabIndex = 0;
        [lead.nome, lead.telefone || "", lead.etapa || "", lead.icp || "", lead.origem || "", ownerName(owners, lead.dono_id), formatCall(lead.data_da_call), lead.proximo_passo || "", ui.formatDate(lead.updated_at, false)].forEach((value, index) => {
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

    [search, etapaFilter, icpFilter, origemFilter].forEach((control) => control.addEventListener("input", draw));
    draw();
  }

  window.CorexScreens.amLeads = { render, leadForm, isAdmin, ownerOptions, isProspect, activeOwners, ownerName, formatCall, money, percent, dataTable, load, crmToolbar, ETAPAS, CAPTACAO, corDaEtapa };
})();
