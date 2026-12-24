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
