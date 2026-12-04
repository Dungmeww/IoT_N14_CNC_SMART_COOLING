#pragma once
#include <math.h>
#include <string.h>
// Single illustrative thermal integrator. config.json supplies generated defaults.
// External bridge drives DS18B20; the controller always reads DallasTemperature.
struct ChipThermalModel {
  float chipTemperature=45.0f, ambientTemperature=25.0f, heatWatts=50.0f;
  const char* cncLoad="NORMAL_LOAD";
  const float capacityJPerC=45.0f, passiveWPerC=0.35f, fanWPerC=4.0f;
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
