import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from '../dist/server/index.js';
function database(){const db=new DatabaseSync(':memory:');db.exec(readFileSync('drizzle/0000_initial.sql','utf8'));return{db,DB:{prepare(sql){return{bind(...args){return{async first(){return db.prepare(sql).get(...args)||null},async all(){return{results:db.prepare(sql).all(...args)}},async run(){return db.prepare(sql).run(...args)}}}}}}};}
async function call(env,path,method='GET',body,cookie){const r=await worker.fetch(new Request('http://test/api'+path,{method,headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})}),env);return{status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};}
const str=stringValue=>({stringValue}),map=fields=>({mapValue:{fields}});
function mobileDoc(owner,description='Karaoke late at night'){return{name:`projects/test/databases/(default)/documents/users/${owner}/complaints/BC-SAME`,createTime:'2026-12-10T08:00:00Z',updateTime:'2026-12-11T01:00:00Z',fields:{ownerId:str(owner),referenceNumber:str('BC-SAME'),category:str('Other'),description:str(description),resident:map({name:str('Synthetic '+owner),contactNumber:str('+639123456789')}),incident:map({date:{timestampValue:'2026-12-09T16:00:00Z'}}),submittedAt:{timestampValue:'2026-12-10T08:00:00Z'},status:str('For Verification')}};}
async function login(env){const password='Test-password-123';await call(env,'/register','POST',{name:'Test Personnel',mobile:'09123456789',password});return(await call(env,'/login','POST',{mobile:'09123456789',password})).cookie;}

test('all personnel registrations sign in immediately, including previous pending accounts and +63 numbers',async()=>{
 const {DB,db}=database(),env={DB};const password='Test-password-123';
 for(const mobile of['09123456789','09123456780']){const created=await call(env,'/register','POST',{name:'Officer',mobile,password});assert.equal(created.status,201);assert.match(created.data.message,/sign in/);assert.equal((await call(env,'/login','POST',{mobile,password})).status,200);}
 db.prepare('UPDATE users SET approved=0 WHERE mobile=?').run('09123456780');
 assert.equal((await call(env,'/login','POST',{mobile:'+63 912 345 6780',password:'wrong'})).status,401);
 assert.equal(db.prepare('SELECT approved FROM users WHERE mobile=?').get('09123456780').approved,0);
 assert.equal((await call(env,'/login','POST',{mobile:'+63 912 345 6780',password})).status,200);
 assert.equal(db.prepare('SELECT approved FROM users WHERE mobile=?').get('09123456780').approved,1);
 assert.equal((await call(env,'/register','POST',{name:'Duplicate',mobile:'+639123456789',password})).status,409);
});

test('resident-owned complaints use distinct case keys and write to the original owner path',async()=>{
 const {DB}=database(),docs=[mobileDoc('resident-A'),mobileDoc('resident-B','Uncollected basura')];let patch;
 const env={DB,FIRESTORE_PROJECT:'test',FIRESTORE_ACCESS_TOKEN:'test-server-credential',FIRESTORE_FETCH:async(input,options)=>{assert.equal(options.headers.Authorization,'Bearer test-server-credential');const url=new URL(input);if(url.pathname.endsWith(':runQuery')){const query=JSON.parse(options.body).structuredQuery;assert.equal(query.from[0].allDescendants,true);return Response.json(docs.map(document=>({document})));}const doc=docs.find(d=>url.pathname.includes('/users/'+d.fields.ownerId.stringValue+'/'));if(!doc)return new Response('{}',{status:404});if(options.method==='PATCH'){patch={url,body:JSON.parse(options.body)};doc.fields={...doc.fields,...patch.body.fields};}return Response.json(doc);}};
 const cookie=await login(env);const list=await call(env,'/complaints','GET',null,cookie);assert.equal(list.status,200);assert.equal(list.data.length,2);const a=list.data.find(c=>c.ownerId==='resident-A'),b=list.data.find(c=>c.ownerId==='resident-B');assert.notEqual(a.id,b.id);assert.equal(a.referenceNumber,b.referenceNumber);assert.equal(a.date,'2026-12-10');assert.equal(a.status,'For Verification');assert.equal(a.category,'Noise');assert.equal(b.category,'Garbage / Cleanliness');
 assert.equal((await call(env,'/complaints/'+a.id,'PATCH',{status:'In Progress'},cookie)).status,400);
 const result=await call(env,'/complaints/'+a.id,'PATCH',{status:'Under Review',note:'Verifying evidence'},cookie);assert.equal(result.status,200);assert.ok(patch.url.pathname.endsWith('/users/resident-A/complaints/BC-SAME'));assert.deepEqual(patch.url.searchParams.getAll('updateMask.fieldPaths'),['status','personnel','updatedAt']);assert.equal(patch.body.fields.ownerId,undefined);assert.equal(patch.body.fields.description,undefined);assert.equal(docs[1].fields.status.stringValue,'For Verification');
 const bad='mobile~'+Buffer.from('users/resident-A').toString('base64url');assert.equal((await call(env,'/complaints/'+bad,'GET',null,cookie)).status,400);
});

test('missing Firebase server credentials do not prevent personnel registration or login',async()=>{
 const {DB}=database(),env={DB,FIRESTORE_PROJECT:'test',FIRESTORE_FETCH:async()=>{throw Error('Must not call Firebase anonymously')}};
 const cookie=await login(env);assert.ok(cookie);assert.equal((await call(env,'/me','GET',null,cookie)).status,200);const records=await call(env,'/complaints','GET',null,cookie);assert.equal(records.status,200);assert.deepEqual(records.data,[]);
});

test('collection-group pagination retains every scoped record',async()=>{
 const {DB}=database();let count=0;
 const env={DB,FIRESTORE_PROJECT:'test',FIRESTORE_ACCESS_TOKEN:'test',FIRESTORE_FETCH:async(input,options)=>{const q=JSON.parse(options.body).structuredQuery;count++;if(count===1)return Response.json(Array.from({length:300},(_,i)=>({document:mobileDoc('resident-'+String(i).padStart(3,'0'))})));assert.equal(q.startAt.before,false);assert.ok(q.startAt.values[0].referenceValue.includes('resident-299'));return Response.json([{document:mobileDoc('resident-300')}]);}};
 const cookie=await login(env);const result=await call(env,'/complaints','GET',null,cookie);assert.equal(result.status,200);assert.equal(result.data.length,301);assert.equal(count,2);
});

test('reviewing a mobile verification atomically updates only the matching resident', async () => {
  const {DB} = database();
  const name = 'projects/test/databases/(default)/documents/users/alice';
  const request = {name: name + '/verificationRequests/current', updateTime: '2026-12-13T01:00:00Z',
    fields: {status: str('Pending Review'), fullName: str('Test resident')}};
  const commits = [];
  const env = {DB, FIRESTORE_PROJECT:'test', FIRESTORE_ACCESS_TOKEN:'test',
    FIRESTORE_FETCH: async (input, options) => {
      const url = String(input);
      if (url.endsWith(':runQuery')) {
        const query = JSON.parse(options.body).structuredQuery;
        assert.equal(query.from[0].collectionId, 'verificationRequests');
        assert.ok(!query.select.fields.some(field => field.fieldPath === 'idImage'));
        return Response.json([{document:request}]);
      }
      if (url.endsWith(':commit')) {
        commits.push(JSON.parse(options.body).writes);
        return Response.json({});
      }
      return Response.json(url.endsWith('/current') ? request : {name, fields:{}});
    }};
  const cookie = await login(env);
  assert.equal((await call(env, '/verifications', 'GET', null, cookie)).status, 403);
  env.VERIFICATION_REVIEWER_IDS = (await call(env, '/me', 'GET', null, cookie)).data.id;
  const queue = await call(env, '/verifications', 'GET', null, cookie);
  assert.equal(queue.status, 200);
  const endpoint = '/verifications/' + queue.data[0].id;
  const review = (status, version) => call(env, endpoint, 'PATCH', {status, version, note:'Reviewed'}, cookie);
  assert.equal((await review('Approved','stale')).status, 409);
  for (const decision of ['Approved','Rejected']) {
    assert.equal((await review(decision,request.updateTime)).status, 200);
    const [requestWrite, profileWrite] = commits.at(-1);
    assert.equal(requestWrite.update.name, request.name);
    assert.equal(requestWrite.currentDocument.updateTime, request.updateTime);
    assert.equal(requestWrite.update.fields.status.stringValue, decision);
    assert.equal(profileWrite.update.name, name);
    assert.equal(profileWrite.update.fields.isVerified.booleanValue, decision === 'Approved');
  }
  request.fields.status = str('Approved');
  assert.equal((await review('Rejected',request.updateTime)).status, 409);
  assert.equal(commits.length, 2);
});
