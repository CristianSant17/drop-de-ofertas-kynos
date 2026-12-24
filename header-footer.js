/* Header e footer iguais em todo o site. Busca funciona por página:
   cupons filtra cupons, comparar busca produto, resto leva pra home buscando. */
(function () {
  const pagina = (location.pathname.split("/").pop() || "index.html").toLowerCase();
  const canal = "https://whatsapp.com/channel/0029VbEeo31HFxP5Xkc46K26";
  const link = (href, icone, texto, extra = "") =>
    `<a class="mainnav-link${pagina === href ? " ativa" : ""}" href="${href}"><span data-icon="${icone}"></span>${texto}${extra}</a>`;
  const favs = (() => { try { return JSON.parse(localStorage.getItem("drop:favoritos") || "[]").length; } catch { return 0; } })();
  const placeholders = {
    "cupons.html": "Buscar cupom ou loja...",
    "comparar.html": "Buscar produto pra comparar...",
  };

  const header = document.createElement("header");
  header.className = "topbar";
  header.innerHTML = `
    <div class="wrap topbar-in">
      <a class="brand" href="index.html" id="brand">
        <img src="logo.jpg" alt="Drop de Ofertas" width="52" height="52">
        <span class="brand-txt"><strong>Drop de Ofertas</strong><small>TECH, CASA &amp; MUITO MAIS</small></span>
      </a>
      <form class="search" id="search-form" role="search">
        <input id="busca" type="search" placeholder="${placeholders[pagina] || "Buscar monitor, headset, placa de vídeo..."}" autocomplete="off" aria-label="Buscar">
        <button type="submit" aria-label="Buscar"><span data-icon="search"></span></button>
      </form>
      <nav class="top-actions">
        <a class="top-btn" id="btn-favoritos" href="index.html#favoritos"><span data-icon="heart"></span> <span>Favoritos</span> <b id="fav-count">${favs}</b></a>
        <a class="top-btn whats" href="${canal}" target="_blank" rel="noopener"><span data-icon="chat"></span> <span>Canal</span></a>
      </nav>
    </div>
    <nav class="mainnav" aria-label="Diferenciais do Drop"><div class="wrap mainnav-in">
      ${link("comparar.html", "scale", "Comparar preços")}
      ${link("cupons.html", "ticket", "Cupons", '<b class="nav-badge" id="nav-cupons-count" hidden></b>')}
      ${link("guia.html", "book", "Guia rápido")}
      <a class="mainnav-link" href="index.html#favoritos"><span data-icon="heart"></span>Favoritos</a>
      <a class="mainnav-link" href="${canal}" target="_blank" rel="noopener"><span data-icon="chat"></span>Canal</a>
    </div></nav>`;

  const antigo = document.querySelector("header.topbar");
  const catnav = antigo?.querySelector(".catnav");
  if (catnav) header.appendChild(catnav);
  if (antigo) antigo.replaceWith(header); else document.body.prepend(header);

  const arvore = document.querySelector("footer .arvore-natal");
  const footer = document.createElement("footer");
  footer.innerHTML = `
    <div class="wrap foot">
      <div class="brand"><img src="logo.jpg" alt="" width="44" height="44"><span class="brand-txt"><strong>Drop de Ofertas</strong><small>TECH, CASA &amp; MUITO MAIS</small></span></div>
      <span><a href="${canal}" target="_blank" rel="noopener">Canal no WhatsApp</a> · <a href="comparar.html">Comparar preços</a> · <a href="cupons.html">Cupons</a> · <a href="guia.html">Guia rápido</a> · <a href="sobre.html">Sobre</a> · <a href="privacidade.html">Privacidade</a> · <a href="tracker.html">Tracker</a></span>
    </div>`;
  if (arvore) footer.prepend(arvore);
  const footerAntigo = document.querySelector("footer");
  if (footerAntigo) footerAntigo.replaceWith(footer); else document.body.appendChild(footer);

  if (pagina === "index.html" || pagina === "") return; // home: app.js cuida da busca
  const form = header.querySelector("#search-form");
  const input = header.querySelector("#busca");
  const aplicar = () => {
    const q = input.value.trim();
    if (pagina === "cupons.html") {
      document.querySelectorAll(".cupom-linha").forEach((el) =>
        el.style.display = el.textContent.toLowerCase().includes(q.toLowerCase()) ? "" : "none");
    } else if (pagina === "comparar.html") {
      const alvo = document.querySelector("#busca-comp");
      if (alvo) { alvo.value = q; alvo.dispatchEvent(new Event("input", { bubbles: true })); }
    }
  };
  input.addEventListener("input", aplicar);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (pagina === "cupons.html" || pagina === "comparar.html") aplicar();
    else location.href = "index.html?q=" + encodeURIComponent(input.value.trim());
  });
})();
