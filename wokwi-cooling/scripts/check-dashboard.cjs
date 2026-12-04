const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
(async()=>{let browser;try{
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
 const page=await browser.newPage({viewport:{width:1500,height:1100}});
 await page.goto(`http://127.0.0.1:${process.env.WOKWI_RED_PORT||1882}/dashboard/cnc`);
 await page.getByTestId('boost').waitFor();
 await page.waitForFunction(()=>document.querySelector('[data-testid="boost"]')?.disabled===false,{timeout:45000});
 const report={at:new Date().toISOString(),source:'Read-only check of interactive Wokwi session on running dashboard',
  temperature:await page.getByTestId('temperature').innerText(),chipTemperature:await page.getByTestId('chip-temperature').innerText(),
  pwm:await page.getByTestId('pwm-raw').innerText(),state:await page.getByTestId('state').innerText(),heat:await page.getByTestId('heat-watts').innerText(),boostEnabled:!await page.getByTestId('boost').isDisabled()};
 fs.writeFileSync(path.resolve(__dirname,'../evidence/running-session.json'),JSON.stringify(report,null,2));
 await page.screenshot({path:path.resolve(__dirname,'../evidence/running-session.png'),fullPage:true});console.log(JSON.stringify(report,null,2));
}finally{if(browser)await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
