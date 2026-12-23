const CANAL = "https://whatsapp.com/channel/0029VbEeo31HFxP5Xkc46K26";
let ofertas = [];
let categoriaAtiva = "Todas";

const $ = (s) => document.querySelector(s);
const postadas = () => JSON.parse(localStorage.getItem("postadas") || "[]");
const salvarPostadas = (lista) => localStorage.setItem("postadas", JSON.stringify(lista));

function moeda(v) {
  if (v === null || v === undefined || v === "") return "";
  return Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
function desconto(o) {
  if (!o.precoAntigo || !o.preco || o.precoAntigo <= o.preco) return null;
  return Math.round((1 - o.preco / o.precoAntigo) * 100);
}
function textoWhats(o) {
  const d = desconto(o);
  const linhas = ["#publi 🔥 " + o.titulo, ""];
  if (o.precoAntigo) linhas.push("De: " + moeda(o.precoAntigo));
  if (o.preco) linhas.push("Por: *" + moeda(o.preco) + "*" + (d ? " (" + d + "% OFF)" : ""));
  if (o.obs) linhas.push("", o.obs);
  linhas.push("", "🛒 " + o.link, "", "📲 Mais promoções no canal: " + CANAL);
  return linhas.join("\n");
}
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("mostra");
  setTimeout(() => t.classList.remove("mostra"), 2600);
}
async function copiar(texto) {
  try {
    await navigator.clipboard.writeText(texto);
  } catch (e) {
    const ta = document.createElement("textarea");
    ta.value = texto;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }
  toast("✅ Post copiado! Cola lá no canal.");
}

function renderCategorias() {
  const cats = ["Todas", ...new Set(ofertas.map((o) => o.categoria).filter(Boolean))];
  $("#categorias").innerHTML = cats
    .map((c) => `<button class="chip ${c === categoriaAtiva ? "ativa" : ""}" data-cat="${c}">${c}</button>`)
    .join("");
  document.querySelectorAll(".chip").forEach((b) =>
    b.addEventListener("click", () => { categoriaAtiva = b.dataset.cat; renderCategorias(); render(); })
  );
}

function render() {
  const busca = $("#busca").value.trim().toLowerCase();
  const soPendentes = $("#so-pendentes").checked;
  const feitas = postadas();
  const lista = ofertas.filter((o) => {
    if (categoriaAtiva !== "Todas" && o.categoria !== categoriaAtiva) return false;
    if (soPendentes && feitas.includes(o.id)) return false;
    if (busca && !(o.titulo + " " + (o.categoria || "")).toLowerCase().includes(busca)) return false;
    return true;
  });

  $("#status").textContent = lista.length
    ? lista.length + (lista.length === 1 ? " oferta encontrada" : " ofertas encontradas")
    : "";

  if (!lista.length) {
    $("#ofertas").innerHTML = `<div class="vazio"><strong>${ofertas.length ? "Nada por aqui com esse filtro 😅" : "As primeiras ofertas estão chegando 🔥"}</strong>
      ${ofertas.length ? "Tenta outra busca ou categoria." : "Entra no canal do WhatsApp pra ser avisado assim que a primeira promoção cair."}
      <br><br><a class="btn btn-whats" href="${CANAL}" target="_blank" rel="noopener">📲 Entrar no canal</a></div>`;
    return;
  }

  $("#ofertas").innerHTML = lista.map((o) => {
    const d = desconto(o);
    const feito = feitas.includes(o.id);
    return `<article class="card">
      ${o.imagem ? `<img src="${o.imagem}" alt="${o.titulo}" loading="lazy">` : `<div class="sem-img">🛍️</div>`}
      <div class="body">
        ${d ? `<span class="badge">${d}% OFF</span>` : ""}
        ${o.categoria ? `<span class="cat">${o.categoria}</span>` : ""}
        <h3>${o.titulo}</h3>
        ${o.obs ? `<p class="obs">${o.obs}</p>` : ""}
        ${o.precoAntigo ? `<span class="preco-antigo">${moeda(o.precoAntigo)}</span>` : ""}
        ${o.preco ? `<span class="preco">${moeda(o.preco)}</span>` : ""}
        ${o.data ? `<span class="data">Garimpado em ${o.data}</span>` : ""}
        <div class="acoes">
          <a class="btn btn-loja" href="${o.link}" target="_blank" rel="noopener sponsored">Ver no Mercado Livre</a>
          <button class="btn btn-copiar" data-copiar="${o.id}">📋 Copiar post do WhatsApp</button>
          <button class="btn btn-postei ${feito ? "feito" : ""}" data-postei="${o.id}">${feito ? "✅ Já postei no canal" : "Marcar como postada"}</button>
        </div>
      </div>
    </article>`;
  }).join("");

  document.querySelectorAll("[data-copiar]").forEach((b) =>
    b.addEventListener("click", () => copiar(textoWhats(ofertas.find((o) => o.id === b.dataset.copiar))))
  );
  document.querySelectorAll("[data-postei]").forEach((b) =>
    b.addEventListener("click", () => {
      let feitas2 = postadas();
      feitas2 = feitas2.includes(b.dataset.postei)
        ? feitas2.filter((id) => id !== b.dataset.postei)
        : [...feitas2, b.dataset.postei];
      salvarPostadas(feitas2);
      render();
    })
  );
}

async function init() {
  try {
    const r = await fetch("ofertas.json?v=" + Date.now());
    ofertas = await r.json();
  } catch (e) {
    ofertas = [];
  }
  ofertas.sort((a, b) => (b.criadoEm || "").localeCompare(a.criadoEm || ""));
  renderCategorias();
  render();
}
$("#busca").addEventListener("input", render);
$("#so-pendentes").addEventListener("change", render);
init();
