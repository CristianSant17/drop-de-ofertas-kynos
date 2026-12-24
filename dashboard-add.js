/* Drop de Ofertas — colar link de afiliado no dashboard e publicar na hora.
   Cola o link (ou o texto inteiro do post), aperta Enter: busca título/foto/preço
   da página pública, cadastra no Supabase e a oferta aparece no site e no tracker. */
(function () {
  const CFG = window.DROP_SUPABASE || {};
  const CATEGORIAS = ["Monitores", "Periféricos", "Áudio", "PC Gamer", "Celulares", "Games", "Casa Tech", "Roupas", "Casa", "Beleza", "Esporte", "Mobilidade", "Brinquedos", "Outros"];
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

  async function enriquecer(link, textoColado) {
    const dados = { titulo: "", preco: null, precoAntigo: null, imagem: "", cupom: null };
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

    try {
      const r = await fetch("https://api.microlink.io/?url=" + encodeURIComponent(link));
      const j = await r.json();
      const d = j?.data || {};
      if (d.title && !dados.titulo) dados.titulo = d.title.replace(/\s*-\s*R\$[\d.,]+\s*$/i, "").trim();
      if (d.image?.url) dados.imagem = d.image.url;
      if (dados.preco === null) dados.preco = precoDoTexto(d.title) ?? precoDoTexto(d.description);
    } catch { /* sem enriquecimento, cai pro manual */ }
    return dados;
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
        #quick-add input[type=text]{flex:1;min-width:260px;padding:14px;border-radius:10px;border:1px solid #374151;background:#0b1220;color:#fff;font-size:1rem}
        #quick-add .qa-status{margin:10px 0 0;color:#d1d5db}
        #quick-add .qa-status a{color:#fdba74;font-weight:800}
        #quick-add .qa-manual{display:none;margin-top:14px}
        #quick-add .qa-manual.aberto{display:block}
      </style>
      <h2>Colar oferta nova</h2>
      <p class="muted">Cola o link de afiliado do Mercado Livre (ou o texto inteiro do post) e aperta Enter. Vai direto pro site e pra fila do tracker.</p>
      <div class="qa-row">
        <input type="text" id="qa-link" placeholder="Cola o link aqui e aperta Enter..." autocomplete="off">
        <button class="btn-main" id="qa-enviar" type="button" style="width:auto;padding:13px 26px">Publicar</button>
      </div>
      <p class="qa-status" id="qa-status"></p>
      <div class="qa-manual" id="qa-manual">
        <p class="muted">Não consegui ler a página sozinho. Confere/completa aqui e publica:</p>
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
      try {
        await api("ofertas_site", { method: "POST", body: JSON.stringify(registro) });
      } catch (e) {
        if (/duplicate|unique/i.test(e.message)) {
          status.innerHTML = "Esse link já tá no site. Cola o próximo.";
          return true;
        }
        throw e;
      }
      status.innerHTML = `Publicado: <strong>${esc(oferta.titulo)}</strong> (${esc(categoria)}, fila de ${esc(registro.responsavel)}). ` +
        `<a href="index.html" target="_blank">Ver no site</a> · <a href="tracker.html" target="_blank">Ver no tracker</a>. Cola o próximo!`;
      return true;
    }

    async function processar() {
      const texto = input.value.trim();
      if (!texto) return;
      const links = texto.match(/https?:\/\/[^\s]+/g) || [];
      if (!links.length) { status.textContent = "Não achei link nenhum aí. Cola o link de afiliado."; return; }
      input.disabled = true;
      try {
        for (const linkBruto of links) {
          const link = linkBruto.replace(/[)\].,]+$/, "");
          status.textContent = "Lendo a página do produto...";
          const dados = await enriquecer(link, texto);
          if (!dados.titulo || dados.preco === null) {
            pendente = { link, ...dados };
            sec.querySelector("#qa-titulo").value = dados.titulo || "";
            sec.querySelector("#qa-preco").value = dados.preco !== null ? String(dados.preco).replace(".", ",") : "";
            sec.querySelector("#qa-antigo").value = dados.precoAntigo !== null ? String(dados.precoAntigo).replace(".", ",") : "";
            sec.querySelector("#qa-cat").value = adivinharCategoria(dados.titulo || "");
            sec.querySelector("#qa-foto").value = dados.imagem || "";
            sec.querySelector("#qa-manual").classList.add("aberto");
            status.textContent = "Faltou título ou preço. Completa aqui embaixo:";
            return;
          }
          await publicar({ link, ...dados });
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
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); processar(); } });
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
  }

  new MutationObserver(montar).observe(document.querySelector("#app"), { childList: true });
  montar();
})();
