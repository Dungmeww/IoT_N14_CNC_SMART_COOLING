const fs=require('node:fs'),path=require('node:path'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path.
const root=path.resolve(__dirname,'..'); // Khai báo thư mục gốc để lưu kết quả path.resolve.
const cfg=require('../config.json'); // Nạp ../config.json để sử dụng cfg.
const {instrumentSerial}=require('./serial-instrumentation.cjs'); // Nạp ./serial-instrumentation.cjs để sử dụng instrumentSerial.
const {resolveFirmwareOutput,prepareFirmwareDirectory}=require('./firmware-output.cjs'); // Nạp ./firmware-output.cjs để sử dụng resolveFirmwareOutput, prepareFirmwareDirectory.
const {boChuThichCuoiDong,themChuThichTiengViet}=require('./chu-thich-firmware.cjs'); // Giữ chú thích khi ghép lại mã firmware.
// Sinh mã cho profile đã chọn; chỉ chạy khi được yêu cầu tạo firmware.
function buildFirmware(options={}){ // Hàm buildFirmware: ghép firmware theo cấu hình và profile được chọn.
 // Kiểm tra thư mục đầu ra trước khi sinh hoặc ghi tệp.
 const selected=resolveFirmwareOutput(options); // Validate before any generation or writes. | Khai báo lựa chọn build để lưu kết quả resolveFirmwareOutput.
 // Đọc bản nguồn gốc có bộ điều khiển CNC.
 const nguon=fs.readFileSync(path.join(root,'reference/sketch.ino'),'utf8'); // Đọc nguồn đã có tên hàm và chú thích tiếng Việt.
 let s=boChuThichCuoiDong(nguon); // Tách chú thích cuối dòng trước khi ghép theo các vị trí đã kiểm tra.
 // Chỉ chèn mã khi tìm đúng vị trí dự kiến, tránh sửa nhầm nguồn.
 const replace=(from,to)=>{if(!s.includes(from))throw Error('Original firmware changed; cannot patch safely: '+from);s=s.replace(from,to);}; // Khai báo replace để lưu hàm xử lý.
 if(!cfg.topicRoot||/[+#\s]/.test(cfg.topicRoot)||!cfg.deviceId||!Number.isInteger(cfg.brokerPort)||cfg.brokerPort<1||cfg.brokerPort>65535)throw Error('Invalid Wokwi MQTT configuration'); // Kiểm nhóm điều kiện về topicRoot, test, mã thiết bị, isInteger, brokerPort; chỉ chạy nhánh khi biểu thức đúng.
 s=s.replace(/const char\* ROOT = "[^"]+";/,`const char* ROOT = ${JSON.stringify(cfg.topicRoot)};`) // Cập nhật s bằng kết quả .replace.
    .replace(/const char\* DEVICE = "[^"]+";/,`const char* DEVICE = ${JSON.stringify(cfg.deviceId)};`) // Sử dụng replace cho biểu thức đang xử lý.
    .replace(/const char\* BROKER = "[^"]+";/,`const char* BROKER = ${JSON.stringify(cfg.broker)};`); // Sử dụng replace cho biểu thức đang xử lý.
 replace('mqtt.setServer(BROKER,1883)',`mqtt.setServer(BROKER,${cfg.brokerPort})`); // Gọi replace để tiếp tục bước xử lý.
 // Đưa mô hình nhiệt dùng chung vào sketch được sinh.
 const nguonMoHinh=fs.readFileSync(path.join(root,'firmware/thermal-model.h'),'utf8'); // Đọc mô hình nhiệt dùng chung.
 let model=boChuThichCuoiDong(nguonMoHinh).replace('#pragma once',''); // Bỏ chỉ thị header khi chèn mô hình trực tiếp vào sketch.
 const params={chipTemperature:'initialC',ambientTemperature:'ambientC',heatWatts:'heatWatts',capacityJPerC:'capacityJPerC',passiveWPerC:'passiveWPerC',fanWPerC:'fanWPerC'}; // Khai báo params để lưu đối tượng dữ liệu.
 for(const [field,key] of Object.entries(params)){ // Duyệt từng mục trong kết quả Object.entries để xử lý độc lập.
  const value=cfg.thermal[key]; // Khai báo value để lưu [key].
  if(!Number.isFinite(value)||(['capacityJPerC','passiveWPerC'].includes(key)&&value<=0)||(['heatWatts','fanWPerC'].includes(key)&&value<0))throw Error('Invalid thermal parameter '+key); // Chỉ xử lý nhánh này khi không có hoặc không đúng điều kiện kiểu số của value hoặc danh sách có key và value không vượt quá 0 hoặc danh sách có key và value nhỏ hơn 0.
  model=model.replace(new RegExp(field+'=[-0-9.]+f'),field+'='+value.toFixed(6)+'f'); // Cập nhật model bằng kết quả model.replace.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 replace('CncController cnc;',`CncController cnc;\n${model}\nChipThermalModel chip;\nuint32_t lastThermalStep=0;`); // Gọi replace để tiếp tục bước xử lý.
 replace('ChipThermalModel chip;','ChipThermalModel chip;\nint controlSource=0; bool sensorDriveModel=true; float dsTemperature=NAN; uint32_t dsLastSample=0;'); // Gọi replace để tiếp tục bước xử lý.
 replace('int kind, seconds;','int kind, seconds; float watts; char value[24];'); // Gọi replace để tiếp tục bước xử lý.
 replace('char payload[768]','char payload[1280]'); // Gọi replace để tiếp tục bước xử lý.
 replace('tBoost[96], tMode[96], tAck[96]','tBoost[96], tMode[96], tAck[96], tHeat[96], tSimulation[96]'); // Gọi replace để tiếp tục bước xử lý.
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
  if(xQueueSend`); // Hoàn tất các tham số của bước xử lý hiện tại.
 replace('mqtt.setBufferSize(1024)','mqtt.setBufferSize(1536)'); // Gọi replace để tiếp tục bước xử lý.
 replace('mqtt.subscribe(tBoost,1); mqtt.subscribe(tMode,1);','mqtt.subscribe(tBoost,1); mqtt.subscribe(tMode,1); mqtt.subscribe(tHeat,1); mqtt.subscribe(tSimulation,1);'); // Gọi replace để tiếp tục bước xử lý.
 replace('snprintf(tMode,sizeof(tMode),"%s/cmd/mode",ROOT);','snprintf(tMode,sizeof(tMode),"%s/cmd/mode",ROOT);\n  snprintf(tHeat,sizeof(tHeat),"%s/cmd/heat",ROOT);'); // Gọi replace để tiếp tục bước xử lý.
 replace('snprintf(tHeat,sizeof(tHeat),"%s/cmd/heat",ROOT);','snprintf(tHeat,sizeof(tHeat),"%s/cmd/heat",ROOT);\n  snprintf(tSimulation,sizeof(tSimulation),"%s/cmd/simulation",ROOT);'); // Gọi replace để tiếp tục bước xử lý.
 replace('Serial.println("N14 WEEK6 V3.0 - local control separate from network");',`lastThermalStep=millis();
  Serial.println("N14 WOKWI SMART COOLING - DS18B20 input + separate CHIP THERMAL MODEL");`); // Hoàn tất các tham số của bước xử lý hiện tại.
 // Bổ sung cập nhật mô hình theo thời gian và PWM thực tế.
 replace('uint32_t now=millis();\n  if(!converting',`uint32_t now=millis();
  // Tích phân theo thời gian mô phỏng đã trôi qua và PWM thực đang áp dụng.
  // BOOST tăng công suất quạt; nhiệt giảm theo mô hình thay vì bị trừ cố định.
  if(sensorDriveModel) chip.capNhatNhiet(cnc.duty,(now-lastThermalStep)/1000.0f);lastThermalStep=now;
  if(!converting`); // Hoàn tất các tham số của bước xử lý hiện tại.
 replace('float t=sensors.getTempCByIndex(0); cnc.nhanMau(t,now); converting=false;',`float t=sensors.getTempCByIndex(0); dsTemperature=t; dsLastSample=now;
    cnc.nhanMau(t,now); converting=false; sensorReadAttempted=true;`); // Hoàn tất các tham số của bước xử lý hiện tại.
 // Bổ sung thực thi lệnh; đổi nguồn vẫn giữ bảo vệ quá nhiệt và BOOST.
 replace('if(cmd.kind==1) cnc.batBoost(cmd.seconds,now); else cnc.chuyenTuDong();',`if(cmd.kind==1) cnc.batBoost(cmd.seconds,now);
    else if(cmd.kind==2) cnc.chuyenTuDong();
    else if(cmd.kind==3) chip.datCongSuatNhiet(cmd.watts);
    else if(cmd.kind==4) {
      sensorDriveModel=strcmp(cmd.value,"THERMAL_SIM")==0 || strcmp(cmd.value,"MODEL")==0;
      controlSource=0; // Always close the controller loop through DallasTemperature.
      if(sensorDriveModel && isfinite(dsTemperature) && dsTemperature>=-55 && dsTemperature<=125) chip.chipTemperature=dsTemperature;
      lastThermalStep=now;
      // Chỉ xóa các mẫu lọc, tiếp tục giữ chốt OVERHEAT và trạng thái BOOST.
      cnc.valid=false;cnc.raw=cnc.filtered=NAN;cnc.count=cnc.index=0;
      Serial.printf("[SOURCE] %s; filter reset, safety state retained\\n",cmd.value);
    }
    else if(cmd.kind==5) { chip.chonTai(cmd.value); Serial.printf("[LOAD] %s heat_w=%.1f\\n",chip.cncLoad,chip.heatWatts); }`); // Hoàn tất các tham số của bước xử lý hiện tại.
 replace('ack["pwm_raw"]=cnc.duty;','ack["pwm_raw"]=cnc.duty; ack["control_source"]="SENSOR"; ack["sensor_drive"]=sensorDriveModel?"MODEL":"MANUAL"; ack["cnc_load"]=chip.cncLoad; ack["heat_watts"]=chip.heatWatts;'); // Gọi replace để tiếp tục bước xử lý.
 replace('d["overheat"]=cnc.overheat; d["boost_remaining_ms"]=cnc.thoiGianBoostConLai(now);',`d["overheat"]=cnc.overheat; d["boost_remaining_ms"]=cnc.thoiGianBoostConLai(now);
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
    d["chip_overheat"]=chip.chipTemperature>=60;`); // Hoàn tất các tham số của bước xử lý hiện tại.
 // Bổ sung Boot/seq và số đo Serial để đối chiếu MQTT.
 s=instrumentSerial(s); // Cập nhật s bằng kết quả chèn log Serial để đối chiếu hoạt động firmware.
 s=s.replace('DS18B20 and CHIP THERMAL MODEL are independent','DS18B20 feedback; MODEL drives sensor via external UI bridge'); // Cập nhật s bằng kết quả s.replace.
 // Reject commands explicitly addressed to a previous boot. Legacy payloads stay valid.
 s=s.replace('Command cmd{};', 'if(doc["boot_id"].is<const char*>() && strcmp(doc["boot_id"],bootId)!=0) return;\n  Command cmd{};'); // Cập nhật s bằng kết quả s.replace.
 // The last command ID in telemetry proves execution independently of ACK delivery.
 s=s.replace('uint32_t sequence=0,', 'char lastCommandId[65]="";\nuint32_t sequence=0,'); // Cập nhật s bằng kết quả s.replace.
 s=s.replace('strlcpy(seen[seenIndex++%16],cmd.id,65);','strlcpy(seen[seenIndex++%16],cmd.id,65);\n      strlcpy(lastCommandId,cmd.id,sizeof(lastCommandId));'); // Cập nhật s bằng kết quả s.replace.
 s=s.replace('d["schema"]=1;', 'd["last_command_id"]=lastCommandId; d["schema"]=1;'); // Cập nhật s bằng kết quả s.replace.
 // Nhánh Local chỉ đổi kết nối MQTT và tham chiếu header private.
 if(selected.profile==='local'){ // Chỉ xử lý nhánh này khi hồ sơ cấu hình bằng chuỗi "local".
  const profile=require('./mqtt-profile.cjs').loadMqttProfile('local'); // Khai báo hồ sơ cấu hình để lưu kết quả .loadMqttProfile.
  const localReplace=(name,from,to)=>{ // Khai báo localReplace để lưu hàm xử lý.
   if(s.split(from).length!==2)throw Error('Local MQTT hook requires exactly one '+name+' anchor'); // Chỉ xử lý nhánh này khi độ dài dữ liệu khác 2.
   s=s.replace(from,to); // Cập nhật s bằng kết quả s.replace.
  }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  // Header đăng nhập nằm ngoài source dùng chung, không ghi mật khẩu tại đây.
  localReplace('header','#include <PubSubClient.h>',`#include <PubSubClient.h>
// BEGIN LOCAL MQTT PRIVATE HEADER
// Header chỉ được cấp tạm trong thư mục biên dịch riêng đã bảo vệ.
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
  localReplace('broker',`const char* BROKER = ${JSON.stringify(cfg.broker)};`,`const char* BROKER = ${JSON.stringify(profile.broker.esp32Host)};`); // Gọi localReplace để tiếp tục bước xử lý.
  localReplace('port',`mqtt.setServer(BROKER,${cfg.brokerPort})`,`mqtt.setServer(BROKER,${profile.broker.port})`); // Gọi localReplace để tiếp tục bước xử lý.
  // Truyền username/password private vào CONNECT của PubSubClient.
  localReplace('CONNECT','mqtt.connect(clientId.c_str(),tStatus,1,true,offline)', // Gọi localReplace để tiếp tục bước xử lý.
   'mqtt.connect(clientId.c_str(),CNC_MQTT_USERNAME,CNC_MQTT_PASSWORD,tStatus,1,true,offline)'); // Cung cấp chuỗi "mqtt.connect(clientId.c_str(),CNC_M" cho cấu hình hoặc phép kiểm.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 // Hook source only: never read credentials or provision the private header.
 // Tạo đầu ra riêng; Local không ghi đè tệp đã tồn tại.
 s=themChuThichTiengViet(s,[nguon,nguonMoHinh]); // Chú thích mọi dòng, gồm cả mã được sinh cho profile Local.
 const output=prepareFirmwareDirectory(options),exclusive=output.profile==='local'; // Khai báo output để lưu kết quả prepareFirmwareDirectory; Khai báo exclusive để lưu hồ sơ cấu hình bằng chuỗi "local".
 // Ghi source được sinh; đây chưa phải bước biên dịch ELF/BIN.
 fs.writeFileSync(path.join(output.outputDir,'sketch.ino'),s,exclusive?{flag:'wx'}:undefined); // Ghi dữ liệu vào tệp đã chọn.
 const diagram=JSON.parse(fs.readFileSync(path.join(root,'reference/diagram.json'),'utf8')); // Khai báo diagram để lưu kết quả JSON.parse.
 diagram.serialMonitor={display:'always',collapse:false,convertEol:false,newline:'lf'}; // Cập nhật serialMonitor bằng đối tượng dữ liệu.
 diagram.parts.find(p=>p.id==='ds1').attrs.temperature=String(cfg.thermal.initialC); // Cập nhật nhiệt độ bằng kết quả String.
 fs.writeFileSync(path.join(output.outputDir,'diagram.json'),JSON.stringify(diagram,null,2)+'\n',exclusive?{flag:'wx'}:undefined); // Ghi dữ liệu vào tệp đã chọn.
 fs.copyFileSync(path.join(root,'reference/libraries.txt'),path.join(output.outputDir,'libraries.txt'),exclusive?fs.constants.COPYFILE_EXCL:0); // Sao chép tệp và giữ nguyên nội dung byte.
 return s; // Trả về s cho nơi gọi.
} // Kết thúc hàm buildFirmware.
if(require.main===module){buildFirmware();console.log('Generated Wokwi sketch.ino, diagram.json, libraries.txt; original controller unchanged.');} // Chỉ xử lý nhánh này khi main bằng mô-đun.
module.exports={buildFirmware}; // Cập nhật exports bằng đối tượng dữ liệu.
