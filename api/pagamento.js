// Cria a preferência de pagamento no Mercado Pago (Checkout Pro).
// O Access Token fica só na Vercel (MPACCESSTOKEN), nunca no navegador.
const PRECO = 120; // R$ por perfume, definido pela loja

module.exports = async (req, res) => {
  if (req.method !== "POST") {
    return res.status(405).json({ erro: "Método não permitido." });
  }
  const token = process.env.MPACCESSTOKEN || process.env.MP_ACCESS_TOKEN;
  if (!token) {
    return res.status(500).json({ erro: "Pagamento ainda não configurado na loja." });
  }
  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const itens = Array.isArray(body && body.itens) ? body.itens : [];
  const frete = (body && body.frete) || {};
  const limpos = [];
  let totalQtd = 0;
  for (const it of itens.slice(0, 61)) {
    const qtd = Math.max(0, Math.min(20, parseInt(it && it.quantidade, 10) || 0));
    if (!qtd) continue;
    totalQtd += qtd;
    const codigo = String((it && it.codigo) || "").slice(0, 10);
    const nome = String((it && it.nome) || "Perfume Linha Fine").slice(0, 80);
    limpos.push({
      id: codigo || "fine",
      title: ("Linha Fine " + codigo + " · " + nome + " 50ml").slice(0, 120),
      quantity: qtd,
      currency_id: "BRL",
      unit_price: PRECO
    });
  }
  if (!limpos.length || totalQtd > 40) {
    return res.status(400).json({ erro: "Sacola vazia ou inválida." });
  }
  const fretePreco = Math.round((parseFloat(frete.preco) || 0) * 100) / 100;
  if (frete.tipo === "entrega") {
    if (!(fretePreco > 0) || fretePreco > 500) {
      return res.status(400).json({ erro: "Calcule o frete antes de finalizar." });
    }
    limpos.push({
      id: "frete",
      title: ("Frete · " + String(frete.servico || "Entrega")).slice(0, 120),
      quantity: 1,
      currency_id: "BRL",
      unit_price: fretePreco
    });
  }
  const ref = "eden-" + Date.now().toString(36);
  const pref = {
    items: limpos,
    payment_methods: { installments: 2 },
    back_urls: {
      success: "https://www.edenforlife.shop/?pagamento=sucesso",
      failure: "https://www.edenforlife.shop/?pagamento=falha",
      pending: "https://www.edenforlife.shop/?pagamento=pendente"
    },
    auto_return: "approved",
    statement_descriptor: "EDENFORLIFE",
    external_reference: ref,
    metadata: {
      entrega: frete.tipo === "retirada" ? "retirada-uber-flash-jaboatao" : "correios-superfrete",
      servico_frete: String(frete.servico || "").slice(0, 80),
      cep: String(frete.cep || "").replace(/\D/g, "").slice(0, 8)
    }
  };
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 15000);
    const r = await fetch("https://api.mercadopago.com/checkout/preferences", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify(pref),
      signal: ctrl.signal
    });
    clearTimeout(t);
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.init_point) {
      return res.status(502).json({ erro: "O Mercado Pago não aceitou iniciar o pagamento agora. Tente de novo em instantes." });
    }
    return res.status(200).json({ url: d.init_point, referencia: ref });
  } catch (e) {
    return res.status(504).json({ erro: "Demorou demais para abrir o pagamento. Confira sua internet e tente de novo." });
  }
};
