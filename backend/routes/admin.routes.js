const express = require('express');
const router = express.Router();
const adminController = require('../controllers/admin.controller');
const passwordResetController = require('../controllers/password-reset.controller');
const adminAccessSessionController = require('../controllers/admin-test-session.controller');
const { authenticate, authorize } = require('../middleware/auth.middleware');

router.post('/access-session', authenticate, authorize('admin'), adminAccessSessionController.create);
router.get('/stats', authenticate, authorize('admin'), adminController.getDashboardStats);
router.get('/users', authenticate, authorize('admin'), adminController.getAllUsers);
router.get('/exclusive-club-tenants', authenticate, authorize('admin'), adminController.getExclusiveClubTenants);
router.post('/users/:userId/password-reset', authenticate, authorize('admin'), passwordResetController.adminGenerateReset);
router.get('/videos', authenticate, authorize('admin'), adminController.getAllVideos);
router.get('/subscriptions', authenticate, authorize('admin'), adminController.getAllSubscriptions);
router.put('/videos/:id/approve', authenticate, authorize('admin'), adminController.approveVideo);
router.put('/videos/:id/reject', authenticate, authorize('admin'), adminController.rejectVideo);
router.delete('/users/:id', authenticate, authorize('admin'), adminController.deleteUser);

module.exports = router;
