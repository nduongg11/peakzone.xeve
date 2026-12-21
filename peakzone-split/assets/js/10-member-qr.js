(function(){
 let pzQrStream=null,pzQrTimer=null,pzQrBusy=false;
 const byId=id=>document.getElementById(id);
 function safeText(v){return String(v??'');}
 window.pzShowMemberQr=function(id){
  const m=(state.memberships||[]).find(x=>String(x.id)===String(id)); if(!m)return;
  const payload='PEAKZONE_MEMBER:'+m.id;
  byId('pzMemberQrName').textContent=m.customerName+' • '+m.planName+' • '+m.endDate;
  byId('pzMemberQrImage').src='https://api.qrserver.com/v1/create-qr-code/?size=420x420&margin=12&data='+encodeURIComponent(payload);
  byId('pzMemberQrModal').classList.add('open');
 };
 window.pzCloseMemberQr=()=>byId('pzMemberQrModal').classList.remove('open');
 window.pzPrintMemberQr=function(){
  const img=byId('pzMemberQrImage'),name=byId('pzMemberQrName').textContent;
  const w=window.open('','_blank','width=520,height=680'); if(!w){toast('Trình duyệt đang chặn cửa sổ in.','error');return;}
  w.document.write('<html><head><title>Thẻ QR thành viên</title></head><body style="font-family:Arial;text-align:center;padding:30px"><h2>PeakZone Pro</h2><p>'+name.replace(/[<>&"]/g,'')+'</p><img style="width:320px" src="'+img.src+'"><p>QR thành viên</p></body></html>');w.document.close();w.onload=()=>w.print();
 };
 window.pzOpenMemberScan=async function(){
  byId('pzMemberScanModal').classList.add('open');byId('pzMemberScanStatus').textContent='Đang mở camera…';
  if(!('BarcodeDetector'in window)){byId('pzMemberScanStatus').textContent='Thiết bị chưa hỗ trợ quét QR tự động. Nhập mã thành viên ở ô bên dưới.';return;}
  try{
   const detector=new BarcodeDetector({formats:['qr_code']});
   pzQrStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
   const video=byId('pzMemberScanVideo');video.srcObject=pzQrStream;await video.play();
   byId('pzMemberScanStatus').textContent='Đưa mã QR vào giữa khung hình.';
   const scan=async()=>{if(!pzQrStream||pzQrBusy)return;try{const codes=await detector.detect(video);if(codes.length){pzQrBusy=true;const value=codes[0].rawValue||'';if(value.startsWith('PEAKZONE_MEMBER:')){pzCheckinMember(value.slice(16));}else{byId('pzMemberScanStatus').textContent='QR không thuộc thẻ thành viên PeakZone.';pzQrBusy=false;}}}catch(e){} if(pzQrStream)pzQrTimer=setTimeout(scan,350);};
   scan();
  }catch(e){byId('pzMemberScanStatus').textContent='Không mở được camera. Hãy cấp quyền camera hoặc nhập mã thành viên thủ công.';}
 };
 window.pzStopMemberScan=function(){if(pzQrTimer)clearTimeout(pzQrTimer);pzQrTimer=null;if(pzQrStream)pzQrStream.getTracks().forEach(t=>t.stop());pzQrStream=null;pzQrBusy=false;byId('pzMemberScanModal').classList.remove('open');};
 window.pzCheckinMember=function(id){
  const m=(state.memberships||[]).find(x=>String(x.id)===String(id).replace(/^PEAKZONE_MEMBER:/,'').trim());
  if(!m){byId('pzMemberScanStatus').textContent='Không tìm thấy mã thành viên.';return;}
  const today=dayKeyOf(Date.now());
  if(m.endDate<today){byId('pzMemberScanStatus').textContent='Thẻ thành viên đã hết hạn: '+m.customerName;toast('Thẻ thành viên đã hết hạn.','error');return;}
  if(m.status==='cancelled'||m.status==='inactive'){byId('pzMemberScanStatus').textContent='Thẻ thành viên không còn hiệu lực.';return;}
  m.qrCheckinCount=(Number(m.qrCheckinCount)||0)+1;m.lastQrCheckinAt=Date.now();
  if(!Array.isArray(m.qrCheckinHistory))m.qrCheckinHistory=[];
  m.qrCheckinHistory.unshift({at:Date.now(),date:today});m.qrCheckinHistory=m.qrCheckinHistory.slice(0,100);
  saveState();pzStopMemberScan();renderCrmTab();
  toast('Check-in thành công: '+m.customerName,'success');
 };
 pzAfter('renderCrmTab',function(){
  const body=byId('membershipsTableBody');if(!body)return;
  Array.from(body.querySelectorAll('tr')).forEach((tr,index)=>{
   const member=(state.memberships||[])[index];if(!member||tr.querySelector('.pz-member-qr-btn'))return;
   const cell=tr.lastElementChild;if(!cell)return;
   const qr=document.createElement('button');qr.type='button';qr.className='pz-member-qr-btn px-2 py-1 ml-1 rounded bg-cyan-500/15 text-cyan-300 font-bold';qr.textContent='QR';
   qr.addEventListener('click',()=>pzShowMemberQr(member.id));cell.appendChild(qr);
  });
  const head=byId('tab-crm')?.querySelector('h2');
  if(head&&!byId('pzScanMemberBtn')){
   const btn=document.createElement('button');btn.id='pzScanMemberBtn';btn.type='button';btn.className='pz-btn-lime px-3 py-2 rounded-lg text-xs font-bold ml-2';btn.textContent='📷 Quét QR thành viên';btn.onclick=pzOpenMemberScan;head.parentElement?.querySelector('.flex.flex-wrap.gap-2')?.appendChild(btn);
  }
 });
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{try{renderCrmTab()}catch(e){}});
})();
