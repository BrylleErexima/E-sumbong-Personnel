/*ASSETS*/
/*FIRESTORE*/
const statuses=['Submitted','For Verification','Under Review','In Progress','Resolved'];
const mobileStatuses=['For Verification','Under Review','Resolved'];
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status})};
const uid=()=>crypto.randomUUID();const now=()=>new Date().toISOString();
async function hash(password,salt){const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:new TextEncoder().encode(salt),iterations:100000,hash:'SHA-256'},key,256);return Array.from(new Uint8Array(bits),x=>x.toString(16).padStart(2,'0')).join('');}
function clean(v,max=2000){return String(v??'').trim().slice(0,max)}
function normalizeMobile(v){let n=String(v||'').replace(/[\s()-]/g,'');if(n.startsWith('+63'))n='0'+n.slice(3);else if(n.startsWith('63'))n='0'+n.slice(2);return /^09\d{9}$/.test(n)?n:'';}
function publicUser(u){const {password,salt,...rest}=u;return rest}
export default {async fetch(request,env){try{
 const url=new URL(request.url),p=url.pathname,method=request.method,db=env.DB;
 const hasFirestore=env.FIRESTORE_PROJECT&&(env.FIRESTORE_ACCESS_TOKEN||env.FIRESTORE_ACCESS_TOKEN_PROVIDER);
 const mobileStore=hasFirestore?new MobileComplaintStore(env):null;
 const verificationStore=hasFirestore?new VerificationStore(env):null;
 if(!p.startsWith('/api/')){const asset=assets[p];if(asset?.type==='png')return new Response(Uint8Array.from(atob(asset.data),char=>char.charCodeAt(0)),{headers:{'Content-Type':'image/png','Cache-Control':'public, max-age=31536000','X-Content-Type-Options':'nosniff'}});return new Response(asset??'Not found',{status:asset?200:404,headers:{'Content-Type':p.endsWith('.css')?'text/css':p.endsWith('.js')?'text/javascript':'text/html','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'}})}
 if(method==='OPTIONS')return new Response(null,{status:204});
 const q=(sql,...args)=>db.prepare(sql).bind(...args);
 let body={};if(['POST','PATCH'].includes(method)){if(Number(request.headers.get('content-length'))>100000)fail('Request too large',413);try{body=await request.json()}catch{fail('Invalid JSON')}}
 if(p==='/api/register'&&method==='POST'){
  const mobile=normalizeMobile(body.mobile),name=clean(body.name,100),password=String(body.password||'');
  if(!/^09\d{9}$/.test(mobile)||!name||password.length<8||password.length>128)fail('Enter a name, valid 11-digit Philippine mobile number, and an 8–128 character password.');
  if(await q('SELECT id FROM users WHERE mobile=?',mobile).first())fail('This mobile number is already registered.',409);
  const role=body.role==='resident'?'resident':'personnel';const salt=uid(),id=uid();
  await q('INSERT INTO users (id,mobile,password,salt,name,email,address,role,approved) VALUES(?,?,?,?,?,?,?,?,?)',id,mobile,await hash(password,salt),salt,name,clean(body.email,200),clean(body.address,300),role,1).run();
  return json({message:'Account created. You can now sign in.'},201);
 }
 if(p==='/api/login'&&method==='POST'){
  const u=await q('SELECT * FROM users WHERE mobile=?',normalizeMobile(body.mobile)).first();
  if(!u||await hash(String(body.password||''),u.salt)!==u.password)fail('Incorrect mobile number or password.',401);
  // Existing pending accounts become active after a successful password check.
  if(!u.approved){await q('UPDATE users SET approved=1 WHERE id=?',u.id).run();u.approved=1;}
  const token=uid()+uid();await q('INSERT INTO sessions (token,user_id,expires) VALUES(?,?,?)',token,u.id,Date.now()+86400000).run();
  return new Response(JSON.stringify({user:publicUser(u),token:u.role==='resident'?token:undefined}),{headers:{'Content-Type':'application/json','Cache-Control':'no-store','Set-Cookie':`session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400${url.protocol==='https:'?'; Secure':''}`}});
 }
 const authorization=request.headers.get('authorization')||'';
 const token=authorization.replace(/^Bearer /,'')||request.headers.get('cookie')?.match(/(?:^|; )session=([^;]+)/)?.[1];
 let user=token?await q('SELECT u.* FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.token=? AND s.expires>?',token,Date.now()).first():null;
 if(!user&&authorization.startsWith('Bearer ')&&mobileStore)user=await verifyResidentToken(token,env.FIRESTORE_PROJECT);
 if(!user)fail('Please sign in.',401);
 if(method!=='GET'&&request.headers.get('origin')&&request.headers.get('origin')!==url.origin)fail('Cross-origin write rejected.',403);
 const officer=()=>{if(user.role!=='personnel')fail('Personnel access required.',403)};
 async function notify(userId,id,title){await q('INSERT INTO notifications VALUES(?,?,?,?,?,0)',uid(),userId,id,title,now()).run()}
 async function record(id){if(mobileStore&&(user.role==='personnel'||user.role==='firebase-resident')){const remote=await mobileStore.get(id);if(remote){if(user.role==='firebase-resident'&&remote.ownerId!==user.uid)fail('Access denied.',403);return remote;}}const row=await q('SELECT * FROM complaints WHERE id=?',id).first();if(!row)fail('Complaint not found.',404);if(user.role!=='personnel'&&row.resident_id!==user.id)fail('Access denied.',403);const c={...JSON.parse(row.data),id:row.id,created:row.created};Object.defineProperty(c,'snapshot',{value:row.data});return c}
 async function save(c){if(c.source==='mobile')return mobileStore.save(c);const result=await q('UPDATE complaints SET data=? WHERE id=? AND data=?',JSON.stringify(c),c.id,c.snapshot).run();if(Number(result.meta?.changes??result.changes)===0)fail('This case changed in another session. Reopen it and try again.',409)}
 async function residentNotification(c,title){if(c.source==='mobile'){await notify('personnel',c.id,title);return;}const row=await q('SELECT resident_id FROM complaints WHERE id=?',c.id).first();await notify(row.resident_id,c.id,title)}
 if(p==='/api/connection'&&method==='GET'){officer();return json({source:mobileStore?'firestore':'local',project:env.FIRESTORE_PROJECT||null,collection:'users/{residentUid}/complaints/{complaintId}',mobileStatuses})}
 if(p==='/api/verifications'||p.startsWith('/api/verifications/')){
  officer();
  if(!verificationStore)fail('Firebase account verification is not connected. Configure the personnel server credentials.',503);
 }
 if(p==='/api/verifications'&&method==='GET')return json(await verificationStore.list());
 const verificationMatch=p.match(/^\/api\/verifications\/([^/]+)$/);
 if(verificationMatch){officer();if(!verificationStore)fail('Firebase account verification is not configured.',503);const verification=await verificationStore.get(decodeURIComponent(verificationMatch[1]));if(!verification)fail('Verification request not found.',404);if(method==='GET')return json(verification);if(method==='PATCH'){if(!['Approved','Rejected'].includes(body.status))fail('Choose Approved or Rejected.');if(!clean(body.note))fail('Add a review note.');await verificationStore.review(verification,body.status,user.name,clean(body.note),body.version);return json({...verification,status:body.status,reviewedBy:user.name,reviewNote:clean(body.note),reviewedAt:now()});}}
 if(p==='/api/me'&&method==='GET')return json(publicUser(user));
 if(p==='/api/logout'&&method==='POST'){await q('DELETE FROM sessions WHERE token=?',token).run();return new Response('{}',{headers:{'Set-Cookie':'session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0','Content-Type':'application/json'}})}
 if(p==='/api/profile'&&method==='PATCH'){if(!clean(body.name))fail('Name is required');await q('UPDATE users SET name=?, email=?, address=? WHERE id=?',clean(body.name,100),clean(body.email,200),clean(body.address,300),user.id).run();return json({ok:true})}
 if(p==='/api/password'&&method==='POST'){if(await hash(String(body.current||''),user.salt)!==user.password)fail('Current password is incorrect');if(String(body.password||'').length<8)fail('Use at least 8 characters');const salt=uid();await q('UPDATE users SET password=?,salt=? WHERE id=?',await hash(body.password,salt),salt,user.id).run();await q('DELETE FROM sessions WHERE user_id=? AND token<>?',user.id,token).run();return json({ok:true})}
 if(p==='/api/personnel'&&method==='GET'){officer();return json((await q("SELECT id,name,1 AS approved FROM users WHERE role='personnel'").all()).results)}
 if(p==='/api/notifications'&&method==='GET')return json(user.role==='firebase-resident'?[]:(await q('SELECT * FROM notifications WHERE user_id=? OR user_id=? ORDER BY created DESC',user.id,user.role==='personnel'?'personnel':user.id).all()).results);
 if(p==='/api/notifications/read'&&method==='POST'){await q('UPDATE notifications SET seen=1 WHERE user_id=? OR user_id=?',user.id,user.role==='personnel'?'personnel':user.id).run();return json({ok:true})}
 if(p==='/api/complaints'&&method==='GET'){if(user.role==='firebase-resident')return json((await mobileStore.list()).filter(c=>c.ownerId===user.uid));const rows=await (user.role==='personnel'?q('SELECT * FROM complaints ORDER BY created DESC'):q('SELECT * FROM complaints WHERE resident_id=? ORDER BY created DESC',user.id)).all();const local=rows.results.map(r=>({...JSON.parse(r.data),id:r.id,created:r.created,source:'local'}));const mobile=mobileStore&&user.role==='personnel'?await mobileStore.list():[];return json([...mobile,...local.filter(c=>!mobile.some(m=>m.id===c.id))].sort((a,b)=>b.created.localeCompare(a.created))) }
 const evidenceMatch=p.match(/^\/api\/complaints\/([^/]+)\/evidence\/(\d+)$/);
 if(evidenceMatch&&method==='GET'){
  officer();
  if(!mobileStore)fail('Firebase evidence storage is not connected.',503);
  const c=await record(decodeURIComponent(evidenceMatch[1])),index=Number(evidenceMatch[2]),file=c.source==='mobile'&&Number.isInteger(index)?c.evidence?.[index]:null;
  if(!file?.storagePath)fail('This evidence file is not uploaded to shared storage.',404);
  const response=await mobileStore.downloadEvidence(file.storagePath),filename=String(file.fileName||file.caption||('evidence-'+(index+1))).replace(/[^a-z0-9._-]+/gi,'_');
  return new Response(response.body,{status:200,headers:{'Content-Type':response.headers.get('content-type')||file.contentType||'application/octet-stream','Content-Disposition':`inline; filename="${filename}"`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 }
 if(p==='/api/complaints'&&method==='POST'){
  if(user.role!=='resident')fail('Submit complaints with a resident account.',403);
  const c={};for(const key of ['category','fullName','contact','address','purok','date','time','location','people','description'])c[key]=clean(body[key]);
  for(const key of ['category','fullName','contact','address','purok','date','location','description'])if(!c[key])fail(`${key} is required`);
  if(!normalizeMobile(c.contact))fail('Enter a valid contact number');
  c.status='Submitted';c.assigned='';c.priority='Normal';c.messages=[];c.requests=[];c.history=[{text:'Complaint submitted by resident',date:now()}];
  const id='BC-'+new Date().getUTCFullYear()+'-'+uid().slice(0,8).toUpperCase();await q('INSERT INTO complaints VALUES(?,?,?,?)',id,user.id,JSON.stringify(c),now()).run();await notify('personnel',id,'New complaint submitted');return json(await record(id),201);
 }
 const match=p.match(/^\/api\/complaints\/([^/]+)(?:\/(messages|requests|decisions|tasks)(?:\/([^/]+))?)?$/);
 if(match){const c=await record(decodeURIComponent(match[1])),action=match[2],taskId=match[3]?decodeURIComponent(match[3]):null;
  if(method==='GET'&&!action)return json(c);
  if(method==='PATCH'&&!action){officer();if(!(c.source==='mobile'?mobileStatuses:statuses).includes(body.status))fail('Choose a status supported by this complaint source.');if(body.assigned&&!(await q("SELECT id FROM users WHERE id=? AND role='personnel'",body.assigned).first()))fail('Invalid assigned officer');if(body.status==='Resolved'&&!clean(body.note))fail('Add a resolution note');c.status=body.status;c.assigned=clean(body.assigned,100);c.priority=['Normal','High','Urgent'].includes(body.priority)?body.priority:'Normal';c.history.push({text:`${user.name} set status to ${c.status}${clean(body.note)?': '+clean(body.note):''}`,date:now()});await save(c);await residentNotification(c,'Complaint updated: '+c.status);return json(c)}
  if(method==='POST'&&action==='messages'){const text=clean(body.text);if(!text)fail('Enter a message');c.messages??=[];c.messages.push({id:uid(),text,sender:user.name,role:user.role==='firebase-resident'?'resident':user.role,date:now()});await save(c);if(user.role==='resident'||user.role==='firebase-resident')await notify('personnel',c.id,'New case message');else await residentNotification(c,'New case message');return json(c)}
  if(method==='POST'&&action==='requests'){if(user.role!=='resident'&&user.role!=='firebase-resident')fail('Resident access required',403);if(!['Follow-up','Withdrawal','Mediation','Reopen'].includes(body.type)||!clean(body.reason))fail('Select a request type and enter a reason');if(body.type==='Reopen'&&!['Resolved','Closed'].includes(c.status))fail('Only resolved complaints can be reopened');c.requests??=[];c.requests.push({id:uid(),type:body.type,reason:clean(body.reason),status:'Pending',date:now()});await save(c);await notify('personnel',c.id,'Resident request: '+body.type);return json(c)}
  if(method==='POST'&&action==='decisions'){officer();const r=c.requests.find(x=>x.id===body.id);if(!r||r.status!=='Pending')fail('Pending request not found');if(!['Approved','Declined'].includes(body.status)||!clean(body.note))fail('Choose a decision and provide a reason');r.status=body.status;r.note=clean(body.note);r.officer=user.name;r.decided=now();c.history.push({text:`${r.type} ${r.status.toLowerCase()} by ${user.name}: ${r.note}`,date:now()});if(r.type==='Reopen'&&r.status==='Approved'){c.status='Under Review';c.history.push({text:`Complaint reopened by ${user.name}`,date:now()})}await save(c);await residentNotification(c,`${r.type} request ${r.status.toLowerCase()}`);return json(c)}
  if(method==='POST'&&action==='tasks'&&!taskId){officer();const text=clean(body.text,500);if(!text)fail('Enter a next step');c.tasks??=[];c.tasks.push({id:uid(),text,status:'Pending',createdAt:now(),createdBy:user.name});await save(c);if(c.source!=='mobile')await residentNotification(c,'New next step for your complaint');return json(c)}
  if(method==='PATCH'&&action==='tasks'&&taskId){const task=(c.tasks??[]).find(item=>item.id===taskId);if(!task)fail('Next step not found.',404);const staff=user.role==='personnel';if(!staff&&user.role!=='resident'&&user.role!=='firebase-resident')fail('Resident access required.',403);if(!['Pending','Completed'].includes(body.status)||(!staff&&body.status!=='Completed'))fail('Choose a valid next-step status.');const alreadyMarked=body.status==='Completed'&&c.source==='mobile'&&(c.completedTaskIds??[]).includes(taskId);task.status=body.status;task.completedAt=body.status==='Completed'?now():null;task.completedBy=body.status==='Completed'?user.name:null;if(c.source==='mobile'){c.completedTaskIds??=[];c.completedTaskIds=body.status==='Completed'?[...new Set([...c.completedTaskIds,taskId])]:c.completedTaskIds.filter(id=>id!==taskId)}if(!alreadyMarked)await save(c);if(staff){if(c.source!=='mobile')await residentNotification(c,'A next step was updated')}else await notify('personnel',c.id,'Resident completed a next step');return json(c)}
 }
 return json({error:'Not found'},404);
 }catch(e){if(!e.status)console.error('Personnel API error:',e);return json({error:e.status?e.message:'The service could not complete this request.'},e.status||500)}}};

