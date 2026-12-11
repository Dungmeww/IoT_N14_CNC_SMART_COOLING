// Add diagnostics around the unchanged controller and thermal model.
function instrumentSerial(source){ // Hàm instrumentSerial: chèn log Serial để đối chiếu hoạt động firmware.
 let s=source; // Khai báo s để lưu mã nguồn hoặc nguồn dữ liệu.
 const replace=(a,b)=>{if(!s.includes(a))throw Error('Serial instrumentation anchor missing: '+a);s=s.replace(a,b);}; // Khai báo replace để lưu hàm xử lý.
 replace('#include <esp_arduino_version.h>','#include <esp_arduino_version.h>\n#include <esp_system.h>'); // Gọi replace để tiếp tục bước xử lý.
 replace('bool converting=false;',`bool converting=false;
bool loggedBoostActive=false;
const char* loggedState="";
int loggedPwm=-1;`); // Hoàn tất các tham số của bước xử lý hiện tại.
 replace('Serial.begin(115200);',`Serial.begin(115200);
  Serial.println("=== CNC SMART COOLING ===");
  Serial.println("[BOOT] Serial ready at 115200; DS18B20 and CHIP THERMAL MODEL are independent");`); // Hoàn tất các tham số của bước xử lý hiện tại.
 replace('snprintf(bootId,sizeof(bootId),"%08lx",(unsigned long)esp_random());',`snprintf(bootId,sizeof(bootId),"%08lx",(unsigned long)esp_random());
  Serial.printf("[BOOT] id=%s reset_reason=%d free_heap=%lu\\n",bootId,(int)esp_reset_reason(),(unsigned long)ESP.getFreeHeap());`); // Hoàn tất các tham số của bước xử lý hiện tại.
 replace('uint32_t wifiTry=millis(), brokerTry=millis()-5000, wifiRetryCount=0;',`uint32_t wifiTry=millis(), brokerTry=millis()-5000, wifiRetryCount=0;
  bool wifiKnown=false, wifiWasUp=false, mqttWasUp=false;`); // Hoàn tất các tham số của bước xử lý hiện tại.
 replace('if(WiFi.status()!=WL_CONNECTED) {',`bool wifiUp=WiFi.status()==WL_CONNECTED;
    if(!wifiKnown || wifiWasUp!=wifiUp) {
      wifiKnown=true;wifiWasUp=wifiUp;
      if(wifiUp) Serial.printf("[WIFI] Connected ip=%s\\n",WiFi.localIP().toString().c_str());
      else Serial.printf("[WIFI] Disconnected status=%d\\n",(int)WiFi.status());
    }
    if(mqttWasUp && !mqtt.connected()) { Serial.printf("[MQTT] Disconnected rc=%d\\n",mqtt.state()); mqttWasUp=false; }
    if(!wifiUp) {`); // Hoàn tất các tham số của bước xử lý hiện tại.
 replace('if(mqtt.connected()) mqtt.disconnect();','if(mqtt.connected()) { mqtt.disconnect(); mqttWasUp=false; Serial.println("[MQTT] Disconnected (WiFi offline)"); }'); // Gọi replace để tiếp tục bước xử lý.
 replace('Serial.println("[NETWORK] MQTT connected; subscribed BOOST/AUTO");','mqttWasUp=true; Serial.println("[MQTT] Connected; subscribed BOOST/AUTO/HEAT");'); // Gọi replace để tiếp tục bước xử lý.
 replace('Serial.printf("[NETWORK] Reconnect later, rc=%d\\n",mqtt.state());','Serial.printf("[MQTT] Disconnected; reconnect later rc=%d\\n",mqtt.state());'); // Gọi replace để tiếp tục bước xử lý.
 replace('Serial.printf("[UPLINK %s] %s\\n",sent?"OK":"FAIL",s.payload);','Serial.printf("[TELEMETRY] %s bytes=%u topic=%s\\n",sent?"Sent":"Failed",(unsigned)strlen(s.payload),tTelemetry);'); // Gọi replace để tiếp tục bước xử lý.
 replace('if(xQueueReceive(ackQueue,&s,0)==pdTRUE) mqtt.publish(tAck,s.payload,false);',`if(xQueueReceive(ackQueue,&s,0)==pdTRUE) {
        bool sent=mqtt.publish(tAck,s.payload,false);
        Serial.printf("[ACK_PUBLISH] %s %s\\n",sent?"Sent":"Failed",s.payload);
      }`); // Hoàn tất các tham số của bước xử lý hiện tại.
 replace('cnc.capNhatDieuKhien(now);\n    JsonDocument ack;',`if(cmd.kind==1) Serial.printf("[COMMAND] BOOST %ds id=%s duplicate=%s\\n",cmd.seconds,cmd.id,duplicate?"true":"false");
    else if(cmd.kind==2) { Serial.printf("[COMMAND] AUTO id=%s duplicate=%s\\n",cmd.id,duplicate?"true":"false"); if(!duplicate && loggedBoostActive) {Serial.println("[BOOST] Cancelled by AUTO");loggedBoostActive=false;} }
    else if(cmd.kind==3) Serial.printf("[COMMAND] HEAT %.1fW id=%s duplicate=%s\\n",cmd.watts,cmd.id,duplicate?"true":"false");
    else if(cmd.kind==4) Serial.printf("[COMMAND] SOURCE %s id=%s duplicate=%s\\n",cmd.value,cmd.id,duplicate?"true":"false");
    else if(cmd.kind==5) Serial.printf("[COMMAND] LOAD %s id=%s duplicate=%s\\n",cmd.value,cmd.id,duplicate?"true":"false");
    cnc.capNhatDieuKhien(now);
    JsonDocument ack;`); // Hoàn tất các tham số của bước xử lý hiện tại.
 replace('Serial.printf("[DOWNLINK] %s\\n",a.payload);','Serial.printf("[ACK] Accepted id=%s duplicate=%s state=%s pwm_raw=%d\\n",cmd.id,duplicate?"true":"false",cnc.state,cnc.duty);'); // Gọi replace để tiếp tục bước xử lý.
 replace('cnc.capNhatDieuKhien(now); ghiQuat(cnc.duty);',`cnc.capNhatDieuKhien(now); ghiQuat(cnc.duty);
  if(loggedBoostActive && !cnc.boost) Serial.println("[BOOST] Finished");
  loggedBoostActive=cnc.boost;
  if(strcmp(loggedState,cnc.state)!=0) { loggedState=cnc.state; Serial.printf("[STATE] %s\\n",cnc.state); }
  if(loggedPwm!=cnc.duty) { loggedPwm=cnc.duty; Serial.printf("[PWM] %d/255 (%.1f%%)\\n",cnc.duty,cnc.duty*100.0f/255); }`); // Hoàn tất các tham số của bước xử lý hiện tại.
 replace('Serial.printf("[LOCAL] %s\\n",s.payload);',`Serial.printf("[DATA] sensor=%.2fC sensor_ok=%s chip_model=%.2fC pwm_raw=%d pwm=%.1f%% state=%s boost_ms=%lu seq=%lu uptime_ms=%lu boot=%s heat_w=%.1f\\n",
      good?cnc.raw:NAN,good?"true":"false",chip.chipTemperature,cnc.duty,cnc.duty*100.0f/255,cnc.state,
      (unsigned long)cnc.thoiGianBoostConLai(now),(unsigned long)sequence,(unsigned long)now,bootId,chip.heatWatts);`); // Hoàn tất các tham số của bước xử lý hiện tại.
 return s; // Trả về s cho nơi gọi.
} // Kết thúc hàm instrumentSerial.
module.exports={instrumentSerial}; // Cập nhật exports bằng đối tượng dữ liệu.
