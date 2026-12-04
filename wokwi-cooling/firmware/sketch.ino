#include <Arduino.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <freertos/FreeRTOS.h>
#include <freertos/queue.h>
#include <esp_arduino_version.h>
#include <esp_system.h>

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

#include <math.h>
#include <string.h>
// Single illustrative thermal integrator. config.json supplies generated defaults.
// External bridge drives DS18B20; the controller always reads DallasTemperature.
struct ChipThermalModel {
  float chipTemperature=45.000000f, ambientTemperature=25.000000f, heatWatts=50.000000f;
  const char* cncLoad="NORMAL_LOAD";
  const float capacityJPerC=45.000000f, passiveWPerC=0.350000f, fanWPerC=4.000000f;
  void step(int pwmRaw, float seconds) {
    if(seconds<=0 || !isfinite(seconds)) return;
    const float k=passiveWPerC+fanWPerC*(float)pwmRaw/255.0f;
    const float equilibrium=ambientTemperature+heatWatts/k;
    chipTemperature=equilibrium+(chipTemperature-equilibrium)*expf(-k*seconds/capacityJPerC);
  }
  bool setHeat(float watts) {
    if(!isfinite(watts)||watts<0||watts>500) return false;
    heatWatts=watts;cncLoad="CUSTOM";return true;
  }
  bool setLoad(const char* load) {
    if(!load) return false;
    if(strcmp(load,"IDLE")==0) { cncLoad="IDLE";heatWatts=5.0f;return true; }
    if(strcmp(load,"NORMAL_LOAD")==0) { cncLoad="NORMAL_LOAD";heatWatts=50.0f;return true; }
    if(strcmp(load,"HEAVY_LOAD")==0) { cncLoad="HEAVY_LOAD";heatWatts=225.0f;return true; }
    return false;
  }
};

ChipThermalModel chip;
int controlSource=0; bool sensorDriveModel=true; float dsTemperature=NAN; uint32_t dsLastSample=0;
uint32_t lastThermalStep=0;
struct Command { int kind, seconds; float watts; char value[24]; char id[65]; };
struct Snapshot { char payload[1280]; };
QueueHandle_t commandQueue, sampleQueue, ackQueue;
char tTelemetry[96], tStatus[96], tEvent[96], tBoost[96], tMode[96], tAck[96], tHeat[96], tSimulation[96];
char bootId[24];
char lastCommandId[65]="";
uint32_t sequence=0, requestAt=0, nextRequest=0, lastPublish=0;
bool converting=false;
bool loggedBoostActive=false;
const char* loggedState="";
int loggedPwm=-1;
bool sensorReadAttempted=false;

// Callback chi chay trong task mang. Khong cham truc tiep cnc.
void mqttCallback(char* topic, byte* bytes, unsigned int length) {
  if(length==0 || length>384) return;
  JsonDocument doc;
  if(deserializeJson(doc,bytes,length)) { Serial.println("[REJECT] JSON sai"); return; }
  if(!doc["id"].is<const char*>() || strlen(doc["id"])==0 || strlen(doc["id"])>64) return;
  if(!doc["device_id"].is<const char*>() || strcmp(doc["device_id"],DEVICE)!=0) return;
  if(doc["boot_id"].is<const char*>() && strcmp(doc["boot_id"],bootId)!=0) return;
  Command cmd{}; strlcpy(cmd.id,doc["id"],sizeof(cmd.id));
  if(strcmp(topic,tBoost)==0 && doc["command"].is<const char*>() && strcmp(doc["command"],"BOOST")==0 && doc["duration"].is<int>()) {
    cmd.kind=1; cmd.seconds=doc["duration"].as<int>();
    if(cmd.seconds<1 || cmd.seconds>120) return;
  } else if(strcmp(topic,tMode)==0 && doc["mode"].is<const char*>() && strcmp(doc["mode"],"AUTO")==0) cmd.kind=2;
  else if(strcmp(topic,tHeat)==0 && doc["heat_watts"].is<float>()) {
    cmd.kind=3;cmd.watts=doc["heat_watts"].as<float>();
    if(!isfinite(cmd.watts)||cmd.watts<0||cmd.watts>500) return;
  } else if(strcmp(topic,tSimulation)==0 && doc["control_source"].is<const char*>()) {
    const char* source=doc["control_source"];
    if(strcmp(source,"SENSOR")!=0 && strcmp(source,"THERMAL_SIM")!=0 && strcmp(source,"MODEL")!=0 && strcmp(source,"MANUAL")!=0) return;
    cmd.kind=4; strlcpy(cmd.value,source,sizeof(cmd.value));
  } else if(strcmp(topic,tSimulation)==0 && doc["cnc_load"].is<const char*>()) {
    const char* load=doc["cnc_load"];
    if(strcmp(load,"IDLE")!=0 && strcmp(load,"NORMAL_LOAD")!=0 && strcmp(load,"HEAVY_LOAD")!=0) return;
    cmd.kind=5; strlcpy(cmd.value,load,sizeof(cmd.value));
  } else return;
  if(xQueueSend(commandQueue,&cmd,0)!=pdTRUE) Serial.println("[REJECT] Hang doi lenh day");
}

void networkTask(void*) {
  WiFiClient transport;
  PubSubClient mqtt(transport);
  mqtt.setServer(BROKER,1883); mqtt.setCallback(mqttCallback);
  mqtt.setBufferSize(1536); mqtt.setKeepAlive(15); mqtt.setSocketTimeout(1);
  WiFi.mode(WIFI_STA); WiFi.setAutoReconnect(true); WiFi.begin("Wokwi-GUEST","",6);
  uint32_t wifiTry=millis(), brokerTry=millis()-5000, wifiRetryCount=0;
  bool wifiKnown=false, wifiWasUp=false, mqttWasUp=false;
  String clientId=String(DEVICE)+"-"+bootId;
  char online[96]; snprintf(online,sizeof(online),"{\"device_id\":\"%s\",\"online\":true}",DEVICE);
  char offline[96]; snprintf(offline,sizeof(offline),"{\"device_id\":\"%s\",\"online\":false}",DEVICE);
  for(;;) {
    uint32_t now=millis();
    bool wifiUp=WiFi.status()==WL_CONNECTED;
    if(!wifiKnown || wifiWasUp!=wifiUp) {
      wifiKnown=true;wifiWasUp=wifiUp;
      if(wifiUp) Serial.printf("[WIFI] Connected ip=%s\n",WiFi.localIP().toString().c_str());
      else Serial.printf("[WIFI] Disconnected status=%d\n",(int)WiFi.status());
    }
    if(mqttWasUp && !mqtt.connected()) { Serial.printf("[MQTT] Disconnected rc=%d\n",mqtt.state()); mqttWasUp=false; }
    if(!wifiUp) {
      if(mqtt.connected()) { mqtt.disconnect(); mqttWasUp=false; Serial.println("[MQTT] Disconnected (WiFi offline)"); }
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
        mqtt.subscribe(tBoost,1); mqtt.subscribe(tMode,1); mqtt.subscribe(tHeat,1); mqtt.subscribe(tSimulation,1); mqtt.publish(tStatus,online,true);
        mqttWasUp=true; Serial.println("[MQTT] Connected; subscribed BOOST/AUTO/HEAT");
      } else Serial.printf("[MQTT] Disconnected; reconnect later rc=%d\n",mqtt.state());
    }
    if(mqtt.connected()) {
      mqtt.loop(); Snapshot s;
      if(xQueueReceive(sampleQueue,&s,0)==pdTRUE) {
        bool sent=mqtt.publish(tTelemetry,s.payload,false);
        Serial.printf("[TELEMETRY] %s bytes=%u topic=%s\n",sent?"Sent":"Failed",(unsigned)strlen(s.payload),tTelemetry);
      }
      if(xQueueReceive(ackQueue,&s,0)==pdTRUE) {
        bool sent=mqtt.publish(tAck,s.payload,false);
        Serial.printf("[ACK_PUBLISH] %s %s\n",sent?"Sent":"Failed",s.payload);
      }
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
  Serial.println("=== CNC SMART COOLING ===");
  Serial.println("[BOOT] Serial ready at 115200; DS18B20 feedback; MODEL drives sensor via external UI bridge");
  snprintf(bootId,sizeof(bootId),"%08lx",(unsigned long)esp_random());
  Serial.printf("[BOOT] id=%s reset_reason=%d free_heap=%lu\n",bootId,(int)esp_reset_reason(),(unsigned long)ESP.getFreeHeap());
  snprintf(tTelemetry,sizeof(tTelemetry),"%s/telemetry",ROOT);
  snprintf(tStatus,sizeof(tStatus),"%s/status",ROOT);
  snprintf(tEvent,sizeof(tEvent),"%s/event",ROOT);
  snprintf(tAck,sizeof(tAck),"%s/ack",ROOT);
  snprintf(tBoost,sizeof(tBoost),"%s/cmd/boost",ROOT);
  snprintf(tMode,sizeof(tMode),"%s/cmd/mode",ROOT);
  snprintf(tHeat,sizeof(tHeat),"%s/cmd/heat",ROOT);
  snprintf(tSimulation,sizeof(tSimulation),"%s/cmd/simulation",ROOT);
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
  lastThermalStep=millis();
  Serial.println("N14 WOKWI SMART COOLING - DS18B20 input + separate CHIP THERMAL MODEL");
}

void loop() {
  uint32_t now=millis();
  // Integrate from elapsed simulation time using the PWM actually applied.
  // BOOST changes duty only; it never subtracts a temperature constant.
  if(sensorDriveModel) chip.step(cnc.duty,(now-lastThermalStep)/1000.0f);lastThermalStep=now;
  if(!converting && (int32_t)(now-nextRequest)>=0) {
    sensors.requestTemperatures(); requestAt=now; converting=true; nextRequest=now+1000;
  }
  if(converting && now-requestAt>=200) {
    float t=sensors.getTempCByIndex(0); dsTemperature=t; dsLastSample=now;
    cnc.sample(t,now); converting=false; sensorReadAttempted=true; sensorReadAttempted=true;
  }
  // 16 id gan nhat trong 1 lan khoi dong: retry QoS khong keo dai BOOST.
  static char seen[16][65]{}; static unsigned seenIndex=0;
  Command cmd;
  while(xQueueReceive(commandQueue,&cmd,0)==pdTRUE) {
    bool duplicate=false; for(auto& id:seen) if(strcmp(id,cmd.id)==0) duplicate=true;
    if(!duplicate) {
      if(cmd.kind==1) cnc.setBoost(cmd.seconds,now);
    else if(cmd.kind==2) cnc.setAuto();
    else if(cmd.kind==3) chip.setHeat(cmd.watts);
    else if(cmd.kind==4) {
      sensorDriveModel=strcmp(cmd.value,"THERMAL_SIM")==0 || strcmp(cmd.value,"MODEL")==0;
      controlSource=0; // Always close the controller loop through DallasTemperature.
      if(sensorDriveModel && isfinite(dsTemperature) && dsTemperature>=-55 && dsTemperature<=125) chip.chipTemperature=dsTemperature;
      lastThermalStep=now;
      // Flush only the rolling measurements. Keep OVERHEAT and BOOST state intact.
      cnc.valid=false;cnc.raw=cnc.filtered=NAN;cnc.count=cnc.index=0;
      Serial.printf("[SOURCE] %s; filter reset, safety state retained\n",cmd.value);
    }
    else if(cmd.kind==5) { chip.setLoad(cmd.value); Serial.printf("[LOAD] %s heat_w=%.1f\n",chip.cncLoad,chip.heatWatts); }
      strlcpy(seen[seenIndex++%16],cmd.id,65);
      strlcpy(lastCommandId,cmd.id,sizeof(lastCommandId));
    }
    if(cmd.kind==1) Serial.printf("[COMMAND] BOOST %ds id=%s duplicate=%s\n",cmd.seconds,cmd.id,duplicate?"true":"false");
    else if(cmd.kind==2) { Serial.printf("[COMMAND] AUTO id=%s duplicate=%s\n",cmd.id,duplicate?"true":"false"); if(!duplicate && loggedBoostActive) {Serial.println("[BOOST] Cancelled by AUTO");loggedBoostActive=false;} }
    else if(cmd.kind==3) Serial.printf("[COMMAND] HEAT %.1fW id=%s duplicate=%s\n",cmd.watts,cmd.id,duplicate?"true":"false");
    else if(cmd.kind==4) Serial.printf("[COMMAND] SOURCE %s id=%s duplicate=%s\n",cmd.value,cmd.id,duplicate?"true":"false");
    else if(cmd.kind==5) Serial.printf("[COMMAND] LOAD %s id=%s duplicate=%s\n",cmd.value,cmd.id,duplicate?"true":"false");
    cnc.update(now);
    JsonDocument ack; ack["device_id"]=DEVICE; ack["boot_id"]=bootId; ack["id"]=cmd.id;
    ack["accepted"]=true; ack["duplicate"]=duplicate; ack["state"]=cnc.state; ack["pwm_raw"]=cnc.duty; ack["control_source"]="SENSOR"; ack["sensor_drive"]=sensorDriveModel?"MODEL":"MANUAL"; ack["cnc_load"]=chip.cncLoad; ack["heat_watts"]=chip.heatWatts;
    Snapshot a{}; serializeJson(ack,a.payload,sizeof(a.payload)); xQueueSend(ackQueue,&a,0);
    Serial.printf("[ACK] Accepted id=%s duplicate=%s state=%s pwm_raw=%d\n",cmd.id,duplicate?"true":"false",cnc.state,cnc.duty);
  }
  cnc.update(now); writeFan(cnc.duty);
  if(loggedBoostActive && !cnc.boost) Serial.println("[BOOST] Finished");
  loggedBoostActive=cnc.boost;
  if(strcmp(loggedState,cnc.state)!=0) { loggedState=cnc.state; Serial.printf("[STATE] %s\n",cnc.state); }
  if(loggedPwm!=cnc.duty) { loggedPwm=cnc.duty; Serial.printf("[PWM] %d/255 (%.1f%%)\n",cnc.duty,cnc.duty*100.0f/255); } updateBuzzer(now);
  if(now-lastPublish>=1000) {
    lastPublish=now; JsonDocument d;
    d["last_command_id"]=lastCommandId; d["schema"]=1; d["device_id"]=DEVICE; d["boot_id"]=bootId; d["seq"]=++sequence; d["uptime_ms"]=now;
    bool good=cnc.valid && now-cnc.lastSample<2500;
    if(good) { d["temperature"]=cnc.raw; d["filtered"]=cnc.filtered; }
    else { d["temperature"]=nullptr; d["filtered"]=nullptr; }
    d["pwm_raw"]=cnc.duty; d["pwm"]=roundf(cnc.duty*1000.0f/255)/10;
    d["state"]=cnc.state; d["mode"]=cnc.boost?"BOOST":"AUTO"; d["sensor_ok"]=good;
    d["overheat"]=cnc.overheat; d["boost_remaining_ms"]=cnc.remaining(now);
    bool dsGood=isfinite(dsTemperature) && dsTemperature>=-55 && dsTemperature<=125 && now-dsLastSample<2500;
    if(dsGood) d["ds18b20_temperature"]=dsTemperature; else d["ds18b20_temperature"]=nullptr;
    d["ds18b20_ok"]=dsGood;
    d["control_source"]="SENSOR";
    d["temperature_source"]="DS18B20_WOKWI";
    d["sensor_drive"]=sensorDriveModel?"MODEL":"MANUAL";
    d["firmware_revision"]="ds-loop-v1";
    d["cnc_load"]=chip.cncLoad; d["source"]="WOKWI";
    d["chip_temperature"]=chip.chipTemperature; d["chip_temperature_source"]="THERMAL_MODEL";
    d["heat_watts"]=chip.heatWatts; d["ambient_temperature"]=chip.ambientTemperature;
    d["chip_overheat"]=chip.chipTemperature>=60;
    Snapshot s{}; serializeJson(d,s.payload,sizeof(s.payload)); xQueueOverwrite(sampleQueue,&s);
    Serial.printf("[DATA] sensor=%.2fC sensor_ok=%s chip_model=%.2fC pwm_raw=%d pwm=%.1f%% state=%s boost_ms=%lu seq=%lu uptime_ms=%lu boot=%s heat_w=%.1f\n",
      good?cnc.raw:NAN,good?"true":"false",chip.chipTemperature,cnc.duty,cnc.duty*100.0f/255,cnc.state,
      (unsigned long)cnc.remaining(now),(unsigned long)sequence,(unsigned long)now,bootId,chip.heatWatts);
  }
  delay(5);
}
