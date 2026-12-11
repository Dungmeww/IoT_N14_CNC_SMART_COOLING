@rem Tắt việc in lệnh để cửa sổ chỉ hiện thông báo của chương trình.
@echo off
rem An lenh khi chay de cua so chi hien thong bao cua chuong trinh.
rem Chuyển sang thư mục chứa tệp lệnh này, kể cả khi ở ổ đĩa khác.
cd /d "%~dp0"
rem Gọi lệnh cooling được khai báo trong package.json và chờ lệnh kết thúc.
call npm.cmd run cooling
rem Giữ cửa sổ để người dùng đọc thông báo sau khi chương trình dừng.
pause
