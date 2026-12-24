(function () {
  "use strict";

  window.CorexScreens = window.CorexScreens || {};

  function safeMeetingUrl(value) {
    try {
      const url = new URL(value);
      return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
    } catch (_ignored) {
      return null;
    }
  }

  function workflowForMeetingStatus(status) {
    if (status === "cancelada") return { status: "cancelado", done_at: new Date().toISOString() };
    if (status === "realizada" || status === "nao_compareceu") return { status: "feito", done_at: new Date().toISOString() };
    return { status: "aberto", done_at: null };
  }

  function meetingEditor(context, item, render) {
    const ui = window.CorexSdr;
    const form = context.make("form", "panel-form");
    const section = context.make("section", "form-section");
    section.appendChild(context.make("h3", "", "Dados da reunião"));
    const status = ui.select("meeting-status", Object.entries(ui.meetingStatusLabels).map(([value, label]) => ({ value, label })), item.meeting_status || "agendada");
    const link = ui.input("meeting-url", "url", item.meeting_url || "", false);
    const platform = ui.select("meeting-platform", [
      { value: "", label: "Não informada" },
      { value: "google_meet", label: "Google Meet" },
      { value: "microsoft_teams", label: "Microsoft Teams" },
      { value: "zoom", label: "Zoom" },
      { value: "outra", label: "Outra" },
    ], item.meeting_platform || "");
    ui.field(context, section, "Status", status);
    ui.field(context, section, "Link de acesso", link);
    ui.field(context, section, "Plataforma", platform);
    const save = context.make("button", "button button-primary", "Salvar");
    save.type = "submit";
    form.append(section, save);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      const changes = {
        meeting_status: status.value,
        meeting_url: link.value.trim() || null,
        meeting_platform: platform.value || null,
        ...workflowForMeetingStatus(status.value),
      };
      try {
        if (changes.status !== "aberto") { await ui.closeFollowup(context, item.lead, item, changes, () => render(context)); return; }
        await context.api.updateFollowup(item.id, changes);
        context.closePanel();
        ui.store.invalidateLeads();
        await render(context);
      } catch (error) {
        context.toast(error.message, "error");
      }
    });
    return form;
  }

  // Lista do dia: um lead por linha, na ordem em que deve ser atendido.
  const NEW_PER_DAY = 15;
  function dayList(ui, leads, now) {
    const groups = { respondeu: [], pagamento: [], retorno: [], novo: [] };
    leads.forEach((lead) => {
      const last = lead.last_interaction;
      const active = ui.ACTIVE_STAGES.includes(lead.stage);
      const recent = last && now - new Date(last.occurred_at) < 7 * 86400000;
      const next = lead.open_followups[0] || null;
      if (last && last.direction === "in" && (active || (recent && lead.stage !== "perdido_adiado"))) groups.respondeu.push({ lead, next, at: new Date(last.occurred_at), why: "Respondeu em " + ui.formatDate(last.occurred_at, true) });
      else if (lead.stage === "pagamento_pendente" || lead.stage === "link_enviado") groups.pagamento.push({ lead, next, at: new Date(next ? next.due_at : lead.updated_at), why: next && next.reason ? next.reason : "Pagamento pendente" });
      else if (next && (new Date(next.due_at) <= now || ui.isSameSaoPauloDay(next.due_at, now))) groups.retorno.push({ lead, next, at: new Date(next.due_at), why: ui.formatDate(next.due_at, true) + " · " + (next.reason || "Sem motivo") });
      else if (active && !next) groups.novo.push({ lead, next, at: new Date(lead.created_at), why: lead.stage === "novo" ? "Primeiro contato" : "Sem próximo passo" });
    });
    groups.respondeu.sort((a, b) => b.at - a.at);
    groups.pagamento.sort((a, b) => a.at - b.at);
    groups.retorno.sort((a, b) => b.at - a.at);
    groups.novo.sort((a, b) => Number(a.lead.stage === "novo") - Number(b.lead.stage === "novo") || b.at - a.at);
    return groups;
  }

  function drawDayList(context, ui, leads, host, render) {
    const groups = dayList(ui, leads, new Date());
    const waiting = Math.max(0, groups.novo.length - NEW_PER_DAY);
    const labels = [["respondeu", "1. Respondeu"], ["pagamento", "2. Pagamento"], ["retorno", "3. Retorno"], ["novo", "4. Lead novo"]];
    const strip = context.make("div", "watcher-strip");
    labels.forEach(([key, label]) => strip.appendChild(context.make("span", "badge neutral", label + " · " + groups[key].length)));
    host.appendChild(strip);
    const shell = context.make("div", "table-shell");
    const rows = labels.flatMap(([key, label]) => (key === "novo" ? groups[key].slice(0, NEW_PER_DAY) : groups[key]).map((entry) => ({ ...entry, label })));
    if (!rows.length) { shell.appendChild(context.make("div", "empty-state", "Nada pendente")); host.appendChild(shell); return; }
    const table = context.make("table", "data-table");
    const head = document.createElement("thead");
    const header = document.createElement("tr");
    ["Prioridade", "Lead", "Etapa", "O que fazer", "Ações"].forEach((label) => header.appendChild(context.make("th", "", label)));
    head.appendChild(header);
    const body = document.createElement("tbody");
    rows.forEach(({ lead, next, why, label }) => {
      const row = document.createElement("tr");
      row.dataset.leadId = lead.id;
      [label, lead.name, ui.stageLabels[lead.stage] || lead.stage, why].forEach((value) => { const cell = document.createElement("td"); cell.textContent = value; row.appendChild(cell); });
      const actions = document.createElement("td");
      const open = context.make("button", "table-action", "Abrir");
      open.type = "button";
      open.addEventListener("click", () => context.navigate("lead", lead.id));
      actions.appendChild(open);
      if (next && next.type !== "reuniao") {
        const done = context.make("button", "table-action", "Concluir");
        done.type = "button";
        done.addEventListener("click", async () => {
          try { await ui.closeFollowup(context, lead, next, { status: "feito", done_at: new Date().toISOString() }, () => render(context)); } catch (error) { context.toast(error.message, "error"); }
        });
        actions.appendChild(done);
      }
      row.appendChild(actions);
      body.appendChild(row);
    });
    table.append(head, body);
    shell.appendChild(table);
    host.appendChild(shell);
    if (waiting) host.appendChild(context.make("p", "", waiting + " leads sem próximo passo aguardam os próximos dias."));
  }

  async function render(context) {
    const ui = window.CorexSdr;
    context.clear(context.workspace);
    context.workspace.appendChild(context.make("div", "loading-state", "Carregando retornos..."));
    try {
      const leads = await ui.store.getLeads(context.api, true);
      context.clear(context.workspace);
      const title = context.make("div", "screen-toolbar-copy");
      title.append(context.make("h2", "", "Fila de retornos"), context.make("p", "", "Próximos passos organizados por prazo."));
      const tabs = context.make("div", "tab-bar");
      const host = context.make("div");
      let active = "dia";

      function draw() {
        context.clear(host);
        if (active === "dia") { drawDayList(context, ui, leads, host, render); return; }
        const now = new Date();
        const limit = ui.addDays(now, 7);
        const items = [];
        leads.forEach((lead) => lead.open_followups.forEach((item) => items.push({ ...item, lead })));
        const filtered = items
          .filter((item) => active === "vencidos"
            ? new Date(item.due_at) < now
            : active === "hoje"
              ? ui.isSameSaoPauloDay(item.due_at, now)
              : new Date(item.due_at) >= now && new Date(item.due_at) <= limit)
          .sort((a, b) => new Date(a.due_at) - new Date(b.due_at));
        const shell = context.make("div", "table-shell");
        if (!filtered.length) {
          shell.appendChild(context.make("div", "empty-state", "Nada pendente"));
          host.appendChild(shell);
          return;
        }
        const table = context.make("table", "data-table");
        const head = document.createElement("thead");
        const headerRow = document.createElement("tr");
        ["Lead", "Tipo", "Status", "Data", "Motivo", "Acesso", "Última interação", "Ações"].forEach((label) => headerRow.appendChild(context.make("th", "", label)));
        head.appendChild(headerRow);
        const body = document.createElement("tbody");

        filtered.forEach((item) => {
          const row = document.createElement("tr");
          row.dataset.leadId = item.lead.id;
          [
            item.lead.name,
            ui.followupLabels[item.type] || item.type,
            item.type === "reuniao" ? ui.meetingStatusLabels[item.meeting_status] || item.meeting_status : "Aberto",
            ui.formatDate(item.due_at, true),
            item.reason || "Sem motivo",
          ].forEach((value) => {
            const cell = document.createElement("td");
            cell.textContent = value;
            row.appendChild(cell);
          });

          const access = document.createElement("td");
          const meetingUrl = item.type === "reuniao" ? safeMeetingUrl(item.meeting_url) : null;
          if (meetingUrl) {
            const join = context.make("a", "table-action", "Entrar");
            join.href = meetingUrl;
            join.target = "_blank";
            join.rel = "noreferrer noopener";
            access.appendChild(join);
          } else {
            access.textContent = item.type === "reuniao" ? "Link pendente" : "Não se aplica";
          }
          row.appendChild(access);

          const lastInteraction = document.createElement("td");
          lastInteraction.textContent = item.lead.last_interaction ? ui.formatDate(item.lead.last_interaction.occurred_at, true) : "Sem interação";
          row.appendChild(lastInteraction);

          const actions = document.createElement("td");
          const open = context.make("button", "table-action", "Abrir");
          open.type = "button";
          open.addEventListener("click", () => context.navigate("lead", item.lead.id));
          actions.appendChild(open);
          if (item.type === "reuniao") {
            const editMeeting = context.make("button", "table-action", "Reunião");
            editMeeting.type = "button";
            editMeeting.addEventListener("click", () => context.openPanel("Editar reunião", meetingEditor(context, item, render)));
            actions.appendChild(editMeeting);
          } else {
            const done = context.make("button", "table-action", "Concluir");
            done.type = "button";
            done.addEventListener("click", async () => {
              try { await ui.closeFollowup(context, item.lead, item, { status: "feito", done_at: new Date().toISOString() }, () => render(context)); } catch (error) { context.toast(error.message, "error"); }
            });
            actions.appendChild(done);
          }

          const edit = context.make("button", "table-action", "Editar");
          edit.type = "button";
          edit.addEventListener("click", () => context.openPanel("Editar retorno", ui.followupEditor(context, item, () => render(context), item.lead)));
          actions.appendChild(edit);
          row.appendChild(actions);
          body.appendChild(row);
        });
        table.append(head, body);
        shell.appendChild(table);
        host.appendChild(shell);
      }

      [["dia", "Lista do dia"], ["vencidos", "Vencidos"], ["hoje", "Hoje"], ["proximos", "Próximos 7 dias"]].forEach(([key, label], index) => {
        const button = context.make("button", "tab-button" + (index === 0 ? " active" : ""), label);
        button.type = "button";
        button.addEventListener("click", () => {
          active = key;
          tabs.querySelectorAll("button").forEach((item) => item.classList.remove("active"));
          button.classList.add("active");
          draw();
        });
        tabs.appendChild(button);
      });
      context.workspace.append(title, tabs, host);
      draw();
    } catch (error) {
      context.clear(context.workspace);
      context.workspace.appendChild(context.make("div", "empty-state", error.message));
    }
  }

  window.CorexScreens.followups = Object.freeze({ render });
})();
