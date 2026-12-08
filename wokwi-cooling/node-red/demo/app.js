/* Read-only presentation of the CNC Monitor view. No MQTT client or UI actions. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const text = (id, value) => { $(id).textContent = value; };
  const time = value => value == null ? '—' : new Date(value).toLocaleTimeString('vi-VN', {hour12: false});
  const format = value => typeof value === 'number' && Number.isFinite(value) ? value.toFixed(2).replace('.', ',') : '—';
  let view = null, receivedAt = 0, transport = false, stopped = false, controller, pollTimer, clock;
  function svgNode(tag, attributes, label) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
    if (label !== undefined) el.textContent = label;
    return el;
  }
  // Vẽ biểu đồ từ các mẫu đã nhận, giữ khoảng trống khi thiếu số đo.
  function plot(id, points, key, color, live) {
    const svg = $(id); svg.replaceChildren();
    const values = points.map(p => p[key]).filter(x => typeof x === 'number' && Number.isFinite(x));
    const lo = key === 'pwm' ? 0 : Math.floor(Math.min(35, ...values) / 5) * 5;
    const hi = key === 'pwm' ? 100 : Math.ceil(Math.max(60, ...values) / 5) * 5;
    for (let n = 0; n < 5; n++) {
      const y = 20 + n * 33;
      svg.append(svgNode('line', {x1: 43, x2: 606, y1: y, y2: y, class: 'grid-line'}));
      svg.append(svgNode('text', {x: 33, y: y + 4, 'text-anchor': 'end'}, String(hi - (hi - lo) * n / 4)));
    }
    if (!points.length) {
      svg.append(svgNode('text', {x: 320, y: 95, 'text-anchor': 'middle'}, 'Chờ mẫu cùng Boot từ Wokwi'));
      return;
    }
    const x = p => 43 + (p.at - points[0].at) / Math.max(1, points.at(-1).at - points[0].at) * 563;
    let path = '', gap = true;
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      if (p.state === 'BOOST' && i + 1 < points.length) svg.append(svgNode('rect', {x: x(p), y: 20, width: Math.max(1, x(points[i + 1]) - x(p)), height: 132, fill: '#ffb26a', opacity: '.07'}));
      if (typeof p[key] !== 'number' || !Number.isFinite(p[key])) { gap = true; continue; }
      path += (gap ? 'M' : 'L') + x(p).toFixed(1) + ',' + (152 - (p[key] - lo) / (hi - lo) * 132).toFixed(1);
      gap = false;
    }
    svg.append(svgNode('path', {d: path, class: 'curve', stroke: color}));
    svg.append(svgNode('text', {x: 43, y: 184}, time(points[0].at)));
    svg.append(svgNode('text', {x: 606, y: 184, 'text-anchor': 'end'}, time(points.at(-1).at)));
    svg.setAttribute('data-live', String(live));
  }
  // Cập nhật chữ, trạng thái và quạt minh họa theo view hiện hành.
  function render() {
    const d = CncDemo.derive(view, Date.now(), receivedAt, transport), v = d.v;
    document.body.classList.toggle('stale', !d.live);
    text('health', d.connection); $('health').classList.toggle('live', d.live);
    text('boot', v.boot_id || '—'); text('seq', d.chart.at(-1)?.seq ?? '—'); text('last-seen', time(v.last_valid));
    $('node-wokwi').classList.toggle('active', d.live);
    $('node-broker').classList.toggle('active', transport && v.broker === true);
    $('node-red').classList.toggle('active', transport);
    text('wokwi-status', d.live ? (d.sensor ? 'Cảm biến hợp lệ' : 'Cảm biến báo lỗi') : 'Chưa có telemetry mới');
    text('broker-status', transport ? (v.broker ? 'Node-RED báo đã kết nối' : 'Chưa kết nối broker') : 'Không có trạng thái mới');
    text('red-status', transport ? 'Đọc cùng view CNC Monitor' : 'Không kết nối được');
    text('controller', d.live ? v.state : 'CHỜ WOKWI'); $('controller').className = 'tag ' + (d.live ? String(v.state).toLowerCase() : '');
    text('temperature', format(d.temperature)); text('sensor-status', d.live ? (d.sensor ? 'DS18B20 hợp lệ · ESP32 đọc trực tiếp' : 'SENSOR_FAULT · không dùng số đo lỗi') : 'Ẩn số đo hiện tại khi chưa có dữ liệu mới');
    $('temperature-bar').style.width = d.sensor ? Math.min(100, Math.max(0, d.temperature / 80 * 100)) + '%' : '0%';
    // Đổi PWM 0–255 thành phần trăm để trình bày.
    const percent = d.pwm === null ? null : d.pwm / 255 * 100;
    text('pwm-percent', percent === null ? '— %' : percent.toFixed(1).replace('.', ',') + ' %');
    text('pwm-raw', d.pwm ?? '—'); $('pwm-bar').style.width = (percent || 0) + '%';
    text('mode', d.live ? v.mode : '—');
    text('remaining', d.live ? (v.boost_remaining_ms > 0 ? 'BOOST còn ' + Math.ceil(v.boost_remaining_ms / 1000) + ' giây' : 'Theo điều khiển ESP32') : 'Chờ telemetry');
    text('sensor-drive', d.live ? v.sensor_drive : '—'); text('cnc-load', d.live ? v.cnc_load : '—'); text('heat', d.live ? v.heat_watts + ' W' : '— W');
    const bridgeLabels = {'model sensor control': 'MODEL đang cập nhật ds1', 'waiting DS18B20 readback': 'Chờ ESP32 đọc lại ds1',
      'runner stopped': 'Cầu nối đã dừng', 'bridge unavailable / stale': 'Cầu nối chưa sẵn sàng'};
    text('bridge', d.live ? (v.sensor_drive === 'MANUAL' ? 'Đã nhả quyền thủ công' : bridgeLabels[v.bridge_status] || 'Cầu nối chưa sẵn sàng') : 'Không có trạng thái mới');
    text('process-caption', !d.live ? 'Chờ số đo thật từ ESP32 Wokwi.' : v.state === 'BOOST' ? 'BOOST: quạt tăng công suất; theo dõi nhiệt độ ds1.' : v.state === 'SENSOR_FAULT' ? 'Cảm biến báo lỗi; ESP32 áp dụng PWM bảo vệ.' : 'ESP32 điều chỉnh quạt theo nhiệt độ DS18B20.');
    const running = d.pwm !== null && d.pwm > 0;
    $('machine-scene').classList.toggle('running', running);
    CncMachine.update({live: d.live, pwm: d.pwm, temperature: d.temperature});
    const list = $('steps'); list.replaceChildren();
    for (const step of d.steps) {
      const li = document.createElement('li'); li.className = step.state;
      const mark = document.createElement('span'); mark.className = 'step-mark'; mark.textContent = step.state === 'done' ? '✓' : step.state === 'warning' ? '!' : '·'; mark.setAttribute('aria-hidden', 'true');
      const h = document.createElement('h3'); h.textContent = step.title;
      const p = document.createElement('p'); p.textContent = step.detail;
      li.append(mark, h, p); list.append(li);
    }
    const c = d.command;
    const action = c && ['BOOST', 'BOOST60'].includes(c.action) ? 'BOOST ' + c.expected?.duration + ' giây' : c?.action;
    text('command-meta', c ? time(c.sentAt) + ' · ' + action + ' · ' + (c.source === 'dashboard' ? 'CNC Monitor' : c.source) + ' · UUID ' + c.id + ' · Boot ' + c.boot : 'Bấm điều khiển tại CNC Monitor. Trang demo chỉ theo dõi.');
    const complete = c && d.steps.every(s => s.state === 'done' || s.state === 'neutral');
    text('command-result', !c ? 'CHƯA CÓ LỆNH' : complete ? 'ĐỦ BẰNG CHỨNG' : c.status === 'TIMEOUT' ? 'ACK HẾT HẠN' : c.status === 'REJECTED' ? 'LỆNH BỊ TỪ CHỐI' : 'ĐANG ĐỐI CHIẾU');
    $('command-result').className = 'tag ' + (complete ? 'auto' : '');
    text('timeline-note', !d.live && c ? 'Lịch sử lệnh của Boot hiển thị; kết nối hiện tại không có telemetry mới. Không suy ra thiết bị đang hoạt động.' : 'ACK xác nhận nhận lệnh; telemetry và số đo DS18B20 xác nhận kết quả thực tế.');
    text('chart-status', d.chart.length ? d.chart.length + ' mẫu · ' + (d.live ? 'cùng Boot hiện tại' : 'lịch sử, chưa có dữ liệu mới') + ' · nền cam: BOOST' : 'Chưa có mẫu');
    plot('temperature-chart', d.chart, 'ds18b20', '#5ce0cf', d.live); plot('pwm-chart', d.chart, 'pwm', '#ffb26a', d.live);
  }
  // Đọc view Monitor qua HTTP; không kết nối MQTT hay gửi lệnh.
  async function poll() {
    if (stopped) return;
    controller = new AbortController(); const timeout = setTimeout(() => controller.abort(), 2500);
    try {
      const response = await fetch('/cnc-demo/state.json', {cache: 'no-store', signal: controller.signal});
      if (!response.ok) throw Error('View unavailable');
      const state = await response.json();
      if (state.schema !== 1 || state.source !== 'CNC_MONITOR') throw Error('Unexpected source');
      view = state.view; receivedAt = Date.now(); transport = true;
    } catch { transport = false; }
    finally { clearTimeout(timeout); if (!stopped) { render(); pollTimer = setTimeout(poll, 1000); } }
  }
  // Freshness still expires if the request hangs or the Monitor view stops moving.
  clock = setInterval(render, 1000);
  // Dừng timer và yêu cầu đang chờ khi rời trang.
  window.addEventListener('pagehide', () => { stopped = true; clearTimeout(pollTimer); clearInterval(clock); controller?.abort(); });
  render(); poll();
})();
