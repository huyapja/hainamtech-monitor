import {type Catalog,type Series,usePoll,last,fmt} from './api';
import './certificates.css';

const certificates = [
  {domain:'hainamtech.vn', jobs:['HaiNamTech','SSL_HaiNamTech','hainamtech.vn','SSL_hainamtech.vn']},
  {domain:'nextgrp.vn', jobs:['NextGRP','SSL_NextGRP','nextgrp.vn','SSL_nextgrp.vn']},
];
const normalize = (s:string) => s.toLowerCase().replace(/[^a-z0-9]/g,'');
const DAY = 86400;
function findLeaf(catalog:Catalog,jobs:string[]) {
  // Only certificate #0 (leaf), never intermediate/root certificates.
  const ids = new Set(jobs.map(normalize));
  const candidates = Object.entries(catalog).filter(([id,c])=>{
    const m = /^x509check_(.+)\.x509check_time_until_expiration_0$/i.exec(id);
    return !!m && ids.has(normalize(m[1])) && /^(seconds|second|s)$/i.test(c.units||'');
  });
  return candidates.length===1 ? candidates[0][0] : null;
}
function CertificateCard({domain,jobs,catalog,revision}:{domain:string;jobs:string[];catalog:Catalog;revision:number}) {
  const id=findLeaf(catalog,jobs);
  const url=id?'/monitor-api/data?'+new URLSearchParams({chart:id,after:'-1800',points:'1800',format:'json',group:'average',options:'seconds'}):null;
  const q=usePoll<Series>(url,60000,revision);
  const row=last(q.data);
  const index=q.data?.labels?.findIndex((label,i)=>i>0&&label.toLowerCase()==='expiry')??-1;
  const value=index>0?row?.[index]:undefined;
  const timestamp=row?.[0];
  const now=Date.now()/1000;
  const valid=!q.error&&typeof value==='number'&&Number.isFinite(value)&&typeof timestamp==='number'&&Number.isFinite(timestamp)&&now-timestamp<=900&&timestamp<=now+60;
  const expires=valid?Number(timestamp)+Number(value):null;
  const remaining=expires===null?null:expires-now;
  const days=remaining===null?null:Math.max(0,Math.floor(remaining/DAY));
  const kind=remaining===null?'neutral':remaining<=15*DAY?'bad':remaining<=30*DAY?'warn':'good';
  const label=remaining===null?(q.loading?'Đang thu thập':'Chưa có dữ liệu'):remaining<=0?'Hết hiệu lực':remaining<=15*DAY?'Cần gia hạn':remaining<=30*DAY?'Sắp hết hạn':'Còn hiệu lực';
  const date=(s:number)=>new Date(s*1000).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
  return <article className="panel ssl-card">
    <div className="ssl-card-top"><span className={'ssl-icon '+kind} aria-hidden="true">◇</span><span className={'state '+kind}><i/>{label}</span></div>
    <h2>{domain}</h2><small>SSL/TLS · Chứng chỉ máy chủ</small>
    <div className="ssl-count"><small>Thời gian còn lại</small><div className={'ssl-days '+kind}><strong>{days===null?'—':fmt(days,0)}</strong><span>ngày</span></div></div>
    <dl className="ssl-details"><div><dt>Ngày hết hạn (ước tính)</dt><dd>{expires===null?'—':date(expires)}</dd></div><div><dt>Dữ liệu cập nhật</dt><dd>{valid?date(Number(timestamp)):'—'}</dd></div></dl>
    {!valid&&!q.loading&&<p className="ssl-note" role="status">{!id?'Không tìm thấy duy nhất một metric chứng chỉ máy chủ phù hợp.':q.error?'Không đọc được Netdata: '+q.error:'Metric hết hạn chưa có dữ liệu mới hoặc không đúng định dạng.'}</p>}
    {remaining!==null&&remaining>0&&remaining<DAY&&<p className="ssl-note">Còn dưới 24 giờ.</p>}
  </article>;
}
export function Certificates({catalog,revision}:{catalog:Catalog;revision:number}) {
  return <><p className="ssl-intro">Theo dõi 2 bộ chứng chỉ SSL/TLS · Ngày giờ Việt Nam · Cập nhật mỗi 60 giây</p><div className="ssl-grid">{certificates.map(c=><CertificateCard key={c.domain} {...c} catalog={catalog} revision={revision}/>)}</div><small className="ssl-note">Số ngày còn lại được làm tròn xuống. Cảnh báo khi còn tối đa 30 ngày; cần gia hạn khi còn tối đa 15 ngày. Trạng thái dựa trên thời hạn chứng chỉ, không thay thế kiểm tra chuỗi tin cậy TLS.</small></>;
}
