(function () {
  "use strict";

  const api = window.CorexApi;
  const config = window.COREX_CONFIG;
  const state = { profile: null, route: "home", routeParam: null, booting: false, env: null, leaveHandlers: [], mfa: null, passwordEntered: false, mfaTimer: null, mfaVerifying: false };

  const elements = {
    loginView: document.getElementById("login-view"),
    loginForm: document.getElementById("login-form"),
    loginEmail: document.getElementById("login-email"),
    loginPassword: document.getElementById("login-password"),
    loginSubmit: document.getElementById("login-submit"),
    loginMessage: document.getElementById("login-message"),
    togglePassword: document.getElementById("toggle-password"),
    appView: document.getElementById("app-view"),
    primaryNav: document.getElementById("primary-nav"),
    workspace: document.getElementById("workspace"),
    pageKicker: document.getElementById("page-kicker"),
    pageTitle: document.getElementById("page-title"),
    topbarActions: document.getElementById("topbar-actions"),
    pageBack: document.getElementById("page-back"),
    profileAvatar: document.getElementById("profile-avatar"),
    profileName: document.getElementById("profile-name"),
    profileRole: document.getElementById("profile-role"),
    connectionStatus: document.getElementById("connection-status"),
    logoutButton: document.getElementById("logout-button"),
    sidebarCollapse: document.getElementById("sidebar-collapse"),
    mobileMenu: document.getElementById("mobile-menu"),
    sidebarScrim: document.getElementById("sidebar-scrim"),
    contextPanel: document.getElementById("context-panel"),
    contextTitle: document.getElementById("context-title"),
    contextContent: document.getElementById("context-content"),
    contextClose: document.getElementById("context-close"),
    environmentLabel: document.getElementById("environment-label"),
    whatsappCost: document.getElementById("whatsapp-cost"),
    statusClock: document.getElementById("status-clock"),
    toastRegion: document.getElementById("toast-region"),
    launcherView: document.getElementById("launcher-view"),
    launcherLogout: document.getElementById("launcher-logout"),
    switchEnv: document.getElementById("switch-env"),
    switchEnvTop: document.getElementById("switch-env-top"),
    switchEnvLabel: document.getElementById("switch-env-label"),
    productEnv: document.getElementById("product-env"),
    sidebarLogo: document.querySelector(".brand-logo-sidebar"),
    loginIntro: document.getElementById("login-intro"),
    mfaForm: document.getElementById("mfa-form"),
    mfaEnroll: document.getElementById("mfa-enroll"),
    mfaQr: document.getElementById("mfa-qr"),
    mfaSecret: document.getElementById("mfa-secret"),
    mfaCode: document.getElementById("mfa-code"),
    mfaMessage: document.getElementById("mfa-message"),
    mfaTimer: document.getElementById("mfa-timer"),
    mfaSubmit: document.getElementById("mfa-submit"),
    mfaCancel: document.getElementById("mfa-cancel"),
  };
  const loginIntroText = elements.loginIntro.textContent;

  // Ambientes do Corex. A escolha vale só para a aba aberta e some ao sair.
  const ENVIRONMENTS = {
    flowcore: { label: "FlowCore", title: "COREX", theme: "#f4f7fb" },
    am: { label: "A&M", title: "COREX | A&M", theme: "#f6f5f1" },
  };
  const ENV_KEY = "corex.env";

  function getEnv() {
    let value = null;
    try { value = window.sessionStorage.getItem(ENV_KEY); } catch (_error) { value = null; }
    return ENVIRONMENTS[value] ? value : null;
  }

  function setEnv(value) {
    try {
      if (value) window.sessionStorage.setItem(ENV_KEY, value);
      else window.sessionStorage.removeItem(ENV_KEY);
    } catch (_error) { /* sem armazenamento: a escolha vale só até recarregar */ }
    state.env = value;
    window.CorexEnv = value;
    applyEnv();
  }

  function applyEnv() {
    const env = state.env;
    const info = ENVIRONMENTS[env];
    if (env) document.documentElement.dataset.env = env;
    else delete document.documentElement.dataset.env;
    document.title = info ? info.title : "COREX";
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", info ? info.theme : "#f4f7fb");
    elements.productEnv.textContent = info ? info.label : "Comercial";
    elements.switchEnvLabel.textContent = info ? info.label + " · trocar" : "Ambiente";
    elements.sidebarLogo.src = "assets/" + (env === "am" ? "corex-logo-escuro.svg" : "corex-logo-claro.svg") + "?v=20261223-quadros1";
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function make(tag, className, textValue) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (textValue !== undefined) node.textContent = textValue;
    return node;
  }

  function initials(value) {
    return String(value || "C")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0))
      .join("")
      .toUpperCase();
  }

  function roleLabel(profile) {
    if (profile.role === "founder" && /^j[uú]lio\b/i.test(String(profile.display_name || ""))) return "Founder & CEO";
    if (profile.job_title) return profile.job_title;
    if (profile.role === "founder") return "Founder";
    if (profile.role === "closer") return profile.is_admin ? "Closer · Administrador" : "Closer";
    if (profile.role === "sdr") return profile.is_admin ? "SDR · Administrador" : "SDR";
    return String(profile.role || "Usuário")
      .split("_")
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");
  }

  function canManageUsers(profile) {
    return Boolean(
      profile &&
        (profile.role === "founder" ||
          profile.is_admin ||
          (profile.permissions && profile.permissions.manage_users === true)),
    );
  }

  function hasPermission(profile, permission) {
    return Boolean(profile && profile.permissions && profile.permissions[permission] === true);
  }

  function setLoginMessage(message) {
    elements.loginMessage.textContent = message || "";
  }

  // Prazo para digitar o código. Ao esgotar, a sessão é encerrada e a senha volta a ser pedida.
  const MFA_SECONDS = 59;

  function stopMfaTimer() {
    if (state.mfaTimer) window.clearInterval(state.mfaTimer);
    state.mfaTimer = null;
  }

  function startMfaTimer() {
    stopMfaTimer();
    const deadline = Date.now() + MFA_SECONDS * 1000;
    const tick = async () => {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      elements.mfaTimer.textContent = "Tempo para digitar o código: " + left + " s";
      elements.mfaTimer.classList.toggle("is-urgent", left <= 10);
      if (left > 0 || state.mfaVerifying) return;
      stopMfaTimer();
      try {
        await api.signOut();
      } finally {
        showLogin("Tempo esgotado. Entre de novo e digite o código em até " + MFA_SECONDS + " segundos.");
      }
    };
    tick();
    state.mfaTimer = window.setInterval(tick, 250);
  }

  function showLogin(message) {
    leaveCurrentScreen();
    api.forgetAll();
    warmed = false;
    updateNotice.hidden = true;
    stopMfaTimer();
    whatsappCostCheckedAt = 0;
    state.profile = null;
    state.mfa = null;
    state.passwordEntered = false;
    elements.whatsappCost.hidden = true;
    elements.pageBack.hidden = true;
    if (routeFromHash()) window.history.replaceState(null, "", window.location.pathname + window.location.search);
    elements.appView.hidden = true;
    elements.launcherView.hidden = true;
    setEnv(null);
    elements.loginView.hidden = false;
    elements.mfaForm.hidden = true;
    elements.loginForm.hidden = false;
    elements.loginIntro.textContent = loginIntroText;
    elements.loginPassword.value = "";
    elements.mfaCode.value = "";
    setLoginMessage(message || "");
    window.setTimeout(() => elements.loginEmail.focus(), 0);
  }

  // Segundo fator: cadastro do app autenticador no primeiro acesso, código nos demais.
  async function showMfa() {
    if (state.mfa) return;
    const factors = await api.listTotpFactors();
    const verified = factors.find((factor) => factor.status === "verified");
    if (verified) {
      state.mfa = { factorId: verified.id };
      elements.mfaEnroll.hidden = true;
      elements.loginIntro.textContent = "Digite o código de 6 dígitos do app autenticador.";
    } else {
      const enrollment = await api.startTotpEnrollment();
      state.mfa = { factorId: enrollment.factorId };
      elements.mfaQr.src = enrollment.qrSrc;
      elements.mfaSecret.textContent = enrollment.secret;
      elements.mfaEnroll.hidden = false;
      elements.loginIntro.textContent =
        "Primeiro acesso: leia o QR code com o Google Authenticator ou o Microsoft Authenticator e digite o código gerado.";
    }
    elements.appView.hidden = true;
    elements.launcherView.hidden = true;
    elements.loginView.hidden = false;
    elements.loginForm.hidden = true;
    elements.mfaForm.hidden = false;
    elements.mfaCode.value = "";
    elements.mfaMessage.textContent = "";
    startMfaTimer();
    window.setTimeout(() => elements.mfaCode.focus(), 0);
  }

  function showLauncher() {
    leaveCurrentScreen();
    warmed = false;
    updateNotice.hidden = true;
    setEnv(null);
    elements.loginView.hidden = true;
    elements.appView.hidden = true;
    elements.launcherView.hidden = false;
    if (routeFromHash()) window.history.replaceState(null, "", window.location.pathname + window.location.search);
    const first = elements.launcherView.querySelector(".launcher-card");
    if (first) first.focus();
  }

  function showApp() {
    setLoginMessage("");
    elements.loginView.hidden = true;
    if (!state.env) state.env = getEnv();
    if (!state.env) {
      showLauncher();
      return;
    }
    setEnv(state.env);
    elements.launcherView.hidden = true;
    elements.appView.hidden = false;
    renderProfile();
    renderNavigation();
    // Recarregar a página mantém a tela aberta (#/rota); sem rota, abre a primeira do menu.
    const saved = routeFromHash();
    const first = navigationItems()[0] || { id: "home" };
    navigate(saved ? saved.route : first.id, saved ? saved.param : null, { reset: true });
  }

  // Histórico do navegador: cada tela vira uma entrada #/rota/parâmetro.
  // O botão Voltar do topo, o voltar do navegador e o do mouse usam o mesmo histórico.
  function routeHash(route, param) {
    return "#/" + route + (param ? "/" + encodeURIComponent(param) : "");
  }

  function routeFromHash() {
    const match = window.location.hash.match(/^#\/([a-z_]+)(?:\/(.+))?$/);
    if (!match) return null;
    try { return { route: match[1], param: match[2] ? decodeURIComponent(match[2]) : null }; } catch (_error) { return null; }
  }

  function historyDepth() {
    return window.history.state && typeof window.history.state.corexDepth === "number" ? window.history.state.corexDepth : null;
  }

  function recordRoute(options) {
    const hash = routeHash(state.route, state.routeParam);
    if (options.fromHistory) {
      // Entrada já existe; só corrige o endereço se a rota foi recusada.
      if (window.location.hash !== hash) window.history.replaceState({ corexDepth: historyDepth() || 0 }, "", hash);
    } else if (options.reset || historyDepth() === null) {
      window.history.replaceState({ corexDepth: 0 }, "", hash);
    } else if (window.location.hash !== hash) {
      window.history.pushState({ corexDepth: historyDepth() + 1 }, "", hash);
    }
    elements.pageBack.hidden = !(historyDepth() > 0);
  }

  elements.pageBack.addEventListener("click", () => {
    if (historyDepth() > 0) window.history.back();
  });

  window.addEventListener("popstate", () => {
    if (elements.appView.hidden || !state.profile) return;
    const saved = routeFromHash();
    if (saved) navigate(saved.route, saved.param, { fromHistory: true });
  });

  function setBusy(button, busy, label) {
    button.disabled = busy;
    if (label) button.firstElementChild.textContent = label;
  }

  function toast(message, kind) {
    const item = make("div", "toast" + (kind ? " " + kind : ""), message);
    elements.toastRegion.appendChild(item);
    window.setTimeout(() => item.remove(), 3800);
  }

  function renderProfile() {
    const profile = state.profile;
    elements.profileName.textContent = profile.display_name;
    elements.profileRole.textContent = roleLabel(profile);
    elements.profileAvatar.textContent = initials(profile.display_name);
    elements.connectionStatus.textContent = profile.display_name + " · " + roleLabel(profile);
  }

  function navigationItems() {
    const profile = state.profile;
    const items = [];
    if (state.env === "am") {
      const amItems = [
        { id: "am_briefing", label: "Briefing" },
        { id: "am_leads", label: "CRM" },
        { id: "am_entrada", label: "Controle de leads" },
        { id: "am_calculadora", label: "Calculadora" },
      ];
      if (profile && (profile.role === "founder" || profile.is_admin)) amItems.push({ id: "am_boletim", label: "Boletim de medição" });
      return amItems;
    }
    const sdrAccess = profile && (profile.role === "sdr" || profile.role === "founder" || profile.is_admin || hasPermission(profile, "manage_all_leads"));
    const closerAccess = profile && (profile.role === "closer" || profile.role === "founder" || profile.is_admin || hasPermission(profile, "manage_all_leads"));
    const billingAccess = profile && (profile.role === "founder" || profile.is_admin || hasPermission(profile, "manage_billing"));
    if (sdrAccess) {
      items.push(
        { id: "briefing", label: "Briefing" },
        { id: "leads", label: "Leads" },
      );
    }
    if (sdrAccess || closerAccess) items.push({ id: "inbox", label: "Conversas" });
    if (closerAccess) items.push({ id: "opportunities", label: "Oportunidades" });
    if (sdrAccess || closerAccess) items.push({ id: "followups", label: "Retornos" });
    if (sdrAccess || closerAccess || hasPermission(profile, "manage_classes")) items.push({ id: "agenda", label: "Agenda de cursos" });
    if (billingAccess) items.push({ id: "payments", label: "Pagamentos" });
    if (sdrAccess || closerAccess || billingAccess) items.push({ id: "messages", label: "Envios e custos" });
    if (sdrAccess) items.push({ id: "goals", label: "Metas" });
    if (profile && (profile.role === "founder" || profile.is_admin)) items.push({ id: "closing", label: "Fechamento" });
    if (!items.length) items.push({ id: "home", label: "Início" });
    if (profile && (profile.role === "founder" || profile.is_admin)) items.push({ id: "entries", label: "Lançamentos" }, { id: "notes", label: "Notas" });
    if (profile) items.push({ id: "boards", label: "Quadros" });
    if (canManageUsers(state.profile)) items.push({ id: "users", label: "Usuários" });
    return items;
  }

  // Seções do menu. Cada conta vê só as seções em que tem alguma tela liberada.
  const NAV_GROUPS = [
    { label: "Geral", ids: ["home"] },
    { label: "Vendas", ids: ["briefing", "am_briefing", "leads", "am_leads", "am_entrada", "opportunities", "followups", "goals"] },
    { label: "WhatsApp", ids: ["inbox", "messages"] },
    { label: "Cursos e financeiro", ids: ["agenda", "payments", "closing"] },
    { label: "Pagamentos", ids: ["am_boletim", "am_calculadora"] },
    { label: "Tools", ids: ["entries", "notes", "boards"] },
    { label: "Administração", ids: ["users"] },
  ];
  const NAV_ICONS = {
    home: "M4 11 12 4l8 7M6 9.5V20h12V9.5",
    briefing: "M5 4h14v16H5zM9 9h6M9 13h6M9 17h3",
    leads: "M4 5h16l-6 8v6l-4-2v-4z",
    am_briefing: "M5 4h14v16H5zM9 9h6M9 13h6M9 17h3",
    am_leads: "M4 5h16l-6 8v6l-4-2v-4z",
    am_entrada: "M9 5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zM3 19.5c.5-3.3 2.8-5 6-5s5.5 1.7 6 5M16 9l2 2 3.5-4",
    am_boletim: "M5 4h14v16H5zM9 9h6M9 13h6M9 17h3",
    am_calculadora: "M5 3.5h14v17H5zM8 7h8v3H8zM8.5 14h.01M12 14h.01M15.5 14h.01M8.5 17h.01M12 17h.01M15.5 17h.01",
    opportunities: "M12 3l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1-5.4-3-5.4 3 1.1-6.1L3.2 9.4l6.1-.8z",
    followups: "M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17zM12 7.5V12l3 2",
    goals: "M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17zM12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8z",
    inbox: "M4 5h16v11H10l-4 4v-4H4z",
    messages: "M4 20h16M7 16v-5M12 16V6M17 16v-8",
    agenda: "M4 6h16v14H4zM4 10h16M8 3.5V8M16 3.5V8",
    payments: "M3 6h18v12H3zM3 10h18M6.5 14.5h4",
    closing: "M12 3.5v17M16.5 7.5c-.8-1.3-2.4-2-4.5-2-2.6 0-4.3 1.2-4.3 3 0 4.200 9 2 9 6.500 0 2-1.900 3.300-4.700 3.300-2.400 0-4.200-.9-5-2.500",
    notes: "M6 3.5h9l4 4V20.5H6zM15 3.5v4h4M9 12h7M9 16h5",
    entries: "M5 4h14v16H5zM8 12l3 3 5-6",
    boards: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
    users: "M9 5a3.500 3.500 0 1 1 0 7 3.500 3.500 0 0 1 0-7zM3 19.500c.5-3.300 2.800-5 6-5s5.500 1.700 6 5M16 5.500a3 3 0 0 1 0 6M17.500 14.800c2 .6 3.200 2.200 3.500 4.700",
  };

  function navIcon(id) {
    const holder = make("span", "nav-icon");
    holder.setAttribute("aria-hidden", "true");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", NAV_ICONS[id] || NAV_ICONS.home);
    svg.appendChild(path);
    holder.appendChild(svg);
    return holder;
  }

  function renderNavigation() {
    clear(elements.primaryNav);
    const items = navigationItems();
    const groups = NAV_GROUPS.map((group) => ({ label: group.label, items: group.ids.map((id) => items.find((item) => item.id === id)).filter(Boolean) })).filter((group) => group.items.length);
    groups.forEach((group) => {
      if (groups.length > 1) elements.primaryNav.appendChild(make("p", "nav-group", group.label));
      group.items.forEach((item) => {
        const button = make("button", "nav-button");
        button.type = "button";
        button.dataset.route = item.id;
        button.title = item.label;
        button.append(navIcon(item.id), make("span", "nav-label", item.label));
        button.addEventListener("click", () => navigate(item.id));
        elements.primaryNav.appendChild(button);
      });
    });
  }

  function setActiveNavigation(route) {
    const hasOpportunities = navigationItems().some((item) => item.id === "opportunities");
    const hasLeads = navigationItems().some((item) => item.id === "leads");
    const activeRoute = route === "lead" ? (hasOpportunities && !hasLeads ? "opportunities" : "leads") : route;
    elements.primaryNav.querySelectorAll(".nav-button").forEach((button) => {
      const active = button.dataset.route === activeRoute;
      button.classList.toggle("active", active);
      if (active) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
  }

  function setHeader(title, kicker) {
    elements.pageTitle.textContent = title;
    elements.pageKicker.textContent = kicker;
  }

  function setTopbarActions(nodes) {
    clear(elements.topbarActions);
    elements.topbarActions.closest(".topbar").classList.remove("has-board-bar");
    (nodes || []).forEach((node) => elements.topbarActions.appendChild(node));
  }

  function dockTopbar(node) {
    setTopbarActions([node]);
    elements.topbarActions.closest(".topbar").classList.add("has-board-bar");
  }

  function openPanel(title, content) {
    elements.contextTitle.textContent = title;
    clear(elements.contextContent);
    if (content) elements.contextContent.appendChild(content);
    elements.contextPanel.hidden = false;
  }

  function closePanel() {
    elements.contextPanel.hidden = true;
    elements.contextTitle.textContent = "";
    clear(elements.contextContent);
  }

  function renderHome() {
    setHeader("Início", "Visão geral");
    setTopbarActions([]);
    closePanel();
    clear(elements.workspace);

    const hero = make("section", "hero-card");
    const heroCopy = make("div", "hero-copy");
    heroCopy.appendChild(make("p", "eyebrow", "Fundação ativa"));
    heroCopy.appendChild(make("h2", "", "Bem-vindo ao ambiente comercial da FlowCore."));
    const heroText = make("p");
    heroText.append("Sua sessão está protegida e os módulos disponíveis respeitam os privilégios de ");
    const name = make("strong", "", state.profile.display_name);
    heroText.appendChild(name);
    heroText.append(".");
    heroCopy.appendChild(heroText);
    hero.append(heroCopy, make("span", "hero-badge", "Fase 0"));

    const grid = make("section", "section-grid");
    const cards = [
      ["01", "Acesso configurado", "Autenticação por e-mail e perfil operacional validado."],
      ["02", "Privilégios aplicados", "A navegação exibe somente os recursos liberados para esta conta."],
      ["03", "Base preparada", "A fundação está pronta para receber os módulos das próximas fases."],
    ];
    cards.forEach(([icon, title, description]) => {
      const card = make("article", "surface-card");
      card.append(make("span", "card-icon", icon), make("h3", "", title), make("p", "", description));
      grid.appendChild(card);
    });

    elements.workspace.append(hero, grid);
  }

  async function renderUsers() {
    if (!canManageUsers(state.profile) || !window.CorexScreens || !window.CorexScreens.users) {
      navigate("home");
      return;
    }
    setHeader("Usuários", "Administração");
    closePanel();
    await window.CorexScreens.users.render({
      workspace: screenHost(),
      currentProfile: state.profile,
      api,
      make,
      clear,
      toast,
      openPanel,
      closePanel,
      setTopbarActions,
      navigate,
    });
  }

  // Área própria de cada abertura de tela: uma resposta atrasada da tela anterior
  // escreve na área antiga, já fora da página, e não por cima da tela atual.
  function screenHost() {
    clear(elements.workspace);
    const host = make("div", "screen-host");
    elements.workspace.appendChild(host);
    return host;
  }

  function screenContext(ownArea) {
    return {
      workspace: ownArea === false ? elements.workspace : screenHost(), currentProfile: state.profile, api, make, clear, toast,
      openPanel, closePanel, setTopbarActions, dockTopbar, navigate,
      onLeave: (handler) => state.leaveHandlers.push(handler),
    };
  }

  function leaveCurrentScreen() {
    const handlers = state.leaveHandlers.splice(0);
    handlers.forEach((handler) => {
      try {
        handler();
      } catch (_ignored) {
        // Uma limpeza com erro não impede a próxima tela.
      }
    });
  }

  // O consumo do mês muda pouco: consulta no máximo a cada 5 minutos.
  let whatsappCostCheckedAt = 0;
  async function refreshWhatsappCost() {
    const visible = navigationItems().some((item) => item.id === "inbox" || item.id === "messages");
    if (!visible) {
      elements.whatsappCost.hidden = true;
      return;
    }
    if (Date.now() - whatsappCostCheckedAt < 300000) return;
    whatsappCostCheckedAt = Date.now();
    try {
      const summary = await api.getWhatsappSummary();
      const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
      elements.whatsappCost.textContent = "WhatsApp no mês: " + money.format(Number(summary.spent || 0)) + " / " + money.format(Number(summary.limit || 0));
      elements.whatsappCost.hidden = false;
    } catch (_error) {
      elements.whatsappCost.hidden = true;
    }
  }

  function navigate(route, param, options) {
    leaveCurrentScreen();
    const items = navigationItems();
    const allowed = items.some((item) => item.id === route) || (route === "lead" && items.some((item) => item.id === "leads" || item.id === "opportunities" || item.id === "payments"));
    state.route = allowed ? route : (navigationItems()[0] || { id: "home" }).id;
    state.routeParam = allowed ? param || null : null;
    setActiveNavigation(state.route);
    recordRoute(options || {});
    elements.appView.classList.remove("mobile-nav-open");
    elements.sidebarScrim.hidden = true;
    closePanel();
    setTopbarActions([]);
    drawRoute();
    refreshWhatsappCost();
    elements.workspace.focus();
    warmScreens();
  }

  function drawRoute() {
    touched = false;
    updateNotice.hidden = true;
    api.startScreen();
    if (state.route === "users") renderUsers();
    else if (state.route === "am_briefing") { setHeader("Briefing do SDR", "A&M"); window.CorexScreens.amBriefing.render(screenContext()); }
    else if (state.route === "am_leads") { setHeader("CRM", "A&M"); window.CorexScreens.amLeads.render(screenContext()); }
    else if (state.route === "am_entrada") { setHeader("Controle de leads", "A&M"); window.CorexScreens.amEntrada.render(screenContext()); }
    else if (state.route === "am_boletim") { setHeader("Boletim de medição", "A&M"); window.CorexScreens.amBoletim.render(screenContext()); }
    else if (state.route === "am_calculadora") { setHeader("Calculadora", "A&M"); window.CorexScreens.amCalculadora.render(screenContext()); }
    else if (state.route === "lead") { setHeader("Ficha do lead", "CRM"); window.CorexScreens.lead.render(screenContext(), state.routeParam); }
    else if (state.route === "briefing") { setHeader("Briefing", "Operação SDR"); window.CorexScreens.briefing.render(screenContext()); }
    else if (state.route === "leads") { setHeader("Leads", "Operação SDR"); window.CorexScreens.leads.render(screenContext(), state.routeParam); }
    else if (state.route === "opportunities") { setHeader("Oportunidades", "Operação Closer"); window.CorexScreens.opportunities.render(screenContext()); }
    else if (state.route === "followups") { setHeader("Retornos", state.profile.role === "closer" ? "Operação Closer" : "Operação comercial"); window.CorexScreens.followups.render(screenContext()); }
    else if (state.route === "agenda") { setHeader("Agenda de cursos", "Academy"); window.CorexScreens.agenda.render(screenContext(), state.routeParam); }
    else if (state.route === "payments") { setHeader("Pagamentos", "Controle manual"); window.CorexScreens.payments.render(screenContext()); }
    else if (state.route === "closing") { setHeader("Fechamento do ano", "Financeiro"); window.CorexScreens.closing.render(screenContext(), state.routeParam); }
    else if (state.route === "goals") { setHeader("Metas", "Operação SDR"); window.CorexScreens.goals.render(screenContext()); }
    else if (state.route === "inbox") { setHeader("Conversas", "WhatsApp"); window.CorexScreens.inbox.render(screenContext(), state.routeParam); }
    else if (state.route === "entries") { setHeader("Lançamentos", "Tools"); window.CorexScreens.entries.render(screenContext()); }
    else if (state.route === "notes") { setHeader("Notas", "Tools"); window.CorexScreens.notes.render(screenContext()); }
    else if (state.route === "boards") { setHeader("Quadros", "Whiteboard"); openBoards(state.routeParam); }
    else if (state.route === "messages") { setHeader("Envios e custos", "WhatsApp"); window.CorexScreens.messages.render(screenContext()); }
    else renderHome();
  }

  // Dados novos chegaram depois de a tela abrir. Se ninguém mexeu nela, redesenha no mesmo
  // ponto; se há filtro, texto ou painel em uso, só avisa.
  let touched = false;
  const updateNotice = make("button", "update-notice", "Há dados novos. Atualizar");
  updateNotice.type = "button";
  updateNotice.hidden = true;
  updateNotice.addEventListener("click", redrawRoute);
  document.body.appendChild(updateNotice);
  ["pointerdown", "keydown", "input"].forEach((type) => {
    elements.workspace.addEventListener(type, () => { touched = true; }, true);
    elements.contextPanel.addEventListener(type, () => { touched = true; }, true);
  });

  function redrawRoute() {
    if (elements.appView.hidden || !state.profile) return;
    const top = elements.workspace.scrollTop;
    leaveCurrentScreen();
    closePanel();
    drawRoute();
    window.setTimeout(() => { elements.workspace.scrollTop = top; }, 0);
  }

  api.onDataChanged(() => {
    if (elements.appView.hidden || state.route === "boards") return;
    if (touched || !elements.contextPanel.hidden) updateNotice.hidden = false;
    else redrawRoute();
  });

  // Quadros, mapas e fluxos são metade do código do site: só carregam quando usados,
  // ou com o navegador parado depois da primeira tela.
  const BOARD_FILES = ["flow-io", "flow", "outline", "opml", "mindmap", "whiteboard"];
  let boardFiles = null;
  function loadBoardFiles() {
    if (boardFiles) return boardFiles;
    const fonts = document.createElement("link");
    fonts.rel = "stylesheet";
    fonts.href = "https://fonts.googleapis.com/css2?family=Caveat:wght@400;600;700&family=Patrick+Hand&family=Lora:wght@400;600;700&display=swap";
    document.head.appendChild(fonts);
    boardFiles = Promise.all(BOARD_FILES.map((name) => new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.async = false;
      script.src = "screens/" + name + ".js?v=20261226-linhas";
      script.onload = resolve;
      script.onerror = () => reject(new Error("Não foi possível carregar os quadros. Confira a conexão e tente de novo."));
      document.head.appendChild(script);
    })));
    boardFiles.catch(() => { boardFiles = null; });
    return boardFiles;
  }

  async function openBoards(param) {
    if (!window.CorexScreens.whiteboard) {
      const host = screenHost();
      host.appendChild(make("div", "loading-state", "Abrindo os quadros..."));
      try {
        await loadBoardFiles();
      } catch (error) {
        clear(host);
        host.appendChild(make("div", "empty-state", error.message));
        return;
      }
      if (!host.isConnected) return;
    }
    window.CorexScreens.whiteboard.render(screenContext(false), param);
  }

  // Depois da primeira tela, adianta os dados das outras para o clique já encontrar tudo pronto.
  const WARM_BY_ROUTE = { leads: ["leads", "catalog", "metrics"], inbox: ["inbox"], opportunities: ["leads", "catalog"], agenda: ["agenda"], payments: ["payments"], messages: ["classes"], closing: ["closing"], boards: ["boards"], am_leads: ["amLeads"] };
  let warmed = false;
  function warmScreens() {
    if (warmed) return;
    warmed = true;
    const names = [...new Set(navigationItems().flatMap((item) => WARM_BY_ROUTE[item.id] || []))];
    window.setTimeout(async () => {
      if (!state.profile) return;
      await api.warm(names);
      if (state.profile && navigationItems().some((item) => item.id === "boards")) loadBoardFiles().catch(() => {});
    }, 300);
  }

  // Parar o mouse sobre um lead adianta a ficha dele.
  let hoverTimer = null;
  elements.workspace.addEventListener("pointerover", (event) => {
    const row = event.target.closest && event.target.closest("[data-lead-id]");
    window.clearTimeout(hoverTimer);
    if (row) hoverTimer = window.setTimeout(() => api.warm(["lead"], row.dataset.leadId), 80);
  });

  async function loadAuthenticatedApp() {
    if (state.booting) return;
    state.booting = true;
    try {
      // As duas consultas saem juntas; o perfil só é usado depois das verificações abaixo.
      const profileRequest = api.getCurrentProfile();
      profileRequest.catch(() => {});
      const status = await api.getAccessStatus();
      if (status !== "active") {
        await api.signOut();
        showLogin(status === "inactive" ? "Acesso desativado" : "Acesso não configurado");
        return;
      }
      const assurance = await api.getAssurance();
      if (assurance.currentLevel !== "aal2") {
        // Sessão guardada sem o código: pede a senha de novo antes do código ou do cadastro.
        if (!state.passwordEntered) {
          await api.signOut();
          showLogin("");
          return;
        }
        await showMfa();
        return;
      }
      const profile = await profileRequest;
      if (!profile) {
        await api.signOut();
        showLogin("Acesso não configurado");
        return;
      }
      if (!profile.active) {
        await api.signOut();
        showLogin("Acesso desativado");
        return;
      }
      state.mfa = null;
      state.profile = profile;
      // Adianta os dados da primeira tela enquanto a pessoa escolhe o ambiente.
      if (navigationItems().some((item) => item.id === "leads")) ["leads", "catalog", "metrics"].forEach((name) => api.warm([name]));
      showApp();
    } catch (error) {
      showLogin(error.message || "Não foi possível carregar o acesso.");
    } finally {
      state.booting = false;
    }
  }

  elements.loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    setLoginMessage("");
    if (!elements.loginForm.reportValidity()) return;
    setBusy(elements.loginSubmit, true, "Entrando...");
    try {
      state.passwordEntered = true;
      await api.signIn(elements.loginEmail.value.trim(), elements.loginPassword.value);
      await loadAuthenticatedApp();
    } catch (error) {
      state.passwordEntered = false;
      setLoginMessage(error.message || "E-mail ou senha inválidos.");
    } finally {
      setBusy(elements.loginSubmit, false, "Entrar");
    }
  });

  elements.mfaForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    elements.mfaMessage.textContent = "";
    const code = elements.mfaCode.value.replace(/\D/g, "");
    if (code.length !== 6 || !state.mfa) {
      elements.mfaMessage.textContent = "Digite os 6 dígitos do app autenticador.";
      return;
    }
    setBusy(elements.mfaSubmit, true, "Confirmando...");
    state.mfaVerifying = true;
    try {
      await api.verifyTotp(state.mfa.factorId, code);
      stopMfaTimer();
      state.mfa = null;
      elements.mfaForm.hidden = true;
      await loadAuthenticatedApp();
    } catch (error) {
      elements.mfaMessage.textContent = error.message || "Código inválido.";
      elements.mfaCode.select();
    } finally {
      state.mfaVerifying = false;
      setBusy(elements.mfaSubmit, false, "Confirmar");
    }
  });

  elements.mfaCancel.addEventListener("click", async () => {
    try {
      await api.signOut();
    } finally {
      showLogin("");
    }
  });

  elements.togglePassword.addEventListener("click", () => {
    const visible = elements.loginPassword.type === "text";
    elements.loginPassword.type = visible ? "password" : "text";
    elements.togglePassword.textContent = visible ? "Mostrar" : "Ocultar";
    elements.togglePassword.setAttribute("aria-label", visible ? "Mostrar senha" : "Ocultar senha");
  });

  elements.logoutButton.addEventListener("click", async () => {
    try {
      await api.signOut();
    } catch (error) {
      toast(error.message, "error");
    } finally {
      showLogin("");
    }
  });

  elements.launcherView.querySelectorAll(".launcher-card").forEach((card) => {
    card.addEventListener("click", () => {
      setEnv(card.dataset.env);
      showApp();
    });
  });

  elements.switchEnv.addEventListener("click", showLauncher);
  elements.switchEnvTop.addEventListener("click", showLauncher);

  elements.launcherLogout.addEventListener("click", async () => {
    try {
      await api.signOut();
    } catch (error) {
      toast(error.message, "error");
    } finally {
      showLogin("");
    }
  });

  elements.sidebarCollapse.addEventListener("click", () => {
    elements.appView.classList.toggle("sidebar-is-collapsed");
    const collapsed = elements.appView.classList.contains("sidebar-is-collapsed");
    elements.sidebarCollapse.setAttribute("aria-label", collapsed ? "Expandir menu" : "Recolher menu");
  });

  elements.mobileMenu.addEventListener("click", () => {
    elements.appView.classList.add("mobile-nav-open");
    elements.sidebarScrim.hidden = false;
  });

  elements.sidebarScrim.addEventListener("click", () => {
    elements.appView.classList.remove("mobile-nav-open");
    elements.sidebarScrim.hidden = true;
  });

  elements.contextClose.addEventListener("click", closePanel);

  elements.environmentLabel.textContent = config.environment + " · " + config.timeZone;
  const clockFormatter = new Intl.DateTimeFormat("pt-BR", {
    timeZone: config.timeZone,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  function updateClock() {
    elements.statusClock.textContent = clockFormatter.format(new Date());
  }
  updateClock();
  window.setInterval(updateClock, 1000);

  api.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") showLogin("");
    if (event === "SIGNED_IN" && session && !state.profile) window.setTimeout(loadAuthenticatedApp, 0);
  });

  api
    .getSession()
    .then((session) => (session ? loadAuthenticatedApp() : showLogin("")))
    .catch((error) => showLogin(error.message));
})();
