const express = require('express');
const router = express.Router();
const controller = require('../controllers/club-tenant.controller');
const { authenticate, authorize } = require('../middleware/auth.middleware');

router.get('/slug-available/:slug', controller.checkSlug);
router.get('/public/:slug', controller.getPublic);
router.get('/me', authenticate, authorize('club'), controller.getMine);
router.post('/me', authenticate, authorize('club'), controller.createMine);
router.patch('/me/branding', authenticate, authorize('club'), controller.updateBranding);
router.post('/join/:slug', authenticate, authorize('athlete'), controller.join);

module.exports = router;
