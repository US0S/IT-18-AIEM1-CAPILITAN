# NexusBank frontend

Nuxt 4 serves the responsive member/admin application on port `3001`.
The app preserves the original Inter, royal-blue, navy, and white visual
identity. Nuxt natively loads `frontend/.env` and exposes the configured
public runtime settings to browser code. The API URL defaults to
the production API and can be overridden with `NUXT_PUBLIC_API_BASE_URL`.
For local development, set it to `http://localhost:3000/api` in
`frontend/.env`.

## Endpoint mapping

The previous in-memory prototype routes have been removed. The active Pinia
stores use these NestJS endpoints:

| UI operation | Backend route |
| --- | --- |
| Register, sign in, sign out | `POST /auth/register`, `POST /auth/login`, `POST /auth/logout` |
| Account list and balance | `GET /accounts` |
| Xendit cash-in / cash-out | `POST /accounts/:id/cash-in`, `POST /accounts/:id/cash-out` |
| Group wallets | `GET /groupwallets`, `GET /groupwallets/:id`, `POST /groupwallets` |
| Wallet contribution and ledger | `POST /transactions`, `GET /transactions`, `GET /transactions/:id` |
| Savings vault interest | `POST /savingsvaults/:id/accrue-interest` |
| Contribution dues and payment status | `GET /contributiondues`, `POST /contributiondues`, `GET /contributiondues/:id/status`, `POST /contributiondues/:id/pay` |
| Group withdrawal request and quorum decision | `GET /withdrawalrequests`, `POST /withdrawalrequests`, `POST /withdrawalapprovals` |
| Admin lists and audit verification | `GET /users`, `/groupwallets`, `/transactions`, `/auditlogs`, `/auditlogs/verify`, `/xendit/balance` |

The backend currently has no authenticated invite-code lookup/join route. The
group UI supports creating and viewing wallets, but does not call the legacy
prototype's unsafe, user-ID-based group-membership API.

## Local development

From a PowerShell terminal, start the backend and frontend in separate windows:

```powershell
Set-Location ..\backend
npm run start:dev
```

```powershell
Set-Location ..\frontend
npm ci
npm run dev
```

Copy `frontend/.env.example` to `frontend/.env` for local runtime settings;
the example points at the local NestJS server.
The root `.env.example` contains backend settings. The auth
store uses SSR-aware cookies for token hydration. `useApi()` adds the bearer
token and a UUID `Idempotency-Key` to cash-in/out, contributions, savings
interest accrual, and withdrawal mutations. Accounts, group wallets,
contributions, ledger transactions, withdrawal quorum approvals, admin records,
Xendit status, and audit-chain verification use the real NestJS routes.

Run `npm run typecheck` and `npm run build` from this directory. The backend
must have its local PostgreSQL database and Xendit sandbox credentials
configured before exercising payment flows. Confirm the frontend at
`http://localhost:3001` and the API at `http://localhost:3000/api`.

Before pushing, inspect the complete diff (`git status --short` and
`git diff --check`), then stage only the intended project files. Do not commit
the local `.env`, generated `.nuxt`/`.output` files, dependencies, or credentials.
