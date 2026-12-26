(function () {
  "use strict";
  window.CorexScreens = window.CorexScreens || {};
  const rules = window.CorexAmRegras;
  const am = window.CorexScreens.amLeads;
  const R = rules.REGRAS;

  const FIELDS = {
    parceiro: [
      ["vendas", "Vendas no mês", 5],
      ["ano", "Vendas no ano", 50],
      ["ticket", "Valor de cada venda (R$)", R.ticket],
      ["desconto", "Descontos do cartão (%), 0 se for Pix", 0],
    ],
    sdr: [
      ["proprias", "Vendas de leads captados pelo SDR no mês", 4],
      ["repassadas", "Vendas de leads repassados pela A&M no mês", 0],
      ["ano", "Vendas de leads captados pelo SDR no ano", 48],
      ["meses", "Meses de contrato no ano", 12],
      ["semestre", "Mentorias vendidas pela A&M no semestre, todos os canais", 30],
      ["total", "Mentorias vendidas pela A&M no ano, todos os canais", 0],
      ["ticket", "Valor de cada venda (R$)", R.ticket],
      ["desconto", "Descontos do cartão (%), 0 se for Pix", 0],
    ],
  };

  function calculatePartner(v) {
    const factor = 1 - v.desconto / 100;
    const base = rules.cents(v.ticket * factor);
    const rows = [];
    let commission = 0;
    let from = 1;
    R.faixasParceiro.forEach((tier) => {
      const count = Math.max(0, Math.min(v.vendas, tier.ate) - from + 1);
      const value = rules.cents(count * rules.cents(base * tier.pct));
      if (count) rows.push([from + "ª" + (count > 1 ? " a " + (from + count - 1) + "ª" : "") + " venda", count + " × " + am.money(base) + " × " + am.percent(tier.pct), value]);
      commission += value;
      from = tier.ate + 1;
    });
    const bonus = rules.monthlyBonus(Array(v.vendas).fill(factor));
    rows.push(["Bônus mensal", Math.floor(v.vendas / R.bonusMensalGrupo) + " grupo(s) de " + R.bonusMensalGrupo + " vendas", bonus]);
    return { rows, month: rules.cents(commission + bonus), extras: [["Bônus anual", v.ano + " vendas no ano, pago em dezembro", rules.partnerAnnualBonus(v.ano)]] };
  }

  function calculateSdr(v) {
    const base = rules.cents(v.ticket * (1 - v.desconto / 100));
    const line = (label, count, pct) => [label, count + " × " + am.money(base) + " × " + am.percent(pct), rules.cents(count * rules.cents(base * pct))];
    const rows = [line("Leads captados pelo SDR", v.proprias, R.pctSdrProprio), line("Leads repassados pela A&M", v.repassadas, R.pctSdrRepassado)];
    const goal = v.total >= R.metaAno.vendas ? R.metaAno.valor : v.semestre >= R.metaSemestre.vendas ? R.metaSemestre.valor : 0;
    return {
      rows,
      month: rules.cents(rows[0][2] + rows[1][2]),
      extras: [
        ["Bônus anual", v.ano + " vendas próprias em " + v.meses + " meses, pago em dezembro", rules.sdrAnnualBonus(v.ano, v.meses)],
        ["Bônus de meta mensal", "Por mês, durante o semestre seguinte", goal],
      ],
    };
  }

  function explanation(type) {
    if (type === "parceiro") {
      return {
        tables: [
          ["Comissão por venda", ["Ordem da venda no mês", "Comissão", "Em " + am.money(R.ticket)], [["1ª a 3ª", 1], ["4ª e 5ª", 4], ["6ª a 10ª", 6], ["11ª em diante", 11]].map(([label, position]) => [label, am.percent(rules.partnerRate(position)), am.money(R.ticket * rules.partnerRate(position))])],
          ["Bônus", ["Bônus", "Quando ganha", "Valor"], [["Mensal", "A cada 5 vendas no mês", am.money(500)]].concat(R.bonusAnualParceiro.map((item, index) => ["Anual", item.vendas + " vendas no ano", (index ? "mais " : "") + am.money(item.valor)]))],
        ],
        points: [
          "A venda nova não baixa a comissão das anteriores: cada venda guarda a porcentagem da sua posição no mês.",
          "O bônus mensal conta grupos completos de 5 vendas. O que sobra não passa para o mês seguinte. Em venda no cartão, os R$ 100 daquela venda caem na mesma proporção dos descontos.",
          "Os bônus anuais somam: com 100 vendas no ano, são " + am.money(rules.partnerAnnualBonus(100)) + ".",
          "A meta é de 40 leads pré-qualificados por mês. Ela não muda a comissão, é condição de permanência.",
          "O lead fica protegido por 90 dias, contados da entrada.",
        ],
      };
    }
    const target = rules.sdrAnnualTargets(12);
    return {
      tables: [
        ["Comissão por venda", ["Origem do lead", "Comissão", "Em " + am.money(R.ticket)], [["Captado pelo SDR", R.pctSdrProprio], ["Repassado pela A&M, incluindo anúncios", R.pctSdrRepassado]].map(([label, pct]) => [label, am.percent(pct), am.money(R.ticket * pct)])],
        ["Bônus anual, só com leads captados pelo SDR", ["Vendas no ano", "Bônus"], [["Até " + (target.minimo - 1), 0], [target.minimo + " a " + (target.meta - 1), target.minimo], [target.meta + " a " + target.acimaDe, target.meta], ["Acima de " + target.acimaDe, target.acimaDe + 1]].map(([label, count]) => [label, am.money(rules.sdrAnnualBonus(count, 12))])],
        ["Bônus de meta mensal, com todas as mentorias da A&M", ["Resultado", "Bônus"], [[R.metaSemestre.vendas + " mentorias no semestre", am.money(R.metaSemestre.valor) + " por mês no semestre seguinte"], [R.metaAno.vendas + " mentorias no ano", am.money(R.metaAno.valor) + " por mês no semestre seguinte"]]],
      ],
      points: [
        "A meta do SDR é de 4 vendas por mês, 48 no ano, só com leads captados pelo próprio SDR.",
        "Lead repassado pela A&M paga 2% e não conta para a meta nem para o bônus anual.",
        "Quem começa no meio do ano tem meta e bônus anual proporcionais. O mês de início conta inteiro se o contrato for assinado até o dia 15.",
        "Os dois valores do bônus de meta mensal não se somam. O SDR escolhe receber todo mês ou de uma vez no fim do semestre.",
        "O lead captado fica protegido por 90 dias, contados da entrada. No lead repassado, os 90 dias contam do dia em que a reunião foi marcada.",
      ],
    };
  }

  const COMMON = [
    "A venda conta quando o contrato está assinado e o primeiro pagamento foi feito.",
    "No Pix, a comissão é sobre o valor cheio. No cartão, sobre o que sobra depois de taxas, antecipação, impostos e custos.",
    "Se o cliente paga parcelado, a comissão sai conforme o dinheiro entra, com a mesma porcentagem.",
    "Valor recebido no dia do fechamento, ou depois, entra no pagamento do mês seguinte.",
    "Venda cancelada ou devolvida não gera comissão. O que já foi pago é descontado dos próximos pagamentos.",
  ];

  function render(context) {
    const ui = window.CorexSdr;
    const { day, today, monthLabel, metrics } = window.CorexScreens.amBoletim;
    let type = "parceiro";
    context.clear(context.workspace);
    const toolbar = context.make("div", "screen-toolbar");
    const copy = context.make("div", "screen-toolbar-copy");
    copy.append(context.make("h2", "", "Calculadora de pagamento"), context.make("p", "", "Simule os ganhos e veja a regra de cada pagamento."));
    toolbar.appendChild(copy);
    const tabs = context.make("div", "tab-bar");
    const host = context.make("div", "am-stack");
    const buttons = [["parceiro", "Parceiro"], ["sdr", "SDR"]].map(([id, label]) => {
      const node = context.make("button", "tab-button", label);
      node.type = "button";
      node.addEventListener("click", () => { type = id; draw(); });
      tabs.appendChild(node);
      return [id, node];
    });
    context.workspace.append(toolbar, tabs, host);

    function draw() {
      buttons.forEach(([id, node]) => { node.classList.toggle("active", id === type); node.setAttribute("aria-pressed", String(id === type)); });
      context.clear(host);
      const calc = context.make("section", "surface-card");
      const inputs = context.make("div", "am-calc-inputs");
      const controls = FIELDS[type].map(([key, label, value]) => {
        const node = ui.input("calc-" + key, "number", value, true);
        node.min = "0";
        node.step = key === "ticket" || key === "desconto" ? "0.01" : "1";
        if (key === "desconto") node.max = "99";
        if (key === "meses") node.max = "12";
        const wrap = context.make("div");
        ui.field(context, wrap, label, node);
        inputs.appendChild(wrap);
        return [key, node];
      });
      const result = context.make("div", "am-stack");
      calc.append(context.make("h3", "", "Simulação"), inputs, result);
      const update = () => {
        const values = Object.fromEntries(controls.map(([key, node]) => {
          const value = Math.min(Math.max(0, Number(node.value) || 0), node.max ? Number(node.max) : 1e7);
          return [key, node.step === "1" ? Math.min(1000, Math.floor(value)) : value];
        }));
        const output = type === "parceiro" ? calculatePartner(values) : calculateSdr(values);
        context.clear(result);
        result.append(
          metrics(context, [[type === "parceiro" ? "Ganho do mês" : "Comissão do mês", am.money(output.month)]].concat(output.extras.map(([label, , value]) => [label, am.money(value)]))),
          am.dataTable(context, ["Item", "Conta", "Valor"], output.rows.concat(output.extras).map(([label, detail, value]) => ({ cells: [label, detail, am.money(value)] }))),
        );
      };
      inputs.addEventListener("input", update);
      update();

      const info = explanation(type);
      const ruleCard = context.make("section", "surface-card am-stack");
      ruleCard.appendChild(context.make("h3", "", "Como funciona"));
      info.tables.forEach(([title, heads, rows]) => {
        const block = context.make("div");
        block.append(context.make("h4", "am-subtitle", title), am.dataTable(context, heads, rows.map((cells) => ({ cells }))));
        ruleCard.appendChild(block);
      });
      const list = context.make("ul", "am-points");
      info.points.concat(COMMON).forEach((text) => list.appendChild(context.make("li", "", text)));
      ruleCard.appendChild(list);

      const year = Math.max(R.primeiroAno, Number(today().slice(0, 4)));
      const dates = context.make("section", "surface-card");
      dates.appendChild(context.make("h3", "", "Datas de pagamento em " + year));
      const heads = type === "parceiro" ? ["Mês", "Comissão", "Bônus mensal das vendas do mês"] : ["Mês", "Comissão e bônus de meta mensal"];
      dates.appendChild(am.dataTable(context, heads, Array.from({ length: 12 }, (_, index) => {
        const month = year + "-" + String(index + 1).padStart(2, "0");
        const cells = [monthLabel(month), day(rules.closingOf(month))];
        if (type === "parceiro") cells.push(day(rules.monthlyBonusDate(month)));
        return { cells };
      })));
      dates.appendChild(context.make("p", "", "Bônus anual: " + day(rules.annualBonusDate(year)) + "."));
      host.append(calc, ruleCard, dates);
    }
    draw();
  }

  window.CorexScreens.amCalculadora = { render };
})();
