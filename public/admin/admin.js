import { appPath } from '../app-path.js?v=a80ca333814f8fd7';
import { arrivalTime, attendanceCsv } from './attendance.mjs?v=a80ca333814f8fd7';

const byId = id => document.getElementById(id);
const guestList = byId('guests');
const statuses = { pending: 'Awaiting review', approved: 'Approved', declined: 'Declined' };
const delivery = { sent: 'sent', preview: 'local preview', failed: 'failed', unsent: 'queued', sending: 'sending' };
const labels = { registered: 'Registration receipt', approved: 'Approval email', declined: 'Decision email', reminder: 'Reminder' };
let rows = [];
let loadVersion = 0;
let busy = false;
let declineId;
let noticeTimer;
let eventStartsAt = 0;
let stopBatch = false;

function message(text, error = false) {
  clearTimeout(noticeTimer);
  const box = byId('message');
  box.textContent = text;
  box.classList.toggle('error', error);
  box.hidden = !text;
  if (text && !error) noticeTimer = setTimeout(() => { box.hidden = true; }, 6000);
}

async function request(path, {method = 'GET', data} = {}) {
  const options = { method, cache: 'no-store', credentials: 'same-origin' };
  if (data) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(data);
  }
  const response = await fetch(appPath('api/admin/' + path), options);
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw Object.assign(new Error(result.error || 'The organizer service is unavailable. Try again.'), { status: response.status });
  }
  return result;
}

function showPanel(signedIn) {
  byId('boot').hidden = true;
  byId('reconnect').hidden = true;
  byId('login').hidden = signedIn;
  byId('desk').hidden = !signedIn;
  byId('signout').hidden = !signedIn;
  if (!signedIn) {
    rows = [];
    guestList.replaceChildren();
    byId('password').value = '';
    for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close('cancel');
  }
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function actionButton(label, style, action, person, type) {
  const button = element('button', label, style);
  button.type = 'button';
  button.disabled = busy;
  button.setAttribute('aria-label', label + ' · ' + person.firstName + ' ' + person.lastName);
  button.addEventListener('click', () => {
    if (action === 'decline') {
      declineId = person.id;
      byId('decline-detail').textContent = person.firstName + ' ' + person.lastName + ' will receive a registration decline email.';
      byId('decline-dialog').returnValue = '';
      byId('decline-dialog').showModal();
    } else decide(person.id, action, type);
  });
  return button;
}

function activeEmail(person) {
  return person.status === 'pending' ? 'registered' : person.status;
}

function retryable(person, type) {
  return ['unsent', 'failed', 'sending'].includes(person.emails?.[type]?.status);
}

function canRemind(person) {
  return person.status === 'approved' && !person.checkedInAt && Date.now() < eventStartsAt;
}

function needsEmail(person) {
  return retryable(person, activeEmail(person)) || (canRemind(person) && retryable(person, 'reminder'));
}

function newReminder(person) {
  return canRemind(person) && !person.emails?.reminder;
}

function renderRow(person) {
  const row = element('article', '', 'guest');
  const info = element('div', '', 'guest-info');
  info.append(element('h3', person.firstName + ' ' + person.lastName), element('p', person.email), element('p', person.company + ' · ' + person.title, 'meta'));
  const review = element('div');
  const statusLine = element('div', '', 'guest-statuses');
  statusLine.append(element('span', statuses[person.status], 'status ' + person.status));
  statusLine.append(person.checkedInAt
    ? element('span', 'Checked in', 'attendance checked')
    : element('span', 'Not checked in', 'attendance unchecked'));
  review.append(statusLine);
  if (person.checkedInAt) {
    const arrival = arrivalTime(person.checkedInAt);
    const line = element('p', '', 'meta');
    if (arrival) {
      const time = element('time', arrival.label);
      time.dateTime = arrival.utc;
      line.append('First check-in · ', time);
    } else line.textContent = 'Arrival time unavailable';
    review.append(line);
  }
  review.append(element('p', person.kind === 'guest' ? 'Guest · Invited by ' + person.invitedBy : 'Member', 'meta'));
  const type = activeEmail(person);
  for (const key of [type, 'reminder']) {
    const state = person.emails?.[key]?.status;
    if (state) review.append(element('p', labels[key] + ' · ' + delivery[state], 'meta'));
  }
  const actions = element('div', '', 'actions');
  if (person.status === 'pending') {
    actions.append(actionButton('Approve & send QR', 'primary', 'approve', person), actionButton('Decline', 'secondary', 'decline', person));
  }
  if (retryable(person, type)) actions.append(actionButton('Retry ' + labels[type].toLowerCase(), 'secondary', 'retry_email', person, type));
  if (newReminder(person)) actions.append(actionButton('Send reminder', 'secondary', 'remind', person));
  if (canRemind(person) && retryable(person,'reminder')) actions.append(actionButton('Retry reminder', 'secondary', 'retry_email', person, 'reminder'));
  if (person.status === 'approved' && person.emailStatus === 'preview') {
    const link = element('a', 'View QR preview ↗', 'secondary');
    link.href = appPath('api/admin/pass') + '?id=' + encodeURIComponent(person.id);
    link.target = '_blank';
    link.rel = 'noopener';
    actions.append(link);
  }
  row.append(info, review, actions);
  return row;
}

function render() {
  const batch = byId('remind-all');
  batch.hidden = !rows.some(newReminder);
  batch.disabled = busy;
  byId('count-all').textContent = rows.length;
  byId('count-pending').textContent = rows.filter(row => row.status === 'pending').length;
  byId('count-approved').textContent = rows.filter(row => row.status === 'approved').length;
  byId('count-checked').textContent = rows.filter(row => row.checkedInAt).length;
  const filter = byId('filter').value;
  const query = byId('search').value.trim().toLocaleLowerCase();
  const filtered = rows.filter(row => {
    const match = filter === 'all' || filter === row.status || (filter === 'checked' && row.checkedInAt) || (filter === 'retry' && needsEmail(row));
    return match && [row.firstName + ' ' + row.lastName, row.email, row.company, row.title, row.invitedBy].some(value => value?.toLocaleLowerCase().includes(query));
  });
  guestList.replaceChildren(...filtered.map(renderRow));
  if (!filtered.length) guestList.append(element('p', rows.length ? 'No registrations match this view.' : 'Registration requests will appear here as guests sign up.', 'empty'));
}

async function load() {
  const version = ++loadVersion;
  byId('refresh').disabled = true;
  try {
    const result = await request('registrations');
    if (version !== loadVersion) return;
    rows = result.registrations;
    showPanel(true);
    message('');
    render();
  } catch (error) {
    if (version !== loadVersion) return;
    byId('boot').hidden = true;
    if (error.status === 401) showPanel(false);
    else {
      message(error.message, true);
      byId('reconnect').hidden = false;
    }
  } finally {
    if (version === loadVersion) byId('refresh').disabled = busy;
  }
}

function lock(value) {
  busy = value;
  byId('refresh').disabled = value;
  byId('signout').disabled = value;
  render();
}

async function sendAction(id, action, type) {
  const result = await request('decision', {method:'POST', data:{id, action, type}});
  rows = rows.map(row => row.id === id ? result.registration : row);
  return result;
}

async function decide(id, action, retryType) {
  if (busy) return;
  ++loadVersion;
  lock(true);
  message('Updating email status…');
  try {
    const result = await sendAction(id, action, retryType);
    const type = retryType || ({approve:'approved', decline:'declined', remind:'reminder'})[action];
    const state = result.registration.emails?.[type]?.status || result.delivery;
    const decision = action === 'approve' ? 'Request approved. ' : action === 'decline' ? 'Request declined. ' : '';
    message(decision + labels[type] + ' · ' + (delivery[state] || 'queued') + '.', state === 'failed');
  } catch (error) {
    if (error.status === 401) showPanel(false);
    else if (error.status === 409) await load();
    message(error.message, true);
  } finally {
    lock(false);
  }
}

byId('remind-all').addEventListener('click', () => {
  const count = rows.filter(newReminder).length;
  byId('reminder-detail').textContent = 'Send the schedule and personal QR pass to ' + count + ' approved ' +
    (count === 1 ? 'guest who has' : 'guests who have') + ' yet to check in or receive a reminder. This includes everyone eligible in the guest list.';
  byId('reminder-dialog').returnValue = '';
  byId('reminder-dialog').showModal();
});
byId('stop-batch').addEventListener('click', () => { stopBatch = true; });
byId('reminder-dialog').addEventListener('close', async () => {
  if (byId('reminder-dialog').returnValue !== 'confirm' || busy) return;
  const recipients = rows.filter(newReminder);
  if (!recipients.length) return;
  ++loadVersion;
  stopBatch = false;
  lock(true);
  message('');
  const progress = byId('batch-progress');
  progress.hidden = false;
  let ok = 0;
  let outstanding = 0;
  let stopped = '';
  try {
    for (const [index, person] of recipients.entries()) {
      if (stopBatch) { stopped = ' Sending stopped.'; break; }
      progress.querySelector('span').textContent = 'Processing reminder ' + (index + 1) + ' of ' + recipients.length + '…';
      try {
        const result = await sendAction(person.id, 'remind');
        if (['sent','preview'].includes(result.delivery)) ok++;
        else outstanding++;
        // Pace real provider requests when working through a venue-sized guest list.
        if (result.delivery !== 'preview' && index + 1 < recipients.length) await new Promise(resolve => setTimeout(resolve, 650));
      } catch (error) {
        if (error.status === 409) { outstanding++; continue; }
        if (error.status === 401) showPanel(false);
        throw error;
      }
    }
    await load();
    message(ok + ' of ' + recipients.length + ' reminders processed.' + (outstanding ? ' Review the remaining email statuses.' : '') + stopped);
  } catch (error) {
    message('Reminder run stopped. ' + error.message + ' Refresh the list before resuming.', true);
  } finally {
    progress.hidden = true;
    lock(false);
  }
});

byId('login-form').addEventListener('submit', async event => {
  event.preventDefault();
  const button = event.submitter || byId('login-form').querySelector('button');
  if (button.disabled) return;
  button.disabled = true;
  try {
    await request('session', {method:'POST',data:{password:byId('password').value}});
    byId('password').value = '';
    await load();
  } catch (error) { message(error.message, true); }
  finally { button.disabled = false; }
});
byId('signout').addEventListener('click', async () => {
  ++loadVersion;
  try {
    await request('session', {method:'DELETE'});
    showPanel(false);
    message('');
    byId('password').focus();
  } catch (error) { message(error.message, true); }
});
byId('decline-dialog').addEventListener('close', () => {
  if (byId('decline-dialog').returnValue === 'confirm' && declineId) decide(declineId, 'decline');
  declineId = null;
});
byId('refresh').addEventListener('click', load);
byId('export-attendance').addEventListener('click', async event => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    const { registrations } = await request('registrations');
    if (byId('desk').hidden) return;
    const file = new Blob(['\uFEFF', attendanceCsv(registrations)], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = 'aarea-attendance.csv';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  } catch (error) {
    if (error.status === 401) showPanel(false);
    message(error.message, true);
  } finally {
    button.disabled = false;
  }
});
byId('reconnect').addEventListener('click', load);
byId('filter').addEventListener('change', render);
byId('search').addEventListener('input', render);
window.addEventListener('pageshow', event => { if (event.persisted) load(); });
fetch(appPath('event.json')).then(res => res.json()).then(event => {
  eventStartsAt = Date.parse(event.startsAt) || 0;
  document.querySelectorAll('.event-name').forEach(label => { label.textContent = event.title; });
  render();
}).catch(() => {});
load();
