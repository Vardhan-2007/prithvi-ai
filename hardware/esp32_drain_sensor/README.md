# ESP32 drain sensor (prototype)

A low-cost water-level sensor for one drain inlet. It shows how PRITHVI AI could take live drain status from the
field instead of assuming it. **This is a bench prototype:** it isn't weatherproofed, calibrated or field-tested, and
the "blocked" threshold on the server is an assumption.

## Parts

| Part | Notes |
|---|---|
| ESP32 dev board (e.g. ESP32-DevKitC) | Wi-Fi, 3.3 V logic |
| HC-SR04 ultrasonic sensor | 5 V supply, range ~2–400 cm |
| 1 kΩ and 2 kΩ resistors | voltage divider for ECHO (5 V → 3.3 V) |
| USB power bank or 5 V supply | |

## Wiring

```
HC-SR04 VCC  ── ESP32 5V (VIN)
HC-SR04 GND  ── ESP32 GND
HC-SR04 TRIG ── ESP32 GPIO5
HC-SR04 ECHO ── 1 kΩ ──┬── ESP32 GPIO18
                       └── 2 kΩ ── GND        (divider: protects the 3.3 V input)
```

Mount the sensor above the inlet, pointing straight down. Measure `MOUNT_HEIGHT_CM` (sensor face to the dry inlet
floor or grate) when you install it. Water level = `MOUNT_HEIGHT_CM` − measured distance.

## Setup

1. In the Arduino IDE, install the **esp32** board package (Espressif) and pick your board.
2. Copy `secrets.example.h` to `secrets.h` and fill in Wi-Fi, `API_URL`, `SENSOR_TOKEN`, `SENSOR_ID`, `INLET_ID` and
   `MOUNT_HEIGHT_CM`. `secrets.h` is git-ignored. Never commit it.
3. On the server (Render → Environment), set `SENSOR_TOKEN` to the same value. Without it, the API refuses readings (503).
4. Upload the sketch and open the Serial Monitor at 115200 baud. You should see `POST 201  level=… cm` every 10 s.

## What the server does

- `POST /api/v1/sensors/reading` stores the latest reading per sensor (in memory; a restart clears them).
- A reading received in the last 30 minutes (`SENSOR_STALE_MIN`) at or above 20 cm (`SENSOR_BLOCKED_CM`) marks
  that inlet **blocked** in the next scenario, unless a user set that inlet by hand.
- `GET /api/v1/sensors` lists the latest readings. The web app polls it every 10 s, shows each sensor on the 2D map
  (red = blocked) and blocks that inlet in the scenario.

## Known limitations

- The sketch skips TLS certificate checks (`setInsecure()`) to keep the prototype simple. Pin the API's root CA
  before any real deployment.
- Ultrasonic readings drift with temperature, foam, debris and rain on the sensor. Use a median filter (done) and
  field calibration.
- The shared token is one secret for all sensors. A real network needs a key per device.

No hardware? Use `scripts/fake_sensor.py` to send the same readings from a laptop.
