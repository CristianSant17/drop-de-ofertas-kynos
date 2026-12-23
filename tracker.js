const CANAL = "https://whatsapp.com/channel/0029VbEeo31HFxP5Xkc46K26";
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const moeda = (v) => v == null ? "" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const postadas = () => { try { return JSON.parse(localStorage.getItem("drop:postadas") || "[]"); } catch { return []; } };

let ofertas = [];
let cupons = [];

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
  for (const c of cupons) {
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
  const hoje = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const deHoje = ofertas.filter((o) => o.data === hoje);
  const base = deHoje.length ? deHoje : ofertas.slice(0, 15);
  return [...base].sort((a, b) => (a.criadoEm || "").localeCompare(b.criadoEm || ""));
}
function renderFila() {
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
        <span>${o.preco != null ? moeda(o.preco) : "preço a revisar"}${o.cupom ? " · cupom: " + esc(o.cupom.codigo || o.cupom.descricao) : ""}${o.revisao ? " · revisar" : ""}</span>
      </div>
      <button class="btn btn-laranja" data-copiar-fila="${esc(o.id)}" type="button">${icon("copy")} Copiar</button>
      <button class="btn-sec ${feita ? "feito" : ""}" data-postei-fila="${esc(o.id)}" type="button">${feita ? icon("check") + " Postada" : "Marcar postada"}</button>
    </div>`;
  }).join("");
  document.querySelectorAll("[data-copiar-fila]").forEach((b) => b.addEventListener("click", () => {
    const o = ofertas.find((x) => x.id === b.dataset.copiarFila);
    if (o) copiar(textoWhats(o), "Post copiado! Cola no canal.");
  }));
  document.querySelectorAll("[data-postei-fila]").forEach((b) => b.addEventListener("click", () => {
    let lista = postadas();
    lista = lista.includes(b.dataset.posteiFila) ? lista.filter((id) => id !== b.dataset.posteiFila) : [...lista, b.dataset.posteiFila];
    localStorage.setItem("drop:postadas", JSON.stringify(lista));
    renderFila();
  }));
}

async function init() {
  try {
    const r = await fetch("ofertas.json?v=" + Date.now());
    const dados = await r.json();
    ofertas = Array.isArray(dados) ? dados : (dados.ofertas || []);
    cupons = Array.isArray(dados) ? [] : (dados.cupons || []);
  } catch { ofertas = []; cupons = []; }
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
    copiar(textoWhats(proxima), "Próxima copiada: " + proxima.titulo);
  });
  $("#copiar-cupons").addEventListener("click", () => {
    if (!cupons.length) { toast("Nenhum cupom cadastrado ainda"); return; }
    copiar(textoCupons(), "Post de cupons copiado!");
  });
}
init();
