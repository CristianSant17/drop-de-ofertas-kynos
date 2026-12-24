#!/usr/bin/env node
/* Tracker do Drop de Ofertas
   Lê inbox/links.txt (texto bagunçado colado do WhatsApp/Telegram ou só links),
   extrai título, preço, cupom e link de afiliado, tenta enriquecer com os dados
   públicos da página do produto (Open Graph / JSON-LD) e cadastra em ofertas.json.
   Blocos só de cupons viram a lista "cupons". Duplicados são barrados.
   Sem cookies, sem login, sem evasão anti-bot: se a loja bloquear a leitura,
   a oferta entra com o que veio no texto colado e marcada pra revisão. */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const INBOX = join(RAIZ, "inbox", "links.txt");
const OFERTAS = join(RAIZ, "ofertas.json");
const LOG = join(RAIZ, "tracker-log.json");
const DRY = process.env.TRACKER_DRY === "1";

const LOJAS = [
  { chave: "mercadolivre", padrao: /(meli\.la|mercadolivre\.com\.br|mercadolibre\.com)/i },
  { chave: "amazon", padrao: /(amazon\.com\.br|amzn\.to|link\.amazon)/i },
  { chave: "shopee", padrao: /(shopee\.com\.br|s\.shopee\.com\.br)/i },
  { chave: "magalu", padrao: /(magazineluiza\.com\.br|magalu\.com\.br|mglu\.co)/i },
];
const CATEGORIAS = [
  ["Monitores", /monitor|ultrawide/i],
  ["Periféricos", /teclado|mouse|mousepad|headset|webcam|controle|gamepad|volante/i],
  ["Áudio", /fone|caixa de som|soundbar|microfone|interface de áudio/i],
  ["PC Gamer", /placa de vídeo|gpu|processador|ryzen|intel|ssd|nvme|memória ram|placa-mãe|fonte|gabinete|notebook|pc gamer|water cooler/i],
  ["Celulares", /smartphone|celular|iphone|galaxy|redmi|poco|carregador|smartwatch/i],
  ["Games", /playstation|xbox|nintendo|jogo(?! (de )?(facas|panelas|cama))|game\b/i],
  ["Mobilidade", /triciclo|bicicleta|bike|patinete|moto elétrica|scooter|hoverboard/i],
  ["Roupas", /cueca|meia|camiseta|camisa|calça|bermuda|tênis|sapato|chinelo|vestido|blusa|jaqueta|boné/i],
  ["Beleza", /perfume|shampoo|condicionador|maquiagem|batom|skincare|hidratante|protetor solar|barbeador|secador de cabelo|chapinha|escova secadora|escova elétrica|sérum|serum|limpeza facial|principia|kaiak|colônia|deo parfum/i],
  ["Esporte", /bola de|halter|anilha|colchonete|garrafa térmica|mochila|barraca|pesca|camping|skate|patins/i],
  ["Brinquedos", /brinquedo|lego|boneca|pelúcia|quebra-cabeça|jogo de tabuleiro/i],
  ["Casa", /chaleira|panela|jogo de cama|lençol|toalha|cortina|tapete|mesa|cadeira|sofá|guarda-roupa|estante|prateleira|luminária|abajur|facas?\b|talheres/i],
  ["Casa Tech", /air fryer|fritadeira|robô aspirador|aspirador|echo|alexa|smart tv|tv \d|organizador|geladeira|fogão|micro-ondas|cafeteira|liquidificador|ventilador|ar-condicionado|máquina de lavar/i],
];

export function extrairUrls(texto) {
  return [...texto.matchAll(/https?:\/\/[^\s<>"')\]]+/gi)].map((m) => m[0].replace(/[.,;]+$/, ""));
}
export function lojaDaUrl(url) {
  return LOJAS.find((l) => l.padrao.test(url))?.chave || null;
}
export function parsePreco(texto) {
  const m = texto.match(/R\$\s*([\d.]+,\d{2}|[\d.]+)/);
  if (!m) return null;
  return Number(m[1].replace(/\./g, "").replace(",", "."));
}
export function parseCupom(texto) {
  const linhas = texto.split("\n");
  for (const linha of linhas) {
    const m = linha.match(/cupom[^A-Z0-9]*([A-Z0-9]{4,24})\b/i);
    if (m && !/^(de|do|da|com|para|off)$/i.test(m[1])) {
      return { codigo: m[1].toUpperCase(), descricao: linha.replace(/[*🎟️]/g, "").trim() };
    }
    const pct = linha.match(/cupom de\s*(\d+%\s*OFF[^*\n]*)/i);
    if (pct) return { codigo: "", descricao: "Cupom de " + pct[1].trim() };
  }
  return null;
}
export function parseTitulo(texto, url) {
  for (const linhaBruta of texto.split("\n")) {
    const linha = linhaBruta.replace(/[*_~]/g, "").trim();
    if (!linha || linha.includes(url) || /^https?:/i.test(linha)) continue;
    if (/cupom|compre aqui|entre no|grupo de ofertas|anúncio|telegram|whatsapp/i.test(linha)) continue;
    const semPreco = linha.replace(/\s*(por|de)\s*R\$.*$/i, "").trim();
    if (semPreco.length >= 8) return semPreco;
  }
  return "";
}
export function adivinharCategoria(titulo) {
  return CATEGORIAS.find(([, re]) => re.test(titulo))?.[0] || "Outros";
}
export function adivinharAtributos(titulo) {
  const attrs = {};
  const t = String(titulo || "");
  const pot = t.match(/(\d{3,5})\s*(?:w|watts)\b/i); if (pot) attrs.potencia = pot[1] + "W";
  const btu = t.match(/(\d{4,5})\s*btus?\b/i); if (btu) attrs.potencia = btu[1] + " BTUs";
  const cam = t.match(/(\d{2,3})\s*mp\b/i); if (cam) attrs.camera = cam[1] + "MP";
  const ram = t.match(/(\d{1,3})\s*gb\s*(?:de\s*)?(?:ram|memória)/i) || t.match(/memória[^\d]{0,12}(\d{1,3})\s*gb/i); if (ram) attrs.memoria = ram[1] + "GB RAM";
  const arm = t.match(/(\d{2,4})\s*gb\s*(?:ssd|armazenamento|interno)/i) || t.match(/(\d)\s*tb\b/i); if (arm) attrs.armazenamento = arm[0].toUpperCase().replace(/\s+/g," ");
  const cap = t.match(/(\d+(?:[.,]\d+)?)\s*(?:l|litros)\b/i); if (cap && /fritadeira|air fryer|geladeira|liquidificador|cafeteira/i.test(t)) attrs.capacidade = cap[1].replace(".",",") + "L";
  const volt = t.match(/\b(110|127|220)\s*v\b/i); if (volt) attrs.voltagem = volt[1] + "V";
  const bat = t.match(/(\d{3,5})\s*mah\b/i); if (bat) attrs.bateria = bat[1] + "mAh";
  const pol = titulo.match(/(\d{2}(?:[.,]\d)?)\s*(?:"|polegadas|pol\b)/i) || titulo.match(/tela de\s*(\d{2})/i);
  if (pol) attrs.polegadas = Number(pol[1].replace(",", "."));
  const hz = titulo.match(/(\d{2,3})\s*hz/i);
  if (hz) attrs.hz = hz[1] + "Hz";
  if (/full hd|1080p/i.test(titulo)) attrs.resolucao = "Full HD";
  else if (/qhd|1440p|2k/i.test(titulo)) attrs.resolucao = "QHD";
  else if (/4k|uhd/i.test(titulo)) attrs.resolucao = "4K";
  return attrs;
}
export function slug(s) {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
}

/* blocos separados por linha com --- ; sem separador, cada link de loja vira um bloco */
export function dividirBlocos(texto) {
  const limpo = texto.split("\n").filter((l) => !l.trim().startsWith("#")).join("\n").trim();
  if (!limpo) return [];
  if (/^---$/m.test(limpo)) return limpo.split(/^---$/m).map((b) => b.trim()).filter(Boolean);
  return [limpo];
}

function tituloSlug(url) {
  try {
    const partes = new URL(url).pathname.split("/").filter(Boolean);
    const slug = partes.find((p) => p.includes("-") && p.length > 12);
    return slug ? decodeURIComponent(slug).replace(/-/g, " ") : "";
  } catch { return ""; }
}
export async function buscarMeta(url) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    const resp = await fetch(url, {
      redirect: "follow",
      signal: ctrl.signal,
      headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", "accept-language": "pt-BR,pt;q=0.9", accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8", "upgrade-insecure-requests": "1" },
    });
    clearTimeout(timer);
    const finalUrl = resp.url || url;
    const html = (await resp.text()).slice(0, 2500000);
    const meta = (prop) => {
      const m = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`, "i"))
        || html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${prop}["']`, "i"));
      return m ? m[1].replace(/&amp;/g, "&") : "";
    };
    let jsonLd = {};
    for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
      try {
        const dados = JSON.parse(m[1]);
        const itens = Array.isArray(dados) ? dados : [dados];
        const produto = itens.find((i) => i && (i["@type"] === "Product" || i.offers));
        if (produto) { jsonLd = produto; break; }
      } catch { /* ignora JSON-LD quebrado */ }
    }
    const ofertaLd = Array.isArray(jsonLd.offers) ? jsonLd.offers[0] : jsonLd.offers || {};
    const imagemLd = Array.isArray(jsonLd.image) ? jsonLd.image[0] : jsonLd.image;
    /* Galeria: links originais da loja (sem baixar nada) — JSON-LD, og:image,
       fotos do ML (mlstatic) e da Amazon (media-amazon hiRes). */
    const limparUrlImg = (u) => String(typeof u === "object" ? (u?.url || u?.contentUrl || "") : u || "")
      .replace(/&amp;/g, "&").trim();
    const grandeML = (u) => u.replace(/-[A-Z]\.(webp|jpg|jpeg|png)(\?.*)?$/i, "-F.jpg");
    const galeriaBruta = [
      ...(Array.isArray(jsonLd.image) ? jsonLd.image : [jsonLd.image]),
      ...[...html.matchAll(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/gi)].map((m) => m[1]),
      ...[...html.matchAll(/https:\/\/http2\.mlstatic\.com\/D_NQ_NP[^\s"'<>]+/gi)].map((m) => grandeML(m[0])),
      ...[...html.matchAll(/"hiRes"\s*:\s*"(https:\/\/m\.media-amazon\.com\/images\/I\/[^"]+)"/gi)].map((m) => m[1]),
      ...[...html.matchAll(/data-old-hires="(https:\/\/m\.media-amazon\.com\/images\/I\/[^"]+)"/gi)].map((m) => m[1]),
    ].map(limparUrlImg).filter((u) => /^https:\/\//.test(u) && /\.(jpe?g|png|webp)(\?|$)/i.test(u));
    const vistos = new Set();
    const imagens = galeriaBruta.filter((u) => {
      const chave = u.replace(/-[A-Z]\.(webp|jpg|jpeg|png)$/i, "").replace(/\._[A-Z0-9_,]+_\./i, ".");
      if (vistos.has(chave)) return false;
      vistos.add(chave); return true;
    }).slice(0, 8);
    /* Vídeo só se for arquivo direto acessível (og:video / JSON-LD), sem inventar */
    const videoLd = (Array.isArray(jsonLd.video) ? jsonLd.video[0] : jsonLd.video)?.contentUrl || "";
    const videoBruto = meta("og:video") || meta("og:video:url") || videoLd;
    const video = /^https:\/\/[^\s"']+\.(mp4|webm)(\?|$)/i.test(videoBruto) ? videoBruto : "";
    /* Amazon não traz OG/JSON-LD útil: lê título/preço/foto do HTML público */
    const textoTag = (re) => { const m = html.match(re); return m ? m[1].replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").trim() : ""; };
    const precoTag = (re) => { const t = textoTag(re); const m = t.match(/R\$\s*([\d.]+,\d{2})/); return m ? Number(m[1].replace(/\./g, "").replace(",", ".")) : null; };
    const tituloAmz = textoTag(/id="productTitle"[^>]*>([\s\S]*?)<\/(?:span|h1)>/)
      || textoTag(/<title>([^<]+)<\/title>/).replace(/\s*\|\s*Amazon\.com\.br.*$/i, "");
    const regiaoPreco = html.slice(Math.max(0, html.indexOf('id="corePrice"')));
    const precoAmz = precoTag(/class="a-price[^"]*priceToPay[^"]*"[^>]*>[\s\S]*?class="a-offscreen">([^<]+)</)
      || (() => { const m = regiaoPreco.match(/class="a-offscreen">\s*R\$\s*([\d.]+,\d{2})/); return m ? Number(m[1].replace(/\./g, "").replace(",", ".")) : null; })();
    const antigoAmz = precoTag(/class="a-price a-text-price[^"]*"[^>]*>[\s\S]*?class="a-offscreen">([^<]+)</);
    const imagemAmz = (html.match(/data-old-hires="([^"]+)"/) || [])[1]
      || (html.match(/id="landingImage"[^>]*src="([^"]+)"/) || [])[1] || "";
    /* Avaliação real da página: JSON-LD, ML (reviews_rating), Amazon
       (X de 5 estrelas + contagem de análises). Sem inventar. */
    const numBR = (x) => { if (x == null) return null; const t = String(x); return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t); };
    let avaliacao = jsonLd.aggregateRating?.ratingValue ? Number(jsonLd.aggregateRating.ratingValue) : null;
    let avaliacoes = (jsonLd.aggregateRating?.reviewCount ?? jsonLd.aggregateRating?.ratingCount) ? Number(jsonLd.aggregateRating.reviewCount ?? jsonLd.aggregateRating.ratingCount) : null;
    if (avaliacao == null) { const m = html.match(/"reviews_rating"\s*:\s*([\d.]+)/) || html.match(/([\d.,]+)\s*de\s*5\s*estrelas/i); if (m) avaliacao = numBR(m[1]); }
    if (avaliacoes == null) { const m = html.match(/acrCustomerReviewText"[^>]*aria-label="([\d.]+)/) || html.match(/"reviewCount"\s*:\s*"?(\d+)/) || html.match(/([\d.]+)\s*(?:avaliações|opiniões|análises)/i); if (m) avaliacoes = Number(String(m[1]).replace(/\./g, "")); }
    if (!(avaliacao > 0 && avaliacao <= 5)) avaliacao = null;
    if (!(avaliacoes > 0)) avaliacoes = null;
    return {
      finalUrl,
      titulo: jsonLd.name || meta("og:title") || tituloAmz || tituloSlug(finalUrl),
      imagem: imagens[0] || imagemLd || meta("og:image") || imagemAmz,
      imagens,
      video,
      preco: ofertaLd.price ? Number(ofertaLd.price) : precoAmz,
      precoAntigo: antigoAmz,
      avaliacao,
      avaliacoes,
      descricao: jsonLd.description || meta("og:description"),
    };
  } catch {
    return null;
  }
}

function idDoProduto(url) {
  const m = url.match(/\b(MLB|MLBU)[- ]?(\d{6,})\b/i);
  return m ? (m[1] + m[2]).toUpperCase() : null;
}

export async function processarBloco(bloco, existentes) {
  const urls = extrairUrls(bloco);
  const urlLoja = urls.find((u) => lojaDaUrl(u));
  const cupom = parseCupom(bloco);

  /* bloco só de cupons: várias linhas "🎟️ CODIGO" + regra */
  const codigos = [...bloco.matchAll(/🎟️\s*([A-Z0-9]{4,24}(?:\s*,\s*[A-Z0-9]{4,24})*)/g)]
    .flatMap((m) => m[1].split(",").map((c) => c.trim()));
  if (!urlLoja || (codigos.length >= 2 && /cupons/i.test(bloco))) {
    if (!codigos.length) return { tipo: "ignorado", motivo: "sem link de loja nem cupons" };
    const linhas = bloco.split("\n");
    const cupons = codigos.map((codigo) => {
      const idx = linhas.findIndex((l) => l.includes(codigo));
      const regra = (linhas[idx + 1] || "").replace(/[⚠️*]/g, "").trim();
      return { codigo, descricao: regra, loja: "mercadolivre", linkAtivar: urlLoja || "", criadoEm: new Date().toISOString() };
    });
    return { tipo: "cupons", cupons };
  }

  const loja = lojaDaUrl(urlLoja);
  const tituloTexto = parseTitulo(bloco, urlLoja);
  const precoTexto = parsePreco(bloco);
  const antigoM = bloco.match(/\bDe:?\s*R\$\s*([\d.]+,\d{2}|[\d.]+)/i);
  const precoAntigoTexto = antigoM ? Number(antigoM[1].replace(/\./g, "").replace(",", ".")) : null;
  const meta = await buscarMeta(urlLoja);
  const titulo = (meta?.titulo || tituloTexto || "").replace(/\s*\|\s*Mercado Livre.*$/i, "").replace(/\s*-\s*R\$[\d.,]+\s*$/i, "").trim();
  const itemId = idDoProduto(meta?.finalUrl || urlLoja);

  const duplicada = existentes.some((o) =>
    o.link === urlLoja || (itemId && o.itemId === itemId) ||
    (titulo && o.titulo?.toLowerCase() === titulo.toLowerCase() && o.preco === (precoTexto ?? meta?.preco)));
  if (duplicada) return { tipo: "duplicada", titulo: titulo || urlLoja };

  const agora = new Date();
  const oferta = {
    id: (slug(titulo) || "oferta") + "-" + agora.toISOString().slice(0, 10),
    itemId: itemId || undefined,
    titulo: titulo || "Oferta (revisar título)",
    categoria: adivinharCategoria(titulo),
    loja,
    atributos: { ...adivinharAtributos(titulo), ...adivinharAtributos(meta?.descricao || "") },
    preco: precoTexto ?? meta?.preco ?? null,
    precoAntigo: (precoAntigoTexto || meta?.precoAntigo) && (precoAntigoTexto || meta?.precoAntigo) > (precoTexto ?? meta?.preco ?? 0) ? (precoAntigoTexto || meta?.precoAntigo) : undefined,
    imagem: meta?.imagem ? meta.imagem.replace(/-[A-Z]\.(webp|jpg|jpeg|png)(\?.*)?$/i, "-F.jpg") : "",
    imagens: (meta?.imagens || []).map((u) => u.replace(/-[A-Z]\.(webp|jpg|jpeg|png)(\?.*)?$/i, "-F.jpg")),
    video: meta?.video || undefined,
    link: urlLoja,
    cupom: cupom || undefined,
    avaliacao: meta?.avaliacao || undefined,
    avaliacoes: meta?.avaliacoes || undefined,
    obs: cupom?.descricao || "",
    responsavel: undefined,
    status: "valida",
    ultimaVerificacao: agora.toISOString(),
    data: agora.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }),
    criadoEm: agora.toISOString(),
    revisao: (!titulo || (precoTexto ?? meta?.preco) == null || !meta?.imagem) ? true : undefined,
  };
  return { tipo: "oferta", oferta };
}

async function main() {
  const texto = existsSync(INBOX) ? readFileSync(INBOX, "utf8") : "";
  const blocos = dividirBlocos(texto);
  const dados = JSON.parse(readFileSync(OFERTAS, "utf8"));
  const lista = Array.isArray(dados) ? { ofertas: dados } : dados;
  lista.ofertas = lista.ofertas || [];
  lista.cupons = lista.cupons || [];
  lista.postagens = lista.postagens || [];
  const responsavelDe = (categoria) =>
    (lista.equipe || []).find((m) => (m.categorias || []).includes(categoria))?.nome ||
    (["Casa Tech", "Casa", "Roupas", "Beleza"].includes(categoria) ? "Carioca" : "Cristian");

  const relatorio = { executadoEm: new Date().toISOString(), blocos: blocos.length, adicionadas: [], cupons: [], duplicadas: [], ignorados: [] };
  for (const bloco of blocos) {
    const postagem = bloco.match(/^POSTAGEM\|([^|]+)\|([^|]+)\|(\S+)/m);
    if (postagem) {
      const [, ofertaId, quem, quando] = postagem;
      if (!lista.postagens.some((x) => x.ofertaId === ofertaId && x.quem === quem)) {
        lista.postagens.unshift({ ofertaId, quem, quando });
        const oferta = lista.ofertas.find((o) => o.id === ofertaId);
        if (oferta) oferta.postadaPor = quem;
        relatorio.adicionadas.push("postagem: " + ofertaId + " por " + quem);
      }
      continue;
    }
    const r = await processarBloco(bloco, lista.ofertas);
    if (r.tipo === "oferta") r.oferta.responsavel = responsavelDe(r.oferta.categoria) || undefined;
    if (r.tipo === "oferta") { lista.ofertas.unshift(r.oferta); relatorio.adicionadas.push(r.oferta.titulo); }
    else if (r.tipo === "cupons") {
      for (const c of r.cupons) {
        if (!lista.cupons.some((x) => x.codigo === c.codigo)) { lista.cupons.unshift(c); relatorio.cupons.push(c.codigo); }
      }
    }
    else if (r.tipo === "duplicada") relatorio.duplicadas.push(r.titulo);
    else relatorio.ignorados.push(r.motivo);
  }

  console.log(JSON.stringify(relatorio, null, 2));
  if (DRY) return;
  writeFileSync(OFERTAS, JSON.stringify(lista, null, 2) + "\n");
  writeFileSync(LOG, JSON.stringify(relatorio, null, 2) + "\n");
  if (blocos.length) {
    writeFileSync(INBOX, `# Cole aqui os links/textos de ofertas (um bloco por oferta, separados por uma linha com ---).
# O tracker lê, organiza e cadastra no site sozinho. Exemplos de formato no README.
`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
