export const BSV_CHRISTMAS_HEADER = {
  background:'#092f20',
  ink:'#f7f6ee',
  muted:'#d4e5d8',
  accent:'#ead8a4',
  image:'https://suite.bsvnordstern.de/brand/headers/christmas-v1.png',
  position:'right center',
};

export const BSV_CHRISTMAS_VIEWBOX = '0 0 1440 560';

export const BSV_CHRISTMAS_SHAPES = `
  <rect width="1440" height="560" fill="${BSV_CHRISTMAS_HEADER.background}"/>
  <path d="M0 0H1440V216C1220 336 1118 118 885 137C585 162 390 324 0 179Z" fill="#164f32" opacity=".55"/>
  <path d="M0 383C262 248 397 365 663 401C947 440 1097 263 1440 344V560H0Z" fill="#061f15" opacity=".8"/>
  <path d="M0 501C279 575 411 413 722 460C981 499 1188 593 1440 451V560H0Z" fill="#236342" opacity=".45"/>
  <g fill="none" stroke="${BSV_CHRISTMAS_HEADER.accent}" stroke-width="2">
    <path d="M-30 190C335 345 589 151 889 132C1113 117 1265 331 1470 196" opacity=".22"/>
    <path d="M-30 499C222 587 432 405 729 453C970 492 1226 586 1470 432" opacity=".34"/>
    <circle cx="1222" cy="65" r="142" opacity=".26"/>
    <circle cx="1222" cy="65" r="220" opacity=".19"/>
    <circle cx="1222" cy="65" r="302" opacity=".13"/>
  </g>`;

export const BSV_CHRISTMAS_HEADER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="560" viewBox="${BSV_CHRISTMAS_VIEWBOX}">${BSV_CHRISTMAS_SHAPES}</svg>`;
