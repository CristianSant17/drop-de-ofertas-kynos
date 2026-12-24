#!/usr/bin/env node
/* Fila do servidor: lê ofertas pendentes (coladas no dashboard) do Supabase,
   enriquece lendo a página da loja daqui (IP do GitHub Actions, sem depender
   do navegador do admin) e cadastra em ofertas.json. Estado por link em
   fila-log.json pro dashboard mostrar na fila/processando/pronto/erro. */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { processarBloco } from "./tracker.mjs";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const OFERTAS = join(RAIZ, "ofertas.json");
const LOG = join(RAIZ, "fila-log.json");
const DRY = process.env.FILA_DRY === "1";
const SUPA = process.env.SUPABASE_URL || "https://iuraqddrkjqoifdzikqu.supabase.co";
const KEY = process.env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_orMCeK0F1yHCGT5nAB2prg_vaib_iHV";

async function pendentes() {
  if (process.env.FILA_TEST_LINK) return [{ link: process.env.FILA_TEST_LINK, obs: "", titulo: "" }];
  const r = await fetch(SUPA + "/rest/v1/ofertas_site?status=eq.pendente&select=id,titulo,link,obs,preco,criado_em&order=criado_em.asc&limit=50",
    { headers: { apikey: KEY, Authorization: "Bearer " + KEY } });
  if (!r.ok) throw new Error("Supabase fila: HTTP " + r.status);
  return r.json();
}

async function main() {
  const fila = await pendentes();
  const dados = JSON.parse(readFileSync(OFERTAS, "utf8"));
  const lista = Array.isArray(dados) ? { ofertas: dados } : dados;
  lista.ofertas = lista.ofertas || [];
  const log = existsSync(LOG) ? JSON.parse(readFileSync(LOG, "utf8")) : {};
  const responsavelDe = (cat) => ["Casa Tech", "Casa", "Roupas", "Beleza"].includes(cat) ? "Carioca" : "Cristian";
  let mudou = false;
  for (const item of fila) {
    const bloco = [item.obs || "", item.link].join("\n");
    const r = await processarBloco(bloco, lista.ofertas);
    /* reserva no servidor: Microlink (do navegador dele falha por limite de IP;
       daqui lê) + preço que vem no próprio título do ML */
    if (r.tipo === "oferta" && r.oferta.preco == null) {
      const doTitulo = String(r.oferta.titulo).match(/R\$\s*([\d.]+,\d{2})/);
      if (doTitulo) r.oferta.preco = Number(doTitulo[1].replace(/\./g, "").replace(",", "."));
    }
    if (r.tipo === "oferta" && (r.oferta.preco == null || !r.oferta.imagem)) {
      try {
        const mr = await fetch("https://api.microlink.io/?url=" + encodeURIComponent(item.link), { signal: AbortSignal.timeout(20000) });
        const mj = await mr.json().catch(() => null);
        const d = mj?.data || {};
        if (d.title && /revisar título/.test(r.oferta.titulo)) r.oferta.titulo = d.title;
        if (!r.oferta.imagem && d.image?.url) r.oferta.imagem = d.image.url.replace(/-[A-Z]\.(webp|jpg|jpeg|png)(\?.*)?$/i, "-F.jpg");
        if (!r.oferta.video && /\.(mp4|webm)(\?|$)/i.test(d.video?.url || "")) r.oferta.video = d.video.url;
        if (r.oferta.preco == null) {
          const m = String(d.title || "").match(/R\$\s*([\d.]+,\d{2})/) || String(d.description || "").match(/R\$\s*([\d.]+,\d{2})/);
          if (m) r.oferta.preco = Number(m[1].replace(/\./g, "").replace(",", "."));
        }
      } catch { /* segue sem reserva */ }
    }
    if (r.tipo === "oferta") {
      r.oferta.titulo = String(r.oferta.titulo).replace(/\s*-\s*R\$\s*[\d.,]+\s*$/i, "").trim();
      if (!r.oferta.imagens?.length && r.oferta.imagem) r.oferta.imagens = [r.oferta.imagem];
      if (r.oferta.imagens?.length && !r.oferta.imagem) r.oferta.imagem = r.oferta.imagens[0];
    }
    const agora = new Date().toISOString();
    if (r.tipo === "duplicada") {
      log[item.link] = { estado: "pronto", quando: agora, titulo: r.titulo };
    } else if (r.tipo === "oferta" && r.oferta.titulo && !/revisar título/.test(r.oferta.titulo) && r.oferta.preco != null) {
      r.oferta.responsavel = responsavelDe(r.oferta.categoria);
      r.oferta.status = "valida";
      delete r.oferta.revisao;
      if (!DRY) lista.ofertas.unshift(r.oferta);
      log[item.link] = { estado: "pronto", quando: agora, titulo: r.oferta.titulo, preco: r.oferta.preco, imagem: r.oferta.imagem || "" };
      mudou = true;
    } else {
      log[item.link] = { estado: "erro", quando: agora, motivo: "servidor não conseguiu ler título/preço da loja", titulo: r.oferta?.titulo || item.titulo || "" };
    }
    console.log(item.link, "->", log[item.link].estado, log[item.link].titulo || log[item.link].motivo || "");
  }
  console.log(JSON.stringify({ pendentes: fila.length, dry: DRY }, null, 2));
  if (DRY) { console.log(JSON.stringify(log, null, 2)); return; }
  if (mudou) writeFileSync(OFERTAS, JSON.stringify(lista, null, 2) + "\n");
  if (fila.length) writeFileSync(LOG, JSON.stringify(log, null, 2) + "\n");
}
main().catch((e) => { console.error(e); process.exit(1); });
