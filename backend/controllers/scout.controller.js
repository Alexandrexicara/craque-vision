const Athlete = require('../models/athlete.model');
const Favorite = require('../models/favorite.model');
const Video = require('../models/video.model');
const Subscription = require('../models/subscription.model');
const pool = require('../config/database');

async function hasScoutAccess(req) {
  if (req.adminAccessOverride) return true;
  if (req.user?.user_type === 'club' && req.user.club_tenant_id) {
    const tenant = await pool.query(
      "SELECT id FROM club_tenants WHERE id = $1 AND owner_user_id = $2 AND status = 'active' LIMIT 1",
      [req.user.club_tenant_id, req.userId]
    );
    return Boolean(tenant.rows[0]);
  }
  return Subscription.isActive(req.userId);
}

exports.searchAthletes = async (req, res) => {
  try {
    if (req.adminAccessOverride && req.adminAccessRole === 'exclusive_club' && !req.user?.club_tenant_id) return res.json([]);
    const userId = req.userId;
    const hasActiveSubscription = await hasScoutAccess(req);

    if (!hasActiveSubscription) {
      return res.status(403).json({ error: 'Assinatura necessária para acessar esta funcionalidade' });
    }

    const filters = req.query;
    const athletes = await Athlete.search(filters, req.user?.club_tenant_id || null);
    res.json(athletes);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.getAthleteDetails = async (req, res) => {
  try {
    if (req.adminAccessOverride && req.adminAccessRole === 'exclusive_club' && !req.user?.club_tenant_id) return res.status(404).json({ error: 'Atleta não encontrado.' });
    const userId = req.userId;
    const hasActiveSubscription = await hasScoutAccess(req);

    if (!hasActiveSubscription) {
      return res.status(403).json({ error: 'Assinatura necessária para acessar esta funcionalidade' });
    }

    const { id } = req.params;
    const athlete = await Athlete.findById(id, req.user?.club_tenant_id || null);

    if (!athlete) {
      return res.status(404).json({ error: 'Atleta não encontrado' });
    }

    let videos = await Video.findByAthleteId(id, false, req.user?.club_tenant_id || null);
    videos = videos.map(({ video_url, ...video }) => ({ ...video, video_url: null }));

    res.json({
      ...athlete,
      videos
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.addFavorite = async (req, res) => {
  try {
    if (req.adminAccessOverride && req.adminAccessRole === 'exclusive_club' && !req.user?.club_tenant_id) return res.status(404).json({ error: 'Crie primeiro o ambiente personalizado.' });
    const userId = req.userId;
    const { athlete_id } = req.body;

    const hasActiveSubscription = await hasScoutAccess(req);
    if (!hasActiveSubscription) {
      return res.status(403).json({ error: 'Assinatura necessária para favoritar atletas' });
    }

    const athlete = await Athlete.findById(athlete_id, req.user?.club_tenant_id || null);
    if (!athlete) return res.status(404).json({ error: 'Atleta não encontrado neste ambiente.' });

    const existing = await Favorite.findByUserAndAthlete(userId, athlete_id, req.user?.club_tenant_id || null);
    if (existing) {
      return res.status(400).json({ error: 'Atleta já está nos favoritos' });
    }

    const favorite = await Favorite.create({ user_id: userId, athlete_id });
    res.status(201).json({
      message: 'Atleta adicionado aos favoritos',
      favorite
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.getFavorites = async (req, res) => {
  try {
    if (req.adminAccessOverride && req.adminAccessRole === 'exclusive_club' && !req.user?.club_tenant_id) return res.json([]);
    const userId = req.userId;
    const favorites = await Favorite.findByUserId(userId, req.user?.club_tenant_id || null);
    res.json(favorites);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.removeFavorite = async (req, res) => {
  try {
    if (req.adminAccessOverride && req.adminAccessRole === 'exclusive_club' && !req.user?.club_tenant_id) return res.status(404).json({ error: 'Crie primeiro o ambiente personalizado.' });
    const userId = req.userId;
    const { athleteId } = req.params;

    const hasActiveSubscription = await hasScoutAccess(req);
    if (!hasActiveSubscription) return res.status(403).json({ error: 'Acesso indisponível para este ambiente.' });
    await Favorite.delete(userId, athleteId, req.user?.club_tenant_id || null);
    res.json({ message: 'Atleta removido dos favoritos' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
