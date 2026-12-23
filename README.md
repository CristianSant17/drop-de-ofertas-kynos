# Drop de Ofertas — Tech & Gamer

Vitrine de promoções em estilo e-commerce (100% grátis, GitHub Pages) + canal no WhatsApp:
https://whatsapp.com/channel/0029VbEeo31HFxP5Xkc46K26

Site: https://cristiansant17.github.io/promocoes-do-iza/

## O que o site faz

- **Carrossel** de divulgação no topo (canal do WhatsApp, categorias, favoritos).
- **Feed por categorias** na página inicial, com fileiras roláveis e seção de destaques.
- **Busca + filtros combináveis** (E entre grupos, OU dentro do grupo):
  categoria, faixa de preço (atalhos ou mín./máx.), loja, atributos do produto
  (ex.: polegadas, marca, resolução — gerados automaticamente dos dados),
  desconto mínimo, frete grátis, só favoritos, só não postadas.
  Exemplo: *preço baixo + Monitores + 24" + ordenar do mais barato pro mais caro*.
- **Ordenação**: relevância, menor/maior preço, maior desconto, mais recentes.
- **Favoritos** salvos no navegador, com gaveta que leva direto pra loja oficial.
- **Copiar post do WhatsApp** em cada oferta (texto pronto com `#publi`) e
  **marcar como postada** pra controlar o que já foi pro canal.
- Filtros refletidos na URL (dá pra compartilhar a busca filtrada).

## Adicionar ofertas (e lojas novas sem quebrar nada)

Tudo vive em `ofertas.json`. Formato de uma oferta:

```json
{
  "id": "monitor-lg-24-2026-12-23",
  "titulo": "Monitor LG UltraGear 24\" 144Hz",
  "categoria": "Monitores",
  "loja": "mercadolivre",
  "marca": "LG",
  "atributos": { "polegadas": 24, "hz": "144Hz", "resolucao": "Full HD" },
  "precoAntigo": 1299.9,
  "preco": 849.9,
  "parcelas": "em até 10x sem juros",
  "freteGratis": true,
  "avaliacao": 4.8,
  "avaliacoes": 1234,
  "obs": "Cupom no app",
  "imagem": "https://...",
  "link": "https://meli.la/... (link de afiliado gerado no painel da loja)",
  "destaque": true,
  "data": "23/12/2026",
  "criadoEm": "2026-12-23T16:00:00-03:00"
}
```

- Campos opcionais podem ser omitidos; o site se adapta (sem avaliação, sem foto etc.).
- **Loja nova**: adicione em `"lojas"` no `ofertas.json` (nome + classe de cor opcional)
  e use a chave dela no campo `"loja"` das ofertas. Filtros e badges aparecem sozinhos.
- **Atributo novo** (ex.: `"armazenamento": "512GB"`): basta usar em `atributos`;
  o filtro correspondente é criado automaticamente.
- Formato antigo (lista pura de ofertas) continua aceito.

Regras de afiliado: usar sempre o link gerado no painel da loja (sem encurtar/esconder),
divulgar só nos canais cadastrados e identificar com `#publi`.

## Tracker (inbox → site automático)

1. Cole o texto bagunçado da oferta (ou só o link de afiliado) em `inbox/links.txt`,
   um bloco por oferta, separados por uma linha com `---`. Dá pra usar a página
   `tracker.html` do site pra analisar/copiar o bloco e abrir a inbox no GitHub.
2. Ao salvar (commit), o GitHub Actions roda `scripts/tracker.mjs`: extrai título,
   preço, cupom e link; tenta buscar foto, nota, avaliações e descrição na página
   pública do produto (Open Graph/JSON-LD, sem login/cookies); barra duplicados;
   cadastra em `ofertas.json` e limpa a inbox. Bloco só de cupons alimenta a lista
   `cupons` (seção "Cupons ativos" do site + post pronto no tracker).
3. A página `tracker.html` também tem a **fila do dia**: ofertas na ordem de postar
   no canal, com copiar próxima + marcar postada pra não repetir.

Limites honestos: a API oficial do Mercado Livre exige token OAuth e a loja bloqueia
robô em parte das páginas — quando a leitura falha, a oferta entra com os dados do
texto colado e `revisao: true`. Comentários individuais não são coletados.

## Equipe, responsáveis e validade automática

- `equipe` no `ofertas.json` define quem cuida de cada categoria
  (ex.: Cristian = tech/gamer, Carioca = Casa Tech). O tracker atribui o
  responsável automaticamente e a fila filtra por "minhas categorias".
- Cada admin escolhe o nome no tracker; ao marcar postada, fica registrado
  quem postou e quando. "Sincronizar quem postou" gera blocos `POSTAGEM|...`
  pra colar na inbox — o robô grava em `postagens` (o GitHub é o banco grátis).
- Filtros de período (3h/5h/1 dia/1 semana) e validade no site e no tracker.
- `scripts/revalidar.mjs` roda a cada 6h no Actions: confere preço/status,
  marca oferta inválida/expirada, cupom vencido e guarda histórico de preço.
