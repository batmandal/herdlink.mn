# Дрон модуль

Хуудас: `apps/web/public/mod/drone.html`. Туршилтын өгөгдөл: `scripts/seed-modules/drone.mjs`.

## Малчин юу тохируулах вэ (items)

Бүгдийг «Тохиргоо» таб болон газрын зураг дээрээс нэмж, засаж, устгана.

| kind | id | data |
|---|---|---|
| `drone` | `d…` (`HLM.newId('d')`) | `{name, serial, windMax (м/с), endurance (мин)}` |
| `home` | `home` | `{name, lat, lng}`: дрон хөөрч буух бааз |
| `area` | `area` | `{name, pts: [[lat,lng]…]}`: бэлчээрийн хил (газрын зураг дээр булан бүрийг дарж зурна, ≤60 цэг) |
| `place` | `p…` | `{type: 'well'\|'camp', name, lat, lng}`: худаг, хот айл |
| `sched` | `s…` | `{name, mission, days: [0..6], time: 'HH:MM', alt, on}`: тогтмол нислэг (0 = ням) |

`mission`: `count` (сүрэг тоолох), `search` (мал хайх), `fence` (хашаа шалгах), `pasture` (бэлчээр үнэлэх).
Сүргийн тоог бүртгэлээс (`HLM.heads`) авч тоолсон дүнтэй тулгана.

## Журнал (logs)

- `flight`: нислэгийн дүн. Ихэвчлэн станц (gateway) илгээнэ. Малчин гараар нисгэсэн бол «Нислэг тэмдэглэх»-ээр оруулна (`manual: true`).
  `{mission, alt, dist (м), dur (мин), result, counts?: {sheep, goat, cattle, horse, camel}, finds?: [{l: 'ok'|'info'|'warn'|'alarm', x, sub, lat?, lng?}], cell?: 80, cells?: [[lat, lng, 0..1]…]}`
  `cells` нь бэлчээрийн өвсний нягт (зөвхөн `pasture`).
- `command`: хуудаснаас дронд илгээсэн тушаал. `{action: 'start', mission, alt, km, min, at?: [lat,lng]}` эсвэл `{action: 'rth'}`, `item` = дроны id.
  Станц холбогдоогүй (`HLM.gateway == null`) үед «Нислэг эхлүүлэх» идэвхгүй, шалтгаанаа бичнэ.

## Мэдрэгч (sensors), `<id>` = дроны item id

| түлхүүр | нэгж |
|---|---|
| `drone.batt:<id>` | % |
| `drone.lat:<id>`, `drone.lng:<id>` | градус |
| `drone.alt:<id>` | м |
| `drone.speed:<id>` | м/с |
| `drone.dist:<id>` | м (энэ нислэгт туулсан) |
| `drone.sats:<id>` | GPS хиймэл дагуулын тоо |
| `drone.state:<id>` | 0 бааз дээр, 1 нисэж байна, 2 бааз руу буцаж байна, 3 цэнэглэж байна |
| `drone.wind` | м/с, станцын салхины мэдрэгч |

10 минутаас хуучин төлөв, байршлыг «холбогдоогүй» гэж үзнэ. Шууд видео одоогоор платформоор дамжихгүй.

## Gateway жишээ

```
POST /api/ingest
Authorization: Bearer hlg_…
{"sensors":[{"key":"drone.state:d1","value":1,"ts":1765950000000},
            {"key":"drone.lat:d1","value":45.4335,"ts":1765950000000},
            {"key":"drone.lng:d1","value":100.5712,"ts":1765950000000},
            {"key":"drone.batt:d1","value":71,"ts":1765950000000},
            {"key":"drone.wind","value":4.2,"ts":1765950000000}],
 "events":[{"module":"drone","kind":"flight","item":"d1","ts":1765951000000,
            "data":{"mission":"count","alt":60,"dist":9400,"dur":16,"result":"208 / 210 толгой",
                    "counts":{"sheep":118,"goat":50,"cattle":20,"horse":20},
                    "finds":[{"l":"warn","x":"2 толгой илрээгүй","sub":"«Мал хайх» өгөхийг зөвлөж байна"}]}}]}
```

Анхаар: станц одоогоор `command` журнал болон `sched` хуваарийг унших API-гүй (ingest хариу `commands: []`).
Тушаал, хуваарийг дронд хүргэхийн тулд станцад тэдгээрийг өгөх зам хэрэгтэй.
