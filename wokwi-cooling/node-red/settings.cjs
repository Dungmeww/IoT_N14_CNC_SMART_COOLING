const path=require('node:path');
module.exports={
  uiHost:'127.0.0.1',flowFile:'flows.json',flowFilePretty:true,
  // nodesDir also scans loose JS/HTML pairs. Never point it at all dependencies:
  // tslib's helper HTML would become a bogus node and stall the editor loader.
  nodesDir:path.dirname(require.resolve('@flowfuse/node-red-dashboard/package.json')),
  functionExternalModules:true,
  contextStorage:{default:{module:'memory'}},
  logging:{console:{level:'info',metrics:false,audit:false}},
  editorTheme:{projects:{enabled:false}}
};
