# NexusBank

NexusBank is a NestJS and Prisma API in `backend/`. Local configuration is
centralized in this directory's ignored `.env`; `.env.example` is the safe
template. The API uses the `/api` prefix.

## Local setup

1. Copy `.env.example` to `.env` and set a private JWT secret (at least 32
   bytes), database credentials, payout fingerprint key, and Xendit sandbox
   credentials as needed.
2. Ensure PostgreSQL is running and create the `nexusbank` database. Redis
   settings are placeholders until their integration is added.
3. From `backend/`, run:

   ```powershell
   npm install
   npx prisma validate
   npx prisma generate
   npx prisma migrate dev
   npm run build
   npm run start:dev
   ```

4. Verify the public health endpoint with
   `curl.exe http://localhost:3000/api`.

The Xendit cash-in, cash-out, reconciliation, and webhook paths are documented
in [`backend/docs/XENDIT_INTEGRATION.md`](backend/docs/XENDIT_INTEGRATION.md).
Cash-in/out requires valid Xendit sandbox credentials and idempotency keys.

## Safe Git workflow

The active Git root is the parent repository (`IT-18`), so use explicit
`final_project/` paths and do not stage unrelated changes from sibling projects.
From the Git root:

```powershell
git switch -c dev-member1-Capilitan
git status --short
git check-ignore -v final_project/.env final_project/backend/.env final_project/backend/node_modules final_project/backend/dist final_project/backend/src/generated/prisma
git ls-files --error-unmatch final_project/.env
git diff --cached --name-only
git diff --cached --check
```

`git ls-files --error-unmatch` must fail because `.env` must not be tracked.
Also run the build and secret-pattern scan before staging:

```powershell
Push-Location .\final_project\backend
npx prisma validate
npx prisma generate
npm run build
Pop-Location
rg -l -i "(xnd_[A-Za-z0-9_-]{8,}|sk_live_[A-Za-z0-9_-]{8,}|-----BEGIN .*PRIVATE KEY-----)" .\final_project\backend\src .\final_project\backend\prisma
```

Stage only this project’s intended files (never use `git add -A` in the parent
repository while unrelated projects are present), inspect the staged diff, then
commit and push:

```powershell
git add final_project/.env.example final_project/.gitignore final_project/README.md `
  final_project/backend/.gitignore final_project/backend/README.md `
  final_project/backend/package.json final_project/backend/package-lock.json `
  final_project/backend/prisma.config.ts final_project/backend/prisma7.config.ts `
  final_project/backend/src/app.module.ts final_project/backend/src/main.ts `
  final_project/backend/src/prisma/prisma.service.ts `
  final_project/backend/src/scripts/seed.ts final_project/backend/src/scripts/bootstrap-admin.ts `
  final_project/backend/src/xendit/xendit.service.ts `
  final_project/backend/src/xendit/webhooks.controller.ts
git status --short
git diff --cached --name-only
git diff --cached --check
git diff --cached
git commit -m "Configure centralized NexusBank environment"
git push -u origin dev-member1-Capilitan
```

If credentials have ever been committed or shared, revoke/rotate them before
pushing. Do not copy real provider keys into `.env.example`.
