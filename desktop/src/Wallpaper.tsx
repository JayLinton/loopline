import { useEffect, useRef, useState } from "react";
import { ImagePlus, RotateCcw } from "lucide-react";
import { tr } from "./i18n";
import { toast } from "./store";

async function wallpaperStore(value?: Blob|null){
 return new Promise<Blob|null>((resolve,reject)=>{
  const open=indexedDB.open('loopline-appearance',1)
  open.onupgradeneeded=()=>open.result.createObjectStore('images')
  open.onerror=()=>reject(open.error)
  open.onsuccess=()=>{
   const db=open.result
   const tx=db.transaction('images',value===undefined?'readonly':'readwrite')
   const store=tx.objectStore('images')
   const req=value===undefined?store.get('chat'):value?store.put(value,'chat'):store.delete('chat')
   tx.oncomplete=()=>{db.close();resolve(value===undefined?req.result:value)}
   tx.onabort=()=>{db.close();reject(tx.error)}
  }
 })
}
async function wallpaperBlob(file: File){
 if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>15000000)throw Error()
 const bitmap=await createImageBitmap(file)
 try{
  const scale=Math.min(1,2048/Math.max(bitmap.width,bitmap.height))
  const canvas=document.createElement('canvas')
  canvas.width=Math.max(1,Math.round(bitmap.width*scale))
  canvas.height=Math.max(1,Math.round(bitmap.height*scale))
  const ctx=canvas.getContext('2d')
  if(!ctx)throw Error()
  ctx.fillStyle='#fff'
  ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
  return await new Promise<Blob>((ok,fail)=>canvas.toBlob(blob=>blob?ok(blob):fail(),'image/jpeg',.88))
 }finally{bitmap.close()}
}
let preview=""
let revision=0
export async function applyWallpaper(file?:File|null){
 const id=++revision
 try{
  const value=file?await wallpaperBlob(file):file
  if(id!==revision)return
  const blob=await wallpaperStore(value)
  if(id!==revision)return
  if(preview)URL.revokeObjectURL(preview)
  preview=blob?URL.createObjectURL(blob):""
  const root=document.documentElement
  root.classList.toggle("hasWallpaper",!!preview)
  root.style.setProperty("--chat-wall",preview?"url("+preview+")":"none")
  window.dispatchEvent(new Event("wallpaper"))
 }catch{if(file!==undefined)toast(tr("请使用 15 MB 以内的 JPG、PNG 或 WebP 图片"))}
}
export function Wallpaper(){
 const input=useRef<HTMLInputElement>(null)
 const [url,show]=useState(preview)
 useEffect(()=>{
  const refresh=()=>show(preview)
  window.addEventListener("wallpaper",refresh)
  return ()=>window.removeEventListener("wallpaper",refresh)
 },[])
 return <div className="wallTools">
  <input hidden ref={input} type="file" accept="image/png,image/jpeg,image/webp" onChange={event=>{
    const file=event.target.files?.[0]
    event.target.value=""
    if(file)void applyWallpaper(file)
  }}/>
  {url&&<img src={url} alt=""/>}
  <button onClick={()=>input.current?.click()}><ImagePlus size={16}/>{tr(url?"更换图片":"选择图片")}</button>
  {url&&<button aria-label={tr("恢复默认")} data-tip={tr("恢复默认")} onClick={()=>void applyWallpaper(null)}><RotateCcw size={16}/></button>}
 </div>
}
