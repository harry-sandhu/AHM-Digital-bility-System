# AHM Bilty System

A freight consignment-note ("bilty") management system. It lets authenticated users generate numbered bilties (consignment notes) against allocated numbering ranges, pay a tiered access fee based on freight value, and lets admins/superadmins manage users, numbering ranges, and all bilty records.

## What This App Does

Based on the models, controllers, and routes in this repository:

- **Bilty generation** — users generate a bilty, which is assigned a unique `biltyNumber`/consignment number drawn from an allocated numbering range (`NumberRange` model, `numberRange` util with `allocateConsignmentNumber`).
- **Numbering ranges** — superadmins create and manage numeric ranges (`master` or `personal` scope) that bilty numbers are drawn from, including handling exhausted ranges.
- **Tiered access pricing** — generating a bilty requires "access" that is priced by freight amount tiers (`biltyPricing.ts`): ₹200 up to ₹10,000 freight, ₹300 up to ₹30,000, ₹400 up to ₹50,000, ₹500 above that. Access is tracked per user with paid/expiry timestamps (`biltyAccessPaidAt`, `biltyAccessExpiresAt`), with daily expiry computed against Indian Standard Time midnight.
- **Bilty lifecycle** — bilties can be created as drafts, updated, fetched individually or listed ("my bilties" for a user, "all bilties" for superadmins), and deleted (superadmin-only).
- **User management** — role-based accounts (`superadmin`, `admin`, `user`), with superadmins able to create admin accounts, list users, and disable users.
- **Auth** — JWT-based authentication (`jsonwebtoken` + `bcryptjs` for password hashing), with `authMiddleware` protecting routes and an `authorize(...)` middleware enforcing role checks.

## Tech Stack

**Backend** (`backend-rust/`)
- Rust (Axum) — this is the backend that actually runs in production; built and deployed via `.github/workflows/images.yml` to the VPS. An earlier Node/Express version existed but has been fully removed.
- MongoDB (native driver)
- JWT authentication, bcrypt password hashing
- A seeder (`seed_superadmin`) that provisions an initial superadmin user on startup

**Frontend** (`frontend/`)
- React 18 + Vite (TypeScript)
- React Router v7
- Tailwind CSS
- Axios for API calls

**OCR service** (`ocr-service/`)
- Python service that reads photographed/scanned bill images to auto-fill a bilty; also deployed to the VPS as its own Docker image.

## Project Structure

```
AHM Bilty System/
├── backend-rust/
│   └── src/
│       ├── main.rs             # Entry point, DB connection, superadmin seeding, server start
│       ├── handlers/           # auth, bilty, users, number_ranges, contacts, groups
│       ├── middleware/         # auth (JWT verification), cors, rate_limit
│       ├── models/             # User, Bilty, NumberRange, ...
│       ├── routes/             # /api/auth, /api/bilty, /api/users, /api/number-ranges, ...
│       └── utils/              # pricing, datetime, number_allocation, phone, ocr, bill_extraction
├── ocr-service/                 # Python bill-scanning OCR pipeline (see ocr-service/README.md)
└── frontend/
    └── src/
        ├── Pages/              # HomePage, LoginPage, SignupPage, BiltyPage, BiltyEditPage,
        │                        BiltyPaymentPage, BiltyTermsPage, UsersPage, CreateAdminPage,
        │                        SuperadminDashboardPage
        ├── components/
        ├── context/            # likely auth/session context
        └── api/                # API client code
```

## Running Locally

### Backend

```bash
cd backend-rust
cp .env.example .env   # set MONGO_URI, JWT_SECRET, etc.
cargo run
```

On startup, the backend connects to MongoDB and runs `seed_superadmin()` to ensure an initial superadmin account exists before the server starts listening (only needed on first boot — set `SUPERADMIN_PHONE`/`SUPERADMIN_PASSWORD` for that run).

### Frontend

```bash
cd frontend
npm install
npm run dev      # Vite dev server
```

See `frontend/.env.example` for the environment variables the frontend expects (e.g. API base URL).

## Auth Notes

- Tokens are issued on login/register and must be sent as `Authorization: Bearer <token>`.
- The auth middleware verifies the token and attaches the authenticated user to the request.
- Role checks (`require_role` / `can_manage_all_bilties`) restrict specific routes (user management, number ranges, deleting/listing all bilties) to the given role(s).

## Notes

- No automated test suite is currently present in this repository.
- This README describes only what is verifiable from the current code — no client, company, or business-relationship details beyond what already exists in the repository are included here.
