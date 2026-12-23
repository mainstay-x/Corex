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
    const priced = row.netRevenue > 0;
    grid.append(
      metric(context, "Pagos", priced ? row.paid + " de " + row.studentsNeeded : String(row.paid)),
      metric(context, "Inscrições", klass.sales_open_date && klass.close_date ? period(klass.sales_open_date, klass.close_date) : "Sem data"),
      priced ? metric(context, "Faltam vender", String(Math.max(0, row.studentsNeeded - row.paid))) : metric(context, "Pagamento até", klass.close_date ? shortDate(klass.close_date) : "Sem data"),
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

  // Leads mais quentes para a próxima turma: interesse no curso dela ou temperatura "quente" no CRM.
  function hotLeadsCard(context, leads, klass, courseName) {
    const ui = window.CorexSdr;
    const heat = { quente: 3, morno: 1, frio: -1 };
    const rows = leads
      .filter((lead) => !lead.paid_at)
      .map((lead) => {
        const interested = lead.interests.some((item) => item.course_id === klass.course_id || item.class_id === klass.id);
        const hot = lead.temperature === "quente";
        return { lead, interested, hot, score: (interested ? 4 : 0) + (heat[lead.temperature] || 0) };
      })
      .filter((row) => row.interested || row.hot)
      .sort((a, b) => b.score - a.score || a.lead.name.localeCompare(b.lead.name));
    const card = context.make("section", "surface-card briefing-block");
    card.append(context.make("h3", "", "Leads quentes"), context.make("p", "", rows.length ? rows.length + " com interesse em " + courseName + " ou marcados como quentes" : "Nenhum lead com interesse em " + courseName + " ou marcado como quente."));
    rows.forEach((row) => {
      const line = context.make("button", "briefing-row");
      line.type = "button";
      const tags = [row.interested ? "Quer " + courseName : "", row.lead.temperature || "", ui.stageLabels[row.lead.stage] || row.lead.stage].filter(Boolean).join(" · ");
      line.append(context.make("b", "", row.lead.name), context.make("span", "", tags));
      line.addEventListener("click", () => context.navigate("lead", row.lead.id));
      card.appendChild(line);
    });
    return card;
  }


  // Leads de fora do Brasil: país informado ou DDI do telefone. Telefone sem DDI e sem país não dá para classificar.
  const BRAZIL = ["brasil", "brazil", "br"];
  const COUNTRY_BY_DDI = { "244": "Angola", "351": "Portugal", "51": "Peru" };
  function origin(lead) {
    const digits = String(lead.phone || "").replace(/\D/g, "");
    const country = String(lead.country || "").trim();
    const key = country.toLowerCase();
    if (key === "ao" || key === "angola" || digits.startsWith("244")) return { kind: "exterior", label: "Angola" };
    if (key && key !== "não informado" && !BRAZIL.includes(key)) return { kind: "exterior", label: country };
    const ddi = ["351", "51"].find((code) => digits.startsWith(code) && digits.length >= 11);
    if (ddi && !BRAZIL.includes(key)) return { kind: "exterior", label: COUNTRY_BY_DDI[ddi] };
    if (digits.startsWith("55") && digits.length >= 12 && digits.length <= 13) return { kind: "brasil" };
    if (BRAZIL.includes(key) && !digits) return { kind: "brasil" };
    if (!digits && !key) return { kind: "indefinido", label: "Sem telefone nem país" };
    if (key === "não informado" && !digits) return { kind: "indefinido", label: "Sem telefone nem país" };
    if (BRAZIL.includes(key)) return { kind: "indefinido", label: "Telefone fora do padrão" };
    return { kind: "indefinido", label: digits ? "Telefone sem DDI" : "Sem telefone" };
  }

  function contactTags(lead) {
    const phone = Boolean(String(lead.phone || "").replace(/\D/g, ""));
    const email = Boolean(String(lead.email || "").trim());
    return { phone, email, text: phone && email ? "telefone e e-mail" : phone ? "só telefone" : email ? "só e-mail" : "sem contato" };
  }

  function leadLines(context, card, list, labelOf) {
    list.forEach((lead) => {
      const line = context.make("button", "briefing-row");
      line.type = "button";
      line.append(context.make("b", "", lead.name), context.make("span", "", labelOf(lead)));
      line.addEventListener("click", () => context.navigate("lead", lead.id));
      card.appendChild(line);
    });
  }

  // Turma para leads de fora do Brasil: todos eles entram, não só os quentes.
  function exteriorLeadsCard(context, leads) {
    const sorted = (list) => list.slice().sort((a, b) => a.name.localeCompare(b.name));
    const open = leads.filter((lead) => !lead.paid_at);
    const exterior = sorted(open.filter((lead) => origin(lead).kind === "exterior"));
    const unknown = sorted(open.filter((lead) => origin(lead).kind === "indefinido"));
    const count = (test) => exterior.filter((lead) => test(contactTags(lead))).length;
    const card = context.make("section", "surface-card briefing-block");
    card.append(context.make("h3", "", "Leads de fora do Brasil"), context.make("p", "", exterior.length + " leads · " + count((tag) => tag.phone && tag.email) + " com telefone e e-mail · " + count((tag) => tag.email && !tag.phone) + " só e-mail · " + count((tag) => tag.phone && !tag.email) + " só telefone · " + count((tag) => !tag.phone && !tag.email) + " sem contato"));
    leadLines(context, card, exterior, (lead) => origin(lead).label + " · " + contactTags(lead).text);
    if (unknown.length) {
      const sub = context.make("h3", "", "Sem como classificar");
      sub.style.marginTop = "18px";
      card.append(sub, context.make("p", "", unknown.length + " leads sem país e com telefone sem DDI, ou sem telefone. Não dá para saber se são do Brasil."));
      leadLines(context, card, unknown, (lead) => origin(lead).label + " · " + contactTags(lead).text);
    }
    return card;
  }

  function infoCard(context, klass) {
    const card = context.make("section", "surface-card briefing-block");
    card.appendChild(context.make("h3", "", "Dados da turma"));
    (klass.briefing_info || []).forEach((item) => {
      const line = context.make("div", "briefing-row static-row");
      const value = context.make("span", "", item.value);
      value.style.maxWidth = "70%";
      line.append(context.make("b", "", item.label), value);
      card.appendChild(line);
    });
    return card;
  }

  let openClassId = null;

  function classList(context, rows, today, redraw) {
    const wrap = context.make("section", "class-list");
    const head = context.make("div", "class-list-head");
    head.append(context.make("h3", "", "Turmas abertas"), context.make("p", "", rows.length + (rows.length === 1 ? " turma" : " turmas") + " com aulas pela frente. Clique numa linha para abrir o plano de ação."));
    wrap.appendChild(head);
    rows.forEach((row) => {
      const klass = row.klass;
      const line = context.make("button", "class-row");
      line.type = "button";
      const date = context.make("span", "class-date");
      date.append(context.make("b", "", klass.start_date.slice(8, 10)), context.make("span", "", ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][Number(klass.start_date.slice(5, 7)) - 1]));
      const copy = context.make("span", "class-copy");
      const code = context.make("span", "class-code", klass.name);
      if (klass.audience === "exterior") code.appendChild(context.make("em", "", "Turma especial"));
      copy.append(code, context.make("b", "", row.course), context.make("span", "", "Aulas de " + period(klass.start_date, klass.end_date) + " · " + daysText(today, klass.start_date)));
      const stats = context.make("span", "class-stats");
      const stat = (label, value) => { const node = context.make("span", "class-stat"); node.append(context.make("b", "", value), context.make("span", "", label)); return node; };
      stats.append(stat("Pagos", String(row.paid)), stat("Inscrições até", klass.close_date ? shortDate(klass.close_date) : "-"));
      line.append(date, copy, stats, context.make("span", "class-arrow", "›"));
      line.addEventListener("click", () => { openClassId = klass.id; redraw(); });
      wrap.appendChild(line);
    });
    return wrap;
  }

  async function render(context) {
    const ui = window.CorexSdr;
    context.clear(context.workspace);
    context.workspace.appendChild(context.make("div", "loading-state", "Preparando o briefing..."));
    try {
      const today = todayKey();
      const [leads, goalRows] = await Promise.all([ui.store.getLeads(context.api, true), window.CorexScreens.goals.getRows(context.api)]);
      const rows = goalRows.filter((row) => row.klass.start_date && (row.klass.end_date || row.klass.start_date) >= today).sort((a, b) => a.klass.start_date.localeCompare(b.klass.start_date));
      const redraw = () => render(context);
      const current = rows.find((row) => row.klass.id === openClassId);
      if (!current) openClassId = null;
      context.clear(context.workspace);
      if (!current) {
        if (!rows.length) context.workspace.appendChild(context.make("div", "empty-state", "Nenhuma turma aberta."));
        else context.workspace.appendChild(classList(context, rows, today, redraw));
        return;
      }
      const steps = await context.api.listClassActions(current.klass.id);
      context.clear(context.workspace);
      const back = context.make("button", "button button-secondary", "Voltar às turmas");
      back.type = "button";
      back.style.marginBottom = "14px";
      back.addEventListener("click", () => { openClassId = null; redraw(); });
      context.workspace.append(back, hero(context, current, today));
      const main = context.make("div", "briefing-main");
      main.appendChild(planCard(context, steps, today));
      const side = context.make("div", "");
      if (current.klass.briefing_info && current.klass.briefing_info.length) side.appendChild(infoCard(context, current.klass));
      const leadsCard = current.klass.audience === "exterior" ? exteriorLeadsCard(context, leads) : hotLeadsCard(context, leads, current.klass, current.course);
      leadsCard.style.marginTop = "18px";
      side.appendChild(leadsCard);
      main.appendChild(side);
      context.workspace.appendChild(main);
    } catch (error) {
      context.clear(context.workspace);
      context.workspace.appendChild(context.make("div", "empty-state", error.message));
    }
  }

  window.CorexScreens.briefing = Object.freeze({ render, period, stepState, origin });
})();
