// Work in premultiplied alpha so transparent pixels cannot leave dark halos.
// Only corners receive strong antialiasing; straight edges stay crisp.
export async function smoothSponsorPixels({data,width,height},yieldWork=async()=>{}) {
  if(!width||!height||data.length!==width*height*4)throw new Error('Ungültige Bilddaten.');
  const output=new Uint8ClampedArray(data.length);
  for(let y=0;y<height;y++) {
    if(y%64===0)await yieldWork();
    for(let x=0;x<width;x++) {
      const index=(y*width+x)*4;
      const left=(y*width+Math.max(0,x-1))*4,right=(y*width+Math.min(width-1,x+1))*4;
      const top=(Math.max(0,y-1)*width+x)*4,bottom=(Math.min(height-1,y+1)*width+x)*4;
      let horizontal=0,vertical=0;
      for(let c=0;c<4;c++) {
        horizontal=Math.max(horizontal,Math.abs(c===3?data[left+3]-data[right+3]:(data[left+c]*data[left+3]-data[right+c]*data[right+3])/255));
        vertical=Math.max(vertical,Math.abs(c===3?data[top+3]-data[bottom+3]:(data[top+c]*data[top+3]-data[bottom+c]*data[bottom+3])/255));
      }
      const blend=Math.min(horizontal,vertical)>20?.6:.12;
      let alpha=0,red=0,green=0,blue=0;
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++) {
        const i=(Math.max(0,Math.min(height-1,y+dy))*width+Math.max(0,Math.min(width-1,x+dx)))*4;
        const weight=(dx===0?2:1)*(dy===0?2:1)/16;
        const a=data[i+3]*weight;
        alpha+=a;red+=data[i]*a;green+=data[i+1]*a;blue+=data[i+2]*a;
      }
      const a=data[index+3]*(1-blend)+alpha*blend;
      output[index+3]=a;
      if(a>0){output[index]=(data[index]*data[index+3]*(1-blend)+red*blend)/a;output[index+1]=(data[index+1]*data[index+3]*(1-blend)+green*blend)/a;output[index+2]=(data[index+2]*data[index+3]*(1-blend)+blue*blend)/a;}
    }
  }
  return {data:output,width,height};
}

export function sponsorImageAssets(state) {
  const digital=state.digital.prepared||state.digital.variants;
  const magazine=state.magazine.prepared||state.magazine.variants;
  const processing=digital?.processing||state.sponsor.processing_metadata||{};
  return [
    {key:'original',channel:'digital',label:'Original',url:digital?.originalDataUrl||state.sponsor.logo_original_url},
    {key:'transparent',channel:'digital',label:'Transparent / Einsatzvariante',url:digital?.transparentDataUrl||state.sponsor.logo_transparent_url},
    {key:'dark',channel:'digital',label:processing.whiteVariantMode==='original-colors'?'Dunkle Flächen · Originalfarben':'Dunkle Flächen · Weiß',url:digital?.whiteDataUrl||state.sponsor.logo_white_url},
    {key:'magazine',channel:'magazine',label:'Heftanzeige',url:magazine?.imageDataUrl||state.sponsor.magazine_ad_url},
    {key:'magazineOriginal',channel:'magazine',label:'Original der Heftanzeige',url:magazine?.originalDataUrl||state.sponsor.magazine_ad_original_url||state.sponsor.magazine_ad_url},
  ].map(asset=>({...asset,url:state[asset.channel].discard?null:asset.url}));
}

// Image dialog saves are independent of unsaved metadata and the other image.
export async function persistSponsorImage(state,channel,prepared,api) {
  const result=await api('POST',{action:channel==='digital'?'save_sponsor_logo':'save_sponsor_magazine_ad',sponsorId:state.sponsor.id,...prepared});
  if(result.sponsor)state.sponsor={...state.sponsor,...result.sponsor};
  state.sponsor[channel==='digital'?'logo_status':'magazine_ad_status']='needs_review';
  if(channel==='digital')Object.assign(state.sponsor,{logo_original_url:prepared.originalDataUrl,logo_transparent_url:prepared.transparentDataUrl,logo_white_url:prepared.whiteDataUrl});
  else Object.assign(state.sponsor,{magazine_ad_original_url:prepared.originalDataUrl,magazine_ad_url:prepared.imageDataUrl});
  Object.assign(state[channel],{prepared:null,file:null,pending:false,error:'',discard:false,variants:prepared,preview:channel==='digital'?prepared.transparentDataUrl:prepared.imageDataUrl});
  state[channel].revision++;
  return state.sponsor;
}
