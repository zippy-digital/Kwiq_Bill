import { db, clearDatabase } from './database';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { API } from './api';
import { fetchAllTableData } from './database';

const PROCESSED_EVENTS_KEY = 'processed_events_ids';
const PENDING_UPLOAD_QUEUE_KEY = 'pending_upload_queue';
const LAST_SYNCED_KEY = 'last_synced_timestamp';
const DEVICE_ID_KEY = 'device_unique_id';
const MONGO_MIGRATION_KEY = 'mongo_migration_complete';
let queueWorkChain = Promise.resolve();

const serializeQueueWork = work => {
    const result = queueWorkChain.then(work, work);
    queueWorkChain = result.then(() => undefined, () => undefined);
    return result;
};

// Event Types
export const EventTypes = {
    INVOICE_CREATED: 'INVOICE_CREATED',
    PRODUCT_CREATED: 'PRODUCT_CREATED',
    PRODUCT_UPDATED: 'PRODUCT_UPDATED',
    CUSTOMER_CREATED: 'CUSTOMER_CREATED',
    CUSTOMER_UPDATED: 'CUSTOMER_UPDATED',
    CUSTOMER_DELETED: 'CUSTOMER_DELETED',
    EXPENSE_CREATED: 'EXPENSE_CREATED',
    EXPENSE_ADJUSTED: 'EXPENSE_ADJUSTED',
    EXPENSE_UPDATED: 'EXPENSE_UPDATED',
    EXPENSE_DELETED: 'EXPENSE_DELETED',
    INVOICE_DELETED: 'INVOICE_DELETED',
    INVOICE_UPDATED: 'INVOICE_UPDATED',
    INVOICE_STATUS_UPDATED: 'INVOICE_STATUS_UPDATED',
    PRODUCT_DELETED: 'PRODUCT_DELETED',
    PRODUCT_STOCK_ADJUSTED: 'PRODUCT_STOCK_ADJUSTED',
    SETTINGS_UPDATED: 'SETTINGS_UPDATED',
};

const restoreMongoSnapshotToLocal = async (snapshot) => {
    const records = snapshot || {};
    const customers = Array.isArray(records.customers) ? records.customers : [];
    const products = Array.isArray(records.products) ? records.products : [];
    const invoices = Array.isArray(records.invoices) ? records.invoices : [];
    const expenses = Array.isArray(records.expenses) ? records.expenses : [];
    const adjustments = Array.isArray(records.expense_adjustments) ? records.expense_adjustments : [];

    await db.withTransactionAsync(async () => {
        await db.execAsync(`
            DELETE FROM expense_adjustments;
            DELETE FROM invoices;
            DELETE FROM expenses;
            DELETE FROM customers;
            DELETE FROM products;
        `);

        for (const customer of customers) {
            await db.runAsync(
                `INSERT OR REPLACE INTO customers
                 (id, name, phone, email, type, gstin, address, source, tags, loyaltyPoints, notes, created_at, updated_at, amountPaid, whatsappOptIn, smsOptIn, outstanding)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    String(customer.id), customer.name || '', customer.phone || '', customer.email || '',
                    customer.type || customer.customerType || 'Individual', customer.gstin || '',
                    typeof customer.address === 'string' ? customer.address : JSON.stringify(customer.address || {}),
                    customer.source || '', Array.isArray(customer.tags) ? customer.tags.join(',') : (customer.tags || ''),
                    Number(customer.loyaltyPoints || 0), customer.notes || '', customer.created_at || customer.createdAt || null,
                    customer.updated_at || customer.updatedAt || null, Number(customer.amountPaid || 0),
                    customer.whatsappOptIn ? 1 : 0, customer.smsOptIn ? 1 : 0, Number(customer.outstanding || 0)
                ]
            );
        }

        for (const product of products) {
            await db.runAsync(
                `INSERT OR REPLACE INTO products
                 (id, name, sku, category, price, cost_price, stock, min_stock, unit, tax_rate, variants, variant, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    String(product.id), product.name || '', product.sku || '', product.category || '',
                    Number(product.price || 0), Number(product.cost_price || product.costPrice || 0),
                    Number(product.stock || 0), Number(product.min_stock || product.minStock || 0),
                    product.unit || 'pc', Number(product.tax_rate || product.taxRate || 0),
                    typeof product.variants === 'string' ? product.variants : JSON.stringify(product.variants || []),
                    product.variant || '', product.created_at || product.createdAt || null,
                    product.updated_at || product.updatedAt || null
                ]
            );
        }

        for (const invoice of invoices) {
            await db.runAsync(
                `INSERT OR REPLACE INTO invoices
                 (id, customer_id, customer_name, date, type, items, subtotal, tax, discount, total, status, payments, grossTotal, itemDiscount, additionalCharges, roundOff, amountReceived, internalNotes, taxType, weekly_sequence, created_at, updated_at, loyalty_points_redeemed, loyalty_points_earned, loyalty_points_discount, is_deleted)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    String(invoice.id), invoice.customer_id || invoice.customerId || '',
                    invoice.customer_name || invoice.customerName || 'Guest', invoice.date || null,
                    invoice.type || invoice.invoiceType || 'Sales',
                    typeof invoice.items === 'string' ? invoice.items : JSON.stringify(invoice.items || []),
                    Number(invoice.subtotal || 0), Number(invoice.tax || 0), Number(invoice.discount || 0),
                    Number(invoice.total || 0), invoice.status || 'Paid',
                    typeof invoice.payments === 'string' ? invoice.payments : JSON.stringify(invoice.payments || []),
                    Number(invoice.grossTotal || 0), Number(invoice.itemDiscount || 0),
                    Number(invoice.additionalCharges || 0), Number(invoice.roundOff || 0),
                    Number(invoice.amountReceived || 0), invoice.internalNotes || '', invoice.taxType || 'intra',
                    Number(invoice.weekly_sequence || 1), invoice.created_at || invoice.createdAt || null,
                    invoice.updated_at || invoice.updatedAt || null,
                    Number(invoice.loyalty_points_redeemed || 0), Number(invoice.loyalty_points_earned || 0),
                    Number(invoice.loyalty_points_discount || 0), Number(invoice.is_deleted || 0)
                ]
            );
        }

        for (const expense of expenses) {
            await db.runAsync(
                `INSERT OR REPLACE INTO expenses
                 (id, title, amount, category, date, payment_method, receipt_url, tags, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    String(expense.id), expense.title || '', Number(expense.amount || 0),
                    expense.category || '', expense.date || null,
                    expense.payment_method || expense.paymentMethod || 'Cash',
                    expense.receipt_url || expense.receiptUrl || '',
                    typeof expense.tags === 'string' ? expense.tags : JSON.stringify(expense.tags || []),
                    expense.created_at || expense.createdAt || null, expense.updated_at || expense.updatedAt || null
                ]
            );
        }

        for (const adjustment of adjustments) {
            await db.runAsync(
                `INSERT OR REPLACE INTO expense_adjustments (id, expense_id, delta, reason, created_at)
                 VALUES (?, ?, ?, ?, ?)`,
                [
                    adjustment.id || null, adjustment.expense_id || adjustment.expenseId || '',
                    Number(adjustment.delta || 0), adjustment.reason || '', adjustment.created_at || null
                ]
            );
        }
    });

    const settings = Array.isArray(records.settings) ? records.settings[0] : records.settings;
    if (settings && typeof settings === 'object') {
        await AsyncStorage.setItem('app_settings', JSON.stringify(settings));
    }
};

/**
 * Sync Service responsible for Event Sourcing logic.
 */
export const SyncService = {

    /**
     * Get or Create Unique Device ID
     */
    async getDeviceId() {
        let deviceId = await AsyncStorage.getItem(DEVICE_ID_KEY);
        if (!deviceId) {
            deviceId = `mobile-${Crypto.randomUUID().slice(0, 8)}`;
            await AsyncStorage.setItem(DEVICE_ID_KEY, deviceId);
        }
        return deviceId;
    },

    async isMongoMigrationComplete() {
        return (await AsyncStorage.getItem(MONGO_MIGRATION_KEY)) === 'true';
    },

    async initializeForUser(onProgress = () => { }) {
        const statusResponse = await API.get('/sync/status');
        const status = statusResponse.data;
        const locallyMigrated = await this.isMongoMigrationComplete();

        if (status.migrated) {
            if (!locallyMigrated) {
                const stateResponse = await API.get('/sync/state');
                if (!stateResponse.data.migrated) {
                    throw new Error('MongoDB migration status is inconsistent');
                }
                await restoreMongoSnapshotToLocal(stateResponse.data.snapshot);
                await AsyncStorage.setItem(MONGO_MIGRATION_KEY, 'true');
                if (stateResponse.data.migratedAt) {
                    await AsyncStorage.setItem(LAST_SYNCED_KEY, stateResponse.data.migratedAt);
                }
                await this.retryQueue();
            }
            return { restoredFromMongo: true };
        }

        onProgress('Setting up your MongoDB account...', 0.2);
        const snapshot = await fetchAllTableData();
        const migrationResponse = await API.post('/sync/migration', snapshot);
        await AsyncStorage.setItem(MONGO_MIGRATION_KEY, 'true');
        if (migrationResponse.data.migratedAt) {
            await AsyncStorage.setItem(LAST_SYNCED_KEY, migrationResponse.data.migratedAt);
        }

        await this.retryQueue();
        return { initialized: true, counts: migrationResponse.data.counts };
    },

    async uploadCurrentSnapshotToMongo() {
        const snapshot = await fetchAllTableData();
        const response = await API.post('/sync/migration', snapshot);
        return response.data;
    },

    async syncDownFromMongo(onProgress = () => { }) {
        try {
            const processedIdsString = await AsyncStorage.getItem(PROCESSED_EVENTS_KEY);
            const processedIds = processedIdsString ? JSON.parse(processedIdsString) : [];
            const processedSet = new Set(processedIds);
            let since = await AsyncStorage.getItem(LAST_SYNCED_KEY);
            let cursor = null;
            let processedCount = 0;
            let latestTimestamp = since;
            let pausedForPendingUploads = false;

            if (await this.getPendingQueueLength()) {
                return {
                    success: false,
                    processedCount: 0,
                    failures: 1,
                    error: 'Pending uploads must finish before downloading cloud changes'
                };
            }

            onProgress('Fetching MongoDB updates...');
            do {
                const response = await API.get('/sync/events', {
                    params: { since: since || undefined, after: cursor || undefined }
                });
                const { events, nextCursor } = response.data;

                for (const event of events || []) {
                    if (processedSet.has(event.eventId)) continue;
                    if (await this.getPendingQueueLength()) {
                        pausedForPendingUploads = true;
                        break;
                    }

                    if (event.type === 'SNAPSHOT_IMPORTED') {
                        const stateResponse = await API.get('/sync/state');
                        await restoreMongoSnapshotToLocal(stateResponse.data.snapshot);
                    } else {
                        await this.applyEvent(event);
                    }
                    processedIds.push(event.eventId);
                    processedSet.add(event.eventId);
                    processedCount += 1;
                    if (!latestTimestamp || new Date(event.createdAt) > new Date(latestTimestamp)) {
                        latestTimestamp = event.createdAt;
                    }
                }

                await AsyncStorage.setItem(PROCESSED_EVENTS_KEY, JSON.stringify(processedIds));
                if (pausedForPendingUploads) break;
                cursor = nextCursor;
            } while (cursor);

            if (latestTimestamp && latestTimestamp !== since) {
                await AsyncStorage.setItem(LAST_SYNCED_KEY, latestTimestamp);
            }

            onProgress(`MongoDB sync complete. Applied ${processedCount} updates.`);
            return { success: true, processedCount, failures: 0 };
        } catch (error) {
            console.error('[Sync] MongoDB Sync Down Error:', error);
            return { success: false, processedCount: 0, failures: 1, error: error.message };
        }
    },

    /**
     * Create and Dispatch an Event
     */
    async createAndUploadEvent(type, payload) {
        return serializeQueueWork(() => this.dispatchEvent(type, payload));
    },

    async dispatchEvent(type, payload) {
        const eventId = Crypto.randomUUID();
        const timestamp = new Date().toISOString();
        const deviceId = await this.getDeviceId();

        const envelope = {
            eventId,
            type,
            createdAt: timestamp,
            deviceId,
            payload
        };

        const fileName = `event_${timestamp}_${type}_${eventId}.json`;

        console.log(`[Sync] dispatching event: ${fileName}`);

        // 1. Save to local queue first (Optimistic approach / Offline support)
        await this.addToQueue({ fileName, content: envelope });
        if (await this.getPendingQueueLength() > 1) {
            return false;
        }

        if (await this.isMongoMigrationComplete()) {
            try {
                await API.post('/sync/events', envelope);
                await this.removeFromQueue(eventId);
                return true;
            } catch (error) {
                console.warn(`[Sync] MongoDB event upload queued: ${error.message}`);
                return false;
            }
        }

        return false;
    },

    /**
     * "Turn Sync On" - Fetch, Filter, Apply
     */
    async syncDown(onProgress = () => { }) {
        return this.syncDownFromMongo(onProgress);
    },

    /**
     * Resets the local sync state, effectively forcing a full re-sync on next run.
     */
    async resetSyncState() {
        try {
            console.log('[Sync] Wiping local data for full re-sync...');
            if (await this.isMongoMigrationComplete()) {
                const stateResponse = await API.get('/sync/state');
                await restoreMongoSnapshotToLocal(stateResponse.data.snapshot);
                if (stateResponse.data.migratedAt) {
                    await AsyncStorage.setItem(LAST_SYNCED_KEY, stateResponse.data.migratedAt);
                }
            } else {
                await clearDatabase();
            }
            await AsyncStorage.removeItem(PROCESSED_EVENTS_KEY);
            if (!(await this.isMongoMigrationComplete())) {
                await AsyncStorage.removeItem(LAST_SYNCED_KEY);
            }
            console.log('[Sync] Sync State Reset Successfully');
            return true;
        } catch (e) {
            console.error('[Sync] Failed to reset sync state:', e);
            return false;
        }
    },

    /**
     * Apply a single event to the local state/DB
     */
    async applyEvent(event) {
        const { type, payload } = event;

        try {
            if (type === EventTypes.INVOICE_CREATED) {
                // 1. Insert Invoice
                const exists = db.getAllSync(`SELECT id FROM invoices WHERE id = ?`, [payload.id]);
                if (exists.length === 0) {
                    const itemsStr = JSON.stringify(payload.items);
                    const paymentsStr = JSON.stringify(payload.payments || []);

                    // Normalize customer name from payload (handle both camelCase and snake_case)
                    const customerName = payload.customer_name || payload.customerName || 'Guest';
                    const customerId = payload.customer_id || payload.customerId || '';

                    db.runSync(
                        `INSERT INTO invoices (
                            id, customer_id, customer_name, date, type, items, subtotal, tax, discount, total, status, payments, 
                            created_at, updated_at, taxType, grossTotal, itemDiscount, additionalCharges, roundOff, amountReceived, internalNotes,
                            is_deleted
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                        [
                            payload.id,
                            customerId,
                            customerName,
                            payload.date,
                            payload.type,
                            itemsStr,
                            payload.subtotal,
                            payload.tax,
                            payload.discount,
                            payload.total,
                            payload.status,
                            paymentsStr,
                            payload.created_at,
                            payload.updated_at,
                            payload.taxType || 'intra',
                            payload.grossTotal || 0,
                            payload.itemDiscount || 0,
                            payload.additionalCharges || 0,
                            payload.roundOff || 0,
                            payload.amountReceived || 0,
                            payload.internalNotes || '',
                            payload.is_deleted || 0
                        ]
                    );

                    // 2. Deduct Stock
                    if (payload.items && Array.isArray(payload.items)) {
                        for (const item of payload.items) {
                            db.runSync(`UPDATE products SET stock = stock - ? WHERE id = ?`, [item.quantity, item.productId || item.id]);
                        }
                    }

                    // 3. Update Customer Stats (Loyalty & Balance)
                    if (payload.customer_id || payload.customerId) {
                        try {
                            const cid = payload.customer_id || payload.customerId;
                            const received = parseFloat(payload.amountReceived) || 0;
                            const total = parseFloat(payload.total) || 0;
                            const outstandingDelta = Math.max(0, total - received);

                            db.runSync(
                                `UPDATE customers SET 
                                    loyaltyPoints = loyaltyPoints + 1,
                                    amountPaid = amountPaid + ?,
                                    outstanding = outstanding + ?
                                 WHERE id = ?`,
                                [received, outstandingDelta, String(cid)]
                            );
                        } catch (custErr) {
                            console.log('[Sync] Customer update skipped (maybe guest or deleted):', custErr.message);
                        }
                    }
                }

            } else if (type === EventTypes.PRODUCT_CREATED) {
                // Insert Product - Use OR REPLACE to handle duplicates or SKU conflicts
                db.runSync(
                    `INSERT OR REPLACE INTO products (id, name, sku, category, price, cost_price, stock, min_stock, unit, tax_rate, variants, variant, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    [
                        String(payload.id),
                        String(payload.name || ''),
                        String(payload.sku || ''),
                        String(payload.category || ''),
                        Number(payload.price || 0),
                        Number(payload.costPrice || payload.cost_price || 0),
                        Number(payload.stock || 0),
                        Number(payload.minStock || payload.min_stock || 0),
                        String(payload.unit || 'pc'),
                        Number(payload.tax_rate || 0),
                        JSON.stringify(payload.variants || []),
                        String(payload.variant || ''),
                        String(payload.created_at || new Date().toISOString()),
                        String(payload.updated_at || new Date().toISOString())
                    ]
                );

            } else if (type === EventTypes.PRODUCT_UPDATED) {
                // Update Product Details, ignore Stock (Stock is managed by adjustments/invoices)
                db.runSync(
                    `UPDATE products SET name = ?, sku = ?, category = ?, price = ?, cost_price = ?, stock = ?, min_stock = ?, unit = ?, tax_rate = ?, variants = ?, variant = ?, updated_at = ? WHERE id = ?`,
                    [
                        payload.name, payload.sku, payload.category, payload.price,
                        Number(payload.costPrice || payload.cost_price || 0),
                        (payload.stock !== undefined ? parseInt(payload.stock) : (payload.stock || 0)),
                        (payload.minStock || payload.min_stock || 0),
                        payload.unit, payload.tax_rate,
                        JSON.stringify(payload.variants || []), payload.variant, payload.updated_at,
                        payload.id
                    ]
                );

            } else if (type === EventTypes.CUSTOMER_CREATED) {
                const exists = db.getAllSync(`SELECT id FROM customers WHERE id = ?`, [payload.id]);
                if (exists.length === 0) {
                    db.runSync(
                        `INSERT INTO customers (id, name, phone, email, type, gstin, address, source, tags, loyaltyPoints, outstanding, amountPaid, notes, created_at, updated_at, whatsappOptIn, smsOptIn)
                          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                        [
                            payload.id, payload.name, payload.phone, payload.email, payload.type,
                            payload.gstin,
                            typeof payload.address === 'object' ? JSON.stringify(payload.address) : payload.address,
                            payload.source,
                            Array.isArray(payload.tags) ? payload.tags.join(',') : payload.tags,
                            payload.loyaltyPoints || 0,
                            payload.outstanding || 0,
                            payload.amountPaid || 0,
                            payload.notes,
                            payload.created_at, payload.updated_at,
                            payload.whatsappOptIn ? 1 : 0, payload.smsOptIn ? 1 : 0
                        ]
                    );
                }

            } else if (type === EventTypes.CUSTOMER_UPDATED) {
                db.runSync(
                    `UPDATE customers SET name = ?, phone = ?, email = ?, type = ?, gstin = ?, address = ?, source = ?, tags = ?, loyaltyPoints = ?, outstanding = ?, amountPaid = ?, notes = ?, updated_at = ?, whatsappOptIn = ?, smsOptIn = ? WHERE id = ?`,
                    [
                        payload.name, payload.phone, payload.email, payload.type, payload.gstin,
                        typeof payload.address === 'object' ? JSON.stringify(payload.address) : payload.address,
                        payload.source,
                        Array.isArray(payload.tags) ? payload.tags.join(',') : payload.tags,
                        payload.loyaltyPoints || 0,
                        payload.outstanding || 0,
                        payload.amountPaid || 0,
                        payload.notes,
                        payload.updated_at,
                        payload.whatsappOptIn ? 1 : 0, payload.smsOptIn ? 1 : 0,
                        payload.id
                    ]
                );

            } else if (type === EventTypes.EXPENSE_CREATED) {
                const exists = db.getAllSync(`SELECT id FROM expenses WHERE id = ?`, [payload.id]);
                if (exists.length === 0) {
                    db.runSync(
                        `INSERT INTO expenses (id, title, amount, category, date, payment_method, receipt_url, tags, created_at, updated_at)
                          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                        [
                            payload.id, payload.title, payload.amount, payload.category, payload.date,
                            payload.payment_method, payload.receiptUrl || payload.receipt_url || '',
                            JSON.stringify(payload.tags || []),
                            payload.created_at, payload.updated_at
                        ]
                    );
                }

            } else if (type === EventTypes.EXPENSE_ADJUSTED) {
                const { expenseId, delta, reason } = payload;
                db.runSync(
                    `INSERT INTO expense_adjustments (expense_id, delta, reason, created_at) VALUES (?, ?, ?, ?)`,
                    [expenseId, delta, reason, new Date().toISOString()]
                );
                db.runSync(
                    `UPDATE expenses SET amount = amount + ? WHERE id = ?`,
                    [delta, expenseId]
                );

            } else if (type === EventTypes.INVOICE_DELETED) {
                if (payload.items && Array.isArray(payload.items)) {
                    for (const item of payload.items) {
                        if (item.productId || item.id) {
                            db.runSync(`UPDATE products SET stock = stock + ? WHERE id = ?`, [item.quantity, item.productId || item.id]);
                        }
                    }
                }
                if (payload.customer_id || payload.customerId) {
                    try {
                        const cid = payload.customer_id || payload.customerId;
                        const received = parseFloat(payload.amountReceived) || 0;
                        const total = parseFloat(payload.total) || 0;
                        const outstandingDelta = Math.max(0, total - received);

                        db.runSync(
                            `UPDATE customers SET 
                                loyaltyPoints = MAX(0, loyaltyPoints - 1),
                                amountPaid = amountPaid - ?,
                                outstanding = outstanding - ?
                             WHERE id = ?`,
                            [received, outstandingDelta, String(cid)]
                        );
                    } catch (custErr) {
                        console.log('[Sync] Customer restore skipped:', custErr.message);
                    }
                }
                db.runSync(`DELETE FROM invoices WHERE id = ?`, [payload.id]);

            } else if (type === EventTypes.CUSTOMER_DELETED) {
                db.runSync(`DELETE FROM customers WHERE id = ?`, [payload.id]);

            } else if (type === EventTypes.PRODUCT_DELETED) {
                db.runSync(`DELETE FROM products WHERE id = ?`, [payload.id]);

            } else if (type === EventTypes.EXPENSE_UPDATED) {
                db.runSync(
                    `UPDATE expenses SET title = ?, amount = ?, category = ?, date = ?, payment_method = ?, receipt_url = ?, updated_at = ? WHERE id = ?`,
                    [
                        payload.title, payload.amount, payload.category, payload.date,
                        payload.payment_method, payload.receipt_url, payload.updated_at,
                        payload.id
                    ]
                );

            } else if (type === EventTypes.EXPENSE_DELETED) {
                db.runSync(`DELETE FROM expenses WHERE id = ?`, [payload.id]);

            } else if (type === EventTypes.INVOICE_UPDATED) {
                const itemsStr = JSON.stringify(payload.items);
                const paymentsStr = JSON.stringify(payload.payments || []);
                db.runSync(
                    `UPDATE invoices SET 
                        customer_id = ?, customer_name = ?, date = ?, type = ?, items = ?, subtotal = ?, tax = ?, discount = ?, 
                        total = ?, status = ?, payments = ?, updated_at = ?, taxType = ?, grossTotal = ?, itemDiscount = ?, 
                        additionalCharges = ?, roundOff = ?, amountReceived = ?, internalNotes = ?, is_deleted = ?
                     WHERE id = ?`,
                    [
                        payload.customer_id || payload.customerId || '', 
                        payload.customer_name || payload.customerName || 'Guest',
                        payload.date, payload.type, itemsStr, payload.subtotal, payload.tax, payload.discount,
                        payload.total, payload.status, paymentsStr, payload.updated_at, payload.taxType,
                        payload.grossTotal, payload.itemDiscount, payload.additionalCharges, payload.roundOff,
                        payload.amountReceived, payload.internalNotes, payload.is_deleted !== undefined ? payload.is_deleted : 0,
                        payload.id
                    ]
                );

            } else if (type === EventTypes.INVOICE_STATUS_UPDATED) {
                if (payload.is_deleted !== undefined) {
                    db.runSync(`UPDATE invoices SET is_deleted = ?, updated_at = ? WHERE id = ?`, [payload.is_deleted, payload.updated_at, payload.id]);
                }
                if (payload.status) {
                    db.runSync(`UPDATE invoices SET status = ?, updated_at = ? WHERE id = ?`, [payload.status, payload.updated_at, payload.id]);
                }

            } else if (type === EventTypes.PRODUCT_STOCK_ADJUSTED) {
                if (payload.minStock !== undefined) {
                    db.runSync(`UPDATE products SET stock = ?, min_stock = ? WHERE id = ?`, [payload.stock, payload.minStock, payload.id]);
                } else {
                    db.runSync(`UPDATE products SET stock = ? WHERE id = ?`, [payload.stock, payload.id]);
                }
            } else if (type === EventTypes.SETTINGS_UPDATED) {
                await AsyncStorage.setItem('app_settings', JSON.stringify(payload.settings || {}));
            }
        } catch (e) {
            console.error(`[Sync] Apply Event Error (${type}):`, e);
            throw e;
        }
    },

    // Queue Utils
    async addToQueue(item) {
        const queueStr = await AsyncStorage.getItem(PENDING_UPLOAD_QUEUE_KEY);
        const queue = queueStr ? JSON.parse(queueStr) : [];
        if (!queue.find(q => q.content.eventId === item.content.eventId)) {
            queue.push(item);
            await AsyncStorage.setItem(PENDING_UPLOAD_QUEUE_KEY, JSON.stringify(queue));
        }
    },

    async removeFromQueue(eventId) {
        const queueStr = await AsyncStorage.getItem(PENDING_UPLOAD_QUEUE_KEY);
        let queue = queueStr ? JSON.parse(queueStr) : [];
        queue = queue.filter(q => q.content.eventId !== eventId);
        await AsyncStorage.setItem(PENDING_UPLOAD_QUEUE_KEY, JSON.stringify(queue));
    },

    async getPendingQueueLength() {
        const queueStr = await AsyncStorage.getItem(PENDING_UPLOAD_QUEUE_KEY);
        const queue = queueStr ? JSON.parse(queueStr) : [];
        return queue.length;
    },

    async retryQueue() {
        return serializeQueueWork(() => this.retryPendingQueue());
    },

    async retryPendingQueue() {
        const queueStr = await AsyncStorage.getItem(PENDING_UPLOAD_QUEUE_KEY);
        const queue = queueStr ? JSON.parse(queueStr) : [];
        if (queue.length === 0) return;

        if (!(await this.isMongoMigrationComplete())) {
            console.warn('[Sync] Cannot retry queued events before MongoDB initialization');
            return;
        }

        console.log(`[Sync] Retrying ${queue.length} pending events...`);
        for (const item of [...queue]) {
            try {
                await API.post('/sync/events', item.content);
                await this.removeFromQueue(item.content.eventId);
            } catch (error) {
                console.warn(`[Sync] MongoDB retry failed for ${item.fileName}: ${error.message}`);
                break;
            }
        }
    }
};
