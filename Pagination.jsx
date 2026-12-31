import React,{useEffect,useState} from 'react';
export function usePagination(rows,resetKey='',size=50){
  const [requested,setPage]=useState(1);
  const pages=Math.max(1,Math.ceil(rows.length/size));
  const page=Math.min(requested,pages);
  useEffect(()=>{setPage(1)},[resetKey]);
  useEffect(()=>{if(requested>pages)setPage(pages)},[requested,pages]);
  const start=(page-1)*size;
  return {visible:rows.slice(start,start+size),page,pages,start,total:rows.length,setPage};
}
export function Pagination({data}){
  if(data.pages<=1)return null;
  return <nav className="mwp-pagination" aria-label="List pages">
    <span aria-live="polite">{data.start+1}–{data.start+data.visible.length} / {data.total}</span>
    <button type="button" disabled={data.page===1} onClick={()=>data.setPage(data.page-1)}>← मागे / Prev</button>
    <span>{data.page} / {data.pages}</span>
    <button type="button" disabled={data.page===data.pages} onClick={()=>data.setPage(data.page+1)}>पुढे / Next →</button>
  </nav>;
}
