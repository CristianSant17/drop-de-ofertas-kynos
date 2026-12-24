/* Drop de Ofertas — categorias criadas pelo admin no dashboard.
   Categoria nova aparece no site (tiles/nav/filtros), no tracker, no
   "Colar oferta nova" e nas missões. Persistência: linha de configuração
   __categorias__ na ofertas_site (leitura pública, escrita só admin). */
(function () {
  const CFG = window.DROP_SUPABASE || {};
  const BASE = window.DROP_CATEGORIAS_BASE || [];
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

  let extras = [];
  let montado = false;

  async function carregarExtras() {
    const linhas = await api("ofertas_site?id=eq.__categorias__&select=titulo").catch(() => []);
    try { extras = JSON.parse(linhas?.[0]?.titulo || "[]"); } catch { extras = []; }
    if (!Array.isArray(extras)) extras = [];
  }
  async function salvarExtras() {
    await api("ofertas_site", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify({
        id: "__categorias__", titulo: JSON.stringify(extras), preco: null,
        link: "https://drop.local/categorias", categoria: "Outros",
        loja: "mercadolivre", status: "oculta", responsavel: "",
      }),
    });
  }

  async function desenhar() {
    const corpo = document.querySelector("#categorias-corpo");
    if (!corpo) return;
    await carregarExtras();
    const todas = [...BASE, ...extras];
    corpo.innerHTML = `
      <div class="qa-row" style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px">
        <input type="text" id="cat-nova" placeholder="Nome da categoria nova (ex.: Ferramentas)" maxlength="40"
          style="flex:1;min-width:240px;padding:12px;border-radius:10px;border:1px solid #374151;background:#0b1220;color:#fff;font-size:1rem">
        <button class="btn-main" id="cat-adicionar" type="button" style="width:auto;padding:12px 24px">Adicionar categoria</button>
      </div>
      <p class="muted" id="cat-status" style="margin:0 0 12px"></p>
      <div style="display:flex;flex-wrap:wrap;gap:8px">
        ${todas.map((c) => BASE.includes(c)
          ? `<span class="badge" style="padding:8px 12px">${esc(c)}</span>`
          : `<span class="badge" style="padding:8px 12px;background:#3b2f04;color:#fde68a">${esc(c)}
               <button class="mini" data-renomear="${esc(c)}" type="button" style="margin-left:6px;padding:2px 8px">Renomear</button>
               <button class="mini" data-apagar-cat="${esc(c)}" type="button" style="padding:2px 8px">Apagar</button></span>`).join("")}
      </div>
      <p class="muted" style="margin-top:12px">As categorias padrão não dá pra renomear/apagar (os produtos antigos usam esses nomes). As que tu criar, dá. Categoria nova já aparece no site, no tracker, no Colar oferta nova e nas missões.</p>`;

    const status = corpo.querySelector("#cat-status");
    const input = corpo.querySelector("#cat-nova");
    async function adicionar() {
      const nome = input.value.trim().replace(/\s+/g, " ");
      if (!nome) { status.textContent = "Escreve o nome da categoria."; return; }
      if (todas.some((c) => c.toLowerCase() === nome.toLowerCase())) { status.textContent = "Essa categoria já existe."; return; }
      try {
        extras = [...extras, nome];
        await salvarExtras();
        await desenhar();
        document.querySelector("#cat-status").textContent = `Categoria "${nome}" criada. Já tá no site, tracker, Colar oferta nova e missões.`;
      } catch (e) { status.textContent = "Deu erro: " + e.message; }
    }
    corpo.querySelector("#cat-adicionar").onclick = adicionar;
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); adicionar(); } });

    corpo.querySelectorAll("[data-renomear]").forEach((b) => b.onclick = async () => {
      const velho = b.dataset.renomear;
      const novo = (prompt(`Renomear "${velho}" pra:`, velho) || "").trim().replace(/\s+/g, " ");
      if (!novo || novo === velho) return;
      if (todas.some((c) => c.toLowerCase() === novo.toLowerCase())) { status.textContent = "Já existe categoria com esse nome."; return; }
      try {
        extras = extras.map((c) => (c === velho ? novo : c));
        await salvarExtras();
        // produtos e missões acompanham o nome novo
        await api("ofertas_site?categoria=eq." + encodeURIComponent(velho), { method: "PATCH", body: JSON.stringify({ categoria: novo }) }).catch(() => {});
        const perfis = await api("perfis?select=user_id,categorias").catch(() => []);
        for (const p of perfis || []) {
          if ((p.categorias || []).includes(velho)) {
            await api("perfis?user_id=eq." + p.user_id, { method: "PATCH", body: JSON.stringify({ categorias: p.categorias.map((c) => (c === velho ? novo : c)) }) }).catch(() => {});
          }
        }
        await desenhar();
        document.querySelector("#cat-status").textContent = `"${velho}" virou "${novo}" (produtos e missões atualizados).`;
      } catch (e) { status.textContent = "Deu erro: " + e.message; }
    });

    corpo.querySelectorAll("[data-apagar-cat]").forEach((b) => b.onclick = async () => {
      const nome = b.dataset.apagarCat;
      try {
        const emUso = await api("ofertas_site?categoria=eq." + encodeURIComponent(nome) + "&select=id&limit=1").catch(() => []);
        if (emUso?.length) { status.textContent = `Não apaguei: ainda tem produto em "${nome}". Move os produtos pra outra categoria antes.`; return; }
        if (!confirm(`Apagar a categoria "${nome}"?`)) return;
        extras = extras.filter((c) => c !== nome);
        await salvarExtras();
        await desenhar();
        document.querySelector("#cat-status").textContent = `Categoria "${nome}" apagada.`;
      } catch (e) { status.textContent = "Deu erro: " + e.message; }
    });
  }

  function montar() {
    if (montado || !document.querySelector(".dash-top")) return;
    montado = true;
    const sec = document.createElement("section");
    sec.className = "panel";
    sec.id = "categorias-admin";
    sec.innerHTML = `<h2>Categorias do site</h2><div id="categorias-corpo"><p class="muted">Carregando…</p></div>`;
    document.querySelector("#app").appendChild(sec);
    desenhar();
  }
  new MutationObserver(montar).observe(document.querySelector("#app"), { childList: true });
  montar();
})();
