const delays=[120000,300000,900000];
async function retrieve({fetcher=fetch,sleep=ms=>new Promise(r=>setTimeout(r,ms)),now=Date.now,url,onAttempt=()=>{}}){
 const deadline=now()+25*60000;
 for(let attempt=0;attempt<4;attempt++){
  let response,error;
  try {response=await fetcher(url,{signal:AbortSignal.timeout(20000),redirect:'error',headers:{'User-Agent':'Mozilla/5.0 (compatible; SM-TX-Scraper/1.0)'}});if(response.ok){const html=await response.text();onAttempt({attempt:attempt+1,status:response.status});return html;}}
  catch(e){error=e;}
  const status=error?undefined:response?.status;
  onAttempt({attempt:attempt+1,status:status||'network error'});
  if(response?.body)try{await response.body.cancel();}catch{/* A failed body read may already have closed it. */}
  const transient=!status||[408,429,500,502,503,504].includes(status);
  let delay=delays[attempt];
  const retry=response?.headers.get('retry-after');
  const retryAt=retry ? (/^\d+$/.test(retry)?now()+Number(retry)*1000:Date.parse(retry)) : null;
  if(Number.isFinite(retryAt))delay=Math.max(delay||0,retryAt-now());
  if(!transient||attempt===3||now()+delay>deadline){
   const failure=new Error(status?`Source HTTP ${status}; ${status===403?'access denied; wait for next scheduled check':'retrieval unsuccessful'}`:error?.message||'Retrieval failed');
   if(Number.isFinite(retryAt))failure.retryAt=new Date(retryAt).toISOString();
   throw failure;
  }
  await sleep(delay);
 }
}
module.exports={retrieve};
