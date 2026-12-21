const express = require('express');
const router = express.Router();
const controller = require('../controllers/club-tenant.controller');
const billingController = require('../controllers/exclusive-platform-payment.controller');
const { authenticate, authorize } = require('../middleware/auth.middleware');
const multer = require('multer');
const cloudinary = require('../config/cloudinary');
const stream = require('stream');

const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (/^image\/(jpeg|png|webp)$/.test(file.mimetype)) return cb(null, true);
    cb(new Error('Envie uma imagem JPG, PNG ou WebP.'));
  }
});

function uploadClubImage(buffer, folder) {
  return new Promise((resolve, reject) => {
    const upload = cloudinary.uploader.upload_stream(
      { folder, resource_type: 'image' },
      (error, result) => error ? reject(error) : resolve(result.secure_url)
    );
    const input = new stream.PassThrough();
    input.end(buffer);
    input.pipe(upload);
  });
}

router.get('/payments/sumup/webhook', billingController.sumupWebhook);
router.post('/payments/sumup/webhook', billingController.sumupWebhook);
router.get('/payments/mercadopago/webhook', billingController.mercadoPagoWebhook);
router.post('/payments/mercadopago/webhook', billingController.mercadoPagoWebhook);
router.get('/slug-available/:slug', controller.checkSlug);
router.get('/public/:slug', controller.getPublic);
router.get('/me', authenticate, authorize('club'), controller.getMine);
router.get('/me/billing-status', authenticate, authorize('club'), billingController.billingStatus);
router.post('/me/setup-checkout', authenticate, authorize('club'), billingController.createSetupCheckout);
router.post('/me/maintenance-subscription', authenticate, authorize('club'), billingController.createMaintenanceSubscription);
router.post('/me', authenticate, authorize('club'), controller.createMine);
router.patch('/me/branding', authenticate, authorize('club'), controller.updateBranding);
router.post('/me/assets/:kind', authenticate, authorize('club'), (req, res) => {
  imageUpload.single('image')(req, res, async (error) => {
    if (error) return res.status(400).json({ error: error.code === 'LIMIT_FILE_SIZE' ? 'Imagem acima de 5 MB.' : error.message });
    if (!req.file) return res.status(400).json({ error: 'Selecione uma imagem.' });
    const fields = { logo: 'logo_url', cover: 'cover_url', sponsor: 'sponsor_image_url' };
    const field = fields[req.params.kind];
    if (!field) return res.status(400).json({ error: 'Tipo de imagem inválido.' });
    try {
      const tenant = await require('../config/database').query(
        'SELECT id FROM club_tenants WHERE owner_user_id = $1 LIMIT 1', [req.userId]
      );
      if (!tenant.rows[0]) return res.status(404).json({ error: 'Crie primeiro a configuração do clube.' });
      const url = await uploadClubImage(req.file.buffer, 'craque-vision/club-tenants/' + tenant.rows[0].id);
      const updated = await require('../config/database').query(
        'UPDATE club_tenants SET ' + field + ' = $1 WHERE id = $2 RETURNING id, name, slug, status, logo_url, cover_url, sponsor_image_url, sponsor_url',
        [url, tenant.rows[0].id]
      );
      return res.json({ message: 'Imagem enviada e salva.', tenant: updated.rows[0] });
    } catch (uploadError) {
      console.error('Club branding upload:', uploadError);
      return res.status(500).json({ error: 'Não foi possível enviar a imagem.' });
    }
  });
});

module.exports = router;
