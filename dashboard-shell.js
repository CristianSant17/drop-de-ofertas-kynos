/* Drop de Ofertas — organização do dashboard: nav lateral com seções,
   gráficos da visão geral, log de registros e apagar dados da equipe.
   Não mexe no dashboard.js: reorganiza os painéis que ele e os outros
   módulos já criam, classificando pelo título de cada painel. */
(function () {
  const CFG = window.DROP_SUPABASE || {};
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
  const moeda = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

  const SECOES = [
    ["visao", "Visão geral", "Resumo e gráficos"],
    ["produtos", "Produtos", "Colar oferta e gerenciar"],
    ["equipe", "Equipe e faturamento", "Quem enviou, missão e ranking"],
    ["relatorio", "Relatório", "Números da semana"],
    ["log", "Log", "Últimos registros"],
    ["categorias", "Categorias", "Categorias do site"],
    ["cupons", "Cupons", "Cadastrar cupom do Drop"],
    ["notificacoes", "Notificações", "Sino do site"],
    ["mensagens", "Mensagens do tracker", "Textos prontos pro canal"],
    ["anuncios", "Anúncios", "Publicidade no site"],
  ];
  function secaoDoPainel(painel) {
    if (painel.dataset.dashSecao) return painel.dataset.dashSecao;
    const titulo = (painel.querySelector("h2")?.textContent || "").toLowerCase();
    if (/colar oferta|gerenciar produtos|duplicatas/.test(titulo)) return "produtos";
    if (/quem enviou|equipe|ranking|lançar venda|venda\/comissão/.test(titulo)) return "equipe";
    if (/relatório/.test(titulo)) return "relatorio";
    if (/^log|últimos registros|ultimos registros/.test(titulo)) return "log";
    if (/categorias/.test(titulo)) return "categorias";
    if (/^cupons/.test(titulo)) return "cupons";
    if (/notifica/.test(titulo)) return "notificacoes";
    if (/mensagens prontas/.test(titulo)) return "mensagens";
    if (/anúncios|anuncios/.test(titulo)) return "anuncios";
    return "visao";
  }

  let montado = false;
  let ativa = (location.hash || "").replace("#", "");
  if (!SECOES.some(([id]) => id === ativa)) ativa = "visao";

  function aplicarSecao() {
    document.querySelectorAll(".dash-nav-btn").forEach((b) => b.classList.toggle("ativa", b.dataset.secao === ativa));
    document.querySelectorAll(".dash-secao").forEach((s) => { s.hidden = s.dataset.secao !== ativa; });
    const rotulo = SECOES.find(([id]) => id === ativa);
    const titulo = document.querySelector("#dash-secao-titulo");
    if (titulo && rotulo) titulo.innerHTML = `${esc(rotulo[1])} <small>${esc(rotulo[2])}</small>`;
  }
  function irPara(id) {
    ativa = id;
    history.replaceState(null, "", "#" + id);
    aplicarSecao();
    document.querySelector(".dash-conteudo")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function organizar() {
    const app = document.querySelector("#app");
    const conteudo = document.querySelector(".dash-conteudo");
    if (!app || !conteudo) return;
    // cards de resumo do topo vão pra visão geral
    app.querySelectorAll(":scope > .cards").forEach((c) => {
      document.querySelector('.dash-secao[data-secao="visao"]')?.prepend(c);
    });
    app.querySelectorAll(":scope > .panel").forEach((painel) => {
      const destino = document.querySelector(`.dash-secao[data-secao="${secaoDoPainel(painel)}"]`);
      if (destino && painel.parentElement !== destino) destino.appendChild(painel);
    });
  }

  /* ---------- gráficos da visão geral (dados reais) ---------- */
  function barras(itens, formatar) {
    const max = Math.max(1, ...itens.map((i) => i.valor));
    if (!itens.length) return '<p class="muted">Sem dados ainda.</p>';
    return itens.map((i) => `
      <div class="dash-barra-linha">
        <span class="dash-barra-rotulo" title="${esc(i.rotulo)}">${esc(i.rotulo)}</span>
        <span class="dash-barra-trilho"><span class="dash-barra" style="width:${Math.max(2, (i.valor / max) * 100)}%"></span></span>
        <strong>${formatar ? formatar(i.valor) : i.valor}</strong>
      </div>`).join("");
  }
  async function desenharGraficos() {
    const corpo = document.querySelector("#graficos-corpo");
    if (!corpo) return;
    try {
      const desde14 = new Date(Date.now() - 14 * 86400e3).toISOString();
      const [posts, lancs, banco, arquivo] = await Promise.all([
        api("postagens?select=*&acao=eq.postou&quando=gte." + desde14 + "&order=quando.asc&limit=2000").catch(() => []),
        api("lancamentos?select=*&order=data.desc&limit=2000").catch(() => []),
        api("ofertas_site?select=id,categoria,loja,status&limit=1000").catch(() => []),
        fetch("ofertas.json?t=" + Date.now()).then((r) => r.json()).then((d) => d.ofertas || []).catch(() => []),
      ]);
      const dias = Array.from({ length: 14 }, (_, i) => {
        const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (13 - i));
        return { data: d, rotulo: d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }), total: 0 };
      });
      posts.forEach((p) => {
        const d = new Date(p.quando); d.setHours(0, 0, 0, 0);
        const dia = dias.find((x) => x.data.getTime() === d.getTime());
        if (dia) dia.total++;
      });
      const maxDia = Math.max(1, ...dias.map((d) => d.total));
      const comissaoPessoa = {};
      lancs.forEach((l) => { comissaoPessoa[l.quem] = (comissaoPessoa[l.quem] || 0) + Number(l.comissao || 0); });
      const produtos = [...banco.filter((o) => !String(o.id || "").startsWith("__") && o.status !== "pendente" && o.status !== "erro" && o.status !== "oculta"), ...arquivo];
      const contar = (campo) => {
        const mapa = {};
        produtos.forEach((o) => { const k = o[campo] || "Outros"; mapa[k] = (mapa[k] || 0) + 1; });
        return Object.entries(mapa).map(([rotulo, valor]) => ({ rotulo, valor })).sort((a, b) => b.valor - a.valor).slice(0, 8);
      };
      corpo.innerHTML = `
        <h3 class="dash-grafico-titulo">Envios por dia (14 dias)</h3>
        <div class="dash-colunas">
          ${dias.map((d) => `<div class="dash-coluna"><strong>${d.total || ""}</strong>
            <span class="dash-coluna-barra" style="height:${Math.max(3, (d.total / maxDia) * 100)}%"></span>
            <small>${esc(d.rotulo)}</small></div>`).join("")}
        </div>
        <div class="dash-graficos-grade">
          <div><h3 class="dash-grafico-titulo">Comissão por pessoa</h3>${barras(
            Object.entries(comissaoPessoa).map(([rotulo, valor]) => ({ rotulo, valor })).sort((a, b) => b.valor - a.valor), moeda)}</div>
          <div><h3 class="dash-grafico-titulo">Produtos por categoria</h3>${barras(contar("categoria"))}</div>
          <div><h3 class="dash-grafico-titulo">Produtos por loja</h3>${barras(contar("loja"))}</div>
        </div>`;
    } catch (e) {
      corpo.innerHTML = `<p class="erro">Não consegui carregar os gráficos: ${esc(e.message)}</p>`;
    }
  }

  /* ---------- log: últimos registros ---------- */
  async function desenharLog() {
    const corpo = document.querySelector("#log-corpo");
    if (!corpo) return;
    try {
      const [posts, lancs, cliques] = await Promise.all([
        api("postagens?select=*&order=quando.desc&limit=60").catch(() => []),
        api("lancamentos?select=*&order=data.desc&limit=60").catch(() => []),
        api("anuncio_cliques?select=*&order=quando.desc&limit=30").catch(() => []),
      ]);
      const itens = [
        ...posts.map((p) => ({ quando: p.quando, tipo: p.acao === "postou" ? "Envio" : "Cópia",
          texto: `${p.quem} ${p.acao === "postou" ? "enviou" : "copiou"} uma oferta${p.canal ? " no " + p.canal : ""}`,
          apagar: ["postagens", p.id] })),
        ...lancs.map((l) => ({ quando: l.data, tipo: "Comissão",
          texto: `${l.quem} · venda ${moeda(l.valor_venda)} · comissão ${moeda(l.comissao)}${l.descricao ? " · " + l.descricao : ""}`,
          apagar: ["lancamentos", l.id] })),
        ...cliques.map((c) => ({ quando: c.quando, tipo: "Anúncio", texto: "Clique num anúncio do site", apagar: null })),
      ].filter((i) => i.quando).sort((a, b) => new Date(b.quando) - new Date(a.quando)).slice(0, 80);
      corpo.innerHTML = itens.length ? `<table><thead><tr><th>Quando</th><th>Tipo</th><th>Registro</th><th></th></tr></thead><tbody>
        ${itens.map((i) => `<tr><td class="muted" style="white-space:nowrap">${new Date(i.quando).toLocaleString("pt-BR")}</td>
          <td><span class="badge">${esc(i.tipo)}</span></td><td>${esc(i.texto)}</td>
          <td>${i.apagar ? `<button class="mini" data-log-apagar="${i.apagar[0]}:${esc(i.apagar[1])}" type="button">Apagar</button>` : ""}</td></tr>`).join("")}
        </tbody></table>`
        : '<p class="muted">Nenhum registro ainda. Envios do tracker e comissões aparecem aqui.</p>';
      corpo.querySelectorAll("[data-log-apagar]").forEach((b) => b.onclick = async () => {
        const [tabela, id] = b.dataset.logApagar.split(":");
        if (!confirm("Apagar esse registro do log?")) return;
        try { await api(tabela + "?id=eq." + encodeURIComponent(id), { method: "DELETE" }); desenharLog(); }
        catch (e) { alert("Não consegui apagar: " + e.message); }
      });
    } catch (e) {
      corpo.innerHTML = `<p class="erro">Não consegui carregar o log: ${esc(e.message)}</p>`;
    }
  }

  /* ---------- apagar dados de quem enviou / faturou ---------- */
  async function apagarPessoa(nome, remover) {
    const rotulo = remover ? `remover ${nome} da lista e apagar os dados dela` : `zerar os dados de ${nome} (envios e comissões)`;
    if (!confirm(`Quer ${rotulo}? Isso não tem volta.`)) return;
    if (remover && !confirm("Atenção: isso NÃO apaga a conta de login da pessoa — ela continua podendo entrar no tracker, e se enviar algo de novo o nome volta pra lista. Remover mesmo assim?")) return;
    try {
      await api("postagens?quem=eq." + encodeURIComponent(nome), { method: "DELETE" });
      await api("lancamentos?quem=eq." + encodeURIComponent(nome), { method: "DELETE" });
      if (remover) await api("equipe?nome=eq." + encodeURIComponent(nome), { method: "DELETE" });
      alert(remover ? nome + " removida da lista e dados apagados." : "Dados de " + nome + " zerados.");
      location.reload();
    } catch (e) { alert("Não consegui apagar: " + e.message); }
  }
  function injetarAcoesQuemEnviou() {
    document.querySelectorAll(".panel").forEach((painel) => {
      if (!/quem enviou e quanto faturou/i.test(painel.querySelector("h2")?.textContent || "")) return;
      const tabela = painel.querySelector("table");
      if (!tabela || tabela.dataset.acoes) return;
      tabela.dataset.acoes = "1";
      tabela.querySelector("thead tr")?.insertAdjacentHTML("beforeend", "<th>Ações</th>");
      tabela.querySelectorAll("tbody tr").forEach((tr) => {
        const nome = tr.querySelector("td strong")?.textContent?.trim();
        const td = document.createElement("td");
        td.style.whiteSpace = "nowrap";
        if (nome) {
          td.innerHTML = `<button class="mini" type="button" data-zerar>Zerar dados</button>
            <button class="mini" type="button" data-remover style="margin-left:6px">Remover da lista</button>`;
          td.querySelector("[data-zerar]").onclick = () => apagarPessoa(nome, false);
          td.querySelector("[data-remover]").onclick = () => apagarPessoa(nome, true);
        }
        tr.appendChild(td);
      });
      painel.insertAdjacentHTML("beforeend",
        '<p class="muted"><strong>Zerar dados</strong> apaga envios e comissões da pessoa (a linha fica, com zeros). <strong>Remover da lista</strong> apaga os dados e tira o nome da tabela — mas não apaga a conta de login dela.</p>');
    });
  }
  function montarApagarDados() {
    const sec = document.createElement("section");
    sec.className = "panel"; sec.dataset.dashSecao = "equipe";
    sec.innerHTML = `<h2>Apagar dados de envios e faturamento</h2>
      <p class="muted" style="margin-top:0">Limpa os registros de quem enviou e quanto faturou (envios do tracker e comissões lançadas). Não apaga produtos nem contas da equipe. Não tem volta.</p>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <button class="mini" id="apagar-envios" type="button" style="padding:12px 18px">Apagar registros de envio</button>
        <button class="mini" id="apagar-comissoes" type="button" style="padding:12px 18px">Apagar comissões/faturamento</button>
        <button class="mini laranja" id="apagar-tudo-dados" type="button" style="padding:12px 18px">Apagar tudo isso</button>
      </div>
      <p class="muted" id="apagar-dados-status"></p>`;
    const status = sec.querySelector("#apagar-dados-status");
    async function apagar(tabelas, rotulo) {
      if (!confirm(`Apagar ${rotulo}? Isso não tem volta.`)) return;
      if (!confirm("Tem certeza mesmo? Confirma de novo pra apagar.")) return;
      try {
        for (const tabela of tabelas) {
          await api(tabela + "?id=not.is.null", { method: "DELETE" });
        }
        status.textContent = "Pronto, dados apagados. Recarrega a página pra ver os números zerados.";
        desenharLog(); desenharGraficos();
      } catch (e) { status.textContent = "Deu erro ao apagar: " + e.message; }
    }
    sec.querySelector("#apagar-envios").onclick = () => apagar(["postagens"], "todos os registros de envio");
    sec.querySelector("#apagar-comissoes").onclick = () => apagar(["lancamentos"], "todas as comissões/faturamento");
    sec.querySelector("#apagar-tudo-dados").onclick = () => apagar(["postagens", "lancamentos"], "envios E comissões/faturamento");
    return sec;
  }

  function montar() {
    const app = document.querySelector("#app");
    const topo = document.querySelector(".dash-top");
    if (montado || !app || !topo) return;
    montado = true;

    const estilo = document.createElement("style");
    estilo.textContent = `
      .dash{max-width:1280px}
      .dash-layout{display:grid;grid-template-columns:230px minmax(0,1fr);gap:18px;align-items:start;margin-top:18px}
      .dash-nav{position:sticky;top:14px;background:#111827;border:1px solid #1f2937;border-radius:16px;padding:10px;display:flex;flex-direction:column;gap:4px}
      .dash-nav-btn{display:flex;flex-direction:column;align-items:flex-start;gap:1px;width:100%;text-align:left;background:none;border:0;border-radius:11px;padding:11px 13px;color:#e5e7eb;font-weight:800;font-size:.95rem;cursor:pointer;min-height:48px}
      .dash-nav-btn small{color:#9ca3af;font-weight:600;font-size:.74rem}
      .dash-nav-btn:hover{background:#1f2937}
      .dash-nav-btn.ativa{background:linear-gradient(90deg,#f97316,#ea580c);color:#fff}
      .dash-nav-btn.ativa small{color:#ffedd5}
      .dash-conteudo{min-width:0}
      #dash-secao-titulo{color:#fff;font-size:1.25rem;margin:2px 0 16px}
      #dash-secao-titulo small{display:block;color:#9ca3af;font-size:.85rem;font-weight:600;margin-top:2px}
      .dash-secao[hidden]{display:none}
      .dash-secao .panel{overflow-x:auto}
      .dash-toggle{display:flex;gap:12px;align-items:flex-start;background:#0b1220;border:1px solid #1f2937;border-radius:12px;padding:14px;margin-bottom:10px;cursor:pointer}
      .dash-toggle input{width:24px;height:24px;accent-color:#f97316;flex:none;margin-top:2px}
      .dash-toggle span{display:flex;flex-direction:column;gap:2px;color:#fff}
      .dash-toggle small{color:#9ca3af}
      .dash-msg{border:1px solid #1f2937;border-radius:12px;padding:14px;margin-bottom:12px}
      .dash-grafico-titulo{color:#fff;margin:18px 0 10px;font-size:1rem}
      .dash-colunas{display:flex;gap:6px;align-items:flex-end;height:150px}
      .dash-coluna{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:5px;height:100%;min-width:0}
      .dash-coluna strong{color:#fff;font-size:.8rem}
      .dash-coluna small{color:#9ca3af;font-size:.66rem;white-space:nowrap}
      .dash-coluna-barra{width:100%;max-width:44px;border-radius:7px 7px 0 0;background:linear-gradient(180deg,#ffb81c,#ea580c)}
      .dash-graficos-grade{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:8px 28px}
      .dash-barra-linha{display:grid;grid-template-columns:minmax(80px,130px) 1fr auto;gap:10px;align-items:center;padding:5px 0}
      .dash-barra-rotulo{color:#d1d5db;font-size:.86rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .dash-barra-trilho{background:#1f2937;border-radius:99px;height:14px;overflow:hidden}
      .dash-barra{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,#ffb81c,#ea580c)}
      .dash-barra-linha strong{color:#fff;font-size:.86rem}
      @media(max-width:860px){
        .dash{padding:14px 10px 50px}
        .dash-layout{grid-template-columns:minmax(0,1fr);gap:12px}
        .dash-nav{position:sticky;top:0;z-index:60;flex-direction:row;overflow-x:auto;padding:8px;scrollbar-width:none;-webkit-overflow-scrolling:touch}
        .dash-nav::-webkit-scrollbar{display:none}
        .dash-nav-btn{width:auto;flex:none;padding:10px 14px}
        .dash-nav-btn small{display:none}
        .panel{padding:16px 14px}
        .cards{grid-template-columns:repeat(auto-fit,minmax(140px,1fr))}
        .form-grid{grid-template-columns:minmax(0,1fr)}
        .mini{min-height:44px;padding:10px 14px}
        .dash-coluna small{font-size:.58rem}
      }`;
    document.head.appendChild(estilo);

    const layout = document.createElement("div");
    layout.className = "dash-layout";
    layout.innerHTML = `
      <nav class="dash-nav" aria-label="Seções do dashboard">
        ${SECOES.map(([id, nome, desc]) => `<button class="dash-nav-btn" data-secao="${id}" type="button">${esc(nome)}<small>${esc(desc)}</small></button>`).join("")}
      </nav>
      <div class="dash-conteudo">
        <h2 id="dash-secao-titulo"></h2>
        ${SECOES.map(([id]) => `<div class="dash-secao" data-secao="${id}"></div>`).join("")}
      </div>`;
    topo.after(layout);
    layout.querySelectorAll(".dash-nav-btn").forEach((b) => b.onclick = () => irPara(b.dataset.secao));

    const graficos = document.createElement("section");
    graficos.className = "panel"; graficos.dataset.dashSecao = "visao";
    graficos.innerHTML = `<h2>Gráficos</h2><div id="graficos-corpo"><p class="muted">Carregando…</p></div>`;
    document.querySelector('.dash-secao[data-secao="visao"]').appendChild(graficos);

    const log = document.createElement("section");
    log.className = "panel"; log.dataset.dashSecao = "log";
    log.innerHTML = `<h2>Log — últimos registros</h2><div id="log-corpo"><p class="muted">Carregando…</p></div>`;
    document.querySelector('.dash-secao[data-secao="log"]').appendChild(log);

    document.querySelector('.dash-secao[data-secao="equipe"]').appendChild(montarApagarDados());

    organizar();
    aplicarSecao();
    desenharGraficos();
    desenharLog();
    // painéis que os outros módulos criam depois entram na seção certa
    new MutationObserver(() => { organizar(); injetarAcoesQuemEnviou(); }).observe(app, { childList: true, subtree: true });
    injetarAcoesQuemEnviou();
  }
  new MutationObserver(montar).observe(document.querySelector("#app"), { childList: true });
  montar();
})();
