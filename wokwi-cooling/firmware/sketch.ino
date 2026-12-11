#include <Arduino.h> // Nạp API Arduino để sử dụng GPIO, thời gian và cổng Serial.
// Giao tiếp một dây với cảm biến DS18B20.
#include <OneWire.h> // Nạp giao tiếp một dây cho cảm biến DS18B20.
// Đọc nhiệt độ DS18B20 qua thư viện DallasTemperature.
#include <DallasTemperature.h> // Nạp thư viện đọc nhiệt độ DS18B20.
#include <WiFi.h> // Nạp thư viện kết nối Wi-Fi của ESP32.
// Gửi và nhận MQTT; bản Local dùng thông tin đăng nhập từ header private.
#include <PubSubClient.h> // Nạp thư viện gửi và nhận bản tin MQTT.
#include <ArduinoJson.h> // Nạp thư viện giải mã lệnh và tạo dữ liệu JSON.
#include <freertos/FreeRTOS.h> // Nạp hệ điều hành FreeRTOS để chạy tác vụ mạng riêng.
#include <freertos/queue.h> // Nạp hàng đợi trao đổi dữ liệu giữa các tác vụ.
#include <esp_arduino_version.h> // Đọc phiên bản Arduino ESP32 để chọn API PWM phù hợp.
#include <esp_system.h> // Nạp API tạo mã Boot ngẫu nhiên và đọc nguyên nhân khởi động.

// Bộ điều khiển được đóng gói trực tiếp trong sketch.ino.
#include <stdint.h> // Nạp các kiểu số nguyên có kích thước cố định.
#include <math.h> // Nạp hàm toán học, giá trị NAN và phép kiểm số hữu hạn.
// Logic dùng chung cho ESP32 và kiểm thử trên máy tính.
// Bộ điều khiển nhiệt và quạt, chạy độc lập với kết nối mạng.
struct CncController { // Khai báo bộ điều khiển nhiệt độ và quạt độc lập với mạng.
  // Giữ số đo mới nhất và ba mẫu dùng để làm mượt nhiệt độ.
  float raw = NAN, filtered = NAN, samples[3] = {0,0,0}; // Lưu số đo gốc, nhiệt đã lọc và bộ đệm trung bình ba mẫu.
  unsigned count = 0, index = 0; // Đếm số mẫu hợp lệ và vị trí ghi trong bộ đệm vòng.
  uint32_t lastSample = 0, boostStart = 0, boostMs = 0; // Lưu mốc lấy mẫu, mốc bắt đầu BOOST và thời lượng BOOST.
  bool valid = false, overheat = false, boost = false; // Lưu cờ cảm biến hợp lệ, quá nhiệt và BOOST đang hoạt động.
  const char* state = "SENSOR_FAULT"; // Khởi tạo trạng thái lỗi cảm biến cho tới khi có số đo hợp lệ.
  int duty = 255; // Khởi tạo quạt ở PWM tối đa 255 để bảo vệ khi chưa có số đo.
  // Nhận một số đo mới từ cảm biến.
  void nhanMau(float t, uint32_t now) { // Nhận số đo DS18B20 và cập nhật bộ lọc cùng chốt quá nhiệt.
    // Loại số đo không hợp lệ hoặc ngoài khoảng -55 đến 125°C.
    if (!isfinite(t) || t < -55 || t > 125) { // Loại nhiệt độ không hữu hạn hoặc ngoài dải DS18B20 từ -55 đến 125°C.
      valid = false; raw = filtered = NAN; count = index = 0; return; // Đánh dấu cảm biến lỗi, xóa số đo và bộ đệm rồi kết thúc nhận mẫu.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    raw = t; valid = true; lastSample = now; // Lưu số đo hợp lệ và thời điểm nhận mẫu mới.
    samples[index] = t; index = (index+1)%3; if (count<3) count++; // Ghi mẫu vào bộ đệm vòng ba phần tử và cập nhật số mẫu đang có.
    // Lấy trung bình tối đa ba mẫu để quạt ít dao động.
    float sum=0; for(unsigned i=0;i<count;i++) sum+=samples[i]; filtered=sum/count; // Tính trung bình các mẫu hiện có để làm mượt nhiệt điều khiển.
    // Bảo vệ quá nhiệt từ 60°C; chỉ nhả khi nhiệt độ xuống 57°C.
    if(t>=60) overheat=true; else if(t<=57) overheat=false; // Chốt quá nhiệt khi đạt 60°C; chỉ gỡ chốt khi xuống 57°C.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  // Bật quạt tối đa theo số giây yêu cầu.
  bool batBoost(int seconds, uint32_t now) { // Bật quạt tối đa trong khoảng thời gian yêu cầu.
    if(seconds<1 || seconds>120) return false; // Chỉ cho phép BOOST kéo dài từ 1 đến 120 giây.
    boost=true; boostStart=now; boostMs=seconds*1000u; return true; // Bật BOOST, lưu mốc bắt đầu và đổi thời lượng sang mili giây.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  // Tắt BOOST để trở về điều khiển tự động; bảo vệ vẫn ưu tiên.
  void chuyenTuDong() { boost=false; } // Hủy BOOST để quay về điều khiển tự động; vẫn giữ bảo vệ.
  // Tính thời gian BOOST còn lại.
  uint32_t thoiGianBoostConLai(uint32_t now) const { // Tính số mili giây BOOST còn lại, kể cả khi bộ đếm thời gian quay vòng.
    uint32_t age=now-boostStart; return boost && age<boostMs ? boostMs-age : 0; // Tính thời gian đã chạy và trả về thời lượng BOOST còn lại.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  // Cập nhật chế độ và PWM theo nhiệt độ hiện tại.
  void capNhatDieuKhien(uint32_t now) { // Chọn chế độ và tính PWM theo cảm biến, quá nhiệt và BOOST.
    if(boost && now-boostStart>=boostMs) boost=false; // Tắt BOOST khi đã chạy đủ thời lượng yêu cầu.
    float p=100; // Mặc định quạt 100% để ưu tiên các trạng thái bảo vệ.
    // Mất số đo hợp lệ trong 2,5 giây thì chuyển sang bảo vệ cảm biến.
    if(!valid || now-lastSample>=2500) state="SENSOR_FAULT"; // Đặt SENSOR_FAULT khi chưa có mẫu hợp lệ hoặc mẫu cũ từ 2,5 giây.
    else if(overheat) state="OVERHEAT"; // Ưu tiên trạng thái bảo vệ OVERHEAT khi chốt quá nhiệt còn bật.
    else if(boost) state="BOOST"; // Chọn trạng thái BOOST khi không có lỗi hoặc quá nhiệt ưu tiên cao hơn.
    else { // Xử lý chế độ tự động khi không cần bảo vệ hay BOOST.
      state="AUTO"; // Đặt tên trạng thái điều khiển tự động AUTO.
      // AUTO: 40/50/60°C tương ứng khoảng 30/70/100% công suất quạt.
      p=filtered<=40?30:filtered<=50?30+4*(filtered-40):filtered<60?70+3*(filtered-50):100; // Nội suy công suất quạt theo nhiệt đã lọc: 40/50/60°C ứng với 30/70/100%.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    // Đổi phần trăm công suất sang PWM 8 bit, từ 0 đến 255.
    duty=(int)lroundf(p*255/100); if(duty<0)duty=0; if(duty>255)duty=255; // Làm tròn PWM 8 bit và giới hạn trong khoảng 0 đến 255.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
}; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.


// Gốc topic chung; các bản tin của đồ án nằm dưới nhánh này.
const char* ROOT = "n14/cnc/476196575269685249"; // Đặt gốc topic MQTT chung cho dữ liệu và lệnh của đồ án.
// Tên định danh thiết bị trong payload.
const char* DEVICE = "n14-cnc-01"; // Đặt mã thiết bị để loại lệnh và dữ liệu gửi nhầm máy.
// Địa chỉ mặc định HiveMQ; generator chọn địa chỉ khác cho profile Local.
const char* BROKER = "broker.hivemq.com"; // Đặt địa chỉ broker MQTT theo profile được chọn.
// Chân ESP32: cảm biến D4, quạt D16, còi D18.
const int SENSOR_PIN=4, FAN_PIN=16, BUZZER_PIN=18; // Gán chân DS18B20 D4, quạt D16 và còi D18 trên ESP32.
OneWire wire(SENSOR_PIN); // Tạo bus một dây tại chân nối DS18B20.
DallasTemperature sensors(&wire); // Tạo đối tượng đọc cảm biến trên bus một dây.
CncController cnc; // Tạo bộ điều khiển quạt và các trạng thái bảo vệ.

#include <math.h> // Nạp hàm toán học, giá trị NAN và phép kiểm số hữu hạn.
#include <string.h> // Nạp hàm so sánh và xử lý chuỗi ký tự C.
// Mô hình tích phân nhiệt; config.json cung cấp giá trị mặc định khi dựng firmware.
// Cầu nối cập nhật DS18B20; bộ điều khiển luôn đọc cảm biến qua DallasTemperature.
// Mô hình nhiệt trên ESP32; bridge đưa nhiệt mô hình sang ds1 rồi ESP32 đọc lại.
struct ChipThermalModel { // Khai báo mô hình nhiệt được tích phân theo PWM và thời gian.
  // Nhiệt ban đầu 45°C, môi trường 25°C, nguồn nhiệt ban đầu 50 W.
  float chipTemperature=45.000000f, ambientTemperature=25.000000f, heatWatts=50.000000f; // Đặt nhiệt ban đầu, nhiệt môi trường và công suất nguồn nhiệt.
  const char* cncLoad="NORMAL_LOAD"; // Khởi tạo mức tải CNC bình thường.
  // Các hệ số quyết định tốc độ nóng lên và tản nhiệt.
  const float capacityJPerC=45.000000f, passiveWPerC=0.350000f, fanWPerC=4.000000f; // Đặt nhiệt dung và hệ số tản nhiệt thụ động, tản nhiệt bằng quạt.
  // Tính nhiệt sau khoảng thời gian vừa trôi qua.
  void capNhatNhiet(int pwmRaw, float seconds) { // Tính nhiệt độ mô hình sau khoảng thời gian vừa trôi qua.
    if(seconds<=0 || !isfinite(seconds)) return; // Bỏ qua bước thời gian bằng không, âm hoặc không hữu hạn.
    // PWM càng cao thì hệ số tản nhiệt càng lớn.
    const float k=passiveWPerC+fanWPerC*(float)pwmRaw/255.0f; // Tính hệ số tản nhiệt từ công suất PWM thực tế của quạt.
    // Nhiệt độ cân bằng ứng với nguồn nhiệt và mức làm mát hiện tại.
    const float equilibrium=ambientTemperature+heatWatts/k; // Tính nhiệt độ cân bằng ứng với tải và khả năng làm mát hiện tại.
    // Cập nhật nhiệt theo cân bằng nhiệt, không trừ nhiệt cố định khi BOOST.
    chipTemperature=equilibrium+(chipTemperature-equilibrium)*expf(-k*seconds/capacityJPerC); // Tích phân phương trình nhiệt để nhiệt thay đổi liên tục theo thời gian.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  // Đặt nguồn nhiệt tùy chỉnh, chỉ nhận từ 0 đến 500 W.
  bool datCongSuatNhiet(float watts) { // Đặt công suất nguồn nhiệt trong khoảng 0 đến 500 W.
    if(!isfinite(watts)||watts<0||watts>500) return false; // Từ chối công suất không hữu hạn hoặc ngoài khoảng 0 đến 500 W.
    heatWatts=watts;cncLoad="CUSTOM";return true; // Ghi công suất tùy chỉnh, đánh dấu tải CUSTOM và báo thành công.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  // Chọn tải nghỉ, bình thường hoặc nặng với các mức 5/50/225 W.
  bool chonTai(const char* load) { // Đặt tải nghỉ, tải thường hoặc tải nặng cho mô hình nhiệt.
    if(!load) return false; // Từ chối lựa chọn tải không có chuỗi tên.
    if(strcmp(load,"IDLE")==0) { cncLoad="IDLE";heatWatts=5.0f;return true; } // Chọn tải nghỉ với nguồn nhiệt 5 W.
    if(strcmp(load,"NORMAL_LOAD")==0) { cncLoad="NORMAL_LOAD";heatWatts=50.0f;return true; } // Chọn tải thường với nguồn nhiệt 50 W.
    if(strcmp(load,"HEAVY_LOAD")==0) { cncLoad="HEAVY_LOAD";heatWatts=225.0f;return true; } // Chọn tải nặng với nguồn nhiệt 225 W.
    return false; // Báo lựa chọn hoặc tham số không hợp lệ.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
}; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

ChipThermalModel chip; // Tạo mô hình nhiệt của trục chính.
int controlSource=0; bool sensorDriveModel=true; float dsTemperature=NAN; uint32_t dsLastSample=0; // Luôn điều khiển qua DS18B20; chọn MODEL hoặc MANUAL cho cách cập nhật cảm biến.
uint32_t lastThermalStep=0; // Ghi mốc thời gian cập nhật mô hình nhiệt.
struct Command { int kind, seconds; float watts; char value[24]; char id[65]; }; // Khai báo cấu trúc lưu nội dung lệnh và mã nhận diện.
struct Snapshot { char payload[1280]; }; // Khai báo bộ đệm JSON để truyền số đo hoặc ACK qua hàng đợi.
// Hàng đợi trao đổi lệnh, số đo và ACK giữa tác vụ mạng và điều khiển.
QueueHandle_t commandQueue, sampleQueue, ackQueue; // Khai báo hàng đợi lệnh, telemetry và ACK giữa hai tác vụ.
char tTelemetry[96], tStatus[96], tEvent[96], tBoost[96], tMode[96], tAck[96], tHeat[96], tSimulation[96]; // Dành bộ nhớ cho tên các topic dữ liệu, trạng thái và lệnh.
char bootId[24]; // Dành bộ nhớ cho mã phiên khởi động ESP32.
char lastCommandId[65]=""; // Lưu mã lệnh đã thực thi gần nhất để telemetry xác nhận.
uint32_t sequence=0, requestAt=0, nextRequest=0, lastPublish=0; // Theo dõi thứ tự telemetry, lần yêu cầu đo và lần gửi gần nhất.
bool converting=false; // Theo dõi phép chuyển đổi nhiệt đang chờ cảm biến hoàn thành.
bool loggedBoostActive=false; // Nhớ trạng thái BOOST đã ghi log ở vòng trước.
const char* loggedState=""; // Nhớ trạng thái điều khiển đã ghi log gần nhất.
int loggedPwm=-1; // Nhớ PWM đã ghi log để chỉ báo khi giá trị đổi.
bool sensorReadAttempted=false; // Ghi nhận đã thử đọc cảm biến để tránh báo còi lỗi ngay khi bật máy.

// Hàm nhận MQTT chỉ chạy trong tác vụ mạng và chuyển lệnh qua hàng đợi.
// Nhận MQTT, kiểm dữ liệu rồi đưa lệnh vào hàng đợi.
void nhanLenhMqtt(char* topic, byte* bytes, unsigned int length) { // Kiểm tra bản tin MQTT rồi đưa lệnh hợp lệ vào hàng đợi.
  // Giới hạn kích thước lệnh trước khi đọc JSON.
  if(length==0 || length>384) return; // Bỏ bản tin rỗng hoặc dài quá 384 byte.
  JsonDocument doc; // Tạo tài liệu JSON để đọc nội dung lệnh.
  if(deserializeJson(doc,bytes,length)) { Serial.println("[REJECT] JSON sai"); return; } // Từ chối bản tin JSON sai định dạng và ghi lý do ra Serial.
  if(!doc["id"].is<const char*>() || strlen(doc["id"])==0 || strlen(doc["id"])>64) return; // Yêu cầu mã lệnh là chuỗi không rỗng, dài tối đa 64 ký tự.
  // Chỉ nhận lệnh dành cho đúng thiết bị.
  if(!doc["device_id"].is<const char*>() || strcmp(doc["device_id"],DEVICE)!=0) return; // Chỉ nhận lệnh có device_id trùng mã thiết bị.
  if(doc["boot_id"].is<const char*>() && strcmp(doc["boot_id"],bootId)!=0) return; // Bỏ lệnh chỉ định mã Boot khác phiên ESP32 hiện tại.
  Command cmd{}; strlcpy(cmd.id,doc["id"],sizeof(cmd.id)); // Khởi tạo lệnh và sao chép mã nhận diện vào bộ đệm giới hạn.
  if(strcmp(topic,tBoost)==0 && doc["command"].is<const char*>() && strcmp(doc["command"],"BOOST")==0 && doc["duration"].is<int>()) { // Nhận lệnh BOOST đúng topic, tên lệnh và kiểu thời lượng nguyên.
    cmd.kind=1; cmd.seconds=doc["duration"].as<int>(); // Đánh dấu loại BOOST và đọc số giây yêu cầu.
    if(cmd.seconds<1 || cmd.seconds>120) return; // Từ chối BOOST ngoài khoảng 1 đến 120 giây.
  } else if(strcmp(topic,tMode)==0 && doc["mode"].is<const char*>() && strcmp(doc["mode"],"AUTO")==0) cmd.kind=2; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  else if(strcmp(topic,tHeat)==0 && doc["heat_watts"].is<float>()) { // Nhận lệnh đặt công suất nhiệt trên đúng topic và đúng kiểu số.
    cmd.kind=3;cmd.watts=doc["heat_watts"].as<float>(); // Đặt loại lệnh nguồn nhiệt và lấy công suất yêu cầu từ JSON.
    if(!isfinite(cmd.watts)||cmd.watts<0||cmd.watts>500) return; // Từ chối công suất không hữu hạn hoặc ngoài khoảng 0 đến 500 W.
  } else if(strcmp(topic,tSimulation)==0 && doc["control_source"].is<const char*>()) { // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    const char* source=doc["control_source"]; // Đọc lựa chọn cách cập nhật cảm biến từ lệnh.
    if(strcmp(source,"SENSOR")!=0 && strcmp(source,"THERMAL_SIM")!=0 && strcmp(source,"MODEL")!=0 && strcmp(source,"MANUAL")!=0) return; // Chỉ nhận tên nguồn SENSOR, THERMAL_SIM, MODEL hoặc MANUAL.
    cmd.kind=4; strlcpy(cmd.value,source,sizeof(cmd.value)); // Đánh dấu lệnh đổi nguồn và sao chép lựa chọn vào bộ đệm giới hạn.
  } else if(strcmp(topic,tSimulation)==0 && doc["cnc_load"].is<const char*>()) { // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    const char* load=doc["cnc_load"]; // Đọc tên mức tải CNC trong lệnh.
    if(strcmp(load,"IDLE")!=0 && strcmp(load,"NORMAL_LOAD")!=0 && strcmp(load,"HEAVY_LOAD")!=0) return; // Chọn tải nghỉ với nguồn nhiệt 5 W.
    cmd.kind=5; strlcpy(cmd.value,load,sizeof(cmd.value)); // Đánh dấu lệnh chọn tải và sao chép tên tải vào bộ đệm giới hạn.
  } else return; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  if(xQueueSend(commandQueue,&cmd,0)!=pdTRUE) Serial.println("[REJECT] Hang doi lenh day"); // Đưa lệnh vào hàng đợi không chờ; báo từ chối nếu hàng đợi đầy.
} // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

// Tác vụ mạng quản lý Wi-Fi, MQTT, gửi số đo và ACK.
void tacVuMang(void*) { // Chạy Wi-Fi và MQTT trên tác vụ riêng, không chặn điều khiển quạt.
  WiFiClient transport; // Tạo kết nối TCP dùng bên dưới giao thức MQTT.
  PubSubClient mqtt(transport); // Tạo MQTT client sử dụng kết nối TCP vừa khai báo.
  // Chọn broker và hàm nhận lệnh.
  mqtt.setServer(BROKER,1883); mqtt.setCallback(nhanLenhMqtt); // Đặt broker MQTT và đăng ký hàm nhận lệnh.
  // Cấu hình bộ đệm, keep_alive 15 giây và thời gian chờ socket.
  mqtt.setBufferSize(1536); mqtt.setKeepAlive(15); mqtt.setSocketTimeout(1); // Đặt bộ đệm MQTT, keep-alive 15 giây và chờ socket tối đa 1 giây.
  // Kết nối mạng Wi-Fi mô phỏng Wokwi-GUEST.
  WiFi.mode(WIFI_STA); WiFi.setAutoReconnect(true); WiFi.begin("Wokwi-GUEST","",6); // Bật Wi-Fi trạm, tự kết nối lại và vào mạng mô phỏng Wokwi-GUEST.
  uint32_t wifiTry=millis(), brokerTry=millis()-5000, wifiRetryCount=0; // Đặt mốc thử kết nối Wi-Fi, MQTT và bộ đếm số lần kết nối lại.
  bool wifiKnown=false, wifiWasUp=false, mqttWasUp=false; // Nhớ trạng thái Wi-Fi và MQTT để chỉ ghi log lúc thay đổi.
  // Ghép tên thiết bị với Boot để phân biệt từng lần khởi động.
  String clientId=String(DEVICE)+"-"+bootId; // Ghép mã thiết bị với Boot thành client ID riêng của mỗi phiên.
  char online[96]; snprintf(online,sizeof(online),"{\"device_id\":\"%s\",\"online\":true}",DEVICE); // Tạo bản tin JSON thông báo thiết bị online.
  // LWT offline được broker phát nếu thiết bị mất kết nối bất thường.
  char offline[96]; snprintf(offline,sizeof(offline),"{\"device_id\":\"%s\",\"online\":false}",DEVICE); // Tạo bản tin LWT offline để broker phát khi thiết bị mất kết nối.
  for(;;) { // Lặp liên tục tác vụ mạng đến khi ESP32 dừng.
    uint32_t now=millis(); // Đọc thời gian ESP32 hiện tại tính bằng mili giây.
    bool wifiUp=WiFi.status()==WL_CONNECTED; // Kiểm tra ESP32 đã kết nối Wi-Fi hay chưa.
    if(!wifiKnown || wifiWasUp!=wifiUp) { // Phát hiện lần kiểm tra đầu tiên hoặc trạng thái Wi-Fi vừa đổi.
      wifiKnown=true;wifiWasUp=wifiUp; // Ghi nhớ đã biết trạng thái Wi-Fi và giá trị vừa đọc.
      if(wifiUp) Serial.printf("[WIFI] Connected ip=%s\n",WiFi.localIP().toString().c_str()); // Ghi địa chỉ IP khi kết nối Wi-Fi thành công.
      else Serial.printf("[WIFI] Disconnected status=%d\n",(int)WiFi.status()); // Ghi mã trạng thái khi Wi-Fi mất kết nối.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    if(mqttWasUp && !mqtt.connected()) { Serial.printf("[MQTT] Disconnected rc=%d\n",mqtt.state()); mqttWasUp=false; } // Phát hiện MQTT vừa mất kết nối và ghi nguyên nhân.
    if(!wifiUp) { // Xử lý trường hợp Wi-Fi chưa kết nối.
      if(mqtt.connected()) { mqtt.disconnect(); mqttWasUp=false; Serial.println("[MQTT] Disconnected (WiFi offline)"); } // Kết nối MQTT kèm LWT và xử lý khi kết nối thành công.
      // Đợi lần kết nối Wi-Fi đầu tiên hoàn tất trước khi thử lại.
      // Gọi ngắt/kết nối liên tục có thể làm quá trình vào gateway phải bắt đầu lại.
      if(now-wifiTry>=30000) { // Chỉ thử kết nối lại Wi-Fi sau mỗi 30 giây.
        wifiTry=now; // Ghi lại mốc vừa thử kết nối Wi-Fi.
        bool requested=WiFi.reconnect(); // Yêu cầu thư viện Wi-Fi kết nối lại và lưu kết quả yêu cầu.
        Serial.printf("[WIFI] Reconnect attempt=%lu status=%d accepted=%d\n",(unsigned long)++wifiRetryCount,(int)WiFi.status(),requested?1:0); // Ghi thông tin vận hành hiện tại ra cổng Serial.
      } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    } else if(!mqtt.connected() && now-brokerTry>=5000) { // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
      brokerTry=now; // Ghi lại thời điểm thử kết nối broker MQTT.
      // Kết nối MQTT kèm LWT; generator Local bổ sung username/password private.
      if(mqtt.connect(clientId.c_str(),tStatus,1,true,offline)) { // Kết nối MQTT kèm LWT và xử lý khi kết nối thành công.
        // Đăng ký nhận lệnh và công bố trạng thái online retained.
        mqtt.subscribe(tBoost,1); mqtt.subscribe(tMode,1); mqtt.subscribe(tHeat,1); mqtt.subscribe(tSimulation,1); mqtt.publish(tStatus,online,true); // Đăng ký nhận các nhóm lệnh với QoS 1 và công bố trạng thái online retained.
        mqttWasUp=true; Serial.println("[MQTT] Connected; subscribed BOOST/AUTO/HEAT"); // Đánh dấu MQTT đã kết nối và ghi các nhóm lệnh đã đăng ký.
      } else Serial.printf("[MQTT] Disconnected; reconnect later rc=%d\n",mqtt.state()); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    if(mqtt.connected()) { // Đóng MQTT khi Wi-Fi mất và cập nhật dấu kết nối.
      // Duy trì MQTT và xử lý bản tin đến, gồm keep_alive.
      mqtt.loop(); Snapshot s; // Duy trì MQTT, gọi xử lý bản tin đến và tạo bộ đệm gửi dữ liệu.
      if(xQueueReceive(sampleQueue,&s,0)==pdTRUE) { // Lấy số đo mới nhất từ hàng đợi mà không chặn tác vụ.
        // Gửi telemetry mới; không lưu retained.
        bool sent=mqtt.publish(tTelemetry,s.payload,false); // Gửi telemetry không retained và ghi nhận kết quả publish.
        Serial.printf("[TELEMETRY] %s bytes=%u topic=%s\n",sent?"Sent":"Failed",(unsigned)strlen(s.payload),tTelemetry); // Ghi thông tin vận hành hiện tại ra cổng Serial.
      } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
      // Gửi ACK lấy từ tác vụ thực thi điều khiển.
      if(xQueueReceive(ackQueue,&s,0)==pdTRUE) { // Lấy ACK từ hàng đợi để tác vụ mạng gửi đi.
        bool sent=mqtt.publish(tAck,s.payload,false); // Gửi ACK không retained và lưu kết quả gửi.
        Serial.printf("[ACK_PUBLISH] %s %s\n",sent?"Sent":"Failed",s.payload); // Ghi thông tin vận hành hiện tại ra cổng Serial.
      } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    vTaskDelay(pdMS_TO_TICKS(10)); // Nhường CPU khoảng 10 ms trước lượt xử lý mạng tiếp theo.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

// Áp dụng PWM thực lên chân điều khiển quạt.
void ghiQuat(int duty) { // Ghi PWM ra chân điều khiển quạt.
#if ESP_ARDUINO_VERSION_MAJOR >= 3 // Chọn API PWM dành cho Arduino ESP32 phiên bản 3 trở lên.
  ledcWrite(FAN_PIN,duty); // Ghi PWM vào chân quạt bằng API Arduino ESP32 phiên bản 3.
#else // Dùng nhánh tương thích với Arduino ESP32 phiên bản cũ.
  ledcWrite(0,duty); // Ghi PWM vào kênh 0 bằng API Arduino ESP32 phiên bản cũ.
#endif // Kết thúc điều kiện biên dịch.
} // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

enum BuzzerPattern : uint8_t { BUZZER_OFF, BUZZER_TEMP, BUZZER_OVERHEAT, BUZZER_SENSOR_FAULT }; // Khai báo các kiểu còi: tắt, cảnh báo nhiệt, quá nhiệt và lỗi cảm biến.
BuzzerPattern buzzerPattern=BUZZER_OFF; // Khởi tạo còi ở trạng thái tắt.
uint32_t buzzerPatternStarted=0; // Lưu thời điểm bắt đầu mẫu nhịp còi.
uint16_t buzzerFrequency=0; // Lưu tần số còi đang phát.
uint16_t lastLoggedBuzzerFrequency=0xFFFF; // Đặt giá trị ban đầu để lần đổi tần số đầu tiên được ghi log.
int lastLoggedBuzzerPattern=-1; // Đặt dấu chưa ghi mẫu nhịp còi lần nào.

void ghiTanSoCoi(uint16_t frequency) { // Đặt tần số còi và bỏ qua nếu tần số không thay đổi.
  if(frequency==buzzerFrequency) return; // Bỏ qua nếu tần số yêu cầu giống tần số còi hiện tại.
  buzzerFrequency=frequency; // Lưu tần số mới sẽ phát ra còi.
#if ESP_ARDUINO_VERSION_MAJOR >= 3 // Chọn API PWM dành cho Arduino ESP32 phiên bản 3 trở lên.
  ledcWriteTone(BUZZER_PIN,frequency); // Đặt tần số còi theo chân GPIO bằng API ESP32 phiên bản 3.
#else // Dùng nhánh tương thích với Arduino ESP32 phiên bản cũ.
  ledcWriteTone(1,frequency); // Đặt tần số còi trên kênh 1 bằng API ESP32 phiên bản cũ.
#endif // Kết thúc điều kiện biên dịch.
} // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

void khoiTaoCoi() { // Khởi tạo kênh PWM dùng cho còi cảnh báo.
#if ESP_ARDUINO_VERSION_MAJOR >= 3 // Chọn API PWM dành cho Arduino ESP32 phiên bản 3 trở lên.
  if(!ledcAttach(BUZZER_PIN,2000,10)) Serial.println("[FAULT] Buzzer LEDC attach failed"); // Gắn PWM còi 2 kHz, độ phân giải 10 bit và báo lỗi nếu thất bại.
#else // Dùng nhánh tương thích với Arduino ESP32 phiên bản cũ.
  ledcSetup(1,2000,10); ledcAttachPin(BUZZER_PIN,1); // Khởi tạo PWM còi 2 kHz, 10 bit và gắn chân còi vào kênh 1.
#endif // Kết thúc điều kiện biên dịch.
  ghiTanSoCoi(0); // Tắt âm còi sau khi khởi tạo.
} // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

// Chọn nhịp còi theo cảnh báo nhiệt hoặc lỗi cảm biến.
void capNhatCoi(uint32_t now) { // Cập nhật nhịp còi theo cảnh báo nhiệt và lỗi cảm biến.
  BuzzerPattern next=BUZZER_OFF; // Mặc định không phát âm cảnh báo.
  if(strcmp(cnc.state,"SENSOR_FAULT")==0 && sensorReadAttempted) next=BUZZER_SENSOR_FAULT; // Chọn nhịp lỗi cảm biến sau khi đã thử đọc ít nhất một lần.
  else if(strcmp(cnc.state,"OVERHEAT")==0) next=BUZZER_OVERHEAT; // Chọn nhịp còi quá nhiệt khi bộ điều khiển báo OVERHEAT.
  else if(cnc.valid && cnc.filtered>=50.0f && cnc.filtered<60.0f) next=BUZZER_TEMP; // Chọn nhịp cảnh báo khi nhiệt đã lọc từ 50 đến dưới 60°C.

  if(next!=buzzerPattern) { // Khởi động lại nhịp còi khi loại cảnh báo thay đổi.
    buzzerPattern=next; // Lưu loại nhịp còi mới.
    buzzerPatternStarted=now; // Đặt mốc bắt đầu chu kỳ còi mới.
    lastLoggedBuzzerPattern=-1; // Buộc ghi log khi mẫu nhịp còi vừa đổi.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

  const uint32_t elapsed=now-buzzerPatternStarted; // Tính thời gian đã trôi qua kể từ khi bắt đầu mẫu nhịp còi.
  const uint32_t phase=buzzerPattern==BUZZER_TEMP ? elapsed%1500u : // Tính vị trí trong chu kỳ 1.500 ms cho cảnh báo nhiệt thông thường.
                       buzzerPattern==BUZZER_OVERHEAT ? elapsed%1100u : // Dùng chu kỳ 1.100 ms cho nhịp còi quá nhiệt.
                       buzzerPattern==BUZZER_SENSOR_FAULT ? elapsed%1800u : 0u; // Dùng chu kỳ 1.800 ms cho lỗi cảm biến; không cảnh báo thì pha bằng 0.
  uint16_t frequency=0; // Mặc định tần số bằng 0 để còi im giữa các nhịp.
  if(buzzerPattern==BUZZER_TEMP && phase<150u) frequency=2000; // Phát 2 kHz trong 150 ms đầu mỗi chu kỳ cảnh báo nhiệt.
  else if(buzzerPattern==BUZZER_OVERHEAT && (phase<160u || (phase>=260u && phase<420u) || (phase>=520u && phase<680u))) frequency=2400; // Phát ba nhịp 2,4 kHz trong mỗi chu kỳ cảnh báo quá nhiệt.
  else if(buzzerPattern==BUZZER_SENSOR_FAULT && phase<240u) frequency=650; // Phát âm 650 Hz trong 240 ms đầu của chu kỳ lỗi cảm biến.
  else if(buzzerPattern==BUZZER_SENSOR_FAULT && phase>=450u && phase<690u) frequency=1300; // Phát âm 1.300 Hz ở khoảng 450 đến dưới 690 ms của chu kỳ lỗi cảm biến.
  ghiTanSoCoi(frequency); // Áp dụng tần số còi vừa tính lên phần cứng.

  if(lastLoggedBuzzerPattern!=(int)buzzerPattern || lastLoggedBuzzerFrequency!=buzzerFrequency) { // Chỉ ghi log khi loại nhịp hoặc tần số còi thay đổi.
    lastLoggedBuzzerPattern=(int)buzzerPattern; // Nhớ loại nhịp còi đã ghi log.
    lastLoggedBuzzerFrequency=buzzerFrequency; // Nhớ tần số còi đã ghi log.
    const char* name=buzzerPattern==BUZZER_SENSOR_FAULT?"SENSOR_FAULT":buzzerPattern==BUZZER_OVERHEAT?"OVERHEAT":buzzerPattern==BUZZER_TEMP?"TEMP_WARN":"OFF"; // Đổi loại nhịp thành tên trạng thái để hiển thị trong log.
    Serial.printf("[BUZZER] pattern=%s tone=%uHz\n",name,(unsigned)buzzerFrequency); // Ghi thông tin vận hành hiện tại ra cổng Serial.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

// Khởi tạo phần cứng và hàng đợi khi ESP32 bật lên.
void setup() { // Hàm Arduino bắt buộc: khởi tạo phần cứng và tác vụ khi bật máy.
  Serial.begin(115200); // Mở cổng Serial ở tốc độ 115.200 baud.
  Serial.println("=== CNC SMART COOLING ==="); // Ghi thông tin vận hành hiện tại ra cổng Serial.
  Serial.println("[BOOT] Serial ready at 115200; DS18B20 feedback; MODEL drives sensor via external UI bridge"); // Ghi thông tin vận hành hiện tại ra cổng Serial.
  // Tạo Boot mới cho mỗi lần khởi động ESP32.
  snprintf(bootId,sizeof(bootId),"%08lx",(unsigned long)esp_random()); // Tạo mã Boot ngẫu nhiên tám chữ số hệ mười sáu cho phiên ESP32.
  Serial.printf("[BOOT] id=%s reset_reason=%d free_heap=%lu\n",bootId,(int)esp_reset_reason(),(unsigned long)ESP.getFreeHeap()); // Ghi thông tin vận hành hiện tại ra cổng Serial.
  snprintf(tTelemetry,sizeof(tTelemetry),"%s/telemetry",ROOT); // Ghép topic gửi số đo telemetry.
  snprintf(tStatus,sizeof(tStatus),"%s/status",ROOT); // Ghép topic thông báo trạng thái online/offline.
  snprintf(tEvent,sizeof(tEvent),"%s/event",ROOT); // Ghép topic sự kiện của thiết bị.
  snprintf(tAck,sizeof(tAck),"%s/ack",ROOT); // Ghép topic ACK xác nhận lệnh.
  snprintf(tBoost,sizeof(tBoost),"%s/cmd/boost",ROOT); // Ghép topic nhận lệnh BOOST.
  snprintf(tMode,sizeof(tMode),"%s/cmd/mode",ROOT); // Ghép topic nhận lệnh AUTO.
  snprintf(tHeat,sizeof(tHeat),"%s/cmd/heat",ROOT); // Ghép topic nhận lệnh đặt nguồn nhiệt.
  snprintf(tSimulation,sizeof(tSimulation),"%s/cmd/simulation",ROOT); // Ghép topic nhận lệnh chọn nguồn cảm biến và mức tải CNC.
#if ESP_ARDUINO_VERSION_MAJOR >= 3 // Chọn API PWM dành cho Arduino ESP32 phiên bản 3 trở lên.
  if(!ledcAttach(FAN_PIN,5000,8)) Serial.println("[FAULT] PWM attach failed"); // Gắn PWM quạt 5 kHz, 8 bit và báo lỗi nếu không khởi tạo được.
#else // Dùng nhánh tương thích với Arduino ESP32 phiên bản cũ.
  ledcSetup(0,5000,8); ledcAttachPin(FAN_PIN,0); // Khởi tạo PWM quạt 5 kHz, 8 bit và gắn chân quạt vào kênh 0.
#endif // Kết thúc điều kiện biên dịch.
  // Cho quạt chạy tối đa khi chưa có số đo hợp lệ.
  ghiQuat(255); // Cho quạt chạy tối đa cho tới khi có phép đo hợp lệ.
  khoiTaoCoi(); // Khởi tạo bộ phát còi cảnh báo.
  // Đọc DS18B20 ở độ phân giải 10 bit, không chặn vòng lặp khi đo.
  sensors.begin(); sensors.setResolution(10); sensors.setWaitForConversion(false); // Khởi tạo DS18B20 10 bit và dùng phép đo không chặn vòng lặp.
  commandQueue=xQueueCreate(8,sizeof(Command)); sampleQueue=xQueueCreate(1,sizeof(Snapshot)); ackQueue=xQueueCreate(8,sizeof(Snapshot)); // Tạo hàng đợi cho 8 lệnh, 1 số đo mới nhất và 8 ACK.
  if(!commandQueue || !sampleQueue || !ackQueue) { Serial.println("[FAULT] Queue allocation"); while(true) delay(1000); } // Báo lỗi và dừng khởi tạo nếu không cấp phát đủ các hàng đợi.
  // Chạy tác vụ MQTT riêng trên lõi 0.
  xTaskCreatePinnedToCore(tacVuMang,"mqtt",8192,nullptr,1,nullptr,0); // Tạo tác vụ MQTT trên lõi 0 với ngăn xếp 8.192 byte, ưu tiên 1.
  lastThermalStep=millis(); // Đặt mốc thời gian đầu tiên cho mô hình nhiệt.
  Serial.println("N14 WOKWI SMART COOLING - DS18B20 input + separate CHIP THERMAL MODEL"); // Ghi thông tin vận hành hiện tại ra cổng Serial.
} // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

// Vòng điều khiển chính: đo nhiệt, xử lý lệnh, cập nhật quạt và telemetry.
void loop() { // Hàm Arduino bắt buộc: lặp việc đo nhiệt, xử lý lệnh và điều khiển.
  uint32_t now=millis(); // Đọc thời gian ESP32 hiện tại tính bằng mili giây.
  // Tích phân theo thời gian mô phỏng đã trôi qua và PWM thực đang áp dụng.
  // BOOST tăng công suất quạt; nhiệt giảm theo mô hình thay vì bị trừ cố định.
  if(sensorDriveModel) chip.capNhatNhiet(cnc.duty,(now-lastThermalStep)/1000.0f);lastThermalStep=now; // Cập nhật mô hình bằng PWM đang dùng; ghi mốc thời gian cho bước kế tiếp.
  if(!converting && (int32_t)(now-nextRequest)>=0) { // Bắt đầu phép đo khi không còn chuyển đổi đang chờ và đã tới lịch đo.
    // Yêu cầu một lần đo, cách nhau khoảng một giây.
    sensors.requestTemperatures(); requestAt=now; converting=true; nextRequest=now+1000; // Yêu cầu DS18B20 đo, lưu mốc và hẹn phép đo tiếp theo sau 1 giây.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  if(converting && now-requestAt>=200) { // Đọc kết quả sau khi DS18B20 có ít nhất 200 ms để chuyển đổi.
    // Đọc kết quả DS18B20 thực rồi đưa vào bộ điều khiển.
    float t=sensors.getTempCByIndex(0); dsTemperature=t; dsLastSample=now; // Đọc DS18B20 thật, lưu nhiệt và thời điểm đọc cho telemetry.
    cnc.nhanMau(t,now); converting=false; sensorReadAttempted=true; sensorReadAttempted=true; // Đưa số đo DS18B20 vào bộ lọc và đánh dấu đã đọc xong.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  // Giữ 16 mã lệnh gần nhất trong mỗi Boot; MQTT gửi lại không kéo dài BOOST.
  // Lưu 16 mã lệnh gần nhất, tránh thực thi lặp do MQTT QoS.
  static char seen[16][65]{}; static unsigned seenIndex=0; // Giữ 16 mã lệnh gần nhất trong bộ đệm vòng để chống thực thi lặp.
  Command cmd; // Tạo biến nhận lệnh lấy từ hàng đợi.
  while(xQueueReceive(commandQueue,&cmd,0)==pdTRUE) { // Xử lý lần lượt các lệnh đang có mà không chờ lệnh mới.
    bool duplicate=false; for(auto& id:seen) if(strcmp(id,cmd.id)==0) duplicate=true; // Kiểm mã lệnh có trùng một trong 16 lệnh đã thực thi hay không.
    if(!duplicate) { // Chỉ thực thi khi mã lệnh chưa xuất hiện trong bộ nhớ chống lặp.
      if(cmd.kind==1) cnc.batBoost(cmd.seconds,now); // Thực thi BOOST với thời lượng nhận từ lệnh.
    else if(cmd.kind==2) cnc.chuyenTuDong(); // Thực thi lệnh về chế độ tự động.
    else if(cmd.kind==3) chip.datCongSuatNhiet(cmd.watts); // Đặt công suất nguồn nhiệt từ lệnh đã kiểm tra.
    else if(cmd.kind==4) { // Đổi cách cập nhật cảm biến giữa MODEL và MANUAL.
      sensorDriveModel=strcmp(cmd.value,"THERMAL_SIM")==0 || strcmp(cmd.value,"MODEL")==0; // Bật mô hình khi chọn MODEL hoặc tên tương thích THERMAL_SIM.
      controlSource=0; // Giữ DS18B20 là nguồn phản hồi của bộ điều khiển.
      if(sensorDriveModel && isfinite(dsTemperature) && dsTemperature>=-55 && dsTemperature<=125) chip.chipTemperature=dsTemperature; // Đồng bộ nhiệt mô hình với DS18B20 hợp lệ khi chuyển sang MODEL.
      lastThermalStep=now; // Đặt lại mốc thời gian để tránh tích phân lặp khoảng đã trôi qua.
      // Chỉ xóa các mẫu lọc, tiếp tục giữ chốt OVERHEAT và trạng thái BOOST.
      cnc.valid=false;cnc.raw=cnc.filtered=NAN;cnc.count=cnc.index=0; // Xóa bộ lọc khi đổi nguồn, giữ nguyên chốt quá nhiệt và BOOST.
      Serial.printf("[SOURCE] %s; filter reset, safety state retained\n",cmd.value); // Ghi thông tin vận hành hiện tại ra cổng Serial.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    else if(cmd.kind==5) { chip.chonTai(cmd.value); Serial.printf("[LOAD] %s heat_w=%.1f\n",chip.cncLoad,chip.heatWatts); } // Chọn mức tải CNC và ghi công suất mới ra Serial.
      strlcpy(seen[seenIndex++%16],cmd.id,65); // Ghi mã lệnh vào bộ đệm vòng sau khi thực thi.
      strlcpy(lastCommandId,cmd.id,sizeof(lastCommandId)); // Lưu mã lệnh đã thực thi để phản hồi trong telemetry.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    // ACK ghi mã lệnh, Boot và kết quả xử lý.
    if(cmd.kind==1) Serial.printf("[COMMAND] BOOST %ds id=%s duplicate=%s\n",cmd.seconds,cmd.id,duplicate?"true":"false"); // Ghi thời lượng BOOST, mã lệnh và dấu lệnh trùng ra Serial.
    else if(cmd.kind==2) { Serial.printf("[COMMAND] AUTO id=%s duplicate=%s\n",cmd.id,duplicate?"true":"false"); if(!duplicate && loggedBoostActive) {Serial.println("[BOOST] Cancelled by AUTO");loggedBoostActive=false;} } // Ghi lệnh AUTO; nếu lệnh mới hủy BOOST thì cập nhật dấu ghi log.
    else if(cmd.kind==3) Serial.printf("[COMMAND] HEAT %.1fW id=%s duplicate=%s\n",cmd.watts,cmd.id,duplicate?"true":"false"); // Ghi công suất nhiệt yêu cầu, mã lệnh và dấu trùng ra Serial.
    else if(cmd.kind==4) Serial.printf("[COMMAND] SOURCE %s id=%s duplicate=%s\n",cmd.value,cmd.id,duplicate?"true":"false"); // Ghi lựa chọn nguồn cảm biến, mã lệnh và dấu trùng ra Serial.
    else if(cmd.kind==5) Serial.printf("[COMMAND] LOAD %s id=%s duplicate=%s\n",cmd.value,cmd.id,duplicate?"true":"false"); // Ghi mức tải yêu cầu, mã lệnh và dấu trùng ra Serial.
    cnc.capNhatDieuKhien(now); // Cập nhật trạng thái điều khiển trước khi tạo ACK.
    JsonDocument ack; ack["device_id"]=DEVICE; ack["boot_id"]=bootId; ack["id"]=cmd.id; // Tạo ACK mang mã thiết bị, Boot và mã lệnh nhận được.
    ack["accepted"]=true; ack["duplicate"]=duplicate; ack["state"]=cnc.state; ack["pwm_raw"]=cnc.duty; ack["control_source"]="SENSOR"; ack["sensor_drive"]=sensorDriveModel?"MODEL":"MANUAL"; ack["cnc_load"]=chip.cncLoad; ack["heat_watts"]=chip.heatWatts; // Gửi kết quả lệnh, dấu trùng, trạng thái, PWM, nguồn cảm biến, tải và công suất nhiệt.
    Snapshot a{}; serializeJson(ack,a.payload,sizeof(a.payload)); xQueueSend(ackQueue,&a,0); // Đóng gói ACK thành JSON và đưa sang hàng đợi mạng.
    Serial.printf("[ACK] Accepted id=%s duplicate=%s state=%s pwm_raw=%d\n",cmd.id,duplicate?"true":"false",cnc.state,cnc.duty); // Ghi thông tin vận hành hiện tại ra cổng Serial.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  // Áp dụng chế độ mới lên quạt và còi.
  cnc.capNhatDieuKhien(now); ghiQuat(cnc.duty); // Cập nhật trạng thái điều khiển và áp dụng đầu ra quạt/còi nếu được yêu cầu.
  if(loggedBoostActive && !cnc.boost) Serial.println("[BOOST] Finished"); // Ghi log khi BOOST vừa kết thúc.
  loggedBoostActive=cnc.boost; // Nhớ trạng thái BOOST hiện tại cho lần kiểm tra kế tiếp.
  if(strcmp(loggedState,cnc.state)!=0) { loggedState=cnc.state; Serial.printf("[STATE] %s\n",cnc.state); } // Chỉ ghi log trạng thái điều khiển khi trạng thái thay đổi.
  if(loggedPwm!=cnc.duty) { loggedPwm=cnc.duty; Serial.printf("[PWM] %d/255 (%.1f%%)\n",cnc.duty,cnc.duty*100.0f/255); } capNhatCoi(now); // Chỉ ghi log PWM khi thay đổi; cập nhật nhịp còi ở mỗi vòng điều khiển.
  // Tạo một telemetry mới mỗi giây.
  if(now-lastPublish>=1000) { // Gửi một telemetry mới sau mỗi 1.000 ms.
    lastPublish=now; JsonDocument d; // Ghi mốc gửi và tạo tài liệu JSON telemetry.
    // Boot và seq giúp phía nhận loại dữ liệu cũ hoặc trùng.
    d["last_command_id"]=lastCommandId; d["schema"]=1; d["device_id"]=DEVICE; d["boot_id"]=bootId; d["seq"]=++sequence; d["uptime_ms"]=now; // Gửi mã lệnh đã thực thi cùng phiên bản dữ liệu, Boot và số thứ tự.
    bool good=cnc.valid && now-cnc.lastSample<2500; // Chỉ coi số đo hợp lệ khi cảm biến tốt và mẫu mới hơn 2,5 giây.
    if(good) { d["temperature"]=cnc.raw; d["filtered"]=cnc.filtered; } // Gửi nhiệt gốc và nhiệt đã lọc nếu số đo còn hợp lệ.
    else { d["temperature"]=nullptr; d["filtered"]=nullptr; } // Gửi null cho nhiệt độ khi cảm biến lỗi hoặc số đo đã quá hạn.
    d["pwm_raw"]=cnc.duty; d["pwm"]=roundf(cnc.duty*1000.0f/255)/10; // Gửi PWM dạng 0–255 và phần trăm làm tròn một chữ số thập phân.
    d["state"]=cnc.state; d["mode"]=cnc.boost?"BOOST":"AUTO"; d["sensor_ok"]=good; // Gửi trạng thái bảo vệ, chế độ BOOST/AUTO và cờ hợp lệ của cảm biến.
    d["overheat"]=cnc.overheat; d["boost_remaining_ms"]=cnc.thoiGianBoostConLai(now); // Gửi chốt quá nhiệt cùng thời gian BOOST còn lại tính bằng mili giây.
    bool dsGood=isfinite(dsTemperature) && dsTemperature>=-55 && dsTemperature<=125 && now-dsLastSample<2500; // Kiểm DS18B20 hữu hạn, đúng dải đo và mới hơn 2,5 giây.
    if(dsGood) d["ds18b20_temperature"]=dsTemperature; else d["ds18b20_temperature"]=nullptr; // Đưa số đo DS18B20 vào telemetry; dùng null khi lỗi hoặc quá hạn.
    d["ds18b20_ok"]=dsGood; // Gửi cờ hợp lệ riêng của cảm biến DS18B20.
    d["control_source"]="SENSOR"; // Xác nhận bộ điều khiển luôn dùng phản hồi cảm biến.
    d["temperature_source"]="DS18B20_WOKWI"; // Gắn nhãn nguồn nhiệt điều khiển là DS18B20 trong Wokwi.
    d["sensor_drive"]=sensorDriveModel?"MODEL":"MANUAL"; // Cho biết ds1 đang được cập nhật bằng MODEL hay chỉnh tay MANUAL.
    d["firmware_revision"]="ds-loop-v1"; // Gửi mã phiên bản giao thức vòng phản hồi DS18B20.
    d["cnc_load"]=chip.cncLoad; d["source"]="WOKWI"; // Gửi mức tải và đánh dấu dữ liệu phát từ Wokwi.
    d["chip_temperature"]=chip.chipTemperature; d["chip_temperature_source"]="THERMAL_MODEL"; // Gửi nhiệt mô hình với nhãn riêng để phân biệt số đo DS18B20.
    d["heat_watts"]=chip.heatWatts; d["ambient_temperature"]=chip.ambientTemperature; // Gửi công suất nguồn nhiệt và nhiệt độ môi trường của mô hình.
    d["chip_overheat"]=chip.chipTemperature>=60; // Gắn cờ mô hình đạt hoặc vượt 60°C.
    // Giữ bản telemetry mới nhất trong hàng đợi gửi.
    Snapshot s{}; serializeJson(d,s.payload,sizeof(s.payload)); xQueueOverwrite(sampleQueue,&s); // Đóng gói telemetry và ghi đè số đo cũ trong hàng đợi một phần tử.
    Serial.printf("[DATA] sensor=%.2fC sensor_ok=%s chip_model=%.2fC pwm_raw=%d pwm=%.1f%% state=%s boost_ms=%lu seq=%lu uptime_ms=%lu boot=%s heat_w=%.1f\n", // In số đo, nhiệt mô hình và trạng thái thực để đối chiếu với MQTT.
      good?cnc.raw:NAN,good?"true":"false",chip.chipTemperature,cnc.duty,cnc.duty*100.0f/255,cnc.state, // Truyền số đo hợp lệ, nhiệt mô hình, PWM và trạng thái vào dòng log.
      (unsigned long)cnc.thoiGianBoostConLai(now),(unsigned long)sequence,(unsigned long)now,bootId,chip.heatWatts); // Truyền thời gian BOOST, thứ tự, thời gian chạy, Boot và tải vào log.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  delay(5); // Nhường CPU 5 ms để các tác vụ khác tiếp tục chạy.
} // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
