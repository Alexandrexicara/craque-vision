const Like = require('../models/like.model');
const Subscription = require('../models/subscription.model');
const Video = require('../models/video.model');
const pool = require('../config/database');

async function hasLikeAccess(req) {
  if (req.user?.user_type === 'club' && req.user.club_tenant_id) {
    const tenant = await pool.query(
      "SELECT id FROM club_tenants WHERE id = $1 AND owner_user_id = $2 AND status = 'active' LIMIT 1",
      [req.user.club_tenant_id, req.userId]
    );
    return Boolean(tenant.rows[0]);
  }
  return Subscription.isActive(req.userId);
}

const tenantId = (req) => req.user?.club_tenant_id || null;
async function findAccessibleVideo(req, id) {
  const video = await Video.findById(id, tenantId(req));
  if (!video) return null;

  const isOwnerAthlete = req.user?.user_type === 'athlete' &&
    Number(video.user_id) === Number(req.userId);
  if (req.user?.user_type === 'athlete' && req.user.club_tenant_id && !isOwnerAthlete) return null;

  const visibility = video.visibility || 'public';
  if (visibility === 'sponsor_private') {
    let allowed = req.user?.user_type === 'admin' || isOwnerAthlete;
    if (!allowed && req.user?.user_type === 'club' &&
        Number(video.sponsor_club_user_id) === Number(req.userId)) {
      const sponsorPlan = await pool.query(
        `SELECT id FROM subscriptions
         WHERE user_id = $1 AND plan_name = 'club_sponsor'
           AND status = 'active' AND payment_status = 'approved'
           AND expires_at > NOW()
         ORDER BY created_at DESC LIMIT 1`,
        [req.userId]
      );
      allowed = Boolean(sponsorPlan.rows[0]);
    }
    if (!allowed) return null;
  } else if (visibility !== 'public' || video.status !== 'approved') {
    if (!isOwnerAthlete && req.user?.user_type !== 'admin') return null;
  }

  return video;
}

exports.likeVideo = async (req, res) => {
  try {
    const userId = req.userId;
    const { video_id } = req.body;

    const hasActiveSubscription = await hasLikeAccess(req);
    if (!hasActiveSubscription) {
      return res.status(403).json({ error: 'Assinatura necessária para curtir vídeos' });
    }

    const video = await findAccessibleVideo(req, video_id);
    if (!video) return res.status(404).json({ error: 'Vídeo não encontrado neste ambiente.' });

    const existing = await Like.findByUserAndVideo(userId, video_id);
    if (existing) {
      return res.status(400).json({ error: 'Vídeo já curtido' });
    }

    const like = await Like.create({ user_id: userId, video_id });
    const likesCount = await Like.countByVideoId(video_id);

    res.status(201).json({
      message: 'Vídeo curtido com sucesso',
      like,
      likes_count: likesCount
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.unlikeVideo = async (req, res) => {
  try {
    const userId = req.userId;
    const { videoId } = req.params;
    const video = await findAccessibleVideo(req, videoId);
    if (!video) return res.status(404).json({ error: 'Vídeo não encontrado neste ambiente.' });

    await Like.delete(userId, videoId);
    const likesCount = await Like.countByVideoId(videoId);

    res.json({
      message: 'Curtida removida',
      likes_count: likesCount
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.getVideoLikes = async (req, res) => {
  try {
    const { videoId } = req.params;
    const video = await findAccessibleVideo(req, videoId);
    if (!video) return res.status(404).json({ error: 'Vídeo não encontrado neste ambiente.' });
    const likes = await Like.findByVideoId(videoId);
    const count = await Like.countByVideoId(videoId);

    res.json({
      likes,
      count
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.checkLike = async (req, res) => {
  try {
    const userId = req.userId;
    const { videoId } = req.params;
    const video = await findAccessibleVideo(req, videoId);
    if (!video) return res.status(404).json({ error: 'Vídeo não encontrado neste ambiente.' });

    const like = await Like.findByUserAndVideo(userId, videoId);
    res.json({ has_liked: !!like });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
