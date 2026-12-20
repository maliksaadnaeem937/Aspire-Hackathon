// Use already-built images and keep all writes out of the main database.
const {execFileSync}=require('node:child_process')
const {join}=require('node:path')
const root=join(__dirname,'..')
const env={...process.env,QA_URL:'http://localhost:3141'}
function execute(command,...args){
  execFileSync(command,args,{cwd:root,stdio:'inherit',env})
}
function compose(...args){
  execute('docker','compose','-p','specimensafe-test-'+process.pid,
    '-f','compose.yaml','-f','tests/compose.yaml',...args)
}
async function run(){
  try{
    compose('run','--no-deps','--rm','api','python','test_cases.py')
    compose('run','--no-deps','--rm','api','python','test_flow.py')
    compose('up','-d','--wait','--no-build')
    let ready=false
    for(let i=0;i<30;i++){
      try{
        const r=await fetch(env.QA_URL+'/api/v1/me',{signal:AbortSignal.timeout(2000)})
        if(r.status===401){ready=true;break}
      }catch{}
      await new Promise(resolve=>setTimeout(resolve,1000))
    }
    if(!ready)throw Error('QA service not ready on port 3141')
    for(const suite of ['browser','lifecycle','admin','edge','emergency']){
      execute(process.execPath,join(__dirname,suite+'.cjs'))
    }
    execute(process.execPath,join(__dirname,'lifecycle.cjs'),'--emergency')
    execute(process.execPath,join(__dirname,'outage.cjs'),'specimensafe-test-'+process.pid)
    console.log('PASS all automated SpecimenSafe suites')
  }finally{
    compose('down')
  }
}
run().catch(e=>{console.error(e.message);process.exitCode=1})
