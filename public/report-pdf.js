// Generate a downloadable report without invoking browser printing.
// The input is reduced to aggregates; resident details never enter the PDF.
globalThis.createMonthlyReportPdf = function (JsPDF, {records, month, year, generatedAt = new Date()}) {
  const period = new Date(year, month, 1).toLocaleDateString('en-PH', {month:'long', year:'numeric'});
  const selected = records.filter(record => {
    const date = new Date(record.created);
    return date.getMonth() === Number(month) && date.getFullYear() === Number(year);
  });
  const statuses = ['Submitted', 'For Verification', 'Under Review', 'In Progress', 'Resolved'];
  const counts = statuses.map(status => selected.filter(c => c.status === status).length);
  const total = selected.length;
  const categories = new Map();
  for (const record of selected) categories.set(record.category || 'Other', (categories.get(record.category || 'Other') || 0) + 1);
  const doc = new JsPDF({unit:'mm', format:'a4', compress:true});
  doc.setProperties({title:`E-Sumbong Monthly Summary - ${period}`, subject:'Aggregate barangay complaint report', author:'Barangay Poblacion', creator:'E-Sumbong Personnel Portal'});
  const purple = [118,40,232], ink = [36,34,48], muted = [110,110,125];
  const left = 16, width = 178, bottom = 276;
  let y = 0;
  function text(value, x, at, size=10, color=ink, bold=false, options={}) {
    doc.setFont('helvetica', bold?'bold':'normal');doc.setFontSize(size);doc.setTextColor(...color);doc.text(Array.isArray(value)?value:String(value), x, at, options);
  }
  function header(continuation=false) {
    doc.setFillColor(...purple);doc.rect(0,0,210,continuation?30:53,'F');
    text('E-Sumbong',left,continuation?13:16,14,[255,255,255],true);
    text('Barangay Poblacion, Valencia City',left,continuation?22:24,9,[235,220,255]);
    if(!continuation){text('Monthly summary report',left,37,20,[255,255,255],true);text(period,left,46,11,[255,255,255]);}
    else text(period,194,17,10,[255,255,255],false,{align:'right'});
    y=continuation?41:65;
  }
  function ensure(height) {if(y+height>bottom){doc.addPage();header(true);}}
  function heading(value) {ensure(40);text(value,left,y,12,ink,true);y+=8;}
  function table(headers, rows) {
    function tableHead(){doc.setFillColor(242,236,252);doc.rect(left,y,width,10,'F');text(headers[0],left+4,y+6.6,9,muted,true);text(headers[1],left+135,y+6.6,9,muted,true);text(headers[2],left+width-4,y+6.6,9,muted,true,{align:'right'});y+=10;}
    ensure(22);tableHead();
    for(const [label,count,share] of rows) {
      doc.setFont('helvetica','normal');doc.setFontSize(10);
      const lines=doc.splitTextToSize(String(label),122);
      // Split unusually long custom category names across pages as needed.
      for(let start=0;start<lines.length;start+=12){const chunk=lines.slice(start,start+12),height=Math.max(11,chunk.length*4.5+5);if(y+height>bottom){doc.addPage();header(true);tableHead();}
        text(chunk,left+4,y+6.5,10);if(start===0){text(count,left+139,y+6.5,10);text(share,left+width-4,y+6.5,10,ink,false,{align:'right'});}
        doc.setDrawColor(232,229,239);doc.line(left,y+height,left+width,y+height);y+=height;
      }
    }
    y+=10;
  }
  header();
  text('Generated '+generatedAt.toLocaleString('en-PH',{timeZone:'Asia/Manila'}),left,y,8,muted);y+=10;
  const metrics=[['Total complaints',total],['New submissions',counts[0]],['For verification',counts[1]],['Under review',counts[2]],['In progress',counts[3]],['Resolved',counts[4]],['Resolution rate',`${total?Math.round(counts[4]/total*100):0}%`]];
  metrics.forEach(([label,value],index)=>{
    const x=left+(index%3)*61, top=y+Math.floor(index/3)*27;
    doc.setFillColor(249,247,253);doc.roundedRect(x,top,56,23,2,2,'F');
    text(value,x+5,top+10,17,purple,true);text(label,x+5,top+18,9,muted);
  });
  y+=Math.ceil(metrics.length/3)*27+11;
  heading('Status summary');
  table(['Status','Count','Share'],statuses.map((status,i)=>[status,String(counts[i]),`${total?Math.round(counts[i]/total*100):0}%`]));
  heading('Complaints by category');
  table(['Category','Count','Share'],categories.size?[...categories].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).map(([category,count])=>[category,String(count),`${Math.round(count/total*100)}%`]):[['No complaints in this reporting period','0','0%']]);
  heading('Weekly submissions');
  const daysInMonth=new Date(year,Number(month)+1,0).getDate();
  table(['Week (day of month)','Count','Share'],Array.from({length:Math.ceil(daysInMonth/7)},(_,i)=>{
    const start=i*7+1,end=Math.min(daysInMonth,start+6),count=selected.filter(c=>{const day=new Date(c.created).getDate();return day>=start&&day<=end;}).length;
    return [`Week ${i+1} (days ${start}-${end})`,String(count),`${total?Math.round(count/total*100):0}%`];
  }));
  ensure(13);text('Counts use submission dates and current complaint statuses.',left,y,8,muted);y+=5;
  text('Resident names, contact information, and case descriptions are excluded.',left,y,8,muted);
  const pages=doc.getNumberOfPages();
  for(let page=1;page<=pages;page++){doc.setPage(page);doc.setDrawColor(232,229,239);doc.line(left,283,194,283);text('E-Sumbong | Monthly summary',left,289,8,muted);text(`Page ${page} of ${pages}`,194,289,8,muted,false,{align:'right'});}
  return {doc, filename:`E-Sumbong-Monthly-Summary-${year}-${String(Number(month)+1).padStart(2,'0')}.pdf`};
};
