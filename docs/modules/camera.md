# Камер модуль

Камерууд болон тэдгээрийн илрүүлэлтийг (чоно, хүн, мал, машин) аж ахуйн gateway илгээнэ. Платформ видео дамжуулдаггүй,
бичлэг хадгалдаггүй: хуудас камер бүрийн нэр, онлайн эсэх, сүүлийн 24 цагийн илрүүлэлтийг харуулна
("Видео дамжуулалт холбогдоогүй").

## Малчны тохиргоо (items)
| kind | id | data |
|---|---|---|
| `camsettings` | `cam<N>` (N = камерын дугаар 1–99) | `{label, place, alert: 'alarm'\|'warn'\|'off', note}` – харагдах нэр, бууц (Өвөлжөө, Хаваржаа…), ямар түвшнээс дохио харуулах |
| `zone` | `z…` | `{cam, name, type: 'watch'\|'ignore', r: [x, y, w, h]}` – дүрсний хувиар (0–1) хяналтын / үл тоох бүс |
| `view` | `v…` | `{name, cams: [N…], order}` – хамт хардаг камеруудын харагдац |
| `prefs` | `prefs` | `{view, layout: 'single'\|'focus'\|'even', cam}` – сүүлд нээсэн харагдац |

Шинэ камерыг хуудаснаас нэмэхгүй: gateway-г Тохиргоо → Төхөөрөмж хэсгээс холбоод камераа gateway-д нэмэхэд автоматаар гарна.

## Журнал (logs)
- `ack` (item `cam<N>`): `{det, ts, level, text}` – илрүүлэлттэй танилцсан. `det` нь илрүүлэлтийн id, эсвэл камер + `ts`-ээр тааруулна.
- `command` (item `cam<N>`): `{cam, action: 'snapshot'}` – зураг авах хүсэлт; gateway уншиж гүйцэтгэнэ.

## Gateway гэрээ
Мэдрэгчийн түлхүүр байхгүй. Камер ба илрүүлэлтийг ingest-ийн `cameras`, `detections` талбараар илгээнэ:
- `cameras`: `{id (1–99), name, scene?, online?}` – анх илгээхэд үүснэ, дараа нь нэр / онлайн төлөв шинэчлэгдэнэ.
- `detections`: `{camera, ts (ms), level: info|warn|alarm, text, confidence (0–100)}` – сүүлийн 48 цагийнх л хүлээн авна.
- `events` (модуль `camera`, kind `ack`) – газар дээр нь дохиог унтраасан бол.

```json
POST /api/ingest
Authorization: Bearer <төхөөрөмжийн токен>
{
  "cameras": [{"id": 2, "name": "Баруун тал", "scene": "steppe", "online": true}],
  "detections": [{"camera": 2, "ts": 1766000000000, "level": "alarm", "text": "Чоно илэрлээ", "confidence": 94}],
  "sensors": [],
  "events": [{"module": "camera", "kind": "ack", "item": "cam2", "ts": 1766000300000, "data": {"ts": 1766000000000, "level": "alarm", "text": "Чоно илэрлээ"}}]
}
```
