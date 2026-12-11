// Chỉ tài khoản Telegram riêng đã cấu hình mới được gửi lệnh làm mát.
const token=env.get('TELEGRAM_BOT_TOKEN'); // Đọc token bot từ môi trường riêng của Node-RED.
if(!token)return null; // Dừng nhánh Telegram nếu chưa cấu hình token.
const chat='9261430046'; // Chỉ cho tài khoản Telegram riêng đã cấu hình gửi lệnh.
let s=context.get('telegramControl'); // Khôi phục trạng thái theo dõi Telegram từ bộ nhớ node.
if(!s){ // Khởi tạo khi node chưa có trạng thái Telegram.
 s={started:Date.now(),offset:0,busy:false,nextPoll:0,view:null,pending:[],closed:false}; // Lưu thời điểm khởi động, con trỏ bản tin, trạng thái polling và các lệnh đang theo dõi.
 try{const saved=JSON.parse(telegramFs.readFileSync(CURSOR_FILE,'utf8'));if(Number.isSafeInteger(saved.offset)&&saved.offset>=0)s.offset=saved.offset;}catch(error){if(error.code!=='ENOENT'){node.status({fill:'red',shape:'ring',text:'Telegram cursor unavailable'});return null;}} // Đọc con trỏ đã lưu để không chạy lại lệnh cũ; dừng nếu tệp lỗi ngoài trường hợp chưa tồn tại.
 context.set('telegramControl',s); // Lưu đối tượng trạng thái để callback và lần chạy sau cùng sử dụng.
} // Kết thúc khối xử lý hoặc lời gọi hàm.
function goiApiTelegram(method,payload,done){ // Gọi Telegram API và trả kết quả cùng thời gian máy chủ qua callback.
 const body=JSON.stringify(payload); // Đóng gói nội dung yêu cầu thành JSON.
 try{ // Thực hiện xử lý có bắt lỗi để giữ node hoạt động.
  const req=telegramHttps.request({hostname:'api.telegram.org',path:'/bot'+token+'/'+method,method:'POST', // Tạo yêu cầu HTTPS POST tới API bot; không đưa URL chứa token vào log.
   headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)},timeout:15000},res=>{ // Đặt kiểu JSON, độ dài byte và thời gian chờ 15 giây; nhận HTTP response.
    let text='';res.on('data',bytes=>{text+=bytes;if(text.length>262144)res.destroy();}); // Gom nội dung phản hồi và ngắt nếu dữ liệu dài quá 262.144 ký tự.
    res.on('error',()=>done(null)); // Báo không có kết quả nếu luồng nhận phản hồi bị lỗi.
    res.on('end',()=>{try{const value=JSON.parse(text);done(res.statusCode===200&&value.ok?value.result:null,Date.parse(res.headers?.date));}catch{done(null);}}); // Kiểm HTTP 200, cờ ok và đọc thời gian máy chủ từ header Date.
   }); // Kết thúc khối xử lý hoặc lời gọi hàm.
  req.on('timeout',()=>req.destroy());req.on('error',()=>done(null));req.end(body); // Hủy yêu cầu quá hạn, xử lý lỗi mạng và gửi nội dung JSON.
 }catch{done(null);} // Báo không có kết quả nếu không tạo hoặc gửi được yêu cầu.
} // Kết thúc khối xử lý hoặc lời gọi hàm.
function traLoi(text){goiApiTelegram('sendMessage',{chat_id:chat,text},()=>{});} // Gửi tin nhắn trả lời về đúng tài khoản Telegram đã cấu hình.
function duLieuConMoi(){const v=s.view;return v&&v.online===true&&v.connection==='ONLINE'&&Date.now()-s.viewAt+v.age_ms<5000;} // Chỉ cho điều khiển khi view online và tuổi telemetry thực tế chưa quá 5 giây.
function taoNoiDungTrangThai(){ // Soạn nội dung trả lời lệnh /status từ dữ liệu đã xác minh.
 if(!duLieuConMoi())return 'CNC đang offline hoặc dữ liệu đã cũ. Chờ Wokwi và telemetry mới.'; // Trả trạng thái offline nếu không còn telemetry mới.
 const v=s.view; // Đọc view mới nhất do engine cung cấp.
 return `CNC ${v.state}\nDS18B20: ${v.ds18b20_ok?v.ds18b20_temperature.toFixed(2)+'°C':'Lỗi cảm biến'}\nQuạt: ${v.pwm}%\nNguồn nhiệt: ${v.heat_watts} W\nNguồn cảm biến: ${v.sensor_drive}\nCầu nối: ${v.bridge_status}\nBoot ${v.boot_id}`; // Báo trạng thái máy, DS18B20, quạt, nguồn nhiệt, nguồn cảm biến, cầu nối và Boot.
} // Kết thúc khối xử lý hoặc lời gọi hàm.
if(msg.payload&&typeof msg.payload==='object'&&typeof msg.payload.online==='boolean'){ // Nhận view từ engine khi payload có trường online kiểu boolean.
 s.view=msg.payload;s.viewAt=Date.now(); // Lưu view và thời điểm nhận để tiếp tục tính tuổi dữ liệu.
 for(const pending of s.pending){ // Duyệt các yêu cầu Telegram đang theo dõi.
  if(pending.done)continue; // Bỏ qua yêu cầu đã kết thúc.
  const c=(s.view.commands||[]).find(c=>c.source==='telegram'&&c.telegramRequestId===pending.id); // Tìm đúng lệnh engine bằng nguồn telegram và mã yêu cầu tương ứng.
  if(c&&(['REJECTED','TIMEOUT'].includes(c.status)||c.execution==='UNCONFIRMED')){ // Xử lý lệnh bị từ chối, hết hạn hoặc chưa được telemetry xác nhận đúng hạn.
   traLoi(`${pending.label}: ${c.status==='REJECTED'?'ESP32 từ chối lệnh':'Hết hạn, chưa xác nhận thực thi'}.`);pending.done=true; // Trả lời kết quả thất bại và kết thúc theo dõi yêu cầu.
  }else if(c&&c.execution==='CONFIRMED'&&c.boot===s.view.boot_id&&duLieuConMoi()){ // Chỉ báo thực thi khi telemetry xác nhận, cùng Boot và dữ liệu còn mới.
   if(!pending.confirmed){ // Gửi xác nhận thực thi một lần cho mỗi yêu cầu.
    pending.confirmed=true;pending.commandId=c.id;pending.boot=c.boot; // Lưu dấu đã xác nhận, mã lệnh engine và Boot của thiết bị.
    traLoi(`${pending.label}: telemetry ESP32 đã xác nhận. Quạt ${s.view.pwm}%. Nhiệt độ ${s.view.ds18b20_temperature??'—'}°C.`); // Trả lời rằng telemetry ESP32 đã chứng minh lệnh cùng PWM và nhiệt thực tế.
    if(c.action==='AUTO')pending.done=true; // Kết thúc theo dõi ngay sau khi xác nhận lệnh AUTO.
   } // Kết thúc khối xử lý hoặc lời gọi hàm.
   if(!pending.done&&s.view.mode==='AUTO'&&s.view.boost_remaining_ms===0){ // Nhận biết BOOST đã kết thúc khi máy về AUTO và thời gian BOOST bằng 0.
    traLoi(`${pending.label} kết thúc. DS18B20 ${pending.before??'—'} → ${s.view.ds18b20_temperature??'—'}°C. Trạng thái ${s.view.state}, quạt ${s.view.pwm}%.`);pending.done=true; // Thông báo nhiệt DS18B20 trước/sau, trạng thái và PWM rồi kết thúc theo dõi.
   } // Kết thúc khối xử lý hoặc lời gọi hàm.
  }else if(c&&!pending.acked&&['ACCEPTED','DUPLICATE'].includes(c.status)){ // Xử lý trường hợp mới có ACK chấp nhận hoặc lặp nhưng chưa có telemetry xác nhận.
   pending.acked=true;traLoi(`${pending.label}: ESP32 đã nhận ACK, đang chờ telemetry xác nhận thực thi.`); // Chỉ báo đã nhận ACK một lần và tiếp tục chờ bằng chứng thực thi.
  } // Kết thúc khối xử lý hoặc lời gọi hàm.
  if(!pending.done&&Date.now()-pending.at>pending.timeout){traLoi(`${pending.label}: hết thời gian theo dõi hoặc phiên ESP32 đã thay đổi. Kiểm tra /status.`);pending.done=true;} // Kết thúc theo dõi quá hạn và hướng dẫn kiểm tra /status.
 } // Kết thúc khối xử lý hoặc lời gọi hàm.
 s.pending=s.pending.filter(p=>!p.done); // Xóa các yêu cầu đã hoàn tất khỏi danh sách đang chờ.
} // Kết thúc khối xử lý hoặc lời gọi hàm.
if(s.busy||Date.now()<s.nextPoll)return null; // Không mở thêm polling nếu lần trước chưa xong hoặc chưa tới lịch.
s.busy=true; // Đánh dấu đang thực hiện yêu cầu lấy bản tin Telegram.
goiApiTelegram('getUpdates',{offset:s.offset,timeout:8,limit:30,allowed_updates:['message']},(updates,serverNow)=>{ // Lấy tối đa 30 tin nhắn mới với long polling 8 giây và con trỏ đã lưu.
 if(s.closed)return; // Bỏ callback cũ nếu node đã dừng hoặc được triển khai lại.
 s.busy=false;s.nextPoll=Date.now()+1000; // Kết thúc polling hiện tại và hẹn lần kế tiếp sau 1 giây.
 if(!Array.isArray(updates)||!Number.isFinite(serverNow)){node.status({fill:'red',shape:'ring',text:'Telegram receive/time unavailable'});return;} // Báo lỗi nếu API không trả danh sách bản tin hoặc thiếu thời gian máy chủ hợp lệ.
 // Thời điểm tin nhắn và header Date HTTPS cùng dùng đồng hồ Telegram.
 // Quy đổi mốc khởi động một lần để chặn lệnh đã xếp hàng từ trước lúc chạy.
 if(!Number.isFinite(s.serverStarted))s.serverStarted=serverNow-Math.max(0,Date.now()-s.started); // Quy đổi mốc khởi động sang đồng hồ Telegram để tránh lệch giờ Windows.
 node.status({fill:'green',shape:'dot',text:'Telegram commands ready'}); // Hiển thị node đã sẵn sàng nhận lệnh Telegram.
 for(const update of updates){ // Duyệt lần lượt các cập nhật Telegram được trả về.
  if(!Number.isSafeInteger(update.update_id)||update.update_id<s.offset)continue; // Bỏ update_id không hợp lệ hoặc đã tiêu thụ trước đó.
  // Lưu dấu đã nhận trước khi phát lệnh để khởi động lại không chạy lệnh lần nữa.
  try{telegramFs.writeFileSync(CURSOR_FILE+'.new',JSON.stringify({offset:update.update_id+1}));telegramFs.renameSync(CURSOR_FILE+'.new',CURSOR_FILE);s.offset=update.update_id+1;} // Ghi con trỏ mới bằng tệp tạm rồi đổi tên trước khi phát lệnh để ngăn chạy lặp sau khởi động.
  catch{node.status({fill:'red',shape:'ring',text:'Telegram cursor write failed'});break;} // Dừng nhận thêm lệnh nếu không lưu được con trỏ chống lặp.
  const m=update.message; // Lấy phần tin nhắn trong bản cập nhật.
  if(!m||m.chat?.type!=='private'||String(m.chat.id)!==chat||String(m.from?.id)!==chat||m.from?.is_bot||typeof m.text!=='string')continue; // Chỉ nhận tin nhắn riêng dạng chữ từ đúng chủ tài khoản, không nhận bot.
  if(!Number.isFinite(m.date)||m.date*1000<s.serverStarted-1000||serverNow-m.date*1000>30000){traLoi('Lệnh đã cũ, vui lòng gửi lại khi demo đang chạy.');continue;} // Bỏ lệnh trước lúc khởi động hoặc cũ quá 30 giây theo đồng hồ Telegram.
  if(m.date*1000>serverNow+5000){traLoi('Thời gian bản tin Telegram chưa hợp lệ, vui lòng gửi lại lệnh.');continue;} // Bỏ bản tin có thời điểm nằm quá 5 giây trong tương lai.
  const text=m.text.trim().toLowerCase(); // Bỏ khoảng trắng đầu cuối và chuẩn hóa lệnh về chữ thường.
  if(text==='/status'){traLoi(taoNoiDungTrangThai());continue;} // Trả lời /status mà không phát lệnh điều khiển.
  const action=text==='/auto'?'AUTO':/^\/boost(?: 10)?$/.test(text)?'BOOST':text==='/boost 60'?'BOOST60':null; // Nhận /auto, /boost, /boost 10 hoặc /boost 60 thành hành động engine hỗ trợ.
  if(!action){traLoi('Lệnh hỗ trợ: /boost 10, /boost 60, /auto, /status');continue;} // Nhắc danh sách lệnh hỗ trợ khi cú pháp không hợp lệ.
  if(!duLieuConMoi()){traLoi('Chưa gửi lệnh vì ESP32 offline hoặc telemetry đã cũ.');continue;} // Chặn lệnh khi ESP32 offline hoặc telemetry quá hạn.
  if(s.pending.some(p=>!p.confirmed)||(action!=='AUTO'&&s.pending.length)){traLoi('Đang theo dõi lệnh trước. Chờ kết thúc hoặc gửi /auto để về tự động.');continue;} // Ngăn chồng lệnh đang chờ; vẫn cho AUTO hủy BOOST sau khi lệnh trước được xác nhận.
  const id=String(update.update_id),label=action==='AUTO'?'AUTO':action==='BOOST60'?'BOOST 60 giây':'BOOST 10 giây'; // Tạo mã yêu cầu từ update_id và nhãn tiếng Việt cho lệnh.
  s.pending.push({id,label,at:Date.now(),timeout:action==='BOOST60'?85000:35000,before:s.view.ds18b20_temperature}); // Lưu yêu cầu, thời hạn theo dõi và nhiệt DS18B20 trước khi thực thi.
  node.send({kind:'telegram',payload:action,telegramRequestId:id}); // Chuyển yêu cầu vào engine để gửi MQTT và đối chiếu ACK/telemetry thật.
  traLoi(`${label}: đã gửi qua MQTT, đang chờ ESP32.`); // Báo đã chuyển yêu cầu, chưa khẳng định ESP32 thực thi.
 } // Kết thúc khối xử lý hoặc lời gọi hàm.
}); // Kết thúc khối xử lý hoặc lời gọi hàm.
return null; // Không trả đầu ra đồng bộ; lệnh được phát qua node.send trong callback.
