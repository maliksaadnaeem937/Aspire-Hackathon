// Run only against the isolated browser project.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true})
 const page=await browser.newPage()
 page.setDefaultTimeout(10000)
 page.on('pageerror',e=>console.log('PAGE ERROR',e.message))
 const click=async name=>page.getByRole('button',{name,exact:true}).first().click()
 const see=async text=>page.getByText(text,{exact:false}).first().waitFor()
 const fill=async (name,value)=>page.locator('input[name='+name+']').fill(value)
 const check=async ()=>page.getByRole('checkbox').first().check()
 const login=async role=>{await click(role);await click('Sign in');await see('Recent specimens')}
 const manual=async (id,kind)=>{await click('Manual');await fill('value',id);await click('Find '+kind)}
 const verify=async action=>{
  await manual('PAT-000009','patient');await see('2. Scan specimen')
  await manual('SPC-000025','specimen');await see('Records match')
  await check();await click('Confirm '+action);await see('Status updated')
 }
 try{
  await page.goto('http://localhost:3141')
  await login('Collection')
  await click('Register patient')
  await fill('name','Mira Example');await fill('dob','1994-03-08');await fill('mrn','DEMO-0042')
  await check();await click('Confirm');await see('Patient QR')
  await click('Add specimen');await fill('accession','ACC-107');await fill('test','CBC')
  await check();await click('Register specimen');await click('Confirm collection')
  await check();await click('Confirm & generate label');await see('Specimen label')
  await click('Verify & dispatch');await verify('dispatch')
  await click('Sign out');await login('Lab')
  await click('Reception');await click('SPC-000025')
  await click('Verify & receive');await verify('receipt')
  await click('Start testing');await click('Complete testing')
  await see('Final record')
  assert.equal(await page.getByText('Download',{exact:true}).count(),0)
  console.log('PASS browser registration, collection, dispatch, receipt, testing, completion')
 }catch(e){
  console.log((await page.locator('body').innerText()).slice(-750));throw e
 }finally{await browser.close()}
})()
