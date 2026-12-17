# LoyalKart — Full-Stack E-Commerce Platform

A multi-role e-commerce platform built with **Django 6 / Django REST Framework** and **React 19 / Vite**, supporting customer shopping, persistent delivery address management, 6-digit email OTP verification on signup, real-time order tracking notifications, an isolated Seller Hub, and a role-based 6-section Admin Panel.

- **Frontend Deployment Target:** `https://loyalkart.vercel.app` (configured in `frontend/` Vercel project)
- **Backend API Target:** `https://loyal-kart.vercel.app` (configured in `frontend/src/utils/api.js` for production builds)

---

## Table of Contents

- [Project Overview](#project-overview)
- [Features & Implementation Status](#features--implementation-status)
- [Technology Stack](#technology-stack)
- [Project Directory Structure](#project-directory-structure)
- [Local Installation & Setup](#local-installation--setup)
- [Environment Variables](#environment-variables)
- [API Documentation](#api-documentation)
- [Database Architecture](#database-architecture)
- [Security](#security)
- [Testing](#testing)
- [Deployment](#deployment)
- [Screenshots](#screenshots)
- [Contributing](#contributing)
- [License](#license)

---

## Project Overview

**LoyalKart** is designed as a complete commerce storefront and marketplace operations workspace split across dedicated user journeys:

1. **Shoppers:** Browse curated categories, search/filter products, manage saved watchlists, manage saved delivery addresses, apply promo codes at checkout, track live order milestones (`Order Placed` → `Delivered`), submit product reviews, and receive unread status notifications.
2. **Sellers:** Register dedicated seller accounts (with optional store name), upload/edit products with inventory stock management, automatically fulfill buyer orders with atomic stock deduction, and update order status up to **Shipped** inside an isolated workspace (`CustomerRoute` restricts seller-only sessions to `/seller`).
3. **Store Staff & Super Admins:** Operate an isolated 6-section **Admin Panel** (`/admin`) guarded by backend RBAC (`StaffPermission`) flags covering catalog & variants, fulfillment documents & returns, CRM & moderation, promotions & abandoned-cart reminders, revenue analytics & CSV exports, and CMS storefront settings.

### High-Level Architecture

```text
React 19 SPA (Vite, HashRouter)
   │
   ├── Auth & Role Guards (JWT Bearer Token in localStorage)
   ├── CartContext + NotificationContext (polling / event sync)
   │
   ▼ HTTPS / REST JSON
Django 6.0.3 + DRF 3.17.1 + SimpleJWT
   ├── store/views.py        (Auth, OTP, Catalog, Cart, Addresses, Orders, Seller)
   ├── store/admin_views.py  (6-Section RBAC Admin APIs, Reviews, Coupons, Analytics)
   ├── store/signals.py      (Order pre_save/post_save -> Status History + Notifications)
   └── store/services.py     (OTP hashing, Email dispatch: SMTP -> Brevo -> Resend)
          │
          ├── MySQL (PyMySQL; SQLite :memory: in test_settings.py)
          └── Cloudinary (Persistent product media storage in production)
```

---

## Features & Implementation Status

### Implemented Features

| Area | Capabilities Verified in Source Code |
| :--- | :--- |
| **Authentication & Account Recovery** | Registration for Shopper or Seller accounts (`POST /api/register/`), username or email login via `MyTokenObtainPairView`, strong password validation (`UserAttributeSimilarityValidator`, `MinimumLengthValidator`, `CommonPasswordValidator`, `NumericPasswordValidator`), and email-based password reset with Origin header validation (`password_reset_request`, `password_reset_confirm`). |
| **Direct Signup Email OTP Verification** | Account creation immediately issues a hashed 6-digit numeric OTP (10-minute expiry, 5-attempt lockout) and sends both the OTP code and backup link via email. `SignupPage.jsx` transitions directly in-page to OTP confirmation, supports a 25-second cooldown resend timer, marks `email_verified=True`, issues JWT tokens, and auto-logs in the user. |
| **Catalog, Search & Watchlist** | Paginated catalog (`12` items/page), category/collection tag filtering, search (`q`), variation metadata (`SKU`, `size`, `color`, `material`, `price_adjustment`, `stock`), product detail views, customer star ratings/reviews, and `localStorage`-synced Saved Watchlist (`SavedItems.jsx`). |
| **Delivery Address Management** | Reusable `DeliveryAddressSection` integrated into both **Checkout** (`selectionMode`) and **Profile → Delivery Addresses**. Supports full Personal, Address, Location, and Preferences (`Home`/`Work`/`Other`, `is_default`) fields, automatic default promotion when a default address is deleted, client/server validation, and selection into `/api/orders/create/`. |
| **Cart, Coupons & Checkout** | Persistent user `Cart` and `CartItem` tables, promo code validation (`percent`, `fixed`, `bogo`, `free_shipping` with minimum order checks), atomic checkout (`transaction.atomic()` + `select_for_update()` row locking on product stock), stock validation, and automatic cart clearing. |
| **Order Tracking & Notifications** | Unique `LK-XXXXXXXXXX` tracking numbers generated automatically, `OrderStatusHistory` audit timeline recorded on order creation/updates via Django signals, in-app `OrderNotification` inbox/unread badge, and seller product deletion `SellerNotification` alerts. |
| **Seller Hub Workspace** | Workspace-isolated dashboard (`/seller`) for creating/editing/deleting owned products, tracking stock levels, viewing orders containing the seller's items, deducting stock at checkout / restoring stock on cancellation, and advancing order fulfillment up to `shipped` (locked after `shipped`). |
| **Admin Panel (6 RBAC Sections)** | Granular permission checks via `StaffPermission` for: **1) Products & Inventory** (CRUD, variations, categories, low-stock flags, auto-hide out-of-stock, unrestricted seller product deletion with mandatory reason notice); **2) Orders & Fulfillment** (status updates, printable HTML/JSON invoice/packing/label documents, return & refund processing with restock option); **3) CRM** (customer listing, VIP tiering, password resets, account blocking, review moderation, support inquiry replies); **4) Marketing** (coupons, flash sales, abandoned cart detection & email reminders); **5) Analytics** (revenue/profit/AOV metrics by date window + CSV tax/financial export); **6) Store Settings & Staff** (CMS copy, announcement bar, payment/shipping toggles, sub-admin role creation). |

### Partially Implemented / Limitations

- **Online Payment Processing:** Checkout records `payment_method` (`COD` or `credit`) and Store Settings exposes display flags (`payment_cod_enabled`, `payment_card_enabled`, `payment_upi_enabled`, `payment_wallet_enabled`), while `CheckoutSerializer` validates `('COD', 'credit')`. **No external payment gateway (Stripe, Razorpay, PayPal, or webhook handler) is integrated** — payment selection records the choice without live card authorization.
- **Database Migrations on Vercel:** Vercel builds deploy Python/React bundles without running `manage.py migrate` automatically; schema migrations must be executed manually against the configured MySQL database.
- **Frontend Automated Test Suite:** Backend API coverage exists in `backend/store/tests.py` (`32` Django tests), while the frontend currently relies on ESLint, Vite production builds, and browser checks rather than a Jest/Vitest unit test suite.
- **API Schema / Swagger:** OpenAPI / Swagger UI is not installed; API endpoints are documented below directly from `backend/store/urls.py`, `views.py`, `admin_views.py`, and `serializers.py`.

### Planned / Not Present

- Live payment gateway checkout & webhooks (Stripe / Razorpay).
- Server-side wishlist persistence (currently stored client-side in `localStorage`).
- Automated CI/CD pipeline for running backend migrations and frontend tests on push.
- Background task queue (Redis / Celery is **not** required or configured; email dispatch runs synchronously with a configurable HTTPS API fallback).

---

## Technology Stack

### Backend
- **Python 3.13** (`backend/.python-version`)
- **Django 6.0.3** — Core web framework, ORM, authentication, signals, migrations
- **Django REST Framework 3.17.1** — Function-based `@api_view` endpoints, serializers, pagination
- **djangorestframework_simplejwt 5.5.1** — Stateless Bearer JWT authentication (`60m` access, `1d` refresh)
- **django-cors-headers 4.9.0** — Origin allowlisting for React client communication
- **Pillow 12.2.0** — Image field handling
- **python-dotenv 1.2.2** — `.env` environment loading
- **WhiteNoise 6.12.0** — Compressed static file serving
- **Gunicorn 26.0.0** — Production WSGI server option (alongside Vercel Python runtime)

### Frontend
- **React 19.2.6** & **React DOM 19.2.6** — UI component architecture
- **React Router DOM 7.15.1** — Client-side routing via `HashRouter`
- **SWR 2.4.2** — Client caching dependency
- **Lucide React 1.18.0** — UI iconography
- **Vite 8.0.12** & **@vitejs/plugin-react 6.0.1** — Dev server and production bundler

### Database & Media Storage
- **MySQL (`PyMySQL 1.2.3`)** — Production relational database (`django.db.backends.mysql`)
- **SQLite (`:memory:`)** — Isolated fast test database configured in `backend/backend/test_settings.py`
- **Cloudinary (`cloudinary 1.47.0`, `django-cloudinary-storage 0.3.0`)** — Persistent product media storage when `CLOUDINARY_URL` is configured

### External Integrations & Tooling
- **Transactional Email (`backend/store/services.py`):** Supports standard SMTP (e.g., Brevo SMTP / Resend SMTP / Mailtrap) and falls back to **Brevo HTTPS API** (`https://api.brevo.com/v3/smtp/email`) or **Resend HTTPS API** (`https://api.resend.com/emails`) via Python's `urllib.request`, plus `console.EmailBackend` in `DEBUG=True`.
- **Linting:** ESLint 10 (`@eslint/js`, `eslint-plugin-react-hooks`, `eslint-plugin-react-refresh`).

---

## Project Directory Structure

```text
Ecommerce Website/
├── backend/
│   ├── backend/
│   │   ├── settings.py            # Core Django, MySQL, JWT, CORS, Cloudinary & email settings
│   │   ├── test_settings.py       # In-memory SQLite + locmem email overrides for running tests
│   │   ├── urls.py                # Root URL routing (/admin/ and /api/)
│   │   ├── wsgi.py / asgi.py      # WSGI / ASGI entry points
│   ├── store/
│   │   ├── migrations/            # Schema migrations (0001_initial through 0015_userprofile_email_otp...)
│   │   ├── admin.py               # Django admin registrations
│   │   ├── admin_views.py         # 6-section RBAC Admin Panel endpoints, reviews, coupons & support
│   │   ├── apps.py                # App config registering store.signals
│   │   ├── models.py              # 17 relational models (Catalog, Orders, Cart, CRM, Addresses, Settings)
│   │   ├── serializers.py         # Validation, auth payloads, order/product/address serializers
│   │   ├── services.py            # Order tracking, notifications, email/OTP verification & password reset
│   │   ├── signals.py             # pre_save / post_save hooks on Order status transitions
│   │   ├── tests.py               # Automated Django API & workflow test suite (32 tests)
│   │   ├── urls.py                # All /api/* route mappings
│   │   └── views.py               # Storefront, Auth/OTP, Cart, Orders, Seller Hub & Address views
│   ├── media/product/             # Local development product image assets
│   ├── .env.example               # Documented backend environment variable template
│   ├── .python-version            # Python version pin (3.13)
│   ├── ISSUE_AUDIT.md             # Internal backend audit notes
│   ├── VERCEL_DEPLOYMENT.md       # Backend/frontend dual-Vercel deployment guide
│   ├── manage.py                  # Django CLI entrypoint
│   └── requirements.txt           # Pinned Python dependencies
│
├── frontend/
│   ├── public/                    # Public static assets & _redirects
│   ├── src/
│   │   ├── components/
│   │   │   ├── admin/             # AdminSection1Products .. AdminSection6Settings
│   │   │   ├── AdminRouter.jsx    # Route guard restricting staff/admin routes
│   │   │   ├── DeliveryAddressSection.jsx  # Reusable Address CRUD & Checkout picker
│   │   │   ├── Footer.jsx / NavBar.jsx / ProductCard.jsx / ProductImage.jsx
│   │   │   ├── PrivateRouter.jsx  # Route guard requiring JWT access token
│   │   │   └── SkeletonLoader.jsx / ScrollToTop.jsx
│   │   ├── context/
│   │   │   ├── CardContext.jsx         # Cart state & server synchronization
│   │   │   ├── NotificationContext.jsx # Unread order notifications state
│   │   │   └── ToastContext.jsx        # Global toast banner queue
│   │   ├── pages/                 # Route views (ProductList, ProductDetails, CartPage,
│   │   │                          # CheakoutPage, OrderTracking, Profile, SellerHub,
│   │   │                          # AdminPanel, AdminLogin, Login, SignupPage,
│   │   │                          # ForgotPassword, ResetPassword, VerifyEmail, etc.)
│   │   ├── static/                # DesignSystem.css tokens + per-page/component stylesheets
│   │   ├── utils/                 # api.js, auth.js, passwordStrength.js, usePageTitle.js, watchlist.js
│   │   ├── App.jsx                # Root layout, HashRouter & CustomerRoute / NonAdminRoute guards
│   │   └── main.jsx               # React entry mount
│   ├── index.html
│   ├── package.json               # Frontend dependencies & Vite scripts
│   ├── UI_UX_AUDIT.md             # Internal UI/UX notes
│   ├── vercel.json                # SPA fallback rewrite rule
│   └── vite.config.js             # Vite React plugin config
│
├── .gitignore
└── README.md
```

---

## Local Installation & Setup

### Prerequisites

- **Python** 3.11+ (tested with Python 3.13 per `backend/.python-version`)
- **Node.js** 18+ and **npm**
- **MySQL Server** 8.0+ (local or managed cloud MySQL instance)
- **Git**

### 1. Clone the Repository

```powershell
git clone https://github.com/AchutaKumar/E-commerce.git
cd "E-commerce"
```

### 2. Backend Setup (Windows PowerShell)

```powershell
cd backend

# Create and activate a virtual environment
python -m venv .venv
.\.venv\Scripts\Activate.ps1

# Install Python dependencies
pip install -r requirements.txt

# Copy environment template and fill in your local values
Copy-Item .env.example .env
```

<details>
<summary>macOS / Linux equivalent commands</summary>

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

</details>

Create a MySQL database matching `DB_NAME` in `backend/.env`:

```sql
CREATE DATABASE loyalkart_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

Apply Django migrations, create an admin superuser, and start the API server:

```powershell
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

The backend API runs at `http://127.0.0.1:8000`.

### 3. Frontend Setup (New Terminal Window)

```powershell
cd frontend
npm install
```

Create `frontend/.env` pointing to your local Django server:

```env
VITE_DJANGO_BASE_URL=http://127.0.0.1:8000
```

Start the Vite development server:

```powershell
npm run dev
```

Open `http://localhost:5173` in your browser.

---

## Environment Variables

A complete backend template lives at [`backend/.env.example`](backend/.env.example). Never commit `.env` files containing live keys or passwords.

### Backend (`backend/.env`)

| Category | Variable | Description | Example / Default |
| :--- | :--- | :--- | :--- |
| **Django Core** | `SECRET_KEY` | **Required.** Cryptographic signing key (`ImproperlyConfigured` if omitted). | `replace-with-strong-random-key` |
| | `DEBUG` | Enable debug mode & console email fallback locally. | `true` (dev) / `false` (prod) |
| | `ALLOWED_HOSTS` | Comma-separated allowed hostnames (`VERCEL_URL` & `VERCEL_PROJECT_PRODUCTION_URL` are appended automatically on Vercel). | `localhost,127.0.0.1` |
| | `CORS_ALLOWED_ORIGINS` | Additional trusted frontend origins appended to built-in local/Vercel defaults. | `http://localhost:5173` |
| **Security** | `SECURE_SSL_REDIRECT` | Redirect HTTP to HTTPS at Django layer. | `false` (dev) |
| | `SESSION_COOKIE_SECURE` | Send session cookie over HTTPS only. | `false` (defaults `not DEBUG`) |
| | `CSRF_COOKIE_SECURE` | Send CSRF cookie over HTTPS only. | `false` (defaults `not DEBUG`) |
| | `SECURE_HSTS_SECONDS` | HTTP Strict Transport Security duration in seconds. | `0` |
| | `TRUST_PROXY_SSL_HEADER` | Honor `X-Forwarded-Proto: https` (auto-enabled when `VERCEL=true`). | `false` |
| **Database** | `DB_NAME` | **Required.** MySQL schema name. | `ecommerce_db` |
| | `DB_USER` | **Required.** MySQL username. | `root` |
| | `DB_PASSWORD` | **Required.** MySQL password. | — |
| | `DB_HOST` | **Required.** MySQL hostname or IP. | `127.0.0.1` |
| | `DB_PORT` | **Required.** MySQL port. | `3306` |
| **Media** | `CLOUDINARY_URL` | Enables `MediaCloudinaryStorage` for persistent product uploads. | `cloudinary://<key>:<secret>@<cloud>` |
| **Email & Auth** | `EMAIL_HOST` | SMTP relay host (auto-detects `smtp-relay.brevo.com` if user ends with `@smtp-brevo.com`). | `smtp-relay.brevo.com` |
| | `EMAIL_PORT` | SMTP server port. | `587` |
| | `EMAIL_USE_TLS` / `EMAIL_USE_SSL` | Transport encryption mode (`SSL` defaults true if port `465`). | `true` / `false` |
| | `EMAIL_HOST_USER` / `EMAIL_HOST_PASSWORD` | SMTP login credentials. | — |
| | `BREVO_API_KEY` | Brevo Transactional Email HTTPS API key fallback (`https://api.brevo.com/v3/smtp/email`). | — |
| | `RESEND_API_KEY` | Resend HTTPS API key fallback (`https://api.resend.com/emails`). | — |
| | `DEFAULT_FROM_EMAIL` | Sender address used on OTP, reset, and notification emails. | `LoyalKart <noreply@loyalkart.com>` |
| | `FRONTEND_URL` | Base origin for email reset/verification links. | `http://localhost:5173` |
| | `REQUIRE_EMAIL_VERIFICATION` | Blocks login until `email_verified=True` when `EMAIL_HOST` is configured. | `false` |
| | `PASSWORD_RESET_TIMEOUT` | Expiry window for password reset & verification tokens (seconds). | `3600` |

### Frontend (`frontend/.env`)

| Variable | Description | Default |
| :--- | :--- | :--- |
| `VITE_DJANGO_BASE_URL` | Local/staging API base URL when running Vite dev mode (`import.meta.env.PROD === false`). | `http://127.0.0.1:8000` |

---

## API Documentation

All endpoints are mounted under `/api/`. Authenticated routes require:

```http
Authorization: Bearer <access_token>
```

### 1. Authentication, Signup OTP & Password Reset

| Method | Endpoint | Auth | Purpose & Key Payload |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/register/` | `AllowAny` | Registers user (`username`, `email`, `password`, `password2`, optional `phone_number`, `is_seller`, `store_name`), issues 6-digit OTP & emails verification code/link. Returns `201 Created` with `otp_sent`, `email_verification_sent`, `email`, `user`. |
| `POST` | `/api/verify-email/otp/confirm/` | `AllowAny` | Verifies `{ email, otp }`. Activates user, marks `email_verified=True`, and returns auto-login `access` + `refresh` JWTs and role metadata. `400` on wrong/expired/locked OTP. |
| `POST` | `/api/verify-email/otp/resend/` | `AllowAny` | Re-issues and emails a fresh 6-digit OTP for `{ email }` (enforces `25s` cooldown → `429`, unknown email → `404`, already verified → `400`). |
| `POST` | `/api/verify-email/confirm/` | `AllowAny` | Confirms tokenized email link `{ uid, token }`, clears pending OTP, marks `email_verified=True`, and returns auto-login JWT payload. |
| `POST` | `/api/verify-email/resend/` | `IsAuthenticated` | Resends verification email + OTP for logged-in unverified account (`503` if email provider not configured). |
| `POST` | `/api/login/` | `AllowAny` | Accepts `{ username, password }` where `username` matches username **or** case-insensitive email. Returns JWT tokens + `is_staff`, `is_superuser`, `is_seller`, `email_verified`, `permissions`. Blocks `is_blocked` users (`401`/`403`). |
| `POST` | `/api/token/refresh/` | `AllowAny` | Refreshes JWT access token via `{ refresh }`. |
| `POST` | `/api/password-reset/` | `AllowAny` | Sends time-limited password reset email for active `{ email }` (`404` if no active account matches; `503` if mail delivery unavailable). |
| `POST` | `/api/password-reset/confirm/` | `AllowAny` | Validates `{ uid, token, new_password, confirm_password }`, updates password, and returns auto-login JWT payload. |
| `GET, PUT` | `/api/profile/` | `IsAuthenticated` | Retrieves or updates user profile (`username`, `email`, `phone_number`). Changing `email` resets `email_verified=False`. Rejects privilege fields like `is_staff`. |

### 2. Storefront Catalog, Reviews & Support

| Method | Endpoint | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/products/` | `AllowAny` | Paginated catalog (`12`/page; `page_size` up to `50`). Supports `?q=`, `?category=`, `?tag=`. Auto-hides out-of-stock products when `StoreSettings.auto_hide_out_of_stock` is enabled. |
| `GET` | `/api/products/<pk>/` | `AllowAny` | Single product detail with category, seller label, variations, and increments `views_count`. |
| `POST` | `/api/products/create/` | `IsAuthenticated` | Creates product (`IsAdminUser` or Seller). Enforces persistent Cloudinary storage when not in `DEBUG`. |
| `GET, POST` | `/api/products/<product_pk>/reviews/` | `GET: AllowAny`, `POST: IsAuthenticated` | Lists approved product reviews or creates a customer rating (`1–5`) and comment. |
| `GET` | `/api/category/` | `AllowAny` | Lists all categories (`id`, `name`, `slug`, `parent`, `collection_tag`). |
| `GET` | `/api/store-config/` | `AllowAny` | Public storefront settings (hero copy, banner, active flash sales, payment/shipping flags). |
| `POST` | `/api/coupons/validate/` | `IsAuthenticated` | Validates `{ code, subtotal }` and calculates discount amount for checkout. |
| `POST` | `/api/support-inquiries/` | `AllowAny` | Submits customer inquiry (`name`, `email`, `subject`, `message`). |

### 3. Delivery Addresses

| Method | Endpoint | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET, POST` | `/api/addresses/` | `IsAuthenticated` | Lists caller's saved addresses (`-is_default`, `-updated_at`) or creates a new `DeliveryAddress` (automatically marks first address as `is_default=True`; validates mobile & PIN). |
| `GET, PUT, PATCH, DELETE` | `/api/addresses/<pk>/` | `IsAuthenticated` | Owner-scoped read, edit, or delete (`DELETE` promotes the next remaining address to `is_default=True` if the deleted address was default). |
| `POST, PATCH` | `/api/addresses/<pk>/set-default/` | `IsAuthenticated` | Atomically sets target address as default and clears previous default flags for the user. |

### 4. Cart, Orders & Notifications

| Method | Endpoint | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/cart/` | `IsAuthenticated` | Returns caller's cart items and total. |
| `POST` | `/api/cart/add/` | `IsAuthenticated` | Adds `{ product_id, quantity }` (`quantity > 0`, checks stock). |
| `POST` | `/api/cart/update/` | `IsAuthenticated` | Updates `{ item_id, quantity }` against available stock. |
| `POST` | `/api/cart/remove/` | `IsAuthenticated` | Removes `{ item_id }` from caller's cart. |
| `POST` | `/api/orders/create/` | `IsAuthenticated` | Validates `{ name, address, phone, payment_method, coupon_code? }`, locks stock via `select_for_update()`, creates `Order` + `OrderItem` rows, deducts stock, clears cart, and returns `order_id` + `tracking_number` (`201 Created`). |
| `GET` | `/api/orders/` | `IsAuthenticated` | Lists caller's own orders (`OrderSerializer`). |
| `GET` | `/api/orders/<pk>/` | `IsAuthenticated` | Retrieves single order detail + status timeline + line items (owner or staff only). |
| `GET` | `/api/orders/track/` | `AllowAny` (`tracking_number` query) | Public lookup by `?tracking_number=LK-...` returning sanitized tracking timeline without exposing customer street address or phone. |
| `POST, PATCH` | `/api/orders/<pk>/status/` | `IsAdminUser` | Updates order tracking status/carrier/estimated delivery/note and restores stock when cancelling. |
| `GET` | `/api/notifications/` | `IsAuthenticated` | Lists order notifications + `unread_count` for the signed-in user. |
| `POST` | `/api/notifications/read/` | `IsAuthenticated` | Marks notifications read (`{ notification_id }` or all). |

### 5. Seller Hub APIs

| Method | Endpoint | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET, POST` | `/api/seller/products/` | `IsAuthenticated` | Lists seller's own products + unread `admin_notices`, or uploads a new seller product (`POST` also enables `is_seller=True` on profile). |
| `GET, PUT, PATCH, DELETE` | `/api/seller/products/<pk>/` | `IsAuthenticated` | Owner-scoped product edit or deletion (`400` on DELETE if referenced by orders). |
| `POST` | `/api/seller/notifications/read/` | `IsAuthenticated` | Dismisses admin deletion notice (`{ notice_id }` or all). |
| `GET` | `/api/seller/orders/` | `IsAuthenticated` | Lists orders containing at least one product owned by the seller (showing seller-scoped item breakdown). |
| `POST, PATCH` | `/api/seller/orders/<pk>/status/` | `IsAuthenticated` | Advances order containing seller's product (`pending` → `processing` → `shipped` → `cancelled`). **Locked once order status reaches `shipped` or beyond.** |

### 6. Admin Panel RBAC APIs (`/api/admin/...`)

All `/api/admin/...` endpoints require `IsAuthenticated` + `is_staff=True` plus the corresponding `StaffPermission` flag (`is_superuser` bypasses individual flags):

- **Catalog & Inventory (`can_manage_products`):** `GET /api/admin/catalog/`, `POST /api/admin/catalog/products/`, `PATCH/PUT/DELETE /api/admin/catalog/products/<pk>/` (unrestricted deletion requires `{ "reason": "..." }`, snapshots `product_name` on historical `OrderItem`s, notifies + emails seller), `POST /api/admin/catalog/products/<product_pk>/variations/`, `PATCH/DELETE /api/admin/catalog/variations/<pk>/`, `GET/POST /api/admin/catalog/categories/`, `PATCH/DELETE /api/admin/catalog/categories/<pk>/`.
- **Fulfillment & Returns (`can_manage_orders`):** `GET /api/admin/orders/<pk>/document/?type=invoice|packing_slip|label`, `GET/POST /api/admin/returns/`, `PATCH /api/admin/returns/<pk>/` (full/partial refund + optional stock restoration).
- **CRM (`can_manage_customers`):** `GET /api/admin/customers/`, `PATCH /api/admin/customers/<pk>/` (VIP tier toggle, block/unblock, password reset dispatch), `GET /api/admin/crm/feedback/`, `PATCH/DELETE /api/admin/crm/reviews/<pk>/`, `PATCH /api/admin/crm/inquiries/<pk>/`.
- **Marketing (`can_manage_marketing`):** `GET/POST /api/admin/marketing/coupons/`, `PATCH/DELETE /api/admin/marketing/coupons/<pk>/`, `GET/POST /api/admin/marketing/flash-sales/`, `PATCH/DELETE /api/admin/marketing/flash-sales/<pk>/`, `GET /api/admin/marketing/abandoned-carts/`, `POST /api/admin/marketing/abandoned-carts/<cart_id>/remind/`.
- **Analytics (`can_view_analytics`):** `GET /api/admin/analytics/?days=30`, `GET /api/admin/analytics/export/`.
- **Store Settings & Staff (`can_manage_settings` / `is_superuser`):** `GET/PUT/PATCH /api/admin/settings/`, `GET/POST /api/admin/staff/`, `PATCH/DELETE /api/admin/staff/<pk>/` (`staff` management requires superuser).

---

## Database Architecture

Configured for **MySQL** (`django.db.backends.mysql`) in `backend/backend/settings.py`. All 17 domain models live in `backend/store/models.py`:

| Model | Key Fields & Constraints | Relationships & Ownership |
| :--- | :--- | :--- |
| `UserProfile` | `phone_number`, `is_seller`, `store_name`, `email_verified`, `email_otp_hash`, `email_otp_expires_at`, `email_otp_attempts`, `customer_tier` (`standard`/`vip`), `is_blocked` | `OneToOneField(User, CASCADE)` |
| `DeliveryAddress` | `full_name`, `mobile_number`, `alternate_mobile_number`, `house_flat_building`, `apartment_society`, `street_road`, `area_locality`, `landmark`, `country`, `state`, `city`, `district`, `pin_code`, `address_type`, `is_default` | `ForeignKey(User, related_name='delivery_addresses', CASCADE)` |
| `Category` | `name` (`unique`), `slug` (`unique`), `collection_tag` | Self-referential `parent` (`SET_NULL`) |
| `Product` | `name`, `price`, `stock`, `low_stock_threshold`, `hide_when_out_of_stock`, `image`, `video_url`, `tags`, `views_count` | `Category` (`PROTECT`), optional `seller` (`User`, `SET_NULL`) |
| `ProductVariation` | `sku`, `size`, `color`, `material`, `price_adjustment`, `stock` | `Product` (`related_name='variations', CASCADE`) |
| `Cart` / `CartItem` | `Cart.created_at`; `CartItem.quantity` | `Cart` → `User` (`CASCADE`); `CartItem` → `Cart`, `Product` (`CASCADE`) |
| `Order` | `total_amount`, `shipping_name`, `shipping_address`, `phone_number`, `payment_method`, `status`, `tracking_number` (`unique`), `carrier`, `estimated_delivery`, `coupon_code`, `discount_amount`, `shipping_fee`, `tax_amount` | `ForeignKey(User, CASCADE, null=True)` |
| `OrderItem` | `product_name` (snapshot for deleted products), `quantity`, `price` | `Order` (`related_name='item', CASCADE`), `Product` (`PROTECT, null=True`) |
| `OrderStatusHistory` | `status`, `note`, `location`, `created_at` | `Order` (`related_name='status_history', CASCADE`) |
| `OrderNotification` | `status`, `title`, `message`, `is_read`, `created_at` | `User` (`CASCADE`), `Order` (`CASCADE`) |
| `SellerNotification` | `product_name`, `reason`, `deleted_by`, `is_read` | `User` (`related_name='seller_notifications', CASCADE`) |
| `ReturnRequest` | `reason`, `status`, `refund_amount`, `restocked`, `admin_note` | `Order` (`related_name='return_requests', CASCADE`) |
| `ProductReview` | `rating`, `comment`, `is_approved`, `admin_reply` | `Product` (`CASCADE`), `User` (`CASCADE`) |
| `SupportInquiry` | `name`, `email`, `subject`, `message`, `status`, `admin_reply` | Optional `User` (`SET_NULL`) |
| `Coupon` / `FlashSale` | `Coupon.code` (`unique`), `discount_type`, `discount_value`, `min_order_amount`, `expires_at`; `FlashSale.discount_percent`, `starts_at`, `ends_at` | `FlashSale` → optional `Category` (`SET_NULL`) |
| `StoreSettings` | Singleton (`pk=1`) CMS copy, payment toggles, shipping rates, `tax_rate_percent`, `auto_hide_out_of_stock` | Global singleton |
| `StaffPermission` | `role_label`, `can_manage_products`, `can_manage_orders`, `can_manage_customers`, `can_manage_marketing`, `can_view_analytics`, `can_manage_settings` | `OneToOneField(User, related_name='staff_permission', CASCADE)` |

---

## Security

### Implemented Protections

- **JWT Bearer Authentication:** `SimpleJWT` with `60`-minute access tokens, `1`-day refresh tokens, and user-block validation inside `MyTokenObtainPairSerializer` & `build_auth_response_for_user`.
- **OTP Storage & Lockout:** 6-digit email verification OTPs are generated via `secrets.randbelow`, stored as Django hashes (`make_password`), automatically expire after `10` minutes, lock out after `5` wrong attempts, and enforce a `25`-second resend cooldown.
- **Registration Integrity:** Case-insensitive duplicate email/username checks, Django server-side password complexity validation, plus client-side live password strength meter (`passwordStrength.js`).
- **Origin Poisoning Defense:** `resolve_frontend_origin` validates incoming `Origin` headers against `CORS_ALLOWED_ORIGINS` and `FRONTEND_URL` before embedding links in password reset and email verification emails.
- **Tenant & Role Isolation:** Cart mutations, orders, order notifications, delivery addresses, and seller products strictly scope queries to `req.user`. `SellerHub` actions lock order updates after `shipped`; `/api/admin/*` endpoints validate `is_staff` + `StaffPermission` flags (`profile/` updates ignore `is_staff`/`is_seller` tampering).
- **Concurrency & Referential Integrity:** Order creation uses `transaction.atomic()` + `Product.objects.select_for_update()` to prevent overselling; `OrderItem` uses `on_delete=PROTECT` plus `product_name` historical snapshotting.
- **HTTP Headers & Validation:** `X_FRAME_OPTIONS = 'DENY'`, `SECURE_CONTENT_TYPE_NOSNIFF = True`, `Strict-Origin-When-Cross-Origin` referrer policy, phone/PIN regex validation, and `escape()` HTML sanitization on transactional emails.

### Security Recommendations for Future Hardening

- **API Rate Limiting:** Add DRF `DEFAULT_THROTTLE_CLASSES` / `AnonRateThrottle` across login, registration, OTP, and password-reset endpoints to complement per-account OTP lockout & resend cooldowns.
- **Token Revocation:** Enable `ROTATE_REFRESH_TOKENS` + `rest_framework_simplejwt.token_blacklist` if immediate session revocation on sign-out or password compromise is required.

---

## Testing

### Backend Automated Test Suite

The backend test suite (`backend/store/tests.py`) uses Django's `APITestCase` with an isolated in-memory SQLite database and `locmem` email backend configured in [`backend/backend/test_settings.py`](backend/backend/test_settings.py).

Run the complete test suite:

```powershell
cd backend
.\.venv\Scripts\python.exe manage.py test --settings=backend.test_settings -v 2
```

Verified result: **32 tests passing** covering catalog pagination, cart mutations & ownership isolation, atomic stock deduction/restoration & checkout rollback, order tracking & signal notifications, seller upload/status limits, unrestricted admin deletion with seller notices, 6-section Admin RBAC, secure registration + 6-digit OTP verification/cooldowns/lockout, password reset Origin protection, Brevo fallback dispatch, and Delivery Address CRUD/default promotion.

### Frontend Lint & Build Verification

```powershell
cd frontend
npx eslint src
npm run build
```

Verified result: `vite build` builds cleanly into `frontend/dist/` with `0` ESLint errors reported when verified. (No automated Jest/Vitest frontend unit test suite is configured yet.)

---

## Deployment

LoyalKart deploys as **two separate Vercel projects** sharing one Git repository (see [`backend/VERCEL_DEPLOYMENT.md`](backend/VERCEL_DEPLOYMENT.md)):

1. **Backend Vercel Project (`Root Directory: backend`, Framework Preset: `Django`)**
   - Configure `SECRET_KEY`, `DEBUG=false`, remote MySQL `DB_*` variables (accessible from dynamic Vercel IPs), `CLOUDINARY_URL`, `CORS_ALLOWED_ORIGINS`, `FRONTEND_URL`, and `BREVO_API_KEY` / `RESEND_API_KEY` / `EMAIL_*` variables.
   - Because cloud serverless platforms often block outbound SMTP ports (`587`/`465`), configure `BREVO_API_KEY` or `RESEND_API_KEY` so `services.py` dispatches transactional emails over HTTPS cleanly.
   - **Important:** Run Django migrations manually against the remote MySQL database whenever new migrations are pushed:
     ```powershell
     cd backend
     .\.venv\Scripts\python.exe manage.py migrate
     ```
2. **Frontend Vercel Project (`Root Directory: frontend`, Framework Preset: `Vite`)**
   - Uses `frontend/vercel.json` SPA rewrites (`/(.*) -> /index.html`).
   - Production API URL in [`frontend/src/utils/api.js`](frontend/src/utils/api.js) points to `https://loyal-kart.vercel.app`.

---

## Screenshots

No screenshot files are currently tracked inside the repository. To display project visuals on GitHub, capture screenshots under `docs/screenshots/` and enable links such as:

```markdown
### Storefront Catalog
![Storefront Catalog](docs/screenshots/catalog.png)

### Checkout & Saved Delivery Addresses
![Checkout Delivery Addresses](docs/screenshots/checkout-addresses.png)

### Signup Email OTP Verification
![Signup OTP Verification](docs/screenshots/signup-otp.png)

### Seller Hub & 6-Section Admin Panel
![Admin Panel](docs/screenshots/admin-panel.png)
```

---

## Contributing

1. Fork the repository on GitHub.
2. Create a focused feature branch (`git checkout -b feature/your-change`).
3. Follow the existing project conventions (`DesignSystem.css` CSS tokens for frontend UI; serializer validation & `transaction.atomic()` for backend mutations).
4. Verify your changes before opening a pull request:
   ```powershell
   cd backend; .\.venv\Scripts\python.exe manage.py test --settings=backend.test_settings -v 2
   cd ..\frontend; npm run lint; npm run build
   ```
5. Commit cleanly without staging `.env` secrets or build outputs (`dist/`, `.venv/`, `node_modules/`), then submit a Pull Request describing the scope and verification performed.

---

## License

No `LICENSE` file is currently present in this repository. Add a `LICENSE` file (such as MIT or Apache-2.0) to define usage and distribution terms before public release.
