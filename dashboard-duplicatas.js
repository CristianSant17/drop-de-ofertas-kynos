/* Drop de Ofertas — detector de duplicatas + risco ao cadastrar.
   Sinaliza mesmo link, mesmo produto/loja e título+preço parecidos,
   com apagar a cópia mantendo a melhor. Expõe window.dropDuplicatas
   pro Colar oferta nova avisar antes de enfileirar/publicar. */
(function () {
  const CFG = window.DROP_SUPABASE || {};
  const esc = (s) => String(s ?? "").replace(/[&<>\"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const sessao = () => { try { return JSON.parse(localStorage.getItem("drop:sessao") || "null"); } catch { return null; } };
  async function api(path, opcoes = {}) {
    const s = sessao();
    const r = await fetch(CFG.url + "/rest/v1/" + path, {
      ...opcoes,
      headers: { apikey: CFG.publishableKey, Authorization: "Bearer " + (s?.access_token || CFG.publishableKey), "Content-Type": "application/json", Prefer: "return=representation", ...(opcoes.headers || {}) },
    });
    const dados = await r.json().catch(() => null);
    if (!r.ok) throw new Error(dados?.message || "Erro (" + r.status + ")");
    return dados;
  }
  const moeda = (v) => v == null ? "sem preço" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

  const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/r\$\s*[\d.,]+/g, " ").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  const tokens = (s) => new Set(norm(s).split(" ").filter((t) => t.length > 2));
  function similaridade(a, b) {
    const A = tokens(a), B = tokens(b);
    if (!A.size || !B.size) return 0;
    let inter = 0; A.forEach((t) => { if (B.has(t)) inter++; });
    return inter / Math.min(A.size, B.size);
  }
  const linkNorm = (l) => String(l || "").trim().toLowerCase().replace(/[?#].*$/, "").replace(/\/$/, "");
  const precoPerto = (a, b) => a != null && b != null && Math.abs(a - b) <= Math.max(1, Math.min(a, b) * 0.03);

  // motivo de duplicata entre dois produtos, ou null
  function motivo(a, b) {
    if (a.link && b.link && linkNorm(a.link) === linkNorm(b.link)) return "mesmo link";
    const sim = similaridade(a.titulo, b.titulo);
    if (sim >= 0.88 && precoPerto(a.preco, b.preco)) return "mesmo título e preço";
    if (sim >= 0.78 && (!a.loja || !b.loja || a.loja === b.loja) && precoPerto(a.preco, b.preco)) return "título parecido, mesma loja e preço";
    if (sim >= 0.97) return "título praticamente igual";
    return null;
  }
  // risco de um candidato (link/título/preço) contra a base existente
  function risco(candidato, base) {
    const achados = [];
    for (const o of base || []) {
      if (candidato.link && o.link && linkNorm(candidato.link) === linkNorm(o.link)) { achados.push({ produto: o, motivo: "mesmo link já cadastrado" }); continue; }
      if (candidato.titulo) {
        const m = motivo(candidato, o);
        if (m) achados.push({ produto: o, motivo: m });
      } else if (candidato.link) {
        // sem título ainda: usa os pedaços legíveis do link (slug) contra os títulos
        const slug = decodeURIComponent(candidato.link).replace(/https?:\/\/[^/]+\//, "").replace(/[-_/]/g, " ");
        if (tokens(slug).size >= 3 && similaridade(slug, o.titulo) >= 0.8) achados.push({ produto: o, motivo: "link parece do mesmo produto já cadastrado" });
      }
    }
    return achados.slice(0, 5);
  }
  window.dropDuplicatas = { norm, similaridade, motivo, risco, linkNorm };

  const pontos = (o) => (o.imagem ? 3 : 0) + ((o.imagens || []).length > 1 ? 2 : 0) + (o.preco != null ? 2 : 0)
    + (o.precoAntigo ? 1 : 0) + (o.cupom?.codigo ? 2 : 0) + (o.status === "valida" ? 1 : 0)
    + Math.min(2, (new Date(o.criado_em || o.criadoEm || 0).getTime() || 0) / 1e13);

  let montado = false;
  async function montar() {
    if (montado || !document.querySelector(".dash-top")) return;
    montado = true;
    const sec = document.createElement("section");
    sec.className = "panel"; sec.id = "duplicatas"; sec.dataset.dashSecao = "produtos";
    sec.innerHTML = `<h2>Duplicatas detectadas</h2><div id="dup-corpo"><p class="muted">Procurando produtos duplicados…</p></div>`;
    document.querySelector("#app").appendChild(sec);
    await desenhar();
  }

  async function desenhar() {
    const corpo = document.querySelector("#dup-corpo");
    if (!corpo) return;
    try {
      const [banco, arquivo, ocultas] = await Promise.all([
        api("ofertas_site?select=*&order=criado_em.desc&limit=500"),
        fetch("ofertas.json?t=" + Date.now()).then((r) => r.json()).then((d) => d.ofertas || []).catch(() => []),
        api("ofertas_ocultas?select=*").catch(() => []),
      ]);
      const ocultos = new Set(ocultas.map((o) => o.link));
      const todos = [
        ...banco.filter((o) => !String(o.id || "").startsWith("__") && o.status !== "pendente" && o.status !== "erro").map((o) => ({ ...o, fonte: "banco" })),
        ...arquivo.map((o) => ({ ...o, criado_em: o.criadoEm, fonte: "arquivo" })),
      ].filter((o) => !ocultos.has(o.link) && o.titulo && !/lendo no servidor/i.test(o.titulo));

      // agrupa duplicatas (união por pares)
      const pai = todos.map((_, i) => i);
      const raiz = (i) => pai[i] === i ? i : (pai[i] = raiz(pai[i]));
      const motivos = {};
      for (let i = 0; i < todos.length; i++) for (let j = i + 1; j < todos.length; j++) {
        const m = motivo(todos[i], todos[j]);
        if (m) { pai[raiz(j)] = raiz(i); motivos[raiz(i)] = motivos[raiz(i)] || m; }
      }
      const grupos = {};
      todos.forEach((o, i) => { (grupos[raiz(i)] ||= []).push(o); });
      const duplicados = Object.entries(grupos).filter(([, g]) => g.length > 1)
        .map(([k, g]) => ({ motivo: motivos[k] || "parecidos", itens: g.sort((a, b) => pontos(b) - pontos(a)) }));

      const titulo = document.querySelector("#duplicatas h2");
      if (titulo) titulo.textContent = "Duplicatas detectadas" + (duplicados.length ? " (" + duplicados.length + " grupo" + (duplicados.length > 1 ? "s" : "") + ")" : "");
      if (!duplicados.length) {
        corpo.innerHTML = `<p class="muted">Nenhuma duplicata encontrada entre ${todos.length} produtos. Ao colar link novo, o dashboard avisa se houver risco de duplicar.</p>`;
        return;
      }
      corpo.innerHTML = `<p class="muted" style="margin:0 0 12px">A melhor cópia de cada grupo fica (marcada). Apaga as outras com um toque — pede confirmação antes.</p>` +
        duplicados.map((g, gi) => `<div style="border:1px solid #7c2d12;border-radius:12px;padding:12px;margin-bottom:12px">
          <strong style="color:#fdba74">⚠ ${esc(g.motivo)} — ${g.itens.length} cópias</strong>
          ${g.itens.map((o, i) => `<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:10px">
            ${o.imagem ? `<img src="${esc(o.imagem)}" alt="" style="width:44px;height:44px;object-fit:cover;border-radius:8px">` : ""}
            <span style="flex:1;min-width:180px"><strong style="color:#fff">${esc(o.titulo)}</strong><br>
            <span class="muted">${esc(o.loja || "")} · ${moeda(o.preco)} · ${o.fonte === "banco" ? "banco" : "arquivo do site"}${o.cupom?.codigo ? " · cupom " + esc(o.cupom.codigo) : ""}</span></span>
            ${i === 0 ? '<span class="badge" style="background:#14532d;color:#bbf7d0">fica esta</span>'
              : `<button class="mini" type="button" data-apagar-copia="${gi}:${i}">Apagar esta cópia</button>`}
          </div>`).join("")}
          <button class="mini laranja" type="button" data-apagar-grupo="${gi}" style="margin-top:12px">Apagar as ${g.itens.length - 1} cópias, manter a melhor</button>
        </div>`).join("") + `<p class="muted" id="dup-msg"></p>`;

      const msg = (t) => { const el = corpo.querySelector("#dup-msg"); if (el) el.textContent = t; };
      async function apagarCopia(o, manter) {
        if (o.fonte === "banco") await api("ofertas_site?id=eq." + encodeURIComponent(o.id), { method: "DELETE" });
        // oculta pelo link só se não for o mesmo link da cópia que fica
        if (o.link && linkNorm(o.link) !== linkNorm(manter.link)) {
          await api("ofertas_ocultas", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates" }, body: JSON.stringify({ link: o.link }) });
        }
      }
      corpo.querySelectorAll("[data-apagar-copia]").forEach((b) => b.onclick = async () => {
        const [gi, i] = b.dataset.apagarCopia.split(":").map(Number);
        const g = duplicados[gi];
        if (!confirm("Apagar esta cópia?\n\n" + g.itens[i].titulo + "\n\nA melhor cópia continua no site.")) return;
        try { await apagarCopia(g.itens[i], g.itens[0]); await desenhar(); }
        catch (e) { msg("Erro: " + e.message); }
      });
      corpo.querySelectorAll("[data-apagar-grupo]").forEach((b) => b.onclick = async () => {
        const g = duplicados[Number(b.dataset.apagarGrupo)];
        if (!confirm("Apagar " + (g.itens.length - 1) + " cópia(s) e manter só a melhor?\n\nFica: " + g.itens[0].titulo)) return;
        try { for (const o of g.itens.slice(1)) await apagarCopia(o, g.itens[0]); await desenhar(); }
        catch (e) { msg("Erro: " + e.message); }
      });
    } catch (e) {
      corpo.innerHTML = `<p class="muted">Não consegui conferir duplicatas agora: ${esc(e.message)}</p>`;
    }
  }

  const obs = new MutationObserver(() => montar());
  obs.observe(document.body, { childList: true, subtree: true });
  montar();
})();
