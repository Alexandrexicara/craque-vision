const express = require('express');
const multer = require('multer');
const router = express.Router();
const controller = require('../controllers/independent-sponsor.controller');
const { authenticate, authorize } = require('../middleware/auth.middleware');

const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = ['image/jpeg','image/png','image/webp','image/gif'];
    cb(allowed.includes(file.mimetype) ? null : new Error('Use imagem JPG, PNG, WebP ou GIF.'), allowed.includes(file.mimetype));
  }
});
router.post('/register', controller.register);
router.post('/login', controller.login);
router.get('/me', controller.authenticate, controller.me);
router.post('/checkout', controller.authenticate, controller.createCheckout);
router.get('/checkout/:checkoutId/confirm', controller.authenticate, controller.confirmCheckout);
router.post('/sumup/webhook', controller.sumupWebhook);
router.put('/advertisement', controller.authenticate, (req, res) => {
  imageUpload.single('image')(req, res, err => {
    if (err) return res.status(400).json({ error: err.message });
    return controller.saveAdvertisement(req, res);
  });
});
router.get('/admin', authenticate, authorize('admin'), controller.adminList);
module.exports = router;
