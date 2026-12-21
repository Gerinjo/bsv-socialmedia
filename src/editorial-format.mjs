// The body stays plain text. Ranges are [start, end, style] in UTF-16 offsets,
// end exclusive. Lists belong to the newline after a line, including the
// editor's implicit final newline. No HTML from the editor is stored or trusted.
export function editorialFormat(body, ranges) {
  if (ranges == null) return [];
  const invalid = () => { throw new Error('Ungültige Textformatierung. Bitte die Formatierung prüfen.'); };
  if (!Array.isArray(ranges) || ranges.length > body.length + 1) invalid();
  const text = body + '\n';
  let cursor = 0;
  for (const range of ranges) {
    if (!Array.isArray(range) || range.length !== 3) invalid();
    const [start, end, style] = range;
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < cursor ||
        end <= start || end > text.length || typeof style !== 'string' ||
        /[\uDC00-\uDFFF]/.test(text.charAt(start)) || /[\uDC00-\uDFFF]/.test(text.charAt(end))) invalid();
    if (style === 'bullet' || style === 'ordered') {
      if (end !== start + 1 || text[start] !== '\n') invalid();
    } else if (!style || !/^b?i?u?$/.test(style) || text.slice(start, end).includes('\n')) invalid();
    cursor = end;
  }
  return ranges;
}

export function editorialDelta(body, format) {
  const ops = [], text = body + '\n';
  let cursor = 0;
  for (const [start, end, style] of editorialFormat(body, format)) {
    if (cursor < start) ops.push({insert:text.slice(cursor,start)});
    const attributes = {};
    if (style === 'ordered' || style === 'bullet') attributes.list = style;
    else {
      if (style.includes('b')) attributes.bold = true;
      if (style.includes('i')) attributes.italic = true;
      if (style.includes('u')) attributes.underline = true;
    }
    ops.push({insert:text.slice(start,end), attributes});
    cursor = end;
  }
  if (cursor < text.length) ops.push({insert:text.slice(cursor)});
  return {ops};
}

export function editorialContent(ops) {
  let text = '';
  const format = [];
  for (const {insert, attributes = {}} of ops) {
    if (typeof insert !== 'string') throw new Error('Im Beitrag sind nur Text und Listen möglich.');
    const style = (attributes.bold ? 'b' : '') + (attributes.italic ? 'i' : '') + (attributes.underline ? 'u' : '');
    if (style || attributes.list) {
      for (const part of insert.matchAll(/[^\n]+|\n/g)) {
        const mark = part[0] === '\n' ? attributes.list : style;
        const start = text.length + part.index;
        if (mark) format.push([start, start + part[0].length, ['checked','unchecked'].includes(mark) ? 'bullet' : mark]);
      }
    }
    text += insert;
  }
  const body = text.replace(/\n$/, '');
  return {body, body_format:editorialFormat(body,format)};
}

// Clip the original ranges to the exact excerpt. Keep the marker of a list
// item even when the last word falls in the middle of that item's text.
export function editorialBlocks(body, format, excerpt = body) {
  const ranges = editorialFormat(body, format);
  const clipped = excerpt !== body && excerpt.endsWith('…') && excerpt !== body.trim();
  const offset = excerpt === body ? 0 : body.length - body.trimStart().length;
  const limit = offset + excerpt.length - (clipped ? 1 : 0);
  const blocks = [];
  let pos = 0, index = 0, number = 0;
  for (const line of body.split('\n')) {
    if (pos > limit) break;
    const end = pos + line.length, from = Math.max(pos,offset), to = Math.min(end,limit);
    const marks = [];
    let list;
    while (index < ranges.length && ranges[index][0] <= end) {
      const [a,b,style] = ranges[index++];
      if (a === end) list = style;
      else if (a < to && b > from) marks.push([Math.max(a-from,0),Math.min(b,to)-from,style]);
    }
    number = list === 'ordered' ? number + 1 : 0;
    if (from <= to && (to > from || list)) {
      const text = body.slice(from,to) + (clipped && to === limit ? '…' : '');
      blocks.push({type:'paragraph', text, ...(marks.length ? {marks} : {}), ...(list ? {list, number} : {})});
    }
    pos = end + 1;
  }
  return blocks;
}

export function editorialInline(block, escape) {
  const {text, marks = [], offset = 0} = block;
  let html = '', cursor = 0;
  for (const [a,b,style] of marks) {
    const start = Math.max(a-offset,0), end = Math.min(b-offset,text.length);
    if (end <= start) continue;
    html += escape(text.slice(cursor,start));
    let part = escape(text.slice(start,end));
    if (style.includes('u')) part = '<u>' + part + '</u>';
    if (style.includes('i')) part = '<em>' + part + '</em>';
    if (style.includes('b')) part = '<strong>' + part + '</strong>';
    html += part;
    cursor = end;
  }
  return html + escape(text.slice(cursor));
}

export function editorialListText(block) {
  return (block.list === 'ordered' ? block.number + '. ' : block.list ? '• ' : '') + block.text;
}

export function editorialBodyHtml(blocks, escape, mailText = null) {
  const style = mailText ? ' style="margin:0 0 16px;font-size:16px;line-height:26px;"' : '';
  let html = '', open = '';
  for (const block of blocks) {
    const tag = block.list === 'ordered' ? 'ol' : block.list === 'bullet' ? 'ul' : '';
    if (tag !== open) {
      if (open) html += '</' + open + '>';
      if (tag) {
        const start = tag === 'ol' && block.number > 1 ? ' start="' + Number(block.number) + '"' : '';
        html += '<' + tag + start + style + '>';
      }
      open = tag;
    }
    const inline = mailText ? mailText(block.text,block.marks) : editorialInline(block,escape);
    html += tag ? '<li>' + inline + '</li>' : '<p' + style + '>' + inline + '</p>';
  }
  return html + (open ? '</' + open + '>' : '');
}
