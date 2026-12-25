(function () {
  "use strict";

  window.CorexScreens = window.CorexScreens || {};

  const KINDS = { purchase: "Nota de compra", labor: "Mão de obra", diary: "Diário" };
  const money = (value) => Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const one = (value) => (Array.isArray(value) ? value[0] : value);
  const amount = (value) => (value === null || value === undefined ? "" : ": " + money(value));

  function entryTotal(entry) {
    if (entry.kind === "purchase") return Number(one(entry.gmsync_purchases)?.total || 0);
    return (entry.gmsync_labor || []).reduce((sum, row) => sum + Number(row.amount || 0), 0);
  }

  function entryLines(entry) {
    const purchase = one(entry.gmsync_purchases);
    const lines = [];
    if (purchase?.supplier) lines.push("Fornecedor: " + purchase.supplier);
    [...(entry.gmsync_purchase_items || [])].sort((a, b) => a.position - b.position)
      .forEach((item) => lines.push("- " + item.description + amount(item.total)));
    if (purchase && purchase.total !== null) lines.push("Total: " + money(purchase.total));
    (entry.gmsync_labor || []).forEach((row) => lines.push("- " + [row.team_heard, row.description].filter(Boolean).join(", ") + amount(row.amount)));
    return lines.join("\n");
  }

  function actionButton(context, label, handler) {
    const button = context.make("button", "table-action", label);
    button.type = "button";
    button.addEventListener("click", () => handler(button));
    return button;
  }

  async function run(context, button, task) {
    button.disabled = true;
    try {
      await task();
      await render(context);
    } catch (error) {
      button.disabled = false;
      context.toast(error.message, "error");
    }
  }

  function entryCard(context, entry) {
    const ui = window.CorexSdr;
    const card = context.make("article", "surface-card note-card");
    const head = context.make("div", "note-meta");
    head.appendChild(context.make("span", "badge", KINDS[entry.kind] || entry.kind));
    head.appendChild(context.make("span", "note-date", ui.formatDate(entry.created_at, true)));
    const place = (entry.gmsync_projects?.name || "Sem obra") + (entry.unit_label ? ", unidade " + entry.unit_label : "");
    card.append(head, context.make("h3", "", place), context.make("p", "note-body", entry.summary || ""));
    const lines = entryLines(entry);
    if (lines) card.appendChild(context.make("p", "note-body", lines));
    const reasons = (entry.review_reasons || []).filter((reason) => reason !== "aguardando aprovação");
    if (reasons.length) card.appendChild(context.make("span", "badge warning", reasons.join("; ")));
    if (entry.text_content) {
      const details = context.make("details", "note-transcript");
      details.append(context.make("summary", "", "Mensagem original"), context.make("p", "note-body", entry.text_content));
      card.appendChild(details);
    }

    const actions = context.make("div", "note-actions");
    actions.appendChild(actionButton(context, "Aprovar", (button) => run(context, button, () => context.api.approveGmEntries([entry.id]))));
    actions.appendChild(actionButton(context, "Reprovar", (button) => {
      if (!window.confirm("Reprovar e excluir este lançamento? Esta ação não pode ser desfeita.")) return;
      run(context, button, () => context.api.rejectGmEntries([entry.id]));
    }));
    if (entry.arquivo) {
      const link = context.make("a", "table-action", "Ver arquivo");
      link.href = entry.arquivo;
      link.target = "_blank";
      link.rel = "noopener";
      actions.appendChild(link);
    }
    card.appendChild(actions);
    return card;
  }

  async function render(context) {
    context.clear(context.workspace);
    context.workspace.appendChild(context.make("div", "loading-state", "Carregando lançamentos..."));
    try {
      const entries = await context.api.listGmPending();
      context.clear(context.workspace);

      const intro = context.make("div", "screen-toolbar-copy");
      const total = entries.reduce((sum, entry) => sum + entryTotal(entry), 0);
      intro.append(context.make("h2", "", "Lançamentos pendentes"),
        context.make("p", "", entries.length ? entries.length + " para conferir, somando " + money(total) + "." : "Feitos pelo WhatsApp no GMSync."));
      context.workspace.appendChild(intro);

      if (entries.length) {
        const all = context.make("button", "button button-primary", "Aprovar tudo");
        all.type = "button";
        all.addEventListener("click", () => {
          if (!window.confirm("Aprovar os " + entries.length + " lançamentos pendentes?")) return;
          run(context, all, () => context.api.approveGmEntries(entries.map((entry) => entry.id)));
        });
        context.workspace.appendChild(all);
      }

      const list = context.make("div", "note-list gm-pending-list");
      entries.forEach((entry) => list.appendChild(entryCard(context, entry)));
      if (!entries.length) list.appendChild(context.make("div", "empty-state", "Nada pendente"));
      context.workspace.appendChild(list);
    } catch (error) {
      context.clear(context.workspace);
      context.workspace.appendChild(context.make("div", "empty-state", error.message));
    }
  }

  window.CorexScreens.gmEntries = Object.freeze({ render });
})();
