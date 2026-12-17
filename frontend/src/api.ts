import {useEffect,useState} from 'react';
export type Chart={id?:string;name?:string;context?:string;family?:string;title?:string;units?:string;plugin?:string;dimensions?:Record<string,{name?:string}>};
export type Catalog=Record<string,Chart>;
export type Series={labels:string[];data:(number|null)[][]};
export type Container={id:string;name:string;short_id?:string;status?:string;running?:boolean;health?:string;restart_count?:number;oom_killed?:boolean;image?:string;image_id?:string;is_guardian?:boolean;protection_ok?:boolean;expected_running?:boolean};
export type Docker={generated_at?:string;collection_ok?:boolean;total?:number;running?:number;containers:Container[]};
export type Storage={generated_at:string;collection_ok:boolean;rows:{Type:string;Total:string;Active:string;Size:string;Reclaimable:string}[];cleanup_timer?:string;cleanup_last?:string;policy?:Record<string,string>;error?:string};
export async function json<T>(url:string,signal?:AbortSignal):Promise<T>{const r=await fetch(url,{signal,cache:'no-store',credentials:'same-origin',headers:{Accept:'application/json'}});if(!r.ok)throw new Error(`HTTP ${r.status}`);return await r.json() as T;}
export function usePoll<T>(url:string|null,ms=60000,revision=0){const [state,set]=useState<{data?:T;error?:string;loading:boolean;at?:number}>({loading:!!url});useEffect(()=>{set({loading:!!url});if(!url)return;let alive=true;let timer:number|undefined;let ctrl:AbortController|undefined;async function load(){ctrl=new AbortController();const timeout=window.setTimeout(()=>ctrl?.abort(),20000);try{const data=await json<T>(url!,ctrl.signal);if(alive)set({data,loading:false,at:Date.now()});}catch(e){if(alive)set(old=>({...old,loading:false,error:e instanceof Error?e.message:String(e)}));}finally{clearTimeout(timeout);if(alive)timer=window.setTimeout(load,ms);}}void load();return()=>{alive=false;ctrl?.abort();clearTimeout(timer);};},[url,ms,revision]);return state;}
export function chartUrl(id:string,seconds=600,points=60){return '/monitor-api/data?'+new URLSearchParams({chart:id,after:String(-seconds),points:String(points),format:'json',group:'average',options:'seconds'});}
export function selectCharts(c:Catalog,contexts:string[]){return Object.entries(c).filter(([,v])=>contexts.includes(v.context||'')).sort(([a],[b])=>a.localeCompare(b));}
export function last(s?:Series){return s?.data?.filter(row=>typeof row[0]==='number'&&row.slice(1).some(v=>typeof v==='number'&&Number.isFinite(v))).sort((a,b)=>Number(b[0])-Number(a[0]))[0];}
export function fmt(v:unknown,d=1){return typeof v==='number'&&Number.isFinite(v)?v.toLocaleString('vi-VN',{maximumFractionDigits:d}):'—';}
export function age(s?:string){if(!s)return 'Không rõ thời điểm';const n=Date.parse(s);if(!Number.isFinite(n))return 'Không rõ thời điểm';return `${new Date(n).toLocaleString('vi-VN')}${Date.now()-n>180000?' · Dữ liệu cũ':''}`;}
export function jobCharts(c:Catalog,job:string,context:string){const norm=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]/g,'');return Object.entries(c).filter(([id,v])=>v.context===context&&norm(id).includes(norm(job))).sort(([a],[b])=>a.localeCompare(b));}

export function fresh(s?:string){const n=s?Date.parse(s):NaN;return Number.isFinite(n)&&Date.now()-n>=-30000&&Date.now()-n<180000;}
