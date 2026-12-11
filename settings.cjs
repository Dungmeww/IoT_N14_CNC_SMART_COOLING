const path = require('path'); // Nạp path để sử dụng path.
module.exports = { // Cập nhật exports bằng đối tượng dữ liệu.
  uiHost: '127.0.0.1', // Đặt trường địa chỉ lắng nghe Node-RED của đối tượng dữ liệu hoặc cấu hình.
  uiPort: Number(process.env.CNC_PORT || 1880), // Đặt trường cổng Node-RED của đối tượng dữ liệu hoặc cấu hình.
  flowFile: 'flows.json', // Đặt trường tên tệp lưu flow của đối tượng dữ liệu hoặc cấu hình.
  flowFilePretty: true, // Đặt trường cờ định dạng flow dễ đọc của đối tượng dữ liệu hoặc cấu hình.
  functionExternalModules: true, // Đặt trường quyền nạp mô-đun trong Function node của đối tượng dữ liệu hoặc cấu hình.
  // Only our isolated instance uses these settings.
  contextStorage: { default: 'durable', memory: {module:'memory'}, durable: {module:'localfilesystem', config:{flushInterval:5}} }, // Đặt trường cách lưu trạng thái Node-RED của đối tượng dữ liệu hoặc cấu hình.
  logging: {console:{level:'info',metrics:false,audit:false}}, // Đặt trường cấu hình ghi log của đối tượng dữ liệu hoặc cấu hình.
  editorTheme: {projects:{enabled:false}}, // Đặt trường cấu hình editor Node-RED của đối tượng dữ liệu hoặc cấu hình.
  exportGlobalContextKeys: false // Đặt trường cờ xuất khóa trạng thái toàn cục của đối tượng dữ liệu hoặc cấu hình.
}; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
