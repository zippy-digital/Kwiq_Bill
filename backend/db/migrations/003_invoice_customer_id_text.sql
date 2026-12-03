ALTER TABLE invoices
  ALTER COLUMN "customerId" TYPE TEXT USING "customerId"::text;
