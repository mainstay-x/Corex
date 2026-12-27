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
      line.dataset.leadId = row.lead.id;
      const tags = [row.interested ? "Quer " + courseName : "", row.lead.temperature || "", ui.stageLabels[row.lead.stage] || row.lead.stage].filter(Boolean).join(" · ");
      line.append(context.make("b", "", row.lead.name), context.make("span", "", tags));
      line.addEventListener("click", () => context.navigate("lead", row.lead.id));
      card.appendChild(line);
    });
    return card;
  }


  // Turma de Angola: só entra quem tem Angola como país ou telefone com DDI +244. Nada além disso.
  function isAngolan(lead) {
    const country = String(lead.country || "").trim().toLowerCase();
    return country === "angola" || country === "ao" || String(lead.phone || "").replace(/\D/g, "").startsWith("244");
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
      line.dataset.leadId = lead.id;
      line.append(context.make("b", "", lead.name), context.make("span", "", labelOf(lead)));
      line.addEventListener("click", () => context.navigate("lead", lead.id));
      card.appendChild(line);
    });
  }

  // Turma de Angola: todos os leads de Angola entram, não só os quentes.
  // extra_lead_ids: leads incluídos à mão na turma, com o país ainda a confirmar.
  function exteriorLeadsCard(context, leads, klass) {
    const extra = new Set(klass.extra_lead_ids || []);
    const list = leads.filter((lead) => !lead.paid_at && (isAngolan(lead) || extra.has(lead.id))).sort((a, b) => a.name.localeCompare(b.name));
    const count = (test) => list.filter((lead) => test(contactTags(lead))).length;
    const card = context.make("section", "surface-card briefing-block");
    card.append(context.make("h3", "", "Leads de Angola"), context.make("p", "", list.length + " leads · " + count((tag) => tag.phone && tag.email) + " com telefone e e-mail · " + count((tag) => tag.email && !tag.phone) + " só e-mail · " + count((tag) => tag.phone && !tag.email) + " só telefone · " + count((tag) => !tag.phone && !tag.email) + " sem contato" + (extra.size ? " · " + list.filter((lead) => extra.has(lead.id) && !isAngolan(lead)).length + " com país a confirmar" : "")));
    leadLines(context, card, list, (lead) => (extra.has(lead.id) && !isAngolan(lead) ? "país a confirmar · " : "") + contactTags(lead).text);
    return card;
  }

  // Convite por modelo aprovado pela Meta. Só o administrador vê. Nada sai sem confirmar.
  const MODELO_PADRAO = {
    nome: "convite_aula_gratuita_angola",
    idioma: "pt_PT",
    texto: "Olá, {{1}}. Aqui é da FlowCore Academy. Na quarta, 30/12, às 19h de Angola, vamos abrir uma aula gratuita online sobre os erros de medição que mais aparecem em auditoria e fiscalização, e como evitar cada um deles na prática. É para quem trabalha com medição, metrologia e instrumentação. Se quiser participar, responda aqui que passamos o acesso. Um abraço!",
  };
  const PRECO_MARKETING_USD = 0.0225;

  function origemDoLead(lead) {
    const detail = String(lead.source_detail || "").toLowerCase();
    if (detail.startsWith("lista")) return "lista";
    if (lead.source === "inbound" || /formul|ficha|captura|contact information/.test(detail)) return "formulario";
    return "outro";
  }

  function templateCard(context, list) {
    const ui = window.CorexSdr;
    const card = context.make("section", "surface-card briefing-block");
    card.append(context.make("h3", "", "Convite por modelo de WhatsApp"), context.make("p", "", "Envia o modelo aprovado pela Meta para quem ainda não conversou pelo número do Corex. Cada lead recebe este modelo uma vez só, e quem responder \"Não tenho interesse\" ou \"PARAR\" sai da lista."));
    const nome = ui.input("modelo-nome", "text", MODELO_PADRAO.nome, true);
    const idioma = ui.input("modelo-idioma", "text", MODELO_PADRAO.idioma, true);
    const texto = document.createElement("textarea");
    texto.id = "modelo-texto";
    texto.rows = 5;
    texto.value = MODELO_PADRAO.texto;
    ui.field(context, card, "Nome do modelo no WhatsApp Manager", nome);
    ui.field(context, card, "Idioma do modelo", idioma);
    ui.field(context, card, "Texto aprovado (use {{1}} no lugar do primeiro nome)", texto);
    const grupos = [["formulario", "Inscritos por formulário", true], ["lista", "Vindos de listas", false], ["outro", "Cadastro manual e outros", false]];
    const aptos = list.filter((lead) => String(lead.phone || "").replace(/\D/g, "") && !lead.whatsapp_opt_out_at);
    const boxes = {};
    const groupWrap = context.make("div", "template-groups");
    grupos.forEach(([key, label, checked]) => {
      const row = context.make("label", "check-row");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.id = "modelo-grupo-" + key;
      box.checked = checked;
      boxes[key] = box;
      row.append(box, context.make("span", "check-copy", label + " (" + aptos.filter((lead) => origemDoLead(lead) === key).length + ")"));
      groupWrap.appendChild(row);
    });
    card.appendChild(groupWrap);
    const resumo = context.make("p", "template-summary");
    const enviar = context.make("button", "button button-primary", "");
    enviar.type = "button";
    const resultado = context.make("div", "");
    const escolhidos = () => aptos.filter((lead) => boxes[origemDoLead(lead)].checked);
    const atualizar = () => {
      const total = escolhidos().length;
      resumo.textContent = total + (total === 1 ? " lead escolhido" : " leads escolhidos") + ". Custo estimado: US$ " + (total * PRECO_MARKETING_USD).toFixed(2).replace(".", ",") + " (US$ 0,0225 por mensagem de marketing para Angola).";
      enviar.textContent = "Enviar convite para " + total + (total === 1 ? " lead" : " leads");
      enviar.disabled = !total;
    };
    Object.values(boxes).forEach((box) => box.addEventListener("change", atualizar));
    atualizar();
    enviar.addEventListener("click", async () => {
      const leads = escolhidos();
      if (!texto.value.includes("{{1}}")) { context.toast("O texto precisa ter {{1}} no lugar do nome.", "error"); return; }
      if (!window.confirm("Enviar o modelo " + nome.value.trim() + " para " + leads.length + " leads pelo WhatsApp do Corex? Depois de enviado, não dá para desfazer.")) return;
      enviar.disabled = true;
      enviar.textContent = "Enviando...";
      try {
        const answer = await context.api.sendWhatsappTemplate({ lead_ids: leads.map((lead) => lead.id), template: nome.value.trim(), language: idioma.value.trim(), preview: texto.value.trim() });
        context.clear(resultado);
        resultado.appendChild(context.make("p", "badge " + (answer.failed ? "warning" : "success"), answer.sent + " enviados, " + answer.failed + " com falha"));
        (answer.results || []).filter((item) => !item.ok).forEach((item) => {
          const lead = leads.find((entry) => entry.id === item.lead_id);
          resultado.appendChild(context.make("p", "", (lead ? lead.name : item.lead_id) + ": " + item.error));
        });
      } catch (error) {
        context.toast(error.message, "error");
      } finally {
        atualizar();
      }
    });
    card.append(resumo, enviar, resultado);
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

  const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const hoursText = (hours) => Number(hours) + " h";

  // Linha de turma em cartão, usada no Briefing e na Agenda de cursos.
  function classRow(context, options) {
    const klass = options.klass;
    const line = context.make(options.tag || "div", "class-row");
    if (options.tag === "button") line.type = "button";
    const date = context.make("span", "class-date");
    date.append(context.make("b", "", klass.start_date ? klass.start_date.slice(8, 10) : "-"), context.make("span", "", klass.start_date ? MONTHS[Number(klass.start_date.slice(5, 7)) - 1] : "sem data"));
    const copy = context.make("span", "class-copy");
    const code = context.make("span", "class-code", klass.name);
    if (klass.audience === "exterior") code.appendChild(context.make("em", "", "Turma especial"));
    if (options.badge) code.appendChild(context.make("em", "is-" + options.badge[0], options.badge[1]));
    const when = klass.start_date ? "Aulas de " + period(klass.start_date, klass.end_date) + (options.today ? " · " + daysText(options.today, klass.start_date) : "") : "Sem data de início";
    copy.append(code, context.make("b", "", options.course), context.make("span", "", when));
    const stats = context.make("span", "class-stats");
    const stat = (label, value) => { const node = context.make("span", "class-stat"); node.append(context.make("b", "", value), context.make("span", "", label)); return node; };
    if (klass.course_hours) stats.appendChild(stat("Carga horária", hoursText(klass.course_hours)));
    (options.stats || []).forEach(([label, value]) => stats.appendChild(stat(label, value)));
    line.append(date, copy, stats);
    if (options.tail) line.appendChild(options.tail);
    return line;
  }

  function classList(context, rows, today, redraw) {
    const wrap = context.make("section", "class-list");
    const head = context.make("div", "class-list-head");
    head.append(context.make("h3", "", "Turmas abertas"), context.make("p", "", rows.length + (rows.length === 1 ? " turma" : " turmas") + " com aulas pela frente. Clique numa linha para abrir o plano de ação."));
    wrap.appendChild(head);
    rows.forEach((row) => {
      const klass = row.klass;
      const line = classRow(context, { klass, course: row.course, today, tag: "button", stats: [["Pagos", String(row.paid)], ["Inscrições até", klass.close_date ? shortDate(klass.close_date) : "-"]], tail: context.make("span", "class-arrow", "›") });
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
      const leadsCard = current.klass.audience === "exterior" ? exteriorLeadsCard(context, leads, current.klass) : hotLeadsCard(context, leads, current.klass, current.course);
      leadsCard.style.marginTop = "18px";
      side.appendChild(leadsCard);
      const profile = context.currentProfile;
      if (current.klass.audience === "exterior" && profile && (profile.role === "founder" || profile.is_admin)) {
        const extra = new Set(current.klass.extra_lead_ids || []);
        const tpl = templateCard(context, leads.filter((lead) => !lead.paid_at && (isAngolan(lead) || extra.has(lead.id))));
        tpl.style.marginTop = "18px";
        side.appendChild(tpl);
      }
      main.appendChild(side);
      context.workspace.appendChild(main);
    } catch (error) {
      context.clear(context.workspace);
      context.workspace.appendChild(context.make("div", "empty-state", error.message));
    }
  }

  window.CorexScreens.briefing = Object.freeze({ render, period, stepState, isAngolan, classRow, templateCard, origemDoLead });
})();
