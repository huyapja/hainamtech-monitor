import {usePoll} from './api';
import './security.css';

type Dict = Record<string,unknown>;
const obj = (v:unknown):Dict => v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Dict:{};
const fields = [
  ['cron','Cron persistence',6],['firewall','Firewall integrity',7],
  ['ssh_keys','SSH authorized keys',4],['groups','Nhóm tài khoản đặc quyền',2],
  ['services','Dịch vụ quan trọng',12],
] as const;
const labels:Record<string,string>={generated_at:'Cập nhật dữ liệu',scan_at:'Thời điểm kiểm tra',last_scan:'Lần kiểm tra cuối',status:'Trạng thái',state:'Trạng thái',scan_status:'Trạng thái kiểm tra',alerts:'Cảnh báo',errors:'Lỗi kiểm tra',ssl:'SSL',ssl_valid:'SSL còn hiệu lực',collection_ok:'Thu thập dữ liệu',ok:'Đạt',passed:'Đạt',count:'Số lượng',total:'Tổng',expected:'Yêu cầu',failed:'Không đạt',message:'Thông báo',checks:'Các kiểm tra'};
function valueText(v:unknown):string {return v===null||v===undefined?'—':typeof v==='boolean'?v?'Có':'Không':typeof v==='string'||typeof v==='number'?String(v):Array.isArray(v)?v.length+' mục':'Chi tiết';}
function Details({value,depth=0}:{value:unknown;depth?:number}){if(depth>5)return <span>…</span>;if(Array.isArray(value))return value.length?<div className="sec-details">{value.map((v,i)=><div key={i}><Details value={v} depth={depth+1}/></div>)}</div>:<span>Không có mục</span>;if(value!==null&&typeof value==='object')return <dl className="sec-details">{Object.entries(obj(value)).map(([k,v])=><div key={k}><dt>{labels[k]||k}</dt><dd><Details value={v} depth={depth+1}/></dd></div>)}</dl>;return <span>{valueText(value)}</span>}
function count(v:unknown):number|null{if(typeof v==='number'&&Number.isInteger(v)&&v>=0)return v;const o=obj(v);for(const k of ['passed','ok','count','matched']){const n=o[k];if(typeof n==='number'&&Number.isInteger(n)&&n>=0)return n;}return null;}
export function Security({revision}:{revision:number}){
 const q=usePoll<unknown>('/assets/monitor-data/security.json',60000,revision);
 const data=obj(q.data); const checks=obj(data.checks);
 const stamp=typeof data.generated_at==='string'?Date.parse(data.generated_at):NaN;
 const current=!q.error&&data.collection_ok!==false&&Number.isFinite(stamp)&&Date.now()-stamp>=-30000&&Date.now()-stamp<180000;
 const status=data.scan_status??data.status??data.state;
 const alertCount=count(data.alert_count??data.alerts_count??data.alerts);
 const errorCount=count(data.error_count??data.errors_count??data.errors);
 const known=new Set(['generated_at','checks',...fields.map(f=>f[0])]);
 return <>
 <div className="notice">Security Monitor · Chỉ đọc. Dữ liệu exporter cập nhật mỗi phút. Kết quả kiểm tra không phải chứng nhận máy chủ an toàn tuyệt đối.</div>
 {q.error&&<div className="notice" role="alert">Không tải được security.json: {q.error}</div>}
 {q.loading&&<div className="muted">Đang thu thập dữ liệu…</div>}
 <div className="sec-grid">
 <article className="metric"><span>Trạng thái kiểm tra</span><strong className="sec-status">{current?valueText(status):'Chưa xác nhận'}</strong><small>{current?'Exporter có dữ liệu mới':'Dữ liệu thiếu, lỗi hoặc đã cũ'}</small></article>
 <article className="metric"><span>Cảnh báo bảo mật</span><strong>{current&&alertCount!==null?alertCount:'—'}</strong><small>Theo báo cáo exporter</small></article>
 <article className="metric"><span>Lỗi kiểm tra</span><strong>{current&&errorCount!==null?errorCount:'—'}</strong><small>Theo báo cáo exporter</small></article>
 <article className="metric"><span>Cập nhật dữ liệu</span><strong className="sec-status">{Number.isFinite(stamp)?new Date(stamp).toLocaleTimeString('vi-VN'):'—'}</strong><small>{Number.isFinite(stamp)?new Date(stamp).toLocaleDateString('vi-VN'):'Chưa có thời điểm'}</small></article>
 </div>
 <section className="panel"><div className="panel-head"><h2>Kiểm tra an ninh hệ thống</h2><span className={'state '+(current?'good':'neutral')}><i/>{current?'Exporter cập nhật':'Chưa xác nhận'}</span></div><div className="table-wrap"><table><thead><tr><th>Nhóm kiểm tra</th><th>Kết quả ghi nhận</th><th>Trạng thái</th></tr></thead><tbody>{fields.map(([key,label,expected])=>{const raw=checks[key]??data[key];const n=count(raw);const kind=!current||n===null?'neutral':n===expected?'good':'warn';return <tr key={key}><td>{label}</td><td>{current&&n!==null?`${n} / ${expected}`:'—'}</td><td><span className={'state '+kind}><i/>{!current||n===null?'Chưa xác nhận':n===expected?'Đủ kiểm tra':'Cần đối chiếu'}</span></td></tr>})}</tbody></table></div></section>
 {Object.keys(data).length>0&&<section className="panel"><div className="panel-head"><h2>Chi tiết báo cáo</h2><small>{current?'Dữ liệu mới':'Dữ liệu chưa xác nhận'}</small></div><Details value={Object.fromEntries(Object.entries(data).filter(([k])=>!known.has(k)))}/>{Object.keys(checks).length>0&&<details><summary>Chi tiết các kiểm tra</summary><Details value={checks}/></details>}</section>}
 </>;
}
