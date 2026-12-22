const Video = require('../models/video.model');
const Athlete = require('../models/athlete.model');
const Like = require('../models/like.model');
const Subscription = require('../models/subscription.model');
const jwt = require('jsonwebtoken');
const { generateTemporaryVideoUrl, createAuthenticatedVideoDeliveryUrl } = require('../utils/temporary-video-url');

exports.getUploadQuota = async (req, res) => {
  try {
    const athlete = await Athlete.findByUserId(req.userId);
    if (!athlete) return res.status(404).json({ error: 'Perfil de atleta não encontrado.' });
    const pool = require('../config/database');
    if (athlete.club_tenant_id) {
      const tenant = await pool.query("SELECT id FROM club_tenants WHERE id = $1 AND status = 'active' LIMIT 1", [athlete.club_tenant_id]);
      if (!tenant.rows[0]) return res.status(403).json({ error: 'A plataforma exclusiva do clube não está ativa. Fale com o clube.' });
      return res.json({ total: 0, free_remaining: null, payment_required: false, unlimited: true, price: 0 });
    }
    const result = await pool.query("SELECT COUNT(*)::int AS total FROM videos WHERE athlete_id = $1 AND COALESCE(visibility, 'public') = 'public' AND COALESCE(is_sponsored_submission, FALSE) = FALSE", [athlete.id]);
    const total = result.rows[0].total;
    res.json({ total, free_remaining: Math.max(0, 50 - total), payment_required: total >= 50, unlimited: false, price: 10 });
  } catch (error) { res.status(500).json({ error: error.message }); }
};

exports.uploadVideo = async (req, res) => {
  try {
    const userId = req.userId;
    const athlete = await Athlete.findByUserId(userId);

    if (!athlete) {
      return res.status(404).json({ error: 'Perfil de atleta não encontrado' });
    }

    const { video_upload_token, thumbnail, title, type, description, payment_proof, preferred_club_id, athlete_note } = req.body;
    if (athlete.club_tenant_id && preferred_club_id) {
      return res.status(400).json({ error: 'Atletas de um ambiente exclusivo não podem encaminhar vídeos para clubes de outra base.' });
    }
    if (preferred_club_id) {
      const clubCheck = await require('../config/database').query("SELECT id FROM users WHERE id = $1 AND user_type = 'club'", [preferred_club_id]);
      if (!clubCheck.rows[0]) return res.status(400).json({ error: 'Clube de preferência inválido.' });
    }
    const pool = require('../config/database');
    const unlimitedFree = Boolean(athlete.club_tenant_id);
    if (unlimitedFree) {
      const tenant = await pool.query("SELECT id FROM club_tenants WHERE id = $1 AND status = 'active' LIMIT 1", [athlete.club_tenant_id]);
      if (!tenant.rows[0]) return res.status(403).json({ error: 'A plataforma exclusiva do clube não está ativa. Fale com o clube.' });
    }
    const quota = unlimitedFree ? null : await pool.query("SELECT COUNT(*)::int AS total FROM videos WHERE athlete_id = $1 AND COALESCE(visibility, 'public') = 'public' AND COALESCE(is_sponsored_submission, FALSE) = FALSE", [athlete.id]);
    const freeRemaining = unlimitedFree ? null : Math.max(0, 50 - quota.rows[0].total);
    if (!unlimitedFree && freeRemaining === 0 && !payment_proof) {
      return res.status(400).json({ error: 'Sua cota de 50 vídeos gratuitos terminou. Anexe o comprovante PIX de R$10,00.' });
    }

    if (!video_upload_token) return res.status(400).json({ error: 'Token temporário do upload não informado. Envie o vídeo novamente.' });
    let uploadedAsset;
    try {
      uploadedAsset = jwt.verify(video_upload_token, process.env.JWT_SECRET);
    } catch {
      return res.status(400).json({ error: 'O token do upload expirou. Envie o vídeo novamente.' });
    }
    if (Number(uploadedAsset.userId) !== Number(userId)) {
      return res.status(403).json({ error: 'Este upload pertence a outra conta.' });
    }
    if (!uploadedAsset.jti) return res.status(400).json({ error: 'Token de upload inválido. Envie o vídeo novamente.' });
    const claimedUpload = await pool.query(
      `UPDATE video_upload_tokens
       SET consumed_at = NOW()
       WHERE jti = $1 AND user_id = $2 AND expires_at > NOW() AND consumed_at IS NULL
       RETURNING public_id, format, version`,
      [uploadedAsset.jti, userId]
    );
    if (!claimedUpload.rows[0]) {
      return res.status(409).json({ error: 'Este upload já foi utilizado ou expirou. Envie o vídeo novamente.' });
    }
    const video_url = createAuthenticatedVideoDeliveryUrl(claimedUpload.rows[0]);

    const video = await Video.create({
      athlete_id: athlete.id,
      video_url,
      thumbnail,
      title,
      type,
      description,
      payment_proof,
      preferred_club_id: preferred_club_id || null,
      athlete_note: athlete_note || null,
      club_tenant_id: athlete.club_tenant_id || null
    });

    const { video_url: storedVideoUrl, ...safeVideo } = video;
    res.status(201).json({
      message: unlimitedFree ? 'Vídeo enviado gratuitamente para a plataforma exclusiva do clube, sem limite de quantidade.' : (freeRemaining > 0 ? 'Vídeo gratuito enviado dentro da cota de 50.' : 'Vídeo enviado com sucesso! Aguardando confirmação do pagamento pelo admin.'),
      video: { ...safeVideo, video_url: null },
      free_remaining: unlimitedFree ? null : Math.max(0, freeRemaining - 1),
      unlimited: unlimitedFree
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.getMyVideos = async (req, res) => {
  try {
    const userId = req.userId;
    const athlete = await Athlete.findByUserId(userId);

    if (!athlete) {
      return res.status(404).json({ error: 'Perfil de atleta não encontrado' });
    }

    const videos = await Video.findByAthleteIdAll(athlete.id);
    // O atleta acompanha o status do envio, mas não recebe acesso ao arquivo enquanto ele estiver reservado ao clube.
    res.json(videos.map(({ video_url, ...video }) => ({ ...video, video_url: null })));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.getAthleteVideos = async (req, res) => {
  try {
    const { athleteId } = req.params;
    const user = req.user;
    if (req.adminAccessOverride && req.adminAccessRole === 'exclusive_club' && !user?.club_tenant_id) return res.json([]);
    if (user.user_type === 'athlete' && user.club_tenant_id) {
      const own = await Athlete.findByUserId(user.id);
      if (!own || Number(own.id) !== Number(athleteId)) return res.status(404).json({ error: 'Atleta não encontrado.' });
    }

    // 24h se aplica a TODO olheiro (normal e Elite)
    // Clubes, atletas e admin veem imediatamente
    let apply24h = (user.user_type === 'scout');

    const videos = await Video.findByAthleteId(athleteId, apply24h, user.club_tenant_id || null);
    res.json(videos.map(({ video_url, ...video }) => ({ ...video, video_url: null })));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.getVideoById = async (req, res) => {
  try {
    const { id } = req.params;
    if (req.adminAccessOverride && req.adminAccessRole === 'exclusive_club' && !req.user?.club_tenant_id) return res.status(404).json({ error: 'Vídeo não encontrado.' });
    const video = await Video.findById(id, req.user?.club_tenant_id || null);

    if (!video || (req.user?.user_type === 'athlete' && req.user.club_tenant_id && Number(video.user_id) !== Number(req.userId))) {
      return res.status(404).json({ error: 'Vídeo não encontrado.' });
    }

    // Vídeos patrocinados permanecem privados até o clube destinatário publicar.
    if (video.visibility === 'sponsor_private' &&
        req.user?.user_type !== 'admin' &&
        Number(video.sponsor_club_user_id) !== Number(req.userId)) {
      return res.status(403).json({ error: 'Este vídeo é privado e pertence à caixa de entrada de outro clube.' });
    }

    const likesCount = await Like.countByVideoId(id);

    const { video_url, ...safeVideo } = video;
    res.json({ ...safeVideo, video_url: null, likes_count: likesCount });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.getFeaturedVideos = async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 6;
    const user = req.user;
    if (req.adminAccessOverride && req.adminAccessRole === 'exclusive_club' && !user?.club_tenant_id) return res.json([]);
    // 24h se aplica a TODO olheiro (normal e Elite)
    // Clubes, atletas e admin veem imediatamente
    let apply24h = user ? (user.user_type === 'scout') : false;

    if (user?.user_type === 'athlete' && user.club_tenant_id) {
      const athlete = await Athlete.findByUserId(user.id);
      const ownVideos = athlete ? await Video.findByAthleteId(athlete.id, false, user.club_tenant_id) : [];
      return res.json(ownVideos.slice(0, limit).map(({ video_url, ...video }) => ({ ...video, video_url: null })));
    }
    const videos = await Video.getFeatured(limit, apply24h, user?.club_tenant_id || null);
    res.json(videos.map(({ video_url, ...video }) => ({ ...video, video_url: null })));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// Endpoint público para a Home — retorna metadados para todos,
// mas só inclui video_url para usuários autenticados e com pagamento
exports.getPublicFeaturedVideos = async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 6;
    const user = req.user || null;

    let apply24h = false;
    let canWatch = false;

    if (user) {
      if (req.adminAccessOverride) {
        if (req.adminAccessRole === 'exclusive_club' && !user.club_tenant_id) return res.json({ videos: [], canWatch: false });
        canWatch = true;
        apply24h = req.adminAccessRole === 'scout';
      } else
      // Admin, atleta com vídeo, scout/club com assinatura ativa
      if (user.user_type === 'admin') {
        canWatch = true;
      } else if (user.user_type === 'athlete') {
        const athlete = await Athlete.findByUserId(user.id);
        if (athlete) {
          const videos = await Video.findByAthleteIdAll(athlete.id);
          canWatch = videos.length > 0;
        }
      } else if (user.user_type === 'scout' || user.user_type === 'club') {
        if (user.user_type === 'club' && user.club_tenant_id) {
          const tenant = await require('../config/database').query(
            "SELECT id FROM club_tenants WHERE id = $1 AND owner_user_id = $2 AND status = 'active' LIMIT 1",
            [user.club_tenant_id, user.id]
          );
          canWatch = Boolean(tenant.rows[0]);
        } else {
          canWatch = await Subscription.isActive(user.id);
        }
        apply24h = (user.user_type === 'scout');
        if (user.user_type === 'club' && user.club_tenant_id && !canWatch) {
          return res.json({ videos: [], canWatch: false });
        }
      }
    }

    const videos = user?.user_type === 'athlete' && user.club_tenant_id
      ? await (async () => {
          const athlete = await Athlete.findByUserId(user.id);
          return athlete ? Video.findByAthleteId(athlete.id, false, user.club_tenant_id) : [];
        })()
      : await Video.getFeatured(limit, apply24h, user?.club_tenant_id || null);

    // Remove video_url para quem não pode assistir
    const safeVideos = videos.map(({ video_url, ...rest }) => ({
      ...rest,
      video_url: null,
      locked: !canWatch
    }));

    res.json({ videos: safeVideos, canWatch });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.getPlaybackUrl = async (req, res) => {
  try {
    const { id } = req.params;
    const user = req.user;
    let video;
    if (user?.user_type === 'admin') {
      const result = await require('../config/database').query(
        'SELECT v.*, a.user_id, u.name AS athlete_name FROM videos v JOIN athletes a ON a.id = v.athlete_id JOIN users u ON u.id = a.user_id WHERE v.id = $1 LIMIT 1',
        [id]
      );
      video = result.rows[0];
    } else {
      video = await Video.findById(id, user?.club_tenant_id || null);
    }
    if (!video) return res.status(404).json({ error: 'Vídeo não encontrado.' });
    const visibility = video.visibility || 'public';

    if (req.adminAccessOverride) {
      const roleTenantId = user?.club_tenant_id || null;
      const tenantRequired = req.adminAccessRole !== 'exclusive_club' || Boolean(roleTenantId);
      const tenantMatches = tenantRequired && Number(video.club_tenant_id || 0) === Number(roleTenantId || 0);
      const scoutDelayPassed = req.adminAccessRole !== 'scout' ||
        new Date(video.created_at).getTime() <= Date.now() - 24 * 60 * 60 * 1000;
      const accessAllowed = visibility === 'public' && video.status === 'approved' && tenantMatches && scoutDelayPassed;
      if (!accessAllowed) return res.status(403).json({ error: 'Este vídeo não está disponível para este perfil ou ainda não passou pelo prazo de acesso do olheiro.' });
      const playbackUrl = await generateTemporaryVideoUrl(video.video_url);
      res.set('Cache-Control', 'no-store, private');
      return res.json({ playback_url: playbackUrl, expires_in: 3600, admin_access_override: true });
    }

    let allowed = user?.user_type === 'admin';
    const isOwnerAthlete = user?.user_type === 'athlete' && Number(video.user_id) === Number(req.userId);

    if (!allowed && visibility === 'sponsor_private') {
      allowed = user?.user_type === 'club' &&
        Number(video.sponsor_club_user_id) === Number(req.userId);
      if (allowed) {
        const sponsorPlan = await require('../config/database').query(
          `SELECT id FROM subscriptions
           WHERE user_id = $1 AND plan_name = 'club_sponsor'
             AND status = 'active' AND payment_status = 'approved'
             AND expires_at > NOW()
           ORDER BY created_at DESC LIMIT 1`,
          [req.userId]
        );
        allowed = Boolean(sponsorPlan.rows[0]);
      }
    } else if (!allowed && isOwnerAthlete) {
      allowed = true;
    } else if (!allowed && user?.user_type === 'athlete' && !user.club_tenant_id && visibility === 'public' && video.status === 'approved' && !video.club_tenant_id) {
      const athlete = await Athlete.findByUserId(req.userId);
      if (athlete) {
        const ownVideos = await Video.findByAthleteIdAll(athlete.id);
        allowed = ownVideos.length > 0;
      }
    } else if (!allowed && visibility === 'public' && video.status === 'approved') {
      if (video.club_tenant_id) {
        if (user?.user_type === 'club' && Number(user.club_tenant_id) === Number(video.club_tenant_id)) {
          const tenant = await require('../config/database').query(
            "SELECT id FROM club_tenants WHERE id = $1 AND owner_user_id = $2 AND status = 'active' LIMIT 1",
            [video.club_tenant_id, req.userId]
          );
          allowed = Boolean(tenant.rows[0]);
        }
      } else if ((user?.user_type === 'scout' || user?.user_type === 'club') && !user.club_tenant_id) {
        allowed = await Subscription.isActive(req.userId);
        if (allowed && user.user_type === 'scout' &&
            new Date(video.created_at).getTime() > Date.now() - 24 * 60 * 60 * 1000) {
          allowed = false;
        }
      }
    }

    if (!allowed) return res.status(403).json({ error: 'Você não tem autorização para assistir a este vídeo.' });

    const playbackUrl = await generateTemporaryVideoUrl(video.video_url);
    res.set('Cache-Control', 'no-store, private');
    res.json({ playback_url: playbackUrl, expires_in: 3600 });
  } catch (error) {
    console.error('Erro ao gerar acesso temporário ao vídeo:', error);
    res.status(422).json({ error: error.message || 'Não foi possível liberar o vídeo.' });
  }
};

exports.deleteVideo = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.userId;
    const athlete = await Athlete.findByUserId(userId);

    const video = await Video.findById(id, req.user?.club_tenant_id || null);
    if (!video) {
      return res.status(404).json({ error: 'Vídeo não encontrado' });
    }

    if (video.user_id !== userId) {
      return res.status(403).json({ error: 'Acesso negado' });
    }

    await Video.delete(id);
    res.json({ message: 'Vídeo excluído com sucesso' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
