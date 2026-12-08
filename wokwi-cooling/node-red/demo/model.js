/* Shared by the browser and focused checks. No network or device actions. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CncDemo = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const finite = x => typeof x === 'number' && Number.isFinite(x);
  // Tạo trạng thái hiển thị từ view thật của Monitor.
  function derive(view, now, receivedAt, transport) {
    const v = view || {};
    const age = now - Date.parse(v.last_valid);
    // Chỉ hiển thị số liệu sống khi đúng thiết bị, nguồn và còn mới.
    const live = transport && v.device_id === 'n14-cnc-01' && v.source === 'WOKWI' &&
      v.online === true && !!v.boot_id && finite(age) && age >= 0 && age < 5000 &&
      now - receivedAt >= 0 && now - receivedAt < 5000;
    const sensor = live && v.ds18b20_ok === true && finite(v.ds18b20_temperature);
    // Chỉ dùng mẫu biểu đồ thuộc Boot hiện tại.
    const chart = (Array.isArray(v.chart) ? v.chart : []).filter(p => p.boot === v.boot_id &&
      finite(p.at) && Number.isSafeInteger(p.seq)).slice(-360);
    // Lọc lệnh cùng Boot trước khi dựng diễn biến.
    const commands = (Array.isArray(v.commands) ? v.commands : []).filter(c => c.boot === v.boot_id &&
      typeof c.id === 'string' && finite(c.sentAt) && Number.isSafeInteger(c.seq)).sort((a, b) => b.sentAt - a.sentAt);
    const command = commands[0] || null;
    const steps = [
      {title: 'Lệnh từ CNC Monitor', detail: 'Chưa có lệnh trong Boot này', state: 'waiting'},
      {title: 'ESP32 xác nhận', detail: 'Chờ ACK đúng UUID / Boot', state: 'waiting'},
      {title: 'PWM tăng', detail: 'Chờ telemetry BOOST / PWM 255', state: 'waiting'},
      {title: 'DS18B20 giảm', detail: 'Chờ số đo cảm biến sau lệnh', state: 'waiting'},
      {title: 'Trở về AUTO', detail: 'Chờ AUTO sau BOOST', state: 'waiting'}
    ];
    let cooling = null;
    if (command) {
      const c = command;
      steps[0] = {title: 'Lệnh từ CNC Monitor', detail: c.action, state: 'done'};
      const ack = c.ack;
      // ACK phải khớp mã lệnh, thiết bị và Boot.
      const ackMatches = ack && ack.id === c.id && ack.boot_id === c.boot && ack.device_id === v.device_id;
      const accepted = c.status === 'ACCEPTED' && ackMatches && ack.accepted === true && ack.duplicate === false;
      steps[1] = {title: 'ESP32 xác nhận', detail: accepted ? 'ACK accepted · đúng UUID / Boot' :
        ({TIMEOUT: 'Hết hạn ACK', REJECTED: 'ESP32 từ chối', DUPLICATE: 'ACK báo lệnh trùng'})[c.status] || 'Đang chờ ACK hợp lệ',
      state: accepted ? 'done' : ['TIMEOUT', 'REJECTED', 'DUPLICATE'].includes(c.status) ? 'warning' : 'waiting'};
      if (['BOOST', 'BOOST60'].includes(c.action)) {
        // Lấy số đo trước lệnh để đối chiếu nhiệt sau BOOST.
        const baseline = chart.filter(p => p.seq <= c.seq && finite(p.ds18b20)).at(-1);
        const after = chart.filter(p => p.seq > c.seq && p.at >= c.sentAt);
        const boost = after.filter(p => p.state === 'BOOST' && p.pwm === 100);
        const confirmed = c.execution === 'CONFIRMED' && c.expected?.boot_id === v.boot_id;
        if (confirmed && boost.length) steps[2] = {title: 'PWM tăng', detail: 'Telemetry BOOST · 255 / 255', state: 'done'};
        // Xét DS18B20 trong BOOST, không dùng nhiệt mô hình thay số đo.
        const temperatures = boost.filter(p => finite(p.ds18b20)).map(p => p.ds18b20);
        if (baseline && temperatures.length) {
          cooling = {before: baseline.ds18b20, minimum: Math.min(...temperatures)};
          steps[3] = {title: 'DS18B20 giảm', detail: cooling.before.toFixed(2) + ' → ' + cooling.minimum.toFixed(2) + ' °C',
            state: confirmed && cooling.minimum < cooling.before ? 'done' : 'waiting'};
        } else if (boost.length) steps[3].detail = 'Thiếu mẫu DS18B20 trước / trong BOOST';
        const lastBoost = boost.at(-1);
        const auto = lastBoost && after.find(p => p.seq > lastBoost.seq && p.state === 'AUTO');
        // Monitor confirmation alone is not evidence of cooling or AUTO.
        if (confirmed && auto) steps[4] = {title: 'Trở về AUTO', detail: 'Telemetry AUTO · seq ' + auto.seq, state: 'done'};
      } else {
        steps[2] = {title: 'Thực thi lệnh', detail: c.execution === 'CONFIRMED' ? 'Telemetry xác nhận' : 'Chưa có xác nhận thực thi',
          state: c.execution === 'CONFIRMED' ? 'done' : 'waiting'};
        steps[3] = {title: 'Theo dõi cảm biến', detail: 'Lệnh này không yêu cầu chứng minh giảm nhiệt', state: 'neutral'};
        steps[4] = {title: 'Theo dõi chế độ', detail: 'Xem trạng thái điều khiển hiện tại', state: 'neutral'};
      }
    }
    const connection = !transport ? 'MẤT KẾT NỐI MONITOR' : live ? 'ĐANG NHẬN DỮ LIỆU THẬT' :
      ({BROKER_OFFLINE: 'MQTT OFFLINE', DEVICE_OFFLINE: 'WOKWI OFFLINE', INVALID_DATA: 'DỮ LIỆU KHÔNG HỢP LỆ',
        STALE: 'DỮ LIỆU ĐÃ CŨ', WAITING_DATA: 'CHỜ WOKWI'})[v.connection] || 'CHỜ TELEMETRY MỚI';
    return {v, live, sensor, chart, command, commands, steps, cooling, connection,
      temperature: sensor ? v.ds18b20_temperature : null,
      pwm: live && finite(v.pwm_raw) && v.pwm_raw >= 0 && v.pwm_raw <= 255 ? v.pwm_raw : null};
  }
  return {derive};
});
