const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const cfg=require('../config.json');
const {instrumentSerial}=require('./serial-instrumentation.cjs');
const {resolveFirmwareOutput,prepareFirmwareDirectory}=require('./firmware-output.cjs');
// Sinh mã cho profile đã chọn; chỉ chạy khi được yêu cầu tạo firmware.
function buildFirmware(options={}){
 // Kiểm tra thư mục đầu ra trước khi sinh hoặc ghi tệp.
 const selected=resolveFirmwareOutput(options); // Validate before any generation or writes.
 // Đọc bản nguồn gốc có bộ điều khiển CNC.
 let s=fs.readFileSync(path.join(root,'reference/sketch.ino'),'utf8');
 // Chỉ chèn mã khi tìm đúng vị trí dự kiến, tránh sửa nhầm nguồn.
 const replace=(from,to)=>{if(!s.includes(from))throw Error('Original firmware changed; cannot patch safely: '+from);s=s.replace(from,to);};
 if(!cfg.topicRoot||/[+#\s]/.test(cfg.topicRoot)||!cfg.deviceId||!Number.isInteger(cfg.brokerPort)||cfg.brokerPort<1||cfg.brokerPort>65535)throw Error('Invalid Wokwi MQTT configuration');
 s=s.replace(/const char\* ROOT = "[^"]+";/,`const char* ROOT = ${JSON.stringify(cfg.topicRoot)};`)
    .replace(/const char\* DEVICE = "[^"]+";/,`const char* DEVICE = ${JSON.stringify(cfg.deviceId)};`)
    .replace(/const char\* BROKER = "[^"]+";/,`const char* BROKER = ${JSON.stringify(cfg.broker)};`);
 replace('mqtt.setServer(BROKER,1883)',`mqtt.setServer(BROKER,${cfg.brokerPort})`);
 // Đưa mô hình nhiệt dùng chung vào sketch được sinh.
 let model=fs.readFileSync(path.join(root,'firmware/thermal-model.h'),'utf8').replace('#pragma once','');
 const params={chipTemperature:'initialC',ambientTemperature:'ambientC',heatWatts:'heatWatts',capacityJPerC:'capacityJPerC',passiveWPerC:'passiveWPerC',fanWPerC:'fanWPerC'};
 for(const [field,key] of Object.entries(params)){
  const value=cfg.thermal[key];
  if(!Number.isFinite(value)||(['capacityJPerC','passiveWPerC'].includes(key)&&value<=0)||(['heatWatts','fanWPerC'].includes(key)&&value<0))throw Error('Invalid thermal parameter '+key);
  model=model.replace(new RegExp(field+'=[-0-9.]+f'),field+'='+value.toFixed(6)+'f');
 }
 replace('CncController cnc;',`CncController cnc;\n${model}\nChipThermalModel chip;\nuint32_t lastThermalStep=0;`);
 replace('ChipThermalModel chip;','ChipThermalModel chip;\nint controlSource=0; bool sensorDriveModel=true; float dsTemperature=NAN; uint32_t dsLastSample=0;');
 replace('int kind, seconds;','int kind, seconds; float watts; char value[24];');
 replace('char payload[768]','char payload[1280]');
 replace('tBoost[96], tMode[96], tAck[96]','tBoost[96], tMode[96], tAck[96], tHeat[96], tSimulation[96]');
 // Bổ sung lệnh đặt nguồn nhiệt, chọn MODEL/MANUAL và mức tải.
 replace('else return;\n  if(xQueueSend',`else if(strcmp(topic,tHeat)==0 && doc["heat_watts"].is<float>()) {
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
  if(xQueueSend`);
 replace('mqtt.setBufferSize(1024)','mqtt.setBufferSize(1536)');
 replace('mqtt.subscribe(tBoost,1); mqtt.subscribe(tMode,1);','mqtt.subscribe(tBoost,1); mqtt.subscribe(tMode,1); mqtt.subscribe(tHeat,1); mqtt.subscribe(tSimulation,1);');
 replace('snprintf(tMode,sizeof(tMode),"%s/cmd/mode",ROOT);','snprintf(tMode,sizeof(tMode),"%s/cmd/mode",ROOT);\n  snprintf(tHeat,sizeof(tHeat),"%s/cmd/heat",ROOT);');
 replace('snprintf(tHeat,sizeof(tHeat),"%s/cmd/heat",ROOT);','snprintf(tHeat,sizeof(tHeat),"%s/cmd/heat",ROOT);\n  snprintf(tSimulation,sizeof(tSimulation),"%s/cmd/simulation",ROOT);');
 replace('Serial.println("N14 WEEK6 V3.0 - local control separate from network");',`lastThermalStep=millis();
  Serial.println("N14 WOKWI SMART COOLING - DS18B20 input + separate CHIP THERMAL MODEL");`);
 // Bổ sung cập nhật mô hình theo thời gian và PWM thực tế.
 replace('uint32_t now=millis();\n  if(!converting',`uint32_t now=millis();
  // Integrate from elapsed simulation time using the PWM actually applied.
  // BOOST changes duty only; it never subtracts a temperature constant.
  if(sensorDriveModel) chip.step(cnc.duty,(now-lastThermalStep)/1000.0f);lastThermalStep=now;
  if(!converting`);
 replace('float t=sensors.getTempCByIndex(0); cnc.sample(t,now); converting=false;',`float t=sensors.getTempCByIndex(0); dsTemperature=t; dsLastSample=now;
    cnc.sample(t,now); converting=false; sensorReadAttempted=true;`);
 // Bổ sung thực thi lệnh; đổi nguồn vẫn giữ bảo vệ quá nhiệt và BOOST.
 replace('if(cmd.kind==1) cnc.setBoost(cmd.seconds,now); else cnc.setAuto();',`if(cmd.kind==1) cnc.setBoost(cmd.seconds,now);
    else if(cmd.kind==2) cnc.setAuto();
    else if(cmd.kind==3) chip.setHeat(cmd.watts);
    else if(cmd.kind==4) {
      sensorDriveModel=strcmp(cmd.value,"THERMAL_SIM")==0 || strcmp(cmd.value,"MODEL")==0;
      controlSource=0; // Always close the controller loop through DallasTemperature.
      if(sensorDriveModel && isfinite(dsTemperature) && dsTemperature>=-55 && dsTemperature<=125) chip.chipTemperature=dsTemperature;
      lastThermalStep=now;
      // Flush only the rolling measurements. Keep OVERHEAT and BOOST state intact.
      cnc.valid=false;cnc.raw=cnc.filtered=NAN;cnc.count=cnc.index=0;
      Serial.printf("[SOURCE] %s; filter reset, safety state retained\\n",cmd.value);
    }
    else if(cmd.kind==5) { chip.setLoad(cmd.value); Serial.printf("[LOAD] %s heat_w=%.1f\\n",chip.cncLoad,chip.heatWatts); }`);
 replace('ack["pwm_raw"]=cnc.duty;','ack["pwm_raw"]=cnc.duty; ack["control_source"]="SENSOR"; ack["sensor_drive"]=sensorDriveModel?"MODEL":"MANUAL"; ack["cnc_load"]=chip.cncLoad; ack["heat_watts"]=chip.heatWatts;');
 replace('d["overheat"]=cnc.overheat; d["boost_remaining_ms"]=cnc.remaining(now);',`d["overheat"]=cnc.overheat; d["boost_remaining_ms"]=cnc.remaining(now);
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
    d["chip_overheat"]=chip.chipTemperature>=60;`);
 // Bổ sung Boot/seq và số đo Serial để đối chiếu MQTT.
 s=instrumentSerial(s);
 s=s.replace('DS18B20 and CHIP THERMAL MODEL are independent','DS18B20 feedback; MODEL drives sensor via external UI bridge');
 // Reject commands explicitly addressed to a previous boot. Legacy payloads stay valid.
 s=s.replace('Command cmd{};', 'if(doc["boot_id"].is<const char*>() && strcmp(doc["boot_id"],bootId)!=0) return;\n  Command cmd{};');
 // The last command ID in telemetry proves execution independently of ACK delivery.
 s=s.replace('uint32_t sequence=0,', 'char lastCommandId[65]="";\nuint32_t sequence=0,');
 s=s.replace('strlcpy(seen[seenIndex++%16],cmd.id,65);','strlcpy(seen[seenIndex++%16],cmd.id,65);\n      strlcpy(lastCommandId,cmd.id,sizeof(lastCommandId));');
 s=s.replace('d["schema"]=1;', 'd["last_command_id"]=lastCommandId; d["schema"]=1;');
 // Nhánh Local chỉ đổi kết nối MQTT và tham chiếu header private.
 if(selected.profile==='local'){
  const profile=require('./mqtt-profile.cjs').loadMqttProfile('local');
  const localReplace=(name,from,to)=>{
   if(s.split(from).length!==2)throw Error('Local MQTT hook requires exactly one '+name+' anchor');
   s=s.replace(from,to);
  };
  // Header đăng nhập nằm ngoài source dùng chung, không ghi mật khẩu tại đây.
  localReplace('header','#include <PubSubClient.h>',`#include <PubSubClient.h>
// BEGIN LOCAL MQTT PRIVATE HEADER
// This header is provisioned only in the protected external staging workspace.
#include "mqtt_private.h"
#ifndef CNC_MQTT_USERNAME
#error "Local MQTT username is required"
#endif
#ifndef CNC_MQTT_PASSWORD
#error "Local MQTT password is required"
#endif
static_assert(sizeof(CNC_MQTT_USERNAME) > 1, "Local MQTT username must not be empty");
static_assert(sizeof(CNC_MQTT_PASSWORD) > 1, "Local MQTT password must not be empty");
// END LOCAL MQTT PRIVATE HEADER`);
  // Chọn địa chỉ broker mà ESP32 Wokwi truy cập được.
  localReplace('broker',`const char* BROKER = ${JSON.stringify(cfg.broker)};`,`const char* BROKER = ${JSON.stringify(profile.broker.esp32Host)};`);
  localReplace('port',`mqtt.setServer(BROKER,${cfg.brokerPort})`,`mqtt.setServer(BROKER,${profile.broker.port})`);
  // Truyền username/password private vào CONNECT của PubSubClient.
  localReplace('CONNECT','mqtt.connect(clientId.c_str(),tStatus,1,true,offline)',
   'mqtt.connect(clientId.c_str(),CNC_MQTT_USERNAME,CNC_MQTT_PASSWORD,tStatus,1,true,offline)');
 }
 // Hook source only: never read credentials or provision the private header.
 // Tạo đầu ra riêng; Local không ghi đè tệp đã tồn tại.
 const output=prepareFirmwareDirectory(options),exclusive=output.profile==='local';
 // Ghi source được sinh; đây chưa phải bước biên dịch ELF/BIN.
 fs.writeFileSync(path.join(output.outputDir,'sketch.ino'),s,exclusive?{flag:'wx'}:undefined);
 const diagram=JSON.parse(fs.readFileSync(path.join(root,'reference/diagram.json'),'utf8'));
 diagram.serialMonitor={display:'always',collapse:false,convertEol:false,newline:'lf'};
 diagram.parts.find(p=>p.id==='ds1').attrs.temperature=String(cfg.thermal.initialC);
 fs.writeFileSync(path.join(output.outputDir,'diagram.json'),JSON.stringify(diagram,null,2)+'\n',exclusive?{flag:'wx'}:undefined);
 fs.copyFileSync(path.join(root,'reference/libraries.txt'),path.join(output.outputDir,'libraries.txt'),exclusive?fs.constants.COPYFILE_EXCL:0);
 return s;
}
if(require.main===module){buildFirmware();console.log('Generated Wokwi sketch.ino, diagram.json, libraries.txt; original controller unchanged.');}
module.exports={buildFirmware};
