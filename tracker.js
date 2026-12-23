const CANAL = "https://whatsapp.com/channel/0029VbEeo31HFxP5Xkc46K26";
const CFG = window.DROP_SUPABASE || {};
const app = document.querySelector("#app");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const moeda = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
let sessao = null;
try { sessao = JSON.parse(localStorage.getItem("drop:sessao") || "null"); } catch { sessao = null; }
let perfil = null;
let ofertas = [];
let postagens = [];
let modoCadastro = false;
const filtros = { busca: "", categoria: "todas", periodo: "tudo", status: "pendentes", ordem: "fila" };

function toast(msg) {
  const t = document.querySelector("#toast");
  t.textContent = msg; t.hidden = false;
  requestAnimationFrame(() => t.classList.add("mostra"));
  setTimeout(() => { t.classList.remove("mostra"); setTimeout(() => t.hidden = true, 300); }, 3400);
}

async function auth(path, body) {
  const r = await fetch(CFG.url + "/auth/v1/" + path, {
    method: "POST",
    headers: { apikey: CFG.publishableKey, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) {
    const bruto = dados.msg || dados.message || dados.error_description || "";
    if (/invalid login/i.test(bruto)) throw new Error("E-mail ou senha incorretos. Se ainda não tem conta, cria uma aqui embaixo.");
    if (/already registered/i.test(bruto)) throw new Error("Esse e-mail já tem conta. Volta pra entrar.");
    if (/password should/i.test(bruto)) throw new Error("Senha muito curta: pelo menos 6 caracteres.");
    throw new Error(bruto || "Não foi possível entrar.");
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
  if (!r.ok) throw new Error(dados?.message || "Erro (" + r.status + ")");
  return dados;
}

function telaLogin(erro = "") {
  app.innerHTML = `<div class="login-wrap"><div class="login-card">
    <img src="logo.jpg" alt="Drop de Ofertas">
    <h1>${modoCadastro ? "Entrar pra equipe" : "Tracker Drop de Ofertas"}</h1>
    <p>${modoCadastro ? "Cria tua conta e o Cristian libera tua missão no dashboard." : "Entra pra ver tua fila e copiar as ofertas com foto."}</p>
    ${modoCadastro ? '<div class="field"><label>Teu nome</label><input id="nome" autocomplete="name" placeholder="Ex.: Carioca"></div>' : ""}
    <div class="field"><label>E-mail</label><input id="email" type="email" autocomplete="email"></div>
    <div class="field"><label>Senha</label><input id="senha" type="password" autocomplete="${modoCadastro ? "new-password" : "current-password"}"></div>
    <p class="erro">${esc(erro)}</p>
    <button class="btn-main" id="entrar" type="button">${modoCadastro ? "Criar conta" : "Entrar"}</button>
    <br><button class="link-btn" id="alternar" type="button">${modoCadastro ? "Já tenho conta" : "Primeira vez? Criar conta"}</button>
  </div></div>`;
  document.querySelector("#alternar").onclick = () => { modoCadastro = !modoCadastro; telaLogin(); };
  document.querySelector("#entrar").onclick = async () => {
    const email = document.querySelector("#email").value.trim();
    const senha = document.querySelector("#senha").value;
    try {
      if (modoCadastro) {
        const nome = document.querySelector("#nome").value.trim();
        if (!nome) throw new Error("Coloca teu nome.");
        sessao = await auth("signup", { email, password: senha, data: { nome } });
        if (!sessao.access_token) { modoCadastro = false; return telaLogin("Conta criada! Agora entra com e-mail e senha."); }
      } else {
        sessao = await auth("token?grant_type=password", { email, password: senha });
      }
      localStorage.setItem("drop:sessao", JSON.stringify(sessao));
      iniciar();
    } catch (e) { telaLogin(e.message); }
  };
}

function sair() {
  sessao = null; perfil = null;
  localStorage.removeItem("drop:sessao");
  telaLogin();
}

async function iniciar() {
  if (!sessao?.access_token) return telaLogin();
  try {
    const perfis = await api("perfis?select=*&user_id=eq." + sessao.user.id);
    perfil = perfis[0];
    if (!perfil) throw new Error("Perfil não encontrado.");
    if (!perfil.aprovado) {
      app.innerHTML = `<div class="login-wrap"><div class="login-card">
        <img src="logo.jpg" alt=""><h1>Aguardando liberação</h1>
        <p>Oi, ${esc(perfil.nome)}. Tua conta existe, mas o Cristian ainda precisa liberar tua missão no dashboard.</p>
        <button class="btn-main" id="sair" type="button">Sair</button></div></div>`;
      document.querySelector("#sair").onclick = sair;
      return;
    }
    await carregar();
    render();
  } catch (e) {
    if (/JWT|token/i.test(e.message)) return sair();
    telaLogin(e.message);
  }
}

async function carregar() {
  const [dados, posts] = await Promise.all([
    fetch("ofertas.json?t=" + Date.now()).then((r) => r.json()),
    api("postagens?select=*&order=quando.desc&limit=1000").catch(() => []),
  ]);
  ofertas = (Array.isArray(dados) ? dados : dados.ofertas || [])
    .map((o) => ({ ...o, titulo: (o.titulo || "Oferta").replace(/\s*-\s*R\$[\d.,]+\s*$/i, "") }))
    .filter((o) => o.status !== "invalida" && o.status !== "expirada");
  postagens = posts;
}

const minhasCategorias = () => perfil?.categorias || [];
const postadaPor = (id) => postagens.find((p) => p.oferta_id === id && p.acao === "postou");

function listaFiltrada() {
  const cats = minhasCategorias();
  const agora = Date.now();
  const limite = { "3h": 3, "5h": 5, "1d": 24, "1s": 24 * 7 }[filtros.periodo];
  let lista = ofertas.filter((o) => {
    if (cats.length && !cats.includes(o.categoria)) return false;
    if (filtros.categoria !== "todas" && o.categoria !== filtros.categoria) return false;
    if (filtros.busca && !(o.titulo + " " + o.categoria).toLowerCase().includes(filtros.busca.toLowerCase())) return false;
    if (limite && o.criadoEm && agora - new Date(o.criadoEm).getTime() > limite * 3600e3) return false;
    const feita = !!postadaPor(o.id);
    if (filtros.status === "pendentes" && feita) return false;
    if (filtros.status === "postadas" && !feita) return false;
    return true;
  });
  if (filtros.ordem === "menor") lista.sort((a, b) => (a.preco ?? 1e12) - (b.preco ?? 1e12));
  else if (filtros.ordem === "maior") lista.sort((a, b) => (b.preco ?? 0) - (a.preco ?? 0));
  else if (filtros.ordem === "desconto") lista.sort((a, b) => desconto(b) - desconto(a));
  else lista.sort((a, b) => new Date(a.criadoEm || 0) - new Date(b.criadoEm || 0));
  return lista;
}

const desconto = (o) => o.precoAntigo && o.preco && o.precoAntigo > o.preco
  ? Math.round((1 - o.preco / o.precoAntigo) * 100) : 0;

function textoWhats(o) {
  const d = desconto(o);
  const linhas = ["#publi 🔥 *" + o.titulo + "*", ""];
  if (o.precoAntigo) linhas.push("De: " + moeda(o.precoAntigo));
  if (o.preco != null) linhas.push("Por: *" + moeda(o.preco) + "*" + (d ? " (" + d + "% OFF)" : ""));
  if (o.freteGratis) linhas.push("🚚 Frete grátis");
  if (o.cupom) linhas.push("🎟️ " + (o.cupom.codigo ? "Cupom: *" + o.cupom.codigo + "* " : "") + (o.cupom.descricao || ""));
  if (o.obs && o.obs !== o.cupom?.descricao) linhas.push("", o.obs);
  linhas.push("", "🛒 Compre aqui: " + o.link, "", "📲 Mais drops no canal: " + CANAL);
  return linhas.join("\n");
}

async function registrar(o, acao) {
  try {
    const novo = await api("postagens", {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
      body: JSON.stringify({ oferta_id: o.id, quem: perfil.nome, canal: "whatsapp", acao }),
    });
    if (novo?.length) postagens.unshift(novo[0]);
    else if (!postadaPor(o.id) && acao === "postou") postagens.unshift({ oferta_id: o.id, quem: perfil.nome, acao, quando: new Date().toISOString() });
  } catch (e) { console.warn(e); }
}

async function copiarTexto(o) {
  const texto = textoWhats(o);
  try { await navigator.clipboard.writeText(texto); }
  catch {
    const ta = document.createElement("textarea");
    ta.value = texto; document.body.appendChild(ta); ta.select();
    document.execCommand("copy"); ta.remove();
  }
  await registrar(o, "postou");
  toast("Copiado e marcado como postado. Cola no canal!");
  render();
}

async function enviarComFoto(o) {
  const texto = textoWhats(o);
  try {
    if (!o.imagem) throw new Error("sem foto");
    const blob = await (await fetch(o.imagem)).blob();
    const arquivo = new File([blob], "produto.jpg", { type: blob.type || "image/jpeg" });
    if (navigator.canShare?.({ files: [arquivo] })) {
      await navigator.share({ files: [arquivo], text: texto });
      await registrar(o, "postou");
      toast("Foto + texto enviados. Marcado como postado!");
      render();
      return;
    }
    const bmp = await createImageBitmap(blob);
    const canvas = document.createElement("canvas");
    canvas.width = bmp.width; canvas.height = bmp.height;
    canvas.getContext("2d").drawImage(bmp, 0, 0);
    const png = await new Promise((res) => canvas.toBlob(res, "image/png"));
    await navigator.clipboard.write([new ClipboardItem({
      "image/png": png,
      "text/plain": new Blob([texto], { type: "text/plain" }),
    })]);
    await registrar(o, "postou");
    toast("Foto copiada e marcado como postado! Cola no WhatsApp.");
    render();
  } catch (e) {
    if (e?.name === "AbortError") return;
    await copiarTexto(o);
    if (o.imagem) window.open(o.imagem, "_blank");
  }
}

function render() {
  const cats = minhasCategorias();
  const categoriasVisiveis = [...new Set(ofertas
    .filter((o) => !cats.length || cats.includes(o.categoria))
    .map((o) => o.categoria))];
  const minhaFila = ofertas.filter((o) => !cats.length || cats.includes(o.categoria));
  const feitas = minhaFila.filter((o) => postadaPor(o.id)).length;
  const lista = listaFiltrada();

  app.innerHTML = `
    <header class="topbar"><div class="wrap topbar-in">
      <a class="brand" href="index.html"><img src="logo.jpg" alt="" width="52" height="52">
        <span class="brand-txt"><strong>Drop de Ofertas</strong><small>TRACKER DA EQUIPE</small></span></a>
      <div style="flex:1"></div>
      <span style="font-weight:800">${esc(perfil.nome)}</span>
      <button class="chip-filtro" id="sair" type="button">Sair</button>
    </div></header>

    <main class="wrap" style="padding-bottom:60px">
      <section class="missao">
        <div style="flex:1;min-width:240px">
          <h2>Tua missão: ${cats.length ? esc(cats.join(" · ")) : "todas as categorias"}</h2>
          <p>Fila na ordem de postar. Copiou, já marca como postado automaticamente — sem repetir.</p>
          <div class="progresso"><div style="width:${minhaFila.length ? Math.round(feitas / minhaFila.length * 100) : 0}%"></div></div>
          <p>${feitas} de ${minhaFila.length} postadas</p>
        </div>
        <button class="btn btn-whats" id="proxima" type="button">${icon("flame")} Enviar próxima com foto</button>
      </section>

      <section class="toolbar" style="margin-top:16px">
        <div class="filtros" style="width:100%">
          <input class="busca-tracker" id="busca" placeholder="Buscar oferta..." value="${esc(filtros.busca)}">
          <button class="chip-filtro ${filtros.categoria === "todas" ? "ativo" : ""}" data-cat="todas" type="button">Todas</button>
          ${categoriasVisiveis.map((c) => `<button class="chip-filtro ${filtros.categoria === c ? "ativo" : ""}" data-cat="${esc(c)}" type="button">${esc(c)}</button>`).join("")}
          <select id="periodo">
            ${[["tudo","Qualquer época"],["3h","Últimas 3h"],["5h","Últimas 5h"],["1d","Último dia"],["1s","Última semana"]]
              .map(([v, r]) => `<option value="${v}" ${filtros.periodo === v ? "selected" : ""}>${r}</option>`).join("")}
          </select>
          <select id="status">
            ${[["pendentes","Pendentes"],["postadas","Já postadas"],["todas","Todas"]]
              .map(([v, r]) => `<option value="${v}" ${filtros.status === v ? "selected" : ""}>${r}</option>`).join("")}
          </select>
          <select id="ordem">
            ${[["fila","Ordem da fila"],["menor","Menor preço"],["maior","Maior preço"],["desconto","Maior desconto"]]
              .map(([v, r]) => `<option value="${v}" ${filtros.ordem === v ? "selected" : ""}>${r}</option>`).join("")}
          </select>
        </div>
      </section>

      ${lista.length ? `<div class="grid">${lista.map((o, i) => {
        const feita = postadaPor(o.id);
        const d = desconto(o);
        return `<article class="card ${feita ? "postada" : ""}" style="animation-delay:${Math.min(i, 8) * 0.05}s">
          ${feita ? `<span class="postada-badge">Postada por ${esc(feita.quem)}</span>` : `<span class="ordem-badge">${i + 1}</span>`}
          ${d ? `<span class="badge-off">-${d}%</span>` : ""}
          <div class="card-img">${o.imagem ? `<img src="${esc(o.imagem)}" alt="" loading="lazy">` : ""}</div>
          <div class="card-body">
            <span class="loja-badge">${esc(o.categoria)}</span>
            <h3>${esc(o.titulo)}</h3>
            ${o.precoAntigo ? `<div class="preco-antigo">De: <s>${moeda(o.precoAntigo)}</s></div>` : ""}
            ${o.preco != null ? `<div class="preco"><small>R$</small> ${moeda(o.preco).replace("R$", "").trim()}</div>` : ""}
            ${o.cupom?.codigo ? `<div class="cupom-card">${icon("ticket")} Cupom ${esc(o.cupom.codigo)}</div>` : ""}
            <div class="card-acoes">
              <button class="btn btn-laranja" data-foto="${esc(o.id)}" type="button">${icon("copy")} Enviar com foto</button>
              <button class="btn-sec" data-texto="${esc(o.id)}" type="button">Só texto</button>
              <a class="btn-sec" href="${esc(o.link)}" target="_blank" rel="noopener sponsored">Ver na loja</a>
            </div>
          </div>
        </article>`;
      }).join("")}</div>`
      : `<div class="vazio" style="margin-top:22px"><strong>Nada por aqui</strong><br>${filtros.status === "pendentes" ? "Fila zerada nessa missão. Boa!" : "Nenhuma oferta com esses filtros."}</div>`}
    </main>`;

  document.querySelector("#sair").onclick = sair;
  document.querySelector("#busca").oninput = (e) => { filtros.busca = e.target.value; render(); document.querySelector("#busca").focus(); };
  document.querySelectorAll("[data-cat]").forEach((b) => b.onclick = () => { filtros.categoria = b.dataset.cat; render(); });
  document.querySelector("#periodo").onchange = (e) => { filtros.periodo = e.target.value; render(); };
  document.querySelector("#status").onchange = (e) => { filtros.status = e.target.value; render(); };
  document.querySelector("#ordem").onchange = (e) => { filtros.ordem = e.target.value; render(); };
  document.querySelectorAll("[data-foto]").forEach((b) => b.onclick = () => enviarComFoto(ofertas.find((o) => o.id === b.dataset.foto)));
  document.querySelectorAll("[data-texto]").forEach((b) => b.onclick = () => copiarTexto(ofertas.find((o) => o.id === b.dataset.texto)));
  document.querySelector("#proxima").onclick = () => {
    const proxima = minhaFila
      .filter((o) => !postadaPor(o.id))
      .sort((a, b) => new Date(a.criadoEm || 0) - new Date(b.criadoEm || 0))[0];
    if (proxima) enviarComFoto(proxima);
    else toast("Fila zerada. Nada pendente na tua missão.");
  };
}

iniciar();
