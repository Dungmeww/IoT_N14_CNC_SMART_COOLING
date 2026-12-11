const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto'); // Nạp node:fs để sử dụng fs; Nạp node:assert/strict để sử dụng assert; Nạp node:crypto để sử dụng crypto.
function probePlan(flows,cfg){ // Hàm probePlan: xử lý probePlan trong mô-đun hiện tại.
 const broker=flows.find(n=>n.type==='mqtt-broker'&&n.broker===cfg.broker&&Number(n.port)===cfg.brokerPort); // Khai báo broker MQTT để lưu kết quả flows.find.
 assert.ok(broker&&flows.some(n=>n.type==='mqtt in'&&n.topic===cfg.topicRoot+'/telemetry'&&n.broker===broker.id),'Expected project broker/telemetry flow'); // Yêu cầu broker MQTT và kết quả flows.some.
 const id=()=>crypto.randomBytes(8).toString('hex'),tab=id(),out=id(),disconnect=id(),connect=id(); // Khai báo mã nhận diện để lưu hàm xử lý; Khai báo tab để lưu kết quả id; Khai báo kết quả đầu ra để lưu kết quả id; Khai báo disconnect để lưu kết quả id; Khai báo connect để lưu kết quả id.
 const added=[{id:tab,type:'tab',label:'Temporary CNC acceptance probe',disabled:false,info:'Removed after test; no telemetry publishing'}, // Khai báo added để lưu danh sách 3 mục.
  {id:out,type:'mqtt out',z:tab,name:'Connection actions only',topic:'',qos:'',retain:'false',broker:broker.id,x:400,y:100,wires:[]}, // Tạo cấu trúc dữ liệu hoặc cấu hình cho bước xử lý.
  ...[[disconnect,'disconnect'],[connect,'connect']].map(([nodeId,action])=>({id:nodeId,type:'inject',z:tab,name:action,props:[{p:'action',v:action,vt:'str'}],repeat:'',crontab:'',once:false,onceDelay:0.1,topic:'',x:100,y:100,wires:[[out]]}))]; // Truyền các phần tử của kết quả .map vào danh sách tham số.
 return {flows:[...flows,...added],added,disconnect,connect}; // Trả về đối tượng dữ liệu cho nơi gọi.
} // Kết thúc hàm probePlan.
function removeProbe(current,plan,original){ // Hàm removeProbe: xử lý removeProbe trong mô-đun hiện tại.
 const ids=new Set(plan.added.map(n=>n.id)); // Khai báo ids để lưu kết quả Set.
 for(const n of plan.added)assert.deepEqual(current.find(x=>x.id===n.id),n,'Probe changed externally; refusing to overwrite it'); // Duyệt từng mục trong added để xử lý độc lập.
 const restored=current.filter(n=>!ids.has(n.id));assert.deepEqual(restored,original,'Concurrent flow edit; refusing to overwrite another change');return restored; // Khai báo restored để lưu kết quả current.filter.
} // Kết thúc hàm removeProbe.
async function nodeRedProbe({cfg,runtimeFile},test){ // Hàm nodeRedProbe: xử lý nodeRedProbe trong mô-đun hiện tại.
 const base='http://127.0.0.1:'+cfg.nodeRedPort,bytes=fs.readFileSync(runtimeFile); // Khai báo base để lưu chuỗi "http://127.0.0.1:" cộng nodeRedPort; Khai báo dữ liệu byte để lưu kết quả fs.readFileSync.
 const request=async(url,method='GET',body)=>{ // Hàm request: tạo metadata yêu cầu gắn với mã build và thư mục riêng.
  const response=await fetch(base+url,{method,headers:{'Node-RED-API-Version':'v2','Node-RED-Deployment-Type':'nodes','Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(15000)}); // Khai báo phản hồi để lưu kết quả fetch.
  if(!response.ok)throw Error('Node-RED '+method+' '+url+': HTTP '+response.status); // Chỉ xử lý nhánh này khi không có hoặc không đúng ok.
  return url==='/flows'?response.json():null; // Trả về giá trị tùy điều kiện cho nơi gọi.
 }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 const original=await request('/flows');assert.ok(original.rev&&Array.isArray(original.flows),'Versioned Node-RED flow API required'); // Khai báo original để lưu kết quả request.
 const plan=probePlan(original.flows,cfg);await request('/flows','POST',{rev:original.rev,flows:plan.flows}); // Khai báo kế hoạch biên dịch để lưu kết quả probePlan.
 const connect=()=>request('/inject/'+plan.connect,'POST',{}),disconnect=()=>request('/inject/'+plan.disconnect,'POST',{}); // Khai báo connect để lưu hàm xử lý; Khai báo disconnect để lưu hàm xử lý.
 try{return await test({connect,disconnect});} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
 finally{ // Hoàn tất các tham số của bước xử lý hiện tại.
  try{await connect();}finally{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
   const current=await request('/flows');const restored=removeProbe(current.flows,plan,original.flows); // Khai báo current để lưu kết quả request.
   await request('/flows','POST',{rev:current.rev,flows:restored}); // Chờ hoàn tất: Gọi request để tiếp tục bước xử lý.
   const verified=await request('/flows');assert.deepEqual(verified.flows,original.flows,'Failed to restore original runtime flow'); // Khai báo cờ đã xác minh để lưu kết quả request.
   // Canonical source bytes restored only after runtime identity is verified.
   fs.writeFileSync(runtimeFile,bytes); // Ghi dữ liệu vào tệp đã chọn.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} // Kết thúc hàm nodeRedProbe.
module.exports={probePlan,removeProbe,nodeRedProbe}; // Cập nhật exports bằng đối tượng dữ liệu.
