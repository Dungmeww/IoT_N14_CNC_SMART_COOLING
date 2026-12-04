"""Build acceptance artifacts from saved REAL runner results; never publishes data."""
from pathlib import Path
from datetime import datetime, timezone
from statistics import median
import json, csv, hashlib

ROOT = Path(__file__).resolve().parents[2]
EVIDENCE = ROOT / 'wokwi-cooling/evidence'
BRIDGE = 'scripts/ds18b20-boost.cjs'
def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def ms(s): return datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp()*1000
def load(p): return json.loads(p.read_text(encoding='utf-8-sig'))
def lines(p):
    if not p.exists(): return []
    result=[]
    for s in p.read_text(encoding='utf-8-sig').splitlines():
        try: result.append(json.loads(s))
        except (ValueError, TypeError): pass
    return result

now = datetime.now(timezone.utc)
current_sha = sha(ROOT/'wokwi-cooling'/BRIDGE)
events = lines(ROOT/'wokwi-cooling/logs/bridge.jsonl')
runs=[]; chosen={}; historical=[]
for folder in sorted(EVIDENCE.glob('acceptance-live-*')):
    try: run=load(folder/'results.json')
    except (OSError, ValueError): continue
    packets=lines(folder/'mqtt.jsonl')
    assessments=[]
    for raw in run.get('checks',[]):
        c=dict(raw)
        if 'Please use browser.newContext' in raw.get('error',''): c['classification']='TEST_HARNESS_CONTEXT'
        if raw.get('error')=='MODEL requires fresh actual DS readback throughout stability': c['classification']='FIXED_TEST_BUDGET_DEFECT_REQUIRES_RERUN'
        c['evidence']=str((folder/'results.json').relative_to(ROOT)); c['bridge_sha256']=run.get('source_hashes',{}).get(BRIDGE)
        if raw['status']=='PASS' and raw['id']=='bridge_reconnect':
            d=raw.get('detail') or {}
            if d.get('sensor_before',0)>=40 and d.get('sensor_after',999)>=d['sensor_before']-0.25:
                c.update(status='FAIL',assessment='PWM/ACK recovery passed, but actual DS failed to cool from an appropriate baseline. Raw runner PASS was too broad.')
        if raw['status']=='PASS' and raw['id']=='stability10min':
            end=ms(raw['at']); start=end-raw['elapsed_ms']
            echo=[e for e in events if e.get('type')=='readback' and start<=ms(e['at'])<=end]
            telemetry=[e['payload'] for e in packets if not e['retain'] and e['topic'].endswith('/telemetry') and start<=e['at']<=end and e['payload'].get('sensor_drive')=='MODEL' and e['payload'].get('sensor_ok')]
            c['assessment_metrics']={'actual_readbacks':len(echo),'model_frames':len(telemetry)}
            if telemetry:
                c['assessment_metrics'].update(sensor_min=min(d['ds18b20_temperature'] for d in telemetry),sensor_max=max(d['ds18b20_temperature'] for d in telemetry),max_sensor_model_gap=max(abs(d['ds18b20_temperature']-d['chip_temperature']) for d in telemetry))
            if not echo and telemetry: c.update(status='FAIL',assessment='No actual DS readback during the claimed stability window. Raw PASS is rejected.')
        if raw['status']=='PASS' and raw['id']=='final_demo':
            boot=(raw.get('detail') or {}).get('boot_id'); end=ms(raw['at'])
            echoes=[e for e in events if e.get('type')=='readback' and e.get('boot')==boot and ms(e['at'])<=end][-9:]
            periods=[(ms(b['at'])-ms(a['at']))/(b['seq']-a['seq']) for a,b in zip(echoes,echoes[1:]) if b['seq']>a['seq']]
            budget=4000+2*(median(periods) if periods else 1000)
            if not echoes or end-ms(echoes[-1]['at'])>=budget:
                c.update(status='FAIL',assessment='No recent same-boot DS readback. Raw final-demo PASS is rejected.')
        assessments.append(c)
        if raw['status']!='NOT RUN' and c['bridge_sha256']==current_sha: chosen[c['id']]=c
        if c['status']=='FAIL': historical.append(c)
    summary={'directory':str(folder.relative_to(ROOT)),'started':run['started'],'finished':run.get('finished'),'initial_boot':run.get('initial_boot'),'current_boot':run.get('current_boot'),'source_hashes':run.get('source_hashes'), 'checks':assessments,'console':run.get('console',[]),'console_total':run.get('console_total',len(run.get('console',[])))}
    runs.append(summary)
    (folder/'assessment.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')

labels={'fresh_session':'Phiên/Serial/MQTT/Dashboard đúng thiết bị','bridge_5_cycles':'5 chu kỳ MANUAL → MODEL','boost10':'BOOST10 hậu sửa','boost60':'BOOST60 hậu sửa','boost_repeated':'BOOST liên tiếp','refresh_boost':'BOOST sau refresh','heavy_overheat':'HEAVY225 + OVERHEAT + kích hoạt buzzer','manual_hysteresis':'MANUAL62/58/57 + bảo vệ AUTO/BOOST','sensor_fault':'Ngắt DS + SENSOR_FAULT/PWM255 + phục hồi','bridge_reconnect':'Dừng/nối bridge + nhiệt DS giảm thật','esp_mqtt_reconnect':'ESP MQTT offline/reconnect, không BOOST tự phát','node_red_mqtt_disconnect':'Ngắt riêng Node-RED MQTT, phục hồi flow gốc','stale_resume':'Pause → stale → Resume','stability10min':'Ổn định10phút với readback thực','final_demo':'Demo MODEL/NORMAL/AUTO + readback mới'}
matrix=[]
for key,label in labels.items():
    c=chosen.get(key)
    matrix.append({'id':key,'label':label,'status':c['status'] if c else 'BLOCKED','layer':'RUNTIME_E2E','mandatory':True,'evidence':c.get('evidence') if c else None,'detail':c.get('assessment') or c.get('error') or c.get('reason') or c.get('detail') if c else 'Chưa có kết quả trên bridge source mới nhất','bridge_sha256':current_sha})
stops=lines(EVIDENCE/'launcher-stop-checks.jsonl')
verified={s['opened_at']:s for s in stops if s.get('result')=='PASS' and s.get('signal',{}).get('signal')=='SIGINT' and s.get('port_free') and s.get('owners_dead') and s.get('locks_absent')}
matrix.append({'id':'launcher3cycles','label':'3 Ctrl+C/start: SIGINT, PID, lock và port1882','status':'PASS' if len(verified)>=3 else 'BLOCKED','mandatory':True,'layer':'ACTUAL_HOST_PROBES','detail':f'{len(verified)}/3 phiên đã có bằng chứng dừng riêng biệt','evidence':'wokwi-cooling/evidence/launcher-stop-checks.jsonl'})
console=[x for run in runs if run.get('source_hashes',{}).get(BRIDGE)==current_sha for x in run['console']]
unimplemented=sum(x.get('count',1) for x in console if 'UNIMPLEMENTED' in x.get('message',''))
matrix.append({'id':'simulator_console','label':'Console Wokwi: chẩn đoán lỗi mô phỏng','status':'BLOCKED' if unimplemented else ('PASS' if runs else 'NOT RUN'),'mandatory':True,'layer':'RUNTIME_DIAGNOSTICS','detail':f'{unimplemented} thông báo UNIMPLEMENTED đã ghi nhận; chưa ánh xạ PC/opcode tới ELF, chưa xác minh là vô hại. Không sửa firmware theo phỏng đoán.' if unimplemented else 'Xem console-summary.jsonl và kết quả từng run.'})
demo_observation=None
try:
    snapshot=load(ROOT/'wokwi-cooling/runtime/last-telemetry.json'); bridge_state=load(ROOT/'wokwi-cooling/runtime/bridge-state.json'); opened=load(EVIDENCE/'last-open-files.json')
    d=snapshot['payload']; boot=d['boot_id']; echoes=[e for e in events if e.get('type')=='readback' and e.get('boot')==boot][-9:]
    periods=[(ms(b['at'])-ms(a['at']))/(b['seq']-a['seq']) for a,b in zip(echoes,echoes[1:]) if b['seq']>a['seq']]
    budget=4000+2*(median(periods) if periods else 1000); wall=now.timestamp()*1000
    history=lines(ROOT/'wokwi-cooling/logs/history.jsonl'); connection=next((e for e in reversed(history) if e.get('kind')=='connection'),{})
    if len(verified)>=3 and snapshot.get('retain') is False and 0<=wall-snapshot['received_at']<5000 and 0<=wall-bridge_state['at']<2500 and bridge_state.get('boot')==boot and bridge_state.get('mode')=='MODEL' and not bridge_state.get('fault') and echoes and 0<=wall-ms(echoes[-1]['at'])<budget and d.get('device_id')=='n14-cnc-01' and d.get('source')=='WOKWI' and d.get('sensor_ok') and d.get('ds18b20_ok') and d.get('temperature')==d.get('ds18b20_temperature') and d.get('sensor_drive')=='MODEL' and d.get('cnc_load')=='NORMAL_LOAD' and d.get('heat_watts')==50 and d.get('state')=='AUTO' and d.get('boost_remaining_ms')==0 and d.get('temperature',999)<=57 and connection.get('detail')=='ONLINE' and ms(connection['time'])>=ms(opened['at']):
        demo_observation={'at':snapshot['received_at'],'payload':d,'bridge':bridge_state,'last_readback':echoes[-1],'readback_budget_ms':budget,'connection':connection}
        c=next(c for c in matrix if c['id']=='final_demo');c.update(status='PASS',layer='ACTUAL_CURRENT_MQTT_AND_BRIDGE_AFTER_CLI_CYCLES',detail=demo_observation,evidence='wokwi-cooling/runtime/last-telemetry.json')
except (OSError,ValueError,KeyError,TypeError): pass
ready=all(c['status']=='PASS' for c in matrix)
csv_path=ROOT/'THERMAL_TEST.csv'; raw=csv_path.read_bytes(); rows=list(csv.DictReader(raw.decode('utf-8-sig').splitlines()))
baseline=ROOT/'backups/acceptance-reports-20261127-151211/THERMAL_TEST.csv'
assert raw.startswith(baseline.read_bytes()), 'Original113 CSV samples must remain byte-for-byte intact'
result={'generated_at':now.isoformat(),'decision':'READY FOR DEMO' if ready else 'NOT READY FOR DEMO','ready_for_demo':ready,'project':str(ROOT),'current_bridge_sha256':current_sha,'current_demo_observation':demo_observation,'checks':matrix,'runs':runs,'historical_failures':historical,'launcher_stop_evidence':list(verified.values()),'csv':{'path':'THERMAL_TEST.csv','rows':len(rows),'sha256':sha(csv_path),'baseline_rows':113,'baseline_sha256':sha(baseline),'original_prefix_preserved':True},'local_tests':{'unique_tests_passing_across_turns':51,'latest_bridge_group':12,'note':'Unit/flow harness/syntax evidence is separate from runtime; see evidence/acceptance-20261127/*.tap'},'limits':['Không xác minh âm thanh nghe được; Serial/GPIO tone activation có bằng chứng riêng.','Không giả lập nhiệt ngoài range -55..125 của UI; invalid numeric injection NOT RUN.','Native Computer Use vẫn mất kết nối; executor localhost EACCES. Tests chạy bằng Playwright/CLI do launcher sở hữu.']}
(ROOT/'TEST_RESULTS.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
text=f'''# CNC Smart Cooling — nghiệm thu runtime\n\n**{result['decision']}** · cập nhật {now.astimezone().isoformat()}.\n\nCác kết quả dưới đây chỉ lấy từ run đúng SHA256 bridge mới nhất. PASS của runner cũ được rà soát lại bằng MQTT/readback; không sửa hoặc xóa log gốc.\n\n| Bài | Kết quả | Bằng chứng / ghi chú |\n|---|---|---|\n'''
for c in matrix:
    detail=c.get('detail')
    if isinstance(detail,(dict,list)): detail=json.dumps(detail,ensure_ascii=False)
    text+=f"| {c['label']} | **{c['status']}** | {detail or c.get('evidence') or 'Xem TEST_RESULTS.json'} |\n"
text+='''\n## Nguồn bằng chứng\n\n[TEST_RESULTS.json](TEST_RESULTS.json) chứa đường dẫn từng run, hash phiên bản, đánh giá lại và lỗi lịch sử. Trong mỗi thư mục run: results.json là log gốc, assessment.json là kết luận rà soát, mqtt.jsonl là MQTT thật có nhãn retain, ảnh PNG và Serial TXT theo từng bước. Không coi retained là realtime; CSV chỉ append mẫu khớp boot Serial đã xác minh và khử trùng boot+seq.\n\n'''
for run in runs:
    text+=f"- `{run['directory']}`: boot `{run['initial_boot']}`, kết thúc `{run.get('finished') or 'ĐANG CHẠY'}`.\n"
    plot=ROOT/run['directory']/'LIVE_THERMAL_PWM.png'
    if plot.exists():text+=f"  [Biểu đồ sensor/model/PWM]({plot.relative_to(ROOT).as_posix()}) — không nối giữa các boot.\n"
text+=f'''\n## Dữ liệu và giới hạn\n\nTHERMAL_TEST.csv hiện có {len(rows)} mẫu;113 mẫu gốc được bảo toàn nguyên byte. BOOST cũ45.25→44.00°C/10s và45.25→36.50°C/60s vẫn giữ, nhưng không dùng thay hồi quy source mới. Các đồ thị lịch sử khóa bootb9709a93; đồ thị mới dùng thời gian nhận MQTT thật và tách series theo boot.\n\nMODEL duy nhất nằm trên ESP32; bridge chỉ cập nhật public DS range, ESP32 đọc lại DallasTemperature rồi phát telemetry. DS có lượng tử hóa và trễ transport; sai lệch với model hiện tại có thể lớn trong chuyển tải nhanh. Không thay sensor bằng model và không đổi hệ số. NORMAL50W ởPWM255 có cân bằng lý thuyết36.49°C; HEAVY225W≈76.72°C, nên full fan vẫn có thể nóng lên. OVERHEAT rawDS>=60°C, thoát<=57°C, SENSOR_FAULT timeout2500ms/PWM255.\n\n51 ca khác nhau đã PASS cục bộ qua các lượt; lớp unit/flow/syntax không thay runtime. Chưa đo âm thanh trực tiếp; không có API invalid-sensor được xác minh. Console UNIMPLEMENTED vẫn là vấn đề chưa đóng nếu xuất hiện. Không kết luận READY khi còn hàng bắt buộc chưa PASS.\n\n## Chạy và bàn giao\n\n```powershell\nSet-Location C:\\IoT-CNC\nnpm.cmd run cooling\n```\n\nDashboard: http://127.0.0.1:1882/dashboard/cnc · Wokwi: https://wokwi.com/projects/479060655043772417. Ctrl+C dừng đúng terminal. Không Save Cloud. [Hướng dẫn/checklist](DEMO_GUIDE.md), [bản sửa và nguyên nhân](BUG_FIX_REPORT.md).\n'''
(ROOT/'FINAL_ACCEPTANCE_REPORT.md').write_text(text,encoding='utf-8')
print(json.dumps({'decision':result['decision'],'csv_rows':len(rows),'checks':{s:sum(c['status']==s for c in matrix) for s in ['PASS','FAIL','BLOCKED','NOT RUN']},'runs':len(runs)},ensure_ascii=False))
