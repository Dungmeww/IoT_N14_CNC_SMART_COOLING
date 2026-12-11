'use strict'; // Bật kiểm tra cú pháp nghiêm ngặt cho công cụ chỉ xem log.
const fs = require('node:fs'); // Đọc phần log mới của broker.
const path = require('node:path'); // Ghép đường dẫn theo hệ điều hành.
const {randomBytes} = require('node:crypto'); // Tạo mã client riêng để không đá kết nối của demo.
const {StringDecoder} = require('node:string_decoder'); // Ghép ký tự UTF-8 bị chia giữa hai lần đọc.

function taoBoDocDong() { // Giữ lại dòng chưa hoàn tất giữa các khối log.
  let du = ''; // Lưu phần cuối chưa có dấu xuống dòng.
  const giaiMa = new StringDecoder('utf8'); // Giữ ký tự nhiều byte còn dang dở.
  return bytes => { // Nhận một khối byte mới từ tệp.
    const dong = (du + giaiMa.write(bytes)).split(/\r?\n/); // Tách các dòng đã đọc.
    du = dong.pop().slice(-65536); // Giới hạn bộ nhớ cho dòng chưa hoàn tất.
    return dong; // Chỉ trả về các dòng đầy đủ.
  }; // Kết thúc hàm nhận khối byte.
} // Kết thúc bộ đọc dòng.

function dinhDangBanTin(topic, bytes, retained = false) { // Diễn giải bản tin thật, không suy ra đã thực thi chỉ từ lệnh gửi.
  if (bytes.length > 8192) return null; // Bỏ payload quá lớn trước khi phân tích.
  let d; // Giữ đối tượng JSON nhận được.
  try { d = JSON.parse(bytes.toString('utf8')); } catch { return null; } // Bỏ qua bản tin không phải JSON.
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null; // Chỉ xử lý đối tượng bản tin.
  const cu = retained ? ' [retained: dữ liệu lưu trước đó]' : ''; // Phân biệt dữ liệu lưu lại với bản tin mới.
  if (topic.endsWith('/cmd/boost')) return {loai: 'BOOST', text: 'LỆNH NHẬN TẠI BROKER | id=' + d.id + ' | ' + d.duration + 's | boot=' + d.boot_id + cu}; // Lệnh nhận chưa được coi là ACK.
  if (topic.endsWith('/ack')) return {loai: 'ACK', text: 'ESP32 phản hồi | id=' + d.id + ' | accepted=' + d.accepted + ' duplicate=' + d.duplicate + ' | state=' + d.state + ' PWM=' + d.pwm_raw + cu}; // Giữ đúng trạng thái chấp nhận hoặc từ chối.
  if (topic.endsWith('/telemetry')) return {loai: 'TELEMETRY', text: 'seq=' + d.seq + ' | DS18B20=' + d.ds18b20_temperature + '°C | PWM=' + d.pwm_raw + '/255 (' + d.pwm + '%) | ' + d.state + ' | BOOST còn ' + d.boost_remaining_ms + 'ms | last_command_id=' + d.last_command_id + cu, duLieu: d}; // Đối chiếu cùng mã lệnh với dữ liệu thiết bị.
  return null; // Không hiển thị topic ngoài phạm vi theo dõi.
} // Kết thúc định dạng bản tin.

async function xemLog({thuMuc, tepDung, pidCuaSo = process.ppid}) { // Quan sát phiên được truyền rõ ràng, không tự chọn một phiên cũ.
  const mqtt = require('mqtt'); // Dùng thư viện MQTT hiện có của dự án.
  const {withMqttCredential} = require('./mqtt-credentials.cjs'); // Đọc tài khoản từ kho riêng, không in thông tin bí mật.
  const p = require('./mqtt-profile.cjs').loadMqttProfile('local'); // Dùng đúng topic của bản Local.
  const clients = [], tep = new Map(); // Giữ tài nguyên do riêng công cụ này tạo.
  let daDung = false, lanNhiet = 0, khoaNhiet = ''; // Theo dõi kết thúc và giảm số dòng telemetry khi máy ổn định.
  function ghi(loai, text) { console.log('[' + new Date().toLocaleTimeString('vi-VN', {hour12: false}) + '] ' + loai + ' ' + text); } // Ghi thời gian nhận cùng nội dung thật.
  function docLogGoc() { // Đọc tăng dần, giới hạn mỗi lần đọc 64 KiB.
    for (const ten of ['broker.stdout.log', 'broker.stderr.log']) { // Theo dõi hai luồng của broker thuộc phiên này.
      const file = path.join(thuMuc, ten); // Chỉ dùng đường dẫn phiên do launcher cung cấp.
      try { // Cho phép broker chưa kịp tạo hoặc ghi tệp.
        const size = fs.statSync(file).size; // Lấy số byte hiện có.
        let tt = tep.get(file); // Tìm vị trí lần đọc trước.
        if (!tt || size < tt.viTri) { tt = {viTri: Math.max(0, size - 65536), doc: taoBoDocDong()}; tep.set(file, tt); } // Xử lý tệp mới hoặc vừa được thu gọn.
        if (size === tt.viTri) continue; // Không mở lại tệp chưa có dữ liệu mới.
        const fd = fs.openSync(file, 'r'), buffer = Buffer.alloc(Math.min(65536, size - tt.viTri)); // Cấp phát bộ nhớ có giới hạn.
        let n; // Lưu số byte thực đọc được.
        try { n = fs.readSync(fd, buffer, 0, buffer.length, tt.viTri); } finally { fs.closeSync(fd); } // Luôn đóng handle sau lần đọc.
        tt.viTri += n; // Chỉ tiến theo số byte thực nhận.
        for (const dong of tt.doc(buffer.subarray(0, n))) { // Ghép dòng trước khi lọc nội dung.
          if (/cmd\/boost|\/ack\b|version .* running|Opening ipv4|Error|not authorised|denied/i.test(dong)) ghi('BROKER', dong); // Hiển thị sự kiện broker liên quan và lỗi.
        } // Kết thúc duyệt dòng.
      } catch { /* Broker có thể đang khởi động; thử lại ở nhịp kế tiếp. */ } // Không làm gián đoạn demo vì thiếu log.
    } // Kết thúc duyệt hai tệp log.
  } // Kết thúc đọc log gốc.
  function nhan(topic, bytes, packet) { // Chỉ tiếp nhận, tuyệt đối không phát lệnh lên MQTT.
    const tin = dinhDangBanTin(topic, bytes, packet.retain); // Giữ nguyên thông tin retained và kết quả thật.
    if (!tin) return; // Bỏ dữ liệu không phù hợp.
    if (tin.duLieu) { // Giới hạn tần suất khi telemetry không thay đổi.
      const d = tin.duLieu, khoa = [d.boot_id, d.mode, d.state, d.pwm_raw, d.last_command_id].join('|'); // Nhận diện thay đổi đáng hiển thị.
      if (khoa === khoaNhiet && d.mode !== 'BOOST' && Date.now() - lanNhiet < 3000) return; // Giữ toàn bộ nhịp BOOST và tối đa ba giây cho trạng thái ổn định.
      khoaNhiet = khoa; lanNhiet = Date.now(); // Cập nhật lần hiển thị gần nhất.
    } // Kết thúc giới hạn tần suất.
    ghi(tin.loai, tin.text); // In payload đã thực nhận qua broker.
  } // Kết thúc nhận bản tin.
  async function ketNoi(vaiTro, topics) { // Dùng hai vai trò hiện có đúng quyền đọc của ACL.
    await withMqttCredential('local', vaiTro, credential => { // Chỉ lấy mật khẩu trong callback của kho riêng.
      if (daDung) return; // Không mở kết nối nếu cửa sổ đã đóng trong lúc đọc tài khoản.
      const client = mqtt.connect('mqtt://' + p.broker.windowsHost + ':' + p.broker.port, {username: credential.username, password: credential.password.toString('ascii'), clientId: 'cnc-log-' + vaiTro + '-' + randomBytes(5).toString('hex'), clean: true, reconnectPeriod: 1500, connectTimeout: 7000}); // Tạo client riêng và không đặt bản tin will.
      clients.push(client); // Ghi nhận để chỉ đóng các kết nối của chính cửa sổ.
      client.on('connect', () => client.subscribe(topics.map(s => p.topicRoot + '/' + s), {qos: 1}, (err, grants) => ghi(err || !grants?.every(g => g.qos === 1) ? 'CHỜ' : 'KẾT NỐI', vaiTro + ': ' + (err || !grants?.every(g => g.qos === 1) ? 'chờ quyền đọc topic' : 'đã đăng ký topic')))); // Xác nhận SUBACK thay vì suy đoán đã đăng ký.
      client.on('message', nhan); // Nhận các bản tin được ACL cho phép đọc.
      client.on('error', () => ghi('CHỜ', vaiTro + ': kiểm tra kết nối broker Local')); // Không in chi tiết có thể chứa tài khoản bí mật.
      client.on('offline', () => ghi('CHỜ', vaiTro + ': broker tạm mất kết nối')); // Hiển thị rõ khi broker mất kết nối.
    }); // Kho riêng tự xóa buffer mật khẩu khi callback kết thúc.
  } // Kết thúc mở một kết nối.
  function dung() { // Dừng riêng công cụ quan sát.
    if (daDung) return; // Không dọn tài nguyên hai lần.
    daDung = true; clearInterval(nhip); // Ngừng đọc tệp.
    for (const client of clients) client.end(true); // Không gửi lệnh thay đổi nhiệt hoặc PWM.
  } // Kết thúc dừng công cụ.
  const nhip = setInterval(() => { // Kiểm tra tín hiệu và tiến trình sở hữu ở mỗi nhịp.
    try { process.kill(pidCuaSo, 0); } catch { dung(); return; } // Tự thoát nếu cửa sổ bị đóng cưỡng bức, không gửi tín hiệu dừng thực sự.
    if (fs.existsSync(tepDung)) dung(); else docLogGoc(); // Nhận yêu cầu đóng từ cửa sổ hoặc launcher.
  }, 500); // Giới hạn tần suất kiểm tra nửa giây.
  process.once('SIGINT', dung); process.once('SIGTERM', dung); // Dọn kết nối khi tiến trình nhận tín hiệu dừng.
  ghi('HƯỚNG DẪN', 'Bấm BOOST trên Monitor; đối chiếu id ở BOOST, ACK và last_command_id ở TELEMETRY.'); // Giải thích cách kiểm tra thật.
  ghi('BROKER', 'Phiên: ' + thuMuc); docLogGoc(); // Hiển thị nguồn log để tránh nhầm phiên.
  await Promise.all([ketNoi('esp32', ['cmd/boost']), ketNoi('server', ['ack', 'telemetry'])]).catch(() => ghi('CHỜ', 'Không đọc được tài khoản Local; không hiển thị chi tiết bí mật.')); // Mở các kết nối chỉ đăng ký đọc.
} // Kết thúc công cụ xem log.

if (require.main === module) { // Chỉ kết nối thật khi tệp được chạy trực tiếp.
  const [, , thuMuc, tepDung] = process.argv; // Nhận thư mục phiên và tín hiệu dừng, không nhận mật khẩu qua tham số.
  if (!thuMuc || !tepDung) { console.error('Thiếu thư mục phiên hoặc tín hiệu dừng.'); process.exitCode = 1; } // Từ chối chạy khi chưa có phiên cụ thể.
  else xemLog({thuMuc, tepDung}).catch(() => { console.error('Không mở được bộ đọc log Local.'); process.exitCode = 1; }); // Báo lỗi chung, không lộ dữ liệu riêng.
} // Kết thúc điểm vào dòng lệnh.
module.exports = {taoBoDocDong, dinhDangBanTin, xemLog}; // Xuất các hàm để kiểm thử bằng dữ liệu mẫu không cần broker.
