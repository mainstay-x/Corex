(function () {
  "use strict";

  const stageLabels = {
    novo: "Novo",
    contato_iniciado: "Contato iniciado",
    qualificado: "Qualificado",
    aula_gratuita: "Aula gratuita",
    oferta_apresentada: "Oferta apresentada",
    passagem_closer: "Passagem ao Closer",
    link_enviado: "Link enviado",
    pagamento_pendente: "Pagamento pendente",
    pago: "Pago",
    perdido_adiado: "Perdido ou adiado",
    ex_aluno: "Ex-aluno",
  };
  const followupLabels = {
    inbound_novo: "Inbound novo",
    indicacao: "Indicação",
    pos_aula_gratuita: "Pós-aula gratuita",
    sem_resposta: "Ementa ou preço sem resposta",
    reativacao: "Reativação",
    embarcado: "Embarcado",
    passagem_closer: "Passagem ao Closer",
    reuniao: "Reunião",
    pagamento: "Pagamento",
    outro: "Outro",
  };
  const meetingStatusLabels = {
    agendada: "Agendada",
    realizada: "Realizada",
    remarcada: "Remarcada",
    cancelada: "Cancelada",
    nao_compareceu: "Não compareceu",
  };
  const sourceLabels = {
    linkedin: "LinkedIn",
    indicacao: "Indicação",
    aula_gratuita: "Aula gratuita",
    inbound: "Inbound",
    outro: "Outro",
  };

  const store = {
    catalog: null,
    leads: null,
    async getCatalog(api, force) {
      if (!this.catalog || force) this.catalog = await api.getSdrCatalog();
      return this.catalog;
    },
    async getLeads(api, force) {
      if (!this.leads || force) this.leads = await api.listLeads();
      return this.leads;
    },
    invalidateLeads() {
      this.leads = null;
    },
    invalidateCatalog() {
      this.catalog = null;
    },
  };

  function formatDate(value, withTime) {
    if (!value) return "Não definido";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "Não definido";
    return new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      dateStyle: "short",
      timeStyle: withTime ? "short" : undefined,
    }).format(date);
  }

  function formatDateOnly(value) {
    const parts = String(value || "").slice(0, 10).split("-");
    if (parts.length !== 3 || parts.some((part) => !/^\d+$/.test(part))) return "Não definido";
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  function localInputValue(value) {
    const date = value ? new Date(value) : new Date();
    const parts = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(date).reduce((out, part) => ((out[part.type] = part.value), out), {});
    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
  }

  function isSameSaoPauloDay(value, comparison) {
    const formatter = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });
    return formatter.format(new Date(value)) === formatter.format(comparison || new Date());
  }

  function operationalDay(value) {
    const date = new Date(value || Date.now());
    const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", hour: "2-digit", hour12: false }).format(date));
    return hour < 7 ? addDays(date, -1) : date;
  }

  function addDays(value, days) {
    const date = new Date(value || Date.now());
    date.setDate(date.getDate() + days);
    return date;
  }

  function addBusinessHour(value, holidays) {
    let date = new Date(value || Date.now());
    let minutes = 60;
    const holidaySet = new Set((holidays || []).map((item) => item.holiday_date));
    while (minutes > 0) {
      date = new Date(date.getTime() + 60000);
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Sao_Paulo", weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
      }).formatToParts(date).reduce((out, part) => ((out[part.type] = part.value), out), {});
      const useful = !["Sat", "Sun"].includes(parts.weekday) && !holidaySet.has(`${parts.year}-${parts.month}-${parts.day}`) && Number(parts.hour) >= 8 && Number(parts.hour) < 18;
      if (useful) minutes -= 1;
    }
    return date;
  }

  function suggestedFollowups(type, base, holidays) {
    const start = new Date(base || Date.now());
    if (type === "inbound_novo") return [addBusinessHour(start, holidays)];
    if (type === "indicacao") return [new Date(start.getTime() + 48 * 3600000)];
    if (type === "pos_aula_gratuita") return [new Date(start.getTime() + 24 * 3600000)];
    if (type === "sem_resposta") return [2, 4, 7, 14].map((days) => addDays(start, days));
    if (type === "reativacao") return [addDays(start, 90)];
    return [start];
  }

  function input(id, type, value, required) {
    const node = document.createElement("input");
    node.id = id;
    node.name = id;
    node.type = type || "text";
    node.required = Boolean(required);
    if (value !== undefined && value !== null) node.value = value;
    return node;
  }

  function select(id, options, value, includeEmpty) {
    const node = document.createElement("select");
    node.id = id;
    node.name = id;
    if (includeEmpty) {
      const empty = document.createElement("option");
      empty.value = "";
      empty.textContent = "Selecione";
      node.appendChild(empty);
    }
    options.forEach((item) => {
      const option = document.createElement("option");
      option.value = item.value;
      option.textContent = item.label;
      node.appendChild(option);
    });
    if (value !== undefined && value !== null) node.value = value;
    return node;
  }

  function field(context, parent, labelText, control) {
    const label = context.make("label", "", labelText);
    label.htmlFor = control.id;
    parent.append(label, control);
  }

  function courseName(catalog, id) {
    return (catalog.courses.find((item) => item.id === id) || {}).title || "Não definido";
  }

  function className(catalog, id) {
    return (catalog.classes.find((item) => item.id === id) || {}).name || "Não definida";
  }

  // Nas listas, a turma aparece com o curso: "2027.1.1 · Nome do curso".
  function classLabel(catalog, klass) {
    return klass.name + " · " + courseName(catalog, klass.course_id);
  }

  function blockEnterSubmit(form) {
    // Enter num campo não salva o formulário: só o botão Salvar salva.
    form.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && event.target.tagName === "INPUT") event.preventDefault();
    });
  }

  // Etapas em que o lead ainda está em atendimento: sempre precisa de um próximo retorno.
  const ACTIVE_STAGES = ["novo", "contato_iniciado", "qualificado", "aula_gratuita", "oferta_apresentada", "passagem_closer", "link_enviado", "pagamento_pendente"];
  const lossReasons = [
    { value: "valor", label: "Preço" },
    { value: "tempo_embarque", label: "Data ou embarque" },
    { value: "silencio", label: "Silêncio, não respondeu" },
    { value: "encaixe", label: "Curso não serve para ele" },
    { value: "pagamento", label: "Forma de pagamento" },
    { value: "confianca", label: "Confiança" },
    { value: "outro", label: "Outro" },
  ];

  // Falta próximo passo se o lead segue ativo e não sobra outro retorno aberto além do informado.
  function needsNextStep(lead, stage, closingId) {
    return ACTIVE_STAGES.includes(stage) && !(lead.open_followups || []).some((item) => item.id !== closingId);
  }

  // Formulário único para mudar etapa ou encerrar retorno.
  // options: stages (etapas oferecidas), stage (inicial), item e changes (retorno a encerrar), onSaved.
  function outcomeForm(context, lead, options) {
    const form = context.make("form", "panel-form");
    blockEnterSubmit(form);
    const section = context.make("section", "form-section");
    section.appendChild(context.make("h3", "", lead.name));
    const values = options.stages.includes(options.stage) ? options.stages : [options.stage].concat(options.stages);
    const stage = select("outcome-stage", values.map((value) => ({ value, label: stageLabels[value] || value })), options.stage);
    field(context, section, "Etapa", stage);

    const nextWrap = context.make("div");
    const due = input("outcome-due", "datetime-local", localInputValue(addDays(new Date(), 2)), false);
    const reason = input("outcome-reason", "text", "", false);
    reason.placeholder = "Ex.: confirmar se recebeu a ementa";
    field(context, nextWrap, "Próximo retorno, obrigatório", due);
    field(context, nextWrap, "O que fazer", reason);

    const lossWrap = context.make("div");
    const category = select("outcome-loss", lossReasons, "", true);
    const note = input("outcome-loss-note", "text", "", false);
    const resume = input("outcome-resume", "date", "", false);
    field(context, lossWrap, "Motivo da perda, obrigatório", category);
    field(context, lossWrap, "Observação, opcional", note);
    field(context, lossWrap, "Retomar em, opcional", resume);
    section.append(nextWrap, lossWrap);

    const sync = () => {
      const lost = stage.value === "perdido_adiado";
      const next = needsNextStep(lead, stage.value, options.item && options.item.id);
      nextWrap.hidden = !next;
      due.required = next;
      reason.required = next;
      lossWrap.hidden = !lost;
      category.required = lost;
    };
    stage.addEventListener("change", sync);
    sync();

    const actions = context.make("div", "form-actions");
    const cancel = context.make("button", "button button-secondary", "Cancelar");
    cancel.type = "button";
    cancel.addEventListener("click", context.closePanel);
    const save = context.make("button", "button button-primary", "Salvar");
    save.type = "submit";
    actions.append(cancel, save);
    form.append(section, actions);

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      if (due.required && !reason.value.trim()) { context.toast("Informe o que fazer no próximo retorno.", "error"); return; }
      save.disabled = true;
      const now = new Date().toISOString();
      try {
        if (stage.value === "perdido_adiado") {
          await context.api.addObjection({ lead_id: lead.id, category: category.value, text: "Motivo da perda" + (note.value.trim() ? ": " + note.value.trim() : "") });
          if (resume.value) await context.api.addFollowups([{ lead_id: lead.id, type: "reativacao", due_at: new Date(resume.value + "T09:00:00-03:00").toISOString(), reason: "Retomar contato" + (note.value.trim() ? ": " + note.value.trim() : "") }]);
          if (stage.value !== lead.stage) await context.api.updateLead(lead.id, { stage: stage.value });
          // Os retornos que restaram deixam de valer; avisos de turma continuam.
          for (const item of lead.open_followups || []) {
            if (item.class_id || (options.item && item.id === options.item.id)) continue;
            await context.api.updateFollowup(item.id, { status: "cancelado", done_at: now, ...(item.type === "reuniao" ? { meeting_status: "cancelada" } : {}) });
          }
        } else {
          if (due.required) await context.api.addFollowups([{ lead_id: lead.id, type: "outro", due_at: new Date(due.value).toISOString(), reason: reason.value.trim() }]);
          if (stage.value !== lead.stage) await context.api.updateLead(lead.id, { stage: stage.value });
        }
        if (options.item) await context.api.updateFollowup(options.item.id, options.changes);
        store.invalidateLeads();
        context.closePanel();
        context.toast("Lead atualizado.", "success");
        await options.onSaved();
      } catch (error) {
        save.disabled = false;
        context.toast(error.message, "error");
      }
    });
    return form;
  }

  // Encerra um retorno. Se for o último de um lead ativo, pede o próximo passo ou o motivo da perda.
  async function closeFollowup(context, lead, item, changes, onSaved) {
    if (needsNextStep(lead, lead.stage, item.id)) {
      context.openPanel("Qual é o próximo passo?", outcomeForm(context, lead, { stages: [lead.stage, "perdido_adiado"], stage: lead.stage, item, changes, onSaved }));
      return;
    }
    await context.api.updateFollowup(item.id, changes);
    store.invalidateLeads();
    context.closePanel();
    await onSaved();
  }

  function followupEditor(context, item, onSaved, lead) {
    const form = context.make("form", "panel-form");
    blockEnterSubmit(form);
    const section = context.make("section", "form-section");
    section.appendChild(context.make("h3", "", "Retorno"));
    const systemTypes = ["passagem_closer", "sem_resposta", "pagamento"];
    const locked = Boolean(item.class_id || item.sequence_step) || systemTypes.includes(item.type);
    const options = Object.entries(followupLabels)
      .filter(([value]) => value === item.type || !systemTypes.includes(value))
      .map(([value, label]) => ({ value, label }));
    const type = select("followup-edit-type", options, item.type);
    type.disabled = locked;
    const due = input("followup-edit-due", "datetime-local", localInputValue(item.due_at), true);
    const reason = input("followup-edit-reason", "text", item.reason || "", true);
    const meetingUrl = input("followup-edit-url", "url", item.meeting_url || "", false);
    const platform = select("followup-edit-platform", [
      { value: "", label: "Não informada" },
      { value: "google_meet", label: "Google Meet" },
      { value: "microsoft_teams", label: "Microsoft Teams" },
      { value: "zoom", label: "Zoom" },
      { value: "outra", label: "Outra" },
    ], item.meeting_platform || "");
    const syncMeeting = () => {
      meetingUrl.disabled = type.value !== "reuniao";
      platform.disabled = type.value !== "reuniao";
    };
    type.addEventListener("change", syncMeeting);
    syncMeeting();
    field(context, section, "Tipo", type);
    field(context, section, "Data", due);
    field(context, section, "Motivo", reason);
    field(context, section, "Link da reunião", meetingUrl);
    field(context, section, "Plataforma", platform);
    if (item.class_id) section.appendChild(context.make("p", "", "Aviso de turma: para parar, use Não avisar mais no interesse do lead."));

    const finish = async (changes) => {
      await context.api.updateFollowup(item.id, changes);
      store.invalidateLeads();
      context.closePanel();
      context.toast("Retorno salvo.", "success");
      await onSaved();
    };

    const actions = context.make("div", "form-actions");
    if (!item.class_id) {
      const remove = context.make("button", "button button-secondary", "Cancelar retorno");
      remove.type = "button";
      remove.addEventListener("click", async () => {
        if (!window.confirm("Cancelar este retorno?")) return;
        remove.disabled = true;
        try {
          const changes = { status: "cancelado", done_at: new Date().toISOString() };
          if (item.type === "reuniao") changes.meeting_status = "cancelada";
          if (lead) await closeFollowup(context, lead, item, changes, onSaved);
          else await finish(changes);
        } catch (error) {
          remove.disabled = false;
          context.toast(error.message, "error");
        }
      });
      actions.appendChild(remove);
    }
    const save = context.make("button", "button button-primary", "Salvar");
    save.type = "submit";
    actions.appendChild(save);
    form.append(section, actions);

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      const changes = { due_at: new Date(due.value).toISOString(), reason: reason.value.trim() };
      if (type.value !== item.type) changes.type = type.value;
      if (type.value === "reuniao") {
        changes.meeting_url = meetingUrl.value.trim() || null;
        changes.meeting_platform = platform.value || null;
        if (item.type !== "reuniao") changes.meeting_status = "agendada";
        else if (due.value !== localInputValue(item.due_at)) changes.meeting_status = "remarcada";
      } else if (item.type === "reuniao") {
        Object.assign(changes, { meeting_status: null, meeting_url: null, meeting_platform: null });
      }
      save.disabled = true;
      try {
        await finish(changes);
      } catch (error) {
        save.disabled = false;
        context.toast(error.message, "error");
      }
    });
    return form;
  }

  window.CorexSdr = Object.freeze({
    store,
    stageLabels,
    followupLabels,
    meetingStatusLabels,
    sourceLabels,
    formatDate,
    formatDateOnly,
    localInputValue,
    isSameSaoPauloDay,
    operationalDay,
    addDays,
    suggestedFollowups,
    input,
    select,
    field,
    courseName,
    className,
    classLabel,
    blockEnterSubmit,
    followupEditor,
    ACTIVE_STAGES,
    needsNextStep,
    outcomeForm,
    closeFollowup,
  });
})();
