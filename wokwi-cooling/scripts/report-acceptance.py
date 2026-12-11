"""Build acceptance artifacts from saved REAL runner results; never publishes data.""" # Hoàn thiện dữ liệu hoặc tham số của bước tổng hợp báo cáo.
from pathlib import Path # Nạp thư viện đọc tệp, xử lý dữ liệu và tổng hợp báo cáo nghiệm thu.
from datetime import datetime, timezone # Nạp thư viện đọc tệp, xử lý dữ liệu và tổng hợp báo cáo nghiệm thu.
from statistics import median # Nạp thư viện đọc tệp, xử lý dữ liệu và tổng hợp báo cáo nghiệm thu.
import json, csv, hashlib # Nạp thư viện đọc tệp, xử lý dữ liệu và tổng hợp báo cáo nghiệm thu.

ROOT = Path(__file__).resolve().parents[2] # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
EVIDENCE = ROOT / 'wokwi-cooling/evidence' # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
BRIDGE = 'scripts/ds18b20-boost.cjs' # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest() # Hàm sha: tính SHA-256 của tệp bằng chứng.
def ms(s): return datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp()*1000 # Hàm ms: đổi thời điểm ISO sang mili giây.
def load(p): return json.loads(p.read_text(encoding='utf-8-sig')) # Hàm load: đọc dữ liệu JSON UTF-8 từ tệp.
def lines(p): # Hàm lines: đọc các bản ghi JSON hợp lệ trong tệp log.
    if not p.exists(): return [] # Chỉ xử lý nhánh khi dữ liệu đạt điều kiện kiểm tra đã đặt.
    result=[] # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
    for s in p.read_text(encoding='utf-8-sig').splitlines(): # Duyệt từng mục bằng chứng hoặc số đo để tổng hợp độc lập.
        try: result.append(json.loads(s)) # Đọc hoặc giải mã dữ liệu có bắt lỗi để giữ các bản ghi hợp lệ.
        except (ValueError, TypeError): pass # Bỏ bản ghi sai định dạng mà không sửa dữ liệu gốc.
    return result # Trả kết quả đã xử lý về hàm gọi.

now = datetime.now(timezone.utc) # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
current_sha = sha(ROOT/'wokwi-cooling'/BRIDGE) # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
events = lines(ROOT/'wokwi-cooling/logs/bridge.jsonl') # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
runs=[]; chosen={}; historical=[] # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
for folder in sorted(EVIDENCE.glob('acceptance-live-*')): # Duyệt từng mục bằng chứng hoặc số đo để tổng hợp độc lập.
    try: run=load(folder/'results.json') # Đọc hoặc giải mã dữ liệu có bắt lỗi để giữ các bản ghi hợp lệ.
    except (OSError, ValueError): continue # Bỏ bản ghi sai định dạng mà không sửa dữ liệu gốc.
    packets=lines(folder/'mqtt.jsonl') # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
    assessments=[] # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
    for raw in run.get('checks',[]): # Duyệt từng mục bằng chứng hoặc số đo để tổng hợp độc lập.
        c=dict(raw) # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
        if 'Please use browser.newContext' in raw.get('error',''): c['classification']='TEST_HARNESS_CONTEXT' # Chỉ xử lý nhánh khi dữ liệu đạt điều kiện kiểm tra đã đặt.
        if raw.get('error')=='MODEL requires fresh actual DS readback throughout stability': c['classification']='FIXED_TEST_BUDGET_DEFECT_REQUIRES_RERUN' # Chỉ xử lý nhánh khi dữ liệu đạt điều kiện kiểm tra đã đặt.
        c['evidence']=str((folder/'results.json').relative_to(ROOT)); c['bridge_sha256']=run.get('source_hashes',{}).get(BRIDGE) # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
        if raw['status']=='PASS' and raw['id']=='bridge_reconnect': # Chỉ xử lý nhánh khi dữ liệu đạt điều kiện kiểm tra đã đặt.
            d=raw.get('detail') or {} # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
            if d.get('sensor_before',0)>=40 and d.get('sensor_after',999)>=d['sensor_before']-0.25: # Chỉ xử lý nhánh khi dữ liệu đạt điều kiện kiểm tra đã đặt.
                c.update(status='FAIL',assessment='PWM/ACK recovery passed, but actual DS failed to cool from an appropriate baseline. Raw runner PASS was too broad.') # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
        if raw['status']=='PASS' and raw['id']=='stability10min': # Chỉ xử lý nhánh khi dữ liệu đạt điều kiện kiểm tra đã đặt.
            end=ms(raw['at']); start=end-raw['elapsed_ms'] # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
            echo=[e for e in events if e.get('type')=='readback' and start<=ms(e['at'])<=end] # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
            telemetry=[e['payload'] for e in packets if not e['retain'] and e['topic'].endswith('/telemetry') and start<=e['at']<=end and e['payload'].get('sensor_drive')=='MODEL' and e['payload'].get('sensor_ok')] # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
            c['assessment_metrics']={'actual_readbacks':len(echo),'model_frames':len(telemetry)} # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
            if telemetry: # Chỉ xử lý nhánh khi dữ liệu đạt điều kiện kiểm tra đã đặt.
                c['assessment_metrics'].update(sensor_min=min(d['ds18b20_temperature'] for d in telemetry),sensor_max=max(d['ds18b20_temperature'] for d in telemetry),max_sensor_model_gap=max(abs(d['ds18b20_temperature']-d['chip_temperature']) for d in telemetry)) # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
            if not echo and telemetry: c.update(status='FAIL',assessment='No actual DS readback during the claimed stability window. Raw PASS is rejected.') # Chỉ xử lý nhánh khi dữ liệu đạt điều kiện kiểm tra đã đặt.
        if raw['status']=='PASS' and raw['id']=='final_demo': # Chỉ xử lý nhánh khi dữ liệu đạt điều kiện kiểm tra đã đặt.
            boot=(raw.get('detail') or {}).get('boot_id'); end=ms(raw['at']) # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
            echoes=[e for e in events if e.get('type')=='readback' and e.get('boot')==boot and ms(e['at'])<=end][-9:] # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
            periods=[(ms(b['at'])-ms(a['at']))/(b['seq']-a['seq']) for a,b in zip(echoes,echoes[1:]) if b['seq']>a['seq']] # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
            budget=4000+2*(median(periods) if periods else 1000) # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
            if not echoes or end-ms(echoes[-1]['at'])>=budget: # Chỉ xử lý nhánh khi dữ liệu đạt điều kiện kiểm tra đã đặt.
                c.update(status='FAIL',assessment='No recent same-boot DS readback. Raw final-demo PASS is rejected.') # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
        assessments.append(c) # Thêm mục đã đối chiếu vào danh sách kết quả hoặc bằng chứng.
        if raw['status']!='NOT RUN' and c['bridge_sha256']==current_sha: chosen[c['id']]=c # Chỉ xử lý nhánh khi dữ liệu đạt điều kiện kiểm tra đã đặt.
        if c['status']=='FAIL': historical.append(c) # Chỉ xử lý nhánh khi dữ liệu đạt điều kiện kiểm tra đã đặt.
    summary={'directory':str(folder.relative_to(ROOT)),'started':run['started'],'finished':run.get('finished'),'initial_boot':run.get('initial_boot'),'current_boot':run.get('current_boot'),'source_hashes':run.get('source_hashes'), 'checks':assessments,'console':run.get('console',[]),'console_total':run.get('console_total',len(run.get('console',[])))} # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
    runs.append(summary) # Thêm mục đã đối chiếu vào danh sách kết quả hoặc bằng chứng.
    (folder/'assessment.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n',encoding='utf-8') # Ghi báo cáo tổng hợp ra tệp, giữ nguyên bằng chứng đầu vào.

labels={'fresh_session':'Phiên/Serial/MQTT/Dashboard đúng thiết bị','bridge_5_cycles':'5 chu kỳ MANUAL → MODEL','boost10':'BOOST10 hậu sửa','boost60':'BOOST60 hậu sửa','boost_repeated':'BOOST liên tiếp','refresh_boost':'BOOST sau refresh','heavy_overheat':'HEAVY225 + OVERHEAT + kích hoạt buzzer','manual_hysteresis':'MANUAL62/58/57 + bảo vệ AUTO/BOOST','sensor_fault':'Ngắt DS + SENSOR_FAULT/PWM255 + phục hồi','bridge_reconnect':'Dừng/nối bridge + nhiệt DS giảm thật','esp_mqtt_reconnect':'ESP MQTT offline/reconnect, không BOOST tự phát','node_red_mqtt_disconnect':'Ngắt riêng Node-RED MQTT, phục hồi flow gốc','stale_resume':'Pause → stale → Resume','stability10min':'Ổn định10phút với readback thực','final_demo':'Demo MODEL/NORMAL/AUTO + readback mới'} # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
matrix=[] # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
for key,label in labels.items(): # Duyệt từng mục bằng chứng hoặc số đo để tổng hợp độc lập.
    c=chosen.get(key) # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
    matrix.append({'id':key,'label':label,'status':c['status'] if c else 'BLOCKED','layer':'RUNTIME_E2E','mandatory':True,'evidence':c.get('evidence') if c else None,'detail':c.get('assessment') or c.get('error') or c.get('reason') or c.get('detail') if c else 'Chưa có kết quả trên bridge source mới nhất','bridge_sha256':current_sha}) # Thêm mục đã đối chiếu vào danh sách kết quả hoặc bằng chứng.
stops=lines(EVIDENCE/'launcher-stop-checks.jsonl') # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
verified={s['opened_at']:s for s in stops if s.get('result')=='PASS' and s.get('signal',{}).get('signal')=='SIGINT' and s.get('port_free') and s.get('owners_dead') and s.get('locks_absent')} # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
matrix.append({'id':'launcher3cycles','label':'3 Ctrl+C/start: SIGINT, PID, lock và port1882','status':'PASS' if len(verified)>=3 else 'BLOCKED','mandatory':True,'layer':'ACTUAL_HOST_PROBES','detail':f'{len(verified)}/3 phiên đã có bằng chứng dừng riêng biệt','evidence':'wokwi-cooling/evidence/launcher-stop-checks.jsonl'}) # Thêm mục đã đối chiếu vào danh sách kết quả hoặc bằng chứng.
console=[x for run in runs if run.get('source_hashes',{}).get(BRIDGE)==current_sha for x in run['console']] # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
unimplemented=sum(x.get('count',1) for x in console if 'UNIMPLEMENTED' in x.get('message','')) # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
matrix.append({'id':'simulator_console','label':'Console Wokwi: chẩn đoán lỗi mô phỏng','status':'BLOCKED' if unimplemented else ('PASS' if runs else 'NOT RUN'),'mandatory':True,'layer':'RUNTIME_DIAGNOSTICS','detail':f'{unimplemented} thông báo UNIMPLEMENTED đã ghi nhận; chưa ánh xạ PC/opcode tới ELF, chưa xác minh là vô hại. Không sửa firmware theo phỏng đoán.' if unimplemented else 'Xem console-summary.jsonl và kết quả từng run.'}) # Thêm mục đã đối chiếu vào danh sách kết quả hoặc bằng chứng.
demo_observation=None # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
try: # Đọc hoặc giải mã dữ liệu có bắt lỗi để giữ các bản ghi hợp lệ.
    snapshot=load(ROOT/'wokwi-cooling/runtime/last-telemetry.json'); bridge_state=load(ROOT/'wokwi-cooling/runtime/bridge-state.json'); opened=load(EVIDENCE/'last-open-files.json') # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
    d=snapshot['payload']; boot=d['boot_id']; echoes=[e for e in events if e.get('type')=='readback' and e.get('boot')==boot][-9:] # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
    periods=[(ms(b['at'])-ms(a['at']))/(b['seq']-a['seq']) for a,b in zip(echoes,echoes[1:]) if b['seq']>a['seq']] # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
    budget=4000+2*(median(periods) if periods else 1000); wall=now.timestamp()*1000 # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
    history=lines(ROOT/'wokwi-cooling/logs/history.jsonl'); connection=next((e for e in reversed(history) if e.get('kind')=='connection'),{}) # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
    if len(verified)>=3 and snapshot.get('retain') is False and 0<=wall-snapshot['received_at']<5000 and 0<=wall-bridge_state['at']<2500 and bridge_state.get('boot')==boot and bridge_state.get('mode')=='MODEL' and not bridge_state.get('fault') and echoes and 0<=wall-ms(echoes[-1]['at'])<budget and d.get('device_id')=='n14-cnc-01' and d.get('source')=='WOKWI' and d.get('sensor_ok') and d.get('ds18b20_ok') and d.get('temperature')==d.get('ds18b20_temperature') and d.get('sensor_drive')=='MODEL' and d.get('cnc_load')=='NORMAL_LOAD' and d.get('heat_watts')==50 and d.get('state')=='AUTO' and d.get('boost_remaining_ms')==0 and d.get('temperature',999)<=57 and connection.get('detail')=='ONLINE' and ms(connection['time'])>=ms(opened['at']): # Chỉ xử lý nhánh khi dữ liệu đạt điều kiện kiểm tra đã đặt.
        demo_observation={'at':snapshot['received_at'],'payload':d,'bridge':bridge_state,'last_readback':echoes[-1],'readback_budget_ms':budget,'connection':connection} # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
        c=next(c for c in matrix if c['id']=='final_demo');c.update(status='PASS',layer='ACTUAL_CURRENT_MQTT_AND_BRIDGE_AFTER_CLI_CYCLES',detail=demo_observation,evidence='wokwi-cooling/runtime/last-telemetry.json') # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
except (OSError,ValueError,KeyError,TypeError): pass # Bỏ bản ghi sai định dạng mà không sửa dữ liệu gốc.
ready=all(c['status']=='PASS' for c in matrix) # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
csv_path=ROOT/'THERMAL_TEST.csv'; raw=csv_path.read_bytes(); rows=list(csv.DictReader(raw.decode('utf-8-sig').splitlines())) # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
baseline=ROOT/'backups/acceptance-reports-20261127-151211/THERMAL_TEST.csv' # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
assert raw.startswith(baseline.read_bytes()), 'Original113 CSV samples must remain byte-for-byte intact' # Hoàn thiện dữ liệu hoặc tham số của bước tổng hợp báo cáo.
result={'generated_at':now.isoformat(),'decision':'READY FOR DEMO' if ready else 'NOT READY FOR DEMO','ready_for_demo':ready,'project':str(ROOT),'current_bridge_sha256':current_sha,'current_demo_observation':demo_observation,'checks':matrix,'runs':runs,'historical_failures':historical,'launcher_stop_evidence':list(verified.values()),'csv':{'path':'THERMAL_TEST.csv','rows':len(rows),'sha256':sha(csv_path),'baseline_rows':113,'baseline_sha256':sha(baseline),'original_prefix_preserved':True},'local_tests':{'unique_tests_passing_across_turns':51,'latest_bridge_group':12,'note':'Unit/flow harness/syntax evidence is separate from runtime; see evidence/acceptance-20261127/*.tap'},'limits':['Không xác minh âm thanh nghe được; Serial/GPIO tone activation có bằng chứng riêng.','Không giả lập nhiệt ngoài range -55..125 của UI; invalid numeric injection NOT RUN.','Native Computer Use vẫn mất kết nối; executor localhost EACCES. Tests chạy bằng Playwright/CLI do launcher sở hữu.']} # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
(ROOT/'TEST_RESULTS.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf-8') # Ghi báo cáo tổng hợp ra tệp, giữ nguyên bằng chứng đầu vào.
text=f'''# CNC Smart Cooling — nghiệm thu runtime\n\n**{result['decision']}** · cập nhật {now.astimezone().isoformat()}.\n\nCác kết quả dưới đây chỉ lấy từ run đúng SHA256 bridge mới nhất. PASS của runner cũ được rà soát lại bằng MQTT/readback; không sửa hoặc xóa log gốc.\n\n| Bài | Kết quả | Bằng chứng / ghi chú |\n|---|---|---|\n''' # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
for c in matrix: # Duyệt từng mục bằng chứng hoặc số đo để tổng hợp độc lập.
    detail=c.get('detail') # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
    if isinstance(detail,(dict,list)): detail=json.dumps(detail,ensure_ascii=False) # Chỉ xử lý nhánh khi dữ liệu đạt điều kiện kiểm tra đã đặt.
    text+=f"| {c['label']} | **{c['status']}** | {detail or c.get('evidence') or 'Xem TEST_RESULTS.json'} |\n" # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
text+='''\n## Nguồn bằng chứng\n\n[TEST_RESULTS.json](TEST_RESULTS.json) chứa đường dẫn từng run, hash phiên bản, đánh giá lại và lỗi lịch sử. Trong mỗi thư mục run: results.json là log gốc, assessment.json là kết luận rà soát, mqtt.jsonl là MQTT thật có nhãn retain, ảnh PNG và Serial TXT theo từng bước. Không coi retained là realtime; CSV chỉ append mẫu khớp boot Serial đã xác minh và khử trùng boot+seq.\n\n''' # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
for run in runs: # Duyệt từng mục bằng chứng hoặc số đo để tổng hợp độc lập.
    text+=f"- `{run['directory']}`: boot `{run['initial_boot']}`, kết thúc `{run.get('finished') or 'ĐANG CHẠY'}`.\n" # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
    plot=ROOT/run['directory']/'LIVE_THERMAL_PWM.png' # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
    if plot.exists():text+=f"  [Biểu đồ sensor/model/PWM]({plot.relative_to(ROOT).as_posix()}) — không nối giữa các boot.\n" # Chỉ xử lý nhánh khi dữ liệu đạt điều kiện kiểm tra đã đặt.
text+=f'''\n## Dữ liệu và giới hạn\n\nTHERMAL_TEST.csv hiện có {len(rows)} mẫu;113 mẫu gốc được bảo toàn nguyên byte. BOOST cũ45.25→44.00°C/10s và45.25→36.50°C/60s vẫn giữ, nhưng không dùng thay hồi quy source mới. Các đồ thị lịch sử khóa bootb9709a93; đồ thị mới dùng thời gian nhận MQTT thật và tách series theo boot.\n\nMODEL duy nhất nằm trên ESP32; bridge chỉ cập nhật public DS range, ESP32 đọc lại DallasTemperature rồi phát telemetry. DS có lượng tử hóa và trễ transport; sai lệch với model hiện tại có thể lớn trong chuyển tải nhanh. Không thay sensor bằng model và không đổi hệ số. NORMAL50W ởPWM255 có cân bằng lý thuyết36.49°C; HEAVY225W≈76.72°C, nên full fan vẫn có thể nóng lên. OVERHEAT rawDS>=60°C, thoát<=57°C, SENSOR_FAULT timeout2500ms/PWM255.\n\n51 ca khác nhau đã PASS cục bộ qua các lượt; lớp unit/flow/syntax không thay runtime. Chưa đo âm thanh trực tiếp; không có API invalid-sensor được xác minh. Console UNIMPLEMENTED vẫn là vấn đề chưa đóng nếu xuất hiện. Không kết luận READY khi còn hàng bắt buộc chưa PASS.\n\n## Chạy và bàn giao\n\n```powershell\nSet-Location C:\\IoT-CNC\nnpm.cmd run cooling\n```\n\nDashboard: http://127.0.0.1:1882/dashboard/cnc · Wokwi: https://wokwi.com/projects/479060655043772417. Ctrl+C dừng đúng terminal. Không Save Cloud. [Hướng dẫn/checklist](DEMO_GUIDE.md), [bản sửa và nguyên nhân](BUG_FIX_REPORT.md).\n''' # Tính và lưu dữ liệu phục vụ bảng nghiệm thu hoặc báo cáo.
(ROOT/'FINAL_ACCEPTANCE_REPORT.md').write_text(text,encoding='utf-8') # Ghi báo cáo tổng hợp ra tệp, giữ nguyên bằng chứng đầu vào.
print(json.dumps({'decision':result['decision'],'csv_rows':len(rows),'checks':{s:sum(c['status']==s for c in matrix) for s in ['PASS','FAIL','BLOCKED','NOT RUN']},'runs':len(runs)},ensure_ascii=False)) # Xuất thống kê quyết định nghiệm thu và số lượng kết quả.
