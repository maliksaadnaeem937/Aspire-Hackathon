// The runner supplies the isolated Compose project's name, never the user's stack.
const assert = require("node:assert/strict")
const {execFileSync} = require("node:child_process")
const {request} = require("playwright")
const project = process.argv[2]
assert(/^specimensafe-test-\d+$/.test(project) || project === "specimensafe-integration-check")
function service(...args) {
  execFileSync("docker", ["compose","-p",project,"-f","compose.yaml","-f","tests/compose.yaml",...args,"hospital"],
               {cwd:require("node:path").resolve(__dirname,".."),stdio:"inherit"})
}
;(async()=>{
  const client = await request.newContext({baseURL:"http://localhost:3141/api/v1/",
    extraHTTPHeaders:{"x-specimensafe":"1"}})
  const get = async path => {
    const response = await client.get(path)
    assert.equal(response.status(),200)
    return response.json()
  }
  try {
    assert((await client.post("sessions",{data:{username:"admin",password:"DemoSafe!42"}})).ok())
    const s = await get("specimens/4")
    assert.equal((await get("hospital/status")).queued,0)
    service("stop")
    try {
      const lookup = await client.post("emergency/lookup",{data:{value:"PAT-000001"}})
      assert.equal(lookup.status(),503)
      const hold = await client.post("specimens/4/holds",{data:{version:s.version,reason:"Integration test"}})
      assert.equal(hold.status(),200)
      const status = await get("hospital/status")
      assert.equal(status.online,false)
      assert.equal(status.queued,1)
    } finally {
      service("start","--wait")
    }
    const restored = await get("hospital/status")
    assert.equal(restored.online,true)
    assert.equal(restored.queued,0)
    const orders = await get("hospital/orders?q=SPC-000004")
    assert.equal(orders.total,1)
    assert.equal(orders.items[0].status,"On hold")
    console.log("PASS real hospital outage, blocked lookup, queued hold and recovery")
  } finally { await client.dispose() }
})().catch(e=>{console.error(e);process.exitCode=1})
