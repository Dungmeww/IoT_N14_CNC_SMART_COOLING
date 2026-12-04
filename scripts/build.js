const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const z = 'n14_cnc_week56';
const node = (id, type, name, x, y, wires, extra = {}) => ({ id, type, z, name, x, y, wires, ...extra });
function build({ broker = 'broker.hivemq.com', port = '1883', logFile = 'logs/cnc-history.jsonl' } = {}) {
  const f = [
    { id: z, type: 'tab', label: 'N14 CNC · Tuần 5–6', disabled: false, info: 'Isolated CNC monitoring flow. Live topics only; no synthetic injects to public broker.' },
    { id: 'n14_broker', type: 'mqtt-broker', name: 'N14 HiveMQ (public)', broker, port, clientid: '', autoConnect: true, usetls: false, protocolVersion: '4', keepalive: '30', cleansession: true, autoUnsubscribe: true, birthTopic: '', closeTopic: '', willTopic: '' },
    { id: 'n14_ui', type: 'ui-base', name: 'N14 CNC', path: '/dashboard', appIcon: '', includeClientData: true, acceptsClientConfig: ['ui-control', 'ui-notification'], showPathInSidebar: false, navigationStyle: 'none', titleBarStyle: 'default', showReconnectNotification: true, notificationDisplayTime: 1, allowInstall: false },
    { id: 'n14_theme', type: 'ui-theme', name: 'CNC light', colors: { surface: '#ffffff', primary: '#168889', bgPage: '#edf3f7', groupBg: '#ffffff', groupOutline: '#d9e4eb' }, sizes: { density: 'default', pagePadding: '16px', groupGap: '16px', groupBorderRadius: '16px', widgetGap: '12px' } },
    { id: 'n14_page', type: 'ui-page', name: 'CNC Monitor', ui: 'n14_ui', path: '/cnc', icon: 'precision_manufacturing', layout: 'grid', theme: 'n14_theme', order: 1, visible: true, disabled: false, breakpoints: [{name:'Default',px:0,cols:3},{name:'Tablet',px:576,cols:6},{name:'Desktop',px:1024,cols:12}] },
    { id: 'n14_group', type: 'ui-group', name: 'Giám sát máy CNC', page: 'n14_page', width: '12', height: '1', order: 1, showTitle: false, visible: true, disabled: false, groupType: 'default' },
    node('n14_engine', 'function', 'Validate · freshness · alarm latch · ACK', 570, 200, [['n14_dashboard'], ['n14_out'], ['n14_log']], { func: fs.readFileSync(path.join(root, 'src/engine.js'), 'utf8'), outputs: 3, timeout: 0, noerr: 0, initialize: "context.set('cncState', null);", finalize: '', libs: [{ var: 'crypto', module: 'crypto' }] }),
    node('n14_dashboard', 'ui-template', 'CNC dashboard + BOOST/AUTO', 940, 100, [['n14_manual']], { group: 'n14_group', page: '', ui: '', order: 1, width: '12', height: '0', head: '', format: fs.readFileSync(path.join(root, 'src/dashboard.vue'), 'utf8'), storeOutMessages: true, passthru: false, resendOnRefresh: true, templateScope: 'local', className: '' }),
    node('n14_manual', 'change', 'Dashboard request', 940, 40, [['n14_engine']], { rules: [{t:'set',p:'kind',pt:'msg',to:'manual',tot:'str'}] }),
    node('n14_out', 'mqtt out', 'Commands · QoS1 · retain=false', 940, 200, [], { topic: '', qos: '1', retain: 'false', broker: 'n14_broker', respTopic: '', contentType: '', userProps: '', correl: '', expiry: '' }),
    node('n14_tick', 'inject', 'Watchdog 1s / ACK deadlines', 210, 320, [['n14_engine']], { props: [{p:'kind',v:'tick',vt:'str'}], repeat: '1', crontab: '', once: true, onceDelay: '0.5' }),
    node('n14_status', 'status', 'MQTT connection', 180, 400, [['n14_broker_tag']], { scope: ['n14_telemetry', 'n14_out'] }),
    node('n14_broker_tag', 'change', 'Broker event', 380, 400, [['n14_engine']], { rules: [{t:'set',p:'kind',pt:'msg',to:'broker',tot:'str'}] }),
    node('n14_log', 'file', 'Append alarm / command / ACK history', 960, 300, [], { filename: logFile, filenameType: 'str', appendNewline: true, createDir: true, overwriteFile: 'false', encoding: 'utf8' }),
    node('n14_catch', 'catch', 'Runtime errors', 200, 480, [['n14_error_tag']], {scope:['n14_engine','n14_out','n14_dashboard'],uncaught:false}),
    node('n14_error_tag', 'change', 'Error event', 390, 480, [['n14_engine']], { rules: [{t:'set',p:'kind',pt:'msg',to:'error',tot:'str'}] }),
    node('n14_log_catch', 'catch', 'History write errors', 720, 400, [['n14_debug']], {scope:['n14_log'],uncaught:false}),
    node('n14_debug', 'debug', 'History storage failure', 980, 400, [], {active:true,tosidebar:true,console:true,tostatus:false,complete:'true',targetType:'full'}),
    node('n14_note', 'comment', 'Không inject dữ liệu giả lên HiveMQ. Test dùng broker localhost riêng.', 390, 40, [], {info:'See README.md and TEST-REPORT.md. Retained telemetry/ACK are rejected; retained status alone never means online.'})
  ];
  ['telemetry','status','ack'].forEach((topic,i)=> f.push(node('n14_'+(topic==='status'?'device_status':topic), 'mqtt in', 'Receive '+topic, 200, 120+i*70, [['n14_engine']], {topic:'n14/cnc/476196575269685249/'+topic,qos:'1',datatype:'utf8',broker:'n14_broker',nl:false,rap:true,rh:0,inputs:0})));
  return f;
}
if (require.main === module) {
  fs.mkdirSync(path.join(root,'exports'),{recursive:true});
  fs.writeFileSync(path.join(root,'exports/cnc-flow.json'), JSON.stringify(build(),null,2)+'\n');
  console.log('Exported exports/cnc-flow.json');
}
module.exports = { build };
