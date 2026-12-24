/* Drop de Ofertas — motor da vitrine
   Pra adicionar uma loja nova: registre em LOJAS (ou em "lojas" no ofertas.json)
   e cadastre ofertas com "loja": "chave-da-loja". Nada mais precisa mudar:
   filtros, badges e botões se adaptam sozinhos. */

const CANAL = "https://whatsapp.com/channel/0029VbEeo31HFxP5Xkc46K26";
const VERSAO = window.DROP_VERSAO || "20261224-polimento31";
const urlV = window.dropUrl || ((href) => href + (href.includes("?") ? "&" : "?") + "v=" + VERSAO);

const LOJAS_PADRAO = {
  mercadolivre: { nome: "Mercado Livre", classe: "mercadolivre", sigla: "ML" },
  amazon: { nome: "Amazon", classe: "amazon", sigla: "AM" },
  shopee: { nome: "Shopee", classe: "shopee", sigla: "SH" },
  magalu: { nome: "Magalu", classe: "magalu", sigla: "MG" },
  kabum: { nome: "KaBuM", classe: "kabum", sigla: "K!" },
  pichau: { nome: "Pichau", classe: "pichau", sigla: "PC" },
  terabyte: { nome: "TerabyteShop", classe: "terabyte", sigla: "TB" },
  temu: { nome: "Temu", classe: "temu", sigla: "TM" },
  shein: { nome: "SHEIN", classe: "shein", sigla: "SN" },
};

let CATEGORIAS_BASE = ["Monitores", "Periféricos", "Áudio", "PC Gamer", "Celulares", "Games", "Casa Tech", "Roupas", "Casa", "Beleza", "Esporte", "Mobilidade", "Brinquedos"];
/* categoria pelo título: corrige "Outros" antigo e classifica o novo */
const REGRAS_CATEGORIA = [
  ["Mobilidade", /triciclo|bicicleta|bike|patinete|moto el[ée]trica|scooter|hoverboard/i],
  ["Roupas", /cueca|meia|camiseta|camisa|cal[çc]a|bermuda|t[êe]nis|sapato|chinelo|vestido|blusa|jaqueta|bon[ée]|kit \d+ pares/i],
  ["Beleza", /perfume|shampoo|condicionador|maquiagem|batom|skincare|hidratante|protetor solar|barbeador|secador de cabelo|chapinha/i],
  ["Esporte", /bola de|halter|anilha|colchonete|garrafa t[ée]rmica|mochila|barraca|pesca|camping|skate|patins/i],
  ["Brinquedos", /brinquedo|lego|boneca|pel[úu]cia|quebra-cabe[çc]a|jogo de tabuleiro|heroquest/i],
  ["Casa", /chaleira|panela|jogo de cama|len[çc]ol|toalha|cortina|tapete|mesa de|mesa gamer|cadeira|sof[áa]|guarda-roupa|estante|prateleira|lumin[áa]ria|abajur/i],
  ["Casa Tech", /air fryer|fritadeira|rob[ôo] aspirador|aspirador|echo|alexa|smart tv|organizador|geladeira|fog[ãa]o|micro-ondas|cafeteira|liquidificador|ventilador|ar-condicionado|m[áa]quina de lavar/i],
  ["Monitores", /monitor|ultrawide/i],
  ["Periféricos", /teclado|mouse|mousepad|headset|webcam|controle|gamepad/i],
  ["Áudio", /fone|caixa de som|soundbar|microfone/i],
  ["PC Gamer", /placa de v[íi]deo|processador|ryzen|ssd|nvme|mem[óo]ria ram|placa-m[ãa]e|fonte|gabinete|notebook|pc gamer/i],
  ["Celulares", /smartphone|celular|iphone|galaxy|redmi|smartwatch/i],
  ["Games", /playstation|xbox|nintendo|jogo|game/i],
];
function inferirCategoria(titulo, atual) {
  if (atual && atual !== "Outros") return atual;
  return REGRAS_CATEGORIA.find(([, re]) => re.test(titulo || ""))?.[0] || atual || "Outros";
}


const FAIXAS_PRECO = [
  { rotulo: "Até R$ 100", min: null, max: 100 },
  { rotulo: "R$ 100 a R$ 300", min: 100, max: 300 },
  { rotulo: "R$ 300 a R$ 700", min: 300, max: 700 },
  { rotulo: "R$ 700 a R$ 1.500", min: 700, max: 1500 },
  { rotulo: "Acima de R$ 1.500", min: 1500, max: null },
];

/* estado dos filtros (combináveis: E entre grupos, OU dentro do grupo) */
const estado = {
  busca: "",
  categorias: new Set(),
  lojas: new Set(),
  atributos: {},          // { polegadas: Set(["24","27"]), marca: Set(["LG"]) }
  precoMin: null,
  precoMax: null,
  descontoMin: 0,
  freteGratis: false,
  soFavoritos: false,
  soPendentes: false,
  periodoHoras: null,
  mostrarInvalidas: false,
  ordenar: "relevancia",
  modoBusca: false,
};

let LOJAS = { ...LOJAS_PADRAO };
let ofertas = [];
let cupons = [];

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const lerLS = (k) => { try { return JSON.parse(localStorage.getItem(k) || "[]"); } catch { return []; } };
const favoritos = () => lerLS("drop:favoritos");
const postadas = () => lerLS("drop:postadas");

function moeda(v) {
  if (v === null || v === undefined || v === "") return "";
  return Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
function desconto(o) {
  if (!o.precoAntigo || !o.preco || o.precoAntigo <= o.preco) return 0;
  return Math.round((1 - o.preco / o.precoAntigo) * 100);
}
function lojaDe(o) {
  const chave = typeof o === "string" ? o : o.loja;
  return LOJAS[chave] || { nome: chave || "Loja", classe: chave || "", sigla: (chave || "L").slice(0, 2).toUpperCase() };
}
/* Tag da loja com logozinha desenhada (sigla + cor da marca, sem hotlink) */
function badgeLoja(o) {
  const l = lojaDe(o);
  const logo = (window.DROP_LOGOS_LOJAS || {})[l.classe];
  const sigla = esc(l.sigla || l.nome.slice(0, 2).toUpperCase());
  const icone = logo ? `<img src="${logo}" alt="" loading="lazy" onerror="this.parentNode.textContent='${sigla}'">` : sigla;
  return `<span class="loja-badge loja-${esc(l.classe)}"><i class="loja-logo" aria-hidden="true">${icone}</i>${esc(l.nome)}</span>`;
}
function limparTitulo(t){return String(t||"Oferta").replace(/AjustáVel/g,"Ajustável").replace(/\bE\b(?=\s[A-ZÁÉÍÓÚ])/g,"e").replace(/\s*[-–—|·:]\s*R\$\s*[\d.]+(?:,\d{1,2})?\b/gi,"").replace(/\bR\$\s*[\d.]+(?:,\d{1,2})?\b/gi,"").replace(/\s{2,}/g," ").replace(/[\s\-–—|·:]+$/,"").trim()||"Oferta";}
function normalizar(o) {
  return {
    id: o.id || Math.random().toString(36).slice(2),
    titulo: limparTitulo(o.titulo),
    categoria: inferirCategoria(o.titulo, o.categoria),
    loja: (o.loja || "mercadolivre").toLowerCase(),
    preco: o.preco ?? null,
    precoAntigo: o.precoAntigo ?? o.preco_antigo ?? null,
    imagem: o.imagem || (Array.isArray(o.imagens) ? o.imagens[0] : "") || "",
    imagens: Array.isArray(o.imagens) ? o.imagens.filter((u) => /^https:\/\//.test(u || "")) : (o.imagem ? [o.imagem] : []),
    video: /^https:\/\/[^\s"']+\.(mp4|webm)(\?|$)/i.test(o.video || "") ? o.video : "",
    link: o.link || "#",
    obs: o.obs || "",
    marca: o.marca || (o.atributos && o.atributos.marca) || "",
    atributos: o.atributos || {},
    tags: o.tags || [],
    freteGratis: !!(o.freteGratis ?? o.frete_gratis),
    avaliacao: o.avaliacao ?? null,
    avaliacoes: o.avaliacoes ?? null,
    parcelas: o.parcelas || "",
    destaque: !!o.destaque,
    status: o.status || "valida",
    responsavel: o.responsavel || "",
    data: o.data || "",
    criadoEm: o.criadoEm || o.criado_em || "",
    grupo: o.grupo || o.modelo || "",
    cupom: o.cupom || null,
    validade: o.validade || o.expira_em || o.expiraEm || "",
    historicoPreco: o.historicoPreco || o.historico_preco || [],
  };
}
function atributosDaOferta(o) {
  const attrs = { ...o.atributos };
  if (o.marca && !attrs.marca) attrs.marca = o.marca;
  return attrs;
}
function rotuloAtributo(chave, valor) {
  if (chave === "polegadas") return valor + '"';
  return String(valor);
}
function nomeAtributo(chave) {
  return { polegadas: "Polegadas", marca: "Marca", resolucao: "Resolução", hz: "Taxa de atualização", armazenamento: "Armazenamento", memoria: "Memória" }[chave]
    || chave.charAt(0).toUpperCase() + chave.slice(1);
}

/* ---------- filtragem combinada ---------- */
const semAcento = (t) => String(t||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
/* 2 = termo é o produto (título começa com ele ou é a categoria); 1 = só aparece no meio (parecido); 0 = nada */
function relevanciaBusca(o) {
  const termos = semAcento(estado.busca).split(/\s+/).filter(Boolean);
  if (!termos.length) return 2;
  const titulo = semAcento(o.titulo), cat = semAcento(o.categoria);
  const alvo = titulo + " " + cat + " " + semAcento(o.marca) + " " + semAcento(lojaDe(o).nome) + " " + semAcento(o.tags.join(" "));
  if (!termos.every((p) => alvo.includes(p))) return 0;
  const forte = termos.every((p) => titulo.startsWith(p) || cat === p || new RegExp("(^|\\s)" + p.replace(/[.*+?^${}()|[\]\\]/g,"\\$&") + "(s|es)?(\\s|$)").test(titulo.split(/[,\-]/)[0]));
  return forte ? 2 : 1;
}
function passa(o) {
  const e = estado;
  if (e.busca && relevanciaBusca(o) === 0) return false;
  if (e.categorias.size && !e.categorias.has(o.categoria)) return false;
  if (e.lojas.size && !e.lojas.has(o.loja)) return false;
  const attrs = atributosDaOferta(o);
  for (const [chave, valores] of Object.entries(e.atributos)) {
    if (valores.size && !valores.has(String(attrs[chave] ?? ""))) return false;
  }
  if (e.precoMin !== null && (o.preco === null || o.preco < e.precoMin)) return false;
  if (e.precoMax !== null && (o.preco === null || o.preco > e.precoMax)) return false;
  if (e.descontoMin && desconto(o) < e.descontoMin) return false;
  if (e.freteGratis && !o.freteGratis) return false;
  if (e.soFavoritos && !favoritos().includes(o.id)) return false;
  if (!e.mostrarInvalidas && (o.status === "invalida" || o.status === "expirada")) return false;
  if (e.periodoHoras && o.criadoEm && (Date.now() - new Date(o.criadoEm)) > e.periodoHoras * 3600000) return false;
  return true;
}
function ordenarLista(lista) {
  const l = [...lista];
  switch (estado.ordenar) {
    case "menor-preco": return l.sort((a, b) => (a.preco ?? 1e12) - (b.preco ?? 1e12));
    case "maior-preco": return l.sort((a, b) => (b.preco ?? -1) - (a.preco ?? -1));
    case "maior-desconto": return l.sort((a, b) => desconto(b) - desconto(a));
    case "recentes": return l.sort((a, b) => (b.criadoEm || "").localeCompare(a.criadoEm || ""));
    default: return l.sort((a, b) => (b.destaque - a.destaque) || desconto(b) - desconto(a));
  }
}
function filtrando() {
  const e = estado;
  return !!(e.modoBusca || e.busca || e.categorias.size || e.lojas.size || e.precoMin !== null || e.precoMax !== null
    || e.descontoMin || e.freteGratis || e.soFavoritos || e.soPendentes || e.periodoHoras || e.mostrarInvalidas
    || Object.values(e.atributos).some((s) => s.size));
}

/* ---------- comparação entre lojas / histórico / queda ---------- */
function chaveModelo(o) {
  if (o.grupo) return "g:" + String(o.grupo).toLowerCase().trim();
  const t = o.titulo.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const modelo = t.match(/\b[a-z]{1,4}\d{2,}[a-z0-9-]*\b/);
  const marca = (o.marca || "").toLowerCase();
  if (!modelo) return "";
  return "m:" + (marca || t.split(/\s+/)[0]) + ":" + modelo[0];
}
function mesmoProduto(o) {
  const chave = chaveModelo(o);
  if (!chave) return [o];
  const grupo = ofertas.filter((x) => chaveModelo(x) === chave && x.status !== "invalida" && x.status !== "expirada");
  return grupo.length ? grupo : [o];
}
function menorPreco30d(o) {
  const hist = (o.historicoPreco || []).filter((h) => h && (h.preco ?? h.valor) != null);
  const limite = Date.now() - 30 * 86400e3;
  const recentes = hist.filter((h) => {
    const quando = h.data || h.quando || h.em;
    return !quando || new Date(quando).getTime() >= limite;
  });
  if (!recentes.length) return null;
  return Math.min(...recentes.map((h) => Number(h.preco ?? h.valor)));
}
const precosFavoritos = () => { try { return JSON.parse(localStorage.getItem("drop:fav-precos") || "{}"); } catch { return {}; } };
function quedaFavorito(o) {
  const salvo = precosFavoritos()[o.id];
  if (salvo == null || o.preco == null || o.preco >= salvo) return 0;
  return salvo - o.preco;
}
function abrirComparacao(id) {
  const o = ofertas.find((x) => x.id === id);
  if (!o) return;
  const lista = [...mesmoProduto(o)].sort((a, b) => (a.preco ?? 1e12) - (b.preco ?? 1e12));
  let modal = document.querySelector("#modal-comparar");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "modal-comparar";
    document.body.appendChild(modal);
  }
  modal.innerHTML = `<div class="comparar-bg" data-fechar-comparar></div>
    <div class="comparar-card" role="dialog" aria-label="Comparar preços">
      <button class="link-btn comparar-fechar" data-fechar-comparar type="button">Fechar ✕</button>
      <h2>Comparar preços</h2><p class="comparar-titulo">${esc(o.titulo)}</p>
      ${lista.map((x, i) => `<div class="comparar-linha ${i === 0 ? "menor" : ""}">
        ${badgeLoja(x)}
        <span class="comparar-preco">${x.preco !== null ? moeda(x.preco) : "ver na loja"}${i === 0 && lista.length > 1 ? ' <b class="selo-menor">menor preço</b>' : ""}</span>
        <span class="comparar-extra">${x.freteGratis ? "Frete grátis" : ""}${x.parcelas ? " · " + esc(x.parcelas) : ""}</span>
        <a class="btn btn-oferta" href="${esc(x.link)}" target="_blank" rel="noopener sponsored">Ir pra loja</a>
      </div>`).join("")}
      <p class="mini">Preços conferidos no cadastro e podem mudar na loja. #publi</p>
    </div>`;
  modal.hidden = false;
  modal.querySelectorAll("[data-fechar-comparar]").forEach((b) => b.onclick = () => { modal.hidden = true; });
}

/* ---------- cards ---------- */
function estrelas(o) {
  if (!o.avaliacao) return "";
  const cheias = Math.round(o.avaliacao);
  return `<div class="avaliacao">${icon("star").repeat(cheias)} <span>${String(o.avaliacao).replace(".", ",")}${o.avaliacoes ? " (" + o.avaliacoes + ")" : ""}</span></div>`;
}
function precoHTML(v) {
  if (v === null || v === undefined) return "";
  const [reais, centavos] = Number(v).toFixed(2).split(".");
  const reaisFmt = Number(reais).toLocaleString("pt-BR");
  return `<span class="preco-ml"><small>R$</small> ${reaisFmt}${centavos !== "00" ? `<sup>${centavos}</sup>` : ""}</span>`;
}
function miniGrafico(o) {
  const pts = (o.historicoPreco || []).map((h) => Number(h.preco ?? h.valor)).filter((v) => v > 0);
  if (new Set(pts).size < 2) return "";
  const min = Math.min(...pts), max = Math.max(...pts), faixa = (max - min) || 1;
  const coords = pts.map((v, i) => `${(i / (pts.length - 1)) * 96 + 2},${26 - ((v - min) / faixa) * 22}`).join(" ");
  return `<div class="mini-grafico"><svg viewBox="0 0 100 30" aria-hidden="true"><polyline points="${coords}" fill="none" stroke="#3ddc84" stroke-width="2.5" stroke-linejoin="round"/></svg><span>menor ${moeda(min)} · maior ${moeda(max)}</span></div>`;
}
/* Galeria do produto: fotos originais da loja deslizando no card (dots +
   contador), vídeo direto quando existe. 1 foto = card normal de sempre. */
function galeriaHTML(o) {
  const fotos = (o.imagens && o.imagens.length ? o.imagens : (o.imagem ? [o.imagem] : [])).slice(0, 8);
  if (!fotos.length && !o.video) return `<a class="card-img" href="${esc(o.link)}" target="_blank" rel="noopener sponsored"><div class="sem-img">${icon(ICONE_CATEGORIA[o.categoria] || "bag")}</div></a>`;
  const slides = [
    ...(o.video ? [`<span class="gal-slide"><video src="${esc(o.video)}" poster="${esc(fotos[0] || "")}" muted loop playsinline preload="none"></video></span>`] : []),
    ...fotos.map((u, i) => `<span class="gal-slide"><img src="${esc(u)}" alt="${esc(o.titulo)}" loading="lazy" onerror="this.closest('.gal-slide').remove()"></span>`),
  ];
  const total = slides.length;
  return `<a class="card-img card-galeria" href="${esc(o.link)}" target="_blank" rel="noopener sponsored" data-galeria>
    <span class="gal-trilho">${slides.join("")}</span>
    ${total > 1 ? `<span class="gal-dots">${slides.map((_, i) => `<i class="${i === 0 ? "ativo" : ""}"></i>`).join("")}</span><span class="gal-conta">1/${total}</span>` : ""}
  </a>`;
}
function cardHTML(o) {
  const d = desconto(o);
  const fav = favoritos().includes(o.id);
  const loja = lojaDe(o);
  const attrs = Object.entries(atributosDaOferta(o)).map(([k, v]) => rotuloAtributo(k, v)).join(" · ");
  return `<article class="card" data-categoria="${esc(o.categoria)}">
    <button class="fav-btn ${fav ? "ativo" : ""}" data-fav="${esc(o.id)}" type="button" aria-label="Favoritar">${icon(fav ? "heart-fill" : "heart")}</button>
    ${galeriaHTML(o)}
    <div class="card-body">
      <a class="card-titulo" href="${esc(o.link)}" target="_blank" rel="noopener sponsored"><h3>${esc(o.titulo)}</h3></a>
      ${estrelas(o)}
      ${attrs ? `<div class="atributos">${esc(attrs)}</div>` : ""}
      ${o.precoAntigo ? `<div class="preco-antigo"><s>${moeda(o.precoAntigo)}</s></div>` : ""}
      ${o.preco !== null ? `<div class="preco-linha">${precoHTML(o.preco)}${d ? `<span class="off-ml">${d}% OFF</span>` : ""}</div>` : ""}
      ${(() => { const g = mesmoProduto(o); const n = new Set(g.map((x) => x.loja)).size; const min = Math.min(...g.map((x) => x.preco ?? Infinity)); return n > 1 && isFinite(min) ? `<div class="a-partir-card">a partir de <strong>${moeda(min)}</strong> em ${n} lojas</div>` : ""; })()}
      ${o.parcelas ? `<div class="parcelas">${esc(o.parcelas)}</div>` : ""}
      ${o.freteGratis ? `<div class="frete">Frete grátis</div>` : ""}
      ${o.validade ? `<div class="validade-card">${icon("ticket")} Válido até ${esc(new Date(o.validade).toLocaleDateString("pt-BR"))}</div>` : ""}
      ${d >= 40 ? `<div class="veredito-preco forte">${icon("flame")} Preço forte: ${d}% abaixo do preço antigo</div>` : d >= 20 ? `<div class="veredito-preco">${icon("chart")} Desconto real de ${d}% conferido</div>` : ""}
      ${menorPreco30d(o) !== null && o.preco != null && menorPreco30d(o) < o.preco ? `<div class="historico-preco">${icon("chart")} Menor preço em 30 dias: <strong>${moeda(menorPreco30d(o))}</strong></div>` : ""}
      ${miniGrafico(o)}
      ${fav && quedaFavorito(o) > 0 ? `<div class="queda-fav">Baixou ${moeda(quedaFavorito(o))} desde que tu salvou</div>` : ""}
      ${o.cupom ? `<div class="cupom-card">${icon("ticket")} ${esc(o.cupom.descricao || ("Cupom " + o.cupom.codigo))}${o.cupom.codigo ? ` <button type="button" class="cupom-codigo" data-cupom="${esc(o.cupom.codigo)}">${esc(o.cupom.codigo)} ⧉</button>` : ""}</div>` : ""}
      <div class="card-rodape">
        ${badgeLoja(o)}
        ${o.status === "invalida" || o.status === "expirada" ? `<span class="loja-badge" style="background:#fee2e2;color:#991b1b">${o.status}</span>` : ""}
      </div>
      <div class="card-acoes">
        <a class="btn btn-oferta" href="${esc(o.link)}" target="_blank" rel="noopener sponsored">Ver oferta</a>
        <button class="btn-sec btn-compartilhar" data-compartilhar="${esc(o.id)}" type="button" aria-label="Compartilhar oferta">Compartilhar</button>
        ${new Set(mesmoProduto(o).map((x) => x.loja)).size > 1
          ? `<button class="btn-sec btn-comparar" data-comparar="${esc(o.id)}" type="button">${icon("scale")} Comparar preços</button>`
          : `<a class="btn-sec btn-comparar" href="${urlV("comparar.html?q=" + encodeURIComponent(o.titulo.split(/\s+/).slice(0, 4).join(" ")))}">${icon("scale")} Comparar preços</a>`}
      </div>
    </div>
  </article>`;
}
function ligarGalerias(raiz) {
  raiz.querySelectorAll("[data-galeria]").forEach((g) => {
    if (g.dataset.ligada) return;
    g.dataset.ligada = "1";
    const trilho = g.querySelector(".gal-trilho");
    const dots = [...g.querySelectorAll(".gal-dots i")];
    const conta = g.querySelector(".gal-conta");
    let inicioX = null, moveu = false;
    g.addEventListener("pointerdown", (e) => { inicioX = e.clientX; moveu = false; });
    g.addEventListener("pointermove", (e) => { if (inicioX !== null && Math.abs(e.clientX - inicioX) > 8) moveu = true; });
    g.addEventListener("click", (e) => { if (moveu) { e.preventDefault(); moveu = false; } });
    trilho?.addEventListener("scroll", () => {
      const i = Math.round(trilho.scrollLeft / Math.max(1, trilho.clientWidth));
      dots.forEach((d, j) => d.classList.toggle("ativo", j === i));
      if (conta) conta.textContent = (i + 1) + "/" + dots.length;
    }, { passive: true });
    const video = g.querySelector("video");
    if (video && "IntersectionObserver" in window) {
      new IntersectionObserver((es) => es.forEach((en) => {
        if (en.isIntersecting) video.play().catch(() => {}); else video.pause();
      }), { threshold: 0.5 }).observe(video);
    }
  });
}
function ligarCards(raiz) {
  ligarGalerias(raiz);
  raiz.querySelectorAll("[data-fav]").forEach((b) => b.addEventListener("click", () => alternarFavorito(b.dataset.fav)));
  raiz.querySelectorAll("[data-comparar]").forEach((b) => b.addEventListener("click", () => abrirComparacao(b.dataset.comparar)));
  raiz.querySelectorAll("[data-compartilhar]").forEach((b) => b.addEventListener("click", async () => {
    const o = ofertas.find((x) => x.id === b.dataset.compartilhar); if (!o) return;
    const texto = "🔥 " + o.titulo + (o.preco != null ? " por " + moeda(o.preco) : "") + " no Drop de Ofertas #publi";
    if (navigator.share) { try { await navigator.share({ title: o.titulo, text: texto, url: o.link }); return; } catch {} }
    const escolha = prompt("Compartilhar: digite 1 WhatsApp, 2 Telegram, 3 copiar link", "1");
    if (escolha === "1") window.open("https://wa.me/?text=" + encodeURIComponent(texto + "\n" + o.link), "_blank");
    else if (escolha === "2") window.open("https://t.me/share/url?url=" + encodeURIComponent(o.link) + "&text=" + encodeURIComponent(texto), "_blank");
    else if (escolha === "3") { try { await navigator.clipboard.writeText(o.link); toast("Link copiado!"); } catch {} }
  }));
  raiz.querySelectorAll("[data-cupom]").forEach((b) => b.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(b.dataset.cupom); } catch {}
    toast("Cupom " + b.dataset.cupom + " copiado!");
  }));
}

/* ---------- feed ---------- */
function irProsResultados() {
  const alvo = document.querySelector(".layout");
  if (!alvo) return;
  const topo = alvo.getBoundingClientRect().top + window.scrollY - (document.querySelector(".topbar")?.offsetHeight || 0) - 8;
  window.scrollTo({ top: Math.max(0, topo), behavior: "smooth" });
}

/* Fileiras de produtos arrastáveis: swipe nativo no mobile (overflow-x +
   snap) e arrastar com mouse no PC, sem vazar clique nos cards. */
function ativarArrastoFileiras(raiz) {
  raiz.querySelectorAll(".fileira").forEach((f) => {
    if (f.dataset.arrasto) return;
    f.dataset.arrasto = "1";
    /* indica que da pra arrastar quando ha mais produtos fora da tela */
    const cabeca = f.closest(".secao")?.querySelector(".secao-head");
    let dica = null;
    if (cabeca && !cabeca.querySelector(".fileira-dica")) {
      dica = document.createElement("span");
      dica.className = "fileira-dica";
      dica.textContent = "arrasta pra ver mais \u203a";
      cabeca.appendChild(dica);
    } else dica = cabeca?.querySelector(".fileira-dica");
    const atualizarDica = () => {
      const transborda = f.scrollWidth > f.clientWidth + 4;
      const noFim = f.scrollLeft >= f.scrollWidth - f.clientWidth - 4;
      f.classList.toggle("tem-mais", transborda && !noFim);
      if (dica) dica.hidden = !(transborda && !noFim);
    };
    f.addEventListener("scroll", atualizarDica, { passive: true });
    window.addEventListener("resize", atualizarDica);
    requestAnimationFrame(atualizarDica);
    let down = false, startX = 0, startScroll = 0, moveu = false;
    f.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      down = true; moveu = false; startX = e.clientX; startScroll = f.scrollLeft;
    });
    f.addEventListener("pointermove", (e) => {
      if (!down) return;
      const dx = e.clientX - startX;
      if (!moveu && Math.abs(dx) > 6) { moveu = true; f.classList.add("arrastando-fileira"); try { f.setPointerCapture(e.pointerId); } catch {} }
      if (moveu) f.scrollLeft = startScroll - dx;
    });
    const soltar = () => { down = false; f.classList.remove("arrastando-fileira"); };
    f.addEventListener("pointerup", soltar);
    f.addEventListener("pointercancel", soltar);
    f.addEventListener("click", (e) => {
      if (moveu) { e.preventDefault(); e.stopPropagation(); moveu = false; }
    }, true);
    f.addEventListener("dragstart", (e) => e.preventDefault());
  });
}


/* Relatorios: registro leve e anonimo (sem dado pessoal) de busca,
   categoria vista e clique em produto -> tabela eventos_site. */
const _eventosRecentes = new Map();
function registrarEvento(tipo, dados = {}) {
  registrarInteresse(tipo,dados);
  try {
    const cfg = window.DROP_SUPABASE; if (!cfg?.url) return;
    const termo = String(dados.termo || "").trim().slice(0, 120);
    const chave = tipo + "|" + termo + "|" + (dados.categoria || "") + "|" + (dados.produto || "");
    if (Date.now() - (_eventosRecentes.get(chave) || 0) < 30000) return;
    _eventosRecentes.set(chave, Date.now());
    fetch(cfg.url + "/rest/v1/eventos_site", { method: "POST", keepalive: true,
      headers: { apikey: cfg.publishableKey, Authorization: "Bearer " + cfg.publishableKey, "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify({ tipo, termo: termo || null, categoria: dados.categoria || null, produto: String(dados.produto || "").slice(0,200) || null }) }).catch(() => {});
  } catch {}
}
document.addEventListener("click", (e) => {
  const a = e.target.closest?.("a.btn-oferta, a.card-img, a.card-galeria");
  if (!a) return;
  const card = a.closest(".card");
  registrarEvento("clique_produto", { produto: card?.querySelector(".card-titulo,h3")?.textContent?.trim(), categoria: card?.dataset?.categoria });
}, true);

/* Personalizacao local (so neste aparelho, sem dado pessoal):
   termos/categorias pesquisados e vistos pesam na secao relacionada. */
function interessesLocais(){ try{return JSON.parse(localStorage.getItem("drop:interesses")||'{"termos":{},"categorias":{}}')}catch{return{termos:{},categorias:{}}} }
function registrarInteresse(tipo,dados={}){
  try{const it=interessesLocais();it.termos=it.termos||{};it.categorias=it.categorias||{};
    const bump=(obj,k,w=1)=>{k=String(k||"").trim().toLowerCase();if(k.length>2)obj[k]=Math.min(20,(obj[k]||0)+w)};
    if(tipo==="busca") String(dados.termo||"").split(/\s+/).forEach(t=>bump(it.termos,semAcento(t)));
    if(dados.categoria) bump(it.categorias,dados.categoria,tipo==="clique_produto"?2:1);
    localStorage.setItem("drop:interesses",JSON.stringify(it));}catch{}
}
function secaoRelacionada(excluir){
  const it=interessesLocais();
  const termos=Object.entries(it.termos||{}).sort((a,b)=>b[1]-a[1]);
  const cats=Object.entries(it.categorias||{}).sort((a,b)=>b[1]-a[1]);
  const total=termos.reduce((n,[,v])=>n+v,0)+cats.reduce((n,[,v])=>n+v,0);
  if(total<3) return "";
  const pontuar=(o)=>{let n=0;const txt=semAcento(o.titulo+" "+o.categoria+" "+(o.marca||""));
    termos.forEach(([t,v])=>{if(txt.includes(t))n+=v*2});
    cats.forEach(([c,v])=>{if(o.categoria.toLowerCase()===c)n+=v*3});
    return n};
  const lista=ofertas.filter(o=>!excluir.has(o.id)&&o.status!=="invalida"&&o.status!=="expirada")
    .map(o=>[pontuar(o),o]).filter(([n])=>n>0).sort((a,b)=>b[0]-a[0]||desconto(b[1])-desconto(a[1])).slice(0,12).map(([,o])=>o);
  if(lista.length<2) return "";
  const rotulo=cats[0]?.[0]||termos[0]?.[0]||"teu gosto";
  return `<section class="secao secao-relacionada"><div class="secao-head"><h2>Relacionado ao que você pesquisou</h2><span class="secao-sub">${esc(rotulo)}</span></div><div class="fileira">${lista.map(cardHTML).join("")}</div></section>`;
}

function renderFeed() {
  document.body.classList.toggle("filtrando", filtrando());
  const ach = $("#achadinhos-lojas"); if (ach && ach.innerHTML) ach.hidden = filtrando(); const alta=$("#em-alta"); if(alta&&alta.innerHTML) alta.hidden=filtrando();
  requestAnimationFrame(() => window.__reveal?.());
  const feed = $("#feed");
  const lista = ordenarLista(ofertas.filter(passa));

  const ondeEstou = estado.categorias.size ? [...estado.categorias].join(" + ")
    : estado.busca ? `Busca: “${estado.busca}”`
    : estado.soFavoritos ? "Meus favoritos"
    : estado.modoBusca ? "Todas as ofertas" : "Ofertas filtradas";
  $("#resultado-info").innerHTML = filtrando()
    ? `Você está em: <strong>${esc(ondeEstou)}</strong> · ${lista.length} ${lista.length === 1 ? "oferta encontrada" : "ofertas encontradas"}`
    : ofertas.length ? `${ofertas.length} ofertas no drop` : "";

  if (!ofertas.length) {
    feed.innerHTML = `
      <div class="vazio"><strong>Os primeiros drops estão chegando</strong>
        Entra no canal do WhatsApp pra ser avisado assim que a primeira oferta cair.<br><br>
        <a class="btn btn-whats" href="${CANAL}" target="_blank" rel="noopener">Entrar no canal</a></div>
      <section class="secao"><div class="secao-head"><h2>Comprar por categoria</h2></div>
        <div class="cat-tiles">${tilesCategorias()}</div>
      </section>`;
    ligarTiles(feed);
    return;
  }

  if (filtrando()) {
    const soParecidos = estado.busca && lista.length && lista.every((o) => relevanciaBusca(o) === 1);
    feed.innerHTML = lista.length
      ? `${soParecidos ? `<p class="parecido-aviso">Não achei <strong>“${esc(estado.busca)}”</strong> exato — isto aqui é <strong>resultado parecido</strong>. <a href="${urlV("comparar.html?q=" + encodeURIComponent(estado.busca))}">Comparar nas lojas ›</a></p>` : ""}<div class="grid">${[...lista].sort((a,b)=>relevanciaBusca(b)-relevanciaBusca(a)).map(cardHTML).join("")}</div>`
      : `<div class="vazio"><strong>Não achei “${esc(estado.busca || "isso")}” no Drop ainda</strong>Procura direto nas lojas ou limpa os filtros pra ver tudo.<br><br>
        ${estado.busca ? `<a class="btn btn-laranja" href="${urlV("comparar.html?q=" + encodeURIComponent(estado.busca))}">Comparar nas lojas</a> <button class="btn btn-whats" id="pedir-canal" type="button">Pedir no canal</button> ` : ""}
        <button class="btn btn-sec" id="vazio-limpar" type="button">Limpar filtros</button></div>`;
    if (estado.busca && !lista.length) registrarEvento("busca_sem_resultado", { termo: estado.busca });
    $("#pedir-canal")?.addEventListener("click", async () => {
      registrarEvento("pedido", { termo: estado.busca });
      try { await navigator.clipboard.writeText("Andy, garimpa pra mim: " + estado.busca); toast("Pedido copiado! Cola no canal."); } catch {}
      window.open(CANAL, "_blank");
    });
    const lc = $("#vazio-limpar");
    if (lc) lc.addEventListener("click", limparFiltros);
    ligarCards(feed);
    return;
  }

  /* vitrine na ordem estilo Mercado Livre:
     Ofertas do dia -> Categorias -> Cupons -> seções por categoria */
  let html = "";
  const vistosDia = new Set();
  const distintos = ordenarLista(ofertas).filter((o) => {
    const k = (o.link || "") + "|" + o.titulo.toLowerCase();
    if (vistosDia.has(k) || vistosDia.has(o.titulo.toLowerCase())) return false;
    vistosDia.add(k); vistosDia.add(o.titulo.toLowerCase()); return true;
  });
  const destaques = distintos.filter((o) => o.destaque || desconto(o) >= 30);
  const ofertasDoDia = [...destaques, ...distintos.filter((o) => !destaques.includes(o))].slice(0, 10);
  if (ofertasDoDia.length) {
html += `<section class="secao secao-dia"><div class="secao-head"><h2>Ofertas do dia</h2>
      <button class="link-btn" data-ver-tudo type="button">Mostrar todas as ofertas</button></div>
      <div class="grade-dia">${ofertasDoDia.map(cardHTML).join("")}</div></section>`;
    html += secaoRelacionada(new Set(ofertasDoDia.map((o) => o.id)));
  }
  html += `<section class="secao"><div class="secao-head"><h2>Categorias</h2></div>
    <div class="cat-tiles">${tilesCategorias()}</div></section>`;
  const cuponsAtivos = cupons.filter((c) => c.status !== "expirado");
  if (cuponsAtivos.length) {
    html += `<section class="secao"><div class="secao-head"><h2>${icon("ticket")} Cupons ativos</h2></div>
      <div class="cupons">${cuponsAtivos.map((c) => `<div class="cupom-box">
        <button type="button" class="cupom-codigo grande" data-cupom="${esc(c.codigo)}">${esc(c.codigo)} ⧉</button>
        <p>${esc([c.desconto, c.descricao].filter(Boolean).join(" — "))}</p>
        ${(c.linkAtivar || c.link) ? `<a href="${esc(c.linkAtivar || c.link)}" target="_blank" rel="noopener sponsored">Ativar cupom ›</a>` : ""}
      </div>`).join("")}</div></section>`;
  }
  const jaMostradas = new Set(ofertasDoDia.map((o) => o.id));
  const cats = [...new Set(ofertas.map((o) => o.categoria))];
  for (const cat of cats) {
    const daCat = ordenarLista(ofertas.filter((o) => o.categoria === cat && !jaMostradas.has(o.id)));
    if (!daCat.length) continue;
    html += `<section class="secao"><div class="secao-head"><h2>${esc(cat)}</h2>
      <button class="link-btn" data-ver-cat="${esc(cat)}" type="button">Ver tudo</button></div>
      <div class="fileira">${daCat.map(cardHTML).join("")}</div></section>`;
  }
  feed.innerHTML = html;
  ativarArrastoFileiras(feed);
  feed.querySelector("[data-ver-tudo]")?.addEventListener("click", () => {
    estado.modoBusca = true;
    render();
    irProsResultados();
  });
  feed.querySelectorAll("[data-ver-cat]").forEach((b) => b.addEventListener("click", () => {
    estado.categorias = new Set([b.dataset.verCat]);
    render();
    irProsResultados();
  }));
  feed.querySelectorAll("[data-loja-circ]").forEach((b) => b.addEventListener("click", () => {
    estado.lojas = new Set([b.dataset.lojaCirc]); estado.modoBusca = true; render(); irProsResultados();
  }));
  ligarTiles(feed);
  ligarCards(feed);
}
function tilesCategorias() {
  const com = CATEGORIAS_BASE.map((c) => [c, ofertas.filter((o) => o.categoria === c && o.status !== "invalida" && o.status !== "expirada").length]);
  const cheias = com.filter(([, n]) => n > 0), vazias = com.filter(([, n]) => !n);
  return [...cheias, ...vazias].map(([c, n]) =>
    `<button class="cat-tile${n ? "" : " vazia"}" data-cat-tile="${esc(c)}" type="button" ${n ? "" : 'aria-label="' + esc(c) + ' (em breve)"'}><span>${icon(ICONE_CATEGORIA[c] || "bag")}</span>${esc(c)}<small>${n ? n + (n === 1 ? " oferta" : " ofertas") : "em breve"}</small></button>`).join("");
}
function ligarTiles(raiz) {
  raiz.querySelectorAll("[data-cat-tile]").forEach((b) => b.addEventListener("click", () => {
    estado.categorias = new Set([b.dataset.catTile]); registrarEvento("categoria", { categoria: b.dataset.catTile });
    render();
    irProsResultados();
  }));
}

/* ---------- filtros (facetas geradas dos dados) ---------- */
function contagem(fn, ignorar) {
  const salvo = { categorias: estado.categorias, lojas: estado.lojas };
  if (ignorar === "categoria") estado.categorias = new Set();
  if (ignorar === "loja") estado.lojas = new Set();
  const n = ofertas.filter((o) => passa(o) && fn(o)).length;
  estado.categorias = salvo.categorias; estado.lojas = salvo.lojas;
  return n;
}
function grupoCheck(titulo, itens, selecionados, aoMudar) {
  if (!itens.length) return "";
  return `<div class="filtro-grupo"><h3>${esc(titulo)}</h3>${itens.map((i) => `
    <label><input type="checkbox" data-grupo="${esc(titulo)}" value="${esc(i.valor)}" ${selecionados.has(i.valor) ? "checked" : ""}>
    ${i.html || esc(i.rotulo)} <span class="qtd">${i.qtd}</span></label>`).join("")}</div>`;
}
function renderFiltros() {
  const cats = [...new Set([...CATEGORIAS_BASE, ...ofertas.map((o) => o.categoria)])]
    .map((c) => ({ valor: c, rotulo: c, qtd: contagem((o) => o.categoria === c, "categoria") })).filter((i) => i.qtd > 0 || estado.categorias.has(i.valor));
  const lojas = [...new Set(ofertas.map((o) => o.loja))]
    .map((l) => ({ valor: l, rotulo: (LOJAS[l] || {}).nome || l, html: badgeLoja(l), qtd: contagem((o) => o.loja === l, "loja") })).filter((i) => i.qtd > 0 || estado.lojas.has(i.valor));

  const chavesAttr = [...new Set(ofertas.flatMap((o) => Object.keys(atributosDaOferta(o))))];
  const gruposAttr = chavesAttr.map((chave) => {
    const valores = [...new Set(ofertas.map((o) => atributosDaOferta(o)[chave]).filter((v) => v !== undefined && v !== ""))]
      .sort((a, b) => (isNaN(a) || isNaN(b)) ? String(a).localeCompare(String(b)) : a - b)
      .map((v) => ({ valor: String(v), rotulo: rotuloAtributo(chave, v), qtd: contagem((o) => String(atributosDaOferta(o)[chave] ?? "") === String(v)) })).filter((i) => i.qtd > 0);
    return { chave, html: grupoCheck(nomeAtributo(chave), valores, estado.atributos[chave] || new Set()) };
  });

  $("#filtros").innerHTML = `
    ${grupoCheck("Categoria", cats, estado.categorias)}
    <div class="filtro-grupo"><h3>Preço</h3>
      <div class="faixas">${FAIXAS_PRECO.map((f, i) => `<button type="button" data-faixa="${i}">${f.rotulo}</button>`).join("")}</div>
      <div class="preco-inputs" style="margin-top:8px">
        <label class="preco-campo">Mín. R$<input id="preco-min" type="number" min="0" inputmode="numeric" placeholder="0" value="${estado.precoMin ?? ""}"></label>
        <span>até</span>
        <label class="preco-campo">Máx. R$<input id="preco-max" type="number" min="0" inputmode="numeric" placeholder="sem limite" value="${estado.precoMax ?? ""}"></label>
      </div>
    </div>
    ${grupoCheck("Loja", lojas, estado.lojas)}
    <div class="filtro-grupo"><h3>Desconto mínimo</h3>
      ${[0, 10, 30, 50].map((d) => `<label><input type="radio" name="desconto" value="${d}" ${estado.descontoMin === d ? "checked" : ""}> ${d === 0 ? "Qualquer desconto" : d + "% OFF ou mais"}</label>`).join("")}
    </div>
    <div class="filtro-grupo filtro-frete"><label><input type="checkbox" id="f-frete" ${estado.freteGratis ? "checked" : ""}> Frete grátis</label></div>
    <details class="mais-filtros"><summary>Mais filtros</summary>
    ${gruposAttr.map((g) => g.html).join("")}
    <div class="filtro-grupo"><h3>Período</h3>
      ${[[null,"Qualquer época"],[3,"Últimas 3 horas"],[5,"Últimas 5 horas"],[24,"Último dia"],[168,"Última semana"]].map(([h,r]) => `<label><input type="radio" name="periodo" value="${h ?? ""}" ${estado.periodoHoras === h ? "checked" : ""}> ${r}</label>`).join("")}
    </div>
    <div class="filtro-grupo"><h3>Validade</h3>
      <label><input type="checkbox" id="f-invalidas" ${estado.mostrarInvalidas ? "checked" : ""}> Mostrar expiradas/inválidas</label>
    </div>
    <div class="filtro-grupo"><h3>Extras</h3>
      <label><input type="checkbox" id="f-favoritos" ${estado.soFavoritos ? "checked" : ""}> Só favoritos</label>
    </div></details>`;

  const mapaGrupos = { "Categoria": estado.categorias, "Loja": estado.lojas };
  gruposAttr.forEach((g) => { mapaGrupos[nomeAtributo(g.chave)] = estado.atributos[g.chave] = estado.atributos[g.chave] || new Set(); });
  $("#filtros").querySelectorAll("input[type=checkbox][data-grupo]").forEach((cb) =>
    cb.addEventListener("change", () => {
      const set = mapaGrupos[cb.dataset.grupo];
      cb.checked ? set.add(cb.value) : set.delete(cb.value);
      render();
    }));
  $("#filtros").querySelectorAll("[data-faixa]").forEach((b) => b.addEventListener("click", () => {
    const f = FAIXAS_PRECO[Number(b.dataset.faixa)];
    estado.precoMin = f.min; estado.precoMax = f.max;
    render();
  }));
  const pm = $("#preco-min"), pM = $("#preco-max");
  const aplicarPreco = () => {
    estado.precoMin = pm.value === "" ? null : Number(pm.value);
    estado.precoMax = pM.value === "" ? null : Number(pM.value);
    render(false);
  };
  pm.addEventListener("change", aplicarPreco);
  pM.addEventListener("change", aplicarPreco);
  $("#filtros").querySelectorAll("input[name=desconto]").forEach((r) =>
    r.addEventListener("change", () => { estado.descontoMin = Number(r.value); render(); }));
  $("#filtros").querySelectorAll("input[name=periodo]").forEach((r) =>
    r.addEventListener("change", () => { estado.periodoHoras = r.value === "" ? null : Number(r.value); render(); }));
  $("#f-invalidas").addEventListener("change", (e) => { estado.mostrarInvalidas = e.target.checked; render(); });
  $("#f-frete").addEventListener("change", (e) => { estado.freteGratis = e.target.checked; render(); });
  $("#f-favoritos").addEventListener("change", (e) => { estado.soFavoritos = e.target.checked; render(); });
}

/* ---------- chips de filtros ativos + URL ---------- */
function renderChips() {
  const chips = [];
  if (estado.busca) chips.push({ rotulo: `“${estado.busca}”`, limpar: () => { estado.busca = ""; $("#busca").value = ""; } });
  estado.categorias.forEach((c) => chips.push({ rotulo: c, limpar: () => estado.categorias.delete(c) }));
  estado.lojas.forEach((l) => chips.push({ rotulo: (LOJAS[l] || {}).nome || l, limpar: () => estado.lojas.delete(l) }));
  Object.entries(estado.atributos).forEach(([chave, valores]) =>
    valores.forEach((v) => chips.push({ rotulo: `${nomeAtributo(chave)}: ${rotuloAtributo(chave, v)}`, limpar: () => valores.delete(v) })));
  if (estado.precoMin !== null || estado.precoMax !== null)
    chips.push({ rotulo: `Preço: ${estado.precoMin !== null ? moeda(estado.precoMin) : "…"} – ${estado.precoMax !== null ? moeda(estado.precoMax) : "…"}`, limpar: () => { estado.precoMin = estado.precoMax = null; } });
  if (estado.descontoMin) chips.push({ rotulo: `${estado.descontoMin}% OFF+`, limpar: () => { estado.descontoMin = 0; } });
  if (estado.freteGratis) chips.push({ rotulo: "Frete grátis", limpar: () => { estado.freteGratis = false; } });
  if (estado.soFavoritos) chips.push({ rotulo: "Favoritos", limpar: () => { estado.soFavoritos = false; } });

  $("#chips-ativos").innerHTML = chips.map((c, i) =>
    `<span class="chip-ativo">${esc(c.rotulo)}<button type="button" data-chip="${i}" aria-label="Remover filtro">✕</button></span>`).join("");
  $("#chips-ativos").querySelectorAll("[data-chip]").forEach((b) =>
    b.addEventListener("click", () => { chips[Number(b.dataset.chip)].limpar(); render(); }));

  const params = new URLSearchParams();
  params.set("v", VERSAO);
  if (estado.busca) params.set("q", estado.busca);
  if (estado.categorias.size) params.set("cat", [...estado.categorias].join(","));
  if (estado.lojas.size) params.set("loja", [...estado.lojas].join(","));
  Object.entries(estado.atributos).forEach(([k, v]) => { if (v.size) params.set("attr_" + k, [...v].join(",")); });
  if (estado.precoMin !== null) params.set("min", estado.precoMin);
  if (estado.precoMax !== null) params.set("max", estado.precoMax);
  if (estado.descontoMin) params.set("off", estado.descontoMin);
  if (estado.ordenar !== "relevancia") params.set("ordem", estado.ordenar);
  history.replaceState(null, "", params.toString() ? "?" + params : location.pathname);
}
function lerURL() {
  const p = new URLSearchParams(location.search);
  estado.busca = p.get("q") || "";
  $("#busca").value = estado.busca;
  if (p.get("cat")) estado.categorias = new Set(p.get("cat").split(","));
  if (p.get("loja")) estado.lojas = new Set(p.get("loja").split(","));
  p.forEach((v, k) => { if (k.startsWith("attr_")) estado.atributos[k.slice(5)] = new Set(v.split(",")); });
  if (p.get("min")) estado.precoMin = Number(p.get("min"));
  if (p.get("max")) estado.precoMax = Number(p.get("max"));
  if (p.get("off")) estado.descontoMin = Number(p.get("off"));
  if (p.get("ordem")) { estado.ordenar = p.get("ordem"); $("#ordenar").value = estado.ordenar; }
}
function limparFiltros() {
  estado.busca = ""; $("#busca").value = "";
  estado.categorias.clear(); estado.lojas.clear();
  Object.values(estado.atributos).forEach((s) => s.clear());
  estado.precoMin = estado.precoMax = null;
  estado.descontoMin = 0;
  estado.freteGratis = estado.soFavoritos = estado.soPendentes = false;
  estado.periodoHoras = null; estado.mostrarInvalidas = false; estado.modoBusca = false;
  render();
}

/* ---------- favoritos ---------- */
function alternarFavorito(id) {
  let lista = favoritos();
  const tinha = lista.includes(id);
  lista = tinha ? lista.filter((x) => x !== id) : [...lista, id];
  localStorage.setItem("drop:favoritos", JSON.stringify(lista));
  const precos = precosFavoritos();
  const oferta = ofertas.find((o) => o.id === id);
  if (tinha) delete precos[id];
  else if (oferta && oferta.preco !== null) precos[id] = oferta.preco;
  localStorage.setItem("drop:fav-precos", JSON.stringify(precos));
  toast(tinha ? "Removido dos favoritos" : "Salvo nos favoritos!");
  render();
  renderFavoritos();
}
function renderFavoritos() {
  const lista = favoritos().map((id) => ofertas.find((o) => o.id === id)).filter(Boolean);
  $("#fav-count").textContent = lista.length;
  $("#lista-favoritos").innerHTML = lista.length ? lista.map((o) => `
    <div class="fav-item">
      ${o.imagem ? `<img src="${esc(o.imagem)}" alt="">` : `<div class="fav-sem">${icon(ICONE_CATEGORIA[o.categoria] || "bag")}</div>`}
      <div>
        <h3>${esc(o.titulo)}</h3>
        ${badgeLoja(o)}
        ${o.preco !== null ? `<div class="preco">${moeda(o.preco)}</div>` : ""}
        ${quedaFavorito(o) > 0 ? `<div class="queda-fav">Baixou ${moeda(quedaFavorito(o))} desde que tu salvou</div>` : ""}
        <div class="fav-acoes">
          <a class="btn btn-oferta" href="${esc(o.link)}" target="_blank" rel="noopener sponsored">Ir pra loja ›</a>
          <button class="btn-sec" data-desfav="${esc(o.id)}" type="button">Remover</button>
        </div>
      </div>
    </div>`).join("")
    : `<div class="vazio" style="box-shadow:none"><strong>Nenhum favorito ainda</strong>Toca no coração de uma oferta pra salvar ela aqui.</div>`;
  $("#lista-favoritos").querySelectorAll("[data-desfav]").forEach((b) =>
    b.addEventListener("click", () => alternarFavorito(b.dataset.desfav)));
}
function abrirFavoritos(abrir) {
  $("#drawer-favoritos").hidden = !abrir;
  $("#drawer-bg").hidden = !abrir;
  document.body.classList.toggle("gaveta-aberta", abrir);
  if (abrir) renderFavoritos();
}

/* ---------- WhatsApp / utilidades ---------- */
function textoWhats(o) {
  const d = desconto(o);
  const linhas = ["#publi 🔥 " + o.titulo, ""];
  if (o.precoAntigo) linhas.push("De: " + moeda(o.precoAntigo));
  if (o.preco !== null) linhas.push("Por: *" + moeda(o.preco) + "*" + (d ? " (" + d + "% OFF)" : ""));
  if (o.freteGratis) linhas.push("🚚 Frete grátis");
  if (o.cupom?.codigo) {
    linhas.push("", "🎟️ *CUPOM: " + o.cupom.codigo + "*");
    linhas.push("👉 Usa o cupom *" + o.cupom.codigo + "* na hora de pagar pra garantir o desconto"
      + (o.cupom.descricao ? " (" + o.cupom.descricao + ")" : "")
      + (o.cupom.validade ? " — válido até " + o.cupom.validade : "") + ".");
  } else if (o.cupom?.descricao) linhas.push("🎟️ " + o.cupom.descricao);
  if (o.obs) linhas.push("", o.obs);
  linhas.push("", "🛒 " + o.link, "", "📲 Mais drops no canal: " + CANAL);
  return linhas.join("\n");
}
async function copiar(texto) {
  try { await navigator.clipboard.writeText(texto); }
  catch {
    const ta = document.createElement("textarea");
    ta.value = texto; document.body.appendChild(ta); ta.select();
    document.execCommand("copy"); ta.remove();
  }
  toast("Post copiado! Cola lá no canal.");
}
let toastTimer;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("mostra");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("mostra"), 2600);
}

/* ---------- carrossel: transição suave, bolinhas clicáveis, arrastar ---------- */
function ligarCarrossel() {
  const trilho = $("#slides");
  const total = trilho.children.length;
  let atual = 0, timer = null, arrastando = false, inicioX = 0, deltaX = 0, suprimirCliqueAte = 0;
  $("#car-dots").innerHTML = Array.from({ length: total }, (_, i) =>
    `<button type="button" data-dot="${i}" class="${i === 0 ? "ativo" : ""}" aria-label="Ir pro slide ${i + 1}"></button>`).join("");
  const dots = [...$("#car-dots").querySelectorAll("[data-dot]")];
  const pintar = () => {
    trilho.style.transform = `translateX(calc(${-atual * 100}% + ${arrastando ? deltaX : 0}px))`;
    dots.forEach((d, j) => d.classList.toggle("ativo", atual === j));
    [...trilho.children].forEach((sl, j) => sl.classList.toggle("slide-ativo", atual === j));
  };
  const ir = (i) => { atual = (i + total) % total; pintar(); reiniciar(); };
  const reiniciar = () => { clearInterval(timer); timer = setInterval(() => { if (!document.hidden && !arrastando) ir(atual + 1); }, 6000); };
  dots.forEach((d) => d.addEventListener("click", () => ir(Number(d.dataset.dot))));
  trilho.addEventListener("pointerdown", (e) => {
    arrastando = true; inicioX = e.clientX; deltaX = 0;
    trilho.classList.add("arrastando"); trilho.setPointerCapture(e.pointerId);
  });
  trilho.addEventListener("pointermove", (e) => { if (arrastando) { deltaX = e.clientX - inicioX; pintar(); } });
  const soltar = () => {
    if (!arrastando) return;
    arrastando = false; trilho.classList.remove("arrastando");
    if (Math.abs(deltaX) > 8) suprimirCliqueAte = Date.now() + 350;
    if (Math.abs(deltaX) > Math.min(90, trilho.clientWidth * .14)) atual = (atual + (deltaX < 0 ? 1 : -1) + total) % total;
    deltaX = 0; pintar(); reiniciar();
  };
  trilho.addEventListener("pointerup", soltar);
  trilho.addEventListener("pointercancel", soltar);
  trilho.addEventListener("dragstart", (e) => e.preventDefault());
  /* soltar o arrasto não vira clique (nem favorita/abre sem querer) */
  trilho.addEventListener("click", (e) => {
    if (Date.now() < suprimirCliqueAte) { e.preventDefault(); e.stopPropagation(); suprimirCliqueAte = 0; }
  }, true);
  trilho.closest(".hero-carrossel")?.addEventListener("mouseenter", () => clearInterval(timer));
  trilho.closest(".hero-carrossel")?.addEventListener("mouseleave", reiniciar);
  pintar(); reiniciar();
}

/* ---------- render geral ---------- */
function render(reconstruirFiltros = true) {
  if (reconstruirFiltros) renderFiltros();
  renderCatnav();
  renderChips();
  renderFeed();
  $("#fav-count").textContent = favoritos().length;
}
function renderCatnav() {
  const qtdCat = (c) => ofertas.filter((o) => o.categoria === c && o.status !== "invalida" && o.status !== "expirada").length;
  const cats = ["Todas", ...new Set([...CATEGORIAS_BASE, ...ofertas.map((o) => o.categoria)])]
    .filter((c) => c === "Todas" || qtdCat(c) > 0 || estado.categorias.has(c));
  $("#catnav").innerHTML = cats.map((c) =>
    `<button type="button" data-navcat="${esc(c)}" class="${c === "Todas" ? "cat-todas " : ""}${(c === "Todas" && !estado.categorias.size) || estado.categorias.has(c) ? "ativa" : ""}">${c === "Todas" ? icon("menu") + " Todas" : esc(c) + ` <small>${qtdCat(c)}</small>`}</button>`).join("");
  const ativa = $("#catnav").querySelector("button.ativa");
  if (ativa) $("#catnav").scrollTo({ left: ativa.offsetLeft - $("#catnav").clientWidth / 2 + ativa.clientWidth / 2, behavior: "smooth" });
  $("#catnav").querySelectorAll("[data-navcat]").forEach((b) => b.addEventListener("click", () => {
    estado.categorias = b.dataset.navcat === "Todas" ? new Set() : new Set([b.dataset.navcat]);
    if (b.dataset.navcat !== "Todas") registrarEvento("categoria", { categoria: b.dataset.navcat });
    render();
    if (b.dataset.navcat !== "Todas") irProsResultados();
  }));
}

async function carregarAnuncios() {
  const cfg = window.DROP_SUPABASE;
  if (!cfg?.url || !cfg?.publishableKey) return;
  try {
    const r = await fetch(cfg.url + "/rest/v1/anuncios?select=*&order=prioridade.desc,criado_em.desc&limit=4", {
      headers: { apikey: cfg.publishableKey, Authorization: "Bearer " + cfg.publishableKey },
    });
    if (!r.ok) return;
    const anuncios = await r.json();
    const topo = anuncios.find((a) => a.posicao === "topo") || anuncios[0];
    if (!topo) return;
    const el = $("#anuncio-topo");
    el.innerHTML = `<a class="anuncio-card" href="${esc(topo.link)}" target="_blank" rel="noopener sponsored" data-anuncio="${topo.id}">
      ${topo.imagem_url ? `<img src="${esc(topo.imagem_url)}" alt="">` : icon("tag")}
      <span><span class="anuncio-tag">Publicidade</span><h3>${esc(topo.titulo)}</h3><p>${esc(topo.descricao || "")}</p></span>
    </a>`;
    el.hidden = false;
    el.querySelector("[data-anuncio]").addEventListener("click", () => {
      fetch(cfg.url + "/rest/v1/anuncio_cliques", {
        method: "POST", keepalive: true,
        headers: { apikey: cfg.publishableKey, Authorization: "Bearer " + cfg.publishableKey, "Content-Type": "application/json" },
        body: JSON.stringify({ anuncio_id: topo.id }),
      }).catch(() => {});
    });
  } catch { /* sem anúncio, sem problema */ }
}

function ligarReveal() {
  window.__reveal = ligarRevealInterno;
  ligarRevealInterno();
}
function ligarRevealInterno() {
  const io = new IntersectionObserver((entradas) => {
    entradas.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("visivel"); io.unobserve(e.target); } });
  }, { threshold: 0.08 });
  document.querySelectorAll(".secao,.cat-tile,.cupom-box,.anuncio-card").forEach((el) => {
    el.classList.add("reveal"); io.observe(el);
  });
}

/* ---------- faixa de diferencial, cupom no topo e datas fortes ---------- */
function cuponsAtivosTodos() {
  const mapa = new Map();
  const valido = (c) => c && c.codigo && c.status !== "expirado" && (!c.validade || new Date(c.validade) >= new Date());
  for (const c of cupons) if (valido(c)) mapa.set(c.codigo, c);
  for (const o of ofertas) if (valido(o.cupom)) mapa.set(o.cupom.codigo, { ...o.cupom, loja: o.loja });
  return [...mapa.values()];
}
function proximaDataForte(hoje = new Date()) {
  const domingo = (ano, mes, n) => { const d = new Date(ano, mes, 1); d.setDate(1 + ((7 - d.getDay()) % 7) + (n - 1) * 7); return d; };
  const blackFriday = (ano) => { const d = new Date(ano, 10, 30); d.setDate(30 - ((d.getDay() + 2) % 7)); return d; };
  const eventos = (ano) => [
    ["Volta às aulas", new Date(ano, 0, 10)],
    ["Dia do Consumidor", new Date(ano, 2, 15)],
    ["Dia das Mães", domingo(ano, 4, 2)],
    ["Dia dos Namorados", new Date(ano, 5, 12)],
    ["Volta às aulas", new Date(ano, 6, 10)],
    ["Dia dos Pais", domingo(ano, 7, 2)],
    ["Dia das Crianças", new Date(ano, 9, 12)],
    ["Black Friday", blackFriday(ano)],
    ["Natal", new Date(ano, 11, 25)],
  ];
  const inicio = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  const todos = [...eventos(hoje.getFullYear()), ...eventos(hoje.getFullYear() + 1)]
    .filter(([, d]) => d >= inicio).sort((a, b) => a[1] - b[1]);
  const [nome, data] = todos[0];
  return { nome, data, dias: Math.round((data - inicio) / 86400e3) };
}
function renderDiferencial() {
  const ativos = cuponsAtivosTodos();
  const badge = $("#nav-cupons-count");
  if (badge) { badge.textContent = ativos.length; badge.hidden = !ativos.length; }
}
function renderCupomBanner() {
  const el = $("#cupom-banner");
  const ativos = cuponsAtivosTodos();
  const titulo = $("#hero-natal-titulo"), btn = $("#hero-natal-btn");
  if (titulo && btn && ativos.length) {
    titulo.innerHTML = "Cupons e ofertas<br>pra fechar o ano<br><span>pagando menos</span>";
    btn.textContent = "Ver cupons"; btn.href = urlV("cupons.html");
  }
  if (!el) return;
  if (!ativos.length) { el.hidden = true; return; }
  const c = ativos[0];
  el.innerHTML = `<div class="cupom-banner-in">${icon("ticket")}
    <span><strong>Cupom ativo:</strong> ${esc(c.descricao || "desconto na loja")}</span>
    <button type="button" class="cupom-codigo grande" data-cupom-banner="${esc(c.codigo)}">${esc(c.codigo)} ⧉</button>
    <a href="${urlV("cupons.html")}">Ver todos os cupons ›</a></div>`;
  el.hidden = false;
  el.querySelector("[data-cupom-banner]").addEventListener("click", async (e) => {
    try { await navigator.clipboard.writeText(e.currentTarget.dataset.cupomBanner); } catch {}
    toast("Cupom " + e.currentTarget.dataset.cupomBanner + " copiado!");
  });
}

/* Busca com sugestões (inspirado no Buscapé): produto, foto e preço enquanto digita */
function ligarSugestoes() {
  const input = $("#busca"), form = $("#search-form");
  if (!input || !form) return;
  /* Dropdown fora do header/form (body + fixed): nenhum overflow/stacking
     de ancestral esconde a sugestão. Digitar SÓ mostra o dropdown —
     sem filtrar, sem mudar URL, sem rolar. Enter/clique filtra e rola. */
  document.querySelectorAll(".sugestoes").forEach((e) => e.remove());
  const caixa = document.createElement("div");
  caixa.className = "sugestoes"; caixa.hidden = true;
  document.body.appendChild(caixa);
  const fechar = () => { caixa.hidden = true; };
  const posicionar = () => {
    const r = form.getBoundingClientRect();
    caixa.style.left = Math.max(8, r.left) + "px";
    caixa.style.top = (r.bottom + 8) + "px";
    caixa.style.width = Math.min(r.width, innerWidth - 16) + "px";
  };
  const mostrar = () => {
    const q = semAcento(input.value.trim());
    if (q.length < 2) return fechar();
    const achadas = ofertas.filter((o) => o.status !== "invalida" && o.status !== "expirada" &&
      semAcento(o.titulo + " " + o.categoria + " " + (o.marca || "")).includes(q)).slice(0, 6);
    if (!achadas.length) return fechar();
    caixa.innerHTML = achadas.map((o) => `<button type="button" class="sugestao" data-sug="${esc(o.titulo)}">
      ${o.imagem ? `<img src="${esc(o.imagem)}" alt="">` : ""}
      <span class="sug-txt">${esc(o.titulo)}<small>${esc(lojaDe(o).nome)} · ${esc(o.categoria)}</small></span>
      ${o.preco !== null ? `<strong>${moeda(o.preco)}</strong>` : ""}</button>`).join("");
    posicionar(); caixa.hidden = false;
    caixa.querySelectorAll("[data-sug]").forEach((b) => b.addEventListener("mousedown", (e) => {
      e.preventDefault();
      input.value = b.dataset.sug; estado.busca = b.dataset.sug; registrarEvento("busca", { termo: estado.busca }); fechar(); render(); irProsResultados();
    }));
  };
  input.addEventListener("input", mostrar);
  input.addEventListener("focus", mostrar);
  input.addEventListener("keydown", (e) => { if (e.key === "Escape") fechar(); });
  form.addEventListener("submit", fechar);
  document.addEventListener("click", (e) => { if (!form.contains(e.target) && !caixa.contains(e.target)) fechar(); });
  addEventListener("resize", () => { if (!caixa.hidden) posicionar(); });
  addEventListener("scroll", () => { if (!caixa.hidden) posicionar(); }, { passive: true });
}
/* Buscas em alta: categorias com oferta + maiores descontos, um clique */
function renderAchadinhos() {
  const el = $("#achadinhos-lojas"); if (!el) return;
  const porLoja = [...new Set(ofertas.map((o) => o.loja))].map((loja) => {
    const daLoja = ofertas.filter((o) => o.loja === loja && o.status !== "invalida" && o.status !== "expirada");
    return { loja, nome: lojaDe(daLoja[0] || { loja }).nome, maior: Math.max(0, ...daLoja.map(desconto)), n: daLoja.length };
  }).filter((x) => x.n > 0).sort((a, b) => b.maior - a.maior);
  if (!porLoja.length) { el.hidden = true; return; }
  el.innerHTML = `<div class="secao-head"><h2>Achadinhos por loja</h2></div>
    <div class="circulos-lojas">${porLoja.map((x) => `<button type="button" class="circulo-loja" data-loja-circ="${esc(x.loja)}">
      <span class="circulo loja-${esc(x.loja)}"><span class="circulo-badge ${esc((LOJAS[x.loja]||{}).classe || x.loja)}">${(window.DROP_LOGOS_LOJAS||{})[x.loja] ? `<img src="${(window.DROP_LOGOS_LOJAS||{})[x.loja]}" alt="" loading="lazy" onerror="this.parentNode.textContent='${esc((LOJAS[x.loja]||{}).sigla || "")}'">` : esc((LOJAS[x.loja]||{}).sigla || x.nome.slice(0,2).toUpperCase())}</span>${x.maior ? `até<br><strong>${x.maior}% OFF</strong>` : `<strong>${x.n}</strong><br>ofertas`}</span>
      <span>${esc(x.nome)}</span></button>`).join("")}</div>`;
  el.hidden = filtrando();
  el.querySelectorAll("[data-loja-circ]").forEach((b) => b.addEventListener("click", () => {
    estado.lojas = new Set([b.dataset.lojaCirc]); estado.modoBusca = true; render(); irProsResultados();
  }));
}
function renderEmAlta() {
  const el = $("#em-alta"); if (!el) return;
  const cats = CATEGORIAS_BASE.filter((c) => ofertas.some((o) => o.categoria === c && o.status !== "invalida" && o.status !== "expirada")).slice(0, 6);
  if (!cats.length) return;
  el.innerHTML = `<span class="em-alta-rotulo">${icon("flame")} Em alta:</span>` +
    cats.map((c) => `<button type="button" data-alta="${esc(c)}">${esc(c)}</button>`).join("") +
    `<span class="chips-rapidos">
       <button type="button" data-rapido="menor">Menor preço</button>
       <button type="button" data-rapido="desconto">Maior desconto</button>
       <button type="button" data-rapido="frete">Frete grátis</button>
       <button type="button" data-rapido="cupom">Com cupom</button>
     </span>`;
  el.querySelectorAll("[data-rapido]").forEach((b) => b.addEventListener("click", () => {
    const tipo = b.dataset.rapido;
    if (tipo === "menor") estado.ordenar = "menor-preco";
    if (tipo === "desconto") estado.ordenar = "maior-desconto";
    if (tipo === "frete") estado.freteGratis = true;
    if (tipo === "cupom") estado.descontoMin = 1;
    estado.modoBusca = true;
    const sel = $("#ordenar"); if (sel) sel.value = estado.ordenar;
    render(); irProsResultados();
  }));
  el.hidden = false;
  el.querySelectorAll("[data-alta]").forEach((b) => b.addEventListener("click", () => {
    estado.categorias = new Set([b.dataset.alta]); render(); irProsResultados();
  }));
}

async function init() {
  lerURL();
  if (location.hash === "#favoritos") abrirFavoritos(true);
  addEventListener("hashchange", () => { if (location.hash === "#favoritos") abrirFavoritos(true); });
  const feedEl = $("#feed");
  if (feedEl && !feedEl.innerHTML.trim()) feedEl.innerHTML = `<div class="skeleton-grade" aria-hidden="true">${'<div class="skeleton-card"><span class="sk-img"></span><span class="sk-linha larga"></span><span class="sk-linha"></span><span class="sk-linha curta"></span></div>'.repeat(8)}</div><p class="carregando-txt">Garimpando as ofertas…</p>`;
  try {
    const r = await fetch("ofertas.json?v=" + Date.now());
    const dados = await r.json();
    if (Array.isArray(dados)) {
      ofertas = dados.map(normalizar);
    } else {
      LOJAS = { ...LOJAS_PADRAO }; for (const [k, v] of Object.entries(dados.lojas || {})) LOJAS[k] = { ...(LOJAS_PADRAO[k] || {}), ...Object.fromEntries(Object.entries(v || {}).filter(([, x]) => x)) };
      ofertas = (dados.ofertas || []).map(normalizar);
      cupons = dados.cupons || [];
    }
  } catch { ofertas = []; }

  /* ofertas coladas pelo dashboard (Supabase) entram junto das do ofertas.json */
  try {
    const cfg = window.DROP_SUPABASE;
    if (cfg?.url && cfg?.publishableKey) {
      const r = await fetch(cfg.url + "/rest/v1/ofertas_site?select=*&order=criado_em.desc&limit=500", {
        headers: { apikey: cfg.publishableKey, Authorization: "Bearer " + cfg.publishableKey },
      });
      if (r.ok) {
        const brutas = await r.json();
        const cfgCupons = brutas.find((o) => o.id === "__cupons__");
        try { const lista = JSON.parse(cfgCupons?.titulo || "[]"); if (Array.isArray(lista)) cupons = [...lista.filter((c) => c && c.codigo && c.ativo !== false), ...cupons]; } catch {}
        const cfgCats = brutas.find((o) => o.id === "__categorias__");
        try { const extras = JSON.parse(cfgCats?.titulo || "[]"); if (Array.isArray(extras)) CATEGORIAS_BASE = [...new Set([...CATEGORIAS_BASE, ...extras.filter((c) => typeof c === "string" && c.trim() && c !== "Outros")])]; } catch {}
        const doBanco = brutas.filter((o) => !String(o.id || "").startsWith("__") && o.status !== "pendente" && o.status !== "erro").map(normalizar);
        const links = new Set(ofertas.map((o) => o.link));
        ofertas = [...doBanco.filter((o) => !links.has(o.link)), ...ofertas];
        try { const mapa = await (await fetch("avaliacoes.json?t=" + Date.now())).json();
          for (const o of ofertas) { const a = mapa[o.link]; if (a && !o.avaliacao) { o.avaliacao = a.avaliacao; o.avaliacoes = a.avaliacoes; } } } catch {}
      }
      const ro = await fetch(cfg.url + "/rest/v1/ofertas_ocultas?select=link", {
        headers: { apikey: cfg.publishableKey, Authorization: "Bearer " + cfg.publishableKey },
      });
      if (ro.ok) {
        const ocultos = new Set((await ro.json()).map((o) => o.link));
        ofertas = ofertas.filter((o) => !ocultos.has(o.link));
      }
    }
  } catch { /* banco fora do ar: site segue com o ofertas.json */ }

  $("#search-form").addEventListener("submit", (e) => { e.preventDefault(); estado.busca = $("#busca").value.trim(); if (estado.busca) registrarEvento("busca", { termo: estado.busca }); render(); irProsResultados(); });
  /* digitar só mostra sugestões: sem render nem rolagem até Enter ou clique numa sugestão */
  $("#ordenar").addEventListener("change", (e) => { estado.ordenar = e.target.value; render(false); renderChips(); renderFeed(); });
  $("#limpar-filtros").addEventListener("click", limparFiltros);
  $("#brand").addEventListener("click", (e) => { e.preventDefault(); limparFiltros(); window.scrollTo({ top: 0, behavior: "smooth" }); });
  $("#btn-favoritos").addEventListener("click", (e) => { e.preventDefault(); abrirFavoritos(true); });
  $("#fechar-favoritos").addEventListener("click", () => abrirFavoritos(false));
  $("#drawer-bg").addEventListener("click", () => abrirFavoritos(false));
  /* gaveta de filtros no celular: fundo, X, Esc e Aplicar fecham */
  const filtrosBg = document.createElement("div");
  filtrosBg.className = "drawer-bg filtros-bg"; filtrosBg.hidden = true;
  document.body.appendChild(filtrosBg);
  const flutuante = document.createElement("button");
  flutuante.type = "button"; flutuante.id = "filtros-flutuante"; flutuante.className = "filtros-flutuante";
  flutuante.innerHTML = `${icon("filter")} Filtros`;
  document.body.appendChild(flutuante);
  const aplicar = document.createElement("button");
  aplicar.type = "button"; aplicar.className = "btn btn-oferta aplicar-filtros"; aplicar.textContent = "Aplicar filtros";
  $("#sidebar").appendChild(aplicar);
  const abrirFiltros = (abrir) => {
    $("#sidebar").classList.toggle("aberta", abrir);
    filtrosBg.hidden = !abrir;
    document.body.classList.toggle("gaveta-aberta", abrir);
    flutuante.setAttribute("aria-expanded", String(abrir));
  };
  $("#abrir-filtros").addEventListener("click", () => abrirFiltros(true));
  flutuante.addEventListener("click", () => abrirFiltros(true));
  $("#fechar-filtros").addEventListener("click", () => abrirFiltros(false));
  filtrosBg.addEventListener("click", () => abrirFiltros(false));
  aplicar.addEventListener("click", () => { abrirFiltros(false); irProsResultados(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { abrirFiltros(false); abrirFavoritos(false); } });
  document.querySelectorAll("[data-goto-cat]").forEach((b) => b.addEventListener("click", () => {
    estado.categorias = new Set([b.dataset.gotoCat]);
    render();
    irProsResultados();
  }));

  document.querySelectorAll('.mainnav-link[href*="#favoritos"], #btn-favoritos').forEach((a) =>
    a.addEventListener("click", (e) => { e.preventDefault(); abrirFavoritos(true); }));
  ligarCarrossel();
  ligarSugestoes();
  renderAchadinhos();
  renderEmAlta();
  carregarAnuncios();
  ligarReveal();
  render();
  renderFavoritos();
  renderDiferencial();
  renderCupomBanner();
  if (location.hash === "#favoritos") abrirFavoritos(true);
}
init();
