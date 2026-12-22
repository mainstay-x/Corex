(function () {
  "use strict";
  window.CorexScreens = window.CorexScreens || {};

  const DAY = 86400000;
  const shortDate = (value) => value.slice(8, 10) + "/" + value.slice(5, 7);
  const todayKey = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const daysBetween = (from, to) => Math.round((Date.parse(to + "T12:00:00Z") - Date.parse(from + "T12:00:00Z")) / DAY);

  function period(start, end) {
    if (!end || start === end) return shortDate(start);
    return (start.slice(0, 7) === end.slice(0, 7) ? start.slice(8, 10) : shortDate(start)) + " a " + shortDate(end);
  }

  function daysText(today, start) {
    const days = daysBetween(today, start);
    if (days > 1) return "começa em " + days + " dias";
    if (days === 1) return "começa amanhã";
    return days === 0 ? "começa hoje" : "em andamento";
  }

  // Situação de cada passo: feito, atrasado, para hoje, próximo ou sem marca.
  function stepState(step, today, nextId) {
    if (step.done_at) return { css: "is-done", badge: ["success", "Feito"] };
    if (step.end_on < today) return { css: "is-late", badge: ["danger", "Atrasado"] };
    if (step.start_on <= today) return { css: "is-next", badge: ["warning", "Hoje"] };
    if (step.id === nextId) return { css: "is-next", badge: ["neutral", "Próximo"] };
    return { css: "", badge: null };
  }

  function metric(context, label, value) {
    const node = context.make("div", "metric");
    node.append(context.make("span", "", label), context.make("b", "", value));
    return node;
  }

  function hero(context, row, today) {
    const klass = row.klass;
    const card = context.make("section", "surface-card briefing-hero");
    const copy = context.make("div", "");
    copy.append(context.make("p", "eyebrow", "Turma " + klass.name), context.make("h2", "", row.course), context.make("p", "", "Aulas de " + period(klass.start_date, klass.end_date) + ", " + daysText(today, klass.start_date)));
    const grid = context.make("div", "metric-grid");
    grid.append(
      metric(context, "Pagos", row.paid + " de " + row.studentsNeeded),
      metric(context, "Inscrições", klass.sales_open_date && klass.close_date ? period(klass.sales_open_date, klass.close_date) : "Sem data"),
      metric(context, "Faltam vender", String(Math.max(0, row.studentsNeeded - row.paid))),
    );
    card.append(copy, grid);
    return card;
  }

  function planCard(context, steps, today) {
    const card = context.make("section", "surface-card briefing-block");
    const draw = () => {
      context.clear(card);
      const done = steps.filter((item) => item.done_at).length;
      card.append(context.make("h3", "", "Plano de ação"), context.make("p", "", steps.length ? done + " de " + steps.length + " passos feitos" : "Esta turma ainda não tem plano de ação."));
      const list = context.make("ul", "plan-list");
      const next = steps.find((item) => !item.done_at && item.start_on > today);
      steps.forEach((step) => {
        const state = stepState(step, today, next && next.id);
        const item = context.make("li", "");
        const label = context.make("label", "plan-step " + state.css);
        const box = context.make("input", "");
        box.type = "checkbox"; box.checked = Boolean(step.done_at); box.id = "plan-" + step.id;
        box.addEventListener("change", async () => {
          box.disabled = true;
          try {
            step.done_at = (await context.api.setClassActionDone(step.id, box.checked)).done_at;
            draw();
            const again = document.getElementById("plan-" + step.id);
            if (again) again.focus();
          } catch (error) {
            box.checked = !box.checked; box.disabled = false;
            card.appendChild(context.make("p", "badge danger", error.message));
          }
        });
        const text = context.make("div", "plan-text");
        text.append(context.make("b", "", step.title), context.make("span", "", step.detail || ""));
        label.append(box, context.make("span", "plan-date", period(step.start_on, step.end_on)), text);
        if (state.badge) label.appendChild(context.make("span", "badge " + state.badge[0], state.badge[1]));
        item.appendChild(label);
        list.appendChild(item);
      });
      card.appendChild(list);
    };
    draw();
    return card;
  }

  function leadsCard(context, leads) {
    const ui = window.CorexSdr;
    const now = new Date();
    const briefingDay = ui.operationalDay(now);
    const activeStages = new Set(["novo", "contato_iniciado", "qualificado", "aula_gratuita", "oferta_apresentada", "passagem_closer", "link_enviado", "pagamento_pendente"]);
    const next = (lead) => lead.open_followups.slice().sort((a, b) => new Date(a.due_at) - new Date(b.due_at))[0];
    const count = (test) => leads.filter(test).length;
    const tasks = [
      ["Primeira resposta", "Leads que chegaram e ainda não foram respondidos", "fonte:inbound,retorno:vencido", count((lead) => lead.source === "inbound" && !lead.has_outbound_interaction && lead.open_followups.some((item) => item.type === "inbound_novo" && new Date(item.due_at) < now))],
      ["Retornos de hoje", "Contatos combinados para hoje", "retorno:hoje", count((lead) => { const item = next(lead); return item && ui.isSameSaoPauloDay(item.due_at, briefingDay); })],
      ["Retornos vencidos", "Contatos que passaram da data", "retorno:vencido", count((lead) => { const item = next(lead); return item && new Date(item.due_at) < now; })],
      ["Sem próxima ação", "Leads em aberto sem retorno marcado", "retorno:sem", count((lead) => activeStages.has(lead.stage) && !lead.open_followups.length)],
    ];
    const card = context.make("section", "surface-card briefing-block");
    card.appendChild(context.make("h3", "", "Leads"));
    tasks.forEach(([title, detail, filter, total]) => {
      const button = context.make("button", "briefing-task");
      button.type = "button";
      const text = context.make("div", "");
      text.append(context.make("b", "", title), context.make("span", "", detail));
      button.append(context.make("strong", "", String(total)), text);
      button.addEventListener("click", () => context.navigate("leads", filter));
      card.appendChild(button);
    });
    return card;
  }

  async function render(context) {
    const ui = window.CorexSdr;
    context.clear(context.workspace);
    context.workspace.appendChild(context.make("div", "loading-state", "Preparando o briefing..."));
    try {
      const today = todayKey();
      const [leads, goalRows] = await Promise.all([ui.store.getLeads(context.api, true), window.CorexScreens.goals.getRows(context.api)]);
      const rows = goalRows.filter((row) => row.klass.start_date && (row.klass.end_date || row.klass.start_date) >= today).sort((a, b) => a.klass.start_date.localeCompare(b.klass.start_date));
      const current = rows[0];
      const steps = current ? await context.api.listClassActions(current.klass.id) : [];
      context.clear(context.workspace);
      const main = context.make("div", "briefing-main");
      if (current) {
        context.workspace.appendChild(hero(context, current, today));
        main.appendChild(planCard(context, steps, today));
      } else {
        main.appendChild(context.make("div", "empty-state", "Nenhuma turma aberta."));
      }
      const side = context.make("div", "");
      side.appendChild(leadsCard(context, leads));
      if (rows.length > 1) {
        const others = context.make("section", "surface-card briefing-block");
        others.style.marginTop = "18px";
        others.appendChild(context.make("h3", "", "Outras turmas abertas"));
        rows.slice(1).forEach((row) => {
          const line = context.make("div", "briefing-row static-row");
          line.append(context.make("b", "", row.klass.name + " · " + row.course), context.make("span", "", period(row.klass.start_date, row.klass.end_date) + " · pagos " + row.paid + " de " + row.studentsNeeded));
          others.appendChild(line);
        });
        side.appendChild(others);
      }
      main.appendChild(side);
      context.workspace.appendChild(main);
    } catch (error) {
      context.clear(context.workspace);
      context.workspace.appendChild(context.make("div", "empty-state", error.message));
    }
  }

  window.CorexScreens.briefing = Object.freeze({ render, period, stepState });
})();
