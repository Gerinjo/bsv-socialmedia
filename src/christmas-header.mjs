export const BSV_CHRISTMAS_HEADER = {
  background:'#092f20',
  ink:'#f7f6ee',
  muted:'#d4e5d8',
  accent:'#ead8a4',
  image:'https://suite.bsvnordstern.de/brand/headers/christmas-v1.png',
  position:'right center',
};

export const BSV_LIGHT_HEADER_V1_IMAGE = 'https://suite.bsvnordstern.de/brand/headers/light-v1.png';
export const BSV_LIGHT_HEADER = {
  background:'#ffffff',
  ink:'#26332c',
  muted:'#164f32',
  accent:'#164f32',
  image:'https://suite.bsvnordstern.de/brand/headers/light-v2.png',
  position:'right center',
};

export const BSV_ORGANIC_HEADER_VIEWBOX = '0 0 1440 560';

function organicHeaderShapes(background,[upper,middle,lower],stroke,opacity=['.55','.8','.45']) {
  return `
  ${background ? `<rect width="1440" height="560" fill="${background}"/>` : ''}
  <path d="M0 0H1440V216C1220 336 1118 118 885 137C585 162 390 324 0 179Z" fill="${upper}" opacity="${opacity[0]}"/>
  <path d="M0 383C262 248 397 365 663 401C947 440 1097 263 1440 344V560H0Z" fill="${middle}" opacity="${opacity[1]}"/>
  <path d="M0 501C279 575 411 413 722 460C981 499 1188 593 1440 451V560H0Z" fill="${lower}" opacity="${opacity[2]}"/>
  <g fill="none" stroke="${stroke}" stroke-width="2">
    <path d="M-30 190C335 345 589 151 889 132C1113 117 1265 331 1470 196" opacity=".22"/>
    <path d="M-30 499C222 587 432 405 729 453C970 492 1226 586 1470 432" opacity=".34"/>
    <circle cx="1222" cy="65" r="142" opacity=".26"/>
    <circle cx="1222" cy="65" r="220" opacity=".19"/>
    <circle cx="1222" cy="65" r="302" opacity=".13"/>
  </g>`;
}

const organicHeaderSvg = shapes => `<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="560" viewBox="${BSV_ORGANIC_HEADER_VIEWBOX}">${shapes}</svg>`;
export const BSV_CHRISTMAS_SHAPES = organicHeaderShapes(BSV_CHRISTMAS_HEADER.background,['#164f32','#061f15','#236342'],BSV_CHRISTMAS_HEADER.accent);
export const BSV_LIGHT_SHAPES = organicHeaderShapes(BSV_LIGHT_HEADER.background,['#e7e9e8','#f1f2f1','#cfd4d2'],'#87928c');
export const BSV_CHRISTMAS_HEADER_SVG = organicHeaderSvg(BSV_CHRISTMAS_SHAPES);
export const BSV_LIGHT_HEADER_SVG = organicHeaderSvg(BSV_LIGHT_SHAPES);
// The same pale grays over white, without an opaque canvas behind live text.
export const BSV_LIGHT_EMAIL_OVERLAY_SVG = organicHeaderSvg(
  organicHeaderShapes(null,['#0f2319','#1f2f1f','#0f281e'],'#87928c',['.055','.05','.09'])
);
