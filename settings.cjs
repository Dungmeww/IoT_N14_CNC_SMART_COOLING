const path = require('path');
module.exports = {
  uiHost: '127.0.0.1',
  uiPort: Number(process.env.CNC_PORT || 1880),
  flowFile: 'flows.json',
  flowFilePretty: true,
  functionExternalModules: true,
  // Only our isolated instance uses these settings.
  contextStorage: { default: 'durable', memory: {module:'memory'}, durable: {module:'localfilesystem', config:{flushInterval:5}} },
  logging: {console:{level:'info',metrics:false,audit:false}},
  editorTheme: {projects:{enabled:false}},
  exportGlobalContextKeys: false
};
