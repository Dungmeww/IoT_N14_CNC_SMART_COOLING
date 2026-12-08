const path=require('node:path');
module.exports={
  // Chỉ mở Node-RED trên loopback; flow lưu tại flows.json của userDir.
  uiHost:'127.0.0.1',flowFile:'flows.json',flowFilePretty:true,
  // nodesDir also scans loose JS/HTML pairs. Never point it at all dependencies:
  // tslib's helper HTML would become a bogus node and stall the editor loader.
  // Nạp Dashboard đúng thư mục module để tránh quét nhầm node.
  nodesDir:path.dirname(require.resolve('@flowfuse/node-red-dashboard/package.json')),
  // Cho Function node dùng các thư viện đã khai báo.
  functionExternalModules:true,
  // Lưu trạng thái xử lý trong bộ nhớ của phiên.
  contextStorage:{default:{module:'memory'}},
  // Ghi log thông tin, không bật metrics/audit chi tiết.
  logging:{console:{level:'info',metrics:false,audit:false}},
  editorTheme:{projects:{enabled:false}}
};
