(function () {
  "use strict";
  window.CorexScreens = window.CorexScreens || {};
  const rules = window.CorexAmRegras;
  const am = window.CorexScreens.amLeads;
  const TIPOS = [{ value: "sdr", label: "SDR" }, { value: "parceiro", label: "Parceiro" }];
  const SITUACOES = [{ value: "ativo", label: "Contrato assinado" }, { value: "prospecto", label: "Prospecto, sem contrato assinado" }];
  const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

  const today = () => window.CorexSdr.localInputValue().slice(0, 10);
  const day = (date) => (date ? date.split("-").reverse().join("/") : "");
  const monthLabel = (month) => MESES[Number(month.slice(5)) - 1] + " de " + month.slice(0, 4);

  function button(context, className, label, onClick) {
    const node = context.make("button", "button " + className, label);
    node.type = "button";
    if (onClick) node.addEventListener("click", onClick);
    return node;
  }

  function formEnd(context, form, label, save) {
    const actions = context.make("div", "form-actions");
    const submit = context.make("button", "button button-primary", label);
    submit.type = "submit";
    actions.append(button(context, "button-secondary", "Cancelar", context.closePanel), submit);
    form.appendChild(actions);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      submit.disabled = true;
      try {
        await save();
      } catch (error) {
        context.toast(error.message, "error");
      } finally {
        submit.disabled = false;
      }
    });
  }

  function donoForm(context, owner, onSaved) {
    const ui = window.CorexSdr;
    const data = owner || {};
    const form = context.make("form", "panel-form");
    const section = context.make("section", "form-section");
    const nome = ui.input("dono-nome", "text", data.nome || "", true);
    const tipo = ui.select("dono-tipo", TIPOS, data.tipo || "sdr");
    tipo.disabled = Boolean(owner) && !am.isProspect(owner);
    const telefone = ui.input("dono-telefone", "tel", data.telefone || "", false);
    telefone.placeholder = "(00) 00000-0000";
    const local = ui.input("dono-local", "text", data.local || "", false);
    local.placeholder = "Cidade ou estado";
    const situacao = ui.select("dono-situacao", SITUACOES, data.situacao || "ativo");
    const situacaoWrap = context.make("div");
    const start = data.inicio || (today() < rules.REGRAS.primeiroAno + "-01-01" ? rules.REGRAS.primeiroAno + "-01-01" : today());
    const inicio = ui.input("dono-inicio", "date", start, true);
    const fim = ui.input("dono-fim", "date", data.fim || start.slice(0, 4) + "-12-31", true);
    const forma = ui.select("dono-forma", [{ value: "mensal", label: "Mensal" }, { value: "semestral", label: "Semestral" }], data.bonus_meta_forma || "mensal");
    const formaWrap = context.make("div");
    const contratoWrap = context.make("div");
    ui.field(context, section, "Nome", nome);
    ui.field(context, section, "Tipo", tipo);
    ui.field(context, section, "Telefone", telefone);
    ui.field(context, section, "Local", local);
    ui.field(context, situacaoWrap, "Situação", situacao);
    section.appendChild(situacaoWrap);
    ui.field(context, contratoWrap, "Início do contrato", inicio);
    ui.field(context, contratoWrap, "Fim do contrato", fim);
    section.appendChild(contratoWrap);
    ui.field(context, formaWrap, "Recebe o bônus de meta mensal de forma", forma);
    section.appendChild(formaWrap);
    const prospect = () => tipo.value === "parceiro" && situacao.value === "prospecto";
    const sync = () => {
      formaWrap.hidden = tipo.value !== "sdr";
      situacaoWrap.hidden = tipo.value !== "parceiro";
      contratoWrap.hidden = prospect();
      inicio.required = !prospect();
      fim.required = !prospect();
    };
    situacao.addEventListener("change", sync);
    tipo.addEventListener("change", sync);
    inicio.addEventListener("change", () => { if (inicio.value) fim.value = inicio.value.slice(0, 4) + "-12-31"; });
    sync();
    form.appendChild(section);
    formEnd(context, form, "Salvar cadastro", async () => {
      const isProspect = prospect();
      if (!isProspect && fim.value < inicio.value) throw new Error("O fim do contrato não pode ser antes do início.");
      await context.api.saveAmOwner(data.id, {
        nome: nome.value.trim(), tipo: tipo.value,
        telefone: telefone.value.trim() || null, local: local.value.trim() || null,
        situacao: isProspect ? "prospecto" : "ativo",
        inicio: isProspect ? null : inicio.value, fim: isProspect ? null : fim.value,
        bonus_meta_forma: tipo.value === "sdr" ? forma.value : null,
      });
      context.closePanel();
      context.toast("Cadastro salvo.", "success");
      await onSaved();
    });
    return form;
  }

  function saleForm(context, lead, sale, onSaved) {
    const ui = window.CorexSdr;
    const data = sale || {};
    const form = context.make("form", "panel-form");
    const section = context.make("section", "form-section");
    const number = (id, value, required) => {
      const node = ui.input(id, "number", value, required);
      node.min = "0";
      node.step = "0.01";
      return node;
    };
    const venda = ui.input("venda-data", "date", data.data_venda || today(), true);
    venda.max = today();
    const valor = number("venda-valor", data.valor || rules.REGRAS.ticket, true);
    valor.min = "0.01";
    const forma = ui.select("venda-forma", [{ value: "pix", label: "Pix" }, { value: "cartao", label: "Cartão" }], data.forma || "pix");
    const descontos = number("venda-descontos", data.descontos || 0, false);
    const descontosWrap = context.make("div");
    ui.field(context, section, "Data da venda (contrato assinado e primeiro pagamento feito)", venda);
    ui.field(context, section, "Valor da venda (R$)", valor);
    ui.field(context, section, "Forma de pagamento", forma);
    ui.field(context, descontosWrap, "Taxas, antecipação, impostos e custos do cartão sobre a venda toda (R$)", descontos);
    section.appendChild(descontosWrap);
    const sync = () => { descontosWrap.hidden = forma.value !== "cartao"; };
    forma.addEventListener("change", sync);
    sync();

    const receipts = context.make("section", "form-section");
    receipts.append(context.make("h3", "", "Valores recebidos"), context.make("p", "", "Lance cada parcela quando o dinheiro entrar. A comissão acompanha o que foi recebido."));
    const list = context.make("div", "am-receipts");
    const addReceipt = (date, value) => {
      const row = context.make("div", "am-receipt");
      const when = ui.input("", "date", date, true);
      when.max = today();
      when.setAttribute("aria-label", "Data do recebimento");
      const amount = number("", value, true);
      amount.min = "0.01";
      amount.setAttribute("aria-label", "Valor recebido em reais");
      row.append(when, amount, button(context, "button-secondary", "Remover", () => row.remove()));
      list.appendChild(row);
      return { when, amount };
    };
    if (sale) (sale.recebimentos || []).forEach((item) => addReceipt(item.data, item.valor));
    else {
      const first = addReceipt(venda.value, valor.value);
      let touched = false;
      [first.when, first.amount].forEach((control) => control.addEventListener("input", () => { touched = true; }));
      venda.addEventListener("input", () => { if (!touched) first.when.value = venda.value; });
      valor.addEventListener("input", () => { if (!touched) first.amount.value = valor.value; });
    }
    receipts.append(list, button(context, "button-secondary", "Adicionar recebimento", () => addReceipt(today(), "")));
    form.append(section, receipts);

    const cancelada = ui.input("venda-cancelada", "date", data.cancelada_em || "", false);
    cancelada.max = today();
    if (sale) {
      const cancelSection = context.make("section", "form-section");
      ui.field(context, cancelSection, "Cancelada ou devolvida em (deixe vazio se estiver valendo)", cancelada);
      form.appendChild(cancelSection);
    }

    formEnd(context, form, "Salvar venda", async () => {
      const total = Number(valor.value);
      const discount = forma.value === "cartao" ? Number(descontos.value || 0) : 0;
      const recebimentos = [...list.children].map((row) => {
        const [when, amount] = row.querySelectorAll("input");
        return { data: when.value, valor: Number(amount.value) };
      }).sort((a, b) => a.data.localeCompare(b.data));
      if (discount >= total) throw new Error("Os descontos do cartão precisam ser menores que o valor da venda.");
      if (rules.cents(recebimentos.reduce((sum, item) => sum + item.valor, 0)) > total) throw new Error("O total recebido passa do valor da venda.");
      if (cancelada.value && cancelada.value < venda.value) throw new Error("O cancelamento não pode ser antes da venda.");
      await context.api.saveAmSale(data.id, {
        lead_id: lead.id, data_venda: venda.value, valor: total, forma: forma.value, descontos: discount, recebimentos, cancelada_em: cancelada.value || null,
      });
      context.closePanel();
      context.toast("Venda salva.", "success");
      await onSaved();
    });
    return form;
  }

  function metrics(context, items) {
    const grid = context.make("div", "metric-grid");
    items.forEach(([label, value]) => {
      const node = context.make("div", "metric");
      node.append(context.make("span", "", label), context.make("b", "", value));
      grid.appendChild(node);
    });
    return grid;
  }

  function performance(owner, rows, leads, sales, month) {
    const year = month.slice(0, 4);
    const valid = rows.filter((row) => !row.reason && !row.sale.cancelada_em && row.sale.data_venda.slice(0, 7) <= month);
    const inMonth = valid.filter((row) => rules.monthOf(row.sale.data_venda) === month);
    const inYear = valid.filter((row) => row.own && row.sale.data_venda.startsWith(year));
    if (owner.tipo === "parceiro") {
      const entered = leads.filter((lead) => lead.dono_id === owner.id && rules.monthOf(lead.data_entrada) === month && lead.etapa !== "Desqualificada").length;
      const next = rules.REGRAS.bonusAnualParceiro.find((item) => inYear.length < item.vendas);
      return [
        ["Vendas no mês", String(inMonth.length)],
        ["Leads no mês, sem desqualificados", entered + " de " + rules.leadGoal(owner, month)],
        ["Comissão da próxima venda", am.percent(rules.partnerRate(inMonth.length + 1))],
        ["Vendas no ano", inYear.length + (next ? " de " + next.vendas : "")],
      ];
    }
    const months = rules.activeMonths(owner.inicio, Number(year));
    const half = Number(month.slice(5)) <= 6 ? ["01", "06"] : ["07", "12"];
    const team = sales.filter((sale) => !sale.cancelada_em && sale.data_venda.slice(0, 7) >= year + "-" + half[0] && sale.data_venda.slice(0, 7) <= month).length;
    return [
      ["Vendas próprias no mês", inMonth.filter((row) => row.own).length + " de " + rules.REGRAS.metaMensalSdr],
      ["Vendas de leads repassados no mês", String(inMonth.filter((row) => !row.own).length)],
      ["Vendas próprias no ano", inYear.length + " de " + rules.sdrAnnualTargets(months).meta],
      ["Mentorias da A&M no semestre", team + " de " + rules.REGRAS.metaSemestre.vendas],
    ];
  }

  function paymentBlock(context, payment) {
    const block = context.make("div", "am-payment");
    const head = context.make("div", "am-payment-head");
    const title = context.make("b", "", "Pagar em " + day(payment.data));
    if (payment.data > today()) title.append(" ", context.make("span", "badge neutral", "Previsto"));
    head.append(title, context.make("b", "", am.money(payment.pagar)));
    const rows = payment.linhas.map((line) => ({ cells: [line.tipo, line.detalhe, line.base === undefined ? "" : am.money(line.base), line.pct === undefined ? "" : am.percent(line.pct), am.money(line.valor)] }));
    if (payment.saldoAnterior) rows.push({ cells: ["Compensação", "Saldo de pagamentos anteriores", "", "", am.money(payment.saldoAnterior)] });
    block.append(head, am.dataTable(context, ["Tipo", "Referência", "Base", "%", "Valor"], rows));
    if (payment.saldo) block.appendChild(context.make("p", "", "Fica para compensar nos próximos pagamentos: " + am.money(-payment.saldo) + "."));
    return block;
  }

  async function render(context) {
    const ui = window.CorexSdr;
    if (!am.isAdmin(context)) {
      context.clear(context.workspace);
      context.workspace.appendChild(context.make("div", "empty-state", "Tela liberada só para o administrador."));
      return;
    }
    const readers = [() => context.api.listAmLeads(), () => context.api.listAmOwners(), () => context.api.listAmSales()];
    const loaded = await am.load(context, readers);
    if (!loaded) return;
    let [leads, owners, sales] = loaded;

    const toolbar = context.make("div", "screen-toolbar");
    const copy = context.make("div", "screen-toolbar-copy");
    copy.append(context.make("h2", "", "Boletim de medição"), context.make("p", "", "Desempenho e valor a pagar de cada SDR e parceiro no mês."));
    const actions = context.make("div", "screen-toolbar-actions");
    const lastYear = Math.max(Number(today().slice(0, 4)), rules.REGRAS.primeiroAno) + 1;
    const options = [];
    for (let year = rules.REGRAS.primeiroAno; year <= lastYear; year += 1) MESES.forEach((name, index) => { const value = year + "-" + String(index + 1).padStart(2, "0"); options.push({ value, label: monthLabel(value) }); });
    const current = today().slice(0, 7);
    const monthSelect = ui.select("boletim-mes", options, options.some((item) => item.value === current) ? current : options[0].value);
    monthSelect.setAttribute("aria-label", "Mês do boletim");
    actions.append(monthSelect, button(context, "button-primary", "Cadastrar SDR ou parceiro", () => context.openPanel("Cadastrar SDR ou parceiro", donoForm(context, null, reload))));
    toolbar.append(copy, actions);
    const host = context.make("div", "am-stack");
    context.workspace.append(toolbar, host);

    async function reload() {
      try {
        [leads, owners, sales] = await Promise.all(readers.map((reader) => reader()));
        draw();
      } catch (error) {
        context.toast(error.message, "error");
      }
    }
    const openSale = (lead, sale) => context.openPanel("Venda: " + lead.nome, saleForm(context, lead, sale, reload));
    const openLead = (lead) => context.openPanel(lead.nome, am.leadForm(context, lead, owners, reload));

    function draw() {
      context.clear(host);
      const month = monthSelect.value;
      const measured = am.activeOwners(owners).map((owner) => ({ owner, ...rules.measure(owner, leads, sales, Number(month.slice(0, 4))) }));
      const cards = measured.map((item) => ({ ...item, payments: item.payments.filter((payment) => rules.monthOf(payment.data) === month) }))
        .filter((item) => item.payments.length || item.owner.fim.slice(0, 7) >= month);
      const totalOf = (payments) => rules.cents(payments.reduce((sum, payment) => sum + payment.pagar, 0));

      host.appendChild(metrics(context, [
        ["Total a pagar no mês", am.money(totalOf(cards.flatMap((item) => item.payments)))],
        ["Fechamento das comissões", day(rules.closingOf(month))],
        ["Mentorias vendidas no mês", String(sales.filter((sale) => !sale.cancelada_em && rules.monthOf(sale.data_venda) === month).length)],
      ]));

      const pending = [];
      leads.forEach((lead) => {
        const owner = owners.find((item) => item.id === lead.dono_id);
        if (lead.etapa === "Fechado" && !sales.some((sale) => sale.lead_id === lead.id)) pending.push([lead, owner, "Fechado sem venda registrada", "Registrar venda", () => openSale(lead, null)]);
        if (owner && owner.tipo === "sdr" && !lead.captacao) pending.push([lead, owner, "Falta marcar quem captou", "Abrir lead", () => openLead(lead)]);
        else if (owner && owner.tipo === "sdr" && lead.captacao === "repassado" && !lead.reuniao_agendada_em && sales.some((sale) => sale.lead_id === lead.id)) pending.push([lead, owner, "Falta a data em que a reunião foi marcada", "Abrir lead", () => openLead(lead)]);
      });
      if (pending.length) {
        const card = context.make("section", "surface-card");
        card.append(context.make("h3", "", "Pendências que afetam o pagamento"), am.dataTable(context, ["Lead", "Dono", "Pendência", ""], pending.map(([lead, owner, text, label, action]) => ({ cells: [lead.nome, owner ? owner.nome : "Sem dono", text, button(context, "button-secondary", label, action)] }))));
        host.appendChild(card);
      }

      const prospects = owners.filter(am.isProspect);
      if (!cards.length) host.appendChild(context.make("div", "empty-state", owners.length ? "Ninguém com contrato ou pagamento neste mês." : "Cadastre o SDR ou o parceiro para abrir a medição."));
      cards.forEach(({ owner, rows, payments }) => {
        const card = context.make("section", "surface-card am-person");
        const head = context.make("div", "am-person-head");
        const name = context.make("div");
        const title = context.make("h3", "", owner.nome + " ");
        title.appendChild(context.make("span", "badge neutral", owner.tipo === "sdr" ? "SDR" : "Parceiro"));
        name.append(title, context.make("p", "", "Contrato de " + day(owner.inicio) + " a " + day(owner.fim)));
        const contact = [owner.telefone, owner.local].filter(Boolean).join(" · ");
        if (contact) name.appendChild(context.make("p", "", contact));
        const total = context.make("div", "am-total");
        total.append(context.make("span", "", "A pagar no mês"), context.make("b", "", am.money(totalOf(payments))));
        head.append(name, total, button(context, "button-secondary", "Editar cadastro", () => context.openPanel(owner.nome, donoForm(context, owner, reload))));
        card.append(head, metrics(context, performance(owner, rows, leads, sales, month)));
        payments.forEach((payment) => card.appendChild(paymentBlock(context, payment)));
        if (!payments.length) card.appendChild(context.make("p", "", "Nada a pagar neste mês."));
        host.appendChild(card);
      });

      if (prospects.length) {
        const card = context.make("section", "surface-card");
        card.append(context.make("h3", "", "Prospectos de parceria"), context.make("p", "", "Ainda sem contrato assinado. Não recebem leads nem entram no pagamento."));
        card.appendChild(am.dataTable(context, ["Nome", "Telefone", "Local", ""], prospects.map((owner) => ({
          cells: [owner.nome, owner.telefone || "", owner.local || "", button(context, "button-secondary", "Editar cadastro", () => context.openPanel(owner.nome, donoForm(context, owner, reload)))],
        }))));
        host.appendChild(card);
      }

      const rowBySale = new Map(measured.flatMap((item) => item.rows.map((row) => [row.sale.id, { ...row, owner: item.owner }])));
      const saleCard = context.make("section", "surface-card");
      saleCard.append(context.make("h3", "", "Vendas registradas"), context.make("p", "", "Clique na venda para lançar parcelas recebidas ou o cancelamento."));
      const saleRows = [...sales].reverse().map((sale) => {
        const lead = leads.find((item) => item.id === sale.lead_id);
        if (!lead) return null;
        const row = rowBySale.get(sale.id);
        const received = (sale.recebimentos || []).reduce((sum, item) => sum + Number(item.valor), 0);
        const status = sale.cancelada_em ? "Cancelada em " + day(sale.cancelada_em) : !row ? "Sem dono, sem comissão" : row.reason ? "Sem comissão: " + row.reason : "Comissão de " + am.percent(row.pct);
        return { cells: [day(sale.data_venda), lead.nome, row ? row.owner.nome : "Sem dono", am.money(Number(sale.valor)), am.money(received), status], open: () => openSale(lead, sale) };
      }).filter(Boolean);
      saleCard.appendChild(saleRows.length ? am.dataTable(context, ["Data", "Cliente", "Dono", "Valor", "Recebido", "Comissão"], saleRows) : context.make("div", "empty-state", "Nenhuma venda registrada."));
      host.appendChild(saleCard);
    }
    monthSelect.addEventListener("change", draw);
    draw();
  }

  window.CorexScreens.amBoletim = { render, saleForm, metrics, monthLabel, day, today };
})();
