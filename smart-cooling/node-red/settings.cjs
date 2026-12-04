const path=require('node:path');
module.exports={
  uiHost:'127.0.0.1', flowFile:'flows.json', flowFilePretty:true,
  // Only scan the actual node package, not JS/HTML pairs in other dependencies.
  nodesDir:path.dirname(require.resolve('@flowfuse/node-red-dashboard/package.json')),
  functionExternalModules:true,
  contextStorage:{default:{module:'memory'}},
  logging:{console:{level:'info',metrics:false,audit:false}},
  editorTheme:{projects:{enabled:false}}
};
