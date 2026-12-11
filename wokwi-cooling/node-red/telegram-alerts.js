// Nhánh chỉ đọc view đã được engine xác minh; không phát lệnh MQTT.
const v = msg.payload; // Đọc view đã được engine kiểm tra từ đầu vào.
const token = env.get('TELEGRAM_BOT_TOKEN'); // Đọc token bot từ môi trường riêng.
if (!token || !v || typeof v !== 'object') return null; // Dừng nếu thiếu token hoặc payload không phải đối tượng.

const now = Date.now(); // Lấy thời gian hiện tại để kiểm tuổi dữ liệu và hạn chống lặp.
const s = context.get('telegramAlerts') || {seenOnline:false,offline:false,hot:false,recoverySamples:0,lastSample:null,sent:{},boostIds:[]}; // Khôi phục hoặc khởi tạo trạng thái chống cảnh báo lặp.
const fresh = v.online === true && v.connection === 'ONLINE' && // Yêu cầu view online và trạng thái kết nối ONLINE.
  typeof v.boot_id === 'string' && v.boot_id.length > 0 && // Yêu cầu mã Boot hợp lệ, không rỗng.
  Number.isFinite(v.age_ms) && v.age_ms >= 0 && v.age_ms < Math.min(Number(v.stale_ms) || 5000, 5000); // Chỉ nhận tuổi dữ liệu hữu hạn, không âm và nhỏ hơn tối đa 5 giây.
const sensorFresh = fresh && v.ds18b20_ok === true && Number.isFinite(v.ds18b20_temperature); // Chỉ dùng nhiệt DS18B20 khi dữ liệu còn mới và cảm biến hợp lệ.
const events = []; // Tạo danh sách cảnh báo sẽ gửi trong lượt xử lý này.

// Một cảnh báo cho mỗi đợt mất kết nối, kể cả LWT và timeout cùng xảy ra.
if (fresh) { // Xử lý view còn mới từ thiết bị online.
  s.seenOnline = true; // Ghi nhận đã từng thấy thiết bị online.
  if (s.offline) { // Kiểm thiết bị đang phục hồi sau một đợt offline.
    if (v.last_valid && v.last_valid !== s.lastSample) { // Chỉ đếm khi nhận thêm mẫu hợp lệ có thời điểm khác mẫu trước.
      s.lastSample = v.last_valid; // Ghi dấu mẫu vừa đếm để không đếm lặp cùng dữ liệu.
      s.recoverySamples++; // Tăng số mẫu liên tiếp chứng minh kết nối phục hồi.
    } // Kết thúc khối xử lý hoặc lời gọi hàm.
    if (s.recoverySamples >= 2) { // Yêu cầu ít nhất hai mẫu mới trước khi thông báo kết nối lại.
      s.offline = false; // Kết thúc đợt mất kết nối.
      s.recoverySamples = 0; // Xóa bộ đếm phục hồi sau khi kết nối đã ổn định.
      events.push(['online', `✅ CNC Smart Cooling: ESP32 đã kết nối lại ổn định. Boot ${v.boot_id}.`]); // Tạo thông báo ESP32 kết nối lại kèm mã Boot.
    } // Kết thúc khối xử lý hoặc lời gọi hàm.
  } // Kết thúc khối xử lý hoặc lời gọi hàm.
} else if (s.seenOnline && !s.offline && ['DEVICE_OFFLINE','STALE','BROKER_OFFLINE'].includes(v.connection)) { // Bắt đầu một đợt offline mới khi đã từng online và có dấu mất kết nối/quá hạn.
  s.offline = true; // Chốt đang offline để không gửi lặp cho cùng một đợt.
  s.recoverySamples = 0; // Đặt lại số mẫu phục hồi.
  s.lastSample = null; // Xóa dấu mẫu đã dùng để đếm phục hồi.
  events.push(['offline', '⚠️ CNC Smart Cooling: mất kết nối ESP32 hoặc dữ liệu cảm biến đã quá hạn.']); // Tạo cảnh báo mất kết nối hoặc số đo quá hạn.
} else if (!fresh && s.offline) { // Tiếp tục xử lý khi dữ liệu chưa mới và máy vẫn đang offline.
  s.recoverySamples = 0; // Xóa số mẫu phục hồi vì dữ liệu lại gián đoạn.
  s.lastSample = null; // Xóa dấu mẫu phục hồi trước đó.
} // Kết thúc khối xử lý hoặc lời gọi hàm.

// Chỉ nhiệt độ DS18B20 hợp lệ, còn mới mới được mở/đóng cảnh báo.
if (sensorFresh) { // Chỉ xét cảnh báo nhiệt từ DS18B20 còn mới và hợp lệ.
  const t = v.ds18b20_temperature; // Lấy số đo DS18B20 thực tế.
  if (!s.hot && t >= 60) { // Mở một đợt quá nhiệt mới khi đạt hoặc vượt 60°C.
    s.hot = true; // Chốt đã cảnh báo nóng để tránh gửi lặp.
    events.push(['hot', `🌡️ CNC Smart Cooling: nhiệt độ DS18B20 cao ${t.toFixed(1)}°C (OVERHEAT từ 60°C).`]); // Tạo cảnh báo nhiệt cao với ngưỡng OVERHEAT 60°C.
  } else if (s.hot && t <= 57) { // Đóng đợt quá nhiệt khi số đo xuống không quá 57°C.
    s.hot = false; // Gỡ chốt nóng sau khi nhiệt đã hạ đủ.
    events.push(['normal', `✅ CNC Smart Cooling: nhiệt độ DS18B20 đã về mức bình thường ${t.toFixed(1)}°C (≤57°C).`]); // Tạo thông báo nhiệt trở về ngưỡng hồi phục 57°C.
  } // Kết thúc khối xử lý hoặc lời gọi hàm.
} // Kết thúc khối xử lý hoặc lời gọi hàm.

// ACK phải khớp lệnh, Boot và UUID đã được engine xác minh; bỏ click chờ ACK.
for (const c of Array.isArray(v.commands) ? v.commands : []) { // Duyệt lịch sử lệnh đã được engine đối chiếu ACK.
  if(c.source==='telegram')continue; // Bỏ lệnh Telegram vì nhánh điều khiển đã tự trả lời kết quả.
  if (!['BOOST','BOOST60'].includes(c.action) || c.status !== 'ACCEPTED' || // Chỉ thông báo BOOST có trạng thái chấp nhận.
      !c.ack || c.ack.accepted !== true || c.ack.duplicate !== false || // Yêu cầu ACK chấp nhận thật và không phải phản hồi lệnh lặp.
      c.ack.boot_id !== c.boot || c.boot !== v.boot_id || // Yêu cầu Boot của ACK, lệnh và view hiện tại trùng nhau.
      typeof c.id !== 'string' || !/^[a-zA-Z0-9-]{8,64}$/.test(c.id) || // Kiểm mã lệnh là chuỗi 8–64 ký tự thuộc tập cho phép.
      c.ack.id !== c.id || !Number.isFinite(c.ackAt) || now - c.ackAt < 0 || // Yêu cầu ACK đúng mã lệnh và thời điểm ACK hợp lệ, không nằm trong tương lai.
      now - c.ackAt > 10000 || s.boostIds.includes(c.id)) continue; // Bỏ ACK cũ quá 10 giây hoặc lệnh đã được thông báo.
  const seconds = c.expected && c.expected.duration; // Đọc thời lượng mong đợi từ lệnh engine.
  if (!Number.isInteger(seconds) || seconds < 1 || seconds > 120) continue; // Chỉ chấp nhận thời lượng nguyên từ 1 đến 120 giây.
  s.boostIds.push(c.id); // Ghi mã BOOST đã thông báo để chống lặp.
  s.boostIds = s.boostIds.slice(-100); // Chỉ giữ tối đa 100 mã BOOST đã thông báo gần nhất.
  events.push(['boost', `⚡ CNC Smart Cooling: ESP32 đã chấp nhận BOOST${seconds} (${seconds} giây). Boot ${c.boot}.`]); // Tạo thông báo ESP32 đã chấp nhận BOOST kèm thời lượng và Boot.
} // Kết thúc khối xử lý hoặc lời gọi hàm.

context.set('telegramAlerts', s); // Lưu trạng thái chống cảnh báo lặp trước khi gửi mạng.
for (const [kind, message] of events) { // Gửi lần lượt các sự kiện vừa tạo.
  // Giới hạn cảnh báo lặp khi nhiệt độ hoặc kết nối dao động nhanh.
  if ((kind === 'hot' || kind === 'offline') && now - (s.sent[kind] || 0) < 60000) continue; // Giới hạn cảnh báo nóng hoặc offline cùng loại cách nhau ít nhất 60 giây.
  s.sent[kind] = now; // Ghi thời điểm thử gửi cảnh báo loại này.
  try { // Thực hiện xử lý có bắt lỗi để giữ node hoạt động.
    const body = JSON.stringify({chat_id:'9261430046',text:message}); // Tạo nội dung tin nhắn JSON gửi tới đúng tài khoản đã cấu hình.
    const req = telegramHttps.request({hostname:'api.telegram.org',path:'/bot'+token+'/sendMessage',method:'POST', // Tạo HTTPS POST gửi tin qua bot Telegram; không ghi URL chứa token.
      headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)},timeout:5000}, res => { // Đặt JSON, số byte và thời gian chờ 5 giây, sau đó nhận phản hồi HTTP.
      // Không ghi response/URL ra log: URL chứa token.
      res.resume(); // Đọc bỏ phần thân phản hồi mà không lưu dữ liệu chứa thông tin riêng.
      node.status({fill:res.statusCode === 200 ? 'green' : 'red',shape:'dot',text:res.statusCode === 200 ? 'Telegram sent' : 'Telegram API error'}); // Hiển thị thành công nếu HTTP 200, ngược lại báo lỗi Telegram API.
    }); // Kết thúc khối xử lý hoặc lời gọi hàm.
    req.on('timeout',()=>req.destroy()); // Hủy yêu cầu khi quá thời gian chờ.
    req.on('error',()=>node.status({fill:'red',shape:'ring',text:'Telegram network error'})); // Hiển thị lỗi mạng trên trạng thái node, không in token.
    req.end(body); // Gửi nội dung tin nhắn và kết thúc yêu cầu HTTPS.
  } catch { // Bắt lỗi trong quá trình tạo hoặc gửi yêu cầu.
    node.status({fill:'red',shape:'ring',text:'Telegram request error'}); // Hiển thị trạng thái lỗi gửi Telegram.
  } // Kết thúc khối xử lý hoặc lời gọi hàm.
} // Kết thúc khối xử lý hoặc lời gọi hàm.
context.set('telegramAlerts', s); // Lưu trạng thái chống lặp sau khi xử lý các sự kiện.
return null; // Không phát lệnh MQTT hoặc dữ liệu sang đầu ra node.
