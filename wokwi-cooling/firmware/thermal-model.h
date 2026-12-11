#pragma once // Chỉ nạp nội dung header một lần trong mỗi đơn vị biên dịch.
#include <math.h> // Nạp hàm toán học, giá trị NAN và phép kiểm số hữu hạn.
#include <string.h> // Nạp hàm so sánh và xử lý chuỗi ký tự C.
// Mô hình tích phân nhiệt; config.json cung cấp giá trị mặc định khi dựng firmware.
// Cầu nối cập nhật DS18B20; bộ điều khiển luôn đọc cảm biến qua DallasTemperature.
// Mô hình nhiệt trên ESP32; bridge đưa nhiệt mô hình sang ds1 rồi ESP32 đọc lại.
struct ChipThermalModel { // Khai báo mô hình nhiệt được tích phân theo PWM và thời gian.
  // Nhiệt ban đầu 45°C, môi trường 25°C, nguồn nhiệt ban đầu 50 W.
  float chipTemperature=45.0f, ambientTemperature=25.0f, heatWatts=50.0f; // Đặt nhiệt ban đầu, nhiệt môi trường và công suất nguồn nhiệt.
  const char* cncLoad="NORMAL_LOAD"; // Khởi tạo mức tải CNC bình thường.
  // Các hệ số quyết định tốc độ nóng lên và tản nhiệt.
  const float capacityJPerC=45.0f, passiveWPerC=0.35f, fanWPerC=4.0f; // Đặt nhiệt dung và hệ số tản nhiệt thụ động, tản nhiệt bằng quạt.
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
