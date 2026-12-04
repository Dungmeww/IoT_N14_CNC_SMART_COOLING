import { simulation } from './config.js';
export class ThermalPlant {
  constructor(options = {}) { this.settings = {...simulation,...options}; this.temperature = this.settings.initialC; }
  configure(patch) {
    const bounds = {ambientC:[-20,60],heatWatts:[0,1000],speed:[0.1,20]};
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw Error('Cấu hình không hợp lệ');
    for (const [k,v] of Object.entries(patch)) {
      if (k === 'sensorFault') { if (typeof v !== 'boolean') throw Error('sensorFault phải là boolean'); }
      else if (!bounds[k] || typeof v !== 'number' || !Number.isFinite(v) || v < bounds[k][0] || v > bounds[k][1]) throw Error(`Giá trị ${k} không hợp lệ`);
    }
    Object.assign(this.settings,patch);
  }
  step(raw, seconds) {
    const s=this.settings;
    const conductance=s.passiveWPerC+s.fanWPerC*raw/255;
    const equilibrium=s.ambientC+s.heatWatts/conductance;
    // Exact solution of C*dT/dt = Q - (k0+kfan*u)*(T-Ta), constant u per step.
    this.temperature=equilibrium+(this.temperature-equilibrium)*Math.exp(-conductance*seconds/s.capacityJPerC);
    return this.temperature;
  }
}
