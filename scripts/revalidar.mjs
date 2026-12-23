#!/usr/bin/env node
/* Revalidação automática: roda no GitHub Actions a cada 6h.
   Confere preço/status de cada oferta na página pública do produto,
   marca cupom vencido e mantém histórico de preço. Sem login/cookies. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const OFERTAS = join(RAIZ, "ofertas.json");

async function buscarPreco(url) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    const resp = await fetch(url, {
      redirect: "follow", signal: ctrl.signal,
      headers: { "user-agent": "Mozilla/5.0 (compatible; DropDeOfertasTracker/1.0)", "accept-language": "pt-BR" },
    });
    clearTimeout(timer);
    if (resp.status === 404 || resp.status === 410) return { status: "invalida" };
    const html = (await resp.text()).slice(0, 600000);
    if (/anúncio (pausado|finalizado)|produto (não está|indisponível)|página não encontrada/i.test(html)) {
      return { status: "invalida" };
    }
    let preco = null;
    for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
      try {
        const dados = JSON.parse(m[1]);
        const itens = Array.isArray(dados) ? dados : [dados];
        const produto = itens.find((i) => i && i.offers);
        const oferta = Array.isArray(produto?.offers) ? produto.offers[0] : produto?.offers;
        if (oferta?.price) { preco = Number(oferta.price); break; }
      } catch { /* ignora */ }
    }
    return { status: preco ? "valida" : "nao-verificada", preco };
  } catch {
    return { status: "nao-verificada" };
  }
}

async function main() {
  const dados = JSON.parse(readFileSync(OFERTAS, "utf8"));
  const agora = new Date();
  const relatorio = { executadoEm: agora.toISOString(), verificadas: 0, precosMudaram: [], invalidadas: [] };

  for (const o of dados.ofertas || []) {
    if (!o.link) continue;
    const r = await buscarPreco(o.link);
    relatorio.verificadas++;
    o.ultimaVerificacao = agora.toISOString();
    if (r.status === "invalida" && o.status !== "invalida") {
      o.status = "invalida";
      relatorio.invalidadas.push(o.titulo);
    } else if (r.status === "valida") {
      o.status = "valida";
      if (r.preco && o.preco && Math.abs(r.preco - o.preco) > 0.01) {
        o.historicoPreco = [...(o.historicoPreco || []), { preco: o.preco, em: agora.toISOString() }];
        relatorio.precosMudaram.push(`${o.titulo}: ${o.preco} -> ${r.preco}`);
        o.preco = r.preco;
      }
    }
    /* oferta velha sem confirmação recente sai da vitrine principal */
    const idadeDias = (agora - new Date(o.criadoEm || agora)) / 86400000;
    if (idadeDias > 7 && o.status === "nao-verificada") o.status = "expirada";
  }

  for (const c of dados.cupons || []) {
    c.status = c.validadeAte && new Date(c.validadeAte) < agora ? "expirado" : "disponivel";
  }

  console.log(JSON.stringify(relatorio, null, 2));
  if (process.env.TRACKER_DRY === "1") return;
  writeFileSync(OFERTAS, JSON.stringify(dados, null, 2) + "\n");
  writeFileSync(join(RAIZ, "revalidacao-log.json"), JSON.stringify(relatorio, null, 2) + "\n");
}
main();
