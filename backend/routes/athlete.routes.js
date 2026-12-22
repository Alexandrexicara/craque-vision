const express = require('express');
const router = express.Router();
const athleteController = require('../controllers/athlete.controller');
const { authenticate, authorize, optionalAuth } = require('../middleware/auth.middleware');

router.post('/profile', authenticate, authorize('athlete'), athleteController.createProfile);
router.get('/profile', authenticate, authorize('athlete'), athleteController.getProfile);
router.put('/profile', authenticate, authorize('athlete'), athleteController.updateProfile);
router.get('/search', optionalAuth, athleteController.searchAthletes);
router.get('/all', optionalAuth, athleteController.getAllAthletes);
router.get('/:id', optionalAuth, athleteController.getAthleteById);

module.exports = router;
