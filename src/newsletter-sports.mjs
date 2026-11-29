const sportsEscape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

// Published stadium articles already contain the frozen table and fixtures in
// this format. Parse before shortening or flattening any editorial prose.
export function parseNewsletterSports(body) {
  return String(body || '').split(/\n\s*\n/).flatMap(section => {
    const lines = section.split('\n').map(line => line.trim()).filter(Boolean);
    const title = lines[0] || '';
    if (!/^(TABELLE|LETZTE PARTIE|NÄCHSTE SPIELE|HINWEISE|QUELLENSTAND)(?:\s|$)/.test(title)) return [];
    const firstRow = lines.findIndex(line => line.includes('|'));
    if (firstRow < 0) return [{title,notes:lines.slice(1),columns:[],rows:[]}];
    const [columns,...rows] = lines.slice(firstRow).filter(line => line.includes('|')).map(line => line.split('|').map(cell => cell.trim()));
    return [{title,notes:lines.slice(1,firstRow),columns,rows:rows.filter(row => row.length === columns.length)}];
  });
}

// Same team matching as the stadium reader: shared fixture participants also
// resolve SG names and reserve teams whose editorial labels differ.
export function newsletterSportsOwnTeam(body,sections = parseNewsletterSports(body)) {
  const normalize = name => name.toLocaleLowerCase('de-DE').replace(/\s*\((?:\d+er|flex)\)\s*/g,' ').replace(/\s+zg\.?$/,'').replace(/\s+/g,' ').trim();
  const names = sections.find(section => section.title.startsWith('TABELLE'))?.rows.map(row => row[1]) || [];
  const fixtures = sections.filter(section => /^(LETZTE PARTIE|NÄCHSTE SPIELE)/.test(section.title)).flatMap(section => section.rows.map(row => (row[2] || '').split(' – ').map(normalize))).filter(pair => pair.length === 2 && pair.every(Boolean));
  const common = fixtures.length > 1 ? [...new Set(fixtures[0])].filter(name => fixtures.every(pair => pair.includes(name))) : [];
  if (common.length === 1) {
    const matches = names.filter(name => normalize(name) === common[0]);
    if (matches.length === 1) return matches[0];
  }
  const heading = String(body || '').split('\n')[0].replace(/^SPORT KOMPAKT · /,'');
  const reserve = heading.match(/\b[A-D]([1-9])[- ](?:Junior|Jugend)/i)?.[1];
  const expected = normalize(heading.split(' · ')[0] + (reserve && reserve !== '1' ? ` ${reserve}` : ''));
  const matches = names.filter(name => normalize(name).replace(/^sg\s+/,'') === expected.replace(/^sg\s+/,''));
  return matches.length === 1 ? matches[0] : null;
}

export function renderNewsletterSports(body) {
  const sections = parseNewsletterSports(body);
  if (!sections.length) return '<p style="margin:0 0 16px;font-size:14px;line-height:22px;">Die Sportübersicht ist über den Weiterlesen-Link verfügbar.</p>';
  const ownTeam = newsletterSportsOwnTeam(body,sections);
  const shortHeaders = {Platz:'Pl.',Spiele:'Sp.',Punkte:'Pkt.',Uhrzeit:'Zeit',Ergebnis:'Erg.'};
  const markup = sections.map(section => {
    const standings = section.title.startsWith('TABELLE');
    const widths = standings && section.columns.length === 5 ? [8,48,12,17,15] : section.columns.length === 4 ? [22,16,46,16] : [];
    const teamColumn = standings ? 1 : 2;
    const cellStyle = index => `padding:8px ${!standings && index === 1 ? 3 : 5}px;text-align:${index === teamColumn ? 'left' : 'center'};vertical-align:top;overflow-wrap:anywhere;${!standings && index === 1 ? 'white-space:nowrap;font-size:11px;' : ''}${widths[index] ? `width:${widths[index]}%;` : ''}`;
    const note = /^(HINWEISE|QUELLENSTAND)/.test(section.title);
    const notes = section.notes.map(line => `<p style="margin:4px 0 8px;font-size:${note ? 11 : 13}px;line-height:19px;color:#52665a;">${sportsEscape(line)}</p>`).join('');
    const table = section.columns.length ? `<table ${standings ? 'data-newsletter-standings' : 'data-newsletter-fixtures'} aria-label="${sportsEscape(section.title)}" width="100%" cellpadding="0" cellspacing="0" style="width:100%;table-layout:fixed;border-collapse:collapse;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;"><thead><tr>${section.columns.map((column,index) => `<th scope="col" bgcolor="#17613a" style="${cellStyle(index)}background-color:#17613a;color:#ffffff;font-weight:bold;">${sportsEscape(shortHeaders[column] || column)}</th>`).join('')}</tr></thead><tbody>${section.rows.map((row,index) => {
      const ours = standings && ownTeam && row[1] === ownTeam;
      const color = ours ? '#e0eedc' : index % 2 ? '#f1f5f1' : '#ffffff';
      return `<tr${ours ? ' data-own-team' : ''}>${row.map((cell,column) => {
        const value = !standings && column === 0 ? sportsEscape(cell).replace(/^(\d{2}\.\d{2}\.)(\d{4})$/,'$1<br>$2') : sportsEscape(cell);
        return `<td bgcolor="${color}" style="${cellStyle(column)}background-color:${color};color:#193d2b;border-bottom:1px solid #dce4d9;${ours ? 'font-weight:bold;' : ''}">${value}</td>`;
      }).join('')}</tr>`;
    }).join('')}</tbody></table>` : '';
    return `<div style="margin:0 0 ${note ? 12 : 22}px;"><h3 style="margin:0 0 8px;color:#17613a;font-size:${note ? 11 : 16}px;line-height:22px;">${sportsEscape(section.title)}</h3>${notes}${table}</div>`;
  }).join('');
  return `<div data-newsletter-sports style="clear:both;">${markup}</div>`;
}
