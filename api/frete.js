// Cotação de frete da Loja Éden For Life via SuperFrete.
// O token fica só na variável de ambiente da Vercel (nunca no navegador).
const CEP_ORIGEM = "54140350";
// Caixa de envio informada pela loja: 19 x 16 x 7 cm.
const CAIXA = { length: 19, width: 16, height: 7 };
// Peso estimado por perfume (kg), ajustável quando a loja pesar o envio real.
const PESO_POR_PERFUME_KG = 0.3;
// Serviços cotados: 1 PAC, 2 SEDEX, 3 Jadlog, 31 Loggi.
const SERVICOS = "1,2,3,31";

module.exports = async (req, res) => {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ erro: "Método não permitido." });
  }
  const token = process.env.SUPERFRETETOKEN || process.env.SUPERFRETE_TOKEN;
  if (!token) {
    return res.status(503).json({ erro: "Frete indisponível no momento. Combine a entrega pelo WhatsApp." });
  }
  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch (e) { body = null; }
  }
  const cepDestino = String((body && body.cepDestino) || "").replace(/\D/g, "");
  if (cepDestino.length !== 8) {
    return res.status(400).json({ erro: "Informe um CEP de entrega válido, com 8 dígitos." });
  }
  let quantidade = parseInt(body && body.quantidade, 10);
  if (!Number.isFinite(quantidade) || quantidade < 1) quantidade = 1;
  if (quantidade > 50) quantidade = 50;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const resp = await fetch("https://api.superfrete.com/api/v0/calculator", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "User-Agent": "LojaEdenForLife/1.0 (contato@edenforlife.shop)",
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      signal: ctrl.signal,
      body: JSON.stringify({
        from: { postal_code: CEP_ORIGEM },
        to: { postal_code: cepDestino },
        services: SERVICOS,
        options: { own_hand: false, receipt: false, insurance_value: 0, use_insurance_value: false },
        package: {
          height: CAIXA.height,
          width: CAIXA.width,
          length: CAIXA.length,
          weight: Math.round(PESO_POR_PERFUME_KG * quantidade * 1000) / 1000,
        },
      }),
    });
    const data = await resp.json().catch(() => null);
    if (!resp.ok || !Array.isArray(data)) {
      return res.status(502).json({ erro: "Não foi possível calcular o frete para esse CEP agora. Você pode finalizar e combinamos a entrega pelo WhatsApp." });
    }
    const opcoes = data
      .filter((o) => o && !o.has_error && !o.error && Number.isFinite(Number(o.price)))
      .map((o) => ({
        id: o.id,
        transportadora: (o.company && o.company.name) || "",
        servico: o.name || "",
        preco: Number(o.price),
        prazoDias: Number(o.delivery_time) || null,
        prazoMin: (o.delivery_range && Number(o.delivery_range.min)) || null,
        prazoMax: (o.delivery_range && Number(o.delivery_range.max)) || null,
      }))
      .sort((a, b) => a.preco - b.preco);
    if (opcoes.length === 0) {
      return res.status(200).json({ opcoes: [], erro: "Nenhuma opção de entrega encontrada para esse CEP. Finalize e combinamos pelo WhatsApp." });
    }
    return res.status(200).json({ cepDestino, quantidade, opcoes });
  } catch (e) {
    if (e && e.name === "AbortError") {
      return res.status(504).json({ erro: "O cálculo do frete demorou demais. Tente novamente em instantes ou escolha a retirada." });
    }
    return res.status(502).json({ erro: "Não foi possível calcular o frete agora. Você pode finalizar e combinamos a entrega pelo WhatsApp." });
  } finally {
    clearTimeout(timer);
  }
};
