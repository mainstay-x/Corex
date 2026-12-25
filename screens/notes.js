(function () {
  "use strict";

  window.CorexScreens = window.CorexScreens || {};

  function fold(value) {
    return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  }

  function editor(context, note, onSaved) {
    const ui = window.CorexSdr;
    const form = context.make("form", "panel-form");
    const section = context.make("section", "form-section");
    const title = ui.input("note-title", "text", note.title, true);
    title.maxLength = 200;
    const topic = ui.input("note-topic", "text", note.topic || "", false);
    topic.maxLength = 80;
    const body = document.createElement("textarea");
    body.id = "note-body";
    body.rows = 14;
    body.required = true;
    body.maxLength = 20000;
    body.value = note.body;
    ui.field(context, section, "Título", title);
    ui.field(context, section, "Tema", topic);
    ui.field(context, section, "Texto", body);
    const save = context.make("button", "button button-primary", "Salvar");
    save.type = "submit";
    form.append(section, save);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      save.disabled = true;
      try {
        await context.api.updateNote(note.id, { title: title.value.trim(), topic: topic.value.trim() || null, body: body.value.trim() });
        context.closePanel();
        await onSaved();
      } catch (error) {
        save.disabled = false;
        context.toast(error.message, "error");
      }
    });
    return form;
  }

  function actionButton(context, label, handler) {
    const button = context.make("button", "table-action", label);
    button.type = "button";
    button.addEventListener("click", () => handler(button));
    return button;
  }

  function noteCard(context, note, reload) {
    const ui = window.CorexSdr;
    const card = context.make("article", "surface-card note-card");
    const head = context.make("div", "note-meta");
    if (note.topic) head.appendChild(context.make("span", "badge", note.topic));
    head.appendChild(context.make("span", "note-date", ui.formatDate(note.updated_at, true)));
    card.append(head, context.make("h3", "", note.title), context.make("p", "note-body", note.body));

    if (note.transcript) {
      const details = context.make("details", "note-transcript");
      details.append(context.make("summary", "", note.audio_path ? "Transcrição" : "Mensagem original"), context.make("p", "note-body", note.transcript));
      card.appendChild(details);
    }

    const actions = context.make("div", "note-actions");
    if (note.audio_path) {
      actions.appendChild(actionButton(context, "Ouvir", async (button) => {
        button.disabled = true;
        try {
          const audio = document.createElement("audio");
          audio.controls = true;
          audio.autoplay = true;
          audio.src = await context.api.getNoteAudioUrl(note.audio_path);
          button.replaceWith(audio);
        } catch (error) {
          button.disabled = false;
          context.toast(error.message, "error");
        }
      }));
    }
    if (note.lead) actions.appendChild(actionButton(context, "Lead: " + note.lead.name, () => context.navigate("lead", note.lead.id)));
    if (note.board) actions.appendChild(actionButton(context, "Mapa: " + note.board.name, () => context.navigate("boards", "mapa:" + note.board.id)));
    actions.appendChild(actionButton(context, "Editar", () => context.openPanel("Editar nota", editor(context, note, reload))));
    actions.appendChild(actionButton(context, "Excluir", async (button) => {
      if (!window.confirm("Excluir a nota \"" + note.title + "\"? Esta ação não pode ser desfeita.")) return;
      button.disabled = true;
      try {
        await context.api.deleteNote(note);
        await reload();
      } catch (error) {
        button.disabled = false;
        context.toast(error.message, "error");
      }
    }));
    card.appendChild(actions);
    return card;
  }

  async function render(context) {
    context.clear(context.workspace);
    context.workspace.appendChild(context.make("div", "loading-state", "Carregando notas..."));
    try {
      const notes = await context.api.listNotes();
      context.clear(context.workspace);

      const intro = context.make("div", "screen-toolbar-copy");
      intro.append(context.make("h2", "", "Notas"), context.make("p", "", "Criadas pelo WhatsApp, por texto ou áudio."));

      const bar = context.make("div", "surface-card note-filter");
      const search = document.createElement("input");
      search.type = "search";
      search.placeholder = "Buscar nas notas";
      search.setAttribute("aria-label", "Buscar nas notas");
      const topic = document.createElement("select");
      topic.setAttribute("aria-label", "Tema");
      const topics = [...new Set(notes.map((note) => note.topic).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
      [["", "Todos os temas"], ...topics.map((item) => [item, item])].forEach(([value, label]) => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = label;
        topic.appendChild(option);
      });
      bar.append(search, topic);

      const list = context.make("div", "note-list");
      const draw = () => {
        context.clear(list);
        const term = fold(search.value.trim());
        const shown = notes.filter((note) => (!topic.value || note.topic === topic.value)
          && (!term || fold([note.title, note.body, note.topic, note.transcript].join(" ")).includes(term)));
        shown.forEach((note) => list.appendChild(noteCard(context, note, () => render(context))));
        if (!shown.length) list.appendChild(context.make("div", "empty-state", notes.length ? "Nenhuma nota encontrada" : "Nenhuma nota ainda"));
      };
      search.addEventListener("input", draw);
      topic.addEventListener("change", draw);
      draw();

      context.workspace.append(intro, bar, list);
    } catch (error) {
      context.clear(context.workspace);
      context.workspace.appendChild(context.make("div", "empty-state", error.message));
    }
  }

  window.CorexScreens.notes = Object.freeze({ render });
})();
