# Kwiq Bill Backend

The Node.js/Express API uses PostgreSQL for authentication, billing data, settings, and device synchronization. The migration/bootstrap schema is designed for a newly created, empty database. It does not import historical data or connect to a production database.

## Requirements and setup

- Node.js 18 or newer
- PostgreSQL 14 or newer

### Install PostgreSQL on an Ubuntu/Debian VPS

Run these commands on the VPS if PostgreSQL is not already installed:

```bash
sudo apt update
sudo apt install postgresql
sudo -u postgres createuser --pwprompt kwiq_bill
sudo -u postgres createdb --owner=kwiq_bill kwiq_bill
```

Keep PostgreSQL bound to localhost; do not expose port `5432` publicly when the API and database share the VPS.

From this directory:

1. Install packages: `npm install`
2. Copy `.env.example` to `.env`.
3. Configure `DATABASE_URL` in `.env`, for example `postgres://kwiq_bill:YOUR_PASSWORD@127.0.0.1:5432/kwiq_bill`. URL-encode special characters in the password. Keep this file private.
4. Set a long random `JWT_SECRET`. For a managed PostgreSQL instance, set `DATABASE_URL` locally and enable `DATABASE_SSL` only if required by that provider. Never put production credentials in source control.
5. Apply the explicit, tracked schema migration: `npm run db:migrate`. This command refuses to bootstrap a non-empty database without its migration history. It is not run automatically by the server.
6. Create an administrator interactively (password input is hidden): `npm run create-user`. There is no public registration endpoint.

## Run

- Development: `npm run dev`
- Production: `npm start`
- Syntax/build check: `npm run build`
- Tests: `npm test`

The API listens on port 5001 by default (or `PORT`).

## Mobile synchronization

`/sync` stores snapshots and idempotent events in PostgreSQL. Record IDs received from mobile devices are preserved as strings in sync records; the server's own newly created relational records use UUIDs. The selected empty-database setup deliberately does not import historical or Drive data. New accounts can initialize their PostgreSQL-backed snapshots from the device's current local cache.

## Features

- Email/password authentication with JWT; accounts are provisioned by an administrator.
- Customers, products, invoices, expenses, reports, and settings.
- Per-user snapshot and event synchronization.
- Helmet, CORS, and Joi request validation.
- Stock checks and invoice total recalculation.
