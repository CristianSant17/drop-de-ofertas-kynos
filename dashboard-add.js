/* Drop de Ofertas — colar link de afiliado no dashboard e publicar na hora.
   Cola o link (ou o texto inteiro do post), aperta Enter: busca título/foto/preço
   da página pública, cadastra no Supabase e a oferta aparece no site e no tracker. */
(function () {
  const CFG = window.DROP_SUPABASE || {};
  let CATEGORIAS = ["Monitores", "Periféricos", "Áudio", "PC Gamer", "Celulares", "Games", "Casa Tech", "Roupas", "Casa", "Beleza", "Esporte", "Mobilidade", "Brinquedos", "Outros"];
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

  function adivinharCategoria(titulo) {
    const t = titulo.toLowerCase();
    const regras = [
      ["Monitores", /monitor|tela de \d|smart tv|\btv\b/],
      ["Periféricos", /teclado|mouse|mousepad|webcam|controle|joystick|headset gamer/],
      ["Áudio", /fone|headphone|caixa de som|soundbar|microfone|earbud|airpods/],
      ["PC Gamer", /placa de v[ií]deo|processador|mem[oó]ria ram|ssd|nvme|placa-m[aã]e|gabinete|fonte|cooler|notebook|pc gamer|computador/],
      ["Celulares", /celular|smartphone|iphone|galaxy|redmi|moto g|tablet/],
      ["Games", /playstation|xbox|nintendo|console|jogo|game|ps5|ps4/],
      ["Mobilidade", /triciclo|bicicleta|bike|patinete|moto el[eé]trica|scooter/i],
      ["Roupas", /cueca|meia|camiseta|camisa|cal[cç]a|bermuda|t[eê]nis|sapato|chinelo|vestido|blusa|jaqueta/i],
      ["Beleza", /perfume|shampoo|maquiagem|batom|skincare|hidratante|barbeador|secador de cabelo/i],
      ["Esporte", /bola de|halter|anilha|colchonete|mochila|barraca|camping|skate/i],
      ["Brinquedos", /brinquedo|lego|boneca|pel[uú]cia|jogo de tabuleiro/i],
      ["Casa", /chaleira|panela|jogo de cama|len[cç]ol|toalha|cortina|tapete|mesa|cadeira|sof[aá]|guarda-roupa|estante|lumin[aá]ria/i],
      ["Casa Tech", /air fryer|fritadeira|geladeira|fog[aã]o|micro-ondas|aspirador|cafeteira|liquidificador|ventilador|ar-condicionado|m[aá]quina de lavar/],
    ];
    for (const [cat, re] of regras) if (re.test(t)) return cat;
    return "Outros";
  }
  const responsavelDe = (cat) => (["Casa Tech", "Casa", "Roupas", "Beleza"].includes(cat) ? "Carioca" : "Cristian");
  const slug = (t) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70);

  function precoDoTexto(texto) {
    const m = String(texto || "").match(/R\$\s*([\d.]+,\d{2})/);
    return m ? Number(m[1].replace(/\./g, "").replace(",", ".")) : null;
  }


  /* Leitura da página em cadeia: Microlink (com retry) -> proxies CORS públicos
     lendo OG/JSON-LD. O Microlink grátis tem limite por IP e às vezes o navegador
     bloqueia; a cadeia garante que colar o link quase sempre baste. */
  const comTimeout = (url, ms) => fetch(url, { signal: AbortSignal.timeout(ms) });
  function limparTitulo(t) {
    return String(t || "").trim().replace(/\s*-\s*R\$[\d.,]+\s*$/i, "").replace(/\s*\|\s*Mercado Livre.*$/i, "").trim();
  }
  async function viaMicrolink(link, prerender) {
    const u = "https://api.microlink.io/?" + (prerender ? "prerender=true&" : "") + "url=" + encodeURIComponent(link);
    const r = await comTimeout(u, 15000);
    const corpo = await r.json().catch(() => null);
    if (!r.ok) {
      // Amazon bloqueia a leitura, mas o erro traz a URL final com o nome do
      // produto no slug: usa como título pré-preenchido (preço fica manual).
      const urlFinal = String(corpo?.data?.url || "").match(/https:\/\/[^`\s]+/)?.[0] || "";
      const slug = urlFinal.match(/amazon\.com\.br\/([^/]+)\/dp\//)?.[1];
      if (slug) return { titulo: decodeURIComponent(slug).replace(/-/g, " "), imagem: "", preco: null };
      throw new Error("microlink " + r.status);
    }
    const d = corpo?.data || {};
    if (!d.title) throw new Error("microlink vazio");
    return { titulo: limparTitulo(d.title), imagem: d.image?.url || "", imagens: d.image?.url ? [d.image.url] : [], video: /\.(mp4|webm)(\?|$)/i.test(d.video?.url || "") ? d.video.url : "", preco: precoDoTexto(d.title) ?? precoDoTexto(d.description) };
  }
  function parseHtml(html) {
    const meta = (prop) => {
      const m = html.match(new RegExp('property=["\']' + prop + '["\'][^>]*content=["\']([^"\']+)["\']', "i"))
        || html.match(new RegExp('content=["\']([^"\']+)["\'][^>]*property=["\']' + prop + '["\']', "i"));
      return m ? m[1].replace(/&amp;/g, "&").replace(/&quot;/g, '"') : "";
    };
    let titulo = meta("og:title"), imagem = meta("og:image"), preco = precoDoTexto(titulo) ?? precoDoTexto(meta("og:description"));
    const ld = html.match(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/i);
    if (ld) {
      try {
        const j = JSON.parse(ld[1]);
        const prod = Array.isArray(j) ? j.find((x) => x["@type"] === "Product") : j;
        if (prod) {
          titulo = titulo || prod.name || "";
          imagem = imagem || (Array.isArray(prod.image) ? prod.image[0] : prod.image) || "";
          const oferta = Array.isArray(prod.offers) ? prod.offers[0] : prod.offers;
          if (preco === null && oferta?.price) preco = Number(oferta.price);
        }
      } catch { /* JSON-LD quebrado, segue com OG */ }
    }
    if (!titulo) titulo = (html.match(/<title[^>]*>([^<]+)<\/title>/i) || [])[1] || "";
    if (!imagem) imagem = (html.match(/https:\/\/http2\.mlstatic\.com\/[^\s"']+/) || [])[0] || "";
    /* galeria: links originais da loja, sem baixar */
    const brutas = [
      imagem,
      ...[...html.matchAll(/https:\/\/http2\.mlstatic\.com\/D_NQ_NP[^\s"'<>]+/gi)].map((m) => m[0].replace(/-[A-Z]\.(webp|jpg|jpeg|png)(\?.*)?$/i, "-F.jpg")),
      ...[...html.matchAll(/"hiRes"\s*:\s*"(https:\/\/m\.media-amazon\.com\/images\/I\/[^"]+)"/gi)].map((m) => m[1]),
    ].filter((u) => /^https:\/\//.test(u || ""));
    const imagens = [...new Set(brutas.map((u) => u.replace(/&amp;/g, "&")))].slice(0, 8);
    const videoBruto = meta("og:video") || meta("og:video:url");
    const video = /^https:\/\/[^\s"']+\.(mp4|webm)(\?|$)/i.test(videoBruto) ? videoBruto : "";
    const numBR = (x) => { if (x == null) return null; const t = String(x); return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t); };
    let avaliacao = null, avaliacoes = null;
    const mNota = html.match(/"ratingValue"\s*:\s*"?([\d.]+)/) || html.match(/"reviews_rating"\s*:\s*([\d.]+)/) || html.match(/([\d.,]+)\s*de\s*5\s*estrelas/i);
    if (mNota) avaliacao = numBR(mNota[1]);
    const mQtd = html.match(/acrCustomerReviewText"[^>]*aria-label="([\d.]+)/) || html.match(/"reviewCount"\s*:\s*"?(\d+)/);
    if (mQtd) avaliacoes = Number(String(mQtd[1]).replace(/\./g, ""));
    if (!(avaliacao > 0 && avaliacao <= 5)) avaliacao = null;
    return { titulo: limparTitulo(titulo), imagem: imagens[0] || imagem, imagens, video, preco, avaliacao, avaliacoes };
  }
  async function viaProxy(link, montar) {
    const r = await comTimeout(montar(link), 20000);
    if (!r.ok) throw new Error("proxy " + r.status);
    const dados = parseHtml(await r.text());
    if (!dados.titulo || /mercado livre$/i.test(dados.titulo)) throw new Error("proxy sem título");
    return dados;
  }
  async function lerPagina(link, avisar) {
    const tentativas = [
      () => viaMicrolink(link, false),
      () => viaProxy(link, (l) => "https://api.allorigins.win/raw?url=" + encodeURIComponent(l)),
    ]; /* tentativa rápida; se falhar, a fila do servidor resolve */
    let parcial = null;
    for (let i = 0; i < tentativas.length; i++) {
      try {
        const d = await tentativas[i]();
        if (d.titulo && d.preco !== null) return d;
        parcial = parcial || d;
      } catch { /* próxima fonte */ }
      if (avisar && i === 1) avisar("A primeira leitura falhou, tentando outro caminho...");
    }
    return parcial;
  }

  async function enriquecer(link, textoColado, avisar) {
    const dados = { titulo: "", preco: null, precoAntigo: null, imagem: "", imagens: [], video: "", cupom: null, avaliacao: null, avaliacoes: null };
    // preço/cupom do texto colado (post de grupo) valem mais que o da página
    const de = textoColado.match(/[Dd]e:?\s*R\$\s*([\d.]+,\d{2})/);
    const por = textoColado.match(/[Pp]or:?\s*R\$\s*([\d.]+,\d{2})/);
    if (de) dados.precoAntigo = Number(de[1].replace(/\./g, "").replace(",", "."));
    if (por) dados.preco = Number(por[1].replace(/\./g, "").replace(",", "."));
    const cupom = textoColado.match(/cupom:?\s*\*?([A-Z0-9]{4,25})\*?/i);
    if (cupom && !/^(de|por|off)$/i.test(cupom[1])) dados.cupom = { codigo: cupom[1].toUpperCase(), descricao: "" };
    const tituloColado = textoColado.replace(/https?:\/\/\S+/g, "").split("\n").map((l) => l.replace(/[#*_🔥🛒📲🎟️🚚]/g, "").trim())
      .find((l) => l.length > 12 && !/^(de|por|cupom|compre|mais drops)/i.test(l));
    if (tituloColado) dados.titulo = tituloColado.replace(/\s*-\s*R\$[\d.,]+\s*$/i, "");

    const lido = await lerPagina(link, avisar);
    if (lido) {
      if (lido.titulo && !dados.titulo) dados.titulo = lido.titulo;
      if (lido.imagem) dados.imagem = lido.imagem;
      if (lido.imagens?.length) dados.imagens = lido.imagens;
      if (lido.video) dados.video = lido.video;
      if (lido.avaliacao) { dados.avaliacao = lido.avaliacao; dados.avaliacoes = lido.avaliacoes || null; }
      if (dados.preco === null) dados.preco = lido.preco;
    }
    return dados;
  }

  async function atualizarCategorias() {
    if (window.dropCarregarCategorias) {
      CATEGORIAS = await window.dropCarregarCategorias();
      const sel = document.querySelector("#qa-cat");
      if (sel) { const atual = sel.value; sel.innerHTML = CATEGORIAS.map((c) => `<option>${esc(c)}</option>`).join(""); sel.value = CATEGORIAS.includes(atual) ? atual : "Outros"; }
    }
  }
  function montar() {
    if (document.querySelector("#quick-add")) return;
    const topo = document.querySelector(".dash-top");
    if (!topo) return;
    const sec = document.createElement("section");
    sec.className = "panel";
    sec.id = "quick-add";
    sec.innerHTML = `
      <style>
        #quick-add .qa-row{display:flex;gap:10px;flex-wrap:wrap}
        #quick-add textarea{flex:1;min-width:260px;padding:14px;border-radius:10px;border:1px solid #374151;background:#0b1220;color:#fff;font-size:1rem;font-family:inherit;resize:vertical}
        #quick-add .qa-lote li{margin:4px 0;color:#d1d5db}
        #quick-add .qa-status{margin:10px 0 0;color:#d1d5db}
        #quick-add .qa-status a{color:#fdba74;font-weight:800}
        #quick-add .qa-manual{display:none;margin-top:14px}
        #quick-add .qa-manual.aberto{display:block}
      </style>
      <h2>Colar oferta nova</h2>
      <p class="muted">Cola um link, <strong>vários links de uma vez</strong> (um por linha ou separados por espaço) ou o texto inteiro do post. Cada link diferente entra na fila do servidor, que lê a página e publica sozinho em poucos minutos — sem preencher nada.</p>
      <div class="qa-row">
        <textarea id="qa-link" rows="4" placeholder="Cola os links aqui, um por linha..."></textarea>
        <button class="btn-main" id="qa-enviar" type="button" style="width:auto;padding:13px 26px;align-self:flex-start">Publicar</button>
      </div>
      <div id="qa-lote"></div>
      <p class="qa-status" id="qa-status"></p>
      <div id="qa-fila"></div>
      <div class="qa-manual" id="qa-manual">
        <p class="muted">Preenchimento manual (opcional — o servidor já tá lendo esse link):</p>
        <div class="form-grid">
          <div class="field"><label>Título</label><input id="qa-titulo"></div>
          <div class="field"><label>Preço (R$)</label><input id="qa-preco" inputmode="decimal" placeholder="934,00"></div>
          <div class="field"><label>Preço antigo (R$)</label><input id="qa-antigo" inputmode="decimal"></div>
          <div class="field"><label>Categoria</label><select id="qa-cat">${CATEGORIAS.map((c) => `<option>${c}</option>`).join("")}</select></div>
          <div class="field"><label>Foto (URL, opcional)</label><input id="qa-foto"></div>
        </div>
        <button class="btn-main" id="qa-publicar-manual" type="button" style="margin-top:12px">Publicar assim mesmo</button>
      </div>`;
    topo.after(sec);

    const input = sec.querySelector("#qa-link");
    const status = sec.querySelector("#qa-status");
    let pendente = null;

    async function publicar(oferta) {
      const categoria = oferta.categoria || adivinharCategoria(oferta.titulo);
      const registro = {
        id: slug(oferta.titulo) + "-" + Date.now().toString(36),
        titulo: oferta.titulo,
        preco: oferta.preco,
        preco_antigo: oferta.precoAntigo,
        imagem: oferta.imagem ? oferta.imagem.replace(/-[A-Z]\.(webp|jpg|jpeg|png)(\?.*)?$/i, "-F.jpg") : "",
        link: oferta.link,
        categoria,
        loja: /amazon\./.test(oferta.link) ? "amazon" : /shopee\./.test(oferta.link) ? "shopee" : /magalu|magazineluiza/.test(oferta.link) ? "magalu" : "mercadolivre",
        cupom: oferta.cupom || null,
        status: "valida",
        responsavel: responsavelDe(categoria),
      };
      if (oferta.avaliacao) { registro.avaliacao = oferta.avaliacao; registro.avaliacoes = oferta.avaliacoes || null; }
      if (oferta.imagens?.length) registro.imagens = oferta.imagens;
      if (oferta.video) registro.video = oferta.video;
      try {
        await api("ofertas_site", { method: "POST", body: JSON.stringify(registro) });
      } catch (e) {
        if (/imagens|video|column|schema/i.test(e.message)) {
          /* coluna ainda nao existe no banco: publica sem galeria (fila completa) */
          delete registro.imagens; delete registro.video;
          await api("ofertas_site", { method: "POST", body: JSON.stringify(registro) });
        } else if (/duplicate|unique/i.test(e.message)) {
          status.innerHTML = "Esse link já tá no site. Cola o próximo.";
          return true;
        }
        throw e;
      }
      status.innerHTML = `Publicado: <strong>${esc(oferta.titulo)}</strong> (${esc(categoria)}, fila de ${esc(registro.responsavel)}). ` +
        `<a href="index.html" target="_blank">Ver no site</a> · <a href="tracker.html" target="_blank">Ver no tracker</a>. Cola o próximo!`;
      return true;
    }

    async function enfileirar(link, dados, texto) {
      const categoria = adivinharCategoria(dados.titulo || "");
      const registro = {
        id: "fila-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        titulo: dados.titulo || "Lendo no servidor...",
        preco: dados.preco, preco_antigo: dados.precoAntigo,
        imagem: dados.imagem || "", link, categoria,
        loja: /amazon\.|amzn\.to|link\.amazon/.test(link) ? "amazon" : /shopee\./.test(link) ? "shopee" : /magalu|magazineluiza/.test(link) ? "magalu" : "mercadolivre",
        cupom: dados.cupom || null, status: "pendente",
        responsavel: responsavelDe(categoria), obs: String(texto || "").slice(0, 1500),
      };
      try { await api("ofertas_site", { method: "POST", body: JSON.stringify(registro) }); }
      catch (e) { if (!/duplicate|unique/i.test(e.message)) throw e; }
      status.innerHTML = "Na fila do servidor: <strong>" + esc(link) + "</strong> — ele lê a página e publica sozinho em poucos minutos. Pode colar o próximo!";
      atualizarFila();
    }

    const lote = new Map(); // link -> {estado, titulo}
    try { for (const [l, i] of JSON.parse(localStorage.getItem("drop:lote") || "[]")) lote.set(l, i); } catch {}
    function salvarLote() { try { localStorage.setItem("drop:lote", JSON.stringify([...lote.entries()].slice(-60))); } catch {} }
    function desenharLote() {
      salvarLote();
      const caixa = sec.querySelector("#qa-lote");
      if (!caixa || !lote.size) return;
      const rotulo = { fila: "Na fila do servidor", pronto: "Pronto, já tá no site", erro: "Erro ao ler no servidor", duplicado: "Duplicado no lote, ignorado", cadastrado: "Já tava cadastrado, ignorado" };
      caixa.innerHTML = "<p class=\"muted\" style=\"margin-top:12px\">Lote colado:</p><ul class=\"qa-lote\">" +
        [...lote.entries()].map(([link, i]) => "<li>" + esc(rotulo[i.estado] || i.estado) + ": <strong>" + esc(i.titulo || link) + "</strong></li>").join("") + "</ul>";
    }
    async function enfileirarLote(links) {
      const registros = links.map((link) => ({
        id: "fila-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
        titulo: "Lendo no servidor...", preco: null, preco_antigo: null, imagem: "", link,
        categoria: "Outros",
        loja: /amazon\.|amzn\.to|link\.amazon/.test(link) ? "amazon" : /shopee\./.test(link) ? "shopee" : /magalu|magazineluiza/.test(link) ? "magalu" : "mercadolivre",
        cupom: null, status: "pendente", responsavel: "Cristian", obs: "",
      }));
      try { await api("ofertas_site", { method: "POST", body: JSON.stringify(registros) }); }
      catch (e) {
        if (!/duplicate|unique/i.test(e.message)) throw e;
        for (const r of registros) { // um duplicado não pode barrar o lote: tenta um a um
          try { await api("ofertas_site", { method: "POST", body: JSON.stringify(r) }); }
          catch (e2) { if (/duplicate|unique/i.test(e2.message)) lote.set(r.link, { estado: "cadastrado" }); else throw e2; }
        }
      }
      for (const link of links) if (!lote.has(link) || lote.get(link).estado === "fila") lote.set(link, { estado: "fila" });
      desenharLote();
      atualizarFila();
    }

    async function atualizarFila() {
      const caixa = sec.querySelector("#qa-fila");
      if (!caixa) return;
      try {
        const pendentes = await api("ofertas_site?status=eq.pendente&select=id,titulo,link,criado_em&order=criado_em.asc");
        if (!pendentes.length && !lote.size) { caixa.innerHTML = ""; return; }
        const [log, ofertas] = await Promise.all([
          fetch("fila-log.json?t=" + Date.now()).then((r) => r.ok ? r.json() : {}).catch(() => ({})),
          fetch("ofertas.json?t=" + Date.now()).then((r) => r.json()).catch(() => ({})),
        ]);
        const linksProntos = new Set(((Array.isArray(ofertas) ? ofertas : ofertas.ofertas) || []).map((o) => o.link));
        // restaura estados do lote salvo (sobrevive a recarregar a tela)
        let mudouLote = false;
        for (const [link, item] of lote) {
          if (item.estado === "duplicado" || item.estado === "cadastrado") continue;
          const estado = linksProntos.has(link) || log[link]?.estado === "pronto" ? "pronto"
            : log[link]?.estado === "erro" ? "erro"
            : pendentes.some((p) => p.link === link) ? "fila" : item.estado;
          if (estado !== item.estado || (log[link]?.titulo && log[link].titulo !== item.titulo)) {
            lote.set(link, { estado, titulo: log[link]?.titulo || item.titulo }); mudouLote = true;
          }
        }
        if (mudouLote) desenharLote();
        const linhas = [];
        for (const item of pendentes) {
          const estado = log[item.link]?.estado;
          if (lote.has(item.link)) { lote.set(item.link, { estado: (linksProntos.has(item.link) || estado === "pronto") ? "pronto" : estado === "erro" ? "erro" : "fila", titulo: log[item.link]?.titulo || lote.get(item.link).titulo }); desenharLote(); }
          if (linksProntos.has(item.link) || estado === "pronto") {
            linhas.push("<li>Pronto: <strong>" + esc(log[item.link]?.titulo || item.titulo) + "</strong> já tá no site e no tracker.</li>");
            api("ofertas_site?id=eq." + encodeURIComponent(item.id), { method: "DELETE" }).catch(() => {});
          } else if (estado === "erro") {
            linhas.push("<li>Erro ao ler <strong>" + esc(item.link) + "</strong> no servidor. <button type=\"button\" data-manual=\"" + esc(item.link) + "\">Preencher na mão</button></li>");
          } else {
            const min = Math.max(0, Math.round((Date.now() - new Date(item.criado_em)) / 60000));
            linhas.push("<li>Na fila/processando há " + min + " min: <strong>" + esc(item.titulo === "Lendo no servidor..." ? item.link : item.titulo) + "</strong></li>");
          }
        }
        caixa.innerHTML = linhas.length ? "<p class=\"muted\" style=\"margin-top:12px\">Fila do servidor (atualiza sozinho):</p><ul>" + linhas.join("") + "</ul>" : "";
        caixa.querySelectorAll("[data-manual]").forEach((b) => b.onclick = () => {
          pendente = { link: b.dataset.manual, titulo: "", preco: null, precoAntigo: null, imagem: "", cupom: null };
          sec.querySelector("#qa-manual").classList.add("aberto");
        });
      } catch { /* sem banco agora: tenta no próximo ciclo */ }
    }
    setInterval(atualizarFila, 20000);

    async function processar() {
      const texto = input.value.trim();
      if (!texto) return;
      const brutos = (texto.match(/https?:\/\/[^\s]+/g) || []).map((l) => l.replace(/[)\].,]+$/, ""));
      if (!brutos.length) { status.textContent = "Não achei link nenhum aí. Cola o link de afiliado."; return; }
      input.disabled = true;
      try {
        lote.clear();
        const vistos = new Set(), unicos = [];
        for (const link of brutos) {
          if (vistos.has(link)) { lote.set(link, { estado: "duplicado" }); continue; }
          vistos.add(link); unicos.push(link);
        }
        // já cadastrado: site (ofertas.json) + banco (ofertas_site)
        const [ofertas, banco] = await Promise.all([
          fetch("ofertas.json?t=" + Date.now()).then((r) => r.json()).catch(() => ({})),
          api("ofertas_site?select=link,titulo,preco,loja,status").catch(() => []),
        ]);
        const base = [
          ...(((Array.isArray(ofertas) ? ofertas : ofertas.ofertas) || [])),
          ...(banco || []).filter((o) => !String(o.id || "").startsWith("__")),
        ];
        const existentes = new Set(base.map((o) => o.link));
        const novos = [];
        for (const link of unicos) {
          if (existentes.has(link)) lote.set(link, { estado: "cadastrado" });
          else novos.push(link);
        }
        // risco de duplicata: avisa ANTES de enfileirar/publicar
        if (novos.length && window.dropDuplicatas) {
          const tituloTexto = (texto.match(/^[^\n]{12,120}$/m) || [""])[0].replace(/[*🔥💵🎟️]/g, "").trim();
          const riscos = [];
          for (const link of novos) {
            const achados = window.dropDuplicatas.risco(
              { link, titulo: novos.length === 1 && !/^https?:/.test(tituloTexto) ? tituloTexto : "", preco: precoDoTexto(texto) }, base);
            achados.forEach((a) => riscos.push(link + "\n  ⚠ " + a.motivo + ": " + (a.produto.titulo || a.produto.link)));
          }
          if (riscos.length && !confirm("Risco de duplicata!\n\n" + riscos.join("\n\n") + "\n\nQuer cadastrar mesmo assim? Cancelar não cadastra nada deste lote.")) {
            status.textContent = "Cancelado por risco de duplicata — nada foi cadastrado. Confere no painel Duplicatas detectadas.";
            desenharLote();
            return;
          }
        }
        desenharLote();
        if (!novos.length) {
          status.textContent = "Nenhum link novo: todos duplicados ou já cadastrados.";
        } else if (novos.length === 1 && /R\$/.test(texto)) {
          // post único com preço no texto: tenta publicar na hora, senão fila
          status.textContent = "Lendo a página do produto...";
          const dados = await enriquecer(novos[0], texto, (m) => { status.textContent = m; });
          if (!dados.titulo || dados.preco === null) { lote.set(novos[0], { estado: "fila" }); await enfileirar(novos[0], dados, texto); }
          else { await publicar({ link: novos[0], ...dados }); lote.set(novos[0], { estado: "pronto", titulo: dados.titulo }); }
          desenharLote();
        } else {
          status.textContent = "Jogando " + novos.length + " link(s) na fila do servidor...";
          await enfileirarLote(novos);
          const ignorados = brutos.length - novos.length;
          status.textContent = novos.length + " link(s) na fila do servidor — ele lê e publica sozinho em poucos minutos." +
            (ignorados ? " " + ignorados + " ignorado(s) por duplicado/já cadastrado." : "") + " Pode colar o próximo lote!";
        }
        input.value = "";
        sec.querySelector("#qa-manual").classList.remove("aberto");
      } catch (e) {
        status.textContent = "Deu erro: " + e.message;
      } finally {
        input.disabled = false;
        input.focus();
      }
    }

    sec.querySelector("#qa-enviar").onclick = processar;
    input.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); processar(); } });
    sec.querySelector("#qa-publicar-manual").onclick = async () => {
      if (!pendente) return;
      const num = (v) => { const n = Number(String(v).replace(/\./g, "").replace(",", ".")); return v && !Number.isNaN(n) ? n : null; };
      const titulo = sec.querySelector("#qa-titulo").value.trim();
      if (!titulo) { status.textContent = "Coloca pelo menos o título."; return; }
      try {
        await publicar({
          ...pendente,
          titulo,
          preco: num(sec.querySelector("#qa-preco").value),
          precoAntigo: num(sec.querySelector("#qa-antigo").value),
          categoria: sec.querySelector("#qa-cat").value,
          imagem: sec.querySelector("#qa-foto").value.trim(),
        });
        pendente = null;
        input.value = "";
        sec.querySelector("#qa-manual").classList.remove("aberto");
        input.focus();
      } catch (e) { status.textContent = "Deu erro: " + e.message; }
    };
    input.focus();
    desenharLote();
    atualizarCategorias();
    atualizarFila();
  }

  new MutationObserver(montar).observe(document.querySelector("#app"), { childList: true });
  montar();
})();
