const { Sequelize, DataTypes, Op } = require('sequelize');

const databaseUrl = process.env.DATABASE_URL;
const sequelize = new Sequelize(databaseUrl || 'postgres://localhost:5432/kwiq_bill', {
    dialect: 'postgres',
    logging: false,
    dialectOptions: process.env.DATABASE_SSL === 'true'
        ? { ssl: { require: true, rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== 'false' } }
        : {},
    pool: { max: 10, min: 0, idle: 10000, acquire: 30000 }
});

const common = {
    id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
    createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW }
};

const json = (allowNull = false, defaultValue = {}) => ({
    type: DataTypes.JSONB, allowNull, defaultValue
});
const text = (allowNull = true, defaultValue = null) => ({
    type: DataTypes.TEXT, allowNull, defaultValue
});
const number = (defaultValue = 0) => ({ type: DataTypes.DOUBLE, allowNull: false, defaultValue });
const userId = { type: DataTypes.UUID, allowNull: false };

const User = sequelize.define('User', {
    ...common,
    name: { type: DataTypes.STRING(160), allowNull: false },
    email: { type: DataTypes.STRING(254), allowNull: false, unique: true },
    password: { type: DataTypes.STRING(255), allowNull: false },
    role: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'employee' },
    migrationCompletedAt: { type: DataTypes.DATE, allowNull: true }
}, { tableName: 'users', hooks: {
    beforeValidate(user) { if (user.email) user.email = user.email.trim().toLowerCase(); }
}});

const Customer = sequelize.define('Customer', {
    ...common,
    customerId: text(), firstName: { type: DataTypes.TEXT, allowNull: false },
    lastName: { ...text(), defaultValue: '' }, customerType: { ...text(), defaultValue: 'Individual' },
    gstin: { ...text(), defaultValue: '' }, email: { ...text(), defaultValue: '' },
    phone: { type: DataTypes.TEXT, allowNull: false }, address: json(true, {}),
    source: { ...text(), defaultValue: 'Walk-in' }, tags: json(false, []),
    loyaltyPoints: number(), notes: { ...text(), defaultValue: '' }, totalVisits: number(),
    totalSpent: number(), totalItemsPurchased: number(), due: number(),
    userId, isDeleted: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    deletedAt: { type: DataTypes.DATE, allowNull: true }
}, { tableName: 'customers', getterMethods: {
    fullName() { return `${this.firstName || ''} ${this.lastName || ''}`.trim(); }
}});

const Product = sequelize.define('Product', {
    ...common,
    name: { type: DataTypes.TEXT, allowNull: false }, barcode: text(),
    barcodeType: { ...text(), defaultValue: 'CODE128' }, sku: { type: DataTypes.TEXT, allowNull: false },
    category: { type: DataTypes.TEXT, allowNull: false }, brand: text(),
    price: number(), stock: number(), unit: { ...text(), defaultValue: 'pcs' },
    description: text(), taxRate: number(), costPrice: number(), minStock: number(10),
    expiryDate: { type: DataTypes.DATE, allowNull: true },
    isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    variants: json(false, []), userId,
    isDeleted: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    deletedAt: { type: DataTypes.DATE, allowNull: true }
}, { tableName: 'products' });

const Invoice = sequelize.define('Invoice', {
    ...common,
    invoiceNo: { type: DataTypes.TEXT, allowNull: false },
    customerId: { type: DataTypes.TEXT, allowNull: true },
    customerName: text(), seller: json(true, {}), buyer: json(true, {}),
    date: { type: DataTypes.DATE, allowNull: false },
    items: json(false, []), totals: json(false, {}),
    subtotal: number(), tax: number(), discount: number(), total: number(),
    paymentMethod: { ...text(), defaultValue: 'Cash' }, paymentStatus: text(),
    internalNotes: text(), taxMode: { ...text(), defaultValue: 'NONE' },
    invoiceType: { ...text(), defaultValue: 'classic' },
    status: { type: DataTypes.TEXT, allowNull: false, defaultValue: 'UNPAID' },
    payments: json(false, []), balance: number(), type: { ...text(), defaultValue: 'Retail' },
    isLocked: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    userId, isDeleted: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    deletedAt: { type: DataTypes.DATE, allowNull: true }
}, { tableName: 'invoices' });

const Expense = sequelize.define('Expense', {
    ...common,
    title: { type: DataTypes.TEXT, allowNull: false }, amount: number(),
    date: { type: DataTypes.DATE, allowNull: false }, category: { type: DataTypes.TEXT, allowNull: false },
    description: text(), paymentMethod: { ...text(), defaultValue: 'Cash' }, reference: text(),
    tags: json(false, []), isRecurring: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    frequency: { ...text(), defaultValue: 'one-time' }, nextDueDate: { type: DataTypes.DATE, allowNull: true },
    receiptUrl: text(), userId, isDeleted: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    deletedAt: { type: DataTypes.DATE, allowNull: true }
}, { tableName: 'expenses' });

const Settings = sequelize.define('Settings', {
    ...common, userId: { type: DataTypes.TEXT, allowNull: false, unique: true },
    userEmail: text(), store: json(false, {}), bankDetails: json(false, {}),
    user: json(false, {}), tax: json(false, {}), defaults: json(false, {}),
    invoice: json(false, {}), lastUpdatedBy: text(), lastUpdated: { type: DataTypes.DATE, allowNull: true },
    onboardingCompletedAt: { type: DataTypes.DATE, allowNull: true },
    lastUpdatedAt: { type: DataTypes.DATE, allowNull: true },
    isDeleted: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    deletedAt: { type: DataTypes.DATE, allowNull: true }
}, { tableName: 'companyprofiles' });

const settingsDefaults = {
    store: {
        name: 'My Billing Co.', legalName: '', businessType: 'Proprietorship', contact: '',
        email: '', website: '',
        address: { street: '', area: '', city: '', state: '', pincode: '', country: 'India' },
        footer: 'Thank you for shopping with us!', terms: true, gstin: '', fssai: '', pan: '',
        logo: '', logoUrl: '', signatureUrl: ''
    },
    bankDetails: { accountName: '', accountNumber: '', ifsc: '', bankName: '', branch: '' },
    user: {
        fullName: '', mobile: '', email: '', role: 'Owner',
        consent: { analytics: true, contact: true }
    },
    tax: {
        gstEnabled: true, defaultType: 'Exclusive', gstin: '', taxGroups: [],
        registrationType: 'Regular', state: '', priceMode: 'Exclusive', automaticTax: true, slabs: []
    },
    defaults: { currency: 'INR', timeZone: 'Asia/Kolkata', language: 'en', printLanguage: 'en', hsnCode: '' },
    invoice: {
        template: 'Classic', paperSize: 'A4', showLogo: true, showWatermark: false,
        showStoreAddress: true, showSignature: true, showTaxBreakup: true, showHsn: true,
        showMrp: false, showSavings: true, showCustomerGstin: true, showLoyaltyPoints: false,
        showQrcode: true, showTerms: true, showB2bGstin: true, headerTitle: 'Tax Invoice',
        footerNote: 'Thank you for your business!',
        termsAndConditions: '1. Goods once sold will not be taken back.\n2. Interest @18% pa will be charged if not paid within due date.',
        roundingType: 'Nearest'
    }
};
function mergeDefaults(defaultValue, value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value === undefined ? defaultValue : value;
    const result = { ...defaultValue };
    for (const [key, item] of Object.entries(value)) {
        result[key] = defaultValue[key] && typeof defaultValue[key] === 'object' && !Array.isArray(defaultValue[key])
            ? mergeDefaults(defaultValue[key], item)
            : item;
    }
    return result;
}
const applySettingsDefaults = settings => {
    for (const [key, defaultValue] of Object.entries(settingsDefaults)) {
        settings[key] = mergeDefaults(defaultValue, settings[key]);
    }
};
Settings.addHook('beforeCreate', applySettingsDefaults);
Settings.addHook('beforeUpdate', applySettingsDefaults);
Customer.addHook('beforeCreate', async customer => {
    if (!customer.customerId) {
        const now = new Date();
        const day = now.toISOString().slice(0, 10).replace(/-/g, '');
        const dayStart = new Date(`${now.toISOString().slice(0, 10)}T00:00:00.000Z`);
        const count = await Customer.count({
            where: { createdAt: { [Op.gte]: dayStart } }
        });
        customer.customerId = `CUS-${day}-${String(count + 1).padStart(4, '0')}`;
    }
});

const SyncRecord = sequelize.define('SyncRecord', {
    ...common, userId, type: { type: DataTypes.TEXT, allowNull: false },
    recordId: { type: DataTypes.TEXT, allowNull: false }, data: json()
}, { tableName: 'sync_records', updatedAt: true });

const SyncEvent = sequelize.define('SyncEvent', {
    id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
    sequence: { type: DataTypes.BIGINT, autoIncrement: true, unique: true, allowNull: false },
    userId, eventId: { type: DataTypes.TEXT, allowNull: false }, type: { type: DataTypes.TEXT, allowNull: false },
    deviceId: { ...text(), defaultValue: '' }, clientCreatedAt: { type: DataTypes.DATE, allowNull: true },
    payload: json(), createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW }
}, { tableName: 'sync_events', timestamps: false });

const models = { User, Customer, Product, Invoice, Expense, Settings, SyncRecord, SyncEvent };
for (const model of Object.values(models)) {
    Object.defineProperty(model.prototype, '_id', { get() { return this.id; } });
}

function mapValue(value, key) {
    if (value instanceof RegExp) return { [Op.iLike]: `%${value.source.replace(/%/g, '\\%')}%` };
    if (Array.isArray(value)) return value.map(item => mapValue(item, key));
    if (value && typeof value === 'object' && !(value instanceof Date)) {
        const result = {};
        for (const [operator, operand] of Object.entries(value)) {
            const mapped = { $gte: Op.gte, $lte: Op.lte, $gt: Op.gt, $lt: Op.lt, $in: Op.in, $ne: Op.ne, $regex: Op.iLike }[operator];
            if (operator === '$options') continue;
            if (operator === '$regex') result[Op.iLike] = `%${String(operand).replace(/[%_]/g, '\\$&')}%`;
            else result[mapped || operator] = mapValue(operand, key);
        }
        return result;
    }
    return value;
}

function mapWhere(query = {}) {
    const where = {};
    for (const [key, value] of Object.entries(query)) {
        if (key === '$or' || key === '$and') {
            where[key === '$or' ? Op.or : Op.and] = value.map(mapWhere);
        } else {
            const attr = key === '_id' ? 'id' : key;
            where[attr] = mapValue(value, attr);
        }
    }
    return where;
}

class Query {
    constructor(model, query, single = false) {
        this.model = model; this.query = query || {}; this.single = single;
        this.options = {}; this.exclusions = [];
    }
    sort(sort) { this.options.order = Object.entries(sort).map(([field, direction]) => [field === '_id' ? 'id' : field, direction < 0 ? 'DESC' : 'ASC']); return this; }
    limit(limit) { this.options.limit = Number(limit); return this; }
    skip(offset) { this.options.offset = Number(offset); return this; }
    populate() { return this; }
    lean() { this.options.raw = true; return this; }
    select(fields) {
        const values = fields.split(/\s+/).filter(Boolean);
        if (values.every(field => field.startsWith('-'))) {
            this.exclusions = values.map(field => field.slice(1) === '_id' ? 'id' : field.slice(1));
        } else {
            this.options.attributes = values.map(field => field === '_id' ? 'id' : field);
        }
        return this;
    }
    async execute() {
        const query = { ...this.options, where: mapWhere(this.query) };
        const includesDeleted = this.query.isDeleted === true;
        if (this.model.rawAttributes.isDeleted && !includesDeleted) {
            query.where.isDeleted = query.where.isDeleted || false;
        }
        if (this.exclusions.length) query.attributes = { exclude: this.exclusions };
        const rows = await this.model.findAll(this.single ? { ...query, limit: 1 } : query);
        return this.single ? (rows[0] || null) : rows;
    }
    then(resolve, reject) { return this.execute().then(resolve, reject); }
    catch(reject) { return this.execute().catch(reject); }
    finally(callback) { return this.execute().finally(callback); }
}

for (const model of Object.values(models)) {
    model.find = query => new Query(model, query);
    model.findOne = query => new Query(model, query, true);
    model.findById = id => new Query(model, { _id: id }, true);
    model.countDocuments = async query => {
        const where = mapWhere(query || {});
        if (model.rawAttributes.isDeleted && query?.isDeleted !== true) where.isDeleted = false;
        return model.count({ where });
    };
    model.exists = async query => (await model.countDocuments(query)) > 0;
    model.findOrCreate = async ({ where, defaults }) => {
        let row = await model.findOne(where);
        if (row) return [row, false];
        try {
            return [await model.create(defaults), true];
        } catch (error) {
            if (error.name !== 'SequelizeUniqueConstraintError') throw error;
            row = await model.findOne(where);
            if (row) return [row, false];
            throw error;
        }
    };
    model.deleteOne = async query => {
        const row = await model.findOne(query);
        if (row) await row.destroy();
    };
    model.updateMany = async (query, update) => {
        const where = mapWhere(query || {});
        if (model.rawAttributes.isDeleted && query?.isDeleted !== true) where.isDeleted = false;
        const [modifiedCount] = await model.update(update.$set || update, { where });
        return { modifiedCount };
    };
}

User.prototype.matchPassword = async function (password) {
    return require('bcryptjs').compare(password, this.password);
};
User.addHook('beforeCreate', async user => {
    if (user.password) user.password = await require('bcryptjs').hash(user.password, 10);
});
User.addHook('beforeUpdate', async user => {
    if (user.changed('password')) user.password = await require('bcryptjs').hash(user.password, 10);
});

Settings.findOneAndUpdate = async (query, update, options = {}) => {
    let row = await Settings.findOne(query);
    const values = update.$set || update;
    if (!row && options.upsert) row = await Settings.create({ ...query, ...values });
    else if (row) await row.update(values);
    return row;
};

module.exports = { sequelize, models, Op, mapWhere };
