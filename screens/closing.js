(function () {
  "use strict";
  window.CorexScreens = window.CorexScreens || {};

  // Fechamento do ano: vendas, recebimentos e alunos. Os dados vêm do banco; a RLS só libera administradores.
  const LINES = { curso: "Cursos", consultoria: "Consultoria", assinatura: "Assinaturas", livro: "Livros" };
  const STATUS = {
    pagante: ["Pagante", "success"],
    convidado: ["Convidado", "neutral"],
    cortesia: ["Cortesia", "neutral"],
    inadimplente: ["Inadimplente", "danger"],
    contratado: ["Contratado", ""],
  };
  const EVIDENCE = {
    comprovado: ["Comprovado", "success"],
    provavel: ["Provável", "warning"],
    informado: ["Informado", "neutral"],
    a_receber: ["A receber", "warning"],
    a_confirmar: ["A confirmar", "danger"],
  };
  const isOpen = (item) => item.evidence === "a_receber" || item.evidence === "a_confirmar";
  const MONTHS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
  const moneyFormat = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  const money = (value) => moneyFormat.format(Number(value || 0));
  const cents = (value) => Math.round(Number(value || 0) * 100);
  const total = (rows) => rows.reduce((sum, row) => sum + cents(row.amount), 0) / 100;
  const distinct = (rows) => new Set(rows.map((row) => row.customer_name)).size;

  // Ticket médio: tudo o que entrou em cursos dividido pelos cursos vendidos. Convidados e cortesias não contam.
  function averageTicket(paid, receipts) {
    const sold = paid.filter((item) => item.line === "curso").length;
    return sold ? total(receipts.filter((item) => item.line === "curso" && !isOpen(item))) / sold : 0;
  }

  function summarize(sales, receipts) {
    const courses = sales.filter((item) => item.line === "curso");
    const paid = sales.filter((item) => item.status === "pagante");
    const byLine = (line) => receipts.filter((item) => item.line === line);
    return {
      total: total(receipts),
      received: total(receipts.filter((item) => !isOpen(item))),
      open: total(receipts.filter(isOpen)),
      lines: Object.keys(LINES).map((line) => ({
        line,
        amount: total(byLine(line)),
        pending: (byLine(line).find(isOpen) || {}).evidence || null,
      })),
      sales: paid.length,
      ticket: averageTicket(paid, receipts),
      students: distinct(courses),
      certificates: sales.reduce((sum, item) => sum + Number(item.certificates || 0), 0),
      statuses: ["pagante", "convidado", "cortesia", "inadimplente"].map((status) => ({
        status,
        count: distinct(courses.filter((item) => item.status === status)),
      })),
    };
  }

  function groupReceiptsByMonth(receipts, year) {
    const months = MONTHS.map((label) => ({ label, amount: 0, count: 0 }));
    const later = { label: "Outro ano", amount: 0, count: 0 };
    const undated = { label: "Sem data", amount: 0, count: 0 };
    receipts.filter((item) => item.amount !== null && !isOpen(item)).forEach((item) => {
      const inYear = item.received_on && Number(item.received_on.slice(0, 4)) === year;
      const target = !item.received_on ? undated : inYear ? months[Number(item.received_on.slice(5, 7)) - 1] : later;
      target.amount = (cents(target.amount) + cents(item.amount)) / 100;
      target.count += 1;
    });
    return months.concat([later, undated].filter((item) => item.count));
  }

  function groupSalesByProduct(sales) {
    const map = new Map();
    sales.filter((item) => item.status === "pagante").forEach((item) => map.set(item.product, (map.get(item.product) || 0) + 1));
    return [...map].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
  }

  function badge(context, info) {
    return context.make("span", "badge" + (info[1] ? " " + info[1] : ""), info[0]);
  }

  function kpi(context, label, value, extra) {
    const node = context.make("div", "metric");
    node.append(context.make("span", "", label), context.make("b", "", value));
    if (extra) node.appendChild(extra);
    return node;
  }

  function monthChart(context, receipts, year) {
    const rows = groupReceiptsByMonth(receipts, year);
    const max = Math.max(1, ...rows.map((row) => row.amount));
    const chart = context.make("div", "closing-columns");
    rows.forEach((row) => {
      const column = context.make("div", "closing-column" + (!MONTHS.includes(row.label) ? " is-undated" : ""));
      column.tabIndex = 0;
      const detail = row.label + ": " + money(row.amount) + " em " + row.count + (row.count === 1 ? " lançamento" : " lançamentos");
      column.setAttribute("aria-label", detail);
      column.appendChild(context.make("span", "closing-tip", detail));
      column.appendChild(context.make("span", "closing-value", row.count ? new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 }).format(row.amount) : ""));
      const bar = context.make("span", "closing-bar");
      bar.style.height = (Math.max(0, row.amount) / max) * 150 + "px";
      column.append(bar, context.make("small", "", row.label));
      chart.appendChild(column);
    });
    return chart;
  }

  function productChart(context, sales) {
    const rows = groupSalesByProduct(sales);
    const max = Math.max(1, ...rows.map((row) => row.value));
    const list = context.make("div", "closing-rows");
    rows.forEach((row) => {
      const line = context.make("div", "closing-row");
      const track = context.make("span", "closing-track");
      const fill = context.make("span", "closing-fill");
      fill.style.width = (row.value / max) * 100 + "%";
      track.appendChild(fill);
      line.append(context.make("span", "closing-row-label", row.label), track, context.make("b", "", String(row.value)));
      list.appendChild(line);
    });
    return list;
  }

  function table(context, headers, rows, empty) {
    const shell = context.make("div", "table-shell");
    if (!rows.length) {
      shell.appendChild(context.make("div", "empty-state", empty));
      return shell;
    }
    const node = context.make("table", "data-table");
    const head = document.createElement("thead");
    const headRow = document.createElement("tr");
    headers.forEach((label) => headRow.appendChild(context.make("th", "", label)));
    head.appendChild(headRow);
    const body = document.createElement("tbody");
    rows.forEach((cells) => {
      const row = document.createElement("tr");
      cells.forEach((value) => {
        const cell = document.createElement("td");
        if (value instanceof Node) cell.appendChild(value);
        else cell.textContent = value;
        row.appendChild(cell);
      });
      body.appendChild(row);
    });
    node.append(head, body);
    shell.appendChild(node);
    return shell;
  }

  function editForm(context, item, reload) {
    const ui = window.CorexSdr;
    const form = context.make("form", "panel-form");
    ui.blockEnterSubmit(form);
    const section = context.make("section", "form-section");
    section.append(context.make("h3", "", item.customer_name), context.make("p", "", LINES[item.line] + " · " + item.source));
    const amount = ui.input("closing-amount", "number", item.amount, true);
    amount.step = "0.01";
    const date = ui.input("closing-date", "date", item.received_on, false);
    const evidence = ui.select("closing-evidence", Object.entries(EVIDENCE).map(([value, info]) => ({ value, label: info[0] })), item.evidence);
    const note = ui.input("closing-note", "text", item.note, false);
    ui.field(context, section, "Valor (R$)", amount);
    ui.field(context, section, "Data do recebimento ou vencimento", date);
    ui.field(context, section, "Situação", evidence);
    ui.field(context, section, "Observação", note);
    const actions = context.make("div", "form-actions");
    const save = context.make("button", "button button-primary", "Salvar");
    save.type = "submit";
    actions.appendChild(save);
    form.append(section, actions);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      save.disabled = true;
      try {
        await context.api.updateYearReceipt(item.id, {
          amount: Number(amount.value),
          received_on: date.value || null,
          evidence: evidence.value,
          note: note.value.trim() || null,
        });
        context.closePanel();
        context.toast("Lançamento salvo.", "success");
        await reload();
      } catch (error) {
        save.disabled = false;
        context.toast(error.message, "error");
      }
    });
    return form;
  }

  function receiptsTable(context, receipts, reload) {
    const ui = window.CorexSdr;
    const rows = receipts
      .slice()
      .sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)) || String(b.received_on || "").localeCompare(String(a.received_on || "")))
      .map((item) => {
        const edit = context.make("button", "table-action", "Editar");
        edit.type = "button";
        edit.addEventListener("click", () => context.openPanel("Editar lançamento", editForm(context, item, reload)));
        return [
          item.received_on ? ui.formatDateOnly(item.received_on) : "Sem data",
          item.customer_name,
          LINES[item.line],
          item.source,
          item.amount === null ? "A confirmar" : money(item.amount),
          badge(context, EVIDENCE[item.evidence]),
          item.note || "",
          edit,
        ];
      });
    return table(context, ["Data", "Cliente", "Linha", "Origem", "Valor", "Situação", "Observação", ""], rows, "Nenhum recebimento neste ano.");
  }

  function studentsTable(context, sales, receipts) {
    const people = new Map();
    sales.filter((item) => item.line === "curso").forEach((item) => {
      const person = people.get(item.customer_name) || { name: item.customer_name, lead: item.lead_id, products: [], status: item.status, certificates: 0 };
      person.products.push(item.product);
      person.certificates += Number(item.certificates || 0);
      people.set(item.customer_name, person);
    });
    const rows = [...people.values()]
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
      .map((person) => {
        const paid = receipts.filter((item) => item.line === "curso" && item.customer_name === person.name && item.amount !== null);
        let name = person.name;
        if (person.lead) {
          name = context.make("button", "table-action", person.name);
          name.type = "button";
          name.addEventListener("click", () => context.navigate("lead", person.lead));
        }
        const group = person.status === "pagante" && !paid.length;
        return [name, person.products.join(" + "), badge(context, STATUS[person.status]), String(person.certificates), group ? "Valor da turma" : money(total(paid))];
      });
    return table(context, ["Aluno", "Cursos", "Situação", "Certificados", "Pago em cursos"], rows, "Nenhum aluno neste ano.");
  }

  async function render(context, year) {
    const reload = () => render(context, year);
    context.clear(context.workspace);
    context.workspace.appendChild(context.make("div", "loading-state", "Carregando o fechamento..."));
    try {
      const data = await context.api.getYearClosing();
      const years = [...new Set(data.sales.concat(data.receipts).map((item) => item.fiscal_year))].sort((a, b) => b - a);
      context.clear(context.workspace);
      if (!years.length) {
        context.workspace.appendChild(context.make("div", "empty-state", "Nenhum fechamento registrado."));
        return;
      }
      const selected = years.includes(Number(year)) ? Number(year) : years[0];
      const sales = data.sales.filter((item) => item.fiscal_year === selected);
      const receipts = data.receipts.filter((item) => item.fiscal_year === selected);
      const summary = summarize(sales, receipts);

      const toolbar = context.make("div", "screen-toolbar");
      const copy = context.make("div", "screen-toolbar-copy");
      copy.append(context.make("h2", "", "Fechamento " + selected), context.make("p", "", "Vendas, recebimentos e alunos do ano."));
      const actions = context.make("div", "screen-toolbar-actions");
      if (years.length > 1) {
        const picker = window.CorexSdr.select("closing-year", years.map((value) => ({ value: String(value), label: String(value) })), String(selected));
        picker.setAttribute("aria-label", "Ano");
        picker.addEventListener("change", () => context.navigate("closing", picker.value));
        actions.appendChild(picker);
      }
      const refresh = context.make("button", "button button-secondary", "Atualizar");
      refresh.type = "button";
      refresh.addEventListener("click", () => { context.api.forgetAll(); reload(); });
      actions.appendChild(refresh);
      toolbar.append(copy, actions);

      const hero = context.make("section", "surface-card closing-hero");
      const heroMain = context.make("div", "closing-total");
      heroMain.append(context.make("p", "eyebrow", "Receita total"), context.make("strong", "", money(summary.total)));
      if (summary.open) heroMain.appendChild(context.make("p", "", "Recebido " + money(summary.received) + " · A receber " + money(summary.open)));
      const lines = context.make("div", "metric-grid");
      summary.lines.forEach((item) => {
        const pending = item.pending ? badge(context, EVIDENCE[item.pending]) : null;
        lines.appendChild(kpi(context, LINES[item.line], item.pending && !item.amount ? "R$ –" : money(item.amount), pending));
      });
      hero.append(heroMain, lines);

      const counters = context.make("div", "metric-grid closing-counters");
      counters.append(kpi(context, "Ticket médio dos cursos", money(summary.ticket)), kpi(context, "Vendas pagas", String(summary.sales)), kpi(context, "Alunos", String(summary.students)), kpi(context, "Certificados", String(summary.certificates)));
      summary.statuses.forEach((item) => counters.appendChild(kpi(context, { pagante: "Pagantes", convidado: "Convidados", cortesia: "Cortesias", inadimplente: "Inadimplentes" }[item.status], String(item.count))));

      const charts = context.make("div", "goal-grid");
      const monthCard = context.make("section", "surface-card");
      monthCard.append(context.make("h3", "", "Recebimentos por mês (R$)"), monthChart(context, receipts, selected));
      const productCard = context.make("section", "surface-card");
      productCard.append(context.make("h3", "", "Vendas por produto"), productChart(context, sales));
      charts.append(monthCard, productCard);

      const tabs = context.make("div", "tab-bar closing-tabs");
      const content = context.make("div");
      const views = [["Recebimentos", () => receiptsTable(context, receipts, reload)], ["Alunos", () => studentsTable(context, sales, receipts)]];
      views.forEach(([label, build], index) => {
        const button = context.make("button", "tab-button", label);
        button.type = "button";
        const open = () => {
          tabs.querySelectorAll(".tab-button").forEach((item) => item.classList.toggle("active", item === button));
          context.clear(content);
          content.appendChild(build());
        };
        button.addEventListener("click", open);
        tabs.appendChild(button);
        if (!index) open();
      });
      context.workspace.append(toolbar, hero, counters, charts, tabs, content);
    } catch (error) {
      context.clear(context.workspace);
      context.workspace.appendChild(context.make("div", "empty-state", error.message));
    }
  }

  window.CorexScreens.closing = Object.freeze({ render, summarize, groupReceiptsByMonth, groupSalesByProduct });
})();
