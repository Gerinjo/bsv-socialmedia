function newsletterBannersCard(issue,open,esc) {
  const blocks = issue.newsletter_settings?.banners || [];
  return `<details id="edNewsletterBanners" class="ed-context-card ed-newsletter-section" data-newsletter-section="banners" ${open?'open':''}>
    <summary><strong>Banner & Bannergruppen</strong><span>${blocks.length ? blocks.length+' im Layout' : 'Mitgliedschaft, Förderverein & mehr'}</span></summary>
    <div class="ed-accordion-content">
      <div class="toolbar"><button type="button" id="edAddBanner" data-create="1">＋ Banner</button>
        <button type="button" id="edAddBannerGroup" data-create="2" class="ghost">＋ Bannergruppe</button></div>
      <p class="small">In einer Gruppe stehen die Banner nebeneinander, auf dem Smartphone untereinander. Die Position legst du unter „Layout & Reihenfolge“ fest.</p>
      ${blocks.map((block,i)=>`<div class="ed-banner-block">
        <div class="toolbar"><strong>${block.items.length>1?'Bannergruppe':'Banner'} ${i+1}</strong>
          ${newsletterLayoutHidden(issue,'banner:'+block.id)?'<small class="ed-layout-hidden-label">Ausgeblendet</small>':''}
          <button type="button" class="ghost" data-edit="${i}">Bearbeiten</button>
          <button type="button" class="ghost" data-delete="${i}">Entfernen</button></div>
        <div class="ed-banner-sample">${renderNewsletterBanner(block,esc,{assetOrigin:''}).html}</div>
      </div>`).join('')}
      <p class="small" role="status" data-status></p>
    </div>
  </details>`;
}

function wireNewsletterBanners(root,{issue,esc,colors,theme,save}) {
  const blocks=issue.newsletter_settings?.banners || [];
  const presets=NEWSLETTER_BANNER_PRESETS;
  const newItem=(preset,id=crypto.randomUUID())=>{
    const background=colors[preset?.color || 'panel'];
    return {id,title:preset?.title || '',copy:preset?.copy || '',button:preset?.button || 'Mehr erfahren',
      url:preset?.url || 'https://bsvnordstern.de/',mode:'color',motif:preset?.key || theme,
      background,foreground:suiteBrandTextOn(background,colors.ink)};
  };
  root.onclick=async event=>{
    const button=event.target.closest('button');
    if (!button) return;
    if (button.dataset.create) {
      open({id:crypto.randomUUID(),items:presets.slice(0,Number(button.dataset.create)).map(p=>newItem(p))});
    } else if (button.hasAttribute('data-edit')) {
      open(structuredClone(blocks[button.dataset.edit]));
    } else if (button.hasAttribute('data-delete')) {
      const index=Number(button.dataset.delete);
      if(!confirm(`„${blocks[index].items.map(item=>item.title).join(' · ')}“ aus dieser Ausgabe entfernen?`))return;
      button.disabled=true;
      try { await save(blocks.filter((_,i)=>i!==index)); }
      catch(error){root.querySelector('[data-status]').textContent=error.message;button.disabled=false;}
    }
  };

  function open(block) {
    const items=block.items;
    for (const item of items) if (item.mode==='art') delete item.ai;
    const dialog=document.createElement('dialog');
    dialog.className='ed-banner-dialog';
    dialog.setAttribute('aria-labelledby','edBannerHeading');
    dialog.innerHTML=`<div class="dialog-header"><div><span class="editorial-eyebrow">Newsletter</span><h2 id="edBannerHeading"></h2></div>
      <button type="button" data-close class="ghost" aria-label="Schließen">✕</button></div>
      <form id="edBannerForm">
        <div class="ed-banner-scroll">
          <div class="toolbar ed-banner-tabs"></div>
          <div class="ed-banner-grid"><div class="ed-banner-fields"></div>
            <div class="ed-banner-preview">
              <div class="ed-event-heading"><strong>Vorschau</strong><a data-check target="_blank" rel="noopener">Link prüfen ↗</a></div>
              <div class="ed-banner-sample"></div>
              <p class="small" data-contrast></p>
            </div>
          </div>
        </div>
        <div class="toolbar ed-banner-actions"><span role="alert"></span><button type="button" class="ghost" data-close>Abbrechen</button><button type="submit">Speichern</button></div>
      </form>`;
    root.append(dialog);
    const get=selector=>dialog.querySelector(selector);
    const form=get('form'),fields=get('.ed-banner-fields'),error=get('[role=alert]');
    let index=0,waiting=false;
    const setWaiting=value=>{
      waiting=value;
      dialog.querySelector('.ed-banner-scroll').inert=value;
      dialog.querySelectorAll('.ed-banner-actions button,[data-close]').forEach(button=>button.disabled=value);
    };
    dialog.onclose=()=>dialog.remove();
    dialog.oncancel=e=>{if(waiting)e.preventDefault();};
    function preview() {
      const item=items[index];
      get('.ed-banner-sample').innerHTML=renderNewsletterBanner({items:[item]},esc,{editing:true,assetOrigin:''}).html;
      const link=get('[data-check]');
      try { link.href=newsletterBannerUrl(item.url);link.hidden=false; }
      catch {link.removeAttribute('href');link.hidden=true;}
      get('[data-contrast]').textContent=suiteBrandTextOn(item.background,item.foreground)!==item.foreground
        ? 'Der Text ist schwer lesbar. Wähle eine andere Schriftfarbe oder nutze eine der Theme-Farben.' : '';
    }
    function render() {
      const item=items[index],group=items.length>1;
      const preset=presets.find(p=>p.url===item.url && p.title===item.title && p.button===item.button);
      const option=(value,label,selected)=>`<option value="${esc(value)}" ${value===selected?'selected':''}>${esc(label)}</option>`;
      const input=(key,label,max,required=true)=>`<label class="ed-cover-field">${label}<input name="${key}" maxlength="${max}" ${required?'required':''} value="${esc(item[key]||'')}"></label>`;
      get('h2').textContent=group?'Bannergruppe bearbeiten':'Banner bearbeiten';
      get('.ed-banner-tabs').innerHTML=items.map((_,i)=>`<button type="button" data-item="${i}" aria-pressed="${i===index}" class="${i===index?'':'ghost'}">Banner ${i+1}</button>`).join('')+
        `<button type="button" class="ghost" data-add>＋ Weiterer Banner</button>`;
      fields.innerHTML=`${group?`<div class="toolbar">
        <button type="button" class="ghost" data-move="-1" ${index===0?'disabled':''} aria-label="Nach links">←</button>
        <button type="button" class="ghost" data-move="1" ${index===items.length-1?'disabled':''} aria-label="Nach rechts">→</button>
        <button type="button" class="ghost" data-remove>Aus Gruppe entfernen</button></div>`:''}
        <label class="ed-cover-field">Vorlage
          <select name="preset">
            ${presets.map(p=>option(p.key,p.label,preset?.key)).join('')}${option('custom','Eigener Banner',preset?.key || 'custom')}
          </select></label>
        ${input('title','Überschrift',100)}
        ${input('copy','Kurztext (optional)',240,false)}
        ${input('button','Button-Text',55)}
        ${input('url','Ziel-Link',2048)}
        <div class="ed-banner-modes" role="group" aria-label="Gestaltung">
          ${[['color','Nur Farbe'],['art','KI-Motiv'],['upload','Bild hochladen']].map(([value,label])=>`<button type="button" data-mode="${value}" aria-pressed="${item.mode===value}" class="${item.mode===value?'':'ghost'}">${label}</button>`).join('')}
        </div>
        ${item.mode==='art'?`<label class="ed-cover-field">KI-generiertes Bild
          <select name="motif">${NEWSLETTER_BANNER_ART.map(art=>option(art.key,art.label+(art.key===theme?' · aktuelles Theme':''),item.motif)).join('')}</select>
          <small>Der KI-Hinweis erscheint automatisch im Newsletter.</small></label>`:''}
        ${item.mode==='upload'?`<label class="ed-cover-field">Bild auswählen (JPG, PNG, WebP bis 5 MB)
          <input type="file" accept="image/jpeg,image/png,image/webp" name="upload"></label>
          ${input('alt','Bildbeschreibung',140)}
          <label class="ed-cover-check"><input name="ai" type="checkbox" ${item.ai?'checked':''}>Dieses Bild wurde mit KI erstellt</label>`:''}
        <div class="ed-cover-fields">${[['background','Hintergrund'],['foreground','Schriftfarbe']].map(([name,label])=>`<label class="ed-cover-field">${label}<input type="color" name="${name}" value="${item[name]}"></label>`).join('')}</div>
        <div class="toolbar ed-banner-colors"><small>Theme-Farben</small>${['accent','panel','primary','surface','background'].map(key=>`<button type="button" data-color="${key}" title="${colors[key]}" aria-label="Theme-Farbe ${colors[key]}" style="background:${colors[key]};color:${suiteBrandTextOn(colors[key],colors.ink)}">Aa</button>`).join('')}</div>`;
      preview();
    }
    form.oninput=e=>{
      const {name,value,checked}=e.target;
      if (!name || name==='upload' || name==='preset') return;
      items[index][name]=name==='ai'?checked:value;
      error.textContent='';
      preview();
    };
    form.onchange=async e=>{
      if (e.target.name==='preset') {
        items[index]=newItem(presets.find(p=>p.key===e.target.value),items[index].id);
        render();
        return;
      }
      const file=e.target.files?.[0];
      if (!file) return;
      setWaiting(true);
      try {
        const dataUrl=await editorialUploadJpeg(file);
        Object.assign(items[index],{dataUrl,photo_url:'',alt:items[index].alt || file.name.replace(/\.[^.]+$/,'').slice(0,140)});
        error.textContent='';
        render();
      } catch(err){error.textContent=err.message;}
      finally { setWaiting(false); }
    };
    dialog.onclick=e=>{
      const button=e.target.closest('button[type=button]');
      if (!button || waiting) return;
      const data=button.dataset,item=items[index];
      if ('close' in data) return dialog.close();
      error.textContent='';
      if ('item' in data) index=Number(data.item);
      if ('add' in data) {
        const preset=presets.find(p=>!items.some(other=>other.url===p.url));
        items.push(newItem(preset));
        index=items.length-1;
      }
      if ('remove' in data) {
        items.splice(index,1);
        index=Math.min(index,items.length-1);
      }
      if (data.move) {
        const next=index+Number(data.move);
        [items[index],items[next]]=[items[next],items[index]];
        index=next;
      }
      if (data.mode) {
        item.mode=data.mode;
        item.motif ||= presets.find(p=>p.url===item.url)?.key || theme;
      }
      if (data.color) {
        item.background=colors[data.color];
        item.foreground=suiteBrandTextOn(item.background,colors.ink);
      }
      render();
    };
    form.onsubmit=async e=>{
      e.preventDefault();
      if(waiting)return;
      for(const [i,item] of items.entries()) {
        try {
          newsletterBannerUrl(item.url);
          if(!item.title.trim() || !item.button.trim())throw new Error('Bitte Überschrift und Button-Text eingeben.');
          if(item.mode==='upload' && ((!item.dataUrl && !item.photo_url) || !item.alt?.trim()))throw new Error('Bitte Bild und Bildbeschreibung ergänzen.');
        } catch(err){index=i;render();error.textContent=err.message;return;}
      }
      const updated=blocks.filter(b=>b.id!==block.id);
      const position=blocks.findIndex(b=>b.id===block.id);
      updated.splice(position<0?updated.length:position,0,block);
      // Signed preview URLs and storage paths never authorize an existing image.
      const payload=updated.map(b=>({...b,items:b.items.map(({photo_url,photo_path,dataUrl,...item})=>item.mode==='upload'?{...item,dataUrl}:item)}));
      setWaiting(true);
      error.textContent='Wird gespeichert …';
      try { await save(payload);dialog.close(); }
      catch(err){error.textContent=err.message;setWaiting(false);}
    };
    render();
    dialog.showModal();
  }
}
