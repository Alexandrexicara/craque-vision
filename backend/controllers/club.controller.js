const Subscription = require('../models/subscription.model');
const Athlete = require('../models/athlete.model');
const User = require('../models/user.model');

const PLANS = {
  'scout_pro': { name: 'Olheiro', price: 2000 },
  'elite_club': { name: 'Clube Profissional', price: 5000 },
  'club_sponsor': { name: 'Clube Patrocinador', price: 10000 }
};

exports.getPlans = async (req, res) => {
  try {
    res.json(PLANS);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.subscribe = async (req, res) => {
  try {
    const userId = req.userId;
    const { plan_name, expires_at, payment_id } = req.body;

    if (!PLANS[plan_name]) {
      return res.status(400).json({ error: 'Plano inválido' });
    }
    if (plan_name === 'scout_pro' && req.user?.user_type !== 'scout') {
      return res.status(403).json({ error: 'O plano Olheiro é exclusivo para contas de olheiro.' });
    }
    if (['elite_club', 'club_sponsor'].includes(plan_name) && req.user?.user_type !== 'club') {
      return res.status(403).json({ error: 'Os planos de clube são exclusivos para contas de clube.' });
    }

    // Nunca ativar uma assinatura com dados enviados pelo navegador.
    // A liberação ocorre somente após confirmação do provedor ou aprovação administrativa.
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

    res.status(202).json({
      message: 'Assinatura registrada como pendente. O acesso só será liberado após a confirmação do pagamento.',
      subscription
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.getMySubscription = async (req, res) => {
  try {
    const userId = req.userId;
    const subscription = await Subscription.findByUserId(userId);

    if (!subscription) {
      return res.status(404).json({ error: 'Nenhuma assinatura encontrada' });
    }

    const isActive = await Subscription.isActive(userId);

    res.json({
      ...subscription,
      is_active: isActive,
      plan_details: PLANS[subscription.plan_name]
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.checkAccess = async (req, res) => {
  try {
    const userId = req.userId;
    const hasAccess = await Subscription.isActive(userId);
    res.json({ has_access: hasAccess });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.getClubDashboard = async (req, res) => {
  try {
    const userId = req.userId;
    const tenantId = req.user?.club_tenant_id ?? null;
    let hasAccess = false;
    if (tenantId) {
      const tenant = await require('../config/database').query(
        "SELECT id FROM club_tenants WHERE id = $1 AND owner_user_id = $2 AND status = 'active' LIMIT 1",
        [tenantId, userId]
      );
      hasAccess = Boolean(tenant.rows[0]);
    } else {
      hasAccess = await Subscription.isActive(userId);
    }

    if (!hasAccess) {
      return res.status(403).json({ error: 'Assinatura necessária ou ambiente exclusivo ainda não ativado.' });
    }
    const recentAthletes = await Athlete.search({}, tenantId);
    const featuredVideos = (await require('../models/video.model').getFeatured(4, false, tenantId)).map(({ video_url, ...video }) => ({ ...video, video_url: null })); // respeita o ambiente do clube e não expõe a URL de mídia

    res.json({
      recent_athletes: recentAthletes.slice(0, 6),
      featured_videos: featuredVideos,
      stats: {
        total_athletes: recentAthletes.length,
        total_videos: featuredVideos.length
      }
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
