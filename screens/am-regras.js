(function () {
  "use strict";

  // Regras dos contratos de 2027 da mentoria. Datas são textos AAAA-MM-DD.
  const REGRAS = Object.freeze({
    faixasParceiro: [{ ate: 3, pct: 0.04 }, { ate: 5, pct: 0.03 }, { ate: 10, pct: 0.02 }, { ate: Infinity, pct: 0.015 }],
    bonusMensalGrupo: 5,
    bonusMensalPorVenda: 100,
    bonusAnualParceiro: [{ vendas: 50, valor: 3500 }, { vendas: 100, valor: 8000 }],
    metaLeadsParceiro: 40,
    pctSdrProprio: 0.05,
    pctSdrRepassado: 0.02,
    metaMensalSdr: 4,
    bonusAnualSdr: 8000,
    metaSemestre: { vendas: 30, valor: 2900 },
    metaAno: { vendas: 60, valor: 3500 },
    protecaoDias: 90,
    ticket: 18000,
    primeiroAno: 2027,
  });

  const pad = (n) => String(n).padStart(2, "0");
  const iso = (year, month, day) => year + "-" + pad(month) + "-" + pad(day);
  const utc = (date) => new Date(date + "T00:00:00Z");
  const addDays = (date, days) => new Date(utc(date).getTime() + days * 86400000).toISOString().slice(0, 10);
  const daysIn = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();
  const monthOf = (date) => date.slice(0, 7);
  const nextMonth = (month) => { const [y, m] = month.split("-").map(Number); return m === 12 ? y + 1 + "-01" : y + "-" + pad(m + 1); };
  const cents = (value) => Math.round((value + Number.EPSILON) * 100) / 100;

  const holidayCache = new Map();
  function holidays(year) {
    if (holidayCache.has(year)) return holidayCache.get(year);
    const a = year % 19, b = Math.floor(year / 100), c = year % 100;
    const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const easter = iso(year, Math.floor((h + l - 7 * m + 114) / 31), ((h + l - 7 * m + 114) % 31) + 1);
    const set = new Set(["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "12-25"].map((day) => year + "-" + day));
    [-48, -47, -2, 60].forEach((days) => set.add(addDays(easter, days)));
    holidayCache.set(year, set);
    return set;
  }

  function businessDayUntil(date) {
    let current = date;
    while ([0, 6].includes(utc(current).getUTCDay()) || holidays(Number(current.slice(0, 4))).has(current)) current = addDays(current, -1);
    return current;
  }

  function closingOf(month) {
    const [y, m] = month.split("-").map(Number);
    return businessDayUntil(iso(y, m, daysIn(y, m)));
  }

  // Valor recebido no dia do fechamento, ou depois, entra no fechamento do mês seguinte.
  function closingFor(date) {
    const closing = closingOf(monthOf(date));
    return date < closing ? closing : closingOf(nextMonth(monthOf(date)));
  }

  const monthlyBonusDate = (month) => businessDayUntil(nextMonth(month) + "-15");
  const annualBonusDate = (year) => closingOf(year + "-12");
  const partnerRate = (position) => REGRAS.faixasParceiro.find((tier) => position <= tier.ate).pct;

  function monthlyBonus(factors) {
    const size = REGRAS.bonusMensalGrupo;
    return cents(factors.slice(0, Math.floor(factors.length / size) * size).reduce((sum, factor) => sum + REGRAS.bonusMensalPorVenda * factor, 0));
  }

  const partnerAnnualBonus = (count) => REGRAS.bonusAnualParceiro.reduce((sum, item) => sum + (count >= item.vendas ? item.valor : 0), 0);

  function sdrAnnualTargets(months) {
    return { meta: 4 * months, minimo: Math.ceil(2.5 * months), acimaDe: 5 * months, valor: cents((REGRAS.bonusAnualSdr * months) / 12) };
  }

  function sdrAnnualBonus(count, months) {
    if (months <= 0) return 0;
    const target = sdrAnnualTargets(months);
    if (count < target.minimo) return 0;
    return cents(target.valor * (count < target.meta ? 0.5 : count > target.acimaDe ? 1.2 : 1));
  }

  // O mês de início conta inteiro se o contrato for assinado até o dia 15.
  function activeMonths(start, year) {
    const [y, m, d] = start.split("-").map(Number);
    if (y < year) return 12;
    if (y > year) return 0;
    return 12 - m + (d <= 15 ? 1 : 0);
  }

  function protectedUntil(lead, owner) {
    if (!owner) return null;
    const base = owner.tipo === "sdr" && lead.captacao === "repassado" ? lead.reuniao_agendada_em : lead.data_entrada;
    return base ? addDays(base, REGRAS.protecaoDias) : null;
  }

  const factorOf = (sale) => (sale.forma === "cartao" ? Math.max(0, 1 - Number(sale.descontos || 0) / Number(sale.valor)) : 1);

  function salesOf(owner, leads, sales) {
    const byId = new Map(leads.map((lead) => [lead.id, lead]));
    const rows = sales.map((sale) => ({ sale, lead: byId.get(sale.lead_id) })).filter((row) => row.lead && row.lead.dono_id === owner.id)
      .sort((a, b) => a.sale.data_venda.localeCompare(b.sale.data_venda) || String(a.sale.created_at).localeCompare(String(b.sale.created_at)));
    const positions = new Map();
    return rows.map(({ sale, lead }) => {
      const limit = protectedUntil(lead, owner);
      let reason = "";
      if (sale.data_venda < owner.inicio) reason = "Venda anterior ao contrato";
      else if (limit && sale.data_venda > limit) reason = "Fora dos 90 dias de proteção";
      else if (owner.tipo === "sdr" && !lead.captacao) reason = "Falta marcar quem captou o lead";
      const row = { sale, lead, factor: factorOf(sale), reason, own: owner.tipo === "parceiro" || lead.captacao === "proprio", pct: 0 };
      if (reason) return row;
      if (owner.tipo === "parceiro") {
        const position = (positions.get(monthOf(sale.data_venda)) || 0) + 1;
        positions.set(monthOf(sale.data_venda), position);
        row.pct = partnerRate(position);
      } else row.pct = row.own ? REGRAS.pctSdrProprio : REGRAS.pctSdrRepassado;
      return row;
    });
  }

  const validAt = (sale, date) => !sale.cancelada_em || sale.cancelada_em > date;

  // Bônus na data de pagamento e, se vendas caírem depois, a diferença no fechamento seguinte.
  function bonusLines(rows, payDate, tipo, detalhe, calculate) {
    const at = (date) => calculate(rows.filter((row) => validAt(row.sale, date)));
    let current = at(addDays(payDate, -1));
    if (!current) return [];
    const lines = [{ data: payDate, tipo, detalhe, valor: current }];
    [...new Set(rows.map((row) => row.sale.cancelada_em).filter((date) => date && date >= payDate))].sort().forEach((date) => {
      const next = Math.min(current, at(date));
      if (next < current) lines.push({ data: closingFor(date), tipo: "Compensação", detalhe: tipo + ": venda cancelada", valor: cents(next - current) });
      current = next;
    });
    return lines;
  }

  // Bônus de meta mensal do SDR no semestre, pelo total de mentorias do período anterior.
  function semesterBonus(allSales, year, half) {
    const previousYear = half === 1 ? year - 1 : year;
    if (previousYear < REGRAS.primeiroAno) return 0;
    const count = (from, to) => allSales.filter((sale) => sale.data_venda >= from && sale.data_venda <= to && validAt(sale, to)).length;
    const [from, to] = half === 1 ? [previousYear + "-07-01", previousYear + "-12-31"] : [year + "-01-01", year + "-06-30"];
    if (half === 1 && count(previousYear + "-01-01", to) >= REGRAS.metaAno.vendas) return REGRAS.metaAno.valor;
    return count(from, to) >= REGRAS.metaSemestre.vendas ? REGRAS.metaSemestre.valor : 0;
  }

  function semesterLines(owner, allSales, untilYear) {
    const lines = [];
    for (let year = REGRAS.primeiroAno; year <= untilYear; year += 1) {
      [1, 2].forEach((half) => {
        const monthly = semesterBonus(allSales, year, half);
        if (!monthly) return;
        const last = half * 6;
        let total = 0;
        for (let month = last - 5; month <= last; month += 1) {
          const days = daysIn(year, month);
          const first = iso(year, month, 1), end = iso(year, month, days);
          const from = owner.inicio > first ? owner.inicio : first, to = owner.fim < end ? owner.fim : end;
          const worked = from > to ? 0 : (utc(to) - utc(from)) / 86400000 + 1;
          const value = cents((monthly * worked) / days);
          total = cents(total + value);
          if (value && owner.bonus_meta_forma !== "semestral") lines.push({ data: closingOf(year + "-" + pad(month)), tipo: "Bônus de meta mensal", detalhe: pad(month) + "/" + year, valor: value });
        }
        if (total && owner.bonus_meta_forma === "semestral") lines.push({ data: closingOf(year + "-" + pad(last)), tipo: "Bônus de meta mensal", detalhe: half + "º semestre de " + year, valor: total });
      });
    }
    return lines;
  }

  function measure(owner, leads, sales, untilYear) {
    const rows = salesOf(owner, leads, sales);
    const eligible = rows.filter((row) => !row.reason);
    const lines = [];
    eligible.forEach((row) => {
      const cancelled = row.sale.cancelada_em;
      (row.sale.recebimentos || []).forEach((receipt) => {
        const base = cents(Number(receipt.valor) * row.factor);
        const valor = cents(base * row.pct);
        const payDate = closingFor(receipt.data);
        const line = { data: payDate, tipo: "Comissão", detalhe: row.lead.nome, base, pct: row.pct, valor };
        if (cancelled && cancelled < payDate) return;
        lines.push(line);
        if (cancelled) lines.push({ ...line, data: closingFor(cancelled), tipo: "Compensação", detalhe: row.lead.nome + ": venda cancelada", valor: -valor });
      });
    });

    if (owner.tipo === "parceiro") {
      [...new Set(eligible.map((row) => monthOf(row.sale.data_venda)))].forEach((month) => {
        const [y, m] = month.split("-");
        lines.push(...bonusLines(eligible.filter((row) => monthOf(row.sale.data_venda) === month), monthlyBonusDate(month), "Bônus mensal", "Vendas de " + m + "/" + y, (list) => monthlyBonus(list.map((row) => row.factor))));
      });
    }
    [...new Set(eligible.map((row) => Number(row.sale.data_venda.slice(0, 4))))].forEach((year) => {
      const payDate = annualBonusDate(year);
      const left = owner.tipo === "sdr" && owner.fim < payDate;
      const counted = eligible.filter((row) => row.own && row.sale.data_venda.startsWith(String(year)) && row.sale.data_venda < payDate && (!left || row.sale.data_venda <= owner.fim));
      const months = activeMonths(owner.inicio, year);
      lines.push(...bonusLines(counted, payDate, "Bônus anual", "Vendas de " + year, (list) => {
        if (owner.tipo === "parceiro") return partnerAnnualBonus(list.length);
        if (left && list.length < sdrAnnualTargets(months).meta) return 0;
        return sdrAnnualBonus(list.length, months);
      }));
    });
    if (owner.tipo === "sdr") lines.push(...semesterLines(owner, sales, untilYear));

    const payments = [];
    let balance = 0;
    [...new Set(lines.map((line) => line.data))].sort().forEach((date) => {
      const items = lines.filter((line) => line.data === date);
      const sum = cents(items.reduce((total, line) => total + line.valor, 0));
      const net = cents(sum + balance);
      payments.push({ data: date, linhas: items, saldoAnterior: balance, pagar: Math.max(0, net), saldo: Math.min(0, net) });
      balance = Math.min(0, net);
    });
    return { rows, payments };
  }

  function leadGoal(owner, month) {
    if (monthOf(owner.inicio) !== month) return REGRAS.metaLeadsParceiro;
    const [y, m, d] = owner.inicio.split("-").map(Number);
    return Math.ceil((REGRAS.metaLeadsParceiro * (daysIn(y, m) - d + 1)) / daysIn(y, m));
  }

  window.CorexAmRegras = Object.freeze({
    REGRAS, cents, addDays, monthOf, closingOf, closingFor, monthlyBonusDate, annualBonusDate, partnerRate, monthlyBonus, partnerAnnualBonus,
    sdrAnnualTargets, sdrAnnualBonus, activeMonths, protectedUntil, semesterBonus, measure, leadGoal,
  });
})();
