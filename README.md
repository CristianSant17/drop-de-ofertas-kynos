# Promoções do Iza

Sitezinho de promoções (100% grátis, GitHub Pages) + canal de promoções no WhatsApp:
https://whatsapp.com/channel/0029VbEeo31HFxP5Xkc46K26

## Como funciona o fluxo

1. As ofertas ficam em `ofertas.json` (é só esse arquivo que muda no dia a dia).
2. O site mostra os cards com preço, desconto e botão pro link de afiliado do Mercado Livre.
3. Cada card tem **"Copiar post do WhatsApp"**: copia o texto pronto (com `#publi`, preço e link)
   pra colar manualmente no canal.
4. O botão **"Marcar como postada"** guarda no navegador quais ofertas já foram pro canal,
   e o filtro "Mostrar só as que ainda não postei" mostra só as pendentes.

## Formato de uma oferta em `ofertas.json`

```json
{
  "id": "fone-bluetooth-x-2026-12-23",
  "titulo": "Fone Bluetooth X",
  "categoria": "Tech",
  "precoAntigo": 199.9,
  "preco": 99.9,
  "obs": "Frete grátis com Meli+",
  "imagem": "https://...",
  "link": "https://meli.la/... (link de afiliado gerado no painel do Mercado Livre)",
  "data": "23/12/2026",
  "criadoEm": "2026-12-23T16:00:00-03:00"
}
```

Regras do programa de afiliados: usar sempre o link gerado no painel (sem encurtar/esconder),
divulgar só nos canais cadastrados e identificar com `#publi`.
