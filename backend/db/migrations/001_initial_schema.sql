CREATE TABLE users (
  id UUID PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  email VARCHAR(254) NOT NULL UNIQUE,
  password VARCHAR(255) NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'employee',
  "migrationCompletedAt" TIMESTAMPTZ,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE customers (
  id UUID PRIMARY KEY,
  "customerId" TEXT,
  "firstName" TEXT NOT NULL,
  "lastName" TEXT NOT NULL DEFAULT '',
  "customerType" TEXT NOT NULL DEFAULT 'Individual',
  gstin TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL,
  address JSONB NOT NULL DEFAULT '{}'::jsonb,
  source TEXT NOT NULL DEFAULT 'Walk-in',
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  "loyaltyPoints" DOUBLE PRECISION NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  "totalVisits" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "totalSpent" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "totalItemsPurchased" DOUBLE PRECISION NOT NULL DEFAULT 0,
  due DOUBLE PRECISION NOT NULL DEFAULT 0,
  "userId" UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "isDeleted" BOOLEAN NOT NULL DEFAULT FALSE,
  "deletedAt" TIMESTAMPTZ,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX customers_user_phone_idx ON customers ("userId", phone);
CREATE INDEX customers_user_email_idx ON customers ("userId", email);
CREATE UNIQUE INDEX customers_customer_id_uq ON customers ("customerId") WHERE "customerId" IS NOT NULL;

CREATE TABLE products (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  barcode TEXT,
  "barcodeType" TEXT NOT NULL DEFAULT 'CODE128',
  sku TEXT NOT NULL,
  category TEXT NOT NULL,
  brand TEXT,
  price DOUBLE PRECISION NOT NULL DEFAULT 0,
  stock DOUBLE PRECISION NOT NULL DEFAULT 0,
  unit TEXT NOT NULL DEFAULT 'pcs',
  description TEXT,
  "taxRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "costPrice" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "minStock" DOUBLE PRECISION NOT NULL DEFAULT 10,
  "expiryDate" TIMESTAMPTZ,
  "isActive" BOOLEAN NOT NULL DEFAULT TRUE,
  variants JSONB NOT NULL DEFAULT '[]'::jsonb,
  "userId" UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "isDeleted" BOOLEAN NOT NULL DEFAULT FALSE,
  "deletedAt" TIMESTAMPTZ,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX products_user_sku_uq ON products ("userId", sku);
CREATE UNIQUE INDEX products_user_barcode_uq ON products ("userId", barcode) WHERE barcode IS NOT NULL AND barcode <> '';

CREATE TABLE invoices (
  id UUID PRIMARY KEY,
  "invoiceNo" TEXT NOT NULL,
  "customerId" TEXT,
  "customerName" TEXT,
  seller JSONB NOT NULL DEFAULT '{}'::jsonb,
  buyer JSONB NOT NULL DEFAULT '{}'::jsonb,
  date TIMESTAMPTZ NOT NULL,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  totals JSONB NOT NULL DEFAULT '{}'::jsonb,
  subtotal DOUBLE PRECISION NOT NULL DEFAULT 0,
  tax DOUBLE PRECISION NOT NULL DEFAULT 0,
  discount DOUBLE PRECISION NOT NULL DEFAULT 0,
  total DOUBLE PRECISION NOT NULL DEFAULT 0,
  "paymentMethod" TEXT NOT NULL DEFAULT 'Cash',
  "paymentStatus" TEXT,
  "internalNotes" TEXT,
  "taxMode" TEXT NOT NULL DEFAULT 'NONE',
  "invoiceType" TEXT NOT NULL DEFAULT 'classic',
  status TEXT NOT NULL DEFAULT 'UNPAID',
  payments JSONB NOT NULL DEFAULT '[]'::jsonb,
  balance DOUBLE PRECISION NOT NULL DEFAULT 0,
  type TEXT NOT NULL DEFAULT 'Retail',
  "isLocked" BOOLEAN NOT NULL DEFAULT FALSE,
  "userId" UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "isDeleted" BOOLEAN NOT NULL DEFAULT FALSE,
  "deletedAt" TIMESTAMPTZ,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX invoices_user_number_uq ON invoices ("userId", "invoiceNo");
CREATE INDEX invoices_user_date_idx ON invoices ("userId", date DESC);
CREATE INDEX invoices_user_customer_idx ON invoices ("userId", "customerId");

CREATE TABLE expenses (
  id UUID PRIMARY KEY,
  title TEXT NOT NULL,
  amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  date TIMESTAMPTZ NOT NULL,
  category TEXT NOT NULL,
  description TEXT,
  "paymentMethod" TEXT NOT NULL DEFAULT 'Cash',
  reference TEXT,
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  "isRecurring" BOOLEAN NOT NULL DEFAULT FALSE,
  frequency TEXT NOT NULL DEFAULT 'one-time',
  "nextDueDate" TIMESTAMPTZ,
  "receiptUrl" TEXT,
  "userId" UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "isDeleted" BOOLEAN NOT NULL DEFAULT FALSE,
  "deletedAt" TIMESTAMPTZ,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX expenses_user_date_idx ON expenses ("userId", date DESC);

CREATE TABLE companyprofiles (
  id UUID PRIMARY KEY,
  "userId" TEXT NOT NULL UNIQUE,
  "userEmail" TEXT,
  store JSONB NOT NULL DEFAULT '{}'::jsonb,
  "bankDetails" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "user" JSONB NOT NULL DEFAULT '{}'::jsonb,
  tax JSONB NOT NULL DEFAULT '{}'::jsonb,
  defaults JSONB NOT NULL DEFAULT '{}'::jsonb,
  invoice JSONB NOT NULL DEFAULT '{}'::jsonb,
  "lastUpdatedBy" TEXT,
  "lastUpdated" TIMESTAMPTZ,
  "onboardingCompletedAt" TIMESTAMPTZ,
  "lastUpdatedAt" TIMESTAMPTZ,
  "isDeleted" BOOLEAN NOT NULL DEFAULT FALSE,
  "deletedAt" TIMESTAMPTZ,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE sync_records (
  id UUID PRIMARY KEY,
  "userId" UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  "recordId" TEXT NOT NULL,
  data JSONB NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT sync_records_user_type_record_uq UNIQUE ("userId", type, "recordId")
);
CREATE INDEX sync_records_user_type_idx ON sync_records ("userId", type);

CREATE TABLE sync_events (
  id UUID PRIMARY KEY,
  sequence BIGINT GENERATED BY DEFAULT AS IDENTITY NOT NULL,
  "userId" UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "eventId" TEXT NOT NULL,
  type TEXT NOT NULL,
  "deviceId" TEXT NOT NULL DEFAULT '',
  "clientCreatedAt" TIMESTAMPTZ,
  payload JSONB NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT sync_events_user_event_uq UNIQUE ("userId", "eventId")
);
CREATE UNIQUE INDEX sync_events_sequence_uq ON sync_events (sequence);
CREATE INDEX sync_events_user_sequence_idx ON sync_events ("userId", sequence);
CREATE INDEX sync_events_user_created_idx ON sync_events ("userId", "createdAt");
