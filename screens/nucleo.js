(function () {
  const appView = document.getElementById("app-view");
  const nav = document.getElementById("primary-nav");
  if (!appView || !nav) return;

  const SYMBOL = "assets/corex-simbolo-branco.png?v=20261223-briefing2";
  const STORAGE_KEY = "corex-nucleo-pos";
  const SIZE = 58;
  const MARGIN = 8;
  const NS = "http://www.w3.org/2000/svg";

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function symbol3d() {
    const obj = el("span", "nucleo-obj");
    for (let i = 0; i < 12; i++) {
      const img = document.createElement("img");
      img.src = SYMBOL;
      img.alt = "";
      img.draggable = false;
      img.style.transform = "translateZ(calc(var(--nw, 80px) * " + ((i - 5.5) * 0.022).toFixed(3) + "))";
      img.style.filter = "brightness(" + (0.62 + 0.38 * (i / 11)).toFixed(2) + ")";
      obj.appendChild(img);
    }
    const holder = el("span", "nucleo-sym");
    holder.appendChild(obj);
    return holder;
  }

  function cloneIcon(button) {
    const svg = button.querySelector(".nav-icon svg");
    if (!svg) return el("span", "nucleo-noicon");
    const copy = document.createElementNS(NS, "svg");
    copy.setAttribute("viewBox", "0 0 24 24");
    copy.innerHTML = svg.innerHTML;
    return copy;
  }

  function readMenu() {
    const groups = [];
    let current = null;
    Array.from(nav.children).forEach((child) => {
      if (child.classList.contains("nav-group")) {
        current = { label: child.textContent.trim(), items: [] };
        groups.push(current);
      } else if (child.classList.contains("nav-button")) {
        if (!current) {
          current = { label: "Menu", items: [] };
          groups.push(current);
        }
        current.items.push({ button: child, label: child.title || child.textContent.trim(), route: child.dataset.route });
      }
    });
    return groups.filter((group) => group.items.length);
  }

  const button = el("button", "nucleo-btn");
  button.type = "button";
  button.setAttribute("aria-label", "Menu do Corex. Arraste para mover.");
  button.title = "Menu do Corex (arraste para mover)";
  button.hidden = true;
  button.appendChild(symbol3d());

  const overlay = el("div", "nucleo-overlay");
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", "Menu do Corex");

  document.body.append(overlay, button);

  let selected = 0;
  let pos = { fx: 1, fy: 1 };
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (saved && typeof saved.fx === "number" && typeof saved.fy === "number") pos = saved;
  } catch (error) {}

  function place() {
    const maxX = Math.max(MARGIN, window.innerWidth - SIZE - MARGIN);
    const maxY = Math.max(MARGIN, window.innerHeight - SIZE - MARGIN - 36);
    const x = Math.min(Math.max(MARGIN, MARGIN + pos.fx * (maxX - MARGIN)), maxX);
    const y = Math.min(Math.max(MARGIN, MARGIN + pos.fy * (maxY - MARGIN)), maxY);
    button.style.transform = "translate(" + x + "px," + y + "px)";
  }

  function closeMenu() {
    overlay.classList.remove("open");
    document.body.classList.remove("nucleo-open");
    button.focus({ preventScroll: true });
  }

  function choose(item) {
    closeMenu();
    item.button.click();
  }

  function pill(group, item, className) {
    const node = el("button", className);
    node.type = "button";
    node.append(cloneIcon(item.button), document.createTextNode(item.label));
    return node;
  }

  function buildOrbit(groups) {
    const orbit = el("div", "nucleo-orbit");
    const stage = el("div", "nucleo-stage");
    orbit.appendChild(stage);
    stage.appendChild(el("div", "nucleo-ring nucleo-ring-a"));
    stage.appendChild(el("div", "nucleo-ring nucleo-ring-b"));
    [["a", "0s"], ["a", "-4.5s"], ["b", "0s"], ["b", "-8s"]].forEach((spec) => {
      const track = el("div", "nucleo-track nucleo-track-" + spec[0]);
      track.style.animationDelay = spec[1];
      track.appendChild(el("i"));
      stage.appendChild(track);
    });
    const core = el("div", "nucleo-core");
    core.appendChild(symbol3d());
    stage.appendChild(core);

    const total = groups.length;
    groups.forEach((group, index) => {
      const angle = (index / total) * Math.PI * 2 - Math.PI / 2;
      const node = el("button", "nucleo-pill nucleo-group" + (index === selected ? " on" : ""));
      node.type = "button";
      node.append(cloneIcon(group.items[0].button), document.createTextNode(group.label));
      node.style.marginLeft = Math.cos(angle) * 125 + "px";
      node.style.marginTop = Math.sin(angle) * 125 + "px";
      node.addEventListener("click", (event) => {
        event.stopPropagation();
        selected = index;
        render();
      });
      stage.appendChild(node);
    });

    const active = groups[selected] || groups[0];
    active.items.forEach((item, index) => {
      const angle = (index / active.items.length) * Math.PI * 2 - Math.PI / 2 + 0.3;
      const node = pill(active, item, "nucleo-pill nucleo-item");
      if (item.button.classList.contains("active")) node.classList.add("current");
      node.style.marginLeft = Math.cos(angle) * 205 + "px";
      node.style.marginTop = Math.sin(angle) * 205 + "px";
      node.addEventListener("click", (event) => {
        event.stopPropagation();
        choose(item);
      });
      stage.appendChild(node);
    });
    return orbit;
  }

  function buildMap(groups) {
    const map = el("div", "nucleo-map");
    const grid = el("div", "nucleo-map-grid");
    groups.forEach((group, index) => {
      const column = el("div", "nucleo-col");
      const head = el("h3");
      head.append(el("b", null, "0" + (index + 1)), document.createTextNode(group.label));
      column.appendChild(head);
      group.items.forEach((item) => {
        const node = pill(group, item, "nucleo-map-item" + (item.button.classList.contains("active") ? " current" : ""));
        node.addEventListener("click", (event) => {
          event.stopPropagation();
          choose(item);
        });
        column.appendChild(node);
      });
      grid.appendChild(column);
    });
    map.appendChild(grid);

    const footer = el("div", "nucleo-map-footer");
    [["switch-env", "Trocar de ambiente"], ["logout-button", "Sair"]].forEach((spec) => {
      const target = document.getElementById(spec[0]);
      if (!target) return;
      const node = el("button", "nucleo-map-action", spec[1]);
      node.type = "button";
      node.addEventListener("click", (event) => {
        event.stopPropagation();
        closeMenu();
        target.click();
      });
      footer.appendChild(node);
    });
    map.appendChild(footer);
    return map;
  }

  function render() {
    const groups = readMenu();
    overlay.replaceChildren();
    if (!groups.length) return;
    if (selected >= groups.length) selected = 0;
    const activeGroup = groups.findIndex((group) => group.items.some((item) => item.button.classList.contains("active")));
    overlay.append(buildOrbit(groups), buildMap(groups));
    if (activeGroup >= 0 && !overlay.dataset.touched) {
      overlay.dataset.touched = "1";
      selected = activeGroup;
      render();
    }
  }

  function openMenu() {
    delete overlay.dataset.touched;
    render();
    overlay.classList.add("open");
    document.body.classList.add("nucleo-open");
  }

  let drag = null;
  button.addEventListener("pointerdown", (event) => {
    button.setPointerCapture(event.pointerId);
    drag = { sx: event.clientX, sy: event.clientY, rect: button.getBoundingClientRect(), moved: false };
  });
  button.addEventListener("pointermove", (event) => {
    if (!drag) return;
    const dx = event.clientX - drag.sx;
    const dy = event.clientY - drag.sy;
    if (!drag.moved && Math.hypot(dx, dy) > 5) {
      drag.moved = true;
      button.classList.add("dragging");
    }
    if (!drag.moved) return;
    const maxX = Math.max(1, window.innerWidth - SIZE - 2 * MARGIN);
    const maxY = Math.max(1, window.innerHeight - SIZE - 2 * MARGIN - 36);
    pos.fx = Math.min(1, Math.max(0, (drag.rect.left + dx - MARGIN) / maxX));
    pos.fy = Math.min(1, Math.max(0, (drag.rect.top + dy - MARGIN) / maxY));
    place();
  });
  button.addEventListener("pointerup", () => {
    button.classList.remove("dragging");
    if (drag && !drag.moved) openMenu();
    else {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(pos)); } catch (error) {}
    }
    drag = null;
  });
  button.addEventListener("pointercancel", () => {
    button.classList.remove("dragging");
    drag = null;
  });
  button.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openMenu();
    }
  });

  overlay.addEventListener("click", closeMenu);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && overlay.classList.contains("open")) closeMenu();
  });
  window.addEventListener("resize", place);

  function sync() {
    button.hidden = appView.hidden;
    if (appView.hidden) overlay.classList.remove("open");
    place();
  }
  new MutationObserver(sync).observe(appView, { attributes: true, attributeFilter: ["hidden"] });
  sync();
})();
