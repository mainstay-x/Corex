(function () {
  "use strict";
  window.CorexScreens = window.CorexScreens || {};

  // Briefing sem listas de leads: só os contadores, que abrem a tela Leads já filtrada, e as metas.
  function counter(context, kind, text, filter) {
    const button = context.make("button", "badge " + kind + " briefing-counter", text);
    button.type = "button";
    button.addEventListener("click", () => context.navigate("leads", filter));
    return button;
  }

  async function render(context) {
    const ui = window.CorexSdr; context.clear(context.workspace); context.workspace.appendChild(context.make("div", "loading-state", "Preparando o briefing..."));
    try {
      const [leads, goalRows] = await Promise.all([ui.store.getLeads(context.api, true), window.CorexScreens.goals.getRows(context.api)]);
      const now = new Date(); const briefingDay = ui.operationalDay(now);
      const activeStages = new Set(["novo", "contato_iniciado", "qualificado", "aula_gratuita", "oferta_apresentada", "passagem_closer", "link_enviado", "pagamento_pendente"]);
      const next = (lead) => lead.open_followups.slice().sort((a, b) => new Date(a.due_at) - new Date(b.due_at))[0];
      const inboundLate = leads.filter((lead) => lead.source === "inbound" && !lead.has_outbound_interaction && lead.open_followups.some((item) => item.type === "inbound_novo" && new Date(item.due_at) < now)).length;
      const overdue = leads.filter((lead) => { const item = next(lead); return item && new Date(item.due_at) < now; }).length;
      const today = leads.filter((lead) => { const item = next(lead); return item && ui.isSameSaoPauloDay(item.due_at, briefingDay); }).length;
      const noNextStep = leads.filter((lead) => activeStages.has(lead.stage) && !lead.open_followups.length).length;
      context.clear(context.workspace);
      const toolbar = context.make("div", "screen-toolbar"); const copy = context.make("div", "screen-toolbar-copy"); copy.append(context.make("h2", "", "Briefing do SDR"), context.make("p", "", "Calculado agora, com início operacional às 7h de Brasília. Os leads ficam na tela Leads.")); const refresh = context.make("button", "button button-secondary", "Atualizar"); refresh.type = "button"; refresh.addEventListener("click", () => render(context)); toolbar.append(copy, refresh);
      const alerts = context.make("div", "watcher-strip");
      alerts.append(
        counter(context, "warning", "V01 · " + inboundLate + " inbound atrasados", "fonte:inbound,retorno:vencido"),
        counter(context, "warning", "V02 · " + overdue + " com retorno vencido", "retorno:vencido"),
        counter(context, "neutral", today + " com retorno hoje", "retorno:hoje"),
        counter(context, "neutral", "V03 · " + noNextStep + " sem próximo passo", "retorno:sem"),
      );
      const goals = context.make("section", "surface-card briefing-block wide-block"); goals.appendChild(context.make("h3", "", "Metas")); if (!goalRows.length) goals.appendChild(context.make("p", "", "Nada pendente")); goalRows.forEach((item) => { const row = context.make("div", "briefing-row static-row"); row.append(context.make("b", "", item.klass.name), context.make("span", "", "Hoje " + item.daily + " · semana " + item.weekly + " · pagos " + item.paid + "/" + item.studentsNeeded)); goals.appendChild(row); });
      context.workspace.append(toolbar, alerts, goals);
    } catch (error) { context.clear(context.workspace); context.workspace.appendChild(context.make("div", "empty-state", error.message)); }
  }
  window.CorexScreens.briefing = Object.freeze({ render });
})();
