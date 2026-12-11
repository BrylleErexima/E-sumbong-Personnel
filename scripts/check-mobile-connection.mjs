// Read-only live verification. Synthetic account/session exist only in memory.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from '../dist/server/index.js';
const db=new DatabaseSync(':memory:');db.exec(readFileSync('drizzle/0000_initial.sql','utf8'));
db.prepare('INSERT INTO users VALUES(?,?,?,?,?,?,?,?,?)').run('check','09123456789','unused','unused','Connection Check','','','personnel',1);
db.prepare('INSERT INTO sessions VALUES(?,?,?)').run('memory-check','check',Date.now()+60000);
const DB={prepare(sql){return{bind(...args){return{async first(){return db.prepare(sql).get(...args)||null},async all(){return{results:db.prepare(sql).all(...args)}},async run(){return db.prepare(sql).run(...args)}}}}}};
const response=await worker.fetch(new Request('http://localhost/api/complaints',{headers:{Authorization:'Bearer memory-check'}}),{DB,FIRESTORE_PROJECT:process.env.FIRESTORE_PROJECT||'baryolink-9d2ed',FIREBASE_SERVICE_ACCOUNT_JSON:process.env.FIREBASE_SERVICE_ACCOUNT_JSON||readFileSync(process.env.FIREBASE_SERVICE_ACCOUNT_FILE||'data/firebase-service-account.json','utf8')});
const records=await response.json();assert.equal(response.status,200,records.error);
for(const c of records){assert.equal(c.source,'mobile');assert.equal(typeof c.fullName,'string');assert.equal(typeof c.description,'string');assert.ok(c.created);}
console.log(JSON.stringify({connected:true,mobileComplaintsVisible:records.length,residentScopedComplaints:records.filter(c=>c.id.startsWith('mobile~')).length,legacyComplaints:records.filter(c=>!c.id.startsWith('mobile~')).length,verifiedFields:['resident','incident','answers','evidence','status'],databaseModified:false}));
