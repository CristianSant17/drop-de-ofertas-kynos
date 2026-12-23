/* Drop de Ofertas — relatório da semana no dashboard.
   Envios por pessoa, comissão/faturamento, cliques em anúncios,
   produtos ativos e gráfico de envios por dia (últimos 7 dias). */
(function () {
  const CFG = window.DROP_SUPABASE || {};
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const sessao = () => { try { return JSON.parse(localStorage.getItem("drop:sessao") || "null"); } catch { return null; } };
  async function api(path) {
    const s = sessao();
    const r = await fetch(CFG.url + "/rest/v1/" + path, {
      headers: { apikey: CFG.publishableKey, Authorization: "Bearer " + (s?.access_token || CFG.publishableKey) },
    });
    const dados = await r.json().catch(() => null);
    if (!r.ok) throw new Error(dados?.message || "Erro (" + r.status + ")");
    return dados;
  }
  const moeda = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

  let montado = false;
  async function montar() {
    if (montado || !document.querySelector(".dash-top")) return;
    montado = true;
    const sec = document.createElement("section");
    sec.className = "panel";
    sec.id = "relatorio-semana";
    sec.innerHTML = `<h2>Relatório da semana</h2><div id="relatorio-corpo"><p class="muted">Carregando…</p></div>`;
    const gerenciar = document.querySelector("#gerenciar");
    if (gerenciar) gerenciar.before(sec); else document.querySelector("#app").appendChild(sec);
    await desenhar();
  }

  async function desenhar() {
    const corpo = document.querySelector("#relatorio-corpo");
    if (!corpo) return;
    const desde = new Date(Date.now() - 7 * 86400e3).toISOString();
    try {
      const [posts, lancs, cliques, produtos, doArquivo, ocultas] = await Promise.all([
        api("postagens?select=*&acao=eq.postou&quando=gte." + desde + "&order=quando.desc&limit=1000"),
        api("lancamentos?select=*&data=gte." + desde + "&order=data.desc&limit=1000").catch(() => []),
        api("anuncio_cliques?select=*&quando=gte." + desde + "&limit=1000").catch(() => []),
        api("ofertas_site?select=id,link,status&limit=1000").catch(() => []),
        fetch("ofertas.json?t=" + Date.now()).then((r) => r.json()).then((d) => d.ofertas || []).catch(() => []),
        api("ofertas_ocultas?select=link").catch(() => []),
      ]);
      const ocultos = new Set(ocultas.map((o) => o.link));
      const linksBanco = new Set(produtos.map((o) => o.link));
      const ativos = [...produtos, ...doArquivo.filter((o) => !linksBanco.has(o.link))]
        .filter((o) => !ocultos.has(o.link) && o.status !== "invalida" && o.status !== "expirada").length;

      const porPessoa = {};
      posts.forEach((p) => { porPessoa[p.quem] = (porPessoa[p.quem] || 0) + 1; });
      const comissaoPorPessoa = {};
      let faturamento = 0, comissao = 0;
      lancs.forEach((l) => {
        faturamento += Number(l.valor_venda || 0);
        comissao += Number(l.comissao || 0);
        comissaoPorPessoa[l.quem] = (comissaoPorPessoa[l.quem] || 0) + Number(l.comissao || 0);
      });
      const pessoas = [...new Set([...Object.keys(porPessoa), ...Object.keys(comissaoPorPessoa)])]
        .sort((a, b) => (porPessoa[b] || 0) - (porPessoa[a] || 0));

      const dias = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (6 - i));
        return { data: d, rotulo: d.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", ""), total: 0 };
      });
      posts.forEach((p) => {
        const d = new Date(p.quando); d.setHours(0, 0, 0, 0);
        const dia = dias.find((x) => x.data.getTime() === d.getTime());
        if (dia) dia.total++;
      });
      const maxDia = Math.max(1, ...dias.map((d) => d.total));

      corpo.innerHTML = `
        <div class="cards" style="margin:0 0 16px">
          <div class="stat"><small>Envios na semana</small><strong>${posts.length}</strong></div>
          <div class="stat"><small>Comissão na semana</small><strong>${moeda(comissao)}</strong></div>
          <div class="stat"><small>Faturamento (vendas)</small><strong>${moeda(faturamento)}</strong></div>
          <div class="stat"><small>Cliques em anúncios</small><strong>${cliques.length}</strong></div>
          <div class="stat"><small>Produtos ativos</small><strong>${ativos}</strong></div>
        </div>
        <h3 style="color:#fff;margin:6px 0 10px">Envios por dia</h3>
        <div style="display:flex;gap:10px;align-items:flex-end;height:130px;padding:0 4px">
          ${dias.map((d) => `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:6px;height:100%;justify-content:flex-end">
            <strong style="color:#fff;font-size:.85rem">${d.total || ""}</strong>
            <div style="width:100%;max-width:52px;border-radius:8px 8px 0 0;background:linear-gradient(180deg,#f97316,#ea580c);height:${Math.max(3, (d.total / maxDia) * 78)}%"></div>
            <span class="muted" style="font-size:.78rem;text-transform:capitalize">${esc(d.rotulo)}</span>
          </div>`).join("")}
        </div>
        <h3 style="color:#fff;margin:20px 0 10px">Por pessoa</h3>
        <table><thead><tr><th>Quem</th><th>Envios</th><th>Comissão</th></tr></thead>
        <tbody>${pessoas.map((nome) => `<tr><td>${esc(nome)}</td><td>${porPessoa[nome] || 0}</td><td>${moeda(comissaoPorPessoa[nome] || 0)}</td></tr>`).join("")
          || '<tr><td colspan="3" class="muted">Nenhum envio nem comissão nos últimos 7 dias.</td></tr>'}</tbody></table>`;
    } catch (e) {
      corpo.innerHTML = `<p class="erro">Não consegui carregar o relatório: ${esc(e.message)}</p>`;
    }
  }

  new MutationObserver(montar).observe(document.querySelector("#app"), { childList: true, subtree: true });
  montar();
})();
