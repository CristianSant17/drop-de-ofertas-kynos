// Configuração pública do Supabase (Drop de Ofertas).
// A publishable key é pública por design — quem protege os dados é o RLS.
// NUNCA coloque aqui a secret/service_role key.
window.DROP_SUPABASE = {
  url: "https://iuraqddrkjqoifdzikqu.supabase.co",
  publishableKey: "sb_publishable_orMCeK0F1yHCGT5nAB2prg_vaib_iHV",
};

/* Categorias: base fixa + criadas pelo admin no dashboard.
   As criadas ficam numa linha de configuração da ofertas_site (leitura pública,
   escrita só admin pelo RLS) — sem precisar de tabela nova. */
window.DROP_CATEGORIAS_BASE = ["Monitores","Periféricos","Áudio","PC Gamer","Celulares","Games","Casa Tech","Roupas","Casa","Beleza","Esporte","Mobilidade","Brinquedos","Outros"];
window.DROP_CATEGORIAS_ID = "__categorias__";
window.dropCarregarCategorias = async function () {
  try {
    const cfg = window.DROP_SUPABASE;
    const r = await fetch(cfg.url + "/rest/v1/ofertas_site?id=eq.__categorias__&select=titulo", {
      headers: { apikey: cfg.publishableKey, Authorization: "Bearer " + cfg.publishableKey } });
    if (r.ok) {
      const linhas = await r.json();
      const extras = JSON.parse(linhas?.[0]?.titulo || "[]");
      if (Array.isArray(extras)) return [...new Set([...window.DROP_CATEGORIAS_BASE, ...extras.filter((c) => typeof c === "string" && c.trim())])];
    }
  } catch { /* sem banco: só as base */ }
  return [...window.DROP_CATEGORIAS_BASE];
};

/* Configurações editáveis pelo admin no dashboard, guardadas em linhas
   próprias da ofertas_site (leitura pública, escrita só admin pelo RLS):
   __notificacoes__ e __mensagens__. Sem tabela nova. */
window.DROP_CONFIG_IDS = { notificacoes: "__notificacoes__", mensagens: "__mensagens__" };
window.dropCarregarConfig = async function (id) {
  try {
    const cfg = window.DROP_SUPABASE;
    const r = await fetch(cfg.url + "/rest/v1/ofertas_site?id=eq." + encodeURIComponent(id) + "&select=titulo", {
      headers: { apikey: cfg.publishableKey, Authorization: "Bearer " + cfg.publishableKey } });
    if (r.ok) {
      const linhas = await r.json();
      if (linhas?.[0]?.titulo) return JSON.parse(linhas[0].titulo);
    }
  } catch { /* sem config salva: quem chama usa o padrão */ }
  return null;
};
window.DROP_NOTIFICACOES_PADRAO = { produtoNovo: true, cupomNovo: true, personalizadas: [] };

/* Mensagens prontas do tracker: padrão do site; o admin edita título/texto
   no dashboard (__mensagens__) e o tracker usa a versão do banco. */
window.DROP_MENSAGENS_PADRAO = [
  { id: "site", titulo: "Divulgar o site", imagem: ["DROP DE OFERTAS", "Tech, casa & muito mais", "Ofertas conferidas todo dia"],
    texto: "🔥 *Tu já conhece o site do Drop de Ofertas?*\n\nTodas as ofertas do canal num lugar só: busca, filtro por categoria e por loja, favoritos e cupons ativos.\n\n✨ Entra aí: https://cristiansant17.github.io/drop-de-ofertas-kynos/\n\n#publi" },
  { id: "comparar", titulo: "Ferramenta comparar preços", imagem: ["COMPARAR PREÇOS", "Qual loja tá mais barata?", "Drop de Ofertas"],
    texto: "⚖️ *Antes de comprar, compara!*\n\nNo site do Drop tu busca o produto e vê o preço conferido e onde mais vale a pena comprar — Mercado Livre, Amazon, KaBuM, Shopee e mais.\n\n✨ Comparar agora: https://cristiansant17.github.io/drop-de-ofertas-kynos/comparar.html\n\n#publi" },
  { id: "orcamento", titulo: "Por orçamento", imagem: ["POR ORÇAMENTO", "Tem até quanto pra gastar?", "Drop de Ofertas"],
    texto: "💰 *Tem um valor em mente?*\n\nNo Drop tu escolhe a faixa — até R$ 100, R$ 300, R$ 700... — e vê só o que cabe no teu bolso, com desconto de verdade.\n\n✨ Ver por orçamento: https://cristiansant17.github.io/drop-de-ofertas-kynos/guia.html\n\n#publi" },
  { id: "natal", titulo: "Natal — presente de última hora", imagem: ["ESPECIAL DE NATAL", "Presente bom, preço baixo", "Drop de Ofertas"],
    texto: "🎄 *Chegou o Natal e ainda não comprou nada?* 😬\n\nCalma que dá tempo: no Drop tem presente pra mãe, pai e família toda com desconto de verdade — e cupom ativo pra pagar menos ainda.\n\n✨ Corre: https://cristiansant17.github.io/drop-de-ofertas-kynos/\n🎟️ Cupons: https://cristiansant17.github.io/drop-de-ofertas-kynos/cupons.html\n\n#publi" },
  { id: "ano-novo", titulo: "Ano Novo — começa economizando", imagem: ["ANO NOVO", "Começa o ano pagando menos", "Drop de Ofertas"],
    texto: "🎆 *Ano novo, bolso novo!*\n\nComeça 2027 economizando: ofertas conferidas todo dia, comparador de preços e cupons no site do Drop.\n\n✨ Entra aí: https://cristiansant17.github.io/drop-de-ofertas-kynos/\n\n#publi" },
  { id: "insta", titulo: "Instagram @promoskynos (sem foto)", imagem: null,
    texto: "📸 *O Drop também tá no Instagram!*\n\nSegue lá pra não perder nenhuma oferta: @promoskynos\nhttps://www.instagram.com/promoskynos/\n\n#publi" },
];

/* Ganchos personalizados por topico/categoria (editaveis no dashboard,
   salvos em __ganchos__). {categoriaOuPalavra: "texto do gancho"} */
window.DROP_GANCHOS_PADRAO = {
  "ar-condicionado": "🥵 *Calor de El Niño não perdoa!* Garante o teu ar antes que o preço suba junto com a temperatura.",
  "ventilador": "🥵 *Esse calor tá pedindo socorro?* Olha esse preço antes que acabe.",
  "Casa Tech": "🏠 *Tua casa merece esse upgrade* — e teu bolso agradece o desconto.",
  "PC Gamer": "🎮 *Setup novo, FPS lá em cima* sem estourar o orçamento.",
  "Celulares": "📱 *Trocar de celular pagando menos* é agora.",
  "Roupas": "👕 *Renova o guarda-roupa* pagando preço de promoção de verdade.",
  "Beleza": "✨ *Autocuidado com desconto* — porque tu merece.",
  "Monitores": "🖥️ *Tela nova muda o jogo* (e o trabalho também).",
  "Games": "🕹️ *Pra zerar a fila de jogos* sem pesar no bolso.",
  "natal": "🎄 *Chegou o Natal e não comprou nada?* Corre que ainda dá tempo de garantir esse presente pagando menos!",
  "presente": "🎁 *Presente de última hora sem pagar caro* — esse aqui salva!",
  "mae": "💐 *Pra presentear a mãe* com algo que ela vai amar (e teu bolso também).",
  "pai": "🎁 *Presente pro pai* com desconto de verdade, sem enrolação.",
  "familia": "🎄 *Pra família toda* aproveitar — Natal bom é Natal com desconto.",
  "ano-novo": "🎆 *Começa o ano novo economizando* — preço baixo pra entrar em 2027 no azul.",
};
