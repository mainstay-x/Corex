(function () {
  "use strict";
  window.CorexScreens = window.CorexScreens || {};
  const am = window.CorexScreens.amLeads;

  const HOUR = 3600000;
  const JANELA = 48 * HOUR;
  const ENCERRADAS = new Set(["Perdido", "Desqualificada"]);

  const quando = (time) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(time));

  function falta(time, now) {
    const diff = time - now;
    if (diff < 0) {
      const hours = Math.round(-diff / HOUR);
      return hours < 1 ? "agora há pouco" : hours < 24 ? "há " + hours + " h" : (Math.round(hours / 24) === 1 ? "há 1 dia" : "há " + Math.round(hours / 24) + " dias");
    }
    const hours = Math.round(diff / HOUR);
    return hours < 1 ? "em menos de 1 hora" : "em " + hours + " h";
  }

  const curto = (text, size) => {
    const value = String(text || "").trim().replace(/\s+/g, " ");
    return value.length > size ? value.slice(0, size - 1).trimEnd() + "…" : value;
  };

  // Sugestão de abordagem montada com a etapa e o que já foi registrado no lead.
  function sugestao(lead, tipo) {
    const partes = [];
    if (tipo === "call") {
      partes.push("Confirme a call por WhatsApp na véspera e de novo umas 2 horas antes, com dia, horário e link.");
    } else {
      const porEtapa = {
        Abordado: "Mande uma mensagem curta e pessoal, com uma pergunta só, para entender o momento do lead.",
        "Em conversa": "Avance a qualificação com uma pergunta por vez, sem questionário.",
        Qualificado: "Ofereça dois horários para a call e peça para escolher um.",
        "Call agendada": "Confirme a call com dia, horário e link.",
        "No-show": "Mande uma mensagem leve, sem cobrança, com dois novos horários para a call.",
        Fechado: "Faça um contato de acompanhamento e pergunte como está o começo na mentoria.",
        "Indicação": "Agradeça a indicação e peça o contato com um pouco de contexto sobre a pessoa.",
      };
      partes.push(porEtapa[lead.etapa] || "Retome a conversa de onde parou, com uma pergunta simples.");
    }
    if (["Em conversa", "Qualificado"].includes(lead.etapa)) {
      const faltam = [["capital", "capital"], ["experiencia", "experiência"], ["decisores", "quem decide"]].filter(([key]) => !String(lead[key] || "").trim()).map(([, label]) => label);
      if (faltam.length) partes.push("Ainda falta saber: " + faltam.join(", ") + ".");
    }
    if (lead.dor_nas_palavras_do_lead) partes.push("Use as palavras do próprio lead: \u201c" + curto(lead.dor_nas_palavras_do_lead, 140) + "\u201d.");
    else if (lead.maior_dificuldade) partes.push("Toque na maior dificuldade do lead: " + curto(lead.maior_dificuldade, 120) + ".");
    if (lead.objecoes) partes.push("Tenha uma resposta pronta para: " + curto(lead.objecoes, 120) + ".");
    return partes.join(" ");
  }

  // Cada lead gera até dois compromissos: o próximo passo com data e a call marcada.
  function compromissos(leads, now) {
    const lista = [];
    leads.forEach((lead) => {
      if (ENCERRADAS.has(lead.etapa)) return;
      if (lead.proximo_passo_em) lista.push({ lead, tipo: "passo", time: Date.parse(lead.proximo_passo_em), texto: lead.proximo_passo || "Próximo passo sem descrição" });
      if (lead.data_da_call && ["Qualificado", "Call agendada"].includes(lead.etapa)) lista.push({ lead, tipo: "call", time: Date.parse(lead.data_da_call), texto: "Call marcada" });
    });
    return lista.filter((item) => !Number.isNaN(item.time) && item.time <= now + JANELA).sort((a, b) => a.time - b.time);
  }

  async function render(context) {
    const ui = window.CorexSdr;
    const readers = [() => context.api.listAmLeads(), () => context.api.listAmOwners()];
    const loaded = await am.load(context, readers);
    if (!loaded) return;
    let [leads, owners] = loaded;

    const toolbar = context.make("div", "screen-toolbar");
    const copy = context.make("div", "screen-toolbar-copy");
    copy.append(context.make("h2", "", "Briefing do SDR"), context.make("p", "", "Leads com próximo passo ou call nas próximas 48 horas, com sugestão de abordagem."));
    toolbar.appendChild(copy);
    const filters = context.make("div", "filter-bar surface-card");
    const ownerFilter = ui.select("am-briefing-dono", am.ownerOptions(owners).concat({ value: "sem", label: "Sem dono" }), "", true);
    ownerFilter.firstChild.textContent = "Todos os donos";
    const count = context.make("span", "result-count");
    filters.append(ownerFilter, count);
    const host = context.make("div", "am-stack");
    context.workspace.append(toolbar, filters, host);

    async function reload() {
      try {
        [leads, owners] = await Promise.all(readers.map((reader) => reader()));
        draw();
      } catch (error) {
        context.toast(error.message, "error");
      }
    }
    const open = (lead) => context.openPanel(lead.nome, am.leadForm(context, lead, owners, reload));

    function item(entry, now) {
      const { lead } = entry;
      const node = context.make("article", "am-brief-item" + (entry.time < now ? " is-late" : ""));
      node.style.setProperty("--stage-color", am.corDaEtapa(lead.etapa));
      node.tabIndex = 0;
      const head = context.make("div", "am-brief-head");
      const title = context.make("b", "", lead.nome);
      const when = context.make("span", "am-brief-when", quando(entry.time) + " · " + falta(entry.time, now));
      head.append(title, when);
      const meta = context.make("div", "kanban-card-meta");
      meta.appendChild(context.make("span", "badge am-stage-badge", lead.etapa || "Sem etapa"));
      meta.appendChild(context.make("span", "badge " + (lead.dono_id ? "success" : "neutral"), am.ownerName(owners, lead.dono_id) || "Sem dono"));
      if (lead.telefone) meta.appendChild(context.make("span", "badge neutral", lead.telefone));
      const what = context.make("p", "am-brief-what", entry.tipo === "call" ? "Call marcada" : "Próximo passo: " + curto(entry.texto, 220));
      const tip = context.make("div", "am-brief-tip");
      tip.append(context.make("span", "am-brief-tip-label", "Sugestão de abordagem"), context.make("p", "", sugestao(lead, entry.tipo)));
      node.append(head, meta, what, tip);
      node.addEventListener("click", () => open(lead));
      node.addEventListener("keydown", (event) => { if (event.key === "Enter") open(lead); });
      return node;
    }

    function group(title, subtitle, list, now) {
      const card = context.make("section", "surface-card");
      card.append(context.make("h3", "", title + " (" + list.length + ")"), context.make("p", "", subtitle));
      const wrap = context.make("div", "am-brief-list");
      list.forEach((entry) => wrap.appendChild(item(entry, now)));
      card.appendChild(wrap);
      return card;
    }

    function draw() {
      context.clear(host);
      const now = Date.now();
      const shown = leads.filter((lead) => !ownerFilter.value || (ownerFilter.value === "sem" ? !lead.dono_id : lead.dono_id === ownerFilter.value));
      const lista = compromissos(shown, now);
      const atrasados = lista.filter((entry) => entry.time < now);
      const proximos = lista.filter((entry) => entry.time >= now);
      count.textContent = proximos.length + " nas próximas 48 horas" + (atrasados.length ? " · " + atrasados.length + " atrasado" + (atrasados.length === 1 ? "" : "s") : "");
      if (atrasados.length) host.appendChild(group("Atrasados", "A data do próximo passo já passou. Faça o contato ou marque uma nova data no lead.", atrasados, now));
      host.appendChild(proximos.length
        ? group("Próximas 48 horas", "Em ordem de horário. Clique no lead para abrir e atualizar.", proximos, now)
        : context.make("div", "empty-state", "Nenhum lead com próximo passo ou call nas próximas 48 horas."));
      const semData = shown.filter((lead) => !ENCERRADAS.has(lead.etapa) && lead.etapa !== "Fechado" && String(lead.proximo_passo || "").trim() && !lead.proximo_passo_em);
      if (semData.length) {
        const card = context.make("section", "surface-card");
        card.append(context.make("h3", "", "Próximo passo sem data (" + semData.length + ")"), context.make("p", "", "Esses leads só entram no briefing depois que o próximo passo ganhar uma data."));
        card.appendChild(am.dataTable(context, ["Lead", "Etapa", "Dono", "Próximo passo"], semData.map((lead) => ({
          cells: [lead.nome, lead.etapa || "Sem etapa", am.ownerName(owners, lead.dono_id) || "Sem dono", curto(lead.proximo_passo, 90)],
          open: () => open(lead),
        }))));
        host.appendChild(card);
      }
    }

    ownerFilter.addEventListener("input", draw);
    draw();
  }

  window.CorexScreens.amBriefing = { render, sugestao, compromissos };
})();
