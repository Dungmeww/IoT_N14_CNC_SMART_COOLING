// Nhánh chỉ đọc view đã được engine xác minh; không phát lệnh MQTT.
const v = msg.payload;
const token = env.get('TELEGRAM_BOT_TOKEN');
if (!token || !v || typeof v !== 'object') return null;

const now = Date.now();
const s = context.get('telegramAlerts') || {seenOnline:false,offline:false,hot:false,recoverySamples:0,lastSample:null,sent:{},boostIds:[]};
const fresh = v.online === true && v.connection === 'ONLINE' &&
  typeof v.boot_id === 'string' && v.boot_id.length > 0 &&
  Number.isFinite(v.age_ms) && v.age_ms >= 0 && v.age_ms < Math.min(Number(v.stale_ms) || 5000, 5000);
const sensorFresh = fresh && v.ds18b20_ok === true && Number.isFinite(v.ds18b20_temperature);
const events = [];

// Một cảnh báo cho mỗi đợt mất kết nối, kể cả LWT và timeout cùng xảy ra.
if (fresh) {
  s.seenOnline = true;
  if (s.offline) {
    if (v.last_valid && v.last_valid !== s.lastSample) {
      s.lastSample = v.last_valid;
      s.recoverySamples++;
    }
    if (s.recoverySamples >= 2) {
      s.offline = false;
      s.recoverySamples = 0;
      events.push(['online', `✅ CNC Smart Cooling: ESP32 đã kết nối lại ổn định. Boot ${v.boot_id}.`]);
    }
  }
} else if (s.seenOnline && !s.offline && ['DEVICE_OFFLINE','STALE','BROKER_OFFLINE'].includes(v.connection)) {
  s.offline = true;
  s.recoverySamples = 0;
  s.lastSample = null;
  events.push(['offline', '⚠️ CNC Smart Cooling: mất kết nối ESP32 hoặc dữ liệu cảm biến đã quá hạn.']);
} else if (!fresh && s.offline) {
  s.recoverySamples = 0;
  s.lastSample = null;
}

// Chỉ nhiệt độ DS18B20 hợp lệ, còn mới mới được mở/đóng cảnh báo.
if (sensorFresh) {
  const t = v.ds18b20_temperature;
  if (!s.hot && t >= 60) {
    s.hot = true;
    events.push(['hot', `🌡️ CNC Smart Cooling: nhiệt độ DS18B20 cao ${t.toFixed(1)}°C (OVERHEAT từ 60°C).`]);
  } else if (s.hot && t <= 57) {
    s.hot = false;
    events.push(['normal', `✅ CNC Smart Cooling: nhiệt độ DS18B20 đã về mức bình thường ${t.toFixed(1)}°C (≤57°C).`]);
  }
}

// ACK phải khớp lệnh, Boot và UUID đã được engine xác minh; bỏ click chờ ACK.
for (const c of Array.isArray(v.commands) ? v.commands : []) {
  if(c.source==='telegram')continue;
  if (!['BOOST','BOOST60'].includes(c.action) || c.status !== 'ACCEPTED' ||
      !c.ack || c.ack.accepted !== true || c.ack.duplicate !== false ||
      c.ack.boot_id !== c.boot || c.boot !== v.boot_id ||
      typeof c.id !== 'string' || !/^[a-zA-Z0-9-]{8,64}$/.test(c.id) ||
      c.ack.id !== c.id || !Number.isFinite(c.ackAt) || now - c.ackAt < 0 ||
      now - c.ackAt > 10000 || s.boostIds.includes(c.id)) continue;
  const seconds = c.expected && c.expected.duration;
  if (!Number.isInteger(seconds) || seconds < 1 || seconds > 120) continue;
  s.boostIds.push(c.id);
  s.boostIds = s.boostIds.slice(-100);
  events.push(['boost', `⚡ CNC Smart Cooling: ESP32 đã chấp nhận BOOST${seconds} (${seconds} giây). Boot ${c.boot}.`]);
}

context.set('telegramAlerts', s);
for (const [kind, message] of events) {
  // Giới hạn cảnh báo lặp khi nhiệt độ hoặc kết nối dao động nhanh.
  if ((kind === 'hot' || kind === 'offline') && now - (s.sent[kind] || 0) < 60000) continue;
  s.sent[kind] = now;
  try {
    const body = JSON.stringify({chat_id:'9261430046',text:message});
    const req = telegramHttps.request({hostname:'api.telegram.org',path:'/bot'+token+'/sendMessage',method:'POST',
      headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)},timeout:5000}, res => {
      // Không ghi response/URL ra log: URL chứa token.
      res.resume();
      node.status({fill:res.statusCode === 200 ? 'green' : 'red',shape:'dot',text:res.statusCode === 200 ? 'Telegram sent' : 'Telegram API error'});
    });
    req.on('timeout',()=>req.destroy());
    req.on('error',()=>node.status({fill:'red',shape:'ring',text:'Telegram network error'}));
    req.end(body);
  } catch {
    node.status({fill:'red',shape:'ring',text:'Telegram request error'});
  }
}
context.set('telegramAlerts', s);
return null;
