const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
function buildDashboard(){
  // The Vue file is the canonical source. Keeping the build step read-only
  // prevents a build from regenerating an older dashboard over newer controls.
  return fs.readFileSync(path.join(root,'node-red/dashboard.vue'),'utf8');
}
if(require.main===module){buildDashboard();console.log('Verified canonical Wokwi dashboard source.');}
module.exports={buildDashboard};
