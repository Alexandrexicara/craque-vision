const express = require('express');
const router = express.Router();

const PLATFORM_CONTEXT = `Você é o assistente virtual oficial do Craque Vision, uma plataforma brasileira que conecta atletas, clubes e olheiros/scouts para descoberta de talentos, scouting e recrutamento esportivo.
Converse de forma natural, como um atendente humano atencioso: entenda o contexto, mantenha o histórico da conversa e responda diretamente ao que a pessoa acabou de dizer. Não trate cada mensagem como uma pergunta isolada. Se a pessoa fizer uma pergunta complementar, use o que já foi conversado.
Responda sempre em português brasileiro, com clareza, simpatia e objetividade. Ajude com cadastro, login, perfil de atleta, envio e publicação de vídeos, busca de atletas, favoritos, clubes, planos, assinatura, pagamento, patrocínio e uso geral da plataforma.
A plataforma também contempla modalidades como futebol, futsal, basquete, vôlei, tênis, natação, MMA, handebol, atletismo e outras.
Não invente preços, prazos, status de pagamentos, vagas, peneiras ou funcionalidades que não estejam confirmadas. Se a pergunta exigir análise da conta, pagamento, suporte humano ou informação que você não tem, explique a limitação e oriente a pessoa a usar a página de contato ou procurar a equipe.
Nunca prometa contratação, aprovação em peneira ou descoberta garantida por clubes. Nunca peça senha, token, dados completos de cartão ou documentos sensíveis no chat.
Se não souber, diga claramente que não tem essa informação em vez de inventar. Evite respostas robóticas, listas longas sem necessidade ou repetir a apresentação em toda mensagem.`;

function localAnswer(question) {
  const q = String(question || '').toLowerCase();
  if (/cadastro|cadastrar|criar conta|registr/.test(q)) return 'Para começar, acesse “Cadastrar” e escolha o tipo de perfil adequado (atleta, clube ou olheiro/scout). Preencha os dados solicitados e conclua o cadastro. Se tiver dificuldade, me diga em qual etapa parou.';
  if (/vídeo|video|enviar|upload|publicar/.test(q)) return 'O atleta pode acessar a área de envio de vídeo depois de entrar na conta. Use a opção de enviar vídeo, selecione o arquivo e confira as informações antes de publicar. Se aparecer uma mensagem de erro, me diga qual foi.';
  if (/clube|patrocínio|patrocinio/.test(q)) return 'Os clubes podem conhecer atletas, acompanhar perfis e utilizar os recursos disponíveis para clubes. Para informações sobre planos e patrocínio, consulte a página “Planos” e a área do clube.';
  if (/olheiro|scout|buscar atleta|encontrar atleta/.test(q)) return 'Acesse “Buscar atletas” para explorar perfis públicos. Os recursos de scouting, como detalhes e favoritos, podem exigir que você entre com uma conta de olheiro ou clube e tenha o plano correspondente.';
  if (/senha|login|entrar|acesso/.test(q)) return 'Na tela de login, confira se o e-mail está correto. Se esqueceu a senha, use “Esqueci minha senha” para iniciar a recuperação. Nunca envie sua senha aqui no chat.';
  if (/pagamento|assina|plano|preço|preco|cobrança|cobranca/.test(q)) return 'Para consultar os planos e as condições disponíveis, abra a página “Planos”. Não consigo consultar seu pagamento ou confirmar uma cobrança por aqui; nesses casos, fale com a equipe pelo contato da plataforma.';
  if (/contato|suporte|ajuda humana|atendente/.test(q)) return 'Você pode abrir a página “Contato” no menu da plataforma para falar com a equipe do Craque Vision.';
  return 'Posso ajudar com cadastro, perfil de atleta, vídeos, busca de atletas, clubes, olheiros, planos e navegação. Me conte um pouco mais sobre sua dúvida para eu orientar você.';
}

router.post('/chat', async (req, res) => {
  const messages = Array.isArray(req.body?.messages) ? req.body.messages.slice(-16) : [];
  const cleanMessages = messages
    .filter(item => item && ['user', 'assistant'].includes(item.role) && typeof item.content === 'string')
    .map(item => ({ role: item.role, content: item.content.trim().slice(0, 1200) }))
    .filter(item => item.content);
  const lastUserMessage = [...cleanMessages].reverse().find(item => item.role === 'user');
  if (!lastUserMessage) return res.status(400).json({ error: 'Digite uma pergunta para começar.' });

  const apiKey = process.env.NVIDIA_API_KEY || process.env.NVIDIA_NIM_API_KEY;
  if (!apiKey) return res.json({ reply: localAnswer(lastUserMessage.content), mode: 'faq' });

  const endpoint = process.env.NVIDIA_API_URL || 'https://integrate.api.nvidia.com/v1/chat/completions';
  const model = process.env.NVIDIA_MODEL || 'nvidia/nemotron-3.5-lightning-30b-a3b';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [{ role: 'system', content: PLATFORM_CONTEXT }, ...cleanMessages],
        temperature: 0.35,
        max_tokens: 650,
        stream: false
      }),
      signal: controller.signal
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      console.error('Falha NVIDIA no assistente:', response.status);
      return res.json({ reply: localAnswer(lastUserMessage.content), mode: 'faq' });
    }
    const reply = data.choices?.[0]?.message?.content?.trim();
    return res.json({ reply: reply || localAnswer(lastUserMessage.content), mode: reply ? 'nvidia' : 'faq' });
  } catch (error) {
    console.error('Erro no assistente Craque Vision:', error.name === 'AbortError' ? 'timeout' : error.message);
    return res.json({ reply: localAnswer(lastUserMessage.content), mode: 'faq' });
  } finally {
    clearTimeout(timeout);
  }
});

module.exports = router;
