(function () {
  "use strict";

  const config = window.COREX_CONFIG;

  if (!config || !config.supabaseUrl || !config.supabaseAnonKey) {
    throw new Error("Configuração pública do Supabase não encontrada.");
  }

  if (!window.supabase || typeof window.supabase.createClient !== "function") {
    throw new Error("Biblioteca do Supabase não carregada.");
  }

  const client = window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });

  function messageFrom(error, fallback) {
    if (!error) return fallback;
    if (error.context && error.context.error) return String(error.context.error);
    return error.message || fallback;
  }

  async function signIn(email, password) {
    const result = await client.auth.signInWithPassword({ email, password });
    if (result.error) throw new Error(messageFrom(result.error, "Não foi possível entrar."));
    return result.data;
  }

  async function signOut() {
    const result = await client.auth.signOut();
    if (result.error) throw new Error(messageFrom(result.error, "Não foi possível encerrar a sessão."));
  }

  async function getSession() {
    const result = await client.auth.getSession();
    if (result.error) throw new Error(messageFrom(result.error, "Não foi possível validar a sessão."));
    return result.data.session;
  }

  async function getAccessStatus() {
    const result = await client.rpc("corex_access_status");
    if (result.error) throw new Error(messageFrom(result.error, "Não foi possível validar o acesso."));
    return result.data;
  }

  async function getAssurance() {
    const result = await client.auth.mfa.getAuthenticatorAssuranceLevel();
    if (result.error) throw new Error(messageFrom(result.error, "Não foi possível validar o segundo fator."));
    return result.data;
  }

  async function listTotpFactors() {
    const result = await client.auth.mfa.listFactors();
    if (result.error) throw new Error(messageFrom(result.error, "Não foi possível consultar o autenticador."));
    return result.data.totp || [];
  }

  // Cadastro do app autenticador. Tentativas anteriores não confirmadas são descartadas.
  async function startTotpEnrollment() {
    const listed = await client.auth.mfa.listFactors();
    if (listed.error) throw new Error(messageFrom(listed.error, "Não foi possível consultar o autenticador."));
    const pending = (listed.data.all || []).filter((factor) => factor.factor_type === "totp" && factor.status !== "verified");
    for (const factor of pending) {
      const removed = await client.auth.mfa.unenroll({ factorId: factor.id });
      if (removed.error) throw new Error(messageFrom(removed.error, "Não foi possível reiniciar o cadastro do autenticador."));
    }
    const result = await client.auth.mfa.enroll({ factorType: "totp", issuer: "COREX", friendlyName: "COREX " + Date.now() });
    if (result.error) throw new Error(messageFrom(result.error, "Não foi possível iniciar o cadastro do autenticador."));
    const qr = result.data.totp.qr_code || "";
    return {
      factorId: result.data.id,
      qrSrc: qr.startsWith("data:") ? qr : "data:image/svg+xml;charset=utf-8," + encodeURIComponent(qr),
      secret: result.data.totp.secret,
    };
  }

  async function verifyTotp(factorId, code) {
    const result = await client.auth.mfa.challengeAndVerify({ factorId, code });
    if (result.error) throw new Error("Código inválido. Confira o horário do celular e tente de novo.");
    return result.data;
  }

  async function getCurrentProfile() {
    const session = await getSession();
    if (!session || !session.user) return null;
    const result = await client
      .from("corex_profiles")
      .select("user_id, role, team_code, job_title, is_admin, permissions, active, display_name, whatsapp_phone, created_at")
      .eq("user_id", session.user.id)
      .maybeSingle();

    if (result.error) throw new Error(messageFrom(result.error, "Não foi possível carregar o perfil."));
    return result.data;
  }

  async function invokeAdmin(action, payload) {
    return invokeFunction("corex-admin-users", Object.assign({ action }, payload || {}), "A operação administrativa falhou.");
  }

  async function invokeFunction(name, body, fallback) {
    const result = await client.functions.invoke(name, { body });

    if (result.error) {
      let detail = result.error.message;
      try {
        const response = result.error.context;
        if (response && typeof response.json === "function") {
          const body = await response.json();
          if (body && body.error) detail = body.error;
        }
      } catch (_ignored) {
        detail = result.error.message;
      }
      throw new Error(detail || fallback);
    }

    if (result.data && result.data.error) throw new Error(String(result.data.error));
    return result.data;
  }

  function throwIfError(result, fallback) {
    if (result.error) throw new Error(messageFrom(result.error, fallback));
    return result.data;
  }

  // Cada tela lê tudo em uma única chamada ao banco (migration corex_screen_snapshots).
  // As funções são SECURITY INVOKER: o RLS continua limitando cada conta aos próprios dados.
  async function getSdrCatalog() {
    return throwIfError(await client.rpc("corex_catalog_snapshot"), "Não foi possível carregar os cursos e as turmas.");
  }

  function groupByLead(rows) {
    const groups = new Map();
    rows.forEach((row) => {
      const list = groups.get(row.lead_id);
      if (list) list.push(row);
      else groups.set(row.lead_id, [row]);
    });
    return groups;
  }

  async function listLeads() {
    const data = throwIfError(await client.rpc("corex_leads_snapshot"), "Não foi possível carregar os leads.");
    const leads = data.leads;
    const interests = groupByLead(data.interests);
    const followups = groupByLead(data.followups);
    const activity = new Map(data.activity.map((item) => [item.lead_id, item]));
    const tiers = new Map(data.tiers.map((item) => [item.lead_id, item]));
    const completedCourses = groupByLead(data.courses);
    return leads.map((lead) => {
      const last = activity.get(lead.id);
      return {
        ...lead,
        interests: interests.get(lead.id) || [],
        open_followups: followups.get(lead.id) || [],
        last_interaction: last ? { lead_id: lead.id, occurred_at: last.last_occurred_at, direction: last.last_direction } : null,
        has_outbound_interaction: Boolean(last && last.has_outbound),
        tier: tiers.get(lead.id) || { tier: "normal", trainings_count: 0 },
        completed_courses: completedCourses.get(lead.id) || [],
      };
    });
  }

  async function getLead(leadId) {
    const data = throwIfError(await client.rpc("corex_lead_snapshot", { p_lead: leadId }), "Não foi possível carregar a ficha.");
    if (!data.lead) throw new Error("Lead não encontrado.");
    return { ...data, tier: data.tier || { tier: "normal", trainings_count: 0 } };
  }

  async function findDuplicateLead(phone, email) {
    if (phone) {
      const result = await client.from("corex_leads").select("id, name").eq("phone", phone).maybeSingle();
      if (result.error) throw new Error(messageFrom(result.error, "Não foi possível verificar o telefone."));
      if (result.data) return result.data;
    }
    if (email) {
      const result = await client.from("corex_leads").select("id, name").ilike("email", email).maybeSingle();
      if (result.error) throw new Error(messageFrom(result.error, "Não foi possível verificar o e-mail."));
      if (result.data) return result.data;
    }
    return null;
  }

  async function createLead(payload, interest, followups) {
    const result = await client.from("corex_leads").insert(payload).select("*").single();
    const lead = throwIfError(result, "Não foi possível criar o lead.");
    try {
      if (interest && interest.course_id) {
        throwIfError(await client.from("corex_interests").insert({ ...interest, lead_id: lead.id }), "Não foi possível salvar o interesse.");
      }
      if (followups && followups.length) {
        throwIfError(
          await client.from("corex_followups").insert(followups.map((item) => ({ ...item, lead_id: lead.id }))),
          "Não foi possível criar o retorno.",
        );
      }
      return lead;
    } catch (error) {
      throw new Error(error.message + " O lead foi criado; abra a ficha para concluir o cadastro.");
    }
  }

  async function updateLead(leadId, changes) {
    const result = await client.from("corex_leads").update(changes).eq("id", leadId).select("*").single();
    if (result.error && String(result.error.message).includes("corex_leads_email_uq")) throw new Error("Este e-mail já está cadastrado em outro lead.");
    return throwIfError(result, "Não foi possível atualizar o lead.");
  }

  async function addInteraction(payload) {
    const interaction = throwIfError(await client.from("corex_interactions").insert(payload).select("*").single(), "Não foi possível registrar a interação.");
    if (payload.direction === "in") {
      throwIfError(
        await client.from("corex_followups").update({ status: "cancelado" }).eq("lead_id", payload.lead_id).eq("type", "sem_resposta").eq("status", "aberto"),
        "A interação foi salva, mas a sequência não pôde ser cancelada.",
      );
    }
    return interaction;
  }

  async function addFollowups(items) {
    return throwIfError(await client.from("corex_followups").insert(items).select("*"), "Não foi possível criar o retorno.");
  }

  async function updateFollowup(id, changes) {
    return throwIfError(await client.from("corex_followups").update(changes).eq("id", id).select("*").single(), "Não foi possível atualizar o retorno.");
  }

  async function updateInterest(id, changes) {
    return throwIfError(await client.from("corex_interests").update(changes).eq("id", id).select("*").single(), "Não foi possível atualizar o interesse.");
  }

  // Fechamento do ano: a RLS só devolve linhas para administradores.
  async function getYearClosing() {
    const [saleResult, receiptResult] = await Promise.all([
      client.from("corex_year_sales").select("id, fiscal_year, line, product, customer_name, lead_id, status, certificates"),
      client.from("corex_year_receipts").select("id, fiscal_year, line, customer_name, lead_id, received_on, amount, source, evidence, note"),
    ]);
    return {
      sales: throwIfError(saleResult, "Não foi possível carregar as vendas do ano.") || [],
      receipts: throwIfError(receiptResult, "Não foi possível carregar os recebimentos do ano.") || [],
    };
  }

  async function updateYearReceipt(id, changes) {
    const payload = { ...changes, updated_at: new Date().toISOString() };
    return throwIfError(await client.from("corex_year_receipts").update(payload).eq("id", id).select("id").single(), "Não foi possível salvar o lançamento.");
  }

  async function listClassActions(classId) {
    return throwIfError(await client.from("corex_class_actions").select("id, start_on, end_on, title, detail, done_at").eq("class_id", classId).order("start_on"), "Não foi possível carregar o plano de ação.") || [];
  }

  async function setClassActionDone(id, done) {
    const session = await client.auth.getUser();
    const userId = session.data && session.data.user ? session.data.user.id : null;
    const changes = done ? { done_at: new Date().toISOString(), done_by: userId } : { done_at: null, done_by: null };
    return throwIfError(await client.from("corex_class_actions").update(changes).eq("id", id).select("id, done_at").single(), "Não foi possível salvar o passo.");
  }

  async function getClassAgenda() {
    const [classResult, courseResult] = await Promise.all([
      client.from("corex_classes").select("*").order("start_date", { ascending: true, nullsFirst: false }),
      client.from("corex_courses").select("id, title, active").order("title"),
    ]);
    return {
      classes: throwIfError(classResult, "Não foi possível carregar as turmas.") || [],
      courses: throwIfError(courseResult, "Não foi possível carregar os cursos.") || [],
    };
  }

  // Tela Turma: alunos (pagamento confirmado na turma), interessados e ofertas aceitas.
  // A RLS de corex_leads decide quem cada conta enxerga.
  async function getClassRoster(classId) {
    const [studentResult, interestResult, offerResult] = await Promise.all([
      client.from("corex_leads").select("id, name, stage, temperature, owner_id, paid_at").eq("converted_class_id", classId).order("name"),
      client.from("corex_interests").select("lead_id").eq("class_id", classId),
      client.from("corex_offers").select("lead_id, payment_method, price, status, created_at").eq("class_id", classId).eq("status", "aceita").order("created_at", { ascending: false }),
    ]);
    const students = throwIfError(studentResult, "Não foi possível carregar os alunos da turma.") || [];
    const interestIds = [...new Set((throwIfError(interestResult, "Não foi possível carregar os interessados.") || []).map((item) => item.lead_id))];
    const studentIds = new Set(students.map((item) => item.id));
    const pendingIds = interestIds.filter((id) => !studentIds.has(id));
    let interested = [];
    if (pendingIds.length) {
      interested = throwIfError(await client.from("corex_leads").select("id, name, stage, temperature, owner_id").in("id", pendingIds).order("name"), "Não foi possível carregar os interessados.") || [];
    }
    return { students, interested, offers: throwIfError(offerResult, "Não foi possível carregar as ofertas da turma.") || [] };
  }

  async function setLeadOutcome(leadId, classId, paidAt) {
    return throwIfError(await client.rpc("corex_set_lead_outcome", { p_lead: leadId, p_class: classId, p_paid_at: paidAt }), "Não foi possível incluir o aluno na turma.");
  }

  async function createClass(payload) {
    return throwIfError(await client.from("corex_classes").insert(payload).select("*").single(), "Não foi possível criar a turma.");
  }

  async function updateClass(id, changes) {
    return throwIfError(await client.from("corex_classes").update(changes).eq("id", id).select("*").single(), "Não foi possível atualizar a turma.");
  }

  async function addObjection(payload) {
    return throwIfError(await client.from("corex_objections").insert(payload).select("*").single(), "Não foi possível registrar a objeção.");
  }

  async function addCompletedCourse(payload) {
    // O banco só libera alterar completed_at (004); upsert tentaria regravar lead_id e course_id e seria recusado.
    const inserted = await client.from("corex_lead_courses").insert(payload).select("*");
    if (inserted.error && inserted.error.code === "23505") {
      return throwIfError(await client.from("corex_lead_courses").update({ completed_at: payload.completed_at || null }).eq("lead_id", payload.lead_id).eq("course_id", payload.course_id).select("*"), "Não foi possível registrar o curso feito.");
    }
    return throwIfError(inserted, "Não foi possível registrar o curso feito.");
  }

  async function addInterest(payload) {
    return throwIfError(await client.from("corex_interests").insert(payload).select("*").single(), "Não foi possível registrar o interesse.");
  }

  async function handoffToCloser(leadId, closerId, note) {
    return throwIfError(await client.rpc("corex_handoff_to_closer", { p_lead: leadId, p_closer: closerId, p_note: note || null }), "Não foi possível passar o lead ao Closer.");
  }

  async function createOffer(payload) {
    return throwIfError(await client.rpc("corex_create_offer", {
      p_lead: payload.leadId,
      p_course: payload.courseId,
      p_class: payload.classId,
      p_method: payload.method,
      p_valid_until: payload.validUntil,
    }), "Não foi possível criar a oferta.");
  }

  async function markOfferSent(offerId) {
    return throwIfError(await client.rpc("corex_mark_offer_sent", { p_offer: offerId }), "Não foi possível registrar o envio.");
  }

  async function acceptOffer(offerId, paymentDueDate) {
    return throwIfError(await client.rpc("corex_accept_offer", {
      p_offer: offerId,
      p_payment_due_date: paymentDueDate,
    }), "Não foi possível registrar o aceite.");
  }

  async function recordPaymentReceipt(paymentId, note) {
    return throwIfError(await client.rpc("corex_record_payment_receipt", {
      p_payment: paymentId,
      p_note: note || null,
    }), "Não foi possível registrar o comprovante.");
  }

  async function confirmPayment(paymentId, note) {
    return throwIfError(await client.rpc("corex_confirm_payment", {
      p_payment: paymentId,
      p_note: note || null,
    }), "Não foi possível confirmar o pagamento.");
  }

  async function listPayments() {
    const paymentResult = await client.from("corex_payments_manual").select("*").order("payment_due_date", { ascending: true });
    const payments = throwIfError(paymentResult, "Não foi possível carregar os pagamentos.") || [];
    if (!payments.length) return [];
    const leadIds = [...new Set(payments.map((item) => item.lead_id))];
    const offerIds = [...new Set(payments.map((item) => item.offer_id))];
    const [leadResult, offerResult] = await Promise.all([
      client.from("corex_leads").select("id, name, email, phone, stage").in("id", leadIds),
      client.from("corex_offers").select("*").in("id", offerIds),
    ]);
    const leads = throwIfError(leadResult, "Não foi possível carregar os leads dos pagamentos.") || [];
    const offers = throwIfError(offerResult, "Não foi possível carregar as ofertas dos pagamentos.") || [];
    return payments.map((payment) => ({
      ...payment,
      lead: leads.find((lead) => lead.id === payment.lead_id) || null,
      offer: offers.find((offer) => offer.id === payment.offer_id) || null,
    }));
  }

  async function getGoalMetrics() {
    return throwIfError(await client.rpc("corex_goal_metrics"), "Não foi possível calcular as metas.");
  }

  async function listWhatsappConversations() {
    return throwIfError(await client.rpc("corex_inbox_snapshot"), "Não foi possível carregar as conversas.") || [];
  }

  async function getWhatsappConversation(leadId) {
    const [leadResult, interactionResult, messageResult, mediaResult] = await Promise.all([
      client.from("corex_leads").select("id, name, phone, stage, owner_id, owner_role").eq("id", leadId).single(),
      client.from("corex_interactions").select("id, direction, author_id, body, wa_message_id, occurred_at")
        .eq("lead_id", leadId).eq("channel", "whatsapp").order("occurred_at", { ascending: false }).limit(300),
      client.from("corex_whatsapp_messages").select("id, interaction_id, wa_message_id, origin, author_id, status, error_title, created_at")
        .eq("lead_id", leadId).order("created_at", { ascending: false }).limit(300),
      client.from("corex_whatsapp_media").select("id, interaction_id, media_type, file_name, caption, storage_path, status")
        .eq("lead_id", leadId),
    ]);
    return {
      lead: throwIfError(leadResult, "Lead não encontrado."),
      interactions: (throwIfError(interactionResult, "Não foi possível carregar a conversa.") || []).reverse(),
      messages: throwIfError(messageResult, "Não foi possível carregar os status.") || [],
      media: throwIfError(mediaResult, "Não foi possível carregar os anexos.") || [],
    };
  }

  async function sendWhatsappTemplate(payload) {
    return invokeFunction("corex-whatsapp-template-send", payload, "Não foi possível enviar o modelo.");
  }

  async function sendWhatsappMessage(leadId, body) {
    return invokeFunction("corex-whatsapp-send", { lead_id: leadId, body }, "Não foi possível enviar a mensagem.");
  }

  async function getWhatsappAiState(leadId) {
    const rows = throwIfError(await client.rpc("corex_whatsapp_ai_get", { p_lead: leadId }), "Não foi possível carregar o atendimento do Jonas.") || [];
    return rows[0] || null;
  }

  async function setWhatsappAiState(leadId, mode, reason) {
    return throwIfError(await client.rpc("corex_whatsapp_ai_set", { p_lead: leadId, p_mode: mode, p_reason: reason || null }), "Não foi possível alterar o atendimento do Jonas.");
  }

  async function getWhatsappMediaUrl(path) {
    const result = await client.storage.from("corex-whatsapp-media").createSignedUrl(path, 300);
    return throwIfError(result, "Não foi possível abrir o anexo.").signedUrl;
  }

  async function getWhatsappSummary() {
    return throwIfError(await client.rpc("corex_whatsapp_cost_summary"), "Não foi possível carregar o consumo do WhatsApp.");
  }

  async function getWhatsappPanel(filters) {
    return throwIfError(await client.rpc("corex_whatsapp_panel", {
      p_days: filters.days || null,
      p_role: filters.role || null,
      p_class: filters.classId || null,
    }), "Não foi possível carregar o painel de mensagens.");
  }

  async function listClasses() {
    return throwIfError(await client.from("corex_classes").select("id, name, status").order("start_date", { ascending: false }), "Não foi possível carregar as turmas.") || [];
  }

  async function suggestCopilot(payload) {
    return invokeFunction("corex-ai", payload, "O copiloto não respondeu.");
  }

  async function getAiSummary() {
    return throwIfError(await client.rpc("corex_ai_summary"), "Não foi possível carregar o consumo do copiloto.");
  }

  async function setAiLimit(limit, blocked) {
    return throwIfError(await client.rpc("corex_set_ai_limit", { p_limit: limit, p_blocked: blocked }), "Não foi possível salvar o limite do copiloto.");
  }

  async function setWhatsappLimit(limit, blocked) {
    return throwIfError(await client.rpc("corex_set_whatsapp_limit", { p_limit: limit, p_blocked: blocked }), "Não foi possível salvar o limite.");
  }

  function subscribeWhatsapp(onChange) {
    const channel = client
      .channel("corex-whatsapp-" + Date.now())
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "corex_interactions", filter: "channel=eq.whatsapp" }, (event) => onChange(event.new || {}))
      .on("postgres_changes", { event: "*", schema: "public", table: "corex_whatsapp_messages" }, (event) => onChange(event.new || {}))
      .subscribe();
    return () => client.removeChannel(channel);
  }

  async function listBoards() {
    return throwIfError(await client.from("corex_boards").select("id, name, owner_id, kind, created_at, updated_at").order("updated_at", { ascending: false }), "Não foi possível carregar os quadros.");
  }

  async function createBoard(name) {
    return throwIfError(await client.from("corex_boards").insert({ name: name || "Quadro sem título" }).select("id, name, owner_id, created_at, updated_at").single(), "Não foi possível criar o quadro.");
  }

  // Fluxo (kind "fluxo"): criação restrita ao Founder pela política de acesso do banco.
  async function createFlow(name) {
    return throwIfError(await client.from("corex_boards").insert({ name: name || "Fluxo sem título", kind: "fluxo" }).select("id, name, owner_id, created_at, updated_at").single(), "Não foi possível criar o fluxo.");
  }

  async function renameBoard(boardId, name) {
    return throwIfError(await client.from("corex_boards").update({ name }).eq("id", boardId).select("id, name").single(), "Não foi possível renomear o quadro.");
  }

  async function deleteBoard(boardId) {
    return throwIfError(await client.from("corex_boards").delete().eq("id", boardId), "Não foi possível excluir o quadro.");
  }

  async function getBoard(boardId) {
    const session = await getSession();
    const userId = session && session.user ? session.user.id : null;
    const [board, objects, viewport, role] = await Promise.all([
      client.from("corex_boards").select("id, name, owner_id, kind, created_at, updated_at").eq("id", boardId).maybeSingle(),
      client.from("corex_board_objects").select("*").eq("board_id", boardId).order("z_index"),
      client.from("corex_board_viewports").select("x, y, zoom").eq("board_id", boardId).eq("user_id", userId).maybeSingle(),
      client.rpc("corex_board_role", { p_board: boardId }),
    ]);
    const boardData = throwIfError(board, "Não foi possível abrir o quadro.");
    if (!boardData) throw new Error("Quadro não encontrado ou sem acesso.");
    return {
      board: boardData,
      objects: throwIfError(objects, "Não foi possível carregar os objetos do quadro."),
      viewport: throwIfError(viewport, "Não foi possível carregar a posição do quadro."),
      role: throwIfError(role, "Não foi possível verificar o acesso ao quadro."),
      userId,
    };
  }

  async function saveBoardObjects(upserts, deletes) {
    if (upserts && upserts.length) throwIfError(await client.from("corex_board_objects").upsert(upserts, { onConflict: "id" }), "Não foi possível salvar o quadro.");
    if (deletes && deletes.length) throwIfError(await client.from("corex_board_objects").delete().in("id", deletes), "Não foi possível salvar o quadro.");
  }

  async function saveBoardViewport(boardId, viewport) {
    return throwIfError(await client.from("corex_board_viewports").upsert({ board_id: boardId, x: viewport.x, y: viewport.y, zoom: viewport.zoom }, { onConflict: "board_id,user_id" }), "Não foi possível salvar a posição do quadro.");
  }

  // Mapa mental (docs/24-mapa-mental.md). Criação somente pelo Founder, conferida no banco.
  async function createMindmap(name, rootText) {
    return throwIfError(await client.rpc("corex_create_mindmap", { p_name: name || "Mapa sem título", p_root_text: rootText || null }), "Não foi possível criar o mapa mental.");
  }

  async function getMindmap(boardId) {
    const session = await getSession();
    const userId = session && session.user ? session.user.id : null;
    const [board, nodes, viewport, role] = await Promise.all([
      client.from("corex_boards").select("id, name, owner_id, kind, created_at, updated_at").eq("id", boardId).maybeSingle(),
      client.from("corex_mindmap_nodes").select("id, parent_id, sort_order, side, text, note, color, bold, font, font_size, collapsed, markers").eq("board_id", boardId),
      client.from("corex_board_viewports").select("x, y, zoom").eq("board_id", boardId).eq("user_id", userId).maybeSingle(),
      client.rpc("corex_board_role", { p_board: boardId }),
    ]);
    const boardData = throwIfError(board, "Não foi possível abrir o mapa.");
    if (!boardData || boardData.kind !== "mapa") throw new Error("Mapa não encontrado ou sem acesso.");
    return {
      board: boardData,
      nodes: throwIfError(nodes, "Não foi possível carregar os tópicos do mapa.") || [],
      viewport: throwIfError(viewport, "Não foi possível carregar a posição do mapa."),
      role: throwIfError(role, "Não foi possível verificar o acesso ao mapa."),
      userId,
    };
  }

  // Grava primeiro os tópicos novos e alterados, depois as exclusões: um tópico que saiu
  // de um ramo excluído já está no pai novo quando o ramo é apagado.
  async function saveMindmapNodes(upserts, deletes) {
    if (upserts && upserts.length) throwIfError(await client.from("corex_mindmap_nodes").upsert(upserts, { onConflict: "id" }), "Não foi possível salvar o mapa.");
    if (deletes && deletes.length) throwIfError(await client.from("corex_mindmap_nodes").delete().in("id", deletes), "Não foi possível salvar o mapa.");
  }

  const BOARD_IMAGE_BUCKET = "corex-board-images";

  async function uploadBoardImage(boardId, file) {
    const ext = ({ "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/svg+xml": "svg", "image/webp": "webp" })[file.type] || "img";
    const id = window.crypto && window.crypto.randomUUID ? window.crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2);
    const path = boardId + "/" + id + "." + ext;
    const result = await client.storage.from(BOARD_IMAGE_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
    if (result.error) throw new Error("Não foi possível enviar a imagem.");
    return path;
  }

  async function signBoardImages(paths) {
    const result = await client.storage.from(BOARD_IMAGE_BUCKET).createSignedUrls(paths, 60 * 60 * 12);
    if (result.error) throw new Error("Não foi possível carregar as imagens do quadro.");
    const urls = {};
    (result.data || []).forEach((item) => { if (item.signedUrl && item.path) urls[item.path] = item.signedUrl; });
    return urls;
  }

  function onAuthStateChange(callback) {
    return client.auth.onAuthStateChange(callback);
  }

  async function listNotes() {
    return throwIfError(await client.from("corex_notes")
      .select("id, title, body, topic, transcript, audio_path, created_at, updated_at, lead:corex_leads(id, name), board:corex_boards(id, name)")
      .order("updated_at", { ascending: false }).limit(500), "Não foi possível carregar as notas.") || [];
  }

  async function updateNote(id, changes) {
    return throwIfError(await client.from("corex_notes").update({ ...changes, updated_at: new Date().toISOString() }).eq("id", id).select("id").single(), "Não foi possível salvar a nota.");
  }

  async function deleteNote(note) {
    throwIfError(await client.from("corex_notes").delete().eq("id", note.id).select("id").single(), "Não foi possível excluir a nota.");
    if (!note.audio_path) return;
    const others = throwIfError(await client.from("corex_notes").select("id").eq("audio_path", note.audio_path).limit(1), "A nota foi excluída, mas não o áudio.");
    if (!others.length) throwIfError(await client.storage.from("corex-note-audio").remove([note.audio_path]), "A nota foi excluída, mas não o áudio.");
  }

  async function getNoteAudioUrl(path) {
    const result = await client.storage.from("corex-note-audio").createSignedUrl(path, 3600);
    return throwIfError(result, "Não foi possível abrir o áudio.").signedUrl;
  }

  // CRM do ambiente A&M: schema "am" do mesmo projeto, com a mesma sessão de login.
  const am = client.schema("am");

  async function listAmLeads() {
    return throwIfError(await am.from("leads").select("*").order("updated_at", { ascending: false }), "Não foi possível carregar os leads do A&M.") || [];
  }

  async function createAmLead(payload) {
    return throwIfError(await am.from("leads").insert(payload).select("*").single(), "Não foi possível criar o lead.");
  }

  async function updateAmLead(id, changes) {
    return throwIfError(await am.from("leads").update(changes).eq("id", id).select("*").single(), "Não foi possível atualizar o lead.");
  }

  async function deleteAmLead(id) {
    const result = await am.from("leads").delete().eq("id", id);
    if (result.error && result.error.code === "23503") throw new Error("Este lead tem venda registrada e não pode ser excluído.");
    return throwIfError(result, "Não foi possível excluir o lead.");
  }

  async function listAmOwners() {
    return throwIfError(await am.from("donos").select("*").order("nome"), "Não foi possível carregar os donos de leads.") || [];
  }

  async function saveAmOwner(id, payload) {
    const query = id ? am.from("donos").update(payload).eq("id", id) : am.from("donos").insert(payload);
    return throwIfError(await query.select("*").single(), "Não foi possível salvar o cadastro.");
  }

  async function listAmSales() {
    return throwIfError(await am.from("vendas").select("*").order("data_venda"), "Não foi possível carregar as vendas.") || [];
  }

  async function saveAmSale(id, payload) {
    const query = id ? am.from("vendas").update(payload).eq("id", id) : am.from("vendas").insert(payload);
    return throwIfError(await query.select("*").single(), "Não foi possível salvar a venda.");
  }

  // Memória das leituras. Vale só na aba aberta, nunca vai para o disco e é apagada ao sair.
  // A tela abre com o que já está na memória e confere o banco em segundo plano.
  const FRESH_MS = 20000; // até aqui não consulta de novo
  const KEEP_MS = 600000; // depois disso espera o banco antes de mostrar
  const memory = new Map();
  let screenKeys = new Set();
  let onChanged = null;
  let warmTimer = null;

  function load(key, loader) {
    const known = memory.get(key);
    if (known && known.pending) return known.pending;
    const entry = known || {};
    memory.set(key, entry);
    entry.pending = loader()
      .then((data) => {
        const text = JSON.stringify(data === undefined ? null : data);
        // Se um salvamento apagou esta entrada no meio do caminho, o resultado não fica guardado.
        if (memory.get(key) === entry) {
          const changed = entry.text !== undefined && entry.text !== text;
          entry.text = text;
          entry.at = Date.now();
          if (changed && screenKeys.has(key) && onChanged) onChanged();
        }
        return text;
      })
      .catch((error) => {
        if (memory.get(key) === entry && entry.text === undefined) memory.delete(key);
        throw error;
      })
      .finally(() => { entry.pending = null; });
    return entry.pending;
  }

  // Cada leitura devolve uma cópia: alterar o objeto na tela não altera a memória.
  async function read(key, loader, freshMs) {
    screenKeys.add(key);
    const entry = memory.get(key);
    const age = entry && entry.text !== undefined ? Date.now() - entry.at : Infinity;
    if (age > KEEP_MS) return JSON.parse(await load(key, loader));
    if (age > (freshMs || FRESH_MS)) load(key, loader).catch(() => {});
    return JSON.parse(entry.text);
  }

  function forget(prefixes) {
    [...memory.keys()].forEach((key) => {
      if (!prefixes || prefixes.some((prefix) => key.startsWith(prefix))) memory.delete(key);
    });
  }

  const LEAD_DATA = ["leads", "lead:", "metrics", "inbox", "thread:", "payments", "roster:", "closing"];
  const CLASS_DATA = LEAD_DATA.concat(["catalog", "agenda", "classes", "actions:"]);

  // Salvar apaga da memória o que pode ter mudado, mesmo se der erro no meio.
  function saving(action, prefixes) {
    return async (...args) => {
      try {
        return await action(...args);
      } finally {
        const hadLeads = memory.has("leads") && prefixes.includes("leads");
        forget(prefixes);
        if (hadLeads) {
          window.clearTimeout(warmTimer);
          warmTimer = window.setTimeout(() => warm(["leads", "metrics"]), 800);
        }
      }
    };
  }

  const reads = {
    leads: () => read("leads", listLeads),
    catalog: () => read("catalog", getSdrCatalog, 300000),
    metrics: () => read("metrics", getGoalMetrics),
    inbox: () => read("inbox", listWhatsappConversations),
    payments: () => read("payments", listPayments),
    agenda: () => read("agenda", getClassAgenda),
    closing: () => read("closing", getYearClosing),
    classes: () => read("classes", listClasses, 300000),
    boards: () => read("boards", listBoards),
    notes: () => read("notes", listNotes),
    amLeads: () => read("am", listAmLeads),
    amOwners: () => read("am-donos", listAmOwners),
    amSales: () => read("am-vendas", listAmSales),
    lead: (id) => read("lead:" + id, () => getLead(id)),
  };

  // Adianta leituras uma por vez, sem contar como leitura da tela aberta.
  async function warm(names, id) {
    for (const name of names) {
      const before = screenKeys;
      screenKeys = new Set(before);
      const pending = reads[name](id);
      screenKeys = before;
      try { await pending; } catch (_error) { /* a própria tela mostra o erro ao abrir */ }
    }
  }

  function subscribeWhatsappFresh(onChange) {
    return subscribeWhatsapp((row) => {
      forget(["inbox", "thread:", "leads", "lead:"]);
      onChange(row);
    });
  }

  window.CorexApi = Object.freeze({
    listAmLeads: reads.amLeads,
    createAmLead: saving(createAmLead, ["am"]),
    updateAmLead: saving(updateAmLead, ["am"]),
    deleteAmLead: saving(deleteAmLead, ["am"]),
    listAmOwners: reads.amOwners,
    saveAmOwner: saving(saveAmOwner, ["am"]),
    listAmSales: reads.amSales,
    saveAmSale: saving(saveAmSale, ["am"]),
    signIn,
    signOut,
    getSession,
    getCurrentProfile,
    getAccessStatus,
    getAssurance,
    listTotpFactors,
    startTotpEnrollment,
    verifyTotp,
    listUsers: () => read("users", () => invokeAdmin("list")),
    createUser: saving((payload) => invokeAdmin("create", payload), ["users", "catalog"]),
    updateUser: saving((payload) => invokeAdmin("update", payload), ["users", "catalog"]),
    resetUserPassword: saving((payload) => invokeAdmin("reset_password", payload), ["users"]),
    resetUserMfa: saving((payload) => invokeAdmin("reset_mfa", payload), ["users"]),
    getSdrCatalog: reads.catalog,
    listLeads: reads.leads,
    getLead: reads.lead,
    findDuplicateLead,
    createLead: saving(createLead, LEAD_DATA),
    updateLead: saving(updateLead, LEAD_DATA),
    addInteraction: saving(addInteraction, LEAD_DATA),
    addFollowups: saving(addFollowups, LEAD_DATA),
    updateFollowup: saving(updateFollowup, LEAD_DATA),
    addObjection: saving(addObjection, LEAD_DATA),
    addCompletedCourse: saving(addCompletedCourse, LEAD_DATA),
    addInterest: saving(addInterest, LEAD_DATA),
    updateInterest: saving(updateInterest, LEAD_DATA),
    getYearClosing: reads.closing,
    updateYearReceipt: saving(updateYearReceipt, LEAD_DATA),
    listClassActions: (id) => read("actions:" + id, () => listClassActions(id)),
    setClassActionDone: saving(setClassActionDone, ["actions:"]),
    getClassAgenda: reads.agenda,
    getClassRoster: (id) => read("roster:" + id, () => getClassRoster(id)),
    setLeadOutcome: saving(setLeadOutcome, LEAD_DATA),
    createClass: saving(createClass, CLASS_DATA),
    updateClass: saving(updateClass, CLASS_DATA),
    handoffToCloser: saving(handoffToCloser, LEAD_DATA),
    createOffer: saving(createOffer, LEAD_DATA),
    markOfferSent: saving(markOfferSent, LEAD_DATA),
    acceptOffer: saving(acceptOffer, LEAD_DATA),
    recordPaymentReceipt: saving(recordPaymentReceipt, LEAD_DATA),
    confirmPayment: saving(confirmPayment, LEAD_DATA),
    listPayments: reads.payments,
    getGoalMetrics: reads.metrics,
    listWhatsappConversations: reads.inbox,
    getWhatsappConversation: (id) => read("thread:" + id, () => getWhatsappConversation(id)),
    sendWhatsappMessage: saving(sendWhatsappMessage, LEAD_DATA.concat(["wa-"])),
    sendWhatsappTemplate: saving(sendWhatsappTemplate, LEAD_DATA.concat(["wa-"])),
    getWhatsappAiState,
    setWhatsappAiState,
    getWhatsappMediaUrl,
    getWhatsappSummary: () => read("wa-summary", getWhatsappSummary, 300000),
    getWhatsappPanel: (filters) => read("wa-panel:" + JSON.stringify(filters), () => getWhatsappPanel(filters)),
    listClasses: reads.classes,
    setWhatsappLimit: saving(setWhatsappLimit, ["wa-"]),
    suggestCopilot: saving(suggestCopilot, ["ai-"]),
    getAiSummary: () => read("ai-summary", getAiSummary),
    setAiLimit: saving(setAiLimit, ["ai-"]),
    subscribeWhatsapp: subscribeWhatsappFresh,
    listNotes: reads.notes,
    updateNote: saving(updateNote, ["notes"]),
    deleteNote: saving(deleteNote, ["notes"]),
    getNoteAudioUrl,
    listBoards: reads.boards,
    createMindmap: saving(createMindmap, ["boards"]),
    getMindmap,
    saveMindmapNodes: saving(saveMindmapNodes, ["boards"]),
    createBoard: saving(createBoard, ["boards"]),
    createFlow: saving(createFlow, ["boards"]),
    renameBoard: saving(renameBoard, ["boards"]),
    deleteBoard: saving(deleteBoard, ["boards"]),
    getBoard,
    saveBoardObjects: saving(saveBoardObjects, ["boards"]),
    saveBoardViewport,
    uploadBoardImage,
    signBoardImages,
    onAuthStateChange,
    warm,
    forgetAll: () => { window.clearTimeout(warmTimer); forget(); },
    startScreen: () => { screenKeys = new Set(); },
    onDataChanged: (callback) => { onChanged = callback; },
  });
})();
