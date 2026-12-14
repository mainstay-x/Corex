(function (root) {
  "use strict";

  // OPML 2.0 ⇄ árvore de tópicos do mapa mental.
  // Lê text (ou title), _note, _status ("checked" e "unchecked") e complete="true".
  // Grava text, _note e _status. Cores, fontes e prioridades não existem no OPML.

  const MAX_NODES = 2000;
  const MAX_DEPTH = 100;
  const MAX_BYTES = 2 * 1024 * 1024;
  const TEXT_LIMIT = 300;
  const NOTE_LIMIT = 5000;

  function plain(value) {
    const text = String(value || "");
    if (!/[<&]/.test(text)) return text;
    // O texto de alguns programas vem com HTML (negrito, links): fica só o conteúdo.
    return new DOMParser().parseFromString(text, "text/html").body.textContent || "";
  }

  function parse(xml) {
    const source = String(xml || "");
    if (source.length > MAX_BYTES) return { roots: [], count: 0, title: "", error: "O arquivo passa de 2 MB." };
    if (/<!ENTITY/i.test(source)) return { roots: [], count: 0, title: "", error: "O arquivo usa entidades externas e não pode ser lido." };
    const doc = new DOMParser().parseFromString(source, "application/xml");
    if (doc.getElementsByTagName("parsererror").length) return { roots: [], count: 0, title: "", error: "O arquivo não é um XML válido." };
    const opml = doc.documentElement;
    if (!opml || opml.nodeName.toLowerCase() !== "opml") return { roots: [], count: 0, title: "", error: "O arquivo não é um OPML." };
    const body = Array.from(opml.children).find((node) => node.nodeName.toLowerCase() === "body");
    if (!body) return { roots: [], count: 0, title: "", error: "O OPML não tem o bloco body." };
    const head = Array.from(opml.children).find((node) => node.nodeName.toLowerCase() === "head");
    const titleNode = head ? Array.from(head.children).find((node) => node.nodeName.toLowerCase() === "title") : null;
    const title = titleNode ? plain(titleNode.textContent).replace(/\s+/g, " ").trim().slice(0, 120) : "";

    let count = 0;
    let error = null;
    const read = (element, depth) => {
      const out = [];
      for (const child of Array.from(element.children)) {
        if (child.nodeName.toLowerCase() !== "outline") continue;
        if (error) return out;
        if (depth > MAX_DEPTH) { error = "O OPML tem mais de " + MAX_DEPTH + " níveis."; return out; }
        if (++count > MAX_NODES) { error = "O OPML tem mais de " + MAX_NODES + " tópicos."; return out; }
        const raw = plain(child.getAttribute("text") || child.getAttribute("title") || "").replace(/\s+/g, " ").trim();
        const extra = plain(child.getAttribute("_note") || "").trim();
        let text = raw || "Sem título";
        let note = null;
        if (text.length > TEXT_LIMIT) { note = text; text = text.slice(0, TEXT_LIMIT); }
        if (extra) note = note ? note + "\n\n" + extra : extra;
        const state = (child.getAttribute("_status") || "").toLowerCase();
        const status = state === "checked" || child.getAttribute("complete") === "true" ? "done" : state === "unchecked" ? "todo" : null;
        out.push({ text, note: note ? note.slice(0, NOTE_LIMIT) : null, status, children: read(child, depth + 1) });
      }
      return out;
    };
    const roots = read(body, 1);
    if (error) return { roots: [], count: 0, title, error };
    if (!roots.length) return { roots: [], count: 0, title, error: "O OPML não tem nenhum tópico." };
    return { roots, count, title, error: null };
  }

  const clean = (value) => String(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "");

  function attr(value) {
    return clean(value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
      .replace(/\r\n|\r|\n/g, "&#10;").replace(/\t/g, "&#9;");
  }

  function serialize(title, tree) {
    const lines = [];
    const write = (node, depth) => {
      const pad = "  ".repeat(depth);
      let tag = pad + '<outline text="' + attr(node.text || "") + '"';
      if (node.note) tag += ' _note="' + attr(node.note) + '"';
      if (node.status === "done") tag += ' _status="checked"';
      else if (node.status === "todo") tag += ' _status="unchecked"';
      if (node.children && node.children.length) {
        lines.push(tag + ">");
        node.children.forEach((child) => write(child, depth + 1));
        lines.push(pad + "</outline>");
      } else lines.push(tag + " />");
    };
    (Array.isArray(tree) ? tree : [tree]).forEach((node) => write(node, 2));
    return '<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0">\n  <head>\n    <title>' + attr(title || "Mapa") + "</title>\n    <dateCreated>" + new Date().toUTCString() + "</dateCreated>\n  </head>\n  <body>\n" + lines.join("\n") + "\n  </body>\n</opml>\n";
  }

  function fileName(title) {
    const base = String(title || "mapa").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
    return (base || "mapa") + ".opml";
  }

  function download(title, tree) {
    const blob = new Blob([serialize(title, tree)], { type: "text/x-opml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName(title);
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // Abre o seletor de arquivo e devolve o texto lido (ou null se cancelar).
  function pickFile() {
    return new Promise((resolve, reject) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".opml,.xml,text/xml,application/xml,text/x-opml";
      input.addEventListener("change", () => {
        const file = input.files && input.files[0];
        if (!file) { resolve(null); return; }
        if (file.size > MAX_BYTES) { reject(new Error("O arquivo passa de 2 MB.")); return; }
        const reader = new FileReader();
        reader.onload = () => resolve({ text: String(reader.result || ""), name: file.name.replace(/\.[^.]+$/, "") });
        reader.onerror = () => reject(new Error("Não foi possível ler o arquivo."));
        reader.readAsText(file);
      });
      input.click();
    });
  }

  const api = Object.freeze({ parse, serialize, download, pickFile, fileName });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.CorexOpml = api;
})(typeof window !== "undefined" ? window : this);
