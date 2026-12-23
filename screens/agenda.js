(function () {
  "use strict";

  window.CorexScreens = window.CorexScreens || {};

  const statusLabels = {
    planejada: "Planejada",
    aberta: "Aberta",
    fechada: "Fechada",
    concluida: "Concluída",
    cancelada: "Cancelada",
  };

  function canManage(profile) {
    return Boolean(profile && (profile.role === "founder" || profile.is_admin || (profile.permissions && profile.permissions.manage_classes === true)));
  }

  // Datas ISO (AAAA-MM-DD) comparam certo como texto; hoje é o dia em Brasília.
  function isPast(klass, today) {
    if (klass.status === "concluida" || klass.status === "cancelada") return true;
    const last = klass.end_date || klass.start_date;
    return Boolean(last) && last < today;
  }

  function validateDates(values) {
    if (values.sales_open_date && values.close_date && values.sales_open_date > values.close_date) return "A abertura das vendas deve vir antes do fechamento.";
    if (values.close_date && values.start_date && values.close_date > values.start_date) return "O fechamento das vendas deve vir até o início das aulas.";
    if (values.start_date && values.end_date && values.start_date > values.end_date) return "O início das aulas deve vir antes do fim.";
    return "";
  }

  function monthLabel(key) {
    if (!key) return "Sem data";
    const [year, month] = key.split("-").map(Number);
    return new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(new Date(year, month - 1, 15));
  }

  function groupByMonth(classes) {
    const groups = new Map();
    classes.forEach((klass) => {
      const key = klass.start_date ? klass.start_date.slice(0, 7) : "";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(klass);
    });
    return [...groups.entries()];
  }

  function classForm(context, data, klass, reload) {
    const ui = window.CorexSdr;
    const item = klass || {};
    const form = context.make("form", "panel-form");
    ui.blockEnterSubmit(form);

    const main = context.make("section", "form-section");
    main.appendChild(context.make("h3", "", "Turma"));
    const courses = data.courses.filter((course) => course.active || course.id === item.course_id);
    const course = ui.select("class-course", courses.map((option) => ({ value: option.id, label: option.title })), item.course_id || "", true);
    course.required = true;
    const name = ui.input("class-name", "text", item.name || "", true);
    const status = ui.select("class-status", Object.entries(statusLabels).map(([value, label]) => ({ value, label })), item.status || "planejada");
    ui.field(context, main, "Curso", course);
    ui.field(context, main, "Nome da turma", name);
    ui.field(context, main, "Status", status);

    const courseHours = ui.input("class-course-hours", "number", item.course_hours ?? "", false);
    courseHours.min = "1";
    courseHours.step = "1";
    ui.field(context, main, "Carga horária (horas)", courseHours);

    const dates = context.make("section", "form-section");
    dates.appendChild(context.make("h3", "", "Datas"));
    const salesOpen = ui.input("class-sales-open", "date", item.sales_open_date || "", false);
    const close = ui.input("class-close", "date", item.close_date || "", false);
    const start = ui.input("class-start", "date", item.start_date || "", true);
    const end = ui.input("class-end", "date", item.end_date || "", false);
    ui.field(context, dates, "Abertura das vendas", salesOpen);
    ui.field(context, dates, "Fechamento das vendas", close);
    ui.field(context, dates, "Início das aulas", start);
    ui.field(context, dates, "Fim das aulas", end);

    const goals = context.make("section", "form-section");
    goals.appendChild(context.make("h3", "", "Custos e meta"));
    const number = (id, value) => {
      const control = ui.input(id, "number", value, true);
      control.min = "0";
      control.step = "0.01";
      return control;
    };
    const hours = number("class-hours", item.instructor_hours ?? 0);
    const rate = number("class-rate", item.instructor_hour_rate ?? 0);
    const fixed = number("class-fixed", item.fixed_cost_allocated ?? 0);
    const margin = number("class-margin", item.goal_margin_students ?? 2);
    margin.step = "1";
    ui.field(context, goals, "Horas do instrutor", hours);
    ui.field(context, goals, "Valor da hora (R$)", rate);
    ui.field(context, goals, "Custo fixo alocado (R$)", fixed);
    ui.field(context, goals, "Margem de alunos", margin);

    const actions = context.make("div", "form-actions");
    const cancel = context.make("button", "button button-secondary", "Cancelar");
    cancel.type = "button";
    cancel.addEventListener("click", context.closePanel);
    const save = context.make("button", "button button-primary", "Salvar");
    save.type = "submit";
    actions.append(cancel, save);
    form.append(main, dates, goals, actions);

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      const values = {
        course_id: course.value,
        name: name.value.trim(),
        status: status.value,
        course_hours: courseHours.value ? Number(courseHours.value) : null,
        sales_open_date: salesOpen.value || null,
        close_date: close.value || null,
        start_date: start.value,
        end_date: end.value || null,
        instructor_hours: Number(hours.value),
        instructor_hour_rate: Number(rate.value),
        fixed_cost_allocated: Number(fixed.value),
        goal_margin_students: Number(margin.value),
      };
      const problem = validateDates(values);
      if (problem) {
        context.toast(problem, "error");
        return;
      }
      save.disabled = true;
      try {
        if (item.id) await context.api.updateClass(item.id, values);
        else await context.api.createClass(values);
        ui.store.invalidateCatalog();
        ui.store.invalidateLeads();
        context.closePanel();
        context.toast("Turma salva.", "success");
        await reload();
      } catch (error) {
        context.toast(error.message, "error");
        save.disabled = false;
      }
    });
    return form;
  }

  function classCard(context, data, klass, editable, reload) {
    const course = data.courses.find((item) => item.id === klass.course_id);
    const tail = context.make("span", "class-actions");
    const open = context.make("button", "table-action", "Abrir turma");
    open.type = "button";
    open.addEventListener("click", () => context.navigate("agenda", klass.id));
    tail.appendChild(open);
    if (editable) {
      const edit = context.make("button", "table-action", "Editar");
      edit.type = "button";
      edit.addEventListener("click", () => context.openPanel("Editar turma", classForm(context, data, klass, reload)));
      tail.appendChild(edit);
    }
    const stats = klass.sales_open_date || klass.close_date ? [["Vendas", window.CorexSdr.formatDateOnly(klass.sales_open_date) + " a " + window.CorexSdr.formatDateOnly(klass.close_date)]] : [];
    const badge = [klass.status === "aberta" ? "success" : klass.status === "cancelada" ? "warning" : "neutral", statusLabels[klass.status] || klass.status];
    return window.CorexScreens.briefing.classRow(context, { klass, course: course ? course.title : "Curso não encontrado", badge, stats, tail });
  }

  // Tela Turma (#/agenda/<id>): alunos, interessados, placar contra as metas e conclusão.
  const paymentLabels = { pix: "Pix", "3x": "Cartão 3x", "5x": "Cartão 5x" };
  const temperatureLabels = { quente: "Quente", morno: "Morno", frio: "Frio" };

  function canIncludeStudent(profile) {
    const permissions = (profile && profile.permissions) || {};
    return Boolean(profile && (profile.role === "founder" || profile.is_admin || permissions.manage_all_leads === true || permissions.manage_billing === true));
  }

  function isClosed(klass) {
    return klass.status === "concluida" || klass.status === "cancelada";
  }

  function money(value) {
    return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(value || 0));
  }

  function leadTable(context, columns, rows) {
    const table = context.make("table", "data-table");
    const head = document.createElement("thead");
    const headRow = document.createElement("tr");
    columns.forEach((label) => headRow.appendChild(context.make("th", "", label)));
    head.appendChild(headRow);
    const body = document.createElement("tbody");
    rows.forEach(({ id, cells }) => {
      const row = document.createElement("tr");
      row.className = "clickable-row";
      row.tabIndex = 0;
      cells.forEach((text) => row.appendChild(context.make("td", "", text)));
      const open = () => context.navigate("lead", id);
      row.addEventListener("click", open);
      row.addEventListener("keydown", (event) => { if (event.key === "Enter") open(); });
      body.appendChild(row);
    });
    table.append(head, body);
    const wrap = context.make("div", "table-shell");
    wrap.appendChild(table);
    return wrap;
  }

  function includeForm(context, klass, students, reload) {
    const ui = window.CorexSdr;
    const form = context.make("form", "panel-form");
    ui.blockEnterSubmit(form);
    const section = context.make("section", "form-section");
    section.appendChild(context.make("h3", "", "Aluno"));
    const search = ui.input("include-search", "search", "", false);
    search.placeholder = "Buscar pelo nome";
    const lead = ui.select("include-lead", [], "", true);
    lead.required = true;
    const paidAt = ui.input("include-paid-at", "date", ui.localInputValue(new Date()).slice(0, 10), true);
    ui.field(context, section, "Buscar", search);
    ui.field(context, section, "Lead", lead);
    ui.field(context, section, "Data do pagamento", paidAt);
    section.appendChild(context.make("p", "", "Use para quem pagou fora do fluxo do Closer. O lead passa para a etapa Pago nesta turma."));
    const actions = context.make("div", "form-actions");
    const cancel = context.make("button", "button button-secondary", "Cancelar");
    cancel.type = "button";
    cancel.addEventListener("click", context.closePanel);
    const save = context.make("button", "button button-primary", "Incluir");
    save.type = "submit";
    actions.append(cancel, save);
    form.append(section, actions);

    const enrolled = new Set(students.map((item) => item.id));
    let candidates = [];
    function fill() {
      const term = search.value.trim().toLocaleLowerCase("pt-BR");
      const current = lead.value;
      context.clear(lead);
      const empty = document.createElement("option");
      empty.value = "";
      empty.textContent = candidates.length ? "Selecione" : "Carregando...";
      lead.appendChild(empty);
      candidates
        .filter((item) => !term || String(item.name || "").toLocaleLowerCase("pt-BR").includes(term))
        .slice(0, 200)
        .forEach((item) => {
          const option = document.createElement("option");
          option.value = item.id;
          option.textContent = item.name + " · " + (ui.stageLabels[item.stage] || item.stage);
          lead.appendChild(option);
        });
      lead.value = current;
    }
    search.addEventListener("input", fill);
    fill();
    ui.store.getLeads(context.api).then((leads) => {
      candidates = leads.filter((item) => !enrolled.has(item.id)).sort((a, b) => String(a.name).localeCompare(String(b.name), "pt-BR"));
      fill();
    }).catch((error) => context.toast(error.message, "error"));

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      save.disabled = true;
      try {
        // Meio-dia em Brasília, para a data não mudar com o fuso.
        await context.api.setLeadOutcome(lead.value, klass.id, new Date(paidAt.value + "T12:00:00-03:00").toISOString());
        ui.store.invalidateLeads();
        context.closePanel();
        context.toast("Aluno incluído na turma.", "success");
        await reload();
      } catch (error) {
        context.toast(error.message, "error");
        save.disabled = false;
      }
    });
    return form;
  }

  async function renderClass(context, classId) {
    const ui = window.CorexSdr;
    context.clear(context.workspace);
    context.workspace.appendChild(context.make("div", "loading-state", "Carregando turma..."));
    try {
      const data = await context.api.getClassAgenda();
      const klass = data.classes.find((item) => item.id === classId);
      if (!klass) throw new Error("Turma não encontrada.");
      const [roster, goal] = await Promise.all([
        context.api.getClassRoster(klass.id),
        window.CorexScreens.goals ? window.CorexScreens.goals.getRowFor(context.api, klass).catch(() => null) : Promise.resolve(null),
      ]);
      const profile = context.currentProfile;
      const reload = () => renderClass(context, classId);
      const course = data.courses.find((item) => item.id === klass.course_id);
      context.clear(context.workspace);

      const toolbar = context.make("div", "screen-toolbar");
      const title = context.make("div", "screen-toolbar-copy");
      title.append(
        context.make("p", "eyebrow", (course ? course.title : "Curso não encontrado") + " · " + (statusLabels[klass.status] || klass.status)),
        context.make("h2", "", klass.name),
        context.make("p", "", "Aulas: " + ui.formatDateOnly(klass.start_date) + (klass.end_date ? " a " + ui.formatDateOnly(klass.end_date) : "") + " · vendas: " + ui.formatDateOnly(klass.sales_open_date) + " a " + ui.formatDateOnly(klass.close_date)),
      );
      const actions = context.make("div", "lead-actions");
      if (canIncludeStudent(profile) && !isClosed(klass)) {
        const include = context.make("button", "button button-secondary", "Incluir aluno");
        include.type = "button";
        include.addEventListener("click", () => context.openPanel("Incluir aluno", includeForm(context, klass, roster.students, reload)));
        actions.appendChild(include);
      }
      if (canManage(profile)) {
        const edit = context.make("button", "button button-secondary", "Editar turma");
        edit.type = "button";
        edit.addEventListener("click", () => context.openPanel("Editar turma", classForm(context, data, klass, reload)));
        actions.appendChild(edit);
        if (!isClosed(klass)) {
          const complete = context.make("button", "button button-primary", "Concluir turma");
          complete.type = "button";
          complete.addEventListener("click", async () => {
            const count = roster.students.length;
            const text = count ? "Concluir a turma? " + (count === 1 ? "O aluno recebe" : "Os " + count + " alunos recebem") + " o curso como feito e passam a ex-alunos." : "Concluir a turma sem alunos?";
            if (!window.confirm(text)) return;
            complete.disabled = true;
            try {
              await context.api.updateClass(klass.id, { status: "concluida" });
              ui.store.invalidateCatalog();
              ui.store.invalidateLeads();
              context.toast("Turma concluída.", "success");
              await reload();
            } catch (error) {
              context.toast(error.message, "error");
              complete.disabled = false;
            }
          });
          actions.appendChild(complete);
        }
      }
      toolbar.append(title, actions);
      context.workspace.appendChild(toolbar);

      const scoreboard = context.make("section", "surface-card class-detail-card");
      scoreboard.appendChild(context.make("h3", "", "Placar"));
      const stats = context.make("div", "metric-grid");
      const confirmed = roster.students.length;
      const metrics = [["Alunos confirmados", confirmed], ["Interessados", roster.interested.length]];
      if (goal) {
        metrics.push(["Ponto de equilíbrio", goal.breakEven], ["Margem", goal.margin], ["Alunos necessários", goal.studentsNeeded], ["Faltam", Math.max(0, goal.studentsNeeded - confirmed)]);
      }
      metrics.forEach(([label, value]) => {
        const metric = context.make("div", "metric");
        metric.append(context.make("span", "", label), context.make("b", "", String(value)));
        stats.appendChild(metric);
      });
      scoreboard.appendChild(stats);
      if (goal && !goal.netRevenue) scoreboard.appendChild(context.make("p", "", "Sem preço cadastrado para o curso: o ponto de equilíbrio não pôde ser calculado."));
      else if (goal && confirmed >= goal.studentsNeeded) scoreboard.appendChild(context.make("span", "badge success", "Meta de alunos atingida"));
      else if (goal && confirmed >= goal.breakEven && goal.breakEven > 0) scoreboard.appendChild(context.make("span", "badge success", "Ponto de equilíbrio atingido"));
      context.workspace.appendChild(scoreboard);

      const offerFor = (leadId) => roster.offers.find((item) => item.lead_id === leadId);
      const studentsCard = context.make("section", "surface-card class-detail-card");
      studentsCard.appendChild(context.make("h3", "", "Alunos (" + confirmed + ")"));
      if (!confirmed) studentsCard.appendChild(context.make("p", "", "Nenhum aluno com pagamento confirmado nesta turma."));
      else {
        studentsCard.appendChild(leadTable(context, ["Nome", "Etapa", "Pagamento", "Pago em"], roster.students.map((item) => {
          const offer = offerFor(item.id);
          return { id: item.id, cells: [item.name, ui.stageLabels[item.stage] || item.stage, offer ? (paymentLabels[offer.payment_method] || offer.payment_method) + " · " + money(offer.price) : "Registro manual", ui.formatDate(item.paid_at)] };
        })));
      }
      context.workspace.appendChild(studentsCard);

      const interestedCard = context.make("section", "surface-card class-detail-card");
      interestedCard.appendChild(context.make("h3", "", "Interessados (" + roster.interested.length + ")"));
      if (!roster.interested.length) interestedCard.appendChild(context.make("p", "", "Nenhum lead com interesse nesta turma ainda sem pagamento."));
      else {
        interestedCard.appendChild(leadTable(context, ["Nome", "Etapa", "Temperatura"], roster.interested.map((item) => ({
          id: item.id,
          cells: [item.name, ui.stageLabels[item.stage] || item.stage, temperatureLabels[item.temperature] || item.temperature || "Não informada"],
        }))));
      }
      context.workspace.appendChild(interestedCard);
    } catch (error) {
      context.clear(context.workspace);
      context.workspace.appendChild(context.make("div", "empty-state", error.message));
    }
  }

  async function render(context, classId) {
    if (classId) return renderClass(context, classId);
    const ui = window.CorexSdr;
    context.clear(context.workspace);
    context.workspace.appendChild(context.make("div", "loading-state", "Carregando agenda..."));
    try {
      const data = await context.api.getClassAgenda();
      const editable = canManage(context.currentProfile);
      const reload = () => render(context);
      context.clear(context.workspace);

      const toolbar = context.make("div", "screen-toolbar");
      const title = context.make("div", "screen-toolbar-copy");
      title.append(context.make("h2", "", "Agenda de cursos"), context.make("p", "", "Turmas por mês, com as datas de venda e de aula."));
      toolbar.appendChild(title);
      if (editable) {
        const create = context.make("button", "button button-primary", "Nova turma");
        create.type = "button";
        create.addEventListener("click", () => context.openPanel("Nova turma", classForm(context, data, null, reload)));
        toolbar.appendChild(create);
      }

      const tabs = context.make("div", "tab-bar");
      const host = context.make("div");
      let active = "proximas";

      function draw() {
        context.clear(host);
        const today = ui.localInputValue(new Date()).slice(0, 10);
        const visible = data.classes.filter((klass) => (active === "passadas") === isPast(klass, today));
        if (active === "passadas") visible.reverse();
        if (!visible.length) {
          host.appendChild(context.make("div", "empty-state", active === "passadas" ? "Nenhuma turma passada." : "Nenhuma turma na agenda."));
          return;
        }
        groupByMonth(visible).forEach(([key, classes]) => {
          host.appendChild(context.make("h3", "agenda-month", monthLabel(key)));
          const list = context.make("div", "class-list");
          classes.forEach((klass) => list.appendChild(classCard(context, data, klass, editable, reload)));
          host.appendChild(list);
        });
      }

      [["proximas", "Próximas"], ["passadas", "Passadas"]].forEach(([key, label], index) => {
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
      context.workspace.append(toolbar, tabs, host);
      draw();
    } catch (error) {
      context.clear(context.workspace);
      context.workspace.appendChild(context.make("div", "empty-state", error.message));
    }
  }

  window.CorexScreens.agenda = Object.freeze({ render, isPast, validateDates, canManage, canIncludeStudent });
})();
