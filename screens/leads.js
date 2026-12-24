(function () {
  "use strict";
  window.CorexScreens = window.CorexScreens || {};

  function leadOrigin(lead) {
    const country = String(lead.country || "").trim().toLowerCase();
    if (country && country !== "não informado" && country !== "nao informado") return country === "br" || country === "brasil" ? "brasileiro" : "estrangeiro";
    const phone = String(lead.phone || "").replace(/[^0-9+]/g, "");
    if (phone.startsWith("+55")) return "brasileiro";
    if (phone.startsWith("+")) return "estrangeiro";
    return "indefinido";
  }

  function quickLeadForm(context, catalog, leads) {
    const ui = window.CorexSdr;
    const form = context.make("form", "panel-form");
    const section = context.make("section", "form-section");
    section.append(context.make("h3", "", "Cadastro rápido"), context.make("p", "", "Telefone no formato internacional, por exemplo +5522999999999."));
    const name = ui.input("lead-name", "text", "", true);
    const phone = ui.input("lead-phone", "tel", "+55", true);
    const email = ui.input("lead-email", "email", "", false);
    const source = ui.select("lead-source", Object.entries(ui.sourceLabels).map(([value, label]) => ({ value, label })), "linkedin");
    const country = ui.input("lead-country", "text", "BR", false);
    const company = ui.input("lead-company", "text", "", false);
    const job = ui.input("lead-job", "text", "", false);
    [["Nome", name], ["Telefone", phone], ["E-mail", email], ["Fonte", source], ["País", country], ["Empresa", company], ["Cargo", job]].forEach(([label, control]) => ui.field(context, section, label, control));

    const interestSection = context.make("section", "form-section");
    interestSection.append(context.make("h3", "", "Origem e interesse"));
    const course = ui.select("lead-course", catalog.courses.map((item) => ({ value: item.id, label: item.title })), "", true);
    const classSelect = ui.select("lead-class", catalog.classes.map((item) => ({ value: item.id, label: ui.classLabel(catalog, item) })), "", true);
    const referral = ui.select("lead-referral", leads.map((item) => ({ value: item.id, label: item.name })), "", true);
    const sourceEvent = ui.input("lead-source-event", "datetime-local", "", false);
    ui.field(context, interestSection, "Curso de interesse", course);
    ui.field(context, interestSection, "Turma", classSelect);
    const referralWrap = context.make("div"); ui.field(context, referralWrap, "Lead indicador", referral);
    const eventWrap = context.make("div"); ui.field(context, eventWrap, "Data e hora da aula", sourceEvent);
    interestSection.append(referralWrap, eventWrap);
    function updateConditionalFields() {
      referralWrap.hidden = source.value !== "indicacao";
      eventWrap.hidden = source.value !== "aula_gratuita";
      referral.required = source.value === "indicacao";
      sourceEvent.required = source.value === "aula_gratuita";
    }
    source.addEventListener("change", updateConditionalFields); updateConditionalFields();

    const actions = context.make("div", "form-actions");
    const cancel = context.make("button", "button button-secondary", "Cancelar"); cancel.type = "button"; cancel.addEventListener("click", context.closePanel);
    const submit = context.make("button", "button button-primary", "Salvar lead"); submit.type = "submit";
    actions.append(cancel, submit); form.append(section, interestSection, actions);
    form.addEventListener("submit", async (event) => {
      event.preventDefault(); if (!form.reportValidity()) return;
      submit.disabled = true; submit.textContent = "Salvando...";
      try {
        const duplicate = await context.api.findDuplicateLead(phone.value.trim(), email.value.trim() || null);
        if (duplicate) { context.toast("Lead já existe: " + duplicate.name, "error"); context.closePanel(); context.navigate("lead", duplicate.id); return; }
        const sourceValue = source.value;
        const eventDate = sourceEvent.value ? new Date(sourceEvent.value) : null;
        let followupType = "outro"; let base = new Date();
        if (sourceValue === "inbound") followupType = "inbound_novo";
        if (sourceValue === "indicacao") followupType = "indicacao";
        if (sourceValue === "aula_gratuita") { followupType = "pos_aula_gratuita"; base = eventDate; }
        let due = ui.suggestedFollowups(followupType, base, catalog.holidays)[0];
        if (followupType === "outro") due = ui.addDays(new Date(), 2);
        const lead = await context.api.createLead({
          name: name.value.trim(), phone: phone.value.trim(), email: email.value.trim() || null,
          source: sourceValue, country: country.value.trim() || "BR", company: company.value.trim() || null,
          job_role: job.value.trim() || null, referred_by_lead_id: referral.value || null,
          source_event_at: eventDate ? eventDate.toISOString() : null,
        }, course.value ? { course_id: course.value, class_id: classSelect.value || null, priority: 1 } : null,
        [{ type: followupType, due_at: due.toISOString(), reason: "Primeiro contato" }]);
        ui.store.invalidateLeads(); context.toast("Lead criado.", "success"); context.closePanel(); context.navigate("lead", lead.id);
      } catch (error) { context.toast(error.message, "error"); }
      finally { submit.disabled = false; submit.textContent = "Salvar lead"; }
    });
    return form;
  }

  // Quadro kanban: colunas por etapa. O SDR arrasta entre as próprias etapas;
  // Passagem ao Closer abre o checklist; oferta e pagamento só mudam pelas funções do Closer.
  const BOARD_STAGES = ["novo", "contato_iniciado", "qualificado", "aula_gratuita", "oferta_apresentada", "passagem_closer", "link_enviado", "pagamento_pendente"];
  const CLOSED_STAGES = ["pago", "perdido_adiado", "ex_aluno"];
  const SDR_STAGES = ["novo", "contato_iniciado", "qualificado", "aula_gratuita", "perdido_adiado"];
  const VIEW_KEY = "corex.leads.view";

  function savedView() {
    try { return localStorage.getItem(VIEW_KEY) === "quadro" ? "quadro" : "lista"; } catch (error) { return "lista"; }
  }

  // Filtro vindo do Briefing, como "retorno:vencido" ou "fonte:inbound,retorno:vencido".
  function presetFilters(param) {
    const preset = {};
    String(param || "").split(",").forEach((part) => { const [key, value] = part.split(":"); if (key && value) preset[key] = value; });
    return preset;
  }

  async function render(context, param) {
    const ui = window.CorexSdr;
    const preset = presetFilters(param);
    context.clear(context.workspace); context.workspace.appendChild(context.make("div", "loading-state", "Carregando leads..."));
    try {
      const [catalog, leads] = await Promise.all([ui.store.getCatalog(context.api), ui.store.getLeads(context.api, true)]);
      context.clear(context.workspace);
      const toolbar = context.make("div", "screen-toolbar");
      const copy = context.make("div", "screen-toolbar-copy");
      copy.append(context.make("h2", "", "Pipeline SDR"), context.make("p", "", "Leads próprios e sem responsável, com próximos passos em evidência."));
      const create = context.make("button", "button button-primary", "Novo lead"); create.type = "button";
      create.addEventListener("click", () => context.openPanel("Novo lead", quickLeadForm(context, catalog, leads)));
      let view = savedView();
      const viewSwitch = context.make("div", "view-switch"); viewSwitch.setAttribute("role", "group"); viewSwitch.setAttribute("aria-label", "Forma de exibição");
      const viewButtons = [["lista", "Lista"], ["quadro", "Quadro"]].map(([id, label]) => {
        const button = context.make("button", "view-switch-button", label); button.type = "button"; button.dataset.view = id;
        button.addEventListener("click", () => { view = id; try { localStorage.setItem(VIEW_KEY, id); } catch (error) { /* sem armazenamento local */ } draw(); });
        viewSwitch.appendChild(button); return button;
      });
      const actionsWrap = context.make("div", "screen-toolbar-actions"); actionsWrap.append(viewSwitch, create);
      toolbar.append(copy, actionsWrap);
      const profile = context.currentProfile;
      const leadScreen = () => window.CorexScreens.lead;
      const canMove = (lead) => SDR_STAGES.includes(lead.stage) && Boolean(leadScreen() && leadScreen().canRunSdrFlowFor(profile, lead));
      const expanded = new Set();
      let dragging = null;

      const filters = context.make("div", "filter-bar surface-card");
      const search = ui.input("lead-search", "search", "", false); search.placeholder = "Buscar nome, telefone ou e-mail";
      const stage = ui.select("filter-stage", Object.entries(ui.stageLabels).map(([value, label]) => ({ value, label })), "", true);
      const classFilter = ui.select("filter-class", catalog.classes.map((item) => ({ value: item.id, label: ui.classLabel(catalog, item) })), "", true);
      const source = ui.select("filter-source", Object.entries(ui.sourceLabels).map(([value, label]) => ({ value, label })), "", true);
      const temperature = ui.select("filter-temperature", ["frio", "morno", "quente"].map((value) => ({ value, label: value })), "", true);
      const followup = ui.select("filter-followup", [{ value: "vencido", label: "Vencido" }, { value: "hoje", label: "Hoje" }, { value: "sem", label: "Sem retorno" }], "", true);
      const origin = ui.select("filter-origin", [{ value: "brasileiro", label: "Brasileiros" }, { value: "estrangeiro", label: "Estrangeiros" }, { value: "indefinido", label: "Origem não identificada" }], "", true);
      origin.title = "Origem do lead";
      filters.append(search, stage, classFilter, source, temperature, followup, origin);
      if (preset.retorno && [...followup.options].some((option) => option.value === preset.retorno)) followup.value = preset.retorno;
      if (preset.fonte && [...source.options].some((option) => option.value === preset.fonte)) source.value = preset.fonte;
      const courseState = new Map();
      const courseFilter = context.make("div", "course-filter surface-card");
      courseFilter.appendChild(context.make("span", "course-filter-label", "Cursos feitos:"));
      catalog.courses.forEach((course) => {
        const chip = context.make("button", "course-chip", course.title); chip.type = "button"; chip.title = "Clique para alternar: fez, não fez, sem filtro";
        chip.addEventListener("click", () => {
          const current = courseState.get(course.id); const next = !current ? "fez" : current === "fez" ? "nao" : null;
          if (next) courseState.set(course.id, next); else courseState.delete(course.id);
          chip.dataset.state = next || ""; chip.textContent = (next === "fez" ? "✓ " : next === "nao" ? "✕ " : "") + course.title; draw();
        });
        courseFilter.appendChild(chip);
      });
      const resultCount = context.make("p", "course-filter-count", "");
      const tableHost = context.make("div");

      let keepLeft = 0; let keepY = 0;
      function draw() {
        const oldBoard = tableHost.querySelector(".kanban-board"); keepLeft = oldBoard ? oldBoard.scrollLeft : 0;
        keepY = window.scrollY;
        context.clear(tableHost); const now = new Date(); const needle = search.value.trim().toLowerCase(); const activeStages = new Set(["novo", "contato_iniciado", "qualificado", "aula_gratuita", "oferta_apresentada", "passagem_closer", "link_enviado", "pagamento_pendente"]);
        const filtered = leads.filter((lead) => {
          const next = lead.open_followups[0] || null;
          const matchesText = !needle || [lead.name, lead.phone, lead.email].some((value) => String(value || "").toLowerCase().includes(needle));
          const matchesFollowup = !followup.value || (followup.value === "sem" && !next) || (followup.value === "vencido" && next && new Date(next.due_at) < now) || (followup.value === "hoje" && next && ui.isSameSaoPauloDay(next.due_at, now));
          const matchesOrigin = !origin.value || leadOrigin(lead) === origin.value;
          const done = new Set((lead.completed_courses || []).map((item) => item.course_id));
          for (const [courseId, wanted] of courseState) { if ((wanted === "fez") !== done.has(courseId)) return false; }
          return matchesOrigin && matchesText && (!stage.value || lead.stage === stage.value) && (!classFilter.value || lead.interests.some((item) => item.class_id === classFilter.value)) && (!source.value || lead.source === source.value) && (!temperature.value || lead.temperature === temperature.value) && matchesFollowup;
        }).sort((a, b) => {
          const ad = a.open_followups[0] ? new Date(a.open_followups[0].due_at).getTime() : Infinity;
          const bd = b.open_followups[0] ? new Date(b.open_followups[0].due_at).getTime() : Infinity;
          return ad - bd;
        });
        resultCount.textContent = filtered.length === 1 ? "1 lead" : filtered.length + " leads";
        viewButtons.forEach((button) => { const active = button.dataset.view === view; button.classList.toggle("active", active); button.setAttribute("aria-pressed", String(active)); });
        if (view === "quadro") { drawBoard(filtered, now, activeStages); return; }
        const shell = context.make("div", "table-shell");
        if (!filtered.length) { shell.appendChild(context.make("div", "empty-state", "Nenhum lead encontrado.")); tableHost.appendChild(shell); return; }
        const table = context.make("table", "data-table"); const head = document.createElement("thead"); const hr = document.createElement("tr");
        ["Nome", "Etapa", "Curso / turma", "Cursos feitos", "Fonte", "Temperatura", "Próximo retorno", "Sem contato"].forEach((label) => hr.appendChild(context.make("th", "", label)));
        head.appendChild(hr); const body = document.createElement("tbody");
        filtered.forEach((lead) => {
          const row = document.createElement("tr"); row.className = "clickable-row"; row.tabIndex = 0; row.dataset.leadId = lead.id;
          const interest = lead.interests[0]; const next = lead.open_followups[0];
          const cells = [lead.name, ui.stageLabels[lead.stage] || lead.stage, interest ? ui.courseName(catalog, interest.course_id) + " · " + ui.className(catalog, interest.class_id) : "Não definido", (lead.completed_courses || []).map((item) => ui.courseName(catalog, item.course_id)).join(", ") || "Nenhum", ui.sourceLabels[lead.source] || lead.source, lead.temperature || "Não definida", next ? ui.formatDate(next.due_at, true) : activeStages.has(lead.stage) ? "Sem próximo passo" : "Nenhum retorno", lead.last_interaction ? Math.max(0, Math.floor((Date.now() - new Date(lead.last_interaction.occurred_at)) / 86400000)) + " dias" : "Sem contato"];
          cells.forEach((value, index) => { const cell = document.createElement("td"); if (index === 6 && ((activeStages.has(lead.stage) && !next) || (next && new Date(next.due_at) < now))) cell.appendChild(context.make("span", "badge " + (next ? "warning" : "neutral"), value)); else cell.textContent = value; row.appendChild(cell); });
          const open = () => context.navigate("lead", lead.id); row.addEventListener("click", open); row.addEventListener("keydown", (event) => { if (event.key === "Enter") open(); }); body.appendChild(row);
        });
        table.append(head, body); shell.appendChild(table); tableHost.appendChild(shell);
      }
      function card(lead, now, activeStages) {
        const item = context.make("article", "kanban-card"); item.tabIndex = 0; item.dataset.id = lead.id; item.dataset.leadId = lead.id;
        const interest = lead.interests[0]; const next = lead.open_followups[0];
        item.appendChild(context.make("b", "kanban-card-name", lead.name));
        item.appendChild(context.make("span", "kanban-card-course", interest ? ui.courseName(catalog, interest.course_id) + " · " + ui.className(catalog, interest.class_id) : "Curso não definido"));
        const meta = context.make("div", "kanban-card-meta");
        if (lead.temperature) meta.appendChild(context.make("span", "badge neutral kanban-temp kanban-temp-" + lead.temperature, lead.temperature));
        if (next) meta.appendChild(context.make("span", "badge " + (new Date(next.due_at) < now ? "warning" : "neutral"), (new Date(next.due_at) < now ? "Vencido " : "") + ui.formatDate(next.due_at, true)));
        else if (activeStages.has(lead.stage)) meta.appendChild(context.make("span", "badge neutral", "Sem próximo passo"));
        item.appendChild(meta);
        // Alternativa ao arrasto (e caminho no celular): mesmas etapas que o arrasto aceita.
        if (canMove(lead)) {
          const move = document.createElement("select"); move.className = "kanban-move"; move.setAttribute("aria-label", "Mover " + lead.name + " para outra etapa");
          const first = document.createElement("option"); first.value = ""; first.textContent = "Mover para…"; move.appendChild(first);
          SDR_STAGES.concat(["passagem_closer"]).filter((stageId) => stageId !== lead.stage).forEach((stageId) => { const option = document.createElement("option"); option.value = stageId; option.textContent = ui.stageLabels[stageId] || stageId; move.appendChild(option); });
          ["click", "pointerdown", "mousedown", "keydown"].forEach((type) => move.addEventListener(type, (event) => event.stopPropagation()));
          move.addEventListener("change", () => { const target = move.value; move.value = ""; if (target) moveLead(lead, target); });
          item.appendChild(move);
        }
        if (next && new Date(next.due_at) < now) item.classList.add("is-overdue");
        const open = () => context.navigate("lead", lead.id);
        item.addEventListener("click", open); item.addEventListener("keydown", (event) => { if (event.key === "Enter") open(); });
        if (canMove(lead)) {
          item.draggable = true; item.classList.add("is-draggable");
          item.addEventListener("dragstart", (event) => {
            dragging = lead;
            event.dataTransfer.effectAllowed = "move";
            event.dataTransfer.setData("text/plain", lead.id);
            // Mudar estilos dentro do dragstart faz o Chrome encerrar o arrasto: aplica no próximo ciclo.
            window.setTimeout(() => { item.classList.add("is-dragging"); tableHost.classList.add("is-dragging"); }, 0);
          });
          item.addEventListener("dragend", () => {
            window.setTimeout(() => {
              dragging = null;
              item.classList.remove("is-dragging"); tableHost.classList.remove("is-dragging");
              tableHost.querySelectorAll(".kanban-column.is-over").forEach((col) => col.classList.remove("is-over"));
            }, 0);
          });
        }
        return item;
      }

      // Etapa aceita o lead arrastado? Etapas do SDR e a passagem ao Closer (pelo checklist).
      function accepts(stageId) {
        return Boolean(dragging) && dragging.stage !== stageId && (SDR_STAGES.includes(stageId) || stageId === "passagem_closer");
      }

      function allowDrop(event, column, stageId) {
        if (!accepts(stageId)) return false;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        column.classList.add("is-over");
        return true;
      }

      async function moveLead(lead, stageId) {
        if (stageId === "passagem_closer") {
          leadScreen().openHandoff(context, lead, lead.interests, catalog, () => render(context, param));
          return;
        }
        // Perda pede motivo; lead ativo sem retorno aberto pede o próximo passo.
        if (stageId === "perdido_adiado" || ui.needsNextStep(lead, stageId)) {
          context.openPanel("Mudar etapa", ui.outcomeForm(context, lead, { stages: SDR_STAGES, stage: stageId, onSaved: () => render(context, param) }));
          return;
        }
        const previous = lead.stage;
        lead.stage = stageId; draw();
        try {
          await context.api.updateLead(lead.id, { stage: stageId });
          ui.store.invalidateLeads();
          context.toast(lead.name + " em " + (ui.stageLabels[stageId] || stageId) + ".", "success");
        } catch (error) {
          lead.stage = previous; draw();
          context.toast(error.message, "error");
        }
      }

      function drawBoard(filtered, now, activeStages) {
        const board = context.make("div", "kanban-board");
        BOARD_STAGES.concat(CLOSED_STAGES).forEach((stageId) => {
          const items = filtered.filter((lead) => lead.stage === stageId);
          const closedStage = CLOSED_STAGES.includes(stageId);
          if (stageId === "ex_aluno" && !items.length) return;
          const collapsed = closedStage && !expanded.has(stageId);
          const column = context.make("section", "kanban-column" + (collapsed ? " is-collapsed" : "") + (SDR_STAGES.includes(stageId) || stageId === "passagem_closer" ? " is-target" : " is-locked"));
          column.dataset.stage = stageId;
          const head = context.make("button", "kanban-column-head"); head.type = "button";
          head.append(context.make("span", "kanban-column-title", ui.stageLabels[stageId] || stageId), context.make("span", "kanban-column-count", String(items.length)));
          if (closedStage) { head.title = collapsed ? "Mostrar os leads" : "Recolher"; head.addEventListener("click", () => { if (expanded.has(stageId)) expanded.delete(stageId); else expanded.add(stageId); draw(); }); }
          else head.tabIndex = -1;
          column.appendChild(head);
          column.addEventListener("dragenter", (event) => allowDrop(event, column, stageId));
          column.addEventListener("dragover", (event) => allowDrop(event, column, stageId));
          column.addEventListener("dragleave", (event) => { if (!column.contains(event.relatedTarget)) column.classList.remove("is-over"); });
          column.addEventListener("drop", (event) => {
            event.preventDefault();
            column.classList.remove("is-over");
            if (!dragging) { const id = event.dataTransfer.getData("text/plain"); dragging = leads.find((item) => item.id === id) || null; }
            if (!accepts(stageId)) { dragging = null; return; }
            const lead = dragging; dragging = null;
            moveLead(lead, stageId);
          });
          if (!collapsed) {
            const list = context.make("div", "kanban-column-list");
            items.forEach((lead) => list.appendChild(card(lead, now, activeStages)));
            if (!items.length) list.appendChild(context.make("p", "kanban-empty", "Nenhum lead"));
            column.appendChild(list);
          }
          board.appendChild(column);
        });
        tableHost.appendChild(board);
        board.scrollLeft = keepLeft; if (window.scrollY !== keepY) window.scrollTo(window.scrollX, keepY);
      }

      [search, stage, classFilter, source, temperature, followup, origin].forEach((control) => control.addEventListener("input", draw));
      context.workspace.append(toolbar, filters, courseFilter, resultCount, tableHost); draw();
    } catch (error) { context.clear(context.workspace); context.workspace.appendChild(context.make("div", "empty-state", error.message)); }
  }
  window.CorexScreens.leads = Object.freeze({ render });
})();
