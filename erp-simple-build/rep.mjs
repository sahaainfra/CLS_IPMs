import {readFileSync,readdirSync,existsSync} from "node:fs";
const d=process.argv[2]; let tot={};
for(const g of readdirSync(d)){ for(const r0 of readdirSync(d+"/"+g).filter(x=>/^report.*\.json$/.test(x))){ const f=d+"/"+g+"/"+r0; const j=JSON.parse(readFileSync(f)); console.log("##",g,r0,JSON.stringify(j.stats).slice(0,200)); 
const walk=(s,t)=>{for(const x of s.specs||[])for(const y of x.tests){const st=y.status; if(st!=="expected"&&st!=="skipped"){const r=y.results.at(-1);console.log(" ✖",x.file,y.projectName,x.title.slice(0,80),"|",st,"|",(r?.error?.message||"").replace(/\x1b\[[0-9;]*m/g,"").replace(/\s+/g," ").slice(0,+process.argv[3]||260),"@",r?.error?.location?.line);}}for(const c of s.suites||[])walk(c)};
for(const s of j.suites)walk(s);}}
