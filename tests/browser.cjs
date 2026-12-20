const {chromium}=require('playwright')
const path=require('path')
const out=process.env.QA_DIR||'test-results'
const fs=require('fs')
fs.mkdirSync(out,{recursive:true})
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true})
 const page=await browser.newPage({viewport:{width:1440,height:950}})
 page.setDefaultTimeout(10000)
 page.on('pageerror',e=>console.log('PAGE ERROR',e.message))
 page.on('response',r=>{if(r.status()>=400) console.log(r.status(),r.url())})
 const snap=async name=>{await page.waitForTimeout(200);await page.screenshot({path:path.join(out,name+'.png')})}
 const click=async name=>page.getByRole('button',{name,exact:true}).first().click()
 const see=async s=>page.getByText(s,{exact:false}).first().waitFor()
 const download=async name=>{
  const p=page.waitForEvent('download')
  await click('Download')
  await (await p).saveAs(path.join(out,name+'.png'))
 }
 const upload=async name=>{
  await click('Upload')
  await page.locator('input[type=file]').setInputFiles(path.join(out,name+'.png'))
 }
 try{
  await page.goto(process.env.QA_URL || 'http://localhost:3140')
  await see('Welcome back');await snap('login')
  await click('Sign in')
  await see('1. Identify patient');await click('Dashboard')
  await see('Recent specimens');await snap('dashboard')
  await click('Patients');await click('Iris Sample');await see('Patient QR');await download('patient')
  // Simulate a browser that exposes the native API but cannot decode QR.
  await page.evaluate(()=>Object.defineProperty(window,'BarcodeDetector',{configurable:true,value:class {
   static async getSupportedFormats(){return ['qr_code']}
   async detect(){throw new Error('Unsupported detector')}
  }}))
  await click('Scan QR');await upload('patient')
  await see('Iris Sample');await see('Open patient')
  console.log('PASS automatic patient PNG lookup with broken native detector')
  await click('Specimens');await click('SPC-000023');await see('Specimen label');await download('sample')
  await click('Scan QR');await upload('sample')
  await see('Zara Sample');console.log('PASS specimen PNG lookup')
  await click('Patient');await click('Camera')
  await page.evaluate(async data=>{
   // Substitute a video stream made from the downloaded label, never the real camera.
   const img=new Image()
   img.src='data:image/png;base64,'+data
   await img.decode()
   const canvas=document.createElement('canvas')
   canvas.width=canvas.height=600
   const ctx=canvas.getContext('2d')
   navigator.mediaDevices.getUserMedia=async()=>{
    const stream=canvas.captureStream(10)
    const timer=setInterval(()=>ctx.drawImage(img,0,0,600,600,0,0,600,600),80)
    window.simulatedStream=stream
    setTimeout(()=>clearInterval(timer),12000)
    return stream
   }
  },fs.readFileSync(path.join(out,'sample.png')).toString('base64'))
  await click('Start scanning')
  await see('Zara Sample')
  await page.waitForFunction(()=>window.simulatedStream.getTracks().every(t=>t.readyState==='ended'))
  console.log('PASS simulated camera decode and stream cleanup')
  await click('Verify');await upload('sample');await see('Scan the patient QR for this step')
  await upload('patient');await see('2. Scan specimen')
  await upload('patient');await see('Scan the specimen QR for this step')
  await upload('sample');await see('Patient mismatch');await snap('blocked')
  console.log('PASS mismatch')
  await click('Start over')
  async function manual(value,kind){
   await click('Manual')
   await page.locator('input[name=value]').fill(value)
   await click('Find '+kind)
  }
  await manual('PAT-000007','patient');await see('2. Scan specimen');await manual('SPC-000023','specimen')
  await see('Records match');console.log('PASS manual match')
  await click('Dashboard');await see('Recent specimens')
  await page.setViewportSize({width:390,height:844});await snap('mobile')
  if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('horizontal overflow')
  await click('Open navigation');await click('Sign out');await see('Sign in')
  await click('Lab');await click('Sign in');await see('Work queue');await click('Reception');await see('Verify incoming')
  await snap('lab')
  console.log('PASS mobile, sign-out and lab login')
 }catch(e){await snap('error');console.error(e);process.exitCode=1}
 finally{await browser.close()}
})()
