'use strict'; // Bật chế độ kiểm tra chặt chẽ của JavaScript.

function tachChuThich(dong) { // Tách chú thích C++ mà không cắt dấu // trong chuỗi ký tự.
 const mau=/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\/.*$/g; // Nhận diện chuỗi, ký tự đơn và chú thích cuối dòng.
 for(const khop of dong.matchAll(mau)) { // Duyệt từng mục trong kết quả dong.matchAll để xử lý độc lập.
  if(khop[0].startsWith('//'))return [dong.slice(0,khop.index).trimEnd(),khop[0].slice(2).trim()]; // Trả riêng phần mã và lời giải thích.
 } // Kết thúc quá trình tìm chú thích.
 return [dong.trimEnd(),'']; // Giữ nguyên dòng không có chú thích.
} // Kết thúc hàm tachChuThich.

function boChuThichCuoiDong(ma) { // Bỏ chú thích bên cạnh mã để các vị trí ghép firmware luôn ổn định.
 return ma.split(/\r?\n/).map(dong=>dong.trimStart().startsWith('//')?dong:tachChuThich(dong)[0]).join('\n'); // Giữ chú thích đứng riêng và toàn bộ nội dung chuỗi.
} // Kết thúc hàm boChuThichCuoiDong.

const quyTac=[ // Giải thích những dòng được bộ sinh firmware bổ sung hoặc thay đổi.
 [/^if\(mqtt.connect/,'Kết nối MQTT kèm LWT và xử lý khi kết nối thành công.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^else if\(strcmp\(topic,tHeat/,'Nhận lệnh đặt công suất nhiệt trên đúng topic và đúng kiểu số.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^cmd.kind=3/,'Đặt loại lệnh nguồn nhiệt và lấy công suất yêu cầu từ JSON.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^if\(!isfinite\(cmd.watts\)/,'Từ chối công suất không hữu hạn hoặc ngoài khoảng 0 đến 500 W.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^const char\* source=doc/,'Đọc lựa chọn cách cập nhật cảm biến từ lệnh.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^if\(strcmp\(source/,'Chỉ nhận tên nguồn SENSOR, THERMAL_SIM, MODEL hoặc MANUAL.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^cmd.kind=4/,'Đánh dấu lệnh đổi nguồn và sao chép lựa chọn vào bộ đệm giới hạn.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^const char\* load=doc/,'Đọc tên mức tải CNC trong lệnh.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^cmd.kind=5/,'Đánh dấu lệnh chọn tải và sao chép tên tải vào bộ đệm giới hạn.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^mqtt.setBufferSize/,'Đặt bộ đệm MQTT, keep-alive 15 giây và chờ socket tối đa 1 giây.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^mqtt.subscribe/,'Đăng ký nhận các nhóm lệnh với QoS 1 và công bố trạng thái online retained.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^snprintf\(tHeat/,'Ghép topic nhận lệnh đặt nguồn nhiệt.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^snprintf\(tSimulation/,'Ghép topic nhận lệnh chọn nguồn cảm biến và mức tải CNC.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^lastThermalStep=millis/,'Đặt mốc thời gian đầu tiên cho mô hình nhiệt.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^if\(cmd.kind==1\) Serial/,'Ghi thời lượng BOOST, mã lệnh và dấu lệnh trùng ra Serial.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^else if\(cmd.kind==2\) \{ Serial/,'Ghi lệnh AUTO; nếu lệnh mới hủy BOOST thì cập nhật dấu ghi log.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^else if\(cmd.kind==3\) Serial/,'Ghi công suất nhiệt yêu cầu, mã lệnh và dấu trùng ra Serial.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^else if\(cmd.kind==4\) Serial/,'Ghi lựa chọn nguồn cảm biến, mã lệnh và dấu trùng ra Serial.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^else if\(cmd.kind==5\) Serial/,'Ghi mức tải yêu cầu, mã lệnh và dấu trùng ra Serial.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^ack\["accepted"\]/,'Gửi kết quả lệnh, dấu trùng, trạng thái, PWM, nguồn cảm biến, tải và công suất nhiệt.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^cnc.capNhatDieuKhien/,'Cập nhật trạng thái điều khiển và áp dụng đầu ra quạt/còi nếu được yêu cầu.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^#include <Arduino.h>/,'Nạp API Arduino để sử dụng GPIO, thời gian và cổng Serial.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^#include <OneWire.h>/,'Nạp giao tiếp một dây cho cảm biến DS18B20.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^#include <DallasTemperature.h>/,'Nạp thư viện đọc nhiệt độ DS18B20.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^#include <WiFi.h>/,'Nạp thư viện kết nối Wi-Fi của ESP32.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^#include <PubSubClient.h>/,'Nạp thư viện gửi và nhận bản tin MQTT.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^#include <ArduinoJson.h>/,'Nạp thư viện giải mã lệnh và tạo dữ liệu JSON.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^#include <freertos\/FreeRTOS.h>/,'Nạp hệ điều hành FreeRTOS để chạy tác vụ mạng riêng.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^#include <freertos\/queue.h>/,'Nạp hàng đợi trao đổi dữ liệu giữa các tác vụ.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^#include <esp_arduino_version.h>/,'Đọc phiên bản Arduino ESP32 để chọn API PWM phù hợp.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^#include <esp_system.h>/,'Nạp API tạo mã Boot ngẫu nhiên và đọc nguyên nhân khởi động.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^#include <stdint.h>/,'Nạp các kiểu số nguyên có kích thước cố định.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^#include <math.h>/,'Nạp hàm toán học, giá trị NAN và phép kiểm số hữu hạn.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^#include <string.h>/,'Nạp hàm so sánh và xử lý chuỗi ký tự C.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^#include "mqtt_private.h"/,'Nạp thông tin MQTT tạm thời từ hồ sơ riêng khi biên dịch Local.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^#pragma once/,'Chỉ nạp nội dung header một lần trong mỗi đơn vị biên dịch.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^#ifndef CNC_MQTT/,'Kiểm tra thông tin đăng nhập MQTT đã được cấp cho bản Local.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^#error/,'Dừng biên dịch nếu thiếu thông tin đăng nhập MQTT bắt buộc.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^static_assert/,'Kiểm tra thông tin đăng nhập MQTT không rỗng ngay khi biên dịch.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^#if ESP_ARDUINO/,'Chọn API PWM dành cho Arduino ESP32 phiên bản 3 trở lên.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^#else/,'Dùng nhánh tương thích với Arduino ESP32 phiên bản cũ.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^#endif/,'Kết thúc điều kiện biên dịch.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^struct CncController/,'Khai báo bộ điều khiển nhiệt độ và quạt độc lập với mạng.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^struct ChipThermalModel/,'Khai báo mô hình nhiệt được tích phân theo PWM và thời gian.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^struct Command/,'Khai báo cấu trúc lưu nội dung lệnh và mã nhận diện.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^struct Snapshot/,'Khai báo bộ đệm JSON để truyền số đo hoặc ACK qua hàng đợi.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^const char\* ROOT/,'Đặt gốc topic MQTT chung cho dữ liệu và lệnh của đồ án.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^const char\* DEVICE/,'Đặt mã thiết bị để loại lệnh và dữ liệu gửi nhầm máy.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^const char\* BROKER/,'Đặt địa chỉ broker MQTT theo profile được chọn.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^const int SENSOR_PIN/,'Gán chân DS18B20 D4, quạt D16 và còi D18 trên ESP32.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^OneWire wire/,'Tạo bus một dây tại chân nối DS18B20.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^DallasTemperature sensors/,'Tạo đối tượng đọc cảm biến trên bus một dây.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^CncController cnc/,'Tạo bộ điều khiển quạt và các trạng thái bảo vệ.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^ChipThermalModel chip/,'Tạo mô hình nhiệt của trục chính.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^QueueHandle_t/,'Khai báo hàng đợi lệnh, telemetry và ACK giữa hai tác vụ.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^char tTelemetry/,'Dành bộ nhớ cho tên các topic dữ liệu, trạng thái và lệnh.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^char bootId/,'Dành bộ nhớ cho mã phiên khởi động ESP32.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^char lastCommandId/,'Lưu mã lệnh đã thực thi gần nhất để telemetry xác nhận.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^uint32_t sequence/,'Theo dõi thứ tự telemetry, lần yêu cầu đo và lần gửi gần nhất.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^uint32_t lastThermalStep/,'Ghi mốc thời gian cập nhật mô hình nhiệt.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^int controlSource/,'Luôn điều khiển qua DS18B20; chọn MODEL hoặc MANUAL cho cách cập nhật cảm biến.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^float raw/,'Lưu số đo gốc, nhiệt đã lọc và bộ đệm trung bình ba mẫu.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^unsigned count/,'Đếm số mẫu hợp lệ và vị trí ghi trong bộ đệm vòng.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^uint32_t lastSample/,'Lưu mốc lấy mẫu, mốc bắt đầu BOOST và thời lượng BOOST.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^bool valid/,'Lưu cờ cảm biến hợp lệ, quá nhiệt và BOOST đang hoạt động.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^const char\* state/,'Khởi tạo trạng thái lỗi cảm biến cho tới khi có số đo hợp lệ.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^int duty/,'Khởi tạo quạt ở PWM tối đa 255 để bảo vệ khi chưa có số đo.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^void nhanMau/,'Nhận số đo DS18B20 và cập nhật bộ lọc cùng chốt quá nhiệt.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^bool batBoost/,'Bật quạt tối đa trong khoảng thời gian yêu cầu.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^void chuyenTuDong/,'Hủy BOOST để quay về điều khiển tự động; vẫn giữ bảo vệ.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^uint32_t thoiGianBoostConLai/,'Tính số mili giây BOOST còn lại, kể cả khi bộ đếm thời gian quay vòng.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^void capNhatDieuKhien/,'Chọn chế độ và tính PWM theo cảm biến, quá nhiệt và BOOST.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^void nhanLenhMqtt/,'Kiểm tra bản tin MQTT rồi đưa lệnh hợp lệ vào hàng đợi.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^void tacVuMang/,'Chạy Wi-Fi và MQTT trên tác vụ riêng, không chặn điều khiển quạt.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^void ghiQuat/,'Ghi PWM ra chân điều khiển quạt.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^void ghiTanSoCoi/,'Đặt tần số còi và bỏ qua nếu tần số không thay đổi.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^void khoiTaoCoi/,'Khởi tạo kênh PWM dùng cho còi cảnh báo.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^void capNhatCoi/,'Cập nhật nhịp còi theo cảnh báo nhiệt và lỗi cảm biến.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^void setup\(/,'Hàm Arduino bắt buộc: khởi tạo phần cứng và tác vụ khi bật máy.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^void loop\(/,'Hàm Arduino bắt buộc: lặp việc đo nhiệt, xử lý lệnh và điều khiển.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^void capNhatNhiet/,'Tính nhiệt độ mô hình sau khoảng thời gian vừa trôi qua.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^bool datCongSuatNhiet/,'Đặt công suất nguồn nhiệt trong khoảng 0 đến 500 W.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^bool chonTai/,'Đặt tải nghỉ, tải thường hoặc tải nặng cho mô hình nhiệt.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^float chipTemperature/,'Đặt nhiệt ban đầu, nhiệt môi trường và công suất nguồn nhiệt.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^const char\* cncLoad/,'Khởi tạo mức tải CNC bình thường.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^const float capacity/,'Đặt nhiệt dung và hệ số tản nhiệt thụ động, tản nhiệt bằng quạt.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^const float k=/,'Tính hệ số tản nhiệt từ công suất PWM thực tế của quạt.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^const float equilibrium/,'Tính nhiệt độ cân bằng ứng với tải và khả năng làm mát hiện tại.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^chipTemperature=/,'Tích phân phương trình nhiệt để nhiệt thay đổi liên tục theo thời gian.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^if\(!isfinite\(watts\)/,'Từ chối công suất không hữu hạn hoặc ngoài khoảng 0 đến 500 W.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^heatWatts=watts/,'Ghi công suất tùy chỉnh, đánh dấu tải CUSTOM và báo thành công.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^if\(!load\)/,'Từ chối lựa chọn tải không có chuỗi tên.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^if\(strcmp\(load,"IDLE"/,'Chọn tải nghỉ với nguồn nhiệt 5 W.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^if\(strcmp\(load,"NORMAL_LOAD"/,'Chọn tải thường với nguồn nhiệt 50 W.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^if\(strcmp\(load,"HEAVY_LOAD"/,'Chọn tải nặng với nguồn nhiệt 225 W.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^if\(seconds<=0/,'Bỏ qua bước thời gian bằng không, âm hoặc không hữu hạn.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^return false/,'Báo lựa chọn hoặc tham số không hợp lệ.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^bool converting/,'Theo dõi phép chuyển đổi nhiệt đang chờ cảm biến hoàn thành.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^bool sensorReadAttempted/,'Ghi nhận đã thử đọc cảm biến để tránh báo còi lỗi ngay khi bật máy.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^bool loggedBoostActive/,'Nhớ trạng thái BOOST đã ghi log ở vòng trước.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^const char\* loggedState/,'Nhớ trạng thái điều khiển đã ghi log gần nhất.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^int loggedPwm/,'Nhớ PWM đã ghi log để chỉ báo khi giá trị đổi.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^enum BuzzerPattern/,'Khai báo các kiểu còi: tắt, cảnh báo nhiệt, quá nhiệt và lỗi cảm biến.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^BuzzerPattern buzzerPattern/,'Khởi tạo còi ở trạng thái tắt.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^uint32_t buzzerPatternStarted/,'Lưu thời điểm bắt đầu mẫu nhịp còi.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^uint16_t buzzerFrequency/,'Lưu tần số còi đang phát.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^uint16_t lastLoggedBuzzerFrequency/,'Đặt giá trị ban đầu để lần đổi tần số đầu tiên được ghi log.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^int lastLoggedBuzzerPattern/,'Đặt dấu chưa ghi mẫu nhịp còi lần nào.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^uint32_t now=millis/,'Đọc thời gian ESP32 hiện tại tính bằng mili giây.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^if\(sensorDriveModel\) chip.capNhatNhiet/,'Cập nhật mô hình bằng PWM đang dùng; ghi mốc thời gian cho bước kế tiếp.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^float t=sensors.getTempCByIndex/,'Đọc DS18B20 thật, lưu nhiệt và thời điểm đọc cho telemetry.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^cnc.nhanMau/,'Đưa số đo DS18B20 vào bộ lọc và đánh dấu đã đọc xong.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^if\(cmd.kind==1\) cnc/,'Thực thi BOOST với thời lượng nhận từ lệnh.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^else if\(cmd.kind==2\) cnc/,'Thực thi lệnh về chế độ tự động.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^else if\(cmd.kind==3\) chip/,'Đặt công suất nguồn nhiệt từ lệnh đã kiểm tra.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^else if\(cmd.kind==4\) \{/,'Đổi cách cập nhật cảm biến giữa MODEL và MANUAL.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^sensorDriveModel=/,'Bật mô hình khi chọn MODEL hoặc tên tương thích THERMAL_SIM.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^controlSource=0/,'Giữ DS18B20 là nguồn phản hồi của bộ điều khiển.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^if\(sensorDriveModel &&/,'Đồng bộ nhiệt mô hình với DS18B20 hợp lệ khi chuyển sang MODEL.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^lastThermalStep=now/,'Đặt lại mốc thời gian để tránh tích phân lặp khoảng đã trôi qua.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^cnc.valid=false/,'Xóa bộ lọc khi đổi nguồn, giữ nguyên chốt quá nhiệt và BOOST.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^else if\(cmd.kind==5\) \{/,'Chọn mức tải CNC và ghi công suất mới ra Serial.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^if\(doc\["boot_id"\]/,'Bỏ lệnh chỉ định mã Boot khác phiên ESP32 hiện tại.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^strlcpy\(lastCommandId/,'Lưu mã lệnh đã thực thi để phản hồi trong telemetry.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^bool dsGood=/,'Kiểm DS18B20 hữu hạn, đúng dải đo và mới hơn 2,5 giây.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^if\(dsGood\)/,'Đưa số đo DS18B20 vào telemetry; dùng null khi lỗi hoặc quá hạn.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^d\["ds18b20_ok"\]/,'Gửi cờ hợp lệ riêng của cảm biến DS18B20.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^d\["control_source"\]/,'Xác nhận bộ điều khiển luôn dùng phản hồi cảm biến.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^d\["temperature_source"\]/,'Gắn nhãn nguồn nhiệt điều khiển là DS18B20 trong Wokwi.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^d\["sensor_drive"\]/,'Cho biết ds1 đang được cập nhật bằng MODEL hay chỉnh tay MANUAL.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^d\["firmware_revision"\]/,'Gửi mã phiên bản giao thức vòng phản hồi DS18B20.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^d\["cnc_load"\]/,'Gửi mức tải và đánh dấu dữ liệu phát từ Wokwi.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^d\["chip_temperature"\]/,'Gửi nhiệt mô hình với nhãn riêng để phân biệt số đo DS18B20.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^d\["heat_watts"\]/,'Gửi công suất nguồn nhiệt và nhiệt độ môi trường của mô hình.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^d\["chip_overheat"\]/,'Gắn cờ mô hình đạt hoặc vượt 60°C.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^d\["last_command_id"\]/,'Gửi mã lệnh đã thực thi cùng phiên bản dữ liệu, Boot và số thứ tự.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^if\(loggedBoostActive/,'Ghi log khi BOOST vừa kết thúc.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^loggedBoostActive=/,'Nhớ trạng thái BOOST hiện tại cho lần kiểm tra kế tiếp.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^if\(strcmp\(loggedState/,'Chỉ ghi log trạng thái điều khiển khi trạng thái thay đổi.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^if\(loggedPwm/,'Chỉ ghi log PWM khi thay đổi; cập nhật nhịp còi ở mỗi vòng điều khiển.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^bool wifiKnown/,'Nhớ trạng thái Wi-Fi và MQTT để chỉ ghi log lúc thay đổi.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^bool wifiUp/,'Kiểm tra ESP32 đã kết nối Wi-Fi hay chưa.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^if\(!wifiKnown/,'Phát hiện lần kiểm tra đầu tiên hoặc trạng thái Wi-Fi vừa đổi.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^wifiKnown=true/,'Ghi nhớ đã biết trạng thái Wi-Fi và giá trị vừa đọc.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^if\(wifiUp\) Serial/,'Ghi địa chỉ IP khi kết nối Wi-Fi thành công.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^else Serial.printf\("\[WIFI\]/,'Ghi mã trạng thái khi Wi-Fi mất kết nối.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^if\(mqttWasUp/,'Phát hiện MQTT vừa mất kết nối và ghi nguyên nhân.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^if\(!wifiUp\)/,'Xử lý trường hợp Wi-Fi chưa kết nối.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^if\(mqtt.connected\(\)\) \{/,'Đóng MQTT khi Wi-Fi mất và cập nhật dấu kết nối.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^mqttWasUp=true/,'Đánh dấu MQTT đã kết nối và ghi các nhóm lệnh đã đăng ký.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^bool sent=mqtt.publish\(tAck/,'Gửi ACK không retained và lưu kết quả gửi.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^if\(xQueueReceive\(ackQueue/,'Lấy ACK từ hàng đợi để tác vụ mạng gửi đi.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^Serial.printf\("\[DATA\]/,'In số đo, nhiệt mô hình và trạng thái thực để đối chiếu với MQTT.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^good\?cnc.raw/,'Truyền số đo hợp lệ, nhiệt mô hình, PWM và trạng thái vào dòng log.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^\(unsigned long\)cnc.thoiGian/,'Truyền thời gian BOOST, thứ tự, thời gian chạy, Boot và tải vào log.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^Serial\.(println|printf)/,'Ghi thông tin vận hành hiện tại ra cổng Serial.'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
 [/^\}/,'Kết thúc khối xử lý hoặc cấu trúc dữ liệu.'] // Khai báo các mục dữ liệu dùng trong bước xử lý.
]; // Kết thúc danh sách quy tắc chú thích.

function themChuThichTiengViet(ma,nguon=[]) { // Gắn lại lời giải thích của nguồn và chú thích các dòng được sinh thêm.
 const ghiChu=new Map(); // Ghép phần mã với chú thích vốn có ở nguồn.
 for(const tep of nguon)for(const dong of tep.split(/\r?\n/)) { // Đọc chú thích bên cạnh từng dòng nguồn.
  const [lenh,chuThich]=tachChuThich(dong); // Tách phần mã và phần giải thích.
  if(lenh.trim()&&chuThich)ghiChu.set(lenh.trim(),chuThich); // Chỉ xử lý nhánh này khi kết quả lenh.trim và chuThich.
 } // Kết thúc thu thập chú thích từ nguồn.
 return ma.split(/\r?\n/).map(dong=> { // Xử lý lần lượt từng dòng firmware.
  const [lenh,cu]=tachChuThich(dong),gon=lenh.trim(); // Tách lời giải thích và bỏ khoảng trắng để so khớp.
  if(!gon)return dong; // Giữ nguyên dòng trống và chú thích đứng riêng.
  const chuThich=ghiChu.get(gon)||quyTac.find(([mau])=>mau.test(gon))?.[1]||cu; // Ưu tiên chú thích nguồn, sau đó áp dụng quy tắc.
  if(!chuThich)throw Error('Thiếu chú thích tiếng Việt: '+gon); // Không sinh firmware có dòng chưa được giải thích.
  return lenh+' // '+chuThich; // Đặt chú thích ngay bên phải dòng mã.
 }).join('\n'); // Giữ cấu trúc dòng của sketch.
} // Kết thúc hàm themChuThichTiengViet.

module.exports={tachChuThich,boChuThichCuoiDong,themChuThichTiengViet}; // Cập nhật exports bằng đối tượng dữ liệu.
