'use strict'; // Bật chế độ JavaScript nghiêm ngặt để phát hiện lỗi sớm.
const {test}=require('node:test'),assert=require('node:assert/strict'); // Nạp node:test để sử dụng test; Nạp node:assert/strict để sử dụng assert.
const {boChuThichCuoiDong,themChuThichTiengViet}=require('../scripts/chu-thich-firmware.cjs'); // Nạp ../scripts/chu-thich-firmware.cjs để sử dụng boChuThichCuoiDong, themChuThichTiengViet.

test('chú thích không cắt URL, ký tự gạch chéo hoặc dấu nháy thoát trong chuỗi C++',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const ma='const char* url="mqtt://host/a\\\"//b"; // Giữ nguyên URL.\nchar dau=\'/\'; // Ký tự gạch chéo.\n// Chú thích riêng.\n'; // Khai báo ma để lưu chuỗi "const char* url=\"mqtt://host/a\\\"//b".
 assert.equal(boChuThichCuoiDong(ma),'const char* url="mqtt://host/a\\\"//b";\nchar dau=\'/\';\n// Chú thích riêng.\n'); // Xác nhận kết quả boChuThichCuoiDong bằng chuỗi "const char* url=\"mqtt://host/a\\\"//b".
 assert.equal(themChuThichTiengViet(boChuThichCuoiDong(ma),[ma]),ma); // Xác nhận kết quả themChuThichTiengViet bằng ma.
}); // Kết thúc bài kiểm thử.

test('bộ sinh giữ lời giải thích nguồn và từ chối dòng mới chưa có chú thích',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const ma='  int muc=42; // Lưu mức được chọn.\n'; // Khai báo ma để lưu chuỗi " int muc=42; // Lưu mức được chọn.".
 assert.equal(themChuThichTiengViet(boChuThichCuoiDong(ma),[ma]),ma); // Xác nhận kết quả themChuThichTiengViet bằng ma.
 assert.throws(()=>themChuThichTiengViet('int chuaGiaiThich=1;'),/Thiếu chú thích tiếng Việt/); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
}); // Kết thúc bài kiểm thử.
