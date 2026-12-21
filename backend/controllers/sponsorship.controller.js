const pool = require('../config/database');
const Carousel = require('../models/carousel.model');
const jwt = require('jsonwebtoken');
const { createAuthenticatedVideoDeliveryUrl } = require('../utils/temporary-video-url');

async function hasActiveSponsorPlan(userId) {
  const result = await pool.query(`
    SELECT id FROM subscriptions
    WHERE user_id = $1 AND plan_name = 'club_sponsor'
      AND status = 'active' AND payment_status = 'approved'
      AND expires_at > NOW()
    ORDER BY created_at DESC LIMIT 1
  `, [userId]);
  return Boolean(result.rows[0]);
}

exports.getActiveSponsors = async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT u.id, u.name,
        EXISTS (
          SELECT 1 FROM subscriptions s WHERE s.user_id = u.id
            AND s.plan_name = 'club_sponsor' AND s.status = 'active'
            AND s.payment_status = 'approved' AND s.expires_at > NOW()
        ) AS is_sponsor
      FROM users u WHERE u.user_type = 'club' AND u.club_tenant_id IS NULL
      ORDER BY u.name
    `);
    res.json(result.rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
};

exports.getAdminSponsorInbox = async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT v.id, v.title, v.thumbnail, v.athlete_note, v.created_at,
             v.sponsor_club_user_id, a.sport, u.name AS athlete_name
      FROM videos v JOIN athletes a ON a.id = v.athlete_id JOIN users u ON u.id = a.user_id
      WHERE v.visibility = 'sponsor_private' AND v.sponsor_club_user_id = $1
      ORDER BY v.created_at DESC
    `, [req.params.clubId]);
    res.json(result.rows.map(({ video_url, ...video }) => ({ ...video, video_url: null })));
  } catch (e) { res.status(500).json({ error: e.message }); }
};

exports.submitSponsoredVideo = async (req, res) => {
  try {
    const athlete = await pool.query('SELECT id, club_tenant_id FROM athletes WHERE user_id = $1', [req.userId]);
    if (!athlete.rows[0]) return res.status(404).json({ error: 'Perfil de atleta não encontrado.' });
    if (athlete.rows[0].club_tenant_id) return res.status(403).json({ error: 'Atletas de um ambiente exclusivo não podem enviar vídeos para a caixa de entrada de clubes da rede global.' });
    const { video_upload_token, thumbnail, title, type, description, athlete_note, sponsor_club_user_id } = req.body;
    if (!video_upload_token || !title || !sponsor_club_user_id) return res.status(400).json({ error: 'Vídeo, título e clube patrocinador são obrigatórios.' });
    let uploadedAsset;
    try {
      uploadedAsset = jwt.verify(video_upload_token, process.env.JWT_SECRET);
    } catch {
      return res.status(400).json({ error: 'O token do upload expirou. Envie o vídeo novamente.' });
    }
    if (Number(uploadedAsset.userId) !== Number(req.userId)) {
      return res.status(403).json({ error: 'Este upload pertence a outra conta.' });
    }
    if (!uploadedAsset.jti) return res.status(400).json({ error: 'Token de upload inválido. Envie o vídeo novamente.' });
    const club = await pool.query(`
      SELECT s.user_id FROM subscriptions s
      JOIN users u ON u.id = s.user_id
      WHERE s.user_id = $1 AND u.user_type = 'club'
        AND s.plan_name = 'club_sponsor' AND s.status = 'active'
        AND s.payment_status = 'approved' AND s.expires_at > NOW()
      ORDER BY s.created_at DESC LIMIT 1
    `, [sponsor_club_user_id]);
    if (!club.rows[0]) return res.status(403).json({ error: 'Este clube não possui patrocínio ativo.' });
    const claimedUpload = await pool.query(
      `UPDATE video_upload_tokens
       SET consumed_at = NOW()
       WHERE jti = $1 AND user_id = $2 AND expires_at > NOW() AND consumed_at IS NULL
       RETURNING public_id, format, version`,
      [uploadedAsset.jti, req.userId]
    );
    if (!claimedUpload.rows[0]) {
      return res.status(409).json({ error: 'Este upload já foi utilizado ou expirou. Envie o vídeo novamente.' });
    }
    const video_url = createAuthenticatedVideoDeliveryUrl(claimedUpload.rows[0]);
    const result = await pool.query(`
      INSERT INTO videos (athlete_id, video_url, thumbnail, title, type, description, status,
        visibility, sponsor_club_user_id, athlete_note, is_sponsored_submission)
      VALUES ($1,$2,$3,$4,$5,$6,'pending','sponsor_private',$7,$8,TRUE) RETURNING id, title, status, visibility, created_at
    `, [athlete.rows[0].id, video_url, thumbnail || null, title, type || null, description || null, sponsor_club_user_id, athlete_note || null]);
    res.status(201).json({ message: 'Vídeo enviado em privado ao clube patrocinador.', video: result.rows[0] });
  } catch (e) { res.status(500).json({ error: e.message }); }
};

exports.getSponsorInbox = async (req, res) => {
  try {
    if (req.user?.club_tenant_id) return res.json([]);
    if (!(await hasActiveSponsorPlan(req.userId))) {
      return res.status(403).json({ error: 'É necessário manter o patrocínio ativo para acessar os vídeos recebidos.' });
    }
    const result = await pool.query(`
      SELECT v.id, v.title, v.type, v.description, v.athlete_note, v.thumbnail, v.created_at,
             a.sport, a.position, u.name AS athlete_name
      FROM videos v JOIN athletes a ON a.id = v.athlete_id JOIN users u ON u.id = a.user_id
      WHERE v.sponsor_club_user_id = $1 AND v.visibility = 'sponsor_private'
        AND a.club_tenant_id IS NULL
      ORDER BY v.created_at DESC
    `, [req.userId]);
    res.json(result.rows.map(({ video_url, ...video }) => ({ ...video, video_url: null })));
  } catch (e) { res.status(500).json({ error: e.message }); }
};

exports.resolveSponsoredVideo = async (req, res) => {
  try {
    const { action } = req.body;
    if (!['publish', 'discard'].includes(action)) return res.status(400).json({ error: 'Ação inválida.' });
    if (!(await hasActiveSponsorPlan(req.userId))) {
      return res.status(403).json({ error: 'É necessário manter o patrocínio ativo para gerenciar os vídeos recebidos.' });
    }
    const visibility = action === 'publish' ? 'public' : 'discarded';
    const status = action === 'publish' ? 'approved' : 'rejected';
    const result = await pool.query(`
      UPDATE videos AS v SET visibility = $1, status = $2, updated_at = NOW()
      WHERE v.id = $3 AND v.sponsor_club_user_id = $4 AND v.visibility = 'sponsor_private'
        AND EXISTS (SELECT 1 FROM athletes a WHERE a.id = v.athlete_id AND a.club_tenant_id IS NOT DISTINCT FROM $5)
      RETURNING v.id, v.status, v.visibility
    `, [visibility, status, req.params.videoId, req.userId, req.user?.club_tenant_id || null]);
    if (!result.rows[0]) return res.status(404).json({ error: 'Vídeo privado não encontrado para este clube.' });
    res.json({ message: action === 'publish' ? 'Vídeo publicado para a rede.' : 'Vídeo descartado.', video: result.rows[0] });
  } catch (e) { res.status(500).json({ error: e.message }); }
};

exports.createSponsorAd = async (req, res) => {
  try {
    const { image_url, title, link } = req.body;
    if (!image_url || !link) return res.status(400).json({ error: 'Envie a imagem e o link do clube.' });
    const found = await pool.query(`
      SELECT * FROM subscriptions WHERE user_id = $1 AND plan_name = 'club_sponsor'
      ORDER BY created_at DESC LIMIT 1
    `, [req.userId]);
    const sub = found.rows[0];
    if (!sub) return res.status(403).json({ error: 'Solicite primeiro o plano Clube Patrocinador.' });
    const saved = await pool.query(`
      UPDATE subscriptions SET sponsor_ad_image_url = $1, sponsor_ad_title = $2,
        sponsor_ad_link = $3, updated_at = NOW() WHERE id = $4 RETURNING *
    `, [image_url, title || 'Clube patrocinador', link, sub.id]);
    if (sub.status === 'active' && sub.payment_status === 'approved' && new Date(sub.expires_at) > new Date()) {
      const item = sub.sponsor_carousel_id
        ? await Carousel.update(sub.sponsor_carousel_id, { image_url, title: title || 'Clube patrocinador', link, is_active: true })
        : await Carousel.create({ image_url, title: title || 'Clube patrocinador', link, sort_order: 0 });
      if (!sub.sponsor_carousel_id) await pool.query('UPDATE subscriptions SET sponsor_carousel_id = $1 WHERE id = $2', [item.id, sub.id]);
      return res.status(201).json({ message: 'Patrocínio ativo: banner publicado no carrossel.', item });
    }
    res.status(202).json({ message: 'Banner salvo. Será publicado automaticamente quando o pagamento do patrocínio for aprovado.', subscription: { id: saved.rows[0].id } });
  } catch (e) { res.status(500).json({ error: e.message }); }
};

exports.getPreferredVideos = async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT v.id, v.title, v.type, v.description, v.thumbnail, v.athlete_note,
             v.created_at, a.sport, a.position, u.name AS athlete_name
      FROM videos v JOIN athletes a ON a.id = v.athlete_id JOIN users u ON u.id = a.user_id
      WHERE v.preferred_club_id = $1 AND v.visibility = 'public' AND v.status = 'approved'
        AND a.club_tenant_id IS NOT DISTINCT FROM $2
      ORDER BY v.created_at DESC
    `, [req.userId, req.user?.club_tenant_id || null]);
    res.json(result.rows.map(({ video_url, ...video }) => ({ ...video, video_url: null })));
  } catch (e) { res.status(500).json({ error: e.message }); }
};
