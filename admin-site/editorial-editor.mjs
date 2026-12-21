// Quill is bundled locally. Only text, emphasis and flat lists cross the API.
export function createArticleEditor(form) {
  const field = form.elements.body;
  const toolbar = form.querySelector('#edFormat');
  const container = form.querySelector('#edBody');
  const editor = new Quill(container, {
    formats: ['bold','italic','underline','list'],
    placeholder: 'Hier ist Platz für euren Beitrag …',
    modules: {toolbar:false, history:{delay:650, userOnly:true}},
  });
  const root = editor.root;
  form.querySelector('#edBodyLabel').onclick = () => editor.focus();
  root.setAttribute('role','textbox');
  root.setAttribute('aria-multiline','true');
  root.setAttribute('aria-labelledby','edBodyLabel');
  root.spellcheck = true;
  root.lang = 'de';
  const actions = [
    ['bold','Fett','<b>F</b>','B'],
    ['italic','Kursiv','<i>K</i>','I'],
    ['underline','Unterstreichen','<u>U</u>','U'],
    ['bullet','Aufzählung','<path d="M9 5h12M9 12h12M9 19h12"/><path stroke-width="3" d="M4 5h.1M4 12h.1M4 19h.1"/>'],
    ['ordered','Nummerierte Liste','<path d="M10 6h11M10 18h11M3 4l2-1v6m-2 0h4m-4 7a2 2 0 1 1 4 0l-4 5h4"/>'],
    ['clean','Formatierung entfernen','<path d="M5 5h15m-7 0-5 14M5 19h6m4-5 6 6m0-6-6 6"/>'],
    ['undo','Rückgängig','<path d="M9 5 3 11l6 6M3 11h11a6 6 0 0 1 6 6v2"/>','Z'],
    ['redo','Wiederholen','<path d="m15 5 6 6-6 6m6-6H10a6 6 0 0 0-6 6v2"/>','Shift+Z'],
  ];
  let selection = {index:0, length:0};
  let bodyFormat = [];
  let loading = false;
  const buttons = new Map();
  function paint() {
    const formats = editor.getFormat(selection);
    for (const [action,button] of buttons) {
      if (action === 'undo' || action === 'redo') {
        button.disabled = !editor.isEnabled() || !editor.history.stack[action].length;
      } else if (action !== 'clean') {
        button.setAttribute('aria-pressed',String(formats[action] === true || formats.list === action));
      }
    }
  }
  function apply(action) {
    if (!editor.isEnabled()) return;
    editor.focus({preventScroll:true});
    editor.setSelection(selection,'silent');
    const {index,length} = selection;
    const formats = editor.getFormat(selection);
    editor.history.cutoff();
    if (action === 'undo' || action === 'redo') editor.history[action]();
    else if (action === 'clean') {
      if (length) editor.removeFormat(index,length,'user');
      else for (const name of ['bold','italic','underline','list']) editor.format(name,false,'user');
    } else if (action === 'ordered' || action === 'bullet') {
      editor.format('list', formats.list === action ? false : action, 'user');
    } else editor.format(action,!formats[action],'user');
    editor.history.cutoff();
    paint();
  }
  for (const [action,label,icon,key] of actions) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.format = action;
    button.title = label + (key ? ' (' + (/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Strg+') + key + ')' : '');
    button.setAttribute('aria-label',label);
    button.innerHTML = icon.startsWith('<path')
      ? '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + icon + '</svg>'
      : icon;
    button.onmousedown = e => e.preventDefault();
    button.onclick = () => apply(action);
    toolbar.append(button);
    buttons.set(action,button);
  }
  editor.on('editor-change', (event, range) => {
    if (loading) return;
    if (event === 'selection-change' && range) selection = range;
    if (event === 'text-change') {
      const content = editorialContent(editor.getContents().ops);
      field.value = content.body;
      bodyFormat = content.body_format;
      root.setAttribute('aria-invalid', String(field.value.length > field.maxLength));
      field.dispatchEvent(new Event('input',{bubbles:true}));
    }
    queueMicrotask(paint);
  });

  return {
    load(format) {
      loading = true;
      try {
        bodyFormat = format || [];
        selection = {index:0,length:0};
        editor.setContents(editorialDelta(field.value,bodyFormat),'silent');
        editor.history.clear();
        root.scrollTop = 0;
        root.removeAttribute('aria-invalid');
      } finally { loading = false; }
      paint();
    },
    setLocked(busy, plain) {
      const disabled = busy || field.readOnly;
      toolbar.hidden = plain || field.readOnly;
      if (editor.isEnabled() === disabled) editor.enable(!disabled);
      root.setAttribute('aria-readonly',String(disabled));
      paint();
    },
    get format() { return bodyFormat; },
    dictation: {
      get value() { return field.value; },
      get maxLength() { return field.maxLength; },
      get selectionStart() { return selection.index; },
      setRangeText(text,start) {
        editor.insertText(start,text,'api');
        selection = {index:start + text.length,length:0};
      },
    },
  };
}
