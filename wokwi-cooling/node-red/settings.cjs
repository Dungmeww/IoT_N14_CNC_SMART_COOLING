const path=require('node:path'); // Nạp node:path để sử dụng path.
module.exports={ // Cập nhật exports bằng đối tượng dữ liệu.
  // Chỉ mở Node-RED trên loopback; flow lưu tại flows.json của userDir.
  uiHost:'127.0.0.1',flowFile:'flows.json',flowFilePretty:true, // Đặt trường địa chỉ lắng nghe Node-RED của đối tượng dữ liệu hoặc cấu hình.
  // nodesDir also scans loose JS/HTML pairs. Never point it at all dependencies:
  // tslib's helper HTML would become a bogus node and stall the editor loader.
  // Nạp Dashboard đúng thư mục module để tránh quét nhầm node.
  nodesDir:path.dirname(require.resolve('@flowfuse/node-red-dashboard/package.json')), // Đặt trường nodesDir của đối tượng dữ liệu hoặc cấu hình.
  // Cho Function node dùng các thư viện đã khai báo.
  functionExternalModules:true, // Đặt trường quyền nạp mô-đun trong Function node của đối tượng dữ liệu hoặc cấu hình.
  // Lưu trạng thái xử lý trong bộ nhớ của phiên.
  contextStorage:{default:{module:'memory'}}, // Đặt trường cách lưu trạng thái Node-RED của đối tượng dữ liệu hoặc cấu hình.
  // Ghi log thông tin, không bật metrics/audit chi tiết.
  logging:{console:{level:'info',metrics:false,audit:false}}, // Đặt trường cấu hình ghi log của đối tượng dữ liệu hoặc cấu hình.
  editorTheme:{projects:{enabled:false}} // Đặt trường cấu hình editor Node-RED của đối tượng dữ liệu hoặc cấu hình.
}; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
