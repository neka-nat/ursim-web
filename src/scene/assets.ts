const local=new Map<string,string>()

/** The single-file build carries binary resources in inert script elements.
 * Decode only the selected model and environment. The deployed build instead
 * uses cacheable, relative URLs and can be hosted below a path prefix. */
export function assetUrl(file:string){
  const cached=local.get(file)
  if(cached)return cached
  const resource=document.getElementById('resource-'+file)
  if(!resource)return import.meta.env.BASE_URL+file
  const raw=atob(resource.textContent||'')
  const bytes=new Uint8Array(raw.length)
  for(let i=0;i<bytes.length;i++)bytes[i]=raw.charCodeAt(i)
  const url=URL.createObjectURL(new Blob([bytes],{type:resource.dataset.mime}))
  local.set(file,url)
  resource.remove()
  return url
}
