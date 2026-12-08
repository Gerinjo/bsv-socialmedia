export const SUITE_BRAND_DEFAULT={background:'#071f16',panel:'#164f32',primary:'#91c82f',accent:'#f4d638',muted:'#a8cbb4',surface:'#f4f1e8',ink:'#10251a'};
export const SUITE_BRAND_PALETTES=[
 {key:'bsv',label:'BSV-Standard',description:'Grün und Gelb · unsere Vereinsfarben',colors:{...SUITE_BRAND_DEFAULT}},
 {key:'bsv_meadow',label:'BSV · Wiesengrün',description:'Sattes Vereinsgrün, frisches Blattgrün und warmes Gelb',colors:{background:'#103d28',panel:'#236342',primary:'#b1d777',accent:'#f0da71',muted:'#d3e9d4',surface:'#f7faf2',ink:'#102e20'}},
 {key:'bsv_light',label:'BSV · Hellgrün',description:'Helle Flächen, dunkles Grün und sanfte grüne Akzente',colors:{background:'#f1f7f3',panel:'#1d6242',primary:'#c9e3b1',accent:'#e7d36c',muted:'#deeadf',surface:'#ffffff',ink:'#173d2a'}},
 {key:'bsv_white',label:'BSV · Weiß & Dunkelgrün',description:'Weiß als Basis, neutrale Grautöne und BSV-Dunkelgrün statt Gelb',colors:{background:'#ffffff',panel:'#164f32',primary:'#e4e7e5',accent:'#164f32',muted:'#d2d8d4',surface:'#f5f6f5',ink:'#26332c'}},
 {key:'winter',label:'Winter',description:'BSV-Dunkelgrün, Eisblau und Schneeweiß · mit sanftem Gold',colors:{background:'#0c2630',panel:'#164f32',primary:'#bde4ed',accent:'#ead8a4',muted:'#c7dfe3',surface:'#f5fafc',ink:'#142e36'}},
 {key:'girls_day',label:'Girls’ Day',description:'Violett, Türkis und Sonnengelb · Mut und Zukunft',colors:{background:'#241234',panel:'#62328c',primary:'#75d6d0',accent:'#ffc85a',muted:'#e5c8f3',surface:'#fcf6ff',ink:'#251536'}},
 {key:'pride',label:'CSD · Regenbogen',description:'Für Vielfalt und Zusammenhalt · mit Regenbogenleiste',colors:{background:'#171a36',panel:'#293777',primary:'#28b678',accent:'#ffd447',muted:'#c6d5ff',surface:'#fff8f1',ink:'#17213a'}},
 {key:'summer_festival',label:'Sommerfest',description:'Petrol, Mint und Apricot · sonnig und gesellig',colors:{background:'#07313b',panel:'#0b6673',primary:'#9adbbb',accent:'#ffcc75',muted:'#c4e6e7',surface:'#fff8ed',ink:'#102d36'}},
 {key:'anniversary',label:'Vereinsjubiläum',description:'Tannengrün und Gold · festlich und vertraut',colors:{background:'#11271e',panel:'#204b3a',primary:'#c8dda8',accent:'#e8bf63',muted:'#d6dbc7',surface:'#fcf8ef',ink:'#172b22'}},
 {key:'floodlight',label:'Flutlichtcup',description:'Nachtblau, Eisblau und Orange · Energie am Abend',colors:{background:'#101d36',panel:'#243e6b',primary:'#89d4ee',accent:'#f2a65a',muted:'#cadcf7',surface:'#f4f7fc',ink:'#14233a'}},
];
export const SUITE_PRIDE_RIBBON=['#e40303','#ff8c00','#ffed00','#008026','#004dff','#750787'];
export function suiteBrandPalette(value){
 const colors=suiteBrandColors(value);
 return SUITE_BRAND_PALETTES.find(palette=>Object.keys(SUITE_BRAND_DEFAULT).every(key=>palette.colors[key]===colors[key]))||null;
}
export function suiteBrandRibbon(colors){return suiteBrandPalette(colors)?.key==='pride'?[...SUITE_PRIDE_RIBBON]:[];}
export function suiteBrandTextOn(background,preferred='#10251a'){
 const luminance=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
 const contrast=foreground=>{const a=luminance(background),b=luminance(foreground);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);};
 return contrast(preferred)>=4.5?preferred:contrast('#ffffff')>=contrast('#10251a')?'#ffffff':'#10251a';
}
export function suiteBrandColors(value){
 if(!value||Object.keys(SUITE_BRAND_DEFAULT).some(key=>!/^#[a-f\d]{6}$/i.test(value[key]||'')))throw new Error('Bitte alle sieben BSV-Standardfarben als gültige Hex-Farben angeben.');
 return Object.fromEntries(Object.keys(SUITE_BRAND_DEFAULT).map(key=>[key,value[key].toLowerCase()]));
}
export function suiteBrandVariables(colors){
 const c=suiteBrandColors(colors);
 const mix=(a,b,t)=>'#'+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-t)+parseInt(b.slice(i,i+2),16)*t).toString(16).padStart(2,'0')).join('');
 const luminance=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
 const text=luminance(c.panel)>.179?'#10251a':'#ffffff';
 const ribbon=suiteBrandRibbon(c);
 return {'--brand-ribbon':ribbon.length?`linear-gradient(90deg,${ribbon.map((color,i)=>`${color} ${i*100/6}% ${(i+1)*100/6}%`).join(',')})`:'none','--brand-ribbon-height':ribbon.length?'6px':'0px','--accent':c.panel,'--accent-hover':mix(c.panel,'#000000',.16),'--accent-text':c.panel,'--accent-contrast':text,'--accent-soft':mix(c.panel,'#ffffff',.91),'--accent-subtle':mix(c.panel,'#ffffff',.96),'--accent-border':mix(c.panel,'#ffffff',.76),'--paper':c.surface,'--ink':c.ink,'--mint':mix(c.ink,'#ffffff',.34),'--outline':mix(c.panel,'#ffffff',.82)};
}

// Foreground roles on the hero/footer adapt to light and dark backgrounds.
export function suiteBrandBackgroundText(value){
 const c=suiteBrandColors(value);
 const luminance=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
 const light=luminance(c.background)>.179;
 return {ink:light?c.ink:c.surface,muted:light?c.panel:c.muted,accent:light?c.panel:c.accent};
}
