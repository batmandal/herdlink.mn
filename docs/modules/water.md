# Усны сав (module `water`)

## Малчны тохиргоо (items)
Ферм нэг буюу хэд хэдэн **усны цэг** бүртгэнэ (худаг + нөөцийн сав + онгоц). Хуудасны дээд мөрөнд цэгээ сонгоно,
"Засах" / "+ Нэмэх"-ээр засна, нэмнэ; устгахыг зөвхөн эзэмшигч хийнэ.

`kind: "point"`, `data`:

| талбар | утга |
|---|---|
| `name`, `code`, `rtu` | нэр, цэгийн код (KH-01), контроллерын нэр (RTU-01) |
| `tankCap`, `troughCap` | савны, онгоцны багтаамж, л |
| `pumpRate` | насосны хүчин чадал, л/мин (дүүрэх хугацааны тооцоонд) |
| `heater` | савны халаагчтай эсэх (true/false) |
| `sp` | төхөөрөмжийн тохируулга: `troughStart`, `troughStop`, `pumpStart`, `pumpStop` (%), `heaterSp` (°C) |
| `lim` | дохиоллын хязгаар: `tankL`, `tankLL`, `troughL` (%) |

## Бүртгэл (logs)
| kind | хэн | data |
|---|---|---|
| `command` | малчин | `{cmd, value, key?, label}` — `cmd`: `pump`, `pumpAuto`, `mode`, `valve`, `heater`, `setpoint`. Насос асаах/зогсоох нь мөн `POST /api/farms/:id/commands {kind:"pump_on"/"pump_off"}` руу явна |
| `ack` | малчин | `{alarm, label}` — дохио хүлээн авсан (`alarm`: TANK_LL, TANK_L, TR_LL, TR_L, FREEZE, FROZEN, XV_DISC, COMM) |
| `note` | малчин | `{text}` |
| `refill` | малчин | `{liters, text?}` — машинаар ус зөөж нэмсэн г.м. |
| `setting` | малчин | `{label}` — дохиоллын хязгаар өөрчилсөн |
| `pump_start`, `pump_stop`, `fill_start`, `fill_stop`, `heater_on`, `heater_off` | gateway | `{msg?, level?}` |
| `alarm` | gateway | `{p, tag, msg}` — төхөөрөмжийн өөрийн дохио |

Бүртгэлийн `item` нь усны цэгийн `id`.

## Gateway гэрээ
Мэдрэгчийн түлхүүр: `water.<хэмжигдэхүүн>:<цэгийн id>` (5 минутын дундаж болгон хадгална, 30 минутаас хуучин бол "холбогдоогүй/хуучирсан").

| хэмжигдэхүүн | нэгж | | хэмжигдэхүүн | нэгж |
|---|---|---|---|---|
| `tank` | савны түвшин, % | | `pump` | насос ажиллаж байна 0/1 |
| `trough` | онгоцны түвшин, % | | `pump_auto` | насос автомат 0/1 |
| `temp` | усны хэм, °C | | `pump_a` | насосны гүйдэл, A |
| `air` | агаарын хэм, °C | | `run_h` | насосны нийт ажилласан цаг |
| `flow` | тэжээлийн урсгал, л/мин | | `valve`, `valve_cmd` | хавхлагын байрлал / тушаал, % |
| `draw` | сүргийн хэрэглээ, л/мин | | `mode` | хавхлага автомат 1 / гараар 0 |
| `total` | урсгалын тоолуур, л | | `heater`, `heater_mode` | халаагч асаалттай 0/1, автомат 1 / унтраасан 0 |
| `float` | онгоцны хөвүүр хаалттай 0/1 | | `rssi`, `batt` | дохионы хүч dBm, тэжээл V |

Илгээхгүй хэмжигдэхүүн хуудсанд "Мэдрэгч холбогдоогүй" гэж харагдана. Өнөөдрийн хэрэглээг `draw` (байхгүй бол `flow`)-оос тооцно.
Нүүр хуудас хуучин `water_level` (0–100 %) үзүүлэлтийг уншдаг тул үндсэн савны түвшинг `readings`-д давхар илгээнэ.
Тушаалыг gateway бүртгэлээс (`GET /api/farms/:id/mod/water`, `kind:"command"`) болон фермийн командын дарааллаас авч, гүйцэтгэлээ events-ээр мэдээлнэ.

```http
POST /api/ingest
Authorization: Bearer hlg_…
Content-Type: application/json

{"readings":[{"metric":"water_level","value":78.5}],
 "sensors":[{"key":"water.tank:w_kh01","value":78.5,"ts":1797480000000},
            {"key":"water.trough:w_kh01","value":71.2,"ts":1797480000000},
            {"key":"water.temp:w_kh01","value":4.3,"ts":1797480000000},
            {"key":"water.flow:w_kh01","value":12.6,"ts":1797480000000},
            {"key":"water.pump:w_kh01","value":0,"ts":1797480000000}],
 "events":[{"module":"water","kind":"pump_stop","item":"w_kh01","ts":1797479700000,
            "data":{"level":95,"msg":"Автомат дүүргэлт: P-101 зогсов, түвшин 95%"}}]}
```
