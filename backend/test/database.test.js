const test = require('node:test');
const assert = require('node:assert/strict');
const { models, mapWhere, Op } = require('../src/config/database');
const { buildEventPageOptions, getNextEventCursor } = require('../src/controllers/syncController');

test('database models use UUID primary keys and PostgreSQL JSON snapshots', () => {
    for (const model of Object.values(models)) {
        assert.equal(model.rawAttributes.id.type.key, 'UUID');
    }
    assert.equal(models.SyncRecord.rawAttributes.recordId.type.key, 'TEXT');
    assert.equal(models.SyncRecord.rawAttributes.data.type.key, 'JSONB');
    assert.equal(models.Invoice.rawAttributes.customerId.type.key, 'TEXT');
    assert.equal(models.SyncEvent.rawAttributes.sequence.type.key, 'BIGINT');
    assert.equal(models.SyncEvent.rawAttributes.sequence.autoIncrement, true);
});

test('sync event pages use monotonic sequence cursors', () => {
    const since = new Date('2026-01-01T00:00:00Z');
    const options = buildEventPageOptions('user-id', since, '42');
    assert.equal(options.where.sequence[Op.gt], '42');
    assert.equal(options.where.createdAt[Op.gte], since);
    assert.deepEqual(options.order, [['sequence', 'ASC']]);
    assert.equal(options.limit, 500);
    assert.equal(getNextEventCursor(Array.from({ length: 500 }, (_, i) => ({ sequence: String(i + 1) }))), '500');
    assert.equal(getNextEventCursor(Array(499).fill({ sequence: '499' })), null);
    assert.throws(() => buildEventPageOptions('user-id', since, 'not-a-sequence'), /Invalid event cursor/);
});

test('controller query filters map to Sequelize operators', () => {
    const where = mapWhere({
        _id: '00000000-0000-4000-8000-000000000001',
        date: { $gte: new Date('2026-01-01T00:00:00Z') },
        status: { $in: ['PAID', 'UNPAID'] },
        $or: [{ customerName: { $regex: 'Alex', $options: 'i' } }]
    });
    assert.equal(where.id, '00000000-0000-4000-8000-000000000001');
    assert.ok(where.date[Op.gte]);
    assert.deepEqual(where.status[Op.in], ['PAID', 'UNPAID']);
    assert.ok(where[Op.or][0].customerName[Op.iLike]);
});

test('model query chains resolve through the PostgreSQL model API', async () => {
    const { Customer } = models;
    const originalFindAll = Customer.findAll;
    let options;
    Customer.findAll = async value => {
        options = value;
        return [];
    };
    try {
        const result = await Customer.findOne({ userId: '00000000-0000-4000-8000-000000000001' })
            .sort({ createdAt: -1 })
            .select('-phone');
        assert.equal(result, null);
        assert.equal(options.limit, 1);
        assert.equal(options.where.isDeleted, false);
        assert.deepEqual(options.order, [['createdAt', 'DESC']]);
        assert.deepEqual(options.attributes.exclude, ['phone']);
    } finally {
        Customer.findAll = originalFindAll;
    }
});
