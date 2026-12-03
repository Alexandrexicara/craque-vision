const express = require('express');
const router = express.Router();
const { authenticate, authorize } = require('../middleware/auth.middleware');
const sponsor = require('../controllers/sponsorship.controller');

router.post('/videos', authenticate, authorize('athlete'), sponsor.submitSponsoredVideo);
router.get('/inbox', authenticate, authorize('club'), sponsor.getSponsorInbox);
router.patch('/videos/:videoId', authenticate, authorize('club'), sponsor.resolveSponsoredVideo);
router.post('/advertisement', authenticate, authorize('club'), sponsor.createSponsorAd);

module.exports = router;
