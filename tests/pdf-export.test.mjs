import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import vm from 'node:vm';
import {jsPDF} from 'jspdf';
import '../public/report-pdf.js';
import worker from '../dist/server/index.js';

const records=[
  {created:'2026-12-10T09:00:00+08:00',status:'Submitted',category:'Noise',fullName:'PRIVATE_RESIDENT_NAME',description:'PRIVATE_DESCRIPTION'},
  {created:'2026-12-20T09:00:00+08:00',status:'Resolved',category:'Safety'},
  {created:'2026-11-10T09:00:00+08:00',status:'Resolved',category:'EXCLUDED_NOVEMBER_CATEGORY'},
];
test('monthly export creates a valid PDF for the selected period, including empty and long reports',()=>{
  mkdirSync('tmp/pdfs',{recursive:true});
  for(const [name,data,month] of [
    ['monthly-summary',records,11],
    ['empty-summary',[],0],
    ['long-summary',Array.from({length:50},(_,i)=>({...records[0],category:`Category ${i+1}: `+'A longer custom concern description '.repeat(4)})),11],
  ]){
    const {doc,filename}=globalThis.createMonthlyReportPdf(jsPDF,{records:data,month,year:2026,generatedAt:new Date('2026-12-10T09:00:00+08:00')});
    assert.equal(filename,`E-Sumbong-Monthly-Summary-2026-${month===0?'01':'12'}.pdf`);
    const bytes=Buffer.from(doc.output('arraybuffer'));assert.ok(bytes.subarray(0,8).toString().startsWith('%PDF-'));
    assert.ok(doc.getNumberOfPages()>=1);writeFileSync(`tmp/pdfs/${name}.pdf`,bytes);
  }
});

test('export button saves a PDF file directly and restores its state',async()=>{
  const source=readFileSync('public/app.js','utf8');
  assert.ok(!source.includes('window.print('));
  const actions=[];const context={cases:records,reportMonth:11,reportYear:2026,toast:text=>actions.push(text),createMonthlyReportPdf:(Pdf,data)=>{assert.equal(data.month,11);assert.equal(data.year,2026);assert.equal(data.records,records);return{doc:{save:async(name,options)=>actions.push({name,options})},filename:'monthly-report.pdf'}},jspdf:{jsPDF}};
  vm.createContext(context);vm.runInContext(source.slice(source.indexOf('async function exportMonthlyReport(')),context);
  const button={textContent:'Export as PDF',disabled:false};await context.exportMonthlyReport(button);
  assert.equal(actions[0].name,'monthly-report.pdf');assert.equal(actions[0].options.returnPromise,true);assert.equal(button.disabled,false);assert.equal(button.textContent,'Export as PDF');
});

test('build serves the original PDF scripts without replacement-string corruption',async()=>{
  for(const [url,path] of [['/jspdf.js','node_modules/jspdf/dist/jspdf.umd.min.js'],['/report-pdf.js','public/report-pdf.js']]){
    const response=await worker.fetch(new Request('http://test'+url),{});
    assert.equal(response.status,200);assert.equal(await response.text(),readFileSync(path,'utf8'));
  }
});
