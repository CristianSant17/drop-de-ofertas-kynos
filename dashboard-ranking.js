/* Drop de Ofertas — ranking da equipe com meta semanal no dashboard. */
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
  const meta = () => Number(localStorage.getItem("drop:meta-semanal") || 20) || 20;

  let montado = false;
  async function montar() {
    if (montado || !document.querySelector(".dash-top")) return;
    montado = true;
    const sec = document.createElement("section");
    sec.className = "panel";
    sec.id = "ranking-equipe";
    sec.innerHTML = `<h2>Ranking da equipe — meta semanal</h2><div id="ranking-corpo"><p class="muted">Carregando…</p></div>`;
    document.querySelector("#app").appendChild(sec);
    await desenhar();
  }

  async function desenhar() {
    const corpo = document.querySelector("#ranking-corpo");
    if (!corpo) return;
    const desde = new Date(Date.now() - 7 * 86400e3).toISOString();
    try {
      const [posts, perfis] = await Promise.all([
        api("postagens?select=*&acao=eq.postou&quando=gte." + desde + "&limit=1000"),
        api("perfis?select=nome,papel&order=nome").catch(() => []),
      ]);
      const contagem = {};
      for (const p of posts) contagem[p.quem] = (contagem[p.quem] || 0) + 1;
      for (const p of perfis) if (!(p.nome in contagem)) contagem[p.nome] = 0;
      const ranking = Object.entries(contagem).sort((a, b) => b[1] - a[1]);
      const m = meta();
      corpo.innerHTML = `
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:14px">
          <span class="muted">Meta semanal por pessoa:</span>
          <input id="rk-meta" type="number" min="1" value="${m}" class="pct" style="width:80px">
          <span class="muted">envios</span>
          <button class="mini laranja" id="rk-salvar-meta" type="button">Salvar meta</button>
        </div>
        ${ranking.length ? ranking.map(([nome, qtd], i) => `
          <div style="margin-bottom:14px">
            <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
              <strong style="color:#fff">${i + 1}º ${esc(nome)}</strong>
              <span class="badge ${qtd >= m ? "ok" : ""}">${qtd}/${m} envios${qtd >= m ? " — meta batida" : ""}</span>
            </div>
            <div style="height:12px;background:#1f2937;border-radius:99px;margin-top:6px;overflow:hidden">
              <div style="height:100%;width:${Math.min(100, Math.round(qtd / m * 100))}%;background:linear-gradient(90deg,#f97316,#ea580c);border-radius:99px;transition:width .6s ease"></div>
            </div>
          </div>`).join("") : '<p class="muted">Ninguém enviou ainda essa semana.</p>'}`;
      corpo.querySelector("#rk-salvar-meta").onclick = () => {
        localStorage.setItem("drop:meta-semanal", String(Number(corpo.querySelector("#rk-meta").value) || 20));
        desenhar();
      };
    } catch (e) {
      corpo.innerHTML = `<p class="erro">Não consegui carregar o ranking: ${esc(e.message)}</p>`;
    }
  }

  new MutationObserver(montar).observe(document.querySelector("#app"), { childList: true, subtree: true });
  montar();
})();
