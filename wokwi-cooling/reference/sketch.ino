#include <Arduino.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <freertos/FreeRTOS.h>
#include <freertos/queue.h>
#include <esp_arduino_version.h>

// Noi dung controller.h se duoc chen vao sketch.ino khi dong goi.
#include <stdint.h>
#include <math.h>
// Logic chung cho ESP32 va kiem thu tren may tinh.
struct CncController {
  float raw = NAN, filtered = NAN, samples[3] = {0,0,0};
  unsigned count = 0, index = 0;
  uint32_t lastSample = 0, boostStart = 0, boostMs = 0;
  bool valid = false, overheat = false, boost = false;
  const char* state = "SENSOR_FAULT";
  int duty = 255;
  void sample(float t, uint32_t now) {
    if (!isfinite(t) || t < -55 || t > 125) {
      valid = false; raw = filtered = NAN; count = index = 0; return;
    }
    raw = t; valid = true; lastSample = now;
    samples[index] = t; index = (index+1)%3; if (count<3) count++;
    float sum=0; for(unsigned i=0;i<count;i++) sum+=samples[i]; filtered=sum/count;
    if(t>=60) overheat=true; else if(t<=57) overheat=false;
  }
  bool setBoost(int seconds, uint32_t now) {
    if(seconds<1 || seconds>120) return false;
    boost=true; boostStart=now; boostMs=seconds*1000u; return true;
  }
  void setAuto() { boost=false; }
  uint32_t remaining(uint32_t now) const {
    uint32_t age=now-boostStart; return boost && age<boostMs ? boostMs-age : 0;
  }
  void update(uint32_t now) {
    if(boost && now-boostStart>=boostMs) boost=false;
    float p=100;
    if(!valid || now-lastSample>=2500) state="SENSOR_FAULT";
    else if(overheat) state="OVERHEAT";
    else if(boost) state="BOOST";
    else {
      state="AUTO";
      p=filtered<=40?30:filtered<=50?30+4*(filtered-40):filtered<60?70+3*(filtered-50):100;
    }
    duty=(int)lroundf(p*255/100); if(duty<0)duty=0; if(duty>255)duty=255;
  }
};


const char* ROOT = "n14/cnc/476196575269685249";
const char* DEVICE = "n14-cnc-01";
const char* BROKER = "broker.hivemq.com";
const int SENSOR_PIN=4, FAN_PIN=16, BUZZER_PIN=18;
OneWire wire(SENSOR_PIN);
DallasTemperature sensors(&wire);
CncController cnc;
struct Command { int kind, seconds; char id[65]; };
struct Snapshot { char payload[768]; };
QueueHandle_t commandQueue, sampleQueue, ackQueue;
char tTelemetry[96], tStatus[96], tEvent[96], tBoost[96], tMode[96], tAck[96];
char bootId[24];
uint32_t sequence=0, requestAt=0, nextRequest=0, lastPublish=0;
bool converting=false;
bool sensorReadAttempted=false;

// Callback chi chay trong task mang. Khong cham truc tiep cnc.
void mqttCallback(char* topic, byte* bytes, unsigned int length) {
  if(length==0 || length>384) return;
  JsonDocument doc;
  if(deserializeJson(doc,bytes,length)) { Serial.println("[REJECT] JSON sai"); return; }
  if(!doc["id"].is<const char*>() || strlen(doc["id"])==0 || strlen(doc["id"])>64) return;
  if(!doc["device_id"].is<const char*>() || strcmp(doc["device_id"],DEVICE)!=0) return;
  Command cmd{}; strlcpy(cmd.id,doc["id"],sizeof(cmd.id));
  if(strcmp(topic,tBoost)==0 && doc["command"].is<const char*>() && strcmp(doc["command"],"BOOST")==0 && doc["duration"].is<int>()) {
    cmd.kind=1; cmd.seconds=doc["duration"].as<int>();
    if(cmd.seconds<1 || cmd.seconds>120) return;
  } else if(strcmp(topic,tMode)==0 && doc["mode"].is<const char*>() && strcmp(doc["mode"],"AUTO")==0) cmd.kind=2;
  else return;
  if(xQueueSend(commandQueue,&cmd,0)!=pdTRUE) Serial.println("[REJECT] Hang doi lenh day");
}

void networkTask(void*) {
  WiFiClient transport;
  PubSubClient mqtt(transport);
  mqtt.setServer(BROKER,1883); mqtt.setCallback(mqttCallback);
  mqtt.setBufferSize(1024); mqtt.setKeepAlive(15); mqtt.setSocketTimeout(1);
  WiFi.mode(WIFI_STA); WiFi.setAutoReconnect(true); WiFi.begin("Wokwi-GUEST","",6);
  uint32_t wifiTry=millis(), brokerTry=millis()-5000, wifiRetryCount=0;
  String clientId=String(DEVICE)+"-"+bootId;
  char online[96]; snprintf(online,sizeof(online),"{\"device_id\":\"%s\",\"online\":true}",DEVICE);
  char offline[96]; snprintf(offline,sizeof(offline),"{\"device_id\":\"%s\",\"online\":false}",DEVICE);
  for(;;) {
    uint32_t now=millis();
    if(WiFi.status()!=WL_CONNECTED) {
      if(mqtt.connected()) mqtt.disconnect();
      // Leave the initial association attempt alone. Repeated disconnect/begin calls
      // can restart a slow public-gateway join before it completes.
      if(now-wifiTry>=30000) {
        wifiTry=now;
        bool requested=WiFi.reconnect();
        Serial.printf("[WIFI] Reconnect attempt=%lu status=%d accepted=%d\n",(unsigned long)++wifiRetryCount,(int)WiFi.status(),requested?1:0);
      }
    } else if(!mqtt.connected() && now-brokerTry>=5000) {
      brokerTry=now;
      if(mqtt.connect(clientId.c_str(),tStatus,1,true,offline)) {
        mqtt.subscribe(tBoost,1); mqtt.subscribe(tMode,1); mqtt.publish(tStatus,online,true);
        Serial.println("[NETWORK] MQTT connected; subscribed BOOST/AUTO");
      } else Serial.printf("[NETWORK] Reconnect later, rc=%d\n",mqtt.state());
    }
    if(mqtt.connected()) {
      mqtt.loop(); Snapshot s;
      if(xQueueReceive(sampleQueue,&s,0)==pdTRUE) {
        bool sent=mqtt.publish(tTelemetry,s.payload,false);
        Serial.printf("[UPLINK %s] %s\n",sent?"OK":"FAIL",s.payload);
      }
      if(xQueueReceive(ackQueue,&s,0)==pdTRUE) mqtt.publish(tAck,s.payload,false);
    }
    vTaskDelay(pdMS_TO_TICKS(10));
  }
}

void writeFan(int duty) {
#if ESP_ARDUINO_VERSION_MAJOR >= 3
  ledcWrite(FAN_PIN,duty);
#else
  ledcWrite(0,duty);
#endif
}

enum BuzzerPattern : uint8_t { BUZZER_OFF, BUZZER_TEMP, BUZZER_OVERHEAT, BUZZER_SENSOR_FAULT };
BuzzerPattern buzzerPattern=BUZZER_OFF;
uint32_t buzzerPatternStarted=0;
uint16_t buzzerFrequency=0;
uint16_t lastLoggedBuzzerFrequency=0xFFFF;
int lastLoggedBuzzerPattern=-1;

void writeBuzzerTone(uint16_t frequency) {
  if(frequency==buzzerFrequency) return;
  buzzerFrequency=frequency;
#if ESP_ARDUINO_VERSION_MAJOR >= 3
  ledcWriteTone(BUZZER_PIN,frequency);
#else
  ledcWriteTone(1,frequency);
#endif
}

void setupBuzzer() {
#if ESP_ARDUINO_VERSION_MAJOR >= 3
  if(!ledcAttach(BUZZER_PIN,2000,10)) Serial.println("[FAULT] Buzzer LEDC attach failed");
#else
  ledcSetup(1,2000,10); ledcAttachPin(BUZZER_PIN,1);
#endif
  writeBuzzerTone(0);
}

void updateBuzzer(uint32_t now) {
  BuzzerPattern next=BUZZER_OFF;
  if(strcmp(cnc.state,"SENSOR_FAULT")==0 && sensorReadAttempted) next=BUZZER_SENSOR_FAULT;
  else if(strcmp(cnc.state,"OVERHEAT")==0) next=BUZZER_OVERHEAT;
  else if(cnc.valid && cnc.filtered>=50.0f && cnc.filtered<60.0f) next=BUZZER_TEMP;

  if(next!=buzzerPattern) {
    buzzerPattern=next;
    buzzerPatternStarted=now;
    lastLoggedBuzzerPattern=-1;
  }

  const uint32_t elapsed=now-buzzerPatternStarted;
  const uint32_t phase=buzzerPattern==BUZZER_TEMP ? elapsed%1500u :
                       buzzerPattern==BUZZER_OVERHEAT ? elapsed%1100u :
                       buzzerPattern==BUZZER_SENSOR_FAULT ? elapsed%1800u : 0u;
  uint16_t frequency=0;
  if(buzzerPattern==BUZZER_TEMP && phase<150u) frequency=2000;
  else if(buzzerPattern==BUZZER_OVERHEAT && (phase<160u || (phase>=260u && phase<420u) || (phase>=520u && phase<680u))) frequency=2400;
  else if(buzzerPattern==BUZZER_SENSOR_FAULT && phase<240u) frequency=650;
  else if(buzzerPattern==BUZZER_SENSOR_FAULT && phase>=450u && phase<690u) frequency=1300;
  writeBuzzerTone(frequency);

  if(lastLoggedBuzzerPattern!=(int)buzzerPattern || lastLoggedBuzzerFrequency!=buzzerFrequency) {
    lastLoggedBuzzerPattern=(int)buzzerPattern;
    lastLoggedBuzzerFrequency=buzzerFrequency;
    const char* name=buzzerPattern==BUZZER_SENSOR_FAULT?"SENSOR_FAULT":buzzerPattern==BUZZER_OVERHEAT?"OVERHEAT":buzzerPattern==BUZZER_TEMP?"TEMP_WARN":"OFF";
    Serial.printf("[BUZZER] pattern=%s tone=%uHz\n",name,(unsigned)buzzerFrequency);
  }
}

void setup() {
  Serial.begin(115200);
  snprintf(bootId,sizeof(bootId),"%08lx",(unsigned long)esp_random());
  snprintf(tTelemetry,sizeof(tTelemetry),"%s/telemetry",ROOT);
  snprintf(tStatus,sizeof(tStatus),"%s/status",ROOT);
  snprintf(tEvent,sizeof(tEvent),"%s/event",ROOT);
  snprintf(tAck,sizeof(tAck),"%s/ack",ROOT);
  snprintf(tBoost,sizeof(tBoost),"%s/cmd/boost",ROOT);
  snprintf(tMode,sizeof(tMode),"%s/cmd/mode",ROOT);
#if ESP_ARDUINO_VERSION_MAJOR >= 3
  if(!ledcAttach(FAN_PIN,5000,8)) Serial.println("[FAULT] PWM attach failed");
#else
  ledcSetup(0,5000,8); ledcAttachPin(FAN_PIN,0);
#endif
  writeFan(255); // Cho den khi co phep do hop le.
  setupBuzzer();
  sensors.begin(); sensors.setResolution(10); sensors.setWaitForConversion(false);
  commandQueue=xQueueCreate(8,sizeof(Command)); sampleQueue=xQueueCreate(1,sizeof(Snapshot)); ackQueue=xQueueCreate(8,sizeof(Snapshot));
  if(!commandQueue || !sampleQueue || !ackQueue) { Serial.println("[FAULT] Queue allocation"); while(true) delay(1000); }
  xTaskCreatePinnedToCore(networkTask,"mqtt",8192,nullptr,1,nullptr,0);
  Serial.println("N14 WEEK6 V3.0 - local control separate from network");
}

void loop() {
  uint32_t now=millis();
  if(!converting && (int32_t)(now-nextRequest)>=0) {
    sensors.requestTemperatures(); requestAt=now; converting=true; nextRequest=now+1000;
  }
  if(converting && now-requestAt>=200) {
    float t=sensors.getTempCByIndex(0); cnc.sample(t,now); converting=false; sensorReadAttempted=true;
  }
  // 16 id gan nhat trong 1 lan khoi dong: retry QoS khong keo dai BOOST.
  static char seen[16][65]{}; static unsigned seenIndex=0;
  Command cmd;
  while(xQueueReceive(commandQueue,&cmd,0)==pdTRUE) {
    bool duplicate=false; for(auto& id:seen) if(strcmp(id,cmd.id)==0) duplicate=true;
    if(!duplicate) {
      if(cmd.kind==1) cnc.setBoost(cmd.seconds,now); else cnc.setAuto();
      strlcpy(seen[seenIndex++%16],cmd.id,65);
    }
    cnc.update(now);
    JsonDocument ack; ack["device_id"]=DEVICE; ack["boot_id"]=bootId; ack["id"]=cmd.id;
    ack["accepted"]=true; ack["duplicate"]=duplicate; ack["state"]=cnc.state; ack["pwm_raw"]=cnc.duty;
    Snapshot a{}; serializeJson(ack,a.payload,sizeof(a.payload)); xQueueSend(ackQueue,&a,0);
    Serial.printf("[DOWNLINK] %s\n",a.payload);
  }
  cnc.update(now); writeFan(cnc.duty); updateBuzzer(now);
  if(now-lastPublish>=1000) {
    lastPublish=now; JsonDocument d;
    d["schema"]=1; d["device_id"]=DEVICE; d["boot_id"]=bootId; d["seq"]=++sequence; d["uptime_ms"]=now;
    bool good=cnc.valid && now-cnc.lastSample<2500;
    if(good) { d["temperature"]=cnc.raw; d["filtered"]=cnc.filtered; }
    else { d["temperature"]=nullptr; d["filtered"]=nullptr; }
    d["pwm_raw"]=cnc.duty; d["pwm"]=roundf(cnc.duty*1000.0f/255)/10;
    d["state"]=cnc.state; d["mode"]=cnc.boost?"BOOST":"AUTO"; d["sensor_ok"]=good;
    d["overheat"]=cnc.overheat; d["boost_remaining_ms"]=cnc.remaining(now);
    Snapshot s{}; serializeJson(d,s.payload,sizeof(s.payload)); xQueueOverwrite(sampleQueue,&s);
    Serial.printf("[LOCAL] %s\n",s.payload);
  }
  delay(5);
}
