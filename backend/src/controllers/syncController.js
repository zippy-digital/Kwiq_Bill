const asyncHandler = require('express-async-handler');
const { randomUUID } = require('crypto');
const { Op } = require('../config/database');
const SyncEvent = require('../models/syncEventModel');
const SyncRecord = require('../models/syncRecordModel');
const User = require('../models/userModel');

const RECORD_TYPES = ['customers', 'products', 'invoices', 'expenses', 'expense_adjustments', 'settings'];
const EVENT_PAGE_SIZE = 500;
const EVENT_RECORD_TYPES = {
    CUSTOMER_CREATED: 'customers', CUSTOMER_UPDATED: 'customers', CUSTOMER_DELETED: 'customers',
    PRODUCT_CREATED: 'products', PRODUCT_UPDATED: 'products', PRODUCT_DELETED: 'products',
    PRODUCT_STOCK_ADJUSTED: 'products', EXPENSE_CREATED: 'expenses', EXPENSE_UPDATED: 'expenses',
    EXPENSE_DELETED: 'expenses', EXPENSE_ADJUSTED: 'expense_adjustments',
    INVOICE_CREATED: 'invoices', INVOICE_UPDATED: 'invoices', INVOICE_DELETED: 'invoices',
    INVOICE_STATUS_UPDATED: 'invoices', SETTINGS_UPDATED: 'settings'
};

const getRecordId = event => {
    if (event.type === 'SETTINGS_UPDATED') return 'settings';
    if (event.type === 'EXPENSE_ADJUSTED') return event.eventId;
    return event.payload.id;
};

function buildEventPageOptions(userId, since, after) {
    const where = { userId, createdAt: { [Op.gte]: since } };
    if (after !== undefined && after !== null && after !== '') {
        const cursor = String(after);
        if (!/^[1-9]\d*$/.test(cursor) || cursor.length > 19 ||
            (cursor.length === 19 && cursor > '9223372036854775807')) {
            throw new Error('Invalid event cursor');
        }
        where.sequence = { [Op.gt]: cursor };
    }
    return { where, order: [['sequence', 'ASC']], limit: EVENT_PAGE_SIZE };
}

function getNextEventCursor(events) {
    return events.length === EVENT_PAGE_SIZE
        ? String(events[events.length - 1].sequence)
        : null;
}

async function applyEventToRecord(userId, event) {
    const type = EVENT_RECORD_TYPES[event.type];
    if (!type) throw new Error(`Unsupported sync event type: ${event.type}`);
    const recordId = getRecordId(event);
    if (recordId === undefined || recordId === null || String(recordId) === '') {
        throw new Error(`Sync event ${event.type} is missing a record ID`);
    }

    const key = { userId, type, recordId: String(recordId) };
    const deleted = event.type.endsWith('_DELETED');
    let record = await SyncRecord.findOne(key);
    if (deleted) {
        if (record) await record.destroy();
        return;
    }

    if (event.type === 'PRODUCT_STOCK_ADJUSTED' || event.type === 'INVOICE_STATUS_UPDATED') {
        if (!record) return;
        const data = { ...record.data };
        if (event.type === 'PRODUCT_STOCK_ADJUSTED') {
            data.stock = event.payload.stock;
            if (event.payload.minStock !== undefined) data.min_stock = event.payload.minStock;
        } else {
            for (const field of ['status', 'is_deleted', 'updated_at']) {
                if (event.payload[field] !== undefined) data[field] = event.payload[field];
            }
        }
        record.data = data;
        await record.save();
        return;
    }

    const data = event.type === 'SETTINGS_UPDATED' ? event.payload.settings : event.payload;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
        throw new Error(`Sync event ${event.type} has an invalid payload`);
    }
    const nextData = event.type.endsWith('_UPDATED') && record
        ? { ...record.data, ...data }
        : data;
    if (record) {
        record.data = nextData;
        await record.save();
    } else {
        await SyncRecord.create({ ...key, data: nextData });
    }
}

const getMigrationStatus = asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id).select('migrationCompletedAt');
    res.json({
        migrated: Boolean(user && user.migrationCompletedAt),
        migratedAt: user?.migrationCompletedAt || null
    });
});

const migrateSnapshot = asyncHandler(async (req, res) => {
    const snapshot = req.body;
    if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) {
        res.status(400);
        throw new Error('Migration snapshot must be an object');
    }

    const counts = {};
    for (const type of RECORD_TYPES) {
        const records = snapshot[type] === undefined ? [] : snapshot[type];
        if (!Array.isArray(records)) {
            res.status(400);
            throw new Error(`Expected ${type} to be an array`);
        }
        counts[type] = 0;
        for (const data of records) {
            if (!data || typeof data !== 'object' || Array.isArray(data)) {
                res.status(400);
                throw new Error(`Invalid record in ${type}`);
            }
            const recordId = type === 'settings' ? 'settings' : data.id;
            if (recordId === undefined || recordId === null || String(recordId) === '') {
                res.status(400);
                throw new Error(`A record in ${type} is missing its id`);
            }
            const [record, created] = await SyncRecord.findOrCreate({
                where: { userId: req.user._id, type, recordId: String(recordId) },
                defaults: { userId: req.user._id, type, recordId: String(recordId), data }
            });
            if (!created) {
                record.data = data;
                await record.save();
            }
            counts[type] += 1;
        }
    }

    const user = await User.findById(req.user._id);
    const migratedAt = user.migrationCompletedAt || new Date();
    if (!user.migrationCompletedAt) {
        user.migrationCompletedAt = migratedAt;
        await user.save();
    }
    await SyncEvent.create({
        userId: req.user._id, eventId: randomUUID(), type: 'SNAPSHOT_IMPORTED', payload: { counts }
    });
    res.json({ success: true, migratedAt, counts });
});

const getSnapshot = asyncHandler(async (req, res) => {
    const [user, records] = await Promise.all([
        User.findById(req.user._id),
        SyncRecord.find({ userId: req.user._id })
    ]);
    const snapshot = Object.fromEntries(RECORD_TYPES.map(type => [type, []]));
    for (const record of records) snapshot[record.type].push(record.data);
    res.json({
        migrated: Boolean(user && user.migrationCompletedAt),
        migratedAt: user?.migrationCompletedAt || null,
        snapshot
    });
});

const uploadEvent = asyncHandler(async (req, res) => {
    const { eventId, type, deviceId, createdAt, payload } = req.body || {};
    if (typeof eventId !== 'string' || typeof type !== 'string' || !EVENT_RECORD_TYPES[type] ||
        !payload || typeof payload !== 'object' || Array.isArray(payload)) {
        res.status(400);
        throw new Error('Invalid sync event');
    }

    if (await SyncEvent.exists({ userId: req.user._id, eventId })) {
        res.json({ success: true, duplicate: true });
        return;
    }

    await applyEventToRecord(req.user._id, { eventId, type, payload });
    let event;
    try {
        event = await SyncEvent.create({
            userId: req.user._id, eventId, type,
            deviceId: typeof deviceId === 'string' ? deviceId : '',
            clientCreatedAt: createdAt ? new Date(createdAt) : null,
            payload
        });
    } catch (error) {
        if (error.name === 'SequelizeUniqueConstraintError') {
            res.json({ success: true, duplicate: true });
            return;
        }
        throw error;
    }
    res.json({ success: true, event });
});

const getEvents = asyncHandler(async (req, res) => {
    const since = req.query.since ? new Date(req.query.since) : new Date(0);
    if (Number.isNaN(since.getTime())) {
        res.status(400);
        throw new Error('Invalid since timestamp');
    }
    let options;
    try {
        options = buildEventPageOptions(req.user._id, since, req.query.after);
    } catch (error) {
        res.status(400);
        throw error;
    }
    const events = await SyncEvent.findAll(options);
    res.json({
        events,
        nextCursor: getNextEventCursor(events)
    });
});

module.exports = {
    getMigrationStatus, migrateSnapshot, getSnapshot, uploadEvent, getEvents,
    buildEventPageOptions, getNextEventCursor
};
