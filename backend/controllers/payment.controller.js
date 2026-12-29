const Subscription = require('../models/subscription.model');
const pool = require('../config/database');
const Carousel = require('../models/carousel.model');
const path = require('path');
const fs = require('fs');

const SUBSCRIPTION_PLANS = {
  'scout_pro': { name: 'Olheiro', price: 2000 },
  'elite_club': { name: 'Clube Profissional', price: 5000 },
  'club_sponsor': { name: 'Clube Patrocinador', price: 10000 }
};

const PIX_KEY = 'santossilvac990@gmail.com';
const PIX_BANK = 'PagBank';

exports.getSubscriptionPlans = async (req, res) => {
  try {
    res.json(SUBSCRIPTION_PLANS);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.getPixInfo = async (req, res) => {
  try {
    res.json({
      pix_key: PIX_KEY,
      bank: PIX_BANK,
      instructions: 'Após o pagamento, envie o comprovante. O admin aprovará manualmente em até 24h.'
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.createSubscriptionPayment = async (req, res) => {
  try {
    if (req.adminAccessOverride) return res.status(403).json({ error: 'O acesso administrativo não pode iniciar cobranças.' });
    if (req.body?.payment_region !== 'brazil') return res.status(400).json({ error: 'O pagamento manual por PIX está disponível somente para pagamentos no Brasil.' });
    const userId = req.userId;
    const { plan_name } = req.body;

    if (!SUBSCRIPTION_PLANS[plan_name]) {
      return res.status(400).json({ error: 'Plano inválido' });
    }

    if (plan_name === 'scout_pro' && req.user?.user_type !== 'scout') {
      return res.status(403).json({ error: 'O plano Olheiro é exclusivo para contas de olheiro.' });
    }
    if (['elite_club', 'club_sponsor'].includes(plan_name) && req.user?.user_type !== 'club') {
      return res.status(403).json({ error: 'Os planos de clube são exclusivos para contas de clube.' });
    }

    const plan = SUBSCRIPTION_PLANS[plan_name];

    // Cria assinatura como pendente (aguardando comprovante + aprovação admin)
    const expiresAt = new Date();
    expiresAt.setMonth(expiresAt.getMonth() + 1);

    const subscription = await Subscription.create({
      user_id: userId,
      plan_name,
      status: 'pending_payment',
      expires_at: expiresAt,
      payment_id: null,
      payment_status: 'pending'
    });

    res.json({
      message: 'Assinatura criada. Envie o comprovante para ativação.',
      subscription,
      plan,
      pix_key: PIX_KEY,
      pix_bank: PIX_BANK,
      total: plan.price,
      instructions: 'Faça o PIX para a chave acima. Depois envie o comprovante. O admin aprovará manualmente.'
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// Scout/Club envia comprovante de pagamento da assinatura
exports.uploadSubscriptionProof = async (req, res) => {
  try {
    if (req.adminAccessOverride) return res.status(403).json({ error: 'O acesso administrativo não pode enviar comprovativos de pagamento.' });
    const userId = req.userId;
    const { subscription_id } = req.body;

    if (!req.file) {
      return res.status(400).json({ error: 'Envie o comprovante de pagamento.' });
    }

    let subscription;
    if (subscription_id) {
      subscription = await Subscription.findById(subscription_id);
      if (!subscription || subscription.user_id !== userId) {
        return res.status(404).json({ error: 'Assinatura não encontrada.' });
      }
      if (subscription.status !== 'pending_payment' || subscription.payment_status === 'approved') {
        return res.status(409).json({ error: 'Esta assinatura não está aguardando comprovante de pagamento.' });
      }
    } else {
      subscription = await Subscription.findByUserId(userId);
      if (!subscription) {
        return res.status(404).json({ error: 'Nenhuma assinatura encontrada. Crie uma assinatura primeiro.' });
      }
      if (subscription.status !== 'pending_payment' || subscription.payment_status === 'approved') {
        return res.status(409).json({ error: 'Esta assinatura não está aguardando comprovante de pagamento.' });
      }
    }

    const proofUrl = `/uploads/payments/${req.file.filename}`;
    const updated = await Subscription.updatePayment(subscription.id, proofUrl);
    if (!updated) {
      return res.status(409).json({ error: 'Esta assinatura já não está aguardando comprovante de pagamento.' });
    }

    res.json({
      message: 'Comprovante enviado! Aguardando aprovação do administrador.',
      subscription: updated
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// Admin aprova assinatura
exports.approveSubscription = async (req, res) => {
  try {
    const { id } = req.params;
    const subscription = await Subscription.approve(id);
    if (!subscription) {
      return res.status(404).json({ error: 'Assinatura não encontrada.' });
    }
    if (subscription.plan_name === 'club_sponsor' && subscription.sponsor_ad_image_url && subscription.sponsor_ad_link && !subscription.sponsor_carousel_id) {
      const item = await Carousel.create({ image_url: subscription.sponsor_ad_image_url, title: subscription.sponsor_ad_title || 'Clube patrocinador', link: subscription.sponsor_ad_link, sort_order: 0 });
      await pool.query('UPDATE subscriptions SET sponsor_carousel_id = $1 WHERE id = $2', [item.id, subscription.id]);
    }
    res.json({ message: 'Assinatura aprovada e ativada!', subscription });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// Admin rejeita assinatura
exports.rejectSubscription = async (req, res) => {
  try {
    const { id } = req.params;
    const subscription = await Subscription.reject(id);
    if (!subscription) {
      return res.status(404).json({ error: 'Assinatura não encontrada.' });
    }
    res.json({ message: 'Assinatura rejeitada.', subscription });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// Usuário consulta status da própria assinatura
exports.getMySubscriptionStatus = async (req, res) => {
  try {
    const userId = req.userId;
    const subscription = await Subscription.findByUserId(userId);

    if (!subscription) {
      return res.json({
        has_subscription: false,
        subscription: null,
        admin_access_override: Boolean(req.adminAccessOverride),
        access_waived: Boolean(req.adminAccessOverride)
      });
    }

    const isActive = await Subscription.isActive(userId);
    const daysUntilExpiry = isActive
      ? Math.ceil((new Date(subscription.expires_at) - new Date()) / (1000 * 60 * 60 * 24))
      : 0;

    res.json({
      has_subscription: true,
      admin_access_override: Boolean(req.adminAccessOverride),
      access_waived: Boolean(req.adminAccessOverride),
      subscription: {
        ...subscription,
        is_active: isActive,
        days_until_expiry: daysUntilExpiry,
        expiring_soon: isActive && daysUntilExpiry <= 5,
        plan_details: SUBSCRIPTION_PLANS[subscription.plan_name] || null
      }
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// Admin: lista assinaturas pendentes de aprovação
exports.getPendingSubscriptions = async (req, res) => {
  try {
    const pending = await Subscription.getPending();
    res.json(pending);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.confirmPayment = async (req, res) => {
  try {
    if (req.adminAccessOverride) return res.status(403).json({ error: 'O acesso administrativo não pode criar pagamentos ou assinaturas.' });
    const { type, plan_name } = req.body;
    if (type !== 'subscription') {
      return res.status(400).json({ error: 'Tipo de pagamento inválido.' });
    }
    const plan = SUBSCRIPTION_PLANS[plan_name];
    if (!plan) return res.status(400).json({ error: 'Plano inválido.' });
    if (plan_name === 'scout_pro' && req.user?.user_type !== 'scout') {
      return res.status(403).json({ error: 'O plano Olheiro é exclusivo para contas de olheiro.' });
    }
    if (['elite_club', 'club_sponsor'].includes(plan_name) && req.user?.user_type !== 'club') {
      return res.status(403).json({ error: 'Os planos de clube são exclusivos para contas de clube.' });
    }

    // IDs, datas e status enviados pelo navegador não podem atribuir pagamento
    // nem criar uma assinatura em nome de outra conta.
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    const subscription = await Subscription.create({
      user_id: req.userId,
      plan_name,
      status: 'pending_payment',
      expires_at: expiresAt,
      payment_id: null,
      payment_status: 'pending'
    });

    return res.status(202).json({
      message: 'Assinatura pendente. Envie o comprovante ou conclua o checkout para solicitar a ativação.',
      subscription
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
