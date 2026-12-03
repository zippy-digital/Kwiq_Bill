const asyncHandler = require('express-async-handler');
const Invoice = require('../models/invoiceModel');
const Expense = require('../models/expenseModel');
const Customer = require('../models/customerModel');
const Product = require('../models/productModel');

const dateQuery = (userId, startDate, endDate) => {
    const query = { userId };
    if (startDate || endDate) {
        query.date = {};
        if (startDate) query.date.$gte = new Date(startDate);
        if (endDate) query.date.$lte = new Date(endDate);
    }
    return query;
};
const total = (rows, field) => rows.reduce((sum, row) => sum + (Number(row[field]) || 0), 0);
const withinDates = (row, startDate, endDate) => {
    const date = new Date(row.date).getTime();
    return (!startDate || date >= new Date(startDate).getTime()) &&
        (!endDate || date <= new Date(endDate).getTime());
};
const dailyTrend = rows => {
    const days = new Map();
    for (const invoice of rows) {
        const key = new Date(invoice.date).toISOString().slice(0, 10);
        days.set(key, (days.get(key) || 0) + (Number(invoice.total) || 0));
    }
    return [...days.entries()].sort(([a], [b]) => a.localeCompare(b))
        .map(([date, value]) => ({ date, value }));
};

const getDashboardStats = asyncHandler(async (req, res) => {
    const { startDate, endDate } = req.query;
    const [allInvoices, allExpenses] = await Promise.all([
        Invoice.find({ userId: req.user._id }),
        Expense.find({ userId: req.user._id })
    ]);
    const invoices = allInvoices.filter(row => withinDates(row, startDate, endDate));
    const expenses = allExpenses.filter(row => withinDates(row, startDate, endDate));
    let previousInvoices = [];
    let previousExpenses = [];
    if (startDate && endDate) {
        const start = new Date(startDate);
        const duration = new Date(endDate).getTime() - start.getTime();
        const previousEnd = new Date(start.getTime() - 1);
        const previousStart = new Date(previousEnd.getTime() - duration);
        previousInvoices = allInvoices.filter(row => withinDates(row, previousStart, previousEnd));
        previousExpenses = allExpenses.filter(row => withinDates(row, previousStart, previousEnd));
    }
    const sales = total(invoices, 'total');
    const expenseTotal = total(expenses, 'amount');
    const previousSales = total(previousInvoices, 'total');
    const previousExpenseTotal = total(previousExpenses, 'amount');
    const profit = sales - expenseTotal;
    const paidCount = invoices.filter(row => row.status === 'PAID').length;
    const profitMargin = sales > 0 ? profit / sales * 100 : 0;
    const expenseRatio = sales > 0 ? Math.min(100, expenseTotal / sales * 100) : (expenseTotal > 0 ? 100 : 0);
    res.json({
        sales: { value: sales, prev: previousSales, change: Number(profitMargin.toFixed(1)), sparkline: dailyTrend(invoices) },
        orders: { value: invoices.length, prev: previousInvoices.length, change: invoices.length ? Number((paidCount / invoices.length * 100).toFixed(1)) : 0 },
        expenses: { value: expenseTotal, prev: previousExpenseTotal, change: Number(expenseRatio.toFixed(1)) },
        netProfit: { value: profit, prev: previousSales - previousExpenseTotal, change: Number(profitMargin.toFixed(1)) },
        aov: {
            value: invoices.length ? sales / invoices.length : 0,
            prev: previousInvoices.length ? previousSales / previousInvoices.length : 0,
            change: 0
        }
    });
});

const getCustomerMetrics = asyncHandler(async (req, res) => {
    const { startDate, endDate } = req.query;
    const invoices = (await Invoice.find(dateQuery(req.user._id, startDate, endDate)))
        .filter(row => withinDates(row, startDate, endDate));
    const customerIds = new Set(invoices.map(row => row.customerId).filter(Boolean).map(String));
    const customers = await Customer.find({ userId: req.user._id });
    const newCustomers = customers.filter(customer =>
        (!startDate || new Date(customer.createdAt) >= new Date(startDate)) &&
        (!endDate || new Date(customer.createdAt) <= new Date(endDate))
    ).length;
    const returning = Math.max(0, customerIds.size - newCustomers);
    const revenue = total(invoices, 'total');
    res.json({
        newCustomers,
        returningCustomers: returning,
        repeatRate: customerIds.size ? returning / customerIds.size * 100 : 0,
        clv: customerIds.size ? revenue / customerIds.size : 0
    });
});

const getFinancials = asyncHandler(async (req, res) => {
    const { startDate, endDate } = req.query;
    const [invoices, expenses] = await Promise.all([
        Invoice.find(dateQuery(req.user._id, startDate, endDate)),
        Expense.find(dateQuery(req.user._id, startDate, endDate))
    ]);
    const filteredInvoices = invoices.filter(row => withinDates(row, startDate, endDate));
    const filteredExpenses = expenses.filter(row => withinDates(row, startDate, endDate));
    const totalSales = total(filteredInvoices, 'total');
    const totalExpenses = total(filteredExpenses, 'amount');
    res.json({
        totalSales,
        totalOrders: filteredInvoices.length,
        avgOrderValue: filteredInvoices.length ? totalSales / filteredInvoices.length : 0,
        totalExpenses,
        netProfit: totalSales - totalExpenses
    });
});

const getSalesTrend = asyncHandler(async (req, res) => {
    const { startDate, endDate } = req.query;
    const rows = (await Invoice.find(dateQuery(req.user._id, startDate, endDate)))
        .filter(row => withinDates(row, startDate, endDate));
    const grouped = new Map();
    for (const invoice of rows) {
        const date = new Date(invoice.date).toISOString().slice(0, 10);
        const point = grouped.get(date) || { date, sales: 0, orders: 0 };
        point.sales += Number(invoice.total) || 0;
        point.orders += 1;
        grouped.set(date, point);
    }
    res.json([...grouped.values()].sort((a, b) => a.date.localeCompare(b.date)));
});

const getPaymentMethods = asyncHandler(async (req, res) => {
    const { startDate, endDate } = req.query;
    const rows = (await Invoice.find(dateQuery(req.user._id, startDate, endDate)))
        .filter(row => withinDates(row, startDate, endDate));
    const grouped = new Map();
    for (const row of rows) {
        const name = row.paymentMethod || 'Other';
        const entry = grouped.get(name) || { name, value: 0, count: 0 };
        entry.value += Number(row.total) || 0;
        entry.count += 1;
        grouped.set(name, entry);
    }
    res.json([...grouped.values()].sort((a, b) => b.value - a.value));
});

const getTopProducts = asyncHandler(async (req, res) => {
    const { startDate, endDate, groupBy = 'product' } = req.query;
    const invoices = (await Invoice.find(dateQuery(req.user._id, startDate, endDate)))
        .filter(row => withinDates(row, startDate, endDate));
    const products = await Product.find({ userId: req.user._id });
    const productMap = new Map(products.map(product => [String(product.id), product]));
    const grouped = new Map();
    for (const invoice of invoices) {
        for (const item of invoice.items || []) {
            const product = productMap.get(String(item.productId));
            const key = groupBy === 'category' ? (product?.category || 'Unknown Category')
                : groupBy === 'brand' ? (product?.brand || 'Unknown Brand')
                    : String(item.productId || item.name);
            const entry = grouped.get(key) || {
                name: groupBy === 'product' ? (product?.name || item.name || 'Unknown Product') : key,
                quantity: 0, revenue: 0, cost: 0
            };
            const quantity = Number(item.quantity) || 0;
            const revenue = Number(item.total) || quantity * (Number(item.rate ?? item.price) || 0);
            entry.quantity += quantity;
            entry.revenue += revenue;
            entry.cost += quantity * (Number(product?.costPrice) || 0);
            grouped.set(key, entry);
        }
    }
    const results = [...grouped.values()].map(item => {
        if (groupBy === 'product') {
            const marginValue = item.revenue - item.cost;
            return { name: item.name, quantity: item.quantity, revenue: item.revenue,
                marginValue, marginPercent: item.revenue > 0 ? marginValue / item.revenue * 100 : 0 };
        }
        return { name: item.name, quantity: item.quantity, revenue: item.revenue, margin: item.revenue - item.cost };
    }).sort((a, b) => b.revenue - a.revenue).slice(0, groupBy === 'product' ? 50 : 20);
    res.json(results);
});

module.exports = { getDashboardStats, getFinancials, getSalesTrend, getPaymentMethods, getTopProducts, getCustomerMetrics };
