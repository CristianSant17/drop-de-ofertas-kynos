const CANAL = "https://whatsapp.com/channel/0029VbEeo31HFxP5Xkc46K26";
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const moeda = (v) => v == null ? "" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const postadas = () => { try { return JSON.parse(localStorage.getItem("drop:postadas") || "[]"); } catch { return []; } };

let ofertas = [];
let cupons = [];
let equipe = [];
let postagensRemotas = [];
const filtrosFila = { categoria: "minhas", periodoHoras: null, status: "validas", busca: "" };
const adminAtual = () => localStorage.getItem("drop:admin") || equipe[0]?.nome || "Cristian";
const registroLocal = () => { try { return JSON.parse(localStorage.getItem("drop:registro") || "[]"); } catch { return []; } };
function responsavelDe(o) {
  return o.responsavel || equipe.find((m) => (m.categorias || []).includes(o.categoria))?.nome || "sem responsável";
}
const canalAtual = () => document.querySelector("#canal-atual")?.value || "whatsapp";
async function supabasePostagens() {
  const cfg = window.DROP_SUPABASE;
  if (!cfg?.url || !cfg?.publishableKey) return [];
  try {
    const r = await fetch(cfg.url + "/rest/v1/postagens?select=oferta_id,quem,canal,acao,quando&order=quando.desc&limit=200", {
      headers: { apikey: cfg.publishableKey, Authorization: "Bearer " + cfg.publishableKey },
    });
    if (!r.ok) return [];
    return (await r.json()).map((x) => ({ ofertaId: x.oferta_id, quem: x.quem, canal: x.canal, acao: x.acao, quando: x.quando }));
  } catch { return []; }
}
async function registrarSupabase(ofertaId, acao) {
  const cfg = window.DROP_SUPABASE;
  if (!cfg?.url || !cfg?.publishableKey) return;
  try {
    await fetch(cfg.url + "/rest/v1/postagens", {
      method: "POST",
      headers: {
        apikey: cfg.publishableKey, Authorization: "Bearer " + cfg.publishableKey,
        "Content-Type": "application/json", Prefer: "resolution=ignore-duplicates",
      },
      body: JSON.stringify({ oferta_id: ofertaId, quem: adminAtual(), canal: canalAtual(), acao }),
    });
  } catch { /* registro local continua valendo */ }
}
function todasPostagens() {
  const mapa = new Map();
  [...postagensRemotas, ...registroLocal()].forEach((x) => mapa.set(x.ofertaId + "|" + x.quem, x));
  return [...mapa.values()].sort((a, b) => (b.quando || "").localeCompare(a.quando || ""));
}

function analisarTexto(texto) {
  const urls = [...texto.matchAll(/https?:\/\/[^\s<>"')\]]+/gi)].map((m) => m[0]);
  const urlLoja = urls.find((u) => /(meli\.la|mercadolivre\.com\.br|amazon\.com\.br|amzn\.to|shopee\.com\.br|magazineluiza\.com\.br)/i.test(u)) || "";
  const precoM = texto.match(/R\$\s*([\d.]+,\d{2}|[\d.]+)/);
  const preco = precoM ? Number(precoM[1].replace(/\./g, "").replace(",", ".")) : null;
  let titulo = "";
  for (const bruta of texto.split("\n")) {
    const linha = bruta.replace(/[*_~]/g, "").trim();
    if (!linha || (urlLoja && linha.includes(urlLoja)) || /^https?:/i.test(linha)) continue;
    if (/cupom|compre aqui|entre no|grupo de ofertas|anúncio|telegram|whatsapp/i.test(linha)) continue;
    titulo = linha.replace(/\s*(por|de)\s*R\$.*$/i, "").trim();
    if (titulo.length >= 8) break;
    titulo = "";
  }
  const cupomLinha = texto.split("\n").find((l) => /cupom/i.test(l)) || "";
  const codigos = [...texto.matchAll(/🎟️\s*([A-Z0-9]{4,24}(?:\s*,\s*[A-Z0-9]{4,24})*)/g)]
    .flatMap((m) => m[1].split(",").map((c) => c.trim()));
  return { titulo, preco, urlLoja, cupom: cupomLinha.replace(/[*🎟️]/g, "").trim(), codigos };
}

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("mostra");
  setTimeout(() => t.classList.remove("mostra"), 2600);
}
async function compartilharComFoto(o) {
  const texto = textoWhats(o);
  registrarSupabase(o.id, "copiou");
  try {
    if (!o.imagem) throw new Error("sem foto");
    const blob = await (await fetch(o.imagem)).blob();
    const arquivo = new File([blob], "produto.jpg", { type: blob.type || "image/jpeg" });
    if (navigator.canShare?.({ files: [arquivo] })) {
      await navigator.share({ files: [arquivo], text: texto });
      toast("Foto + texto enviados pro compartilhamento. Escolhe o WhatsApp.");
      return;
    }
    // Desktop: copia a foto (PNG) junto do texto pra colar no WhatsApp Web
    const bmp = await createImageBitmap(blob);
    const canvas = document.createElement("canvas");
    canvas.width = bmp.width; canvas.height = bmp.height;
    canvas.getContext("2d").drawImage(bmp, 0, 0);
    const png = await new Promise((res) => canvas.toBlob(res, "image/png"));
    await navigator.clipboard.write([new ClipboardItem({ "image/png": png, "text/plain": new Blob([texto], { type: "text/plain" }) })]);
    toast("Foto copiada! Cola no WhatsApp e confere a legenda (o texto também foi copiado).");
  } catch (e) {
    if (e?.name === "AbortError") return;
    await copiar(texto, "Não consegui pegar a foto aqui; texto copiado. Baixa a foto pelo botão ao lado.");
    if (o.imagem) window.open(o.imagem, "_blank");
  }
}

async function copiar(texto, msg) {
  try { await navigator.clipboard.writeText(texto); }
  catch {
    const ta = document.createElement("textarea");
    ta.value = texto; document.body.appendChild(ta); ta.select();
    document.execCommand("copy"); ta.remove();
  }
  toast(msg);
}

function textoWhats(o) {
  const d = o.precoAntigo && o.preco && o.precoAntigo > o.preco
    ? Math.round((1 - o.preco / o.precoAntigo) * 100) : 0;
  const linhas = ["#publi 🔥 *" + o.titulo + "*", ""];
  if (o.precoAntigo) linhas.push("De: " + moeda(o.precoAntigo));
  if (o.preco != null) linhas.push("Por: *" + moeda(o.preco) + "*" + (d ? " (" + d + "% OFF)" : ""));
  if (o.freteGratis) linhas.push("🚚 Frete grátis");
  if (o.cupom) linhas.push("🎟️ " + (o.cupom.codigo ? "Cupom: *" + o.cupom.codigo + "* " : "") + (o.cupom.descricao || ""));
  if (o.obs && o.obs !== o.cupom?.descricao) linhas.push("", o.obs);
  linhas.push("", "🛒 Compre aqui: " + o.link, "", "📲 Mais drops no canal: " + CANAL);
  return linhas.join("\n");
}
function textoCupons() {
  const linhas = ["#publi 🔥 *CUPONS DE DESCONTO NO MERCADO LIVRE*", ""];
  for (const c of cupons.filter((x) => x.status !== "expirado")) {
    linhas.push("🎟️ *" + c.codigo + "*");
    if (c.descricao) linhas.push("⚠️ " + c.descricao);
    linhas.push("");
  }
  const ativar = cupons.find((c) => c.linkAtivar)?.linkAtivar;
  if (ativar) linhas.push("🚨 Ative aqui: " + ativar, "");
  linhas.push("📲 Mais drops no canal: " + CANAL);
  return linhas.join("\n");
}

function filaDoDia() {
  const minhas = equipe.find((m) => m.nome === adminAtual())?.categorias || [];
  return ofertas.filter((o) => {
    if (filtrosFila.categoria === "minhas" && minhas.length && !minhas.includes(o.categoria)) return false;
    if (filtrosFila.categoria !== "minhas" && filtrosFila.categoria !== "todas" && o.categoria !== filtrosFila.categoria) return false;
    if (filtrosFila.periodoHoras && o.criadoEm && (Date.now() - new Date(o.criadoEm)) > filtrosFila.periodoHoras * 3600000) return false;
    if (filtrosFila.status === "validas" && (o.status === "invalida" || o.status === "expirada")) return false;
    if (filtrosFila.status === "invalidas" && o.status !== "invalida" && o.status !== "expirada") return false;
    if (filtrosFila.busca && !(o.titulo + " " + o.categoria).toLowerCase().includes(filtrosFila.busca.toLowerCase())) return false;
    return true;
  }).sort((a, b) => (a.criadoEm || "").localeCompare(b.criadoEm || ""));
}
function renderChipsFila() {
  const cats = ["minhas", "todas", ...new Set(ofertas.map((o) => o.categoria))];
  $("#chips-categoria").innerHTML = cats.map((c) =>
    `<button type="button" class="chip-filtro ${filtrosFila.categoria === c ? "ativo" : ""}" data-chip-cat="${esc(c)}">${c === "minhas" ? "Minhas categorias (" + esc(adminAtual()) + ")" : c === "todas" ? "Todas" : esc(c)}</button>`).join("");
  const periodos = [[null, "Qualquer época"], [3, "Últimas 3h"], [5, "Últimas 5h"], [24, "Último dia"], [168, "Última semana"]];
  $("#chips-periodo").innerHTML = periodos.map(([h, r]) =>
    `<button type="button" class="chip-filtro ${filtrosFila.periodoHoras === h ? "ativo" : ""}" data-chip-periodo="${h ?? ""}">${r}</button>`).join("");
  const status = [["validas", "Válidas"], ["invalidas", "Expiradas/inválidas"], ["todas", "Todas"]];
  $("#chips-status").innerHTML = status.map(([v, r]) =>
    `<button type="button" class="chip-filtro ${filtrosFila.status === v ? "ativo" : ""}" data-chip-status="${v}">${r}</button>`).join("");
  document.querySelectorAll("[data-chip-cat]").forEach((b) => b.addEventListener("click", () => { filtrosFila.categoria = b.dataset.chipCat; renderFila(); }));
  document.querySelectorAll("[data-chip-periodo]").forEach((b) => b.addEventListener("click", () => { filtrosFila.periodoHoras = b.dataset.chipPeriodo === "" ? null : Number(b.dataset.chipPeriodo); renderFila(); }));
  document.querySelectorAll("[data-chip-status]").forEach((b) => b.addEventListener("click", () => { filtrosFila.status = b.dataset.chipStatus; renderFila(); }));
}
function renderPostagens() {
  const lista = todasPostagens();
  $("#lista-postagens").innerHTML = lista.length ? lista.slice(0, 20).map((x) => {
    const o = ofertas.find((y) => y.id === x.ofertaId);
    return `<div>${esc(new Date(x.quando).toLocaleString("pt-BR"))} — <strong>${esc(x.quem)}</strong> ${x.acao === "copiou" ? "copiou" : "postou"} no ${esc(x.canal || "whatsapp")}: ${esc(o?.titulo || x.ofertaId)}</div>`;
  }).join("") : "Nenhuma postagem registrada ainda.";
}
function renderFila() {
  renderChipsFila();
  renderPostagens();
  const fila = filaDoDia();
  const feitas = postadas();
  const pendentes = fila.filter((o) => !feitas.includes(o.id));
  const pct = fila.length ? Math.round(((fila.length - pendentes.length) / fila.length) * 100) : 0;
  $("#progresso-barra").style.width = pct + "%";
  $("#progresso-texto").textContent = fila.length
    ? `${fila.length - pendentes.length} de ${fila.length} postadas (${pct}%)` + (pendentes.length ? ` · próxima: ${pendentes[0].titulo}` : " · fila zerada 🎉")
    : "Nenhuma oferta cadastrada ainda. Joga os primeiros links na inbox!";
  $("#lista-fila").innerHTML = fila.map((o, i) => {
    const feita = feitas.includes(o.id);
    return `<div class="fila-item ${feita ? "feita" : ""}">
      ${o.imagem ? `<img src="${esc(o.imagem)}" alt="">` : `<div class="fila-sem">${icon("bag")}</div>`}
      <div class="info">
        <h3>${i + 1}. ${esc(o.titulo)}</h3>
        <span class="resp-badge">${esc(responsavelDe(o))}</span> <span>${esc(o.categoria)} · ${o.preco != null ? moeda(o.preco) : "preço a revisar"}${o.cupom ? " · cupom: " + esc(o.cupom.codigo || o.cupom.descricao) : ""}${o.revisao ? " · revisar" : ""}</span>
      </div>
      <button class="btn btn-laranja" data-foto-fila="${esc(o.id)}" type="button">${icon("copy")} Enviar com foto</button>
      <button class="btn-sec" data-copiar-fila="${esc(o.id)}" type="button">${icon("copy")} Só texto</button>
      <button class="btn-sec ${feita ? "feito" : ""}" data-postei-fila="${esc(o.id)}" type="button">${feita ? icon("check") + " Postada" : "Marcar postada"}</button>
    </div>`;
  }).join("");
  document.querySelectorAll("[data-foto-fila]").forEach((b) => b.addEventListener("click", () => {
    const o = ofertas.find((x) => x.id === b.dataset.fotoFila);
    if (o) compartilharComFoto(o);
  }));
  document.querySelectorAll("[data-copiar-fila]").forEach((b) => b.addEventListener("click", () => {
    const o = ofertas.find((x) => x.id === b.dataset.copiarFila);
    if (o) { copiar(textoWhats(o), "Post copiado! Cola no canal."); registrarSupabase(o.id, "copiou"); }
  }));
  document.querySelectorAll("[data-postei-fila]").forEach((b) => b.addEventListener("click", () => {
    let lista = postadas();
    lista = lista.includes(b.dataset.posteiFila) ? lista.filter((id) => id !== b.dataset.posteiFila) : [...lista, b.dataset.posteiFila];
    localStorage.setItem("drop:postadas", JSON.stringify(lista));
    if (!feitas.includes(b.dataset.posteiFila)) {
      const reg = registroLocal();
      reg.unshift({ ofertaId: b.dataset.posteiFila, quem: adminAtual(), quando: new Date().toISOString() });
      localStorage.setItem("drop:registro", JSON.stringify(reg));
      registrarSupabase(b.dataset.posteiFila, "postou");
    }
    renderFila();
  }));
}

async function init() {
  try {
    const r = await fetch("ofertas.json?v=" + Date.now());
    const dados = await r.json();
    ofertas = Array.isArray(dados) ? dados : (dados.ofertas || []);
    cupons = Array.isArray(dados) ? [] : (dados.cupons || []);
    equipe = Array.isArray(dados) ? [] : (dados.equipe || []);
    postagensRemotas = Array.isArray(dados) ? [] : (dados.postagens || []);
    postagensRemotas = [...postagensRemotas, ...(await supabasePostagens())];
  } catch { ofertas = []; cupons = []; }
  const sel = $("#admin-atual");
  sel.innerHTML = (equipe.length ? equipe : [{ nome: "Cristian" }]).map((m) =>
    `<option value="${esc(m.nome)}" ${m.nome === adminAtual() ? "selected" : ""}>${esc(m.nome)}</option>`).join("");
  sel.addEventListener("change", () => { localStorage.setItem("drop:admin", sel.value); renderFila(); });
  $("#busca-fila").addEventListener("input", (e) => { filtrosFila.busca = e.target.value.trim(); renderFila(); });
  $("#sincronizar-postagens").addEventListener("click", () => {
    const pendentes = registroLocal().filter((x) =>
      !postagensRemotas.some((r) => r.ofertaId === x.ofertaId && r.quem === x.quem));
    if (!pendentes.length) { toast("Nada novo pra sincronizar"); return; }
    copiar(pendentes.map((x) => `POSTAGEM|${x.ofertaId}|${x.quem}|${x.quando}`).join("\n---\n") + "\n---\n",
      "Registro copiado! Cola na inbox do GitHub e salva.");
  });
  renderFila();

  $("#analisar").addEventListener("click", () => {
    const a = analisarTexto($("#entrada").value);
    $("#previa").innerHTML = `<div class="previa"><strong>Prévia do que o tracker entendeu:</strong>
      <pre>${esc([
        "Título: " + (a.titulo || "(vai buscar na página do produto)"),
        "Preço: " + (a.preco != null ? moeda(a.preco) : "(vai buscar na página)"),
        "Cupom: " + (a.codigos.length ? a.codigos.join(", ") : a.cupom || "nenhum"),
        "Link: " + (a.urlLoja || "nenhum link de loja encontrado"),
      ].join("\n"))}</pre>
      <p class="mini">Foto, nota, avaliações e descrição o robô tenta puxar da página do produto quando processar a inbox. Se a loja bloquear, entra com o texto colado e marca pra revisão.</p></div>`;
  });
  $("#copiar-bloco").addEventListener("click", () => {
    const texto = $("#entrada").value.trim();
    if (!texto) { toast("Cola alguma coisa primeiro"); return; }
    copiar(texto + "\n---\n", "Bloco copiado! Cola na inbox do GitHub e salva.");
  });
  $("#copiar-proxima").addEventListener("click", () => {
    const proxima = filaDoDia().find((o) => !postadas().includes(o.id));
    if (!proxima) { toast("Fila zerada"); return; }
    compartilharComFoto(proxima);
  });
  $("#copiar-cupons").addEventListener("click", () => {
    if (!cupons.length) { toast("Nenhum cupom cadastrado ainda"); return; }
    copiar(textoCupons(), "Post de cupons copiado!");
  });
}
init();
