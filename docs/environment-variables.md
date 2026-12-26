# Environment Variables

This document is a reference for all environment variables defined in [`.env.example`](../.env.example).

To get started locally, copy `.env.example` to `.env` and fill in the required values:

```bash
cp .env.example .env
```

After copying `.env.example`, either clear `DIRECT_URL` if you do not use it, or set it to the direct connection string for the same database as `DATABASE_URL` (`prisma.config.ts` prefers `DIRECT_URL` when set).

> **Security note:** Never commit `.env` or real credentials, API keys, or secrets to version control. Use placeholder values only in documentation.

---

## Database

Used by Prisma ORM, database migrations, and maintenance scripts.

| Variable | Description | Required | Example |
| --- | --- | --- | --- |
| `DATABASE_URL` | Primary PostgreSQL connection URL used by Prisma (`lib/prisma.ts`, `prisma.config.ts`). | Yes | `postgresql://user:password@localhost:5432/linkid` |
| `DIRECT_URL` | Direct PostgreSQL connection URL (bypassing connection poolers). Used as a fallback/preferred direct connection by `prisma.config.ts` and database scripts. | No | `postgresql://user:password@localhost:5432/linkid` |

---

## Authentication (NextAuth)

Used by NextAuth.js for session management and authentication callbacks.

| Variable | Description | Required | Example |
| --- | --- | --- | --- |
| `NEXTAUTH_SECRET` | Secret key used by NextAuth.js to sign and encrypt session tokens. Generate with `openssl rand -base64 32`. | Yes | `your-secret-here` |
| `NEXTAUTH_URL` | Canonical base URL of the application. Used by NextAuth.js, `app/api/profile/preview/route.ts`, and email links in `lib/email.ts`. | Yes | `http://localhost:3000` |

---

## OAuth Providers

Configured in `lib/auth.ts`. Each provider is enabled only when both its client ID and client secret are set.

| Variable | Description | Required | Example |
| --- | --- | --- | --- |
| `GOOGLE_CLIENT_ID` | Google OAuth 2.0 client ID. | No | `your-google-client-id` |
| `GOOGLE_CLIENT_SECRET` | Google OAuth 2.0 client secret. | No | `your-google-client-secret` |
| `GITHUB_CLIENT_ID` | GitHub OAuth app client ID. | No | `your-github-client-id` |
| `GITHUB_CLIENT_SECRET` | GitHub OAuth app client secret. | No | `your-github-client-secret` |

---

## Application Settings

General application configuration.

| Variable | Description | Required | Example |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_BASE_URL` | Public base URL used for QR codes (`app/dashboard/qrcode.tsx`), `app/robots.ts`, `app/sitemap.ts`, vCard (`lib/buildVCard.ts`), and resume PDF generation (`lib/generateResumePDF.tsx`). Falls back to `https://linkid.qzz.io` or `http://localhost:3000` depending on the caller. | No | `http://localhost:3000` |
| `TOKEN_EXPIRY_HOURS` | Token expiration window in hours. Listed in `.env.example` but not currently referenced in application code. | No | `24` |

---

## Email (SMTP Configuration)

Used by `lib/email.ts` to send transactional emails (such as verification emails). All four `SMTP_*` variables are required for email delivery, including registration verification (without them, registration still returns success, credentials login rejects unverified accounts, and development mode logs the verification URL as a fallback).

| Variable | Description | Required | Example |
| --- | --- | --- | --- |
| `SMTP_HOST` | SMTP server hostname. Required (along with `SMTP_PORT`, `SMTP_USER`, and `SMTP_PASS`) for email delivery, including registration verification. | For email | `smtp.gmail.com` |
| `SMTP_PORT` | SMTP server port. Required (along with `SMTP_HOST`, `SMTP_USER`, and `SMTP_PASS`) for email delivery, including registration verification. | For email | `587` |
| `SMTP_USER` | SMTP authentication username. Required (along with `SMTP_HOST`, `SMTP_PORT`, and `SMTP_PASS`) for email delivery, including registration verification. | For email | `yourname@gmail.com` |
| `SMTP_PASS` | SMTP authentication password or app password. Required (along with `SMTP_HOST`, `SMTP_PORT`, and `SMTP_USER`) for email delivery, including registration verification. | For email | `your_app_password` |
| `EMAIL_FROM` | Sender email address for outgoing emails. Defaults to `noreply@linkid.app`. | No | `yourname@gmail.com` |

---

## Email (Nodemailer Configuration)

Listed in `.env.example` for Nodemailer configuration. Currently, active email sending in `lib/email.ts` reads the `SMTP_*` and `EMAIL_FROM` variables above instead.

| Variable | Description | Required | Example |
| --- | --- | --- | --- |
| `NODEMAILER_HOST` | Nodemailer SMTP server hostname. Not currently referenced in code. | No | `smtp.gmail.com` |
| `NODEMAILER_PORT` | Nodemailer SMTP server port. Not currently referenced in code. | No | `587` |
| `NODEMAILER_SECURE` | Whether to use TLS for Nodemailer (`true`/`false`). Not currently referenced in code. | No | `false` |
| `NODEMAILER_USER` | Nodemailer authentication username. Not currently referenced in code. | No | `yourname@gmail.com` |
| `NODEMAILER_PASS` | Nodemailer authentication password or app password. Not currently referenced in code. | No | `your_app_password` |
| `NODEMAILER_FROM` | Default sender email address for Nodemailer. Not currently referenced in code. | No | `yourname@gmail.com` |

---

## Cloudinary (Avatar Uploads)

Used by `app/api/profile/avatar/route.ts` for uploading and managing user profile avatars.

| Variable | Description | Required | Example |
| --- | --- | --- | --- |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name. Required if using avatar uploads. | No | `your-cloud-name` |
| `CLOUDINARY_API_KEY` | Cloudinary API key. Required if using avatar uploads. | No | `your-api-key` |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret. Required if using avatar uploads. | No | `your-api-secret` |

---

## Redis & Rate Limiting

Used for distributed public profile caching (`lib/redis.ts`, `lib/profileCache.ts`) and distributed API rate limiting (`lib/rateLimit.ts`).

Current API rate limits (applies only to the listed routes, not all `/api/auth/*` or `/api/links/*` routes):
- `/api/auth/callback/credentials`: 5 requests/minute per IP (`auth-credentials:${ip}`, enforced in `proxy.ts`)
- `/api/username/check`: 10 requests/minute per IP (`username-check:${ip}`)
- `/api/username/create`: 10 requests/minute per IP (`username-create:${ip}`)
- Link mutations (`POST /api/links`, `PUT /api/links/[id]`, `DELETE /api/links/[id]`): 30 requests/minute per user (`link-mutate:${userId}`)

When Upstash Redis credentials are omitted, rate limiting falls back to an in-memory store for local development.

| Variable | Description | Required | Example |
| --- | --- | --- | --- |
| `REDIS_URL` | Redis connection URL for distributed public profile caching via `ioredis` (`lib/redis.ts`, `lib/profileCache.ts`). | No | `redis://localhost:6379` |
| `UPSTASH_REDIS_REST_URL` | Upstash Redis REST endpoint URL for distributed rate limiting and caching fallback. Must be paired with `UPSTASH_REDIS_REST_TOKEN`. | No | `https://your-instance.upstash.io` |
| `UPSTASH_REDIS_REST_TOKEN` | Upstash Redis REST token. Must be paired with `UPSTASH_REDIS_REST_URL`. | No | `your-upstash-redis-rest-token` |

---

## Minimal Local Development Setup

At minimum, configure the following variables in `.env` to run LinkID locally:

```env
DATABASE_URL="postgresql://user:password@localhost:5432/linkid"
NEXTAUTH_SECRET="your-secret-here"
NEXTAUTH_URL="http://localhost:3000"
```
