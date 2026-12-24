/* Drop de Ofertas — controle de notificações + mensagens do tracker.
   O admin liga/desliga tipos de novidade, manda notificação personalizada
   pro sino do site e edita as mensagens prontas do tracker.
   Persistência: linhas __notificacoes__ / __mensagens__ na ofertas_site
   (leitura pública, escrita só admin pelo RLS). */
(function () {
  const CFG = window.DROP_SUPABASE || {};
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const sessao = () => { try { return JSON.parse(localStorage.getItem("drop:sessao") || "null"); } catch { return null; } };
  async function api(path, opcoes = {}) {
    const s = sessao();
    const r = await fetch(CFG.url + "/rest/v1/" + path, {
      ...opcoes,
      headers: {
        apikey: CFG.publishableKey,
        Authorization: "Bearer " + (s?.access_token || CFG.publishableKey),
        "Content-Type": "application/json",
        Prefer: "return=representation",
        ...(opcoes.headers || {}),
      },
    });
    const dados = await r.json().catch(() => null);
    if (!r.ok) throw new Error(dados?.message || "Erro (" + r.status + ")");
    return dados;
  }
  async function salvarConfig(id, valor, link) {
    await api("ofertas_site", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify({
        id, titulo: JSON.stringify(valor), preco: null, link,
        categoria: "Outros", loja: "mercadolivre", status: "oculta", responsavel: "",
      }),
    });
  }

  let montado = false;
  let config = { produtoNovo: true, cupomNovo: true, personalizadas: [] };

  async function desenharNotificacoes() {
    const corpo = document.querySelector("#notificacoes-corpo");
    if (!corpo) return;
    const salva = window.dropCarregarConfig ? await window.dropCarregarConfig("__notificacoes__") : null;
    if (salva && typeof salva === "object") config = { ...config, ...salva };
    if (!Array.isArray(config.personalizadas)) config.personalizadas = [];
    const lista = [...config.personalizadas].reverse();
    corpo.innerHTML = `
      <p class="muted" style="margin-top:0">Controla o que aparece no sino de novidades do site. Produto ainda na fila do servidor <strong>nunca</strong> gera notificação — só oferta pronta.</p>
      <label class="dash-toggle"><input type="checkbox" id="nt-produto" ${config.produtoNovo === false ? "" : "checked"}>
        <span><strong>Produto novo</strong><small>Avisar quando entrar oferta nova no site</small></span></label>
      <label class="dash-toggle"><input type="checkbox" id="nt-cupom" ${config.cupomNovo === false ? "" : "checked"}>
        <span><strong>Cupom novo</strong><small>Avisar quando entrar cupom novo</small></span></label>
      <p class="muted" id="nt-status"></p>
      <h3 style="color:#fff;margin:22px 0 10px">Mandar notificação personalizada</h3>
      <div class="form-grid">
        <div class="field"><label>Título</label><input id="nt-titulo" maxlength="80" placeholder="Ex.: Chegou reposição!"></div>
        <div class="field"><label>Texto</label><input id="nt-texto" maxlength="140" placeholder="Ex.: Os mais pedidos voltaram pro site"></div>
        <div class="field"><label>Link ao tocar (opcional)</label><input id="nt-link" placeholder="https://... ou cupons.html"></div>
      </div>
      <button class="btn-main" id="nt-enviar" type="button" style="width:auto;padding:12px 26px;margin-top:10px">Enviar pro sino do site</button>
      <h3 style="color:#fff;margin:22px 0 10px">Notificações enviadas</h3>
      ${lista.length ? `<table><thead><tr><th>Título</th><th>Texto</th><th>Quando</th><th></th></tr></thead><tbody>
        ${lista.map((p) => `<tr><td><strong>${esc(p.titulo)}</strong>${p.ativa === false ? ' <span class="badge">desligada</span>' : ""}</td>
          <td class="muted">${esc(p.texto || "")}</td>
          <td class="muted">${p.criadaEm ? new Date(p.criadaEm).toLocaleString("pt-BR") : ""}</td>
          <td style="white-space:nowrap">
            <button class="mini" data-nt-alternar="${esc(p.id)}" type="button">${p.ativa === false ? "Religar" : "Desligar"}</button>
            <button class="mini" data-nt-apagar="${esc(p.id)}" type="button">Apagar</button></td></tr>`).join("")}
        </tbody></table>`
      : '<p class="muted">Nenhuma notificação personalizada enviada ainda.</p>'}`;

    const status = corpo.querySelector("#nt-status");
    async function salvar(msg) {
      try {
        await salvarConfig("__notificacoes__", config, "https://drop.local/notificacoes");
        status.textContent = msg || "Salvo. O site já respeita essa configuração.";
      } catch (e) { status.textContent = "Deu erro ao salvar: " + e.message; }
    }
    corpo.querySelector("#nt-produto").onchange = (e) => { config.produtoNovo = e.target.checked; salvar(e.target.checked ? "Produto novo: avisando." : "Produto novo: sem aviso."); };
    corpo.querySelector("#nt-cupom").onchange = (e) => { config.cupomNovo = e.target.checked; salvar(e.target.checked ? "Cupom novo: avisando." : "Cupom novo: sem aviso."); };
    corpo.querySelector("#nt-enviar").onclick = async () => {
      const titulo = corpo.querySelector("#nt-titulo").value.trim();
      const texto = corpo.querySelector("#nt-texto").value.trim();
      let link = corpo.querySelector("#nt-link").value.trim();
      if (!titulo) { status.textContent = "Escreve pelo menos o título."; return; }
      if (link && !/^https:\/\//i.test(link) && !/^[a-z0-9._-]+\.html/i.test(link)) {
        status.textContent = "Link precisa começar com https:// ou ser uma página do site (ex.: cupons.html)."; return;
      }
      config.personalizadas = [...config.personalizadas, {
        id: "nt-" + Date.now().toString(36), titulo, texto, link,
        criadaEm: new Date().toISOString(), ativa: true,
      }];
      await salvar("Notificação enviada! Aparece no sino de quem abrir o site.");
      desenharNotificacoes();
    };
    corpo.querySelectorAll("[data-nt-alternar]").forEach((b) => b.onclick = async () => {
      config.personalizadas = config.personalizadas.map((p) => p.id === b.dataset.ntAlternar ? { ...p, ativa: p.ativa === false } : p);
      await salvar(); desenharNotificacoes();
    });
    corpo.querySelectorAll("[data-nt-apagar]").forEach((b) => b.onclick = async () => {
      if (!confirm("Apagar essa notificação? Ela some do sino do site.")) return;
      config.personalizadas = config.personalizadas.filter((p) => p.id !== b.dataset.ntApagar);
      await salvar("Notificação apagada."); desenharNotificacoes();
    });
  }

  async function desenharMensagens() {
    const corpo = document.querySelector("#mensagens-corpo");
    if (!corpo) return;
    const padrao = window.DROP_MENSAGENS_PADRAO || [];
    const salvas = window.dropCarregarConfig ? await window.dropCarregarConfig("__mensagens__") : null;
    const atuais = padrao.map((p) => {
      const e = Array.isArray(salvas) ? salvas.find((x) => x && x.id === p.id) : null;
      return { ...p, titulo: e?.titulo || p.titulo, texto: e?.texto || p.texto, padrao: true };
    });
    const extras = (Array.isArray(salvas) ? salvas : [])
      .filter((x) => x && x.id && !padrao.some((p) => p.id === x.id))
      .map((x) => ({ id: x.id, titulo: x.titulo || "", texto: x.texto || "", imagem: x.imagem || null, padrao: false }));
    const todas = [...atuais, ...extras];
    corpo.innerHTML = `
      <p class="muted" style="margin-top:0">Essas são as mensagens prontas que a equipe copia no tracker pra postar no canal. Edita aqui e o tracker passa a mostrar a tua versão.</p>
      ${todas.map((m) => `
        <div class="dash-msg" data-msg="${esc(m.id)}">
          <div class="field"><label>Título no tracker ${m.padrao ? "(padrão)" : "(criada por ti)"}</label><input data-msg-titulo value="${esc(m.titulo)}" maxlength="80"></div>
          <label class="dash-toggle" style="margin:8px 0"><input type="checkbox" data-msg-imagem ${m.imagem ? "checked" : ""}>
            <span><strong>Com imagem promocional</strong><small>Botão "Copiar imagem" no tracker</small></span></label>
          ${m.padrao ? "" : `<button class="mini" data-msg-apagar="${esc(m.id)}" type="button" style="margin-bottom:10px">Apagar esta mensagem</button>`}
          <div class="field"><label>Texto que vai pro canal</label>
            <textarea data-msg-texto rows="7" style="width:100%;padding:12px;border-radius:10px;border:1px solid #374151;background:#0b1220;color:#fff;font-size:1rem;font-family:inherit">${esc(m.texto)}</textarea></div>
        </div>`).join("")}
      <h3 style="color:#fff;margin:22px 0 10px">Criar mensagem nova</h3>
      <div class="dash-msg">
        <div class="field"><label>Título no tracker</label><input id="msg-nova-titulo" maxlength="80" placeholder="Ex.: Promoção relâmpago"></div>
        <div class="field"><label>Texto que vai pro canal</label>
          <textarea id="msg-nova-texto" rows="5" placeholder="🔥 *Texto da mensagem*\n\n✨ Link: ...\n\n#publi" style="width:100%;padding:12px;border-radius:10px;border:1px solid #374151;background:#0b1220;color:#fff;font-size:1rem;font-family:inherit"></textarea></div>
        <label class="dash-toggle" style="margin:8px 0"><input type="checkbox" id="msg-nova-imagem" checked>
          <span><strong>Com imagem promocional</strong><small>Botão "Copiar imagem" no tracker</small></span></label>
        <button class="btn-main" id="msg-criar" type="button" style="width:auto;padding:12px 26px">Criar mensagem</button>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:6px">
        <button class="btn-main" id="msg-salvar" type="button" style="width:auto;padding:12px 26px">Salvar mensagens</button>
        <button class="mini" id="msg-restaurar" type="button" style="padding:12px 18px">Voltar pro texto padrão</button>
      </div>
      <p class="muted" id="msg-status"></p>`;
    const status = corpo.querySelector("#msg-status");
    corpo.querySelector("#msg-salvar").onclick = async () => {
      const valor = [...corpo.querySelectorAll("[data-msg]")].map((bloco) => {
        const titulo = bloco.querySelector("[data-msg-titulo]").value.trim();
        return {
          id: bloco.dataset.msg, titulo,
          texto: bloco.querySelector("[data-msg-texto]").value,
          imagem: bloco.querySelector("[data-msg-imagem]")?.checked
            ? (padrao.find((x) => x.id === bloco.dataset.msg)?.imagem
               || [titulo.toUpperCase().slice(0, 28), "Drop de Ofertas", "Tech, casa & muito mais"]) : null,
        };
      });
      if (valor.some((m) => !m.titulo || !m.texto.trim())) { status.textContent = "Nenhuma mensagem pode ficar sem título ou texto."; return; }
      try {
        await salvarConfig("__mensagens__", valor, "https://drop.local/mensagens");
        status.textContent = "Salvo! O tracker já mostra as mensagens novas.";
      } catch (e) { status.textContent = "Deu erro ao salvar: " + e.message; }
    };
    corpo.querySelector("#msg-criar").onclick = async () => {
      const titulo = corpo.querySelector("#msg-nova-titulo").value.trim();
      const texto = corpo.querySelector("#msg-nova-texto").value.trim();
      if (!titulo || !texto) { status.textContent = "Mensagem nova precisa de título e texto."; return; }
      const atuaisSalvas = Array.isArray(salvas) ? salvas : [];
      const nova = { id: "msg-" + Date.now().toString(36), titulo, texto,
        imagem: corpo.querySelector("#msg-nova-imagem").checked
          ? [titulo.toUpperCase().slice(0, 28), "Drop de Ofertas", "Tech, casa & muito mais"] : null };
      try {
        await salvarConfig("__mensagens__", [...atuaisSalvas, nova], "https://drop.local/mensagens");
        status.textContent = "Mensagem criada! Já aparece no tracker.";
        desenharMensagens();
      } catch (e) { status.textContent = "Deu erro ao criar: " + e.message; }
    };
    corpo.querySelectorAll("[data-msg-apagar]").forEach((b) => b.onclick = async () => {
      if (!confirm("Apagar esta mensagem criada? Ela some do tracker.")) return;
      try {
        await salvarConfig("__mensagens__", (Array.isArray(salvas) ? salvas : []).filter((x) => x.id !== b.dataset.msgApagar), "https://drop.local/mensagens");
        desenharMensagens();
      } catch (e) { status.textContent = "Deu erro ao apagar: " + e.message; }
    });
    corpo.querySelector("#msg-restaurar").onclick = async () => {
      if (!confirm("Voltar as 4 mensagens padrão pro texto original? As criadas por ti ficam.")) return;
      try {
        await salvarConfig("__mensagens__", extras, "https://drop.local/mensagens");
        status.textContent = "Texto padrão restaurado (criadas mantidas).";
        desenharMensagens();
      } catch (e) { status.textContent = "Deu erro: " + e.message; }
    };
  }

  async function desenharGanchos() {
    const corpo = document.querySelector("#ganchos-corpo"); if (!corpo) return;
    const padrao = window.DROP_GANCHOS_PADRAO || {};
    const salvos = window.dropCarregarConfig ? await window.dropCarregarConfig("__ganchos__") : null;
    const atuais = { ...padrao, ...(salvos && typeof salvos === "object" ? salvos : {}) };
    corpo.innerHTML = `<p class="muted" style="margin-top:0">Gancho que entra no começo da legenda do WhatsApp/Instagram. Chave pode ser categoria ou palavra do título (ex.: ar-condicionado). No tracker dá pra trocar por produto.</p>
      ${Object.entries(atuais).map(([k,v]) => `<div class="field"><label>${esc(k)}</label><textarea data-gancho-chave="${esc(k)}" rows="2" style="width:100%;padding:12px;border-radius:10px;border:1px solid #374151;background:#0b1220;color:#fff;font-family:inherit">${esc(v)}</textarea></div>`).join("")}
      <div class="field"><label>Nova chave (categoria ou palavra)</label><input id="gancho-nova-chave" placeholder="Ex.: air fryer"></div>
      <div class="field"><label>Gancho novo</label><textarea id="gancho-novo-texto" rows="2" style="width:100%;padding:12px;border-radius:10px;border:1px solid #374151;background:#0b1220;color:#fff;font-family:inherit"></textarea></div>
      <button class="btn-main" id="ganchos-salvar" type="button" style="width:auto;padding:12px 26px">Salvar ganchos</button>
      <p class="muted" id="ganchos-status"></p>`;
    corpo.querySelector("#ganchos-salvar").onclick = async () => {
      const valor = {};
      corpo.querySelectorAll("[data-gancho-chave]").forEach((t) => { if (t.value.trim()) valor[t.dataset.ganchoChave] = t.value.trim(); });
      const nk = corpo.querySelector("#gancho-nova-chave").value.trim();
      const nt = corpo.querySelector("#gancho-novo-texto").value.trim();
      if (nk && nt) valor[nk] = nt;
      try { await salvarConfig("__ganchos__", valor, "https://drop.local/ganchos");
        corpo.querySelector("#ganchos-status").textContent = "Ganchos salvos! O tracker já usa os novos.";
      } catch (e) { corpo.querySelector("#ganchos-status").textContent = "Deu erro: " + e.message; }
    };
  }
  function montar() {
    if (montado || !document.querySelector(".dash-top")) return;
    montado = true;
    const app = document.querySelector("#app");
    const secN = document.createElement("section");
    secN.className = "panel"; secN.id = "notificacoes-admin";
    secN.innerHTML = `<h2>Notificações do site</h2><div id="notificacoes-corpo"><p class="muted">Carregando…</p></div>`;
    const secM = document.createElement("section");
    secM.className = "panel"; secM.id = "mensagens-admin";
    secM.innerHTML = `<h2>Mensagens prontas do tracker</h2><div id="mensagens-corpo"><p class="muted">Carregando…</p></div>`;
    const secG = document.createElement("section");
    secG.className = "panel"; secG.id = "ganchos-admin";
    secG.innerHTML = `<h2>Ganchos das mensagens por categoria/tópico</h2><div id="ganchos-corpo"><p class="muted">Carregando…</p></div>`;
    app.append(secN, secM, secG);
    desenharGanchos();
    desenharNotificacoes();
    desenharMensagens();
  }
  new MutationObserver(montar).observe(document.querySelector("#app"), { childList: true });
  montar();
})();
