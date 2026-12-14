import { appPath } from '../../app-path.js?v=a80ca333814f8fd7';

const frame = document.getElementById('email-frame');
const plain = document.getElementById('email-text');
const subject = document.getElementById('subject');
const error = document.getElementById('preview-error');
const stage = document.getElementById('stage');
const select = document.getElementById('template-select');
const links = [...document.querySelectorAll('[data-type]')];
const formats = [...document.querySelectorAll('[data-format]')];
const widths = [...document.querySelectorAll('button[data-width]')];
let sample = null;
let format = 'html';
let latest = 0;
let observer;

function fitFrame() {
  const body = frame.contentDocument?.body;
  if (frame.hidden || !body) return;
  const height = Math.ceil(body.getBoundingClientRect().height);
  if (height > 0) frame.style.height = height + 'px';
}

function showFormat() {
  for (const button of formats) {
    button.setAttribute('aria-pressed', String(button.dataset.format === format));
  }
  frame.hidden = !sample || format !== 'html';
  plain.hidden = !sample || format !== 'text';
  if (!frame.hidden) requestAnimationFrame(fitFrame);
}

async function load() {
  const type = links.find(link => link.hash === location.hash)?.dataset.type || 'approved';
  const version = ++latest;
  for (const link of links) {
    if (link.dataset.type === type) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  select.value = type;
  sample = null;
  error.hidden = true;
  stage.setAttribute('aria-busy', 'true');
  subject.textContent = 'Loading preview…';
  showFormat();
  try {
    const response = await fetch(appPath('api/email-preview') + '?type=' + type, { cache: 'no-cache' });
    if (!response.ok) throw new Error('Preview unavailable');
    const data = await response.json();
    if (version !== latest) return;
    if (![data.subject, data.html, data.text].every(value => typeof value === 'string')) {
      throw new Error('Incomplete preview');
    }
    sample = data;
    subject.textContent = data.subject;
    plain.textContent = data.text;
    frame.title = data.subject;
    frame.srcdoc = data.html;
    showFormat();
  } catch {
    if (version !== latest) return;
    subject.textContent = 'Preview unavailable';
    error.hidden = false;
  } finally {
    if (version === latest) stage.setAttribute('aria-busy', 'false');
  }
}

frame.addEventListener('load', () => {
  observer?.disconnect();
  const doc = frame.contentDocument;
  if (!doc?.body) return;
  for (const link of doc.querySelectorAll('a[href]')) {
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
  observer = new ResizeObserver(fitFrame);
  observer.observe(doc.body);
  fitFrame();
});

for (const button of formats) {
  button.addEventListener('click', () => {
    format = button.dataset.format;
    showFormat();
  });
}
for (const button of widths) {
  button.addEventListener('click', () => {
    stage.dataset.width = button.dataset.width;
    for (const option of widths) option.setAttribute('aria-pressed', String(option === button));
    requestAnimationFrame(fitFrame);
  });
}
select.addEventListener('change', () => { location.hash = select.value; });
document.querySelector('.skip-preview').addEventListener('click', event => {
  event.preventDefault();
  document.getElementById('sample').focus();
});
document.getElementById('retry-preview').addEventListener('click', load);
window.addEventListener('hashchange', load);
load();
