/* Drop de Ofertas — cadastro de cupons pelo dashboard.
   Cupom cadastrado aqui aparece na página de cupons, na home e no sino
   (se "Cupom novo" estiver ligado em Notificações).
   Persistência: linha __cupons__ na ofertas_site (leitura pública,
   escrita só admin pelo RLS) — mesmo padrão de __mensagens__. */
(function () {
  const CFG = window.DROP_SUPABASE || {};
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const sessao = () => { try { return JSON.parse(localStorage.getItem("drop:sessao") || "null"); } catch { return null; } };
  const LOJAS = [["mercadolivre", "Mercado Livre"], ["amazon", "Amazon"], ["kabum", "KaBuM"], ["shopee", "Shopee"], ["magalu", "Magalu"], ["pichau", "Pichau"], ["terabyte", "TerabyteShop"], ["temu", "Temu"], ["shein", "SHEIN"]];
  let montado = false;
  let cupons = [];

  async function salvar() {
    const s = sessao();
    const r = await fetch(CFG.url + "/rest/v1/ofertas_site", {
      method: "POST",
      headers: {
        apikey: CFG.publishableKey,
        Authorization: "Bearer " + (s?.access_token || CFG.publishableKey),
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=representation",
      },
      body: JSON.stringify({
        id: "__cupons__", titulo: JSON.stringify(cupons), preco: null,
        link: "https://drop.local/cupons", categoria: "Outros",
        loja: "mercadolivre", status: "oculta", responsavel: "",
      }),
    });
    if (!r.ok) throw new Error("Erro ao salvar (" + r.status + ")");
  }

  async function desenhar() {
    const corpo = document.querySelector("#cupons-corpo");
    if (!corpo) return;
    const salvos = window.dropCarregarConfig ? await window.dropCarregarConfig("__cupons__") : null;
    cupons = Array.isArray(salvos) ? salvos.filter((c) => c && (c.codigo || c.link)) : [];
    const hoje = new Date().toISOString().slice(0, 10);
    corpo.innerHTML = `
      <div class="dash-msg" style="margin-bottom:16px">
        <strong style="color:#fff">Como pegar cupom de verdade (teu, que gera comissão)</strong>
        <p class="muted" style="margin:8px 0 4px"><strong style="color:#fdba74">Mercado Livre:</strong> entra na Central de Afiliados e Criadores com a tua conta → aba <strong>Cupons</strong>. Lá dá pra gerar cupom com o teu prefixo/código e compartilhar produto que já tem cupom do vendedor pelo <strong>teu link</strong> (o cupom ativa na página do produto). Copia o código e o teu link e cadastra aqui embaixo.</p>
        <p class="muted" style="margin:4px 0"><strong style="color:#fdba74">Amazon:</strong> cupom costuma ser caixinha pra resgatar na página do produto ou código de campanha oficial. Só cadastra código que tu conferiu na tua conta/página oficial, sempre com o <strong>teu link de afiliado</strong> no campo de link.</p>
        <p class="muted" style="margin:4px 0 0">Nunca cadastra cupom ou link de outro grupo: a comissão vai pra outra pessoa e o código pode estar vencido. Sem código teu conferido, melhor deixar vazio — a página de cupons mostra estado vazio honesto.</p>
      </div>
      <h3 style="color:#fff;margin:0 0 10px">Importar cupons em massa (colar da tua conta)</h3>
      <p class="muted">Abre a página de cupons da <strong>tua conta</strong> (Mercado Livre → Cupons, ou Central de Afiliados), seleciona tudo, copia e cola aqui. Eu leio desconto, compra mínima, limite e validade. Código só entra se estiver no texto — nada inventado. Cupom de ativação por botão só entra com o <strong>teu link</strong> colado junto.</p>
      <textarea id="cp-massa" rows="7" style="width:100%" placeholder="Cola aqui a lista de cupons da tua conta..."></textarea>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:8px">
        <button class="btn-main" id="cp-importar" type="button" style="width:auto;padding:12px 26px">Importar cupons colados</button>
        <select id="cp-massa-loja">${LOJAS.map(([v, n]) => `<option value="${v}">${n}</option>`).join("")}</select>
      </div>
      <p class="muted" id="cp-massa-status"></p>
      <h3 style="color:#fff;margin:22px 0 10px">Cadastrar cupom novo</h3>
      <div class="form-grid">
        <div class="field"><label>Código do cupom</label><input id="cp-codigo" maxlength="40" placeholder="Ex.: DROP20" style="text-transform:uppercase"></div>
        <div class="field"><label>Desconto</label><input id="cp-desconto" maxlength="60" placeholder="Ex.: 20% OFF até R$ 50"></div>
        <div class="field"><label>Loja</label><select id="cp-loja">${LOJAS.map(([v, n]) => `<option value="${v}">${n}</option>`).join("")}</select></div>
        <div class="field"><label>Validade (opcional)</label><input id="cp-validade" type="date" min="${hoje}"></div>
        <div class="field"><label>Descrição / regras</label><input id="cp-descricao" maxlength="140" placeholder="Ex.: em compras acima de R$ 100, itens selecionados"></div>
        <div class="field"><label>Teu link de afiliado (ativar)</label><input id="cp-link" placeholder="https://meli.la/... ou https://link.amazon/..."></div>
      </div>
      <button class="btn-main" id="cp-criar" type="button" style="width:auto;padding:12px 26px;margin-top:10px">Cadastrar cupom</button>
      <p class="muted" id="cp-status"></p>
      <h3 style="color:#fff;margin:22px 0 10px">Cupons cadastrados</h3>
      ${cupons.length ? `<table><thead><tr><th>Código</th><th>Desconto</th><th>Loja</th><th>Validade</th><th></th></tr></thead><tbody>
        ${cupons.map((c) => `<tr><td><strong>${esc(c.codigo || "Ativar na loja")}</strong>${c.ativo === false ? ' <span class="badge">desligado</span>' : ""}</td>
          <td class="muted">${esc([c.desconto, c.descricao].filter(Boolean).join(" — "))}</td>
          <td class="muted">${esc((LOJAS.find(([v]) => v === c.loja) || [])[1] || c.loja || "")}</td>
          <td class="muted">${c.validade ? new Date(c.validade + "T12:00:00").toLocaleDateString("pt-BR") : "sem data"}</td>
          <td style="white-space:nowrap">
            <button class="mini" data-cp-alternar="${esc(c.id)}" type="button">${c.ativo === false ? "Religar" : "Desligar"}</button>
            <button class="mini" data-cp-apagar="${esc(c.id)}" type="button">Apagar</button></td></tr>`).join("")}
        </tbody></table>`
      : '<p class="muted">Nenhum cupom cadastrado ainda. Quando gerar um na Central de Afiliados, cadastra aqui que ele aparece no site na hora.</p>'}`;

    const status = corpo.querySelector("#cp-status");
    corpo.querySelector("#cp-importar").onclick = async () => {
      const texto = corpo.querySelector("#cp-massa").value || "";
      const loja = corpo.querySelector("#cp-massa-loja").value;
      const st = corpo.querySelector("#cp-massa-status");
      if (texto.trim().length < 10) { st.textContent = "Cola a lista de cupons primeiro."; return; }
      const blocos = texto.split(/\n\s*\n|(?=R\$\s*[\d.,]+\s*OFF|\d+%\s*OFF)/i).map(b=>b.trim()).filter(b=>/off|cupom/i.test(b));
      let novos = 0, pulados = 0;
      for (const bloco of blocos) {
        const descM = bloco.match(/(R\$\s*[\d.,]+\s*OFF|\d+%\s*OFF)/i);
        if (!descM) { pulados++; continue; }
        const desconto = descM[1].replace(/\s+/g," ").toUpperCase();
        const minimo = (bloco.match(/m[ií]nim[ao][^R\d]{0,20}R\$\s*([\d.,]+)/i)||bloco.match(/acima de R\$\s*([\d.,]+)/i)||[])[1];
        const limite = (bloco.match(/at[eé] R\$\s*([\d.,]+)/i)||[])[1];
        const valM = bloco.match(/(\d{2})\/(\d{2})(?:\/(\d{2,4}))?/);
        const validade = valM ? `${valM[3] ? (valM[3].length===2?"20"+valM[3]:valM[3]) : new Date().getFullYear()}-${valM[2]}-${valM[1]}` : null;
        const link = (bloco.match(/https:\/\/[^\s]+/)||[])[0] || "";
        const codM = bloco.match(/\b(?:cupom|código|codigo)[:\s]*([A-Z0-9]{4,24})\b/i) || bloco.match(/\b([A-Z][A-Z0-9]{5,23})\b(?![^\n]*OFF)/);
        const codigo = codM && !/^(OFF|CUPOM|MERCADO|LIVRE)$/.test(codM[1]) ? codM[1].toUpperCase() : "";
        if (!codigo && !link) { pulados++; continue; } /* ativação sem teu link não entra */
        const chave = (codigo||link)+loja+desconto;
        if (cupons.some(c=>((c.codigo||c.link)+c.loja+c.desconto)===chave)) { pulados++; continue; }
        cupons.push({ id:"cp-"+Date.now().toString(36)+novos, codigo, desconto,
          descricao:[minimo?`compra mínima R$ ${minimo}`:"", limite?`até R$ ${limite} de desconto`:""].filter(Boolean).join(" · "),
          loja, validade, link, linkAtivar:link, ativo:true, criadoEm:new Date().toISOString() });
        novos++;
      }
      if (!novos) { st.textContent = "Não achei cupom aproveitável no texto (precisa desconto e código ou teu link). Nada foi cadastrado."; return; }
      try { await salvar(); st.textContent = `${novos} cupom(ns) importado(s)${pulados?`, ${pulados} pulado(s) (duplicado ou sem código/link teu)`:""}. Já estão no site.`; desenhar(); }
      catch(e){ st.textContent = "Erro ao salvar: "+e.message; }
    };
    corpo.querySelector("#cp-criar").onclick = async () => {
      const codigo = corpo.querySelector("#cp-codigo").value.trim().toUpperCase().replace(/\s+/g, "");
      const desconto = corpo.querySelector("#cp-desconto").value.trim();
      const loja = corpo.querySelector("#cp-loja").value;
      const validade = corpo.querySelector("#cp-validade").value;
      const descricao = corpo.querySelector("#cp-descricao").value.trim();
      const link = corpo.querySelector("#cp-link").value.trim();
      if (!codigo) { status.textContent = "Escreve o código do cupom."; return; }
      if (!desconto && !descricao) { status.textContent = "Escreve o desconto ou a descrição — cupom sem benefício claro não converte."; return; }
      if (link && !/^https:\/\//i.test(link)) { status.textContent = "Link precisa começar com https:// (usa o teu link de afiliado)."; return; }
      if (cupons.some((c) => c.codigo === codigo && c.loja === loja)) { status.textContent = "Esse código já tá cadastrado nessa loja."; return; }
      cupons = [...cupons, {
        id: "cp-" + Date.now().toString(36), codigo, desconto, descricao, loja,
        validade: validade || null, link: link || "", linkAtivar: link || "",
        ativo: true, criadoEm: new Date().toISOString(),
      }];
      try {
        await salvar();
        status.textContent = "Cupom cadastrado! Já aparece na página de cupons, na home e no sino.";
        desenhar();
      } catch (e) { status.textContent = "Deu erro ao cadastrar: " + e.message; }
    };
    corpo.querySelectorAll("[data-cp-alternar]").forEach((b) => b.onclick = async () => {
      cupons = cupons.map((c) => c.id === b.dataset.cpAlternar ? { ...c, ativo: c.ativo === false } : c);
      try { await salvar(); desenhar(); } catch (e) { status.textContent = "Deu erro: " + e.message; }
    });
    corpo.querySelectorAll("[data-cp-apagar]").forEach((b) => b.onclick = async () => {
      if (!confirm("Apagar esse cupom? Ele some do site.")) return;
      cupons = cupons.filter((c) => c.id !== b.dataset.cpApagar);
      try { await salvar(); desenhar(); } catch (e) { status.textContent = "Deu erro: " + e.message; }
    });
  }

  function montar() {
    if (montado || !document.querySelector(".dash-top")) return;
    montado = true;
    const sec = document.createElement("section");
    sec.className = "panel"; sec.id = "cupons-admin";
    sec.innerHTML = `<h2>Cupons</h2><div id="cupons-corpo"><p class="muted">Carregando…</p></div>`;
    document.querySelector("#app").appendChild(sec);
    desenhar();
  }
  new MutationObserver(montar).observe(document.querySelector("#app"), { childList: true });
  montar();
})();
