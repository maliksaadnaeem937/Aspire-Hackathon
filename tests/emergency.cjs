const {chromium} = require("playwright")
const assert = require("node:assert/strict")

;(async () => {
  const browser = await chromium.launch({channel:"chrome",headless:true})
  const page = await browser.newPage({viewport:{width:1366,height:768}})
  page.setDefaultTimeout(7000)
  const click = name => page.getByRole("button",{name,exact:true}).first().click()
  const panel = page.locator(".emergency")
  const see = text => panel.getByText(text,{exact:false}).first().waitFor()
  try {
    await page.goto(process.env.QA_URL || "http://localhost:3141")
    await click("Sign in")
    await click("Emergency Mode")
    await page.evaluate(() => {
      window.prints = []
      window.labelLines = []
      const draw = CanvasRenderingContext2D.prototype.fillText
      CanvasRenderingContext2D.prototype.fillText = function(text, ...args) {
        if (this.canvas.width === 1300) window.labelLines.push(text)
        return draw.call(this, text, ...args)
      }
      window.print = () => window.prints.push(document.querySelector("img.printOnly").src)
    })
    await click("Manual")
    await panel.locator("input[name=value]").fill("SPC-000001")
    await click("Find patient")
    await page.getByRole("alert").filter({hasText:"Scan a patient barcode"}).waitFor()
    await click("Upload")
    // Code 128 B for PAT-000001, checksum 23.
    const data = await page.evaluate(() => {
      const canvas = document.createElement("canvas")
      canvas.width=510; canvas.height=180
      const ctx=canvas.getContext("2d")
      ctx.fillStyle="white";ctx.fillRect(0,0,510,180)
      ctx.fillStyle="black"
      let x=36
      const widths="211214313121111323213311122132"+"123122".repeat(5)+"1232213121312331112"
      Array.from(widths).forEach((w,i)=>{if(i%2===0)ctx.fillRect(x,20,3*w,140);x+=3*w})
      return canvas.toDataURL().split(",")[1]
    })
    await panel.locator("input[type=file]").setInputFiles({name:"code.png",mimeType:"image/png",buffer:Buffer.from(data,"base64")})
    await see("Iris Sample")
    await see("Age ")
    await panel.getByLabel("Test request").selectOption("external")
    await panel.getByLabel("Requested test").fill("CBC")
    await panel.getByLabel("Specimen type").selectOption("Whole blood")
    await panel.getByRole("checkbox").check()
    await page.screenshot({path:"test-results/emergency.png"})
    await click("Confirm & print sticker")
    await see("Sticker ready")
    await click("Print again")
    await page.waitForFunction(()=>window.prints.length===2)
    assert(await page.evaluate(()=>window.prints[0]===window.prints[1]))
    const lines = await page.evaluate(()=>window.labelLines)
    assert(lines.includes("Iris Sample"))
    assert(lines.some(line=>/^Age \d+ years?$/.test(line)))
    assert(!lines.some(line=>line.includes("DOB") || line.includes("1991-05-03")))
    await click("Next patient")
    await click("Manual")
    await panel.locator("input[name=value]").fill("DEMO-0002")
    await click("Find patient")
    await see("Daniel Demo")
    assert.equal(await panel.getByText("Iris Sample").count(),0)
    await page.setViewportSize({width:375,height:812})
    await page.screenshot({path:"test-results/emergency-mobile.png",fullPage:true})
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    await click("Start over")
    const doctor = await browser.newContext({baseURL:page.url(), extraHTTPHeaders:{"x-specimensafe":"1"}})
    const login = await doctor.request.post("/api/v1/sessions",{data:{username:"doctor",password:"DemoSafe!42"}})
    assert(login.ok())
    const order = await doctor.request.post("/api/v1/orders",{data:{
      patient:"PAT-000001",test:"Urgent demo",priority:"Urgent",kind:"Serum",retry:crypto.randomUUID()
    }})
    assert(order.ok())
    const {ref} = await order.json()
    await doctor.close()
    await page.evaluate(async png => {
      const image = new Image()
      image.src = "data:image/png;base64,"+png
      await image.decode()
      navigator.mediaDevices.getUserMedia = async () => {
        const canvas = document.createElement("canvas")
        canvas.width=image.width;canvas.height=image.height
        const stream=canvas.captureStream(10)
        const timer=setInterval(()=>{
          if(!stream.active)clearInterval(timer)
          canvas.getContext("2d").drawImage(image,0,0)
        },100)
        return stream
      }
    },data)
    await click("Start scanning")
    await see("Iris Sample")
    await panel.getByLabel("Test request").selectOption(ref)
    await panel.getByRole("checkbox").check()
    await click("Confirm & print sticker")
    await see("Sticker ready")
    await see(ref)
    await page.waitForFunction(()=>window.prints.length===3)
    await click("Open specimen")
    await page.getByText("Specimen label",{exact:true}).waitFor()
    console.log("PASS emergency upload and camera, pending and external orders, rejected specimen, collection, print, reprint, MRN and mobile")
  } catch(e) {
    console.error(await panel.innerText({timeout:1000}).catch(()=>""))
    throw e
  } finally { await browser.close() }
})().catch(e=>{console.error(e);process.exitCode=1})
