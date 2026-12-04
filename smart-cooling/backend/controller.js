import { control as defaults } from './config.js';
export const validTemperature = t => typeof t === 'number' && Number.isFinite(t) && t >= -55 && t <= 125;
export class Controller {
  constructor(cfg = defaults) { this.cfg = cfg; this.samples = []; this.temperature = null; this.filtered = null; this.lastSample = -Infinity; this.overheat = false; this.boostUntil = 0; this.seen = new Map(); }
  sample(t, now) {
    if (!validTemperature(t)) { this.temperature = this.filtered = null; this.samples = []; return; }
    this.temperature = t; this.lastSample = now;
    this.samples.push(t); if (this.samples.length > this.cfg.filterSamples) this.samples.shift();
    this.filtered = this.samples.reduce((a,b) => a+b, 0) / this.samples.length;
    if (t >= this.cfg.overheatC) this.overheat = true;
    else if (t <= this.cfg.recoverC) this.overheat = false;
  }
  command(payload, action, now) {
    if (!payload || typeof payload.id !== 'string' || !payload.id.length || payload.id.length > 64) throw Error('ID lệnh không hợp lệ');
    if (!['BOOST','AUTO'].includes(action) || (action === 'BOOST' && (!Number.isInteger(payload.duration) || payload.duration < 1 || payload.duration > 120))) throw Error('Lệnh không hợp lệ');
    if (this.seen.has(payload.id)) return { accepted: true, duplicate: true };
    this.seen.set(payload.id, now); if (this.seen.size > 256) this.seen.delete(this.seen.keys().next().value);
    this.boostUntil = action === 'BOOST' ? now + payload.duration * 1000 : 0;
    return { accepted: true, duplicate: false };
  }
  snapshot(now) {
    const good = this.temperature !== null && now - this.lastSample < this.cfg.sensorTimeoutMs;
    const boost = now < this.boostUntil;
    const state = !good ? 'SENSOR_FAULT' : this.overheat ? 'OVERHEAT' : boost ? 'BOOST' : 'AUTO';
    let raw = this.cfg.faultPwmRaw;
    if (good) {
      if (this.overheat) raw = 255;
      else if (boost) raw = this.cfg.boostPwmRaw;
      else {
        const points = this.cfg.autoPoints;
        let percent = points[0][1];
        for (let i=1;i<points.length;i++) {
          const [a,p] = points[i-1], [b,q] = points[i];
          if (this.filtered >= a) percent = p + (q-p) * Math.min(1,(this.filtered-a)/(b-a));
        }
        raw = Math.round(percent * 255 / 100);
      }
    }
    return {temperature:good?this.temperature:null, filtered:good?this.filtered:null, pwm_raw:raw,
      pwm:Math.round(raw/255*1000)/10, state, mode:boost?'BOOST':'AUTO', sensor_ok:good,
      overheat:this.overheat, boost_remaining_ms:Math.max(0,this.boostUntil-now)};
  }
}
