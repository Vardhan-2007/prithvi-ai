// PRITHVI AI drain sensor: ESP32 + HC-SR04 ultrasonic, water level at one drain inlet.
// Every 10 s it measures the distance down to the water (median of 5 pings), turns it into a water level and
// POSTs it to the PRITHVI AI API:  POST {API_URL}/api/v1/sensors/reading  (header X-Sensor-Token).
//
// Wiring and setup: see README.md in this folder. Put your Wi-Fi and token in secrets.h (copy secrets.example.h);
// secrets.h is git-ignored. Prototype only: not weatherproofed, not calibrated.

#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <time.h>
#include "secrets.h"   // WIFI_SSID, WIFI_PASS, API_URL, SENSOR_TOKEN, SENSOR_ID, INLET_ID, MOUNT_HEIGHT_CM

const int TRIG_PIN = 5;            // HC-SR04 TRIG  <- ESP32 GPIO5
const int ECHO_PIN = 18;           // HC-SR04 ECHO  -> voltage divider -> ESP32 GPIO18 (ECHO is 5 V!)
const unsigned long PERIOD_MS = 10000;
const unsigned long ECHO_TIMEOUT_US = 30000;   // ~5 m round trip; no echo -> reading skipped

float pingCm() {
  digitalWrite(TRIG_PIN, LOW);  delayMicroseconds(3);
  digitalWrite(TRIG_PIN, HIGH); delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);
  unsigned long us = pulseIn(ECHO_PIN, HIGH, ECHO_TIMEOUT_US);
  if (us == 0) return -1;            // timeout
  return us * 0.0343f / 2.0f;        // speed of sound ~343 m/s at ~20 C
}

float medianDistanceCm() {
  float v[5]; int n = 0;
  for (int i = 0; i < 5; i++) { float d = pingCm(); if (d > 2 && d < 400) v[n++] = d; delay(60); }
  if (n == 0) return -1;
  for (int i = 1; i < n; i++) { float k = v[i]; int j = i - 1; while (j >= 0 && v[j] > k) { v[j + 1] = v[j]; j--; } v[j + 1] = k; }
  return v[n / 2];
}

void connectWiFi() {
  if (WiFi.status() == WL_CONNECTED) return;
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  for (int i = 0; i < 40 && WiFi.status() != WL_CONNECTED; i++) delay(250);
  Serial.println(WiFi.status() == WL_CONNECTED ? "WiFi connected" : "WiFi not connected (will retry)");
}

String isoNowUtc() {
  struct tm t;
  if (!getLocalTime(&t, 50)) return "";   // no NTP time yet: send no ts, the server uses its own clock
  char buf[25]; strftime(buf, sizeof(buf), "%Y-%m-%dT%H:%M:%SZ", &t);
  return String(buf);
}

void postReading(float levelCm) {
  WiFiClientSecure tls;
  // PROTOTYPE: skips TLS certificate checks. For a real deployment pin the API's root CA with tls.setCACert(...).
  tls.setInsecure();
  HTTPClient http;
  String url = String(API_URL) + "/api/v1/sensors/reading";
  if (!http.begin(tls, url)) { Serial.println("http.begin failed"); return; }
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Sensor-Token", SENSOR_TOKEN);
  http.setTimeout(15000);   // the free API host may be waking up
  String ts = isoNowUtc();
  String body = String("{\"sensor_id\":\"") + SENSOR_ID + "\",\"inlet_id\":\"" + INLET_ID +
                "\",\"water_level_cm\":" + String(levelCm, 1) + (ts.length() ? ",\"ts\":\"" + ts + "\"" : "") + "}";
  int code = http.POST(body);
  Serial.printf("POST %d  level=%.1f cm\n", code, levelCm);
  http.end();
}

void setup() {
  Serial.begin(115200);
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
  connectWiFi();
  configTime(0, 0, "pool.ntp.org", "time.google.com");   // UTC
}

void loop() {
  static unsigned long last = 0;
  if (millis() - last >= PERIOD_MS || last == 0) {
    last = millis();
    connectWiFi();
    float d = medianDistanceCm();
    if (d < 0) {
      Serial.println("no echo: reading skipped");
    } else {
      float level = MOUNT_HEIGHT_CM - d;          // sensor looks straight down at the inlet floor
      if (level < 0) level = 0;
      if (WiFi.status() == WL_CONNECTED) postReading(level);
    }
  }
  delay(50);
}
