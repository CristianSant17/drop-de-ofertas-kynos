/* Relatórios de procura do site: buscas, categorias vistas e produtos
   clicados nos últimos 7 dias (eventos anônimos em eventos_site) +
   prompt copiável pra IA garimpar pelos links de afiliado do Cristian. */
(function () {
  const CFG = window.DROP_SUPABASE || {};
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const sessao = () => { try { return JSON.parse(localStorage.getItem("drop:sessao") || "null"); } catch { return null; } };
  let dados = { buscas: [], categorias: [], produtos: [], total: 0 };

  function ranking(eventos, campo) {
    const mapa = new Map();
    for (const e of eventos) {
      const k = (e[campo] || "").trim(); if (!k) continue;
      mapa.set(k, (mapa.get(k) || 0) + 1);
    }
    return [...mapa.entries()].map(([nome, n]) => ({ nome, n })).sort((a, b) => b.n - a.n).slice(0, 10);
  }
  function listaHTML(titulo, itens, vazio) {
    const max = Math.max(1, ...itens.map((i) => i.n));
    return `<div style="flex:1;min-width:220px"><h3 style="color:#fff;margin:0 0 10px">${titulo}</h3>${
      itens.length ? itens.map((i) => `
        <div style="margin-bottom:8px"><div style="display:flex;justify-content:space-between;gap:8px">
          <span>${esc(i.nome)}</span><strong style="color:#fdba74">${i.n}</strong></div>
          <div style="height:7px;background:#1f2937;border-radius:99px"><div style="height:100%;width:${Math.round(i.n / max * 100)}%;background:linear-gradient(90deg,#f97316,#fbbf24);border-radius:99px"></div></div>
        </div>`).join("")
      : `<p class="muted">${vazio}</p>`}</div>`;
  }
  function promptTexto() {
    const linhas = (itens) => itens.length ? itens.map((i, x) => `${x + 1}. ${i.nome} (${i.n}x)`).join("\n") : "(sem dados ainda)";
    return `Andy, garimpa ofertas pra mim com base no que o pessoal mais procurou no site do Drop de Ofertas nos últimos 7 dias:

ITENS MAIS PESQUISADOS:
${linhas(dados.buscas)}

CATEGORIAS MAIS VISTAS:
${linhas(dados.categorias)}

PRODUTOS MAIS COBIÇADOS (cliques pra loja):
${linhas(dados.produtos)}

O que eu quero:
1. Busca esses produtos/categorias no Mercado Livre e na Amazon, priorizando o topo das listas.
2. Gera os links de afiliado NA MINHA CONTA (Mercado Livre: gerador oficial do meu perfil cristiandsv; Amazon: minha conta de afiliado). Nunca usa link de afiliado de outro grupo.
3. Só oferta real e conferida: título, preço atual, preço antigo e desconto de verdade. Não inventa preço, cupom nem estoque.
4. Cadastra tudo pronto no tracker do Drop (fila do dashboard / inbox do repo), sem duplicar produto que já tá no site — confere o detector de duplicatas antes.
5. Responsável: Casa Tech/Casa/Roupas/Beleza pra Carioca, o resto pra mim.
6. No fim me manda um resumo curto: quantas entraram, as 3 melhores com preço e o que não deu pra gerar link.`;
  }

  async function carregar(painel) {
    const corpo = painel.querySelector("[data-rel-corpo]");
    const s = sessao();
    if (!s?.access_token) { corpo.innerHTML = '<p class="muted">Entra como admin pra ver os relatórios.</p>'; return; }
    const desde = new Date(Date.now() - 7 * 864e5).toISOString();
    try {
      const r = await fetch(CFG.url + "/rest/v1/eventos_site?select=tipo,termo,categoria,produto,criado_em&criado_em=gte." + encodeURIComponent(desde) + "&order=criado_em.desc&limit=5000", {
        headers: { apikey: CFG.publishableKey, Authorization: "Bearer " + s.access_token } });
      if (!r.ok) throw new Error("tabela");
      const eventos = await r.json();
      dados = {
        buscas: ranking(eventos.filter((e) => e.tipo === "busca"), "termo"),
        categorias: ranking(eventos.filter((e) => e.tipo === "categoria"), "categoria"),
        produtos: ranking(eventos.filter((e) => e.tipo === "clique_produto"), "produto"),
        total: eventos.length,
      };
      corpo.innerHTML = `
        <p class="muted">${dados.total} registros anônimos nos últimos 7 dias (busca, categoria vista e clique em produto — sem dado pessoal).</p>
        <div style="display:flex;gap:22px;flex-wrap:wrap">
          ${listaHTML("Itens mais pesquisados", dados.buscas, "Nenhuma busca registrada ainda.")}
          ${listaHTML("Categorias mais vistas", dados.categorias, "Nenhuma categoria vista ainda.")}
          ${listaHTML("Produtos mais cobiçados", dados.produtos, "Nenhum clique em produto ainda.")}
        </div>
        <h3 style="color:#fff;margin:20px 0 8px">Prompt pronto pra IA garimpar</h3>
        <textarea data-rel-prompt readonly rows="14" style="width:100%;padding:12px;border-radius:10px;border:1px solid #374151;background:#0b1220;color:#e5e7eb;font:inherit">${esc(promptTexto())}</textarea>
        <div style="margin-top:10px;display:flex;gap:10px;flex-wrap:wrap">
          <button type="button" class="mini laranja" data-rel-copiar>Copiar prompt</button>
          <button type="button" class="mini" data-rel-atualizar>Atualizar</button>
          <span class="muted" data-rel-aviso></span>
        </div>`;
      corpo.querySelector("[data-rel-copiar]").addEventListener("click", async () => {
        const ta = corpo.querySelector("[data-rel-prompt]");
        try { await navigator.clipboard.writeText(ta.value); }
        catch { ta.select(); document.execCommand("copy"); }
        corpo.querySelector("[data-rel-aviso]").textContent = "Copiado! Cola pra IA (Andy) e ele garimpa.";
      });
      corpo.querySelector("[data-rel-atualizar]").addEventListener("click", () => carregar(painel));
    } catch {
      corpo.innerHTML = `<p class="muted">A tabela de eventos ainda não existe no Supabase. Roda uma vez o SQL de <strong>eventos_site</strong> que tá no fim de <code>supabase/schema-dashboard.sql</code> (SQL Editor do Supabase) e os registros começam a cair aqui. O site já tá tentando registrar, sem erro pro visitante.</p>
        <button type="button" class="mini" data-rel-atualizar>Tentar de novo</button>`;
      corpo.querySelector("[data-rel-atualizar]").addEventListener("click", () => carregar(painel));
    }
  }

  function montar() {
    const app = document.querySelector("#app");
    if (!app || document.querySelector("[data-relatorios]")) return;
    if (!app.querySelector(".dash-top")) return; // ainda no login
    const painel = document.createElement("section");
    painel.className = "panel";
    painel.dataset.relatorios = "1";
    painel.dataset.dashSecao = "relatorio";
    painel.innerHTML = `<h2>Relatório de procura — o que o pessoal quer</h2><div data-rel-corpo><p class="muted">Carregando…</p></div>`;
    app.appendChild(painel);
    carregar(painel);
  }
  new MutationObserver(montar).observe(document.body, { childList: true, subtree: true });
  montar();
})();
