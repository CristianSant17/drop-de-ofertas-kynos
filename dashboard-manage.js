/* Drop de Ofertas — gerenciar no dashboard: produtos, registros e missão.
   Apagar produto específico ou velhos de uma vez, apagar registro errado
   de quem enviou/faturou e selecionar missão por categoria (sem escrever). */
(function () {
  const CFG = window.DROP_SUPABASE || {};
  let CATEGORIAS = ["Monitores", "Periféricos", "Áudio", "PC Gamer", "Celulares", "Games", "Casa Tech", "Roupas", "Casa", "Beleza", "Esporte", "Mobilidade", "Brinquedos", "Outros"];
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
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
  const dataBR = (d) => d ? new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
  const moeda = (v) => v == null ? "" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

  let montado = false;
  async function montar() {
    if (montado || !document.querySelector(".dash-top")) return;
    montado = true;
    const sec = document.createElement("section");
    sec.className = "panel";
    sec.id = "gerenciar";
    sec.innerHTML = `<h2>Gerenciar produtos, registros e missão</h2><div id="gerenciar-corpo"><p class="muted">Carregando…</p></div>`;
    document.querySelector("#app").appendChild(sec);
    await desenhar();
  }

  async function desenhar() {
    const corpo = document.querySelector("#gerenciar-corpo");
    if (!corpo) return;
    try {
      const [produtos, doArquivo, posts, lancs, perfis, ocultas] = await Promise.all([
        api("ofertas_site?select=*&order=criado_em.desc&limit=500"),
        fetch("ofertas.json?t=" + Date.now()).then((r) => r.json()).then((d) => d.ofertas || []).catch(() => []),
        api("postagens?select=*&order=quando.desc&limit=100"),
        api("lancamentos?select=*&order=data.desc&limit=100").catch(() => []),
        api("perfis?select=*&order=nome"),
        api("ofertas_ocultas?select=*").catch(() => []),
      ]);
      if (window.dropCarregarCategorias) CATEGORIAS = await window.dropCarregarCategorias();
      const ocultos = new Set(ocultas.map((o) => o.link));
      const todos = [
        ...produtos.filter((o) => o.id !== "__categorias__").map((o) => ({ ...o, fonte: "banco" })),
        ...doArquivo.filter((o) => !produtos.some((p) => p.link === o.link))
          .map((o) => ({ ...o, criado_em: o.criadoEm, fonte: "arquivo" })),
      ].filter((o) => !ocultos.has(o.link));

      corpo.innerHTML = `
        <h3 style="color:#fff;margin:6px 0 10px">Produtos no site (${todos.length})</h3>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px">
          <span class="muted">Apagar produtos com mais de</span>
          <input id="mg-dias" type="number" min="1" value="30" class="pct" style="width:70px">
          <span class="muted">dias</span>
          <button class="mini laranja" id="mg-apagar-velhos" type="button">Apagar velhos</button>
          <span class="muted" id="mg-msg"></span>
        </div>
        <div style="max-height:340px;overflow:auto">
        <table><thead><tr><th>Produto</th><th>Categoria</th><th>Preço</th><th>Entrou</th><th></th></tr></thead>
        <tbody>${todos.map((o) => `<tr>
          <td>${esc(o.titulo)}</td><td><span class="badge">${esc(o.categoria)}</span></td>
          <td>${moeda(o.preco)}</td><td class="muted">${dataBR(o.criado_em)}</td>
          <td><button class="mini" data-apagar-produto="${esc(o.id)}" data-link="${esc(o.link)}" data-fonte="${o.fonte}" type="button">Apagar</button></td>
        </tr>`).join("") || '<tr><td colspan="5" class="muted">Nenhum produto.</td></tr>'}</tbody></table></div>

        <h3 style="color:#fff;margin:22px 0 10px">Registros — quem enviou e faturamento</h3>
        <div style="max-height:300px;overflow:auto">
        <table><thead><tr><th>Quem</th><th>Registro</th><th>Valor</th><th>Quando</th><th></th></tr></thead>
        <tbody>
        ${posts.map((p) => `<tr><td>${esc(p.quem)}</td><td class="muted">enviou (${esc(p.acao)})</td><td></td>
          <td class="muted">${dataBR(p.quando)}</td>
          <td><button class="mini" data-apagar-post="${p.id}" type="button">Apagar</button></td></tr>`).join("")}
        ${lancs.map((l) => `<tr><td>${esc(l.quem)}</td><td class="muted">${esc(l.descricao || "venda/comissão")}</td>
          <td>${moeda(l.comissao)}</td><td class="muted">${dataBR(l.data)}</td>
          <td><button class="mini" data-apagar-lanc="${l.id}" type="button">Apagar</button></td></tr>`).join("")}
        ${!posts.length && !lancs.length ? '<tr><td colspan="5" class="muted">Nenhum registro.</td></tr>' : ""}
        </tbody></table></div>

        <h3 style="color:#fff;margin:22px 0 10px">Missão da equipe (seleciona as categorias)</h3>
        <p class="muted" style="margin:0 0 10px">Nenhuma marcada = a pessoa vê todas as categorias no tracker.</p>
        ${perfis.map((p) => `<div style="border:1px solid #1f2937;border-radius:12px;padding:12px;margin-bottom:10px">
          <strong style="color:#fff">${esc(p.nome)}</strong> <span class="badge">${esc(p.papel)}</span>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
            ${CATEGORIAS.map((c) => `<label class="badge" style="cursor:pointer;padding:7px 11px">
              <input type="checkbox" data-missao="${p.user_id}" value="${esc(c)}" ${(p.categorias || []).includes(c) ? "checked" : ""}> ${esc(c)}</label>`).join("")}
          </div>
          <button class="mini laranja" data-salvar-missao="${p.user_id}" type="button" style="margin-top:10px">Salvar missão de ${esc(p.nome)}</button>
        </div>`).join("")}`;

      const msg = (t) => { const el = document.querySelector("#mg-msg"); if (el) el.textContent = t; };
      const apagarProduto = async (id, link, fonte) => {
        if (fonte === "banco") await api("ofertas_site?id=eq." + encodeURIComponent(id), { method: "DELETE" });
        await api("ofertas_ocultas", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates" }, body: JSON.stringify({ link }) });
      };
      corpo.querySelectorAll("[data-apagar-produto]").forEach((b) => b.onclick = async () => {
        if (!confirm("Apagar esse produto do site e do tracker?")) return;
        try { await apagarProduto(b.dataset.apagarProduto, b.dataset.link, b.dataset.fonte); await desenhar(); }
        catch (e) { msg("Erro: " + e.message); }
      });
      corpo.querySelector("#mg-apagar-velhos").onclick = async () => {
        const dias = Number(corpo.querySelector("#mg-dias").value) || 30;
        const limite = Date.now() - dias * 86400e3;
        const velhos = todos.filter((o) => o.criado_em && new Date(o.criado_em).getTime() < limite);
        if (!velhos.length) return msg("Nenhum produto com mais de " + dias + " dias.");
        if (!confirm("Apagar " + velhos.length + " produto(s) com mais de " + dias + " dias?")) return;
        try {
          for (const o of velhos) await apagarProduto(o.id, o.link, o.fonte);
          await desenhar();
        } catch (e) { msg("Erro: " + e.message); }
      };
      corpo.querySelectorAll("[data-apagar-post]").forEach((b) => b.onclick = async () => {
        if (!confirm("Apagar esse registro de envio?")) return;
        try { await api("postagens?id=eq." + b.dataset.apagarPost, { method: "DELETE" }); await desenhar(); }
        catch (e) { msg("Erro: " + e.message); }
      });
      corpo.querySelectorAll("[data-apagar-lanc]").forEach((b) => b.onclick = async () => {
        if (!confirm("Apagar esse registro de faturamento?")) return;
        try { await api("lancamentos?id=eq." + b.dataset.apagarLanc, { method: "DELETE" }); await desenhar(); }
        catch (e) { msg("Erro: " + e.message); }
      });
      corpo.querySelectorAll("[data-salvar-missao]").forEach((b) => b.onclick = async () => {
        const cats = [...corpo.querySelectorAll(`[data-missao="${b.dataset.salvarMissao}"]:checked`)].map((i) => i.value);
        try {
          await api("perfis?user_id=eq." + b.dataset.salvarMissao, { method: "PATCH", body: JSON.stringify({ categorias: cats }) });
          b.textContent = "Missão salva";
          setTimeout(() => desenhar(), 700);
        } catch (e) { msg("Erro: " + e.message); }
      });
    } catch (e) {
      corpo.innerHTML = `<p class="erro">Não consegui carregar o gerenciamento: ${esc(e.message)}</p>`;
    }
  }

  new MutationObserver(montar).observe(document.querySelector("#app"), { childList: true, subtree: true });
  montar();
})();
