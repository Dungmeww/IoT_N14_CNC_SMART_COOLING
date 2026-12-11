// Bridge echoes use two sample frames (write/readback). Wokwi simulation time
// can run slower than wall time. Do not confuse the telemetry stale threshold
// with the duration of that pipeline. The actual bridge deadline stays 4s.
function readbackBudget(frames,boot){ // Hàm readbackBudget: xử lý readbackBudget trong mô-đun hiện tại.
 const same=frames.filter(d=>d.boot_id===boot).slice(-9),periods=[]; // Khai báo same để lưu kết quả .slice; Khai báo periods để lưu danh sách 0 mục.
 for(let i=1;i<same.length;i++){const gap=same[i].seq-same[i-1].seq,dt=same[i].received_at-same[i-1].received_at;if(gap>0&&dt>0)periods.push(dt/gap);} // Lặp các bước xử lý trong giới hạn bộ đếm hoặc điều kiện đã đặt.
 periods.sort((a,b)=>a-b);const period=periods.length?periods[Math.floor(periods.length/2)]:1000; // Gọi periods.sort để tiếp tục bước xử lý.
 return 4000+2*period; // Trả về 4000 cộng 2 nhân period cho nơi gọi.
} // Kết thúc hàm readbackBudget.
function hasRecentReadback(events,boot,now,budget){ // Hàm hasRecentReadback: xử lý hasRecentReadback trong mô-đun hiện tại.
 const echo=events.filter(e=>e.type==='readback'&&e.boot===boot).at(-1);const age=echo?now-Date.parse(echo.at):Infinity; // Khai báo echo để lưu kết quả .at.
 return age>=0&&age<budget; // Trả về age ít nhất bằng 0 và age nhỏ hơn budget cho nơi gọi.
} // Kết thúc hàm hasRecentReadback.
module.exports={readbackBudget,hasRecentReadback}; // Cập nhật exports bằng đối tượng dữ liệu.
