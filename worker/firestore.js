function decodeFirestore(v){if('nullValue'in v)return null;if('stringValue'in v)return v.stringValue;if('bytesValue'in v)return v.bytesValue;if('timestampValue'in v)return v.timestampValue;if('integerValue'in v)return Number(v.integerValue);if('doubleValue'in v)return v.doubleValue;if('booleanValue'in v)return v.booleanValue;if('mapValue'in v)return Object.fromEntries(Object.entries(v.mapValue.fields||{}).map(([k,x])=>[k,decodeFirestore(x)]));if('arrayValue'in v)return(v.arrayValue.values||[]).map(decodeFirestore);if('geoPointValue'in v)return v.geoPointValue;return null;}
function encodeFirestore(v){if(v==null)return{nullValue:null};if(typeof v==='boolean')return{booleanValue:v};if(typeof v==='number')return Number.isInteger(v)?{integerValue:String(v)}:{doubleValue:v};if(typeof v==='string')return{stringValue:v};if(Array.isArray(v))return{arrayValue:{values:v.map(encodeFirestore)}};return{mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,encodeFirestore(x)]))}};}
function base64url(value){const bytes=typeof value==='string'?new TextEncoder().encode(value):new Uint8Array(value);return btoa(Array.from(bytes,x=>String.fromCharCode(x)).join('')).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');}
function decodeCaseKey(value){try{return new TextDecoder().decode(Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')),x=>x.charCodeAt(0)));}catch{fail('Invalid mobile complaint reference.',400);}}
const firebaseKeys={value:null,expires:0};
async function verifyResidentToken(token,project){
 if(!token)fail('Sign in with your resident account.',401);
 if(!firebaseKeys.value||firebaseKeys.expires<Date.now()){
  const response=await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com',{signal:AbortSignal.timeout(10000)});
  if(!response.ok)fail('Resident authentication is temporarily unavailable.',503);
  firebaseKeys.value=await response.json();firebaseKeys.expires=Date.now()+3600000;
 }
 const parts=token.split('.');if(parts.length!==3)fail('Invalid resident session.',401);
 const decode=value=>JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))));
 let header,claims;try{header=decode(parts[0]);claims=decode(parts[1]);}catch{fail('Invalid resident session.',401);}
 const jwk=firebaseKeys.value.keys.find(key=>key.kid===header.kid&&key.alg==='RS256');
 if(!jwk||header.alg!=='RS256')fail('Invalid resident session.',401);
 const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
 const valid=await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,Uint8Array.from(atob(parts[2].replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0)),new TextEncoder().encode(parts[0]+'.'+parts[1]));
 const seconds=Math.floor(Date.now()/1000);
 if(!valid||claims.aud!==project||claims.iss!==`https://securetoken.google.com/${project}`||!claims.sub||claims.exp<=seconds||claims.iat>seconds||claims.auth_time>seconds||!claims.user_id)fail('Resident session expired. Sign in again.',401);
 return{uid:claims.user_id,name:claims.name||claims.phone_number||'Resident',role:'firebase-resident'};
}
async function firebaseAuthorization(env){
 if(env.FIRESTORE_ACCESS_TOKEN)return'Bearer '+env.FIRESTORE_ACCESS_TOKEN;
 if(typeof env.FIRESTORE_ACCESS_TOKEN_PROVIDER==='function'){
  let token;try{token=await env.FIRESTORE_ACCESS_TOKEN_PROVIDER();}catch{fail('The Firebase integration account could not authenticate. Check FIRESTORE_INTEGRATION_PASSWORD and Firebase Email/Password sign-in.',503);}
  if(token)return'Bearer '+token;
  fail('Firebase did not return an access token. Check the integration account configuration.',503);
 }
 fail('Firebase complaint sync is disabled. Configure the personnel integration account in the local .env file.',503);
}
function mobileStatus(v){return({review:'Under Review',verify:'For Verification',resolved:'Resolved',submitted:'Submitted',progress:'In Progress'})[v]||(statuses.includes(v)?v:'Under Review');}
function incidentDate(v){if(!v)return'';const d=new Date(v);if(Number.isNaN(d.getTime()))return String(v);return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);}
function mobileCategory(label,description){
 const rules={Noise:['noise|noisy|loud|music|karaoke|videoke|shouting|barking','ingay|maingay|malakas na tugtog|kasaba|saba|banha'],'Garbage / Cleanliness':['garbage|rubbish|trash|waste|litter|dumping|sewage|sanitation','drain|drains|drainage|sewer|sewers|uncollected|basura|kanal'],'Property Disputes':['boundary|boundaries|encroachment|encroaching|encroached|trespassing','property dispute|land dispute|ownership dispute|right of way|fence dispute','property damage|damaged my property|damaged our property','fence|land ownership|blocked access|disputed lot|disputed land','hangganan|lupa|bakod|yuta|koral'],Safety:['unsafe|hazard|hazards|danger|dangerous|threat|threats|threatening','violence|assault|weapon|weapons|fire|streetlight|streetlights','theft|stealing|robbery|harassment|attacking|attack','exposed wire|exposed wires|live wire|broken glass|open manhole','panganib|delikado|hulga|sunog']};
 const raw=String(label||'Other').trim(),lower=raw.toLowerCase();if(lower==='public safety')return'Safety';if(lower==='garbage')return'Garbage / Cleanliness';const known=Object.keys(rules).find(k=>k.toLowerCase()===lower);if(known)return known;if(lower!=='other'&&!lower.startsWith('other:'))return'Other';
 const text=(raw.includes(':')?raw.slice(raw.indexOf(':')+1)+'\n':'')+description,normalized=text.toLowerCase().replace(/[^a-z0-9\s]/g,' ').replace(/\s+/g,' ').trim(),scores={};for(const[category,patterns]of Object.entries(rules)){let score=0;for(const pattern of patterns)for(const match of normalized.matchAll(new RegExp('\\b(?:'+pattern+')\\b','g')))if(!/\b(?:not|no|without|hindi|walang|dili)\s+(?:very\s+)?$/.test(normalized.slice(0,match.index)))score++;scores[category]=score;}const best=Math.max(...Object.values(scores));return best?['Safety','Property Disputes','Garbage / Cleanliness','Noise'].find(c=>scores[c]===best):'Other';
}
function mergeById(primary,secondary){
 const byId=new Map(),withoutId=[];
 for(const value of [...(Array.isArray(primary)?primary:[]),...(Array.isArray(secondary)?secondary:[])]){
  if(!value||typeof value!=='object'||Array.isArray(value))continue;
  const item={...value},id=String(item.id||'');
  if(id)byId.set(id,{...byId.get(id),...item});else withoutId.push(item);
 }
 return[...byId.values(),...withoutId];
}
function mobileComplaint(doc){
 const raw=Object.fromEntries(Object.entries(doc.fields||{}).map(([k,v])=>[k,decodeFirestore(v)])),path=doc.name.split('/documents/')[1],segments=path.split('/'),scoped=segments[0]==='users',resident=raw.resident||{},incident=raw.incident||{},management=raw.personnel||{};
 const staffMessages=Array.isArray(management.messages)?management.messages:[];
 const residentMessages=mergeById(raw.residentMessages,staffMessages.filter(message=>message&&typeof message==='object'&&['resident','firebase-resident'].includes(message.role)));
 const residentRequests=mergeById(raw.residentRequests||raw.requests,[]);
 const c={id:scoped?'mobile~'+base64url(path):segments.at(-1),referenceNumber:raw.referenceNumber||segments.at(-1),source:'mobile',ownerId:scoped?segments[1]:raw.ownerId||null,category:mobileCategory(raw.category,raw.description||''),submittedCategory:raw.category||'Other',description:raw.description||'',fullName:resident.name||'',contact:resident.contactNumber||'',address:resident.address||'',purok:resident.purok||'',date:incidentDate(incident.date),time:incident.time||'',location:incident.location||'',people:incident.people||raw.people||'',coordinates:incident.latitude!=null&&incident.longitude!=null?{latitude:incident.latitude,longitude:incident.longitude}:null,answers:raw.answers||{},evidence:raw.evidence||[],created:raw.submittedAt||doc.createTime,status:mobileStatus(raw.status),assigned:management.assigned||'',priority:management.priority||'Normal',history:management.history||[{text:'Complaint submitted from resident mobile app',date:raw.submittedAt||doc.createTime}],residentMessages,messages:mergeById(residentMessages,staffMessages),requests:mergeById(residentRequests,management.requests),completedTaskIds:raw.completedTaskIds||[],tasks:(management.tasks||[]).map(task=>(raw.completedTaskIds||[]).includes(task.id)?{...task,status:'Completed'}:task),updated:raw.updatedAt||doc.updateTime};
 Object.defineProperties(c,{firestoreVersion:{value:doc.updateTime},firestorePath:{value:path},firestoreManagement:{value:management}});return c;
}
class MobileComplaintStore{
 constructor(env){this.env=env;this.collection=env.FIRESTORE_COLLECTION||'complaints';this.layout=env.FIRESTORE_LAYOUT||'resident';this.root=`https://firestore.googleapis.com/v1/projects/${encodeURIComponent(env.FIRESTORE_PROJECT)}/databases/${encodeURIComponent(env.FIRESTORE_DATABASE||'(default)')}/documents`;this.fetch=env.FIRESTORE_FETCH||fetch;}
 validPath(path){return new RegExp('^(users/[^/]+/)?'+this.collection+'/[^/]+$').test(path);}
 async request(url,options={}){const authorization=await firebaseAuthorization(this.env);const response=await this.fetch(url,{...options,headers:{'Content-Type':'application/json',Authorization:authorization,...options.headers},signal:AbortSignal.timeout(15000)}).catch(()=>fail('The mobile complaint database is unavailable. Please retry.',503));if(response.status===404&&(!options.method||options.method==='GET'))return null;if(response.status===409||response.status===412)fail('This mobile case changed in another session. Reopen it and try again.',409);if(!response.ok)fail(response.status===403?'Firestore denied access. Publish the workspace firestore.rules and check the integration account.':response.status===401?'The Firebase session was rejected. Restart the personnel server and check its integration account.':'The mobile complaint database could not complete this request.',503);return response.status===204?null:response.json();}
 normalize(doc){const path=doc.name?.split('/documents/')[1];if(!path||!this.validPath(path))fail('Unexpected mobile complaint document path.',503);return mobileComplaint(doc);}
 async list(){const records=[];if(this.layout==='legacy'){let token;do{const url=new URL(this.root+'/'+this.collection);url.searchParams.set('pageSize','300');if(token)url.searchParams.set('pageToken',token);const result=await this.request(url);records.push(...(result?.documents||[]).map(d=>this.normalize(d)));token=result?.nextPageToken;}while(token);}else{let cursor;do{const query={from:[{collectionId:this.collection,allDescendants:true}],orderBy:[{field:{fieldPath:'__name__'},direction:'ASCENDING'}],limit:300};if(cursor)query.startAt={values:[{referenceValue:cursor}],before:false};const result=await this.request(this.root+':runQuery',{method:'POST',body:JSON.stringify({structuredQuery:query})});const docs=(result||[]).filter(r=>r.document).map(r=>r.document);records.push(...docs.map(d=>this.normalize(d)));cursor=docs.length===300?docs.at(-1).name:null;}while(cursor);}return records.sort((a,b)=>b.created.localeCompare(a.created));}
 async get(id){const path=id.startsWith('mobile~')?decodeCaseKey(id.slice(7)):this.collection+'/'+id;if(!this.validPath(path))fail('Invalid mobile complaint reference.',400);const doc=await this.request(this.root+'/'+path.split('/').map(encodeURIComponent).join('/'));return doc?this.normalize(doc):null;}
 async downloadEvidence(path){
  if(!this.env.FIREBASE_STORAGE_BUCKET||!/^users\/[^/]+\/complaints\/[^/]+\/evidence\/[^/]+$/.test(path))fail('Invalid mobile evidence reference.',400);
  const url='https://firebasestorage.googleapis.com/v0/b/'+encodeURIComponent(this.env.FIREBASE_STORAGE_BUCKET)+'/o/'+encodeURIComponent(path)+'?alt=media';
  const authorization=await firebaseAuthorization(this.env);
  const response=await this.fetch(url,{headers:{Authorization:authorization},signal:AbortSignal.timeout(30000)}).catch(()=>fail('The mobile evidence file is unavailable. Please retry.',503));
  if(response.status===404)fail('Evidence file not found.',404);
  if(!response.ok)fail('The mobile evidence file could not be opened.',503);
  return response;
 }
 async save(c){
  if(!this.validPath(c.firestorePath)||!c.firestoreVersion)fail('Invalid mobile complaint record.',400);
  const residentMessageIds=new Set((c.residentMessages||[]).map(message=>String(message.id||'')).filter(Boolean));
  const staffMessages=(c.messages||[]).filter(message=>!['resident','firebase-resident'].includes(message.role)&&(!message.id||!residentMessageIds.has(String(message.id))));
  const existingRequestIds=new Set((c.firestoreManagement.requests||[]).map(request=>String(request.id||'')).filter(Boolean));
  const staffRequests=(c.requests||[]).filter(request=>!request.id||existingRequestIds.has(String(request.id))||request.status!=='Pending');
  const url=new URL(this.root+'/'+c.firestorePath.split('/').map(encodeURIComponent).join('/'));
  for(const field of['status','personnel','completedTaskIds','residentMessages','updatedAt'])url.searchParams.append('updateMask.fieldPaths',field);
  url.searchParams.set('currentDocument.updateTime',c.firestoreVersion);
  await this.request(url,{method:'PATCH',body:JSON.stringify({fields:{status:encodeFirestore(c.status),personnel:encodeFirestore({...c.firestoreManagement,assigned:c.assigned,priority:c.priority,history:c.history,messages:staffMessages,requests:staffRequests,tasks:c.tasks}),completedTaskIds:encodeFirestore(c.completedTaskIds||[]),residentMessages:encodeFirestore(c.residentMessages||[]),updatedAt:{timestampValue:now()}}})});
 }
}
function verificationRequest(doc,includeImage=false){const path=doc.name.split('/documents/')[1],segments=path.split('/'),raw=Object.fromEntries(Object.entries(doc.fields||{}).map(([k,v])=>[k,decodeFirestore(v)]));return{id:'verification~'+base64url(path),ownerId:segments[1],fullName:raw.fullName||'',contact:raw.contact||'',address:raw.address||'',documentType:raw.documentType||'',fileName:raw.fileName||'',contentType:raw.contentType||'',status:raw.status||'Pending Review',submittedAt:raw.submittedAt||doc.createTime,certified:raw.certified===true,...(includeImage&&raw.idImage?{imageData:`data:${raw.contentType||'image/jpeg'};base64,${raw.idImage}`}:{}),firestorePath:path,firestoreVersion:doc.updateTime};}
class VerificationStore{
 constructor(env){this.env=env;this.root=`https://firestore.googleapis.com/v1/projects/${encodeURIComponent(env.FIRESTORE_PROJECT)}/databases/${encodeURIComponent(env.FIRESTORE_DATABASE||'(default)')}/documents`;this.fetch=env.FIRESTORE_FETCH||fetch;}
 async request(url,options={}){const authorization=await firebaseAuthorization(this.env);const response=await this.fetch(url,{...options,headers:{'Content-Type':'application/json',Authorization:authorization,...options.headers},signal:AbortSignal.timeout(15000)}).catch(()=>fail('The mobile account database is unavailable. Please retry.',503));if(response.status===404&&(!options.method||options.method==='GET'))return null;if(response.status===409||response.status===412)fail('This verification request changed in another session. Refresh it and try again.',409);if(!response.ok)fail(response.status===403?'Firestore denied access. Publish the workspace firestore.rules and check the integration account.':response.status===401?'The Firebase session was rejected. Restart the personnel server and check its integration account.':'The mobile account database could not complete this request.',503);return response.status===204?null:response.json();}
 decode(id){const path=id.startsWith('verification~')?decodeCaseKey(id.slice(13)):id;if(!/^users\/[^/]+\/verificationRequests\/current$/.test(path))fail('Invalid verification request reference.',400);return path;}
 async list(){
  const pending=[];
  let cursor;
  do {
   // Query document names (built-in index); never download ID photos for the queue.
   const query={from:[{collectionId:'verificationRequests',allDescendants:true}],
    select:{fields:['fullName','documentType','status','submittedAt'].map(fieldPath=>({fieldPath}))},
    orderBy:[{field:{fieldPath:'__name__'},direction:'ASCENDING'}],limit:300};
   if(cursor)query.startAt={values:[{referenceValue:cursor}],before:false};
   const rows=await this.request(this.root+':runQuery',{method:'POST',body:JSON.stringify({structuredQuery:query})});
   const docs=rows.flatMap(row=>row.document?[row.document]:[]);
   for(const doc of docs){
    const path=doc.name.split('/documents/')[1];
    if(/^users\/[^/]+\/verificationRequests\/current$/.test(path)&&doc.fields?.status?.stringValue==='Pending Review')pending.push(verificationRequest(doc));
   }
   cursor=docs.length===300?docs.at(-1).name:null;
  } while(cursor);
  return pending.sort((a,b)=>String(b.submittedAt).localeCompare(String(a.submittedAt)));
 }
 async get(id){const path=this.decode(id),doc=await this.request(this.root+'/'+path.split('/').map(encodeURIComponent).join('/'));if(!doc)return null;const item=verificationRequest(doc,true),userDoc=await this.request(this.root+'/users/'+encodeURIComponent(item.ownerId));if(userDoc)item.user=Object.fromEntries(Object.entries(userDoc.fields||{}).map(([k,v])=>[k,decodeFirestore(v)]));return item;}
 async review(item,status,reviewer,note,version){
  if(item.status!=='Pending Review'||version!==item.firestoreVersion)fail('This request has changed. Reopen it before reviewing.',409);
  const base=new URL(this.root).pathname.slice('/v1/'.length);
  const requestFields={status:encodeFirestore(status),reviewedAt:{timestampValue:now()},reviewedBy:encodeFirestore(reviewer),reviewNote:encodeFirestore(note)};
  const writes=[
   {update:{name:base+'/'+item.firestorePath,fields:requestFields},updateMask:{fieldPaths:Object.keys(requestFields)},currentDocument:{updateTime:version}},
   {update:{name:base+'/users/'+item.ownerId,fields:{isVerified:encodeFirestore(status==='Approved')}},updateMask:{fieldPaths:['isVerified']},currentDocument:{exists:true}}
  ];
  await this.request(this.root+':commit',{method:'POST',body:JSON.stringify({writes})});
 }
}
