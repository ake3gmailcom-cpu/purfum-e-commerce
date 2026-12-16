# AUREL Beauty House

A React/Vite storefront and Express/Prisma API foundation for an Ethiopia-focused beauty shop.

## Architecture

- `frontend/`: React/Vite storefront source, public images, and the HTML entry point.
- `backend/`: Express API, authentication, and server tests.
- `database/prisma/`: PostgreSQL schema and versioned migrations.
- `scripts/`: local database and administration utilities.
- `scripts/promote-admin.ts`: explicitly promotes an existing account to administrator from the local CLI.

## Local setup

1. Install Node.js 20+ and PostgreSQL.
2. Install dependencies with `npm install`.
3. Copy `.env.example` to `.env`; set a real PostgreSQL URL and a random `JWT_SECRET` of at least 32 characters.
4. Validate and generate the Prisma client:

   ```sh
   npm run db:validate
   npm run db:generate
   ```

5. Apply a **local development** migration only after reviewing the schema:

   ```sh
   npx prisma migrate dev --schema database/prisma/schema.prisma
   ```

   Production migrations are intentionally not run by the app or build scripts; get explicit approval and take a backup before applying them.
6. Start the API and frontend in separate terminals:

   ```sh
   npm run dev:api
   npm run dev
   ```

The Vite development server uses `frontend/` as its root and proxies `/api` to `http://localhost:4000`. Without PostgreSQL, the API can serve liveness and payment-method status routes, while database-backed routes return errors. The storefront then marks its bundled sample products as preview-only.

## Render deployment preparation

`render.yaml` configures one Node web service in Frankfurt that serves the production React build and Express API on the same origin. It uses a Starter instance and a 1 GB persistent disk for uploaded images; these Render resources may incur charges. `DATABASE_URL` must be supplied through the Render dashboard and must point to the existing Supabase database. Render generates `JWT_SECRET`. The deploy runs `prisma migrate deploy`; review pending migrations and take a database backup before the first deployment. Verify Supabase network access from Render before deploying.

The GitHub destination is `https://github.com/Aklilu459/purfum-e-commerce`. This repository is public, so pushed source and storefront images are publicly visible. `.env` is ignored by Git; configure production secrets only in provider dashboards and never commit credentials. Before applying the pending Prisma migrations to the existing Supabase database, restore connectivity and create and verify a database backup. The Render blueprint deploys the combined Node API and storefront; Vercel requires a separate frontend project configured to proxy `/api/*` to the deployed Render service so session cookies remain same-origin.

## Admin product and inventory entry

1. Register the account that will administer the catalog.
2. Promote that exact account from the local project terminal:

   ```sh
   npm run admin:promote -- +251911123456 CONFIRM
   ```

   Use the phone number already registered to the account, then sign out and back in.
3. Open **Admin** in the storefront to create products and record verified stock counts. New products default to unpublished; explicitly choose **Published** only after reviewing their details.

The admin API records stock adjustments and audit events. Admins can upload a primary product photo or storefront logo as JPEG, PNG, or WebP up to 5 MB; uploaded assets are served from `/api/uploads/` and are public storefront images. Product photos appear after saving the product, and logos appear in the storefront header/footer after saving store settings. The server stores files in `uploads/` by default; set `UPLOAD_DIR` to a persistent volume path for deployment and back up that directory. Never upload private images or copy another retailer's pricing or availability as AUREL's own.

The Admin console includes product and inventory entry, pending transfer verification, customer directory, review moderation, store name/logo/contact/announcement settings, English and Amharic homepage hero text and image settings, payment recipient and enable/disable settings, and administrator display-name/password controls. Customer feedback is accepted only from verified purchasers and is hidden until an administrator publishes it. Leave a homepage text field blank to restore its built-in default.

Sample perfume listings reuse `Product.specifications` for sample status, review status, illustrative-price labeling, and source references; no new migration is needed. The idempotent importer is `npm run catalog:import-samples`. Imported samples are published but remain marked `SAMPLE` and `PENDING` review, use zero stock, and cannot be purchased. Their prices are illustrative ETB values, not verified supplier quotes. The 10 user-provided images are stored in `frontend/public/products/` and mapped in the same order as the supplied products. Review variant sizes and add direct seller URLs in Admin where they were not supplied; approve only after product details and images are cleared for use. Existing products are skipped by SKU or brand/name, with missing user-provided images attached without replacing existing images. The importer does not modify orders or customer accounts.

The admin console uses the `StoreSettings` table. Review both `database/prisma/migrations/20261216214000_admin_store_settings/migration.sql` and `database/prisma/migrations/20261216214800_homepage_content_settings/migration.sql` before applying pending migrations to a production database. Until applied, admin store settings and payment controls report a migration-required error and payment methods stay unavailable. Telebirr, CBE Birr wallet, and CBE bank transfer can be configured independently after migration; they are manual transfers only. Orders remain pending until an administrator confirms any delivery fee and verifies the actual payment with the provider. No provider API or automatic payment confirmation is implemented.

## Checks

```sh
npm test
npm run build
npm run build:api
npm audit
```

## Integration status

- Telebirr, CBE Birr, and bank transfer settings are admin-controlled and fail closed until configured with an active administrator. These are manual transfer workflows, not payment gateway integrations.
- The assistant is a local, bilingual (English/Amharic) support feature grounded in the live catalog, store settings, enabled manual payment methods, and the signed-in customer's own order statuses. It does not call an external LLM provider; unknown or unpublished information is reported as unavailable rather than guessed.
- Voice recognition and speech output depend on browser support. Amharic recognition may not be available in every browser.
- The registration flow stores an Addis Ababa/Ethiopia delivery address. The storefront and product imagery in development use a visibly labeled preview catalog; replace it with store-approved product, price, inventory, contact, and policy data before launch.
- Receipt PDF generation, signed payment callbacks, cloud object-storage integration, full order fulfillment, and production deployment wiring remain follow-up implementation work.
