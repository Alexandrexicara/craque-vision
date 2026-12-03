const express = require('express');
const router = express.Router();
const { authenticate, authorize } = require('../middleware/auth.middleware');
const { requireSubscription } = require('../middleware/subscription.middleware');
const sponsor = require('../controllers/sponsorship.controller');

router.get('/clubs', authenticate, sponsor.getActiveSponsors);
router.get('/admin/inbox/:clubId', authenticate, authorize('admin'), sponsor.getAdminSponsorInbox);
router.post('/videos', authenticate, authorize('athlete'), sponsor.submitSponsoredVideo);
router.get('/preferred-videos', authenticate, authorize('club'), requireSubscription, sponsor.getPreferredVideos);
router.get('/inbox', authenticate, authorize('club'), sponsor.getSponsorInbox);
router.patch('/videos/:videoId', authenticate, authorize('club'), sponsor.resolveSponsoredVideo);
router.post('/advertisement', authenticate, authorize('club'), sponsor.createSponsorAd);

module.exports = router;
