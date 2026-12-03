const express = require('express');
const router = express.Router();
const passwordResetController = require('../controllers/password-reset.controller');

router.post('/forgot', passwordResetController.requestReset);
router.post('/reset', passwordResetController.resetPassword);

module.exports = router;
