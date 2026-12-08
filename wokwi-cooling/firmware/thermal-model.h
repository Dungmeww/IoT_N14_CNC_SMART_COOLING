#pragma once
#include <math.h>
#include <string.h>
// Single illustrative thermal integrator. config.json supplies generated defaults.
// External bridge drives DS18B20; the controller always reads DallasTemperature.
// Mô hình nhiệt trên ESP32; bridge đưa nhiệt mô hình sang ds1 rồi ESP32 đọc lại.
struct ChipThermalModel {
  // Nhiệt ban đầu 45°C, môi trường 25°C, nguồn nhiệt ban đầu 50 W.
  float chipTemperature=45.0f, ambientTemperature=25.0f, heatWatts=50.0f;
  const char* cncLoad="NORMAL_LOAD";
  // Các hệ số quyết định tốc độ nóng lên và tản nhiệt.
  const float capacityJPerC=45.0f, passiveWPerC=0.35f, fanWPerC=4.0f;
  // Tính nhiệt sau khoảng thời gian vừa trôi qua.
  void step(int pwmRaw, float seconds) {
    if(seconds<=0 || !isfinite(seconds)) return;
    // PWM càng cao thì hệ số tản nhiệt càng lớn.
    const float k=passiveWPerC+fanWPerC*(float)pwmRaw/255.0f;
    // Nhiệt độ cân bằng ứng với nguồn nhiệt và mức làm mát hiện tại.
    const float equilibrium=ambientTemperature+heatWatts/k;
    // Cập nhật nhiệt theo cân bằng nhiệt, không trừ nhiệt cố định khi BOOST.
    chipTemperature=equilibrium+(chipTemperature-equilibrium)*expf(-k*seconds/capacityJPerC);
  }
  // Đặt nguồn nhiệt tùy chỉnh, chỉ nhận từ 0 đến 500 W.
  bool setHeat(float watts) {
    if(!isfinite(watts)||watts<0||watts>500) return false;
    heatWatts=watts;cncLoad="CUSTOM";return true;
  }
  // Chọn tải nghỉ, bình thường hoặc nặng với các mức 5/50/225 W.
  bool setLoad(const char* load) {
    if(!load) return false;
    if(strcmp(load,"IDLE")==0) { cncLoad="IDLE";heatWatts=5.0f;return true; }
    if(strcmp(load,"NORMAL_LOAD")==0) { cncLoad="NORMAL_LOAD";heatWatts=50.0f;return true; }
    if(strcmp(load,"HEAVY_LOAD")==0) { cncLoad="HEAVY_LOAD";heatWatts=225.0f;return true; }
    return false;
  }
};
