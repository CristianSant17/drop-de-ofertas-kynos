const CFG = window.DROP_SUPABASE || {};
const app = document.querySelector("#app");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
let sessao = null;
try { sessao = JSON.parse(localStorage.getItem("drop:sessao") || "null"); } catch { sessao = null; }
let perfil = null;
let modoCadastro = false;

async function auth(path, body) {
  const r = await fetch(CFG.url + "/auth/v1/" + path, {
    method: "POST",
    headers: { apikey: CFG.publishableKey, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) {
    const bruto = dados.msg || dados.message || dados.error_description || "";
    const mapa = [
      [/invalid login credentials/i, "E-mail ou senha incorretos. Se tu acabou de criar a conta, confirma o e-mail primeiro."],
      [/email not confirmed/i, "E-mail ainda não confirmado. Abre o link que chegou no teu e-mail e tenta de novo."],
      [/already registered|already been registered/i, "Esse e-mail já tem conta. Volta pra tela de entrar (ou confirma o e-mail)."],
      [/password should be/i, "Senha muito curta: usa pelo menos 6 caracteres."],
      [/rate limit/i, "Muitas tentativas seguidas. Espera um minutinho e tenta de novo."],
    ];
    const achou = mapa.find(([re]) => re.test(bruto));
    throw new Error(achou ? achou[1] : (bruto || "Não foi possível entrar."));
  }
  return dados;
}

async function api(path, opcoes = {}) {
  const r = await fetch(CFG.url + "/rest/v1/" + path, {
    ...opcoes,
    headers: {
      apikey: CFG.publishableKey,
      Authorization: "Bearer " + (sessao?.access_token || CFG.publishableKey),
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...(opcoes.headers || {}),
    },
  });
  const dados = await r.json().catch(() => null);
  if (!r.ok) throw new Error(dados?.message || "Erro no banco (" + r.status + ")");
  return dados;
}

function telaLogin(erro = "") {
  app.innerHTML = `<div class="login-wrap"><div class="login-card">
    <img src="logo.jpg" alt="Drop de Ofertas">
    <h1>${modoCadastro ? "Criar conta da equipe" : "Dashboard Drop de Ofertas"}</h1>
    <p>${modoCadastro ? "Depois do cadastro, o Cristian aprova teu acesso." : "Área da equipe. O tracker continua público, sem login."}</p>
    ${modoCadastro ? `<div class="field"><label>Teu nome (igual ao da equipe)</label><input id="nome" autocomplete="name" placeholder="Ex.: Carioca"></div>` : ""}
    <div class="field"><label>E-mail</label><input id="email" type="email" autocomplete="email"></div>
    <div class="field"><label>Senha</label><input id="senha" type="password" autocomplete="${modoCadastro ? "new-password" : "current-password"}"></div>
    <p class="erro">${esc(erro)}</p>
    <button class="btn-main" id="entrar" type="button">${modoCadastro ? "Cadastrar" : "Entrar"}</button>
    <br><button class="link-btn" id="alternar" type="button">${modoCadastro ? "Já tenho conta" : "Primeiro acesso? Criar conta"}</button>
    ${modoCadastro ? "" : '<br><button class="link-btn" id="reenviar" type="button">Reenviar e-mail de confirmação</button>'}
    <br><a class="link-btn" href="tracker.html" style="display:inline-block;text-decoration:none">Ir pro tracker público</a>
  </div></div>`;
  const btnReenviar = document.querySelector("#reenviar");
  if (btnReenviar) btnReenviar.onclick = async () => {
    const email = document.querySelector("#email").value.trim();
    if (!email) return telaLogin("Coloca teu e-mail aí em cima e clica em reenviar.");
    try { await auth("resend", { type: "signup", email }); telaLogin("E-mail de confirmação reenviado. Confere a caixa de entrada e o spam."); }
    catch (e) { telaLogin(e.message); }
  };
  document.querySelector("#alternar").onclick = () => { modoCadastro = !modoCadastro; telaLogin(); };
  document.querySelector("#entrar").onclick = async () => {
    const email = document.querySelector("#email").value.trim();
    const senha = document.querySelector("#senha").value;
    try {
      if (modoCadastro) {
        const nome = document.querySelector("#nome").value.trim();
        if (!nome) throw new Error("Coloca teu nome da equipe.");
        const d = await auth("signup", { email, password: senha, data: { nome } });
        if (!d.access_token) { modoCadastro = false; telaLogin("Conta criada! Confirma o e-mail pelo link que chegou e depois entra aqui."); return; }
        sessao = d;
      } else {
        sessao = await auth("token?grant_type=password", { email, password: senha });
      }
      localStorage.setItem("drop:sessao", JSON.stringify(sessao));
      iniciar();
    } catch (e) { telaLogin(e.message); }
  };
}

async function iniciar() {
  if (!sessao?.access_token) return telaLogin();
  try {
    const perfis = await api("perfis?select=*&user_id=eq." + sessao.user.id);
    perfil = perfis[0];
    if (!perfil) throw new Error("Perfil não encontrado. Roda o schema-dashboard.sql no Supabase.");
    if (!perfil.aprovado) {
      app.innerHTML = `<div class="login-wrap"><div class="login-card">
        <img src="logo.jpg" alt=""><h1>Aguardando aprovação</h1>
        <p>Oi, ${esc(perfil.nome)}. Tua conta foi criada, mas o Cristian ainda precisa aprovar teu acesso ao dashboard.</p>
        <button class="btn-main" id="sair" type="button">Sair</button></div></div>`;
      document.querySelector("#sair").onclick = sair;
      return;
    }
    await telaDashboard();
  } catch (e) {
    if (/JWT|token/i.test(e.message)) { sair(); return; }
    telaLogin(e.message);
  }
}

function sair() {
  sessao = null; perfil = null;
  localStorage.removeItem("drop:sessao");
  telaLogin();
}

async function telaDashboard() {
  const admin = perfil.papel === "admin";
  const [postagens, lancamentos, perfis, anuncios, cliques, equipe] = await Promise.all([
    api("postagens?select=*&order=quando.desc&limit=500"),
    api("lancamentos?select=*&order=data.desc&limit=500"),
    admin ? api("perfis?select=*&order=criado_em") : Promise.resolve([perfil]),
    api("anuncios?select=*&order=prioridade.desc,criado_em.desc"),
    api("anuncio_cliques?select=id,anuncio_id"),
    api("equipe?select=*&order=nome"),
  ]);

  const nomes = [...new Set([...equipe.map((e) => e.nome), ...postagens.map((p) => p.quem), ...lancamentos.map((l) => l.quem)])];
  const porPessoa = nomes.map((nome) => {
    const posts = postagens.filter((p) => p.quem === nome);
    const lanc = lancamentos.filter((l) => l.quem === nome);
    const pf = perfis.find((p) => p.nome === nome);
    return {
      nome,
      copiou: posts.filter((p) => p.acao === "copiou").length,
      postou: posts.filter((p) => p.acao === "postou").length,
      vendas: lanc.reduce((s, l) => s + Number(l.valor_venda), 0),
      comissao: lanc.reduce((s, l) => s + Number(l.comissao), 0),
      receber: lanc.filter((l) => !l.pago).reduce((s, l) => s + Number(l.valor_admin), 0),
      percentual: pf?.percentual ?? 100,
    };
  });
  const totalComissao = lancamentos.reduce((s, l) => s + Number(l.comissao), 0);
  const totalReceber = lancamentos.filter((l) => !l.pago).reduce((s, l) => s + Number(l.valor_admin), 0);

  app.innerHTML = `
    <div class="dash-top">
      <img src="logo.jpg" alt="">
      <div><h1>Dashboard Drop de Ofertas</h1><p>Olá, ${esc(perfil.nome)} · ${admin ? "administrador" : "equipe"} · tua parte: ${perfil.percentual}%</p></div>
      <div class="spacer"></div>
      <a class="mini" href="tracker.html" style="text-decoration:none">Tracker</a>
      <a class="mini" href="index.html" style="text-decoration:none">Site</a>
      <button class="mini" id="sair" type="button">Sair</button>
    </div>

    <section class="cards">
      <div class="stat"><small>Links postados</small><strong>${postagens.filter((p) => p.acao === "postou").length}</strong></div>
      <div class="stat"><small>Comissão total</small><strong>${brl(totalComissao)}</strong></div>
      <div class="stat"><small>A pagar pra equipe</small><strong>${brl(totalReceber)}</strong></div>
      <div class="stat"><small>Cliques em anúncios</small><strong>${cliques.length}</strong></div>
    </section>

    <section class="panel"><h2>Quem enviou e quanto faturou</h2>
      <table><thead><tr><th>Pessoa</th><th>Copiou</th><th>Postou</th><th>Vendas</th><th>Comissão</th><th>Parte</th><th>A receber</th></tr></thead>
      <tbody>${porPessoa.map((p) => `<tr><td><strong>${esc(p.nome)}</strong></td><td>${p.copiou}</td><td>${p.postou}</td><td>${brl(p.vendas)}</td><td>${brl(p.comissao)}</td><td>${p.percentual}%</td><td>${brl(p.receber)}</td></tr>`).join("") || '<tr><td colspan="7" class="muted">Nada ainda.</td></tr>'}</tbody></table>
    </section>

    ${admin ? `<section class="panel"><h2>Lançar venda/comissão</h2>
      <p class="muted">O Mercado Livre não manda a comissão automaticamente pra cá, então o lançamento é manual a partir do painel de afiliados. A parte de cada um é calculada pelo percentual cadastrado.</p>
      <div class="form-grid">
        <div class="field"><label>Quem enviou</label><select id="l-quem">${nomes.map((n) => `<option>${esc(n)}</option>`).join("")}</select></div>
        <div class="field"><label>Descrição</label><input id="l-desc" placeholder="Ex.: Monitor Samsung"></div>
        <div class="field"><label>Valor da venda (R$)</label><input id="l-venda" type="number" step="0.01" min="0"></div>
        <div class="field"><label>Comissão (R$)</label><input id="l-comissao" type="number" step="0.01" min="0"></div>
        <button class="btn-main" id="l-salvar" type="button">Lançar</button>
      </div>
      <table style="margin-top:16px"><thead><tr><th>Data</th><th>Quem</th><th>Descrição</th><th>Comissão</th><th>Parte</th><th>Valor</th><th>Status</th><th></th></tr></thead>
      <tbody>${lancamentos.map((l) => `<tr><td>${esc(l.data)}</td><td>${esc(l.quem)}</td><td>${esc(l.descricao)}</td><td>${brl(l.comissao)}</td><td>${l.percentual_aplicado}%</td><td>${brl(l.valor_admin)}</td>
        <td><span class="badge ${l.pago ? "ok" : "pendente"}">${l.pago ? "pago" : "a pagar"}</span></td>
        <td>${l.pago ? "" : `<button class="mini" data-pagar="${l.id}" type="button">Marcar pago</button>`}</td></tr>`).join("") || '<tr><td colspan="8" class="muted">Nenhum lançamento.</td></tr>'}</tbody></table>
    </section>

    <section class="panel"><h2>Equipe e acesso ao dashboard</h2>
      <table><thead><tr><th>Nome</th><th>E-mail</th><th>Papel</th><th>Parte (%)</th><th>Acesso</th><th></th></tr></thead>
      <tbody>${perfis.map((p) => `<tr><td><strong>${esc(p.nome)}</strong></td><td>${esc(p.email)}</td>
        <td><select class="pct" data-papel="${p.user_id}" style="width:110px"><option value="membro" ${p.papel === "membro" ? "selected" : ""}>membro</option><option value="admin" ${p.papel === "admin" ? "selected" : ""}>admin</option></select></td>
        <td><input class="pct" type="number" min="0" max="100" step="1" value="${p.percentual}" data-pct="${p.user_id}"></td>
        <td><span class="badge ${p.aprovado ? "ok" : "pendente"}">${p.aprovado ? "aprovado" : "pendente"}</span></td>
        <td><button class="mini laranja" data-salvar-perfil="${p.user_id}" data-aprovado="${p.aprovado}" type="button">${p.aprovado ? "Salvar" : "Aprovar e salvar"}</button></td></tr>`).join("")}</tbody></table>
      <p class="muted">Quem aparece no seletor do tracker público: ${equipe.map((e) => esc(e.nome)).join(", ") || "ninguém"}.</p>
      <div class="form-grid">
        <div class="field"><label>Adicionar nome ao tracker</label><input id="eq-nome" placeholder="Ex.: João"></div>
        <div class="field"><label>Categorias (separadas por vírgula)</label><input id="eq-cats" placeholder="Games, Áudio"></div>
        <button class="btn-main" id="eq-salvar" type="button">Adicionar</button>
      </div>
    </section>

    <section class="panel"><h2>Anúncios do site</h2>
      <div class="form-grid">
        <div class="field"><label>Título</label><input id="a-titulo" placeholder="@fulano no Instagram"></div>
        <div class="field"><label>Descrição</label><input id="a-desc"></div>
        <div class="field"><label>Link (https)</label><input id="a-link" placeholder="https://instagram.com/..."></div>
        <div class="field"><label>Imagem (URL, opcional)</label><input id="a-img"></div>
        <button class="btn-main" id="a-salvar" type="button">Publicar anúncio</button>
      </div>
      <table style="margin-top:16px"><thead><tr><th>Anúncio</th><th>Cliques</th><th>Status</th><th></th></tr></thead>
      <tbody>${anuncios.map((a) => `<tr><td><strong>${esc(a.titulo)}</strong><br><span class="muted">${esc(a.link)}</span></td>
        <td>${cliques.filter((c) => c.anuncio_id === a.id).length}</td>
        <td><span class="badge ${a.ativo ? "ok" : "pendente"}">${a.ativo ? "ativo" : "pausado"}</span></td>
        <td><button class="mini" data-anuncio-toggle="${a.id}" data-ativo="${a.ativo}" type="button">${a.ativo ? "Pausar" : "Ativar"}</button></td></tr>`).join("") || '<tr><td colspan="4" class="muted">Nenhum anúncio.</td></tr>'}</tbody></table>
    </section>` : ""}

    <section class="panel"><h2>Últimos registros</h2>
      <table><thead><tr><th>Quando</th><th>Quem</th><th>Ação</th><th>Canal</th><th>Oferta</th></tr></thead>
      <tbody>${postagens.slice(0, 30).map((p) => `<tr><td>${new Date(p.quando).toLocaleString("pt-BR")}</td><td>${esc(p.quem)}</td><td>${esc(p.acao)}</td><td>${esc(p.canal)}</td><td class="muted">${esc(p.oferta_id)}</td></tr>`).join("") || '<tr><td colspan="5" class="muted">Nenhum registro ainda. Copia um link no tracker pra testar.</td></tr>'}</tbody></table>
    </section>`;

  document.querySelector("#sair").onclick = sair;
  if (!admin) return;

  document.querySelector("#l-salvar").onclick = async () => {
    const quem = document.querySelector("#l-quem").value;
    const pf = perfis.find((p) => p.nome === quem);
    await api("lancamentos", { method: "POST", body: JSON.stringify({
      quem,
      descricao: document.querySelector("#l-desc").value,
      valor_venda: Number(document.querySelector("#l-venda").value || 0),
      comissao: Number(document.querySelector("#l-comissao").value || 0),
      percentual_aplicado: pf?.percentual ?? 100,
    }) });
    telaDashboard();
  };
  document.querySelectorAll("[data-pagar]").forEach((b) => b.onclick = async () => {
    await api("lancamentos?id=eq." + b.dataset.pagar, { method: "PATCH", body: JSON.stringify({ pago: true }) });
    telaDashboard();
  });
  document.querySelectorAll("[data-salvar-perfil]").forEach((b) => b.onclick = async () => {
    const id = b.dataset.salvarPerfil;
    await api("perfis?user_id=eq." + id, { method: "PATCH", body: JSON.stringify({
      aprovado: true,
      papel: document.querySelector(`[data-papel="${id}"]`).value,
      percentual: Number(document.querySelector(`[data-pct="${id}"]`).value || 100),
    }) });
    telaDashboard();
  });
  document.querySelector("#eq-salvar").onclick = async () => {
    const nome = document.querySelector("#eq-nome").value.trim();
    if (!nome) return;
    await api("equipe", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify({ nome, categorias: document.querySelector("#eq-cats").value.split(",").map((s) => s.trim()).filter(Boolean) }) });
    telaDashboard();
  };
  document.querySelector("#a-salvar").onclick = async () => {
    await api("anuncios", { method: "POST", body: JSON.stringify({
      titulo: document.querySelector("#a-titulo").value,
      descricao: document.querySelector("#a-desc").value,
      link: document.querySelector("#a-link").value,
      imagem_url: document.querySelector("#a-img").value,
      tipo: "patrocinado", posicao: "topo", ativo: true,
    }) });
    telaDashboard();
  };
  document.querySelectorAll("[data-anuncio-toggle]").forEach((b) => b.onclick = async () => {
    await api("anuncios?id=eq." + b.dataset.anuncioToggle, { method: "PATCH", body: JSON.stringify({ ativo: b.dataset.ativo !== "true" }) });
    telaDashboard();
  });
}

iniciar();
