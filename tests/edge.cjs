const {chromium}=require('playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true})
 const page=await browser.newPage()
 page.setDefaultTimeout(10000)
 const click=name=>page.getByRole('button',{name,exact:true}).first().click()
 const see=text=>page.getByText(text,{exact:false}).first().waitFor()
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 try{
  await page.goto((process.env.QA_URL || 'http://localhost:3141') + '/scan-specimen')
  await click('Sign in')
  await click('Manual')
  const input=page.locator('input[name=value]')
  const search=async ref=>{await input.fill(ref);await click('Find specimen')}
  await search('SPC-000023')
  await see('Zara Sample')
  await search('SPC-999999')
  await see('Specimen not found')
  assert.equal(await page.getByText('Zara Sample').count(),0)
  await page.route('**/api/v1/scan',r=>r.abort(),{times:1})
  await search('SPC-000023')
  await see('Connection interrupted')
  await search('SPC-000023')
  await see('Zara Sample')
  await click('Upload')
  const file=page.locator('input[type=file]')
  await file.setInputFiles({name:'large.png',mimeType:'image/png',buffer:Buffer.alloc(5242881)})
  await see('Use one clear QR')
  assert.equal(await page.getByText('Zara Sample').count(),0)
  console.log('PASS invalid lookup, stale result clearing, offline recovery, upload size')
  await page.evaluate(()=>{
    window.streams=[]
    const media=navigator.mediaDevices
    media.enumerateDevices=async()=>['one','two'].map(deviceId=>({kind:'videoinput',deviceId}))
    media.getUserMedia=async()=>{
      const canvas=document.createElement('canvas')
      canvas.width=640;canvas.height=480
      const ctx=canvas.getContext('2d')
      const stream=canvas.captureStream(10)
      window.streams.push(stream)
      const timer=setInterval(()=>{
        if(!stream.active)clearInterval(timer)
        ctx.fillStyle='white';ctx.fillRect(0,0,640,480)
      },50)
      return stream
    }
  })
  await click('Camera');await click('Start scanning');await click('Switch')
  await page.waitForFunction(()=>window.streams.length===2&&!window.streams[0].active)
  await click('Stop scanning')
  await page.waitForFunction(()=>window.streams.every(s=>!s.active))
  await click('Start scanning');await see('Stop scanning')
  await click('Dashboard')
  await page.waitForFunction(()=>window.streams.every(s=>!s.active))
  console.log('PASS simulated camera switch, stop, restart and navigation cleanup')
  await page.setViewportSize({width:640,height:480})
  await see('Recent specimens')
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await page.keyboard.press('Tab')
  assert.ok(await page.evaluate(()=>document.activeElement.matches(':focus-visible')))
  assert.deepEqual(errors,[])
  console.log('PASS narrow dashboard and keyboard focus')
 }catch(e){console.error((await page.locator('body').innerText()).slice(-600));throw e}
 finally{await browser.close()}
})()
