# HerdLink platform

Малчны хяналтын систем: React PWA + Cloudflare Workers (Hono) + D1 + Durable Objects.

```
apps/web         React + Vite PWA (Нүүр, Мал, Ус, Тохиргоо)
apps/api         Hono API + FarmHub Durable Object, wrangler.jsonc
  src/db/schema.ts   D1 хүснэгтүүд (Drizzle)
  migrations/        SQL migration
packages/shared  web ба api хоёулаа хэрэглэдэг төрөл, zod schema, дохиоллын дүрэм
scripts/sim-gateway.ts  хуурамч gateway (туршилтад)
```

## Архитектур

- Нэг Worker: `/api/*` нь API, бусад нь `apps/web/dist`-ийн статик файл (нэг домэйн, CORS хэрэггүй).
- **FarmHub** (аж ахуй бүрт нэг Durable Object): шууд төлөв, сүүлийн 48 цагийн түүхий өгөгдөл, босгын шалгалт → дохиолол,
  апп руу WebSocket, gateway-ийн командын дараалал, 5 минут тутам `readings_5m` руу нэгтгэл, 15 минут мэдээлэл ирэхгүй бол "Холболт тасарсан".
- **D1**: хэрэглэгч, session, аж ахуй, гишүүд (эзэн/туслах), мал, төхөөрөмж, дохиолол, команд, нэгтгэсэн өгөгдөл.
- Нэвтрэлт: утас + нууц үг (PBKDF2-SHA256), HttpOnly session cookie. Өөрчлөх хүсэлт бүр `application/json` байх ёстой (CSRF).
- Gateway: `POST /api/ingest` `Authorization: Bearer hlg_…` → хариунд хүлээгдэж буй командууд; дараагийн илгээлтэд `acks`.

## Хөгжүүлэлт

```bash
npm install
npm run db:migrate:local
npm run build                      # apps/web/dist (Worker үүнийг түгээнэ)
npm run dev                        # API :8787, Vite :5173 (/api-г :8787 руу дамжуулна)
npm test
```

Апп-д бүртгүүлээд **Тохиргоо → Шинэ gateway холбох** дээр токен авч:

```bash
npm run sim -- --url http://localhost:8787 --token hlg_... --scenario water-low   # normal | water-low | fence-cut
```

## Байршуулах (Cloudflare)

```bash
npx wrangler login                 # нэг удаа
npm run db:migrate:remote          # schema өөрчлөгдсөн бол
npm run deploy                     # web build + wrangler deploy
```

Schema өөрчлөхдөө: `apps/api/src/db/schema.ts` засаад `npm run db:generate --workspace @herdlink/api`.

## Дараагийн алхмууд

- Web Push мэдэгдэл (VAPID), SMS нөөц суваг
- Дэлгүүр / модуль идэвхжүүлэх (`FarmHub.modulesChanged`), QPay
- 3D хяналтын самбарыг хуучин HerdLink-ээс шилжүүлэх
- Нэвтрэх оролдлогын хязгаар (rate limit), нууц үг сэргээх
- Staging орчин, GitHub Actions
