export async function downloadReportCard(card, filename) {
  const [{default:renderCanvas},{jsPDF}]=await Promise.all([import('html2canvas'),import('jspdf')]);
  await document.fonts?.ready;

  // Use the report's desktop layout for the same PDF on phones and desktops.
  const preview=document.createElement('div');
  preview.className='report-workspace report-pdf-preview';
  preview.setAttribute('aria-hidden','true');
  const snapshot=card.cloneNode(true);
  preview.append(snapshot);
  document.body.append(preview);

  try{
    const pdf=new jsPDF({format:'a4',unit:'mm',compress:true});
    const margin=9;
    const printWidth=pdf.internal.pageSize.getWidth()-margin*2;
    const printHeight=pdf.internal.pageSize.getHeight()-margin*2;
    const bounds=snapshot.getBoundingClientRect();
    const maxHeight=bounds.width*printHeight/printWidth;
    const offset=value=>value-bounds.top;
    const starts=[...snapshot.querySelectorAll('.report-group')].flatMap(group=>[
      offset(group.getBoundingClientRect().top),
      ...[...group.querySelectorAll('.report-skill')].slice(1).map(row=>offset(row.getBoundingClientRect().top)),
    ]);
    const notes=snapshot.querySelector('.report-notes');
    if(notes)starts.push(offset(notes.getBoundingClientRect().top));
    const comment=notes?.querySelector('.report-read-comment');
    if(comment){
      const {lineHeight,paddingTop,borderTopWidth}=getComputedStyle(comment);
      const line=Number.parseFloat(lineHeight);
      const top=offset(comment.getBoundingClientRect().top)+Number.parseFloat(paddingTop)+Number.parseFloat(borderTopWidth);
      const bottom=offset(comment.getBoundingClientRect().bottom)-Number.parseFloat(paddingTop);
      for(let next=top+line;line>0&&next<bottom-1;next+=line)starts.push(next);
    }

    const rendered=await renderCanvas(snapshot,{scale:2,backgroundColor:'#ffffff',logging:false});
    const scale=rendered.width/bounds.width;
    const breakpoints=starts.map(value=>Math.round(value*scale));
    const pageHeight=Math.floor(maxHeight*scale);
    const canvas=document.createElement('canvas');
    canvas.width=rendered.width;
    let start=0;
    while(start<rendered.height){
      const limit=Math.min(start+pageHeight,rendered.height);
      // Prefer a section, skill row, or comment line boundary over slicing text.
      const end=limit===rendered.height?limit:breakpoints.filter(point=>point>start&&point<=limit).at(-1)??limit;
      canvas.height=end-start;
      const context=canvas.getContext('2d');
      if(!context)throw new Error('PDF image rendering is unavailable.');
      context.drawImage(rendered,0,start,rendered.width,canvas.height,0,0,canvas.width,canvas.height);
      if(start)pdf.addPage();
      pdf.addImage(canvas.toDataURL('image/png'),'PNG',margin,margin,printWidth,canvas.height*printWidth/canvas.width);
      start=end;
    }
    pdf.save(filename);
  }finally{
    preview.remove();
  }
}
