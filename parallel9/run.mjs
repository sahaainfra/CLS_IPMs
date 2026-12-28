import {readFileSync,mkdtempSync} from "node:fs";
import {execFileSync,spawnSync} from "node:child_process";
import {tmpdir} from "node:os";
import {join} from "node:path";
import assert from "node:assert/strict";
const spec=JSON.parse(readFileSync(new URL("matrix.json",import.meta.url)));
const job=spec.jobs[process.argv[2]];
assert(job,"Select one job from matrix.json");
assert.equal(execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),spec.sha);
assert.equal(process.versions.node.split(".")[0],"24");
if(process.argv.includes("--retry-five")){
 assert(job.retry.length);
 job.files=job.retryFiles;
 job.ids=job.retry;
 job.routes=job.files.includes("bud-gate.spec.js")?1:0;
}
const dir=mkdtempSync(join(tmpdir(),"erp073-"));
const file=join(dir,"report.json");
console.log("Product commit",spec.sha,"profile",job.project,"cases",job.ids.length);
const command=["test","--project="+job.project,"--workers=1","--reporter=json","--output="+join(dir,"results"),...job.files.map(f=>"/e2e/"+f.replaceAll(".","\\.")+"$")];
if(process.argv.includes("--retry-five"))command.push("--grep","Budget gate routes, touch sizes and Comfortable|a visit is recorded without network and certified on a phone|LAY-C rmc 29 · rmc-power-staff");
if(process.argv.includes("--list"))command.push("--list");
const r=spawnSync("node_modules/.bin/playwright",command,{env:{...process.env,THEME_SHOTS:"1",PLAYWRIGHT_JSON_OUTPUT_FILE:file},stdio:"inherit"});
if(r.error)throw r.error;
const report=JSON.parse(readFileSync(file));
const ids=[];
function walk(s) {
 for(const a of s.specs)for(const t of a.tests){
  ids.push(a.id+"@"+t.projectName);
  if(process.argv.includes("--list"))continue;
  const status=t.results.at(-1)?.status;
  const declared=status==="skipped"&&((s.file==="theme.spec.js"&&a.title==="theme captures"&&t.projectName==="tablet")||(["plant-service-bill.spec.js","plant-service-visit.spec.js"].includes(s.file)&&t.projectName!=="mobile"));
  if(status!=="passed"&&!declared){const result=t.results.at(-1);
    const reason=(result?.error?.message||"").replace(/\x1b\[[0-9;]*m/g,"").split("\n").slice(0,18).join(" ").replace(/[^a-zA-Z0-9 ,.-]/g," ").slice(0,1100);
    for(const e of (result?.errors??[]).slice(1,5))console.error("Detail",e.message.replace(/[^a-zA-Z0-9 ,.-]/g," ").slice(0,450));
    console.error("Failure",a.id,t.projectName,s.file,status,reason);process.exitCode=1;}
 }
 for(const c of s.suites??[])walk(c);
}
report.suites.forEach(walk);
console.log("Report",report.stats,"global errors",report.errors.length);
assert.equal(report.errors.length,0);
assert.deepEqual(ids.sort(),job.ids.sort());
assert.equal(r.status,0);
console.log(process.argv[2],ids.length,job.routes,report.stats);
