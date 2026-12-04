# Mô hình nhiệt của chip CNC

## Mục đích và cách đọc giao diện

Thermal twin cung cấp diễn biến nhiệt liên tục để trình diễn tải máy và quạt mà không giả lập một phép đo DS18B20. `SENSOR` điều khiển quạt bằng cảm biến Wokwi; `THERMAL_SIM` dùng `chip_temperature` của mô hình làm đầu vào cho bộ điều khiển hiện có. Trong cả hai chế độ, trường DS18B20 và trạng thái cảm biến luôn là dữ liệu riêng.

Trên MQTT/UI:

- `temperature` và `filtered`: đầu vào đang được bộ điều khiển sử dụng.
- `control_source`: `SENSOR` hoặc `THERMAL_SIM`.
- `temperature_source`: `DS18B20_WOKWI` hoặc `THERMAL_MODEL`, xác nhận nguồn của đầu vào.
- `ds18b20_temperature`, `ds18b20_ok`: số đọc và tình trạng cảm biến vật lý trong mô phỏng.
- `chip_temperature`: nhiệt độ trạng thái của mô hình; `ambient_temperature`: nhiệt môi trường.
- `heat_watts`, `cnc_load`: công suất nhiệt đầu vào và nhãn tải.
- `chip_overheat`: cảnh báo nhiệt của mô hình, tách biệt với `overheat` của bộ điều khiển.

## Phương trình

Mô hình bậc nhất dùng:

`C · dT/dt = Q − (k₀ + kfan · PWMraw/255) · (T − Ta)`

Với `k = k₀ + kfan · PWMraw/255`, tích phân chính xác trong một bước `dt` là:

`Tnext = Ta + Q/k + (Tcurrent − Ta − Q/k) · exp(−k · dt/C)`

Mã nằm trong `wokwi-cooling/firmware/thermal-model.h`. Dùng thời gian thực đã trôi qua giữa các vòng lặp và PWM thực tế đã áp dụng ở bước đó; do đó thay PWM/tải tạo độ dốc mới thay vì làm nhiệt độ nhảy tức thì.

| Tham số | Giá trị | Ý nghĩa |
|---|---:|---|
| `C` | 45 J/°C | Nhiệt dung tương đương giả định |
| `k₀` | 0.35 W/°C | Hệ số tản nhiệt thụ động |
| `kfan` | 4.0 W/°C | Phần tăng tản nhiệt khi PWM đầy |
| `Ta` | 25°C | Nhiệt môi trường |
| Nhiệt ban đầu | 45°C | Điều kiện khởi tạo |
| `IDLE` | 5 W | Tải minh họa thấp |
| `NORMAL_LOAD` | 50 W | Tải minh họa thường |
| `HEAVY_LOAD` | 225 W | Tải minh họa nặng |
| `CUSTOM` | 0–500 W | Công suất do lệnh `/cmd/heat` đặt |

Đây là tham số minh họa, không phải đặc tính được đo/hiệu chuẩn từ CNC hay quạt thật. Ở 225 W, mô hình có thể tiếp tục nóng ngay cả khi PWM 100%; BOOST không đảm bảo hạ nhiệt nếu công suất sinh nhiệt lớn hơn khả năng tản.

## Controller và an toàn

Bộ điều khiển CNC đã có được giữ nguyên. AUTO nội suy PWM theo vùng 40/50/60°C; OVERHEAT bật ở 60°C và chỉ hồi phục khi ≤57°C. SENSOR_FAULT áp dụng khi số cảm biến ngoài dải -55…125°C hoặc mẫu cũ quá 2500 ms; PWM an toàn là 255. BOOST vẫn theo đồng hồ ESP32, mặc định dashboard là 10 giây, firmware cho phép 1–120 giây.

Khi đổi nguồn, firmware xóa cửa sổ lọc ba mẫu để không trộn số đo từ hai nguồn. Chốt OVERHEAT và timer BOOST được bảo toàn; PWM dùng mức an toàn cho đến mẫu hợp lệ mới. Lỗi DS18B20 được thể hiện riêng ngay cả khi mô hình đang làm đầu vào điều khiển. `chip_overheat` chỉ cảnh báo nhiệt twin, không thay thế hoặc tự kích hoạt OVERHEAT bảo vệ hiện hữu.

## Giới hạn sử dụng

Mô hình phục vụ học tập, minh họa động lực nhiệt và tích hợp MQTT/UI. Không dùng số liệu để chọn quạt, đặt ngưỡng vận hành hoặc điều khiển máy CNC thật. Việc mô phỏng trong firmware mới cần được xác nhận lại trên Wokwi trước khi báo cáo như kết quả live.
