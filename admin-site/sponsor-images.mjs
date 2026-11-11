import {smoothSponsorPixels,sponsorImageAssets,persistSponsorImage} from '../src/sponsor-images.mjs';

export function createSponsorImageTools({document:doc,api,esc,onSaved=()=>{}}) {
  const icon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/></svg>';
  const label=key=>({original:'Original',transparent:'Einsatzvariante',dark:'Variante für dunkle Flächen',magazine:'Heftanzeige',magazineOriginal:'Original der Heftanzeige'})[key];
  function controls(key,name) {
    return `<button type="button" class="sponsor-image-open" data-sponsor-image="${key}" aria-haspopup="dialog" aria-label="${label(key)} von ${esc(name)} in Originalgröße ansehen" title="In Originalgröße ansehen"></button><button type="button" class="ghost crest-icon-button sponsor-image-download" data-sponsor-download="${key}" title="In voller Auflösung herunterladen" aria-label="${label(key)} von ${esc(name)} herunterladen">${icon}</button>`;
  }
  async function blobFor(url) {
    if(url.startsWith('data:')) {
      const match=/^data:(image\/(?:png|jpeg|webp|svg\+xml));base64,([A-Za-z0-9+/=]+)$/.exec(url);
      if(!match)throw new Error('Die Bilddatei hat kein unterstütztes Format.');
      const binary=atob(match[2]),bytes=new Uint8Array(binary.length);
      for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
      return new Blob([bytes],{type:match[1]});
    }
    const response=await fetch(url,{credentials:'omit',signal:AbortSignal.timeout(15000)});
    if(!response.ok)throw new Error('Die Bilddatei konnte nicht geladen werden.');
    return response.blob();
  }
  function dataUrl(blob) {
    return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(new Error('Die Bilddatei konnte nicht gelesen werden.'));reader.readAsDataURL(blob);});
  }
  async function download(url,name,key) {
    const blob=await blobFor(url),objectUrl=URL.createObjectURL(blob),link=doc.createElement('a');
    const extension=({'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/svg+xml':'svg'})[blob.type.split(';')[0]]||'png';
    link.href=objectUrl;link.download=(name.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9_-]+/gi,'-').replace(/^-|-$/g,'')||'sponsor')+'-'+key+'.'+extension;
    doc.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(objectUrl),1000);
  }
  async function smooth(url) {
    const blob=await blobFor(url),source=await dataUrl(blob),image=doc.createElement('img');
    await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(new Error('Das Bild konnte nicht geöffnet werden.'));image.src=source;});
    const width=image.naturalWidth,height=image.naturalHeight;
    if(!width||!height||width>8192||height>8192||width*height>20000000)throw new Error('Glätten unterstützt bis zu 20 Megapixel und 8192 Pixel pro Seite.');
    const canvas=doc.createElement('canvas');canvas.width=width;canvas.height=height;
    const context=canvas.getContext('2d',{willReadFrequently:true});context.drawImage(image,0,0);
    const result=await smoothSponsorPixels(context.getImageData(0,0,width,height),()=>new Promise(resolve=>setTimeout(resolve,0)));
    const pixels=context.createImageData(width,height);pixels.data.set(result.data);context.putImageData(pixels,0,0);
    const output=canvas.toDataURL('image/png');
    if(output.length>Math.ceil(5*1024*1024/3)*4+64)throw new Error('Die geglättete PNG-Datei überschreitet 5 MB.');
    return {url:output,width,height};
  }
  function open(state,key,opener) {
    const asset=sponsorImageAssets(state).find(item=>item.key===key);
    if(!asset?.url||state.busy||state[asset.channel].pending)return;
    const dialog=doc.createElement('dialog');dialog.className='sponsor-image-dialog';dialog.setAttribute('aria-labelledby','sponsorImageTitle');
    dialog.innerHTML=`<header><div><p>Bild in Originalgröße</p><h2 id="sponsorImageTitle">${esc(state.values.name)} · ${esc(asset.label)}</h2></div><button type="button" class="secondary sponsor-image-close" autofocus>Schließen</button></header><div class="sponsor-image-view-tools"><label><input type="checkbox" class="sponsor-image-fit" checked> An Fenster anpassen</label><span class="sponsor-image-dimensions"></span></div><div class="sponsor-image-stage ${key==='dark'?'dark':'checkerboard'}"><img alt="${esc(asset.label+' von '+state.values.name)}"></div><p class="sponsor-image-dialog-status" role="status" aria-live="polite">Bild wird geladen …</p><footer><button type="button" class="secondary sponsor-image-smooth" disabled>Kanten glätten</button><button type="button" class="ghost sponsor-image-reset" disabled>Zurücksetzen</button><button type="button" class="secondary sponsor-dialog-download">Herunterladen</button><button type="button" class="sponsor-image-save" disabled>Speichern</button></footer>`;
    const image=dialog.querySelector('img'),status=dialog.querySelector('[role=status]');
    const close=dialog.querySelector('.sponsor-image-close'),smoothButton=dialog.querySelector('.sponsor-image-smooth'),reset=dialog.querySelector('.sponsor-image-reset'),save=dialog.querySelector('.sponsor-image-save'),downloadButton=dialog.querySelector('.sponsor-dialog-download');
    let working=false,prepared=null,currentUrl=asset.url,loaded=false;
    const previousOverflow=doc.documentElement.style.overflow;
    const sync=()=>{close.disabled=working;smoothButton.disabled=working||!loaded||Boolean(prepared);reset.disabled=working||!prepared;save.disabled=working||!prepared;downloadButton.disabled=working;dialog.setAttribute('aria-busy',String(working));};
    image.onload=()=>{loaded=true;dialog.querySelector('.sponsor-image-dimensions').textContent=`${image.naturalWidth} × ${image.naturalHeight} Pixel`;status.textContent=prepared?'Glättung als Vorschau. Speichern übernimmt das Bild; anschließend ist eine Freigabe nötig.':'Volle vorhandene Auflösung · Kanten glätten und Vorschau prüfen.';sync();};
    image.onerror=()=>{loaded=false;status.textContent='Das Bild konnte nicht geladen werden.';sync();};
    dialog.querySelector('.sponsor-image-fit').onchange=event=>dialog.querySelector('.sponsor-image-stage').classList.toggle('actual-size',!event.target.checked);
    close.onclick=()=>dialog.close();dialog.addEventListener('cancel',event=>{if(working)event.preventDefault();});
    dialog.addEventListener('close',()=>{
      image.onload=image.onerror=null;image.removeAttribute('src');doc.documentElement.style.overflow=previousOverflow;dialog.remove();
      const form=[...doc.querySelectorAll('.sponsor-editor-form')].find(form=>form.dataset.id===state.sponsor.id);
      const target=opener?.isConnected?opener:form?.querySelector(`[data-sponsor-image="${key}"]`);
      target?.focus({preventScroll:true});
    });
    reset.onclick=()=>{prepared=null;currentUrl=asset.url;image.src=currentUrl;sync();};
    downloadButton.onclick=async()=>{working=true;sync();try{await download(currentUrl,state.values.name,key);}catch(error){status.textContent='Download fehlgeschlagen: '+error.message;}finally{working=false;sync();}};
    smoothButton.onclick=async()=>{
      working=true;sync();status.textContent='Kanten werden geglättet …';
      try {
        const assets=sponsorImageAssets(state),get=async assetKey=>{const url=assets.find(item=>item.key===assetKey)?.url;return url?dataUrl(await blobFor(url)):null;};
        const result=await smooth(asset.url);
        if(asset.channel==='digital') {
          const draft=state.digital.prepared||state.digital.variants;
          const originalDataUrl=await get('original')||await get('transparent')||await get('dark');
          const transparentDataUrl=await get('transparent')||result.url,whiteDataUrl=await get('dark')||transparentDataUrl;
          prepared={originalDataUrl,transparentDataUrl,whiteDataUrl,processing:{...(draft?.processing||state.sponsor.processing_metadata||{}),width:result.width,height:result.height}};
          if(key==='original') {
            prepared.originalDataUrl=result.url;
            prepared.transparentDataUrl=assets.find(item=>item.key==='transparent')?.url?(await smooth(prepared.transparentDataUrl)).url:result.url;
            prepared.whiteDataUrl=assets.find(item=>item.key==='dark')?.url?(await smooth(prepared.whiteDataUrl)).url:prepared.transparentDataUrl;
          } else if(key==='transparent') {
            prepared.transparentDataUrl=result.url;
            prepared.whiteDataUrl=assets.find(item=>item.key==='dark')?.url?(await smooth(prepared.whiteDataUrl)).url:result.url;
          } else prepared.whiteDataUrl=result.url;
        } else {
          prepared={originalDataUrl:key==='magazineOriginal'?result.url:await get('magazineOriginal')||result.url,imageDataUrl:result.url,width:result.width,height:result.height,fileName:state.magazine.file?.name||'Heftanzeige.png'};
        }
        currentUrl=result.url;image.src=currentUrl;
      } catch(error) {prepared=null;status.textContent='Glätten fehlgeschlagen: '+error.message;}
      finally {working=false;sync();}
    };
    save.onclick=async()=>{
      if(!prepared||working)return;
      working=true;state.busy=true;state.notify?.();sync();status.textContent='Bild wird gespeichert …';
      try {const sponsor=await persistSponsorImage(state,asset.channel,prepared,api);onSaved(sponsor);dialog.close();}
      catch(error) {status.textContent='Speichern fehlgeschlagen: '+error.message;}
      finally {working=false;state.busy=false;state.notify?.();if(dialog.isConnected)sync();}
    };
    doc.body.append(dialog);doc.documentElement.style.overflow='hidden';dialog.showModal();image.src=currentUrl;
  }
  function wire(form,state) {
    for(const button of form.querySelectorAll('[data-sponsor-image]'))button.onclick=()=>open(state,button.dataset.sponsorImage,button);
    for(const button of form.querySelectorAll('[data-sponsor-download]'))button.onclick=async()=>{
      const asset=sponsorImageAssets(state).find(item=>item.key===button.dataset.sponsorDownload);if(!asset?.url)return;
      button.disabled=true;
      try {await download(asset.url,state.values.name,asset.key);}
      catch(error) {const message=button.closest('[data-channel]').querySelector('.sponsor-image-message');message.textContent='Download fehlgeschlagen: '+error.message;message.classList.add('error');}
      finally {button.disabled=state.busy||state[asset.channel].pending;}
    };
  }
  function sync(form,state) {
    for(const asset of sponsorImageAssets(state))for(const button of form.querySelectorAll(`[data-sponsor-image="${asset.key}"],[data-sponsor-download="${asset.key}"]`)){button.hidden=!asset.url;button.disabled=!asset.url||state.busy||state[asset.channel].pending;}
  }
  return {controls,wire,sync};
}
