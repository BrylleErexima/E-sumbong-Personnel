import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from '../dist/server/index.js';

function fixtureDB(){const db=new DatabaseSync(':memory:');db.exec(readFileSync('drizzle/0000_initial.sql','utf8'));db.prepare('INSERT INTO users VALUES(?,?,?,?,?,?,?,?,?)').run('officer','09123456789','unused','unused','Test Officer','','','personnel',1);db.prepare('INSERT INTO sessions VALUES(?,?,?)').run('test-session','officer',Date.now()+60000);return {prepare(sql){return{bind(...args){return{async first(){return db.prepare(sql).get(...args)||null},async all(){return{results:db.prepare(sql).all(...args)}},async run(){return db.prepare(sql).run(...args)}}}}}}}
const str=stringValue=>({stringValue}),map=fields=>({mapValue:{fields}});
const fixture=()=>({name:'projects/test/databases/(default)/documents/complaints/mobile-case',createTime:'2026-12-10T01:00:00Z',updateTime:'2026-12-10T01:00:00Z',fields:{referenceNumber:str('BC-MOBILE-TEST'),category:str('Noise'),description:str('Synthetic mobile complaint'),status:str('review'),resident:map({name:str('Synthetic Resident'),contactNumber:str('09123456789'),address:str('Synthetic address'),purok:str('Purok test')}),incident:map({date:{timestampValue:'2026-12-09T00:00:00Z'},time:str('10:15'),location:str('Synthetic location'),latitude:{doubleValue:7.9},longitude:{doubleValue:125.1}}),answers:map({'How often?':str('Daily')}),evidence:{arrayValue:{values:[map({type:str('image'),path:str('/phone/local/photo.jpg'),storagePath:str('users/resident-1/complaints/mobile-case/evidence/0-image.jpg'),caption:str('Synthetic evidence')})]}},submittedAt:{timestampValue:'2026-12-10T01:00:00Z'}}});

test('mobile Firestore records appear in personnel API, updates preserve mobile fields, and conflicts fail',async()=>{
 let doc=fixture(),patches=[];
 const env={DB:fixtureDB(),FIRESTORE_PROJECT:'test',FIRESTORE_LAYOUT:'legacy',FIREBASE_STORAGE_BUCKET:'test-bucket',FIRESTORE_ACCESS_TOKEN:'test-authorized-server',FIRESTORE_FETCH:async(input,options)=>{const url=new URL(input);if(url.hostname==='firebasestorage.googleapis.com')return new Response('synthetic-file',{headers:{'Content-Type':'image/jpeg'}});if(options.method==='PATCH'){patches.push({url,body:JSON.parse(options.body)});if(url.searchParams.get('currentDocument.updateTime')!==doc.updateTime)return new Response('{}',{status:412});doc={...doc,fields:{...doc.fields,...JSON.parse(options.body).fields},updateTime:new Date().toISOString()};return Response.json(doc)}return Response.json(url.pathname.endsWith('/complaints')?{documents:[doc]}:doc)}};
 async function call(path,method='GET',data){const r=await worker.fetch(new Request('http://test/api'+path,{method,headers:{Authorization:'Bearer test-session','Content-Type':'application/json'},...(data?{body:JSON.stringify(data)}:{})}),env);return{status:r.status,data:await r.json()}}
 const connected=await call('/connection');assert.equal(connected.data.source,'firestore');
 const evidenceResponse=await worker.fetch(new Request('http://test/api/complaints/mobile-case/evidence/0',{headers:{Authorization:'Bearer test-session'}}),env);assert.equal(evidenceResponse.status,200);assert.equal(await evidenceResponse.text(),'synthetic-file');
 const list=await call('/complaints');assert.equal(list.status,200);assert.equal(list.data.length,1);const c=list.data[0];assert.equal(c.source,'mobile');assert.equal(c.fullName,'Synthetic Resident');assert.equal(c.contact,'09123456789');assert.equal(c.status,'Under Review');assert.equal(c.answers['How often?'],'Daily');assert.equal(c.evidence[0].path,'/phone/local/photo.jpg');assert.equal(c.date,'2026-12-09');assert.deepEqual(c.coordinates,{latitude:7.9,longitude:125.1});
 const before=structuredClone(doc.fields.resident);
 const updated=await call('/complaints/mobile-case','PATCH',{status:'For Verification',assigned:'officer',priority:'High',note:'Investigation started'});assert.equal(updated.status,200);assert.equal(doc.fields.status.stringValue,'For Verification');assert.deepEqual(doc.fields.resident,before);assert.deepEqual(patches[0].url.searchParams.getAll('updateMask.fieldPaths'),['status','personnel','completedTaskIds','residentMessages','updatedAt']);assert.equal(patches[0].body.fields.resident,undefined);
 const reply=await call('/complaints/mobile-case/messages','POST',{text:'Please coordinate with the office.'});assert.equal(reply.status,200);assert.equal(doc.fields.personnel.mapValue.fields.messages.arrayValue.values.length,1);
 assert.equal((await call('/complaints/mobile-case')).data.status,'For Verification');
 env.FIRESTORE_FETCH=async()=>new Response('{}',{status:403});assert.equal((await call('/complaints')).status,503);
 env.FIRESTORE_FETCH=async(input,options)=>options.method==='PATCH'?new Response('{}',{status:412}):Response.json(doc);
 assert.equal((await call('/complaints/mobile-case','PATCH',{status:'Resolved',note:'Done'})).status,409);
});

test('Firestore list follows pagination without discarding records',async()=>{
 let pages=0;const doc=fixture();const env={DB:fixtureDB(),FIRESTORE_PROJECT:'test',FIRESTORE_LAYOUT:'legacy',FIRESTORE_ACCESS_TOKEN:'test-authorized-server',FIRESTORE_FETCH:async(input)=>{pages++;const next=new URL(input).searchParams.get('pageToken');return Response.json(next?{documents:[{...doc,name:doc.name+'-2'}]}:{documents:[doc],nextPageToken:'next'})}};
 const response=await worker.fetch(new Request('http://test/api/complaints',{headers:{Authorization:'Bearer test-session'}}),env);assert.equal(response.status,200);assert.equal((await response.json()).length,2);assert.equal(pages,2);
});
