const Subscription = require('./models/subscription.model');
const Carousel = require('./models/carousel.model');
const independentSponsorController = require('./controllers/independent-sponsor.controller');

// Executa a cada hora: bloqueia assinaturas expiradas
async function checkExpiredSubscriptions() {
  try {
    const blocked = await Subscription.blockExpired();
    for (const subscription of blocked) {
      if (subscription.plan_name === 'club_sponsor' && subscription.sponsor_carousel_id) {
        await Carousel.update(subscription.sponsor_carousel_id, { is_active: false });
      }
    }
    if (blocked.length > 0) {
      console.log(`🔒 ${blocked.length} assinatura(s) bloqueada(s) por expiração:`);
      blocked.forEach(s => console.log(`   - Sub #${s.id} (user ${s.user_id}) expirou em ${new Date(s.expires_at).toLocaleDateString('pt-BR')}`));
    }
  } catch (error) { console.error('❌ Erro no scheduler de expiração:', error.message); }
}

async function checkExclusivePlatformMaintenance() {
  try {
    const pool = require('./config/database');
    const result = await pool.query(`UPDATE club_tenants SET status='suspended', suspended_at=COALESCE(suspended_at,NOW())
      WHERE status='active' AND (mp_status IN ('cancelled','paused')
        OR (mp_status='authorized' AND mp_next_payment_date IS NOT NULL AND mp_next_payment_date < NOW()-INTERVAL '3 days')
        OR (mp_overdue_since IS NOT NULL AND mp_overdue_since < NOW()-INTERVAL '3 days')) RETURNING id,slug`);
    if (result.rowCount) console.log(`🔒 ${result.rowCount} plataforma(s) exclusiva(s) suspensa(s) por situação da manutenção mensal.`);
  } catch (error) { console.error('Erro ao verificar manutenção de plataformas exclusivas:', error.message); }
}

async function cleanupExpiredVideoUploadTokens() {
  try {
    const pool = require('./config/database');
    const result = await pool.query(`DELETE FROM video_upload_tokens WHERE expires_at < NOW()-INTERVAL '1 day' OR consumed_at < NOW()-INTERVAL '1 day'`);
    if (result.rowCount) console.log(`🧹 ${result.rowCount} token(s) antigo(s) de upload removido(s).`);
  } catch (error) { console.error('Erro ao limpar tokens antigos de upload:', error.message); }
}

function startScheduler() {
  console.log('⏰ Scheduler de verificação e cobrança recorrente iniciado (a cada 1h)');
  checkExpiredSubscriptions();
  checkExclusivePlatformMaintenance();
  cleanupExpiredVideoUploadTokens();
  independentSponsorController.chargeDueSponsors().catch(e => console.error('Erro na recorrência SumUp de patrocinadores:', e.message));
  setInterval(checkExpiredSubscriptions, 60 * 60 * 1000);
  setInterval(checkExclusivePlatformMaintenance, 60 * 60 * 1000);
  setInterval(cleanupExpiredVideoUploadTokens, 60 * 60 * 1000);
  setInterval(() => independentSponsorController.chargeDueSponsors().catch(e => console.error('Erro na recorrência SumUp de patrocinadores:', e.message)), 60 * 60 * 1000);
}
module.exports = { startScheduler, checkExpiredSubscriptions, checkExclusivePlatformMaintenance, cleanupExpiredVideoUploadTokens };
