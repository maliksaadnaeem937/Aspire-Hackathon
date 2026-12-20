const {chromium}=require('playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true})
 const page=await browser.newPage()
 page.setDefaultTimeout(9000)
 const click=async name=>page.getByRole('button',{name,exact:true}).first().click()
 const see=async text=>page.getByText(text,{exact:false}).first().waitFor()
 const fill=async (name,value)=>page.locator('input[name='+name+']').fill(value)
 try{
  await page.goto(process.env.QA_URL || 'http://localhost:3141')
  await click('Sign in');await see('1. Identify patient')
  await click('Staff');await click('Add staff')
  await fill('name','Demo Member');await fill('username','demo-'+Date.now())
  await fill('password','Fictional!123');await page.locator('select').selectOption('Collection staff')
  await click('Confirm');await see('Staff account created')
  await page.getByRole('button',{name:'Disable'}).last().click();await see('Disabled')
  await click('Enable');await see('Access updated')
  await click('Settings');await fill('zone','UTC');await click('Save settings');await see('Settings saved')
  await click('Reports'); await see('Daily totals · UTC')
  await click('Audit log');await see('Settings changed')
  console.log('PASS admin controls, audit and reporting')
  await click('Patients');await click('Iris Sample');await see('Patient QR')
  const birth = await page.locator('.paper').getByText(/DOB 1991-05-03 · Age \d+ years/).innerText()
  await page.evaluate(()=>{
    const draw = CanvasRenderingContext2D.prototype.fillText
    window.lines = []
    CanvasRenderingContext2D.prototype.fillText = function(line,...args){
      window.lines.push(line)
      return draw.call(this,line,...args)
    }
    window.print=()=>{window.printed=document.querySelector('.printOnly').naturalWidth}
  })
  await click('Print');await page.waitForFunction(()=>window.printed>500)
  assert(await page.evaluate(birth=>window.lines.includes(birth),birth))
  const images=await page.evaluate(async()=>{
   const img=document.querySelector('.paper img')
   await img.decode()
   const cv=document.createElement('canvas')
   cv.width=cv.height=img.naturalWidth
   const ctx=cv.getContext('2d')
   ctx.drawImage(img,0,0)
   const jpeg=cv.toDataURL('image/jpeg')
   cv.width*=2
   ctx.drawImage(img,0,0);ctx.drawImage(img,img.naturalWidth,0)
   return [jpeg,cv.toDataURL()]
  })
  await click('Scan QR');await click('Patient')
  await page.evaluate(()=>{navigator.mediaDevices.getUserMedia=async()=>{throw new Error('permission denied')}})
  await click('Start scanning');await see('Camera unavailable')
  await click('Upload')
  const upload=async index=>page.locator('input[type=file]').setInputFiles({name:index?'double.png':'upload.jpg',mimeType:index?'image/png':'image/jpeg',buffer:Buffer.from(images[index].split(',')[1],'base64')})
  await upload(0);await see('Iris Sample')
  await upload(1);await see('Use one clear QR')
  assert.equal(await page.getByText('Iris Sample').count(),0)
  console.log('PASS print handoff, denied camera fallback, JPEG lookup and double-code rejection')
 }catch(e){console.log((await page.locator('body').innerText()).slice(-750));throw e}
 finally{await browser.close()}
})()
