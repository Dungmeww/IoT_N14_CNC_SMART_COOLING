# MQTT specification — N14 CNC

## Broker and topics

The Wokwi project uses `broker.hivemq.com:1883` over unencrypted MQTT 3.1.1. The shared topic root is `n14/cnc/476196575269685249`; the device ID is `n14-cnc-01`.

| Topic | Direction | Purpose |
|---|---|---|
| `/telemetry` | ESP32 → Node-RED | Current temperature source, DS18B20 reading, thermal model, PWM, mode and safety state |
| `/status` | ESP32 → Node-RED | Online state; retained birth and last-will status |
| `/ack` | ESP32 → Node-RED | Result tied to command ID and boot ID |
| `/cmd/boost` | Node-RED → ESP32 | Timed BOOST request |
| `/cmd/mode` | Node-RED → ESP32 | Return to AUTO; cancels BOOST |
| `/cmd/heat` | Node-RED → ESP32 | Set a custom thermal load in watts, 0–500 W |
| `/cmd/simulation` | Node-RED → ESP32 | Select `SENSOR`/`THERMAL_SIM`, or select a named CNC load |

Commands publish with QoS 1 and `retain=false`. The firmware publishes telemetry and ACK without retain. Commands receive a new UUID for every action. A dashboard publish or HTTP `202` means only that a request was queued; the UI waits for a matching device ACK and then uses telemetry to show the resulting state.

The broker is public and has no authentication or TLS. Topic names and IDs are not authentication. Do not publish credentials or sensitive data. This configuration is for the student simulation, not a security boundary for a physical CNC.

## Telemetry schema 1

Example in `SENSOR` mode:

```json
{
  "schema": 1,
  "device_id": "n14-cnc-01",
  "boot_id": "a1b2c3d4",
  "seq": 42,
  "uptime_ms": 42000,
  "source": "WOKWI",
  "control_source": "SENSOR",
  "temperature_source": "DS18B20_WOKWI",
  "temperature": 25,
  "filtered": 25,
  "sensor_ok": true,
  "ds18b20_temperature": 25,
  "ds18b20_ok": true,
  "chip_temperature": 46.2,
  "chip_temperature_source": "THERMAL_MODEL",
  "ambient_temperature": 25,
  "heat_watts": 50,
  "cnc_load": "NORMAL_LOAD",
  "pwm_raw": 77,
  "pwm": 30.2,
  "state": "AUTO",
  "mode": "AUTO",
  "overheat": false,
  "chip_overheat": false,
  "boost_remaining_ms": 0
}
```

`temperature` and `filtered` are the active controller input. Their provenance is mandatory:

- `control_source=SENSOR` pairs with `temperature_source=DS18B20_WOKWI`. Then `temperature` is the DS18B20 sample.
- `control_source=THERMAL_SIM` pairs with `temperature_source=THERMAL_MODEL`. Then `temperature` is sampled from the thermal model for the controller.
- `ds18b20_temperature` and `ds18b20_ok` always describe the DS18B20 separately. A calculated temperature is never reported as a DS18B20 measurement.
- `chip_temperature` is the continuously integrated model temperature, even while SENSOR controls the fan.

`state` is `AUTO`, `BOOST`, `OVERHEAT`, or `SENSOR_FAULT`; `mode` is `AUTO` or `BOOST`. The controller prioritizes SENSOR_FAULT → OVERHEAT → BOOST → AUTO. PWM is 8-bit, 0–255; the percent field is rounded to one decimal place. `boot_id` and increasing `seq` let Node-RED reject replayed, duplicate, or old-session telemetry.

## Commands and ACKs

BOOST:

```json
{"id":"<uuid>","device_id":"n14-cnc-01","command":"BOOST","duration":10}
```

Firmware accepts durations from 1 to 120 seconds. The dashboard default is 10 seconds.

AUTO:

```json
{"id":"<uuid>","device_id":"n14-cnc-01","mode":"AUTO"}
```

Select a temperature source or named CNC load on `/cmd/simulation`:

```json
{"id":"<uuid>","device_id":"n14-cnc-01","control_source":"THERMAL_SIM"}
```

```json
{"id":"<uuid>","device_id":"n14-cnc-01","cnc_load":"HEAVY_LOAD"}
```

Allowed loads are `IDLE`, `NORMAL_LOAD`, and `HEAVY_LOAD`. Selecting a named load sets its illustrative heat input. `/cmd/heat` sets an absolute custom heat input:

```json
{"id":"<uuid>","device_id":"n14-cnc-01","heat_watts":75}
```

Successful ACKs contain `device_id`, `boot_id`, `id`, `accepted`, `duplicate`, `state`, `pwm_raw`, `control_source`, `cnc_load`, and `heat_watts`. Node-RED accepts an ACK only when its ID and boot ID match a pending command. It marks missing ACKs TIMEOUT after eight seconds and does not retry automatically.

## Freshness and safety

Node-RED accepts current telemetry only when its JSON, device, source labels, types, ranges, boot ID and sequence are valid and the frame is not retained. It hides readings and disables controls after five seconds without a valid frame. After a source change, firmware clears the three-sample rolling filter but preserves the OVERHEAT latch and BOOST timer; it drives the safe PWM until a fresh input sample arrives.

The controller uses the existing 40/50/60°C interpolation, 60°C OVERHEAT entry, and ≤57°C recovery. In SENSOR mode a bad/out-of-range DS18B20 value or a sample older than 2500 ms produces SENSOR_FAULT and PWM 255. In THERMAL_SIM, the model is the selected controller input; the separate DS18B20 health remains visible on the dashboard.
