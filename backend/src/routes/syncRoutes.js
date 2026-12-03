const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const {
    getMigrationStatus,
    migrateSnapshot,
    getSnapshot,
    uploadEvent,
    getEvents
} = require('../controllers/syncController');

const router = express.Router();

router.use(protect);
router.get('/status', getMigrationStatus);
router.get('/state', getSnapshot);
router.post('/migration', migrateSnapshot);
router.post('/events', uploadEvent);
router.get('/events', getEvents);

module.exports = router;
