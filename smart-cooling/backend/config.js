import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (fs.existsSync(path.join(ROOT,'.env'))) process.loadEnvFile(path.join(ROOT,'.env'));
export const control = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/control.json')));
export const simulation = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/simulation.json')));
export function config(env = process.env) {
  const c = {
    port: Number(env.PORT || 3001), mqttUrl: env.MQTT_URL || 'mqtt://127.0.0.1:1884',
    embedded: env.EMBEDDED_BROKER !== 'false', username: env.MQTT_USERNAME || undefined,
    password: env.MQTT_PASSWORD || undefined, mode: env.DATA_MODE || 'SIMULATION',
    realRoot: env.REAL_TOPIC_ROOT || `n14/cnc/${env.PROJECT_ID || '476196575269685249'}`,
    simRoot: env.SIM_TOPIC_ROOT || 'cnc/local-smart-cooling-sim',
    realDevice: env.REAL_DEVICE_ID || 'n14-cnc-01', realConfirmed: env.REAL_HARDWARE_CONFIRMED === 'true',
    staleMs: Number(env.STALE_MS || 5000), redPort:Number(env.SIM_RED_PORT || 1881)
  };
  if (!['SIMULATION', 'REAL'].includes(c.mode)) throw Error('DATA_MODE phải là REAL hoặc SIMULATION');
  if (c.simRoot === c.realRoot || [c.realRoot,c.simRoot].some(t => !t || /[+#\s]/.test(t))) throw Error('Topic REAL/SIM phải riêng biệt và không chứa wildcard');
  if (!Number.isInteger(c.port) || c.port < 0 || c.port > 65535 || !Number.isFinite(c.staleMs) || c.staleMs < 1000) throw Error('PORT/STALE_MS không hợp lệ');
  const u = new URL(c.mqttUrl);
  if (!['mqtt:', 'mqtts:', 'ws:', 'wss:'].includes(u.protocol)) throw Error('MQTT_URL không hợp lệ');
  if (c.embedded && (u.hostname !== '127.0.0.1' || u.protocol !== 'mqtt:')) throw Error('EMBEDDED_BROKER chỉ dùng mqtt://127.0.0.1');
  return c;
}
