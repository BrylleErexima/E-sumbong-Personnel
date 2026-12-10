import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync} from 'node:fs';import worker from '../dist/server/index.js';
function database(){const db=new DatabaseSync(':memory:');db.exec(readFileSync('drizzle/0000_initial.sql','utf8'));return{prepare(sql){return{bind(...args){return{async first(){return db.prepare(sql).get(...args)||null},async all(){return{results:db.prepare(sql).all(...args)}},async run(){return db.prepare(sql).run(...args)}}}}}}}
test('resident intake, authorization, case handling, requests, notifications and sessions',async()=>{
 const env={DB:database()};async function call(path,method='GET',data,token){const response=await worker.fetch(new Request('http://test/api'+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(data?{body:JSON.stringify(data)}:{})}),env);return{status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')}}
 const password='Test-only-password123';
 assert.equal((await call('/complaints')).status,401);
 assert.equal((await call('/register','POST',{name:'Officer Test',mobile:'09123456001',password})).status,201);
 const officerLogin=await call('/login','POST',{mobile:'09123456001',password});assert.equal(officerLogin.status,200);const officer=officerLogin.cookie.match(/session=([^;]+)/)[1];
 await call('/register','POST',{name:'Pending Test',mobile:'09123456002',password});assert.equal((await call('/login','POST',{mobile:'09123456002',password})).status,403);
 for(const mobile of ['09123456003','09123456004'])assert.equal((await call('/register','POST',{name:'Resident Test',role:'resident',mobile,password})).status,201);
 const resident=(await call('/login','POST',{mobile:'09123456003',password})).data.token,other=(await call('/login','POST',{mobile:'09123456004',password})).data.token;
 assert.equal((await call('/personnel','GET',null,resident)).status,403);
 assert.equal((await call('/complaints','POST',{},resident)).status,400);
 const created=await call('/complaints','POST',{category:'Noise',fullName:'Resident Test',contact:'09123456003',address:'Test address',purok:'Test purok',date:'2026-12-10',time:'09:00',location:'Test location',people:'',description:'Synthetic complaint for an isolated in-memory test.'},resident);assert.equal(created.status,201);const id=created.data.id;
 assert.equal((await call('/complaints/'+id,'GET',null,other)).status,403);
 assert.equal((await call('/complaints','GET',null,other)).data.length,0);
 assert.equal((await call('/complaints/'+id,'PATCH',{status:'Resolved'},resident)).status,403);
 assert.equal((await call('/complaints/'+id,'PATCH',{status:'Resolved'},officer)).status,400);
 const updated=await call('/complaints/'+id,'PATCH',{status:'Under Review',assigned:officerLogin.data.user.id,priority:'High',note:'Review started'},officer);assert.equal(updated.data.status,'Under Review');assert.equal(updated.data.history.length,2);
 await call('/complaints/'+id+'/messages','POST',{text:'Please provide a time for mediation.'},officer);
 const requested=await call('/complaints/'+id+'/requests','POST',{type:'Mediation',reason:'Please schedule a meeting.'},resident);const requestId=requested.data.requests[0].id;
 const decision=await call('/complaints/'+id+'/decisions','POST',{id:requestId,status:'Approved',note:'Visit the barangay office to arrange a time.'},officer);assert.equal(decision.data.requests[0].status,'Approved');assert.equal(decision.data.messages.length,1);
 assert.equal((await call('/complaints/'+id+'/decisions','POST',{id:requestId,status:'Declined',note:'Duplicate'},officer)).status,400);
 const resolved=await call('/complaints/'+id,'PATCH',{status:'Resolved',assigned:officerLogin.data.user.id,note:'Concern addressed after mediation'},officer);assert.equal(resolved.data.status,'Resolved');
 assert.ok((await call('/notifications','GET',null,resident)).data.length>=3);
 await call('/notifications/read','POST',{},resident);assert.ok((await call('/notifications','GET',null,resident)).data.every(n=>n.seen));
 const pending=(await call('/personnel','GET',null,officer)).data.find(p=>!p.approved);await call('/approve','POST',{id:pending.id},officer);assert.equal((await call('/login','POST',{mobile:'09123456002',password})).status,200);
 assert.equal((await call('/profile','PATCH',{name:'Updated Resident',address:'Updated address',email:'test@example.invalid'},resident)).status,200);
 assert.equal((await call('/me','GET',null,resident)).data.name,'Updated Resident');
 assert.equal((await call('/password','POST',{current:password,password:'Updated-test-password'},resident)).status,200);
 assert.equal((await call('/login','POST',{mobile:'09123456003',password})).status,401);
 await call('/logout','POST',{},resident);assert.equal((await call('/me','GET',null,resident)).status,401);
});
