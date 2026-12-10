// Shared mobile complaint store. Personnel authentication remains in the Worker.
function decodeFirestore(value) {
  if ('nullValue' in value) return null;
  if ('stringValue' in value) return value.stringValue;
  if ('timestampValue' in value) return value.timestampValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return value.doubleValue;
  if ('booleanValue' in value) return value.booleanValue;
  if ('mapValue' in value) return Object.fromEntries(Object.entries(value.mapValue.fields || {}).map(([k,v])=>[k,decodeFirestore(v)]));
  if ('arrayValue' in value) return (value.arrayValue.values || []).map(decodeFirestore);
  if ('geoPointValue' in value) return value.geoPointValue;
  return null;
}
function encodeFirestore(value) {
  if (value === null || value === undefined) return {nullValue:null};
  if (typeof value === 'boolean') return {booleanValue:value};
  if (typeof value === 'number') return Number.isInteger(value)?{integerValue:String(value)}:{doubleValue:value};
  if (typeof value === 'string') return {stringValue:value};
  if (Array.isArray(value)) return {arrayValue:{values:value.map(encodeFirestore)}};
  return {mapValue:{fields:Object.fromEntries(Object.entries(value).map(([k,v])=>[k,encodeFirestore(v)]))}};
}
function mobileStatus(value) {
  return ({review:'Under Review',verify:'Under Review','For Verification':'Under Review',resolved:'Resolved',submitted:'Submitted',progress:'In Progress'})[value] || (statuses.includes(value)?value:'Submitted');
}
function mobileComplaint(doc) {
  const raw=Object.fromEntries(Object.entries(doc.fields||{}).map(([k,v])=>[k,decodeFirestore(v)]));
  const resident=raw.resident||{},incident=raw.incident||{},management=raw.personnel||{};
  const c={id:doc.name.split('/').pop(),referenceNumber:raw.referenceNumber||doc.name.split('/').pop(),source:'mobile',category:raw.category||'Other',description:raw.description||'',fullName:resident.name||'',contact:resident.contactNumber||'',address:resident.address||'',purok:resident.purok||'',date:typeof incident.date==='string'?incident.date.slice(0,10):'',time:incident.time||'',location:incident.location||'',people:incident.people||raw.people||'',coordinates:incident.latitude!=null&&incident.longitude!=null?{latitude:incident.latitude,longitude:incident.longitude}:null,answers:raw.answers||{},evidence:raw.evidence||[],created:raw.submittedAt||doc.createTime,status:mobileStatus(raw.status),assigned:management.assigned||'',priority:management.priority||'Normal',history:management.history||[{text:'Complaint submitted from resident mobile app',date:raw.submittedAt||doc.createTime}],messages:management.messages||[],requests:management.requests||raw.requests||[],updated:raw.updatedAt||doc.updateTime};
  Object.defineProperty(c,'firestoreVersion',{value:doc.updateTime});
  return c;
}
class MobileComplaintStore {
  constructor(env) {
    const project=env.FIRESTORE_PROJECT,database=env.FIRESTORE_DATABASE||'(default)',collection=env.FIRESTORE_COLLECTION||'complaints';
    this.root=`https://firestore.googleapis.com/v1/projects/${encodeURIComponent(project)}/databases/${encodeURIComponent(database)}/documents/${encodeURIComponent(collection)}`;
    this.fetch=env.FIRESTORE_FETCH||fetch;
    this.token=env.FIRESTORE_ACCESS_TOKEN;
  }
  async request(url,options={}) {
    const response=await this.fetch(url,{...options,headers:{'Content-Type':'application/json',...(this.token?{Authorization:`Bearer ${this.token}`} : {}),...options.headers},signal:AbortSignal.timeout(15000)}).catch(()=>fail('The mobile complaint database is unavailable. Please retry.',503));
    if(response.status===404)return null;
    if(response.status===409||response.status===412)fail('This mobile case changed in another session. Reopen it and try again.',409);
    if(!response.ok)fail(response.status===403||response.status===401?'Firebase rejected access to the mobile complaint database. Check its authorized server access.':'The mobile complaint database could not complete this request.',503);
    return response.status===204?null:response.json();
  }
  async list() {
    const records=[];let pageToken;
    do {const url=new URL(this.root);url.searchParams.set('pageSize','300');if(pageToken)url.searchParams.set('pageToken',pageToken);const result=await this.request(url);for(const doc of result?.documents||[])records.push(mobileComplaint(doc));pageToken=result?.nextPageToken;}while(pageToken);
    return records.sort((a,b)=>b.created.localeCompare(a.created));
  }
  async get(id) {const doc=await this.request(this.root+'/'+encodeURIComponent(id));return doc?mobileComplaint(doc):null;}
  async save(c) {
    const url=new URL(this.root+'/'+encodeURIComponent(c.id));
    for(const field of ['status','personnel','updatedAt'])url.searchParams.append('updateMask.fieldPaths',field);
    url.searchParams.set('currentDocument.updateTime',c.firestoreVersion);
    await this.request(url,{method:'PATCH',body:JSON.stringify({fields:{status:encodeFirestore(c.status),personnel:encodeFirestore({assigned:c.assigned,priority:c.priority,history:c.history,messages:c.messages,requests:c.requests}),updatedAt:{timestampValue:now()}}})});
  }
}
