// One viewer for existing photos and dynamically rendered/uploaded previews.
export function createSuitePhotoPreview({window,document,styleText=''}) {
  const existing=document.getElementById('suitePhotoDialog');
  if(existing)return;
  if(styleText){const style=document.createElement('style');style.textContent=styleText;document.head.append(style);}
  const selector='img[data-suite-photo],img.trainer-avatar,img.trainer-team-thumb,.trainer-team-photo-preview img,.employee-portrait img,.employee-photo-preview img,#personPreview img,img.birthday-photo,img#edTeamPhotoPreview,.ed-gallery-image img,.editorial-person-photo img,.sports-team-photo img,.team-photo-spread img,.newsletter-portrait img';
  const dialog=document.createElement('dialog');
  dialog.id='suitePhotoDialog';
  dialog.setAttribute('aria-labelledby','suitePhotoTitle');
  dialog.innerHTML='<header class="suite-photo-header"><div><p>Bildvorschau</p><h2 id="suitePhotoTitle"></h2></div><button type="button" class="suite-photo-close" aria-label="Bildvorschau schließen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></header><div class="suite-photo-stage"><img alt="" hidden><p class="suite-photo-status" role="status"></p></div>';
  const previous = document.createElement('button'), next = document.createElement('button');
  for (const button of [previous,next]) {
    button.type = 'button';
    button.className = 'suite-photo-arrow';
    button.setAttribute('aria-label',button === previous ? 'Vorheriges Bild' : 'Nächstes Bild');
    button.textContent = button === previous ? '‹' : '›';
    dialog.querySelector('.suite-photo-stage').append(button);
  }
  const caption = document.createElement('p');
  caption.className = 'suite-photo-caption';
  caption.setAttribute('aria-live','polite');
  dialog.append(caption);
  document.body.append(dialog);
  const image=dialog.querySelector('img'),status=dialog.querySelector('[role=status]'),closeButton=dialog.querySelector('button');
  const gallerySelector = '[data-newsletter-gallery][data-gallery-images]';
  let opener=null,previousOverflow='',outsideStart=false,images=[],index=0;
  const label=photo=>photo.alt.trim()||'Personen- oder Mannschaftsbild';
  function enhance(node){
    if(node.nodeType!==1)return;
    const photos=[...(node.matches(selector)?[node]:[]),...node.querySelectorAll(selector)];
    for(const photo of photos){
      if(photo.closest('button,a'))continue;
      photo.setAttribute('role','button');photo.tabIndex=0;
      photo.setAttribute('aria-haspopup','dialog');photo.setAttribute('aria-controls',dialog.id);
      photo.setAttribute('aria-label',label(photo)+' groß ansehen');
      photo.title='Bild vergrößern';photo.classList.add('suite-photo-trigger');
    }
  }
  function showImage(position) {
    index = (position + images.length) % images.length;
    const {src,alt} = images[index];
    image.hidden=true;image.alt=alt;
    dialog.style.removeProperty('--suite-photo-ratio');
    caption.textContent = [`${index+1} / ${images.length}`,alt].filter(Boolean).join(' · ');
    status.hidden=false;status.textContent='Bild wird geladen …';
    dialog.setAttribute('aria-busy','true');
    image.onload=()=>{dialog.style.setProperty('--suite-photo-ratio',String(image.naturalWidth/image.naturalHeight));image.hidden=false;status.hidden=true;dialog.removeAttribute('aria-busy');};
    image.onerror=()=>{image.hidden=true;status.textContent='Das Bild konnte nicht geladen werden.';dialog.removeAttribute('aria-busy');};
    image.src=src;
  }
  function open(photo){
    if(photo.hidden||photo.closest('[hidden]'))return;
    const gallery=photo.matches(gallerySelector);
    if(gallery) {
      images=JSON.parse(photo.dataset.galleryImages);
    } else {
      const src=photo.dataset.photoFull||photo.currentSrc||photo.getAttribute('src');
      if(!src)return;
      images=[{src,alt:label(photo)}];
    }
    if(!images.length)return;
    opener=photo;
    dialog.querySelector('h2').textContent=gallery ? photo.dataset.galleryTitle : label(photo);
    dialog.querySelector('header p').textContent=gallery ? 'Bildergalerie' : 'Bildvorschau';
    previous.hidden=next.hidden=images.length<2;
    caption.hidden=!gallery;
    showImage(Number(photo.dataset.galleryStart)||0);
    previousOverflow=document.documentElement.style.overflow;
    document.documentElement.style.overflow='hidden';
    dialog.showModal();closeButton.focus({preventScroll:true});
  }
  function activate(event){
    if(dialog.open||!(event.target instanceof window.Element))return;
    const gallery=event.target.closest(gallerySelector);
    const photo=gallery || event.target.closest(selector);
    if(!photo||(!gallery && photo.closest('button,a')))return;
    if(event.type==='keydown'&&!['Enter',' '].includes(event.key))return;
    if(event.type==='click'&&(event.button!==0||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey))return;
    event.preventDefault();event.stopPropagation();open(photo);
  }
  function keydown(event){
    if(dialog.open){
      if(['Escape','ArrowLeft','ArrowRight'].includes(event.key))event.stopPropagation();
      if(images.length>1 && ['ArrowLeft','ArrowRight'].includes(event.key)){
        event.preventDefault();
        showImage(index + (event.key==='ArrowRight' ? 1 : -1));
      }
      return;
    }
    activate(event);
  }
  function outside(event){const r=dialog.getBoundingClientRect();return event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom;}
  previous.onclick=()=>showImage(index-1);
  next.onclick=()=>showImage(index+1);
  closeButton.onclick=()=>dialog.close();
  dialog.addEventListener('pointerdown',event=>{outsideStart=event.target===dialog&&outside(event);});
  dialog.addEventListener('click',event=>{if(outsideStart&&event.target===dialog&&outside(event))dialog.close();outsideStart=false;});
  dialog.addEventListener('close',()=>{
    image.onload=image.onerror=null;image.removeAttribute('src');image.hidden=true;
    dialog.removeAttribute('aria-busy');
    images=[];
    document.documentElement.style.overflow=previousOverflow;
    if(opener?.isConnected)opener.focus({preventScroll:true});opener=null;
  });
  enhance(document.body);
  for(const gallery of document.querySelectorAll(gallerySelector)){
    gallery.setAttribute('aria-haspopup','dialog');
    gallery.setAttribute('aria-controls',dialog.id);
    gallery.classList.add('suite-photo-trigger');
  }
  function openLinkedGallery(){
    const hash=window.location.hash.slice(1);
    if(!hash.startsWith('galerie-') || dialog.open)return;
    const target=document.getElementById(hash);
    if(target?.matches(gallerySelector))open(target);
  }
  window.addEventListener('hashchange',openLinkedGallery);
  openLinkedGallery();
  const observer=new window.MutationObserver(records=>{
    for(const record of records){
      if(record.type==='attributes')enhance(record.target);
      else for(const node of record.addedNodes)enhance(node);
    }
  });
  if(!document.querySelector('.newsletter-shell'))observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['src','alt','data-suite-photo']});
  document.addEventListener('click',activate,true);
  document.addEventListener('keydown',keydown,true);
  return {dialog,destroy(){if(dialog.open)dialog.close();observer.disconnect();window.removeEventListener('hashchange',openLinkedGallery);document.removeEventListener('click',activate,true);document.removeEventListener('keydown',keydown,true);dialog.remove();}};
}

// Only browser editions get a viewer. The email itself remains script-free.
export function suitePhotoPreviewHtml(html,styleText=SUITE_PHOTO_PREVIEW_CSS,nonce=''){
  const script='('+createSuitePhotoPreview.toString()+')({window,document,styleText:'+JSON.stringify(styleText)+'});';
  return html.replace('</body>',()=>'<script'+(nonce ? ' nonce="'+nonce+'"' : '')+'>'+script.replaceAll('</script','<\\/script')+'</script></body>');
}
