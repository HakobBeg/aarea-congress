// The visual design pass used Unslop by Damir Sokolovsky (CC BY 4.0).
// https://github.com/heydamir/unslop
import { usesLatinScript } from './registration-script.mjs?v=49b46a92e33ee4e8';
import { appPath, assetPath } from './app-path.js?v=75d66db07cbf95c5';
import { registrationReceiptCard } from './registration-receipt.mjs?v=6718cdc91fe56883';
import { drawSticker } from './sticker-preview.js?v=faae947236f72677';

const copy = {
  en: {
    events: "Events",
    skip: "Skip to registration",
    language: "Language",
    programme: "The evening",
    localTime: "Yerevan time",
    directions: "Venue directions",
    host: "Organizer",
    mainSponsor: "General Sponsor",
    mainPartner: "General Partner",
    officialPartner: "Official Partner",
    keyPartners: "Key Partner",
    strategicPartners: "Strategic Partner",
    hostName: "Armenian Association of Real Estate Agencies",
    heading: "Event registration",
    intro: "After approval, we’ll email your QR entry pass.",
    firstName: "First name",
    lastName: "Surname",
    email: "Email address",
    company: "Company",
    title: "Job title",
    stickerHeading: "Sticker preview",
    sampleStickerHeading: "Sample sticker preview",
    stickerSize: "75 × 47 mm · Sample QR",
    attendance: "I’m attending as",
    member: "Member",
    guest: "Guest",
    invitedBy: "Inviter’s full name",
    submit: "Request to attend",
    sending: "Sending request…",
    success: "Request received",
    receiptHeading: "Registration email preview",
    recipient: "To",
    calendarHold: "Save a tentative calendar hold (.ics)",
    required: "Please complete this field.",
    latinLetters: "Please type using Latin letters (A–Z).",
    invalidEmail: "Enter a valid email address.",
    invalid: "Please check your registration details and try again.",
    rateLimit: "Too many requests. Please wait a moment and try again.",
    offline: "We couldn’t confirm your request. Check your connection and try again.",
    service: "Registration is temporarily unavailable. Please try again in a moment."
  },
  hy: {
    events: "Միջոցառումներ",
    skip: "Անցնել գրանցմանը",
    language: "Լեզու",
    programme: "Երեկոյի ծրագիր",
    localTime: "Երևանի ժամանակով",
    directions: "Ինչպես հասնել",
    host: "Կազմակերպիչ",
    mainSponsor: "Գլխավոր հովանավոր",
    mainPartner: "Գլխավոր գործընկեր",
    officialPartner: "Պաշտոնական գործընկեր",
    keyPartners: "Հիմնական գործընկերներ",
    strategicPartners: "Ստրատեգիական գործընկերներ",
    hostName: "Հայաստանի անշարժ գույքի գործակալությունների ասոցիացիա",
    heading: "Միջոցառման մասնակցության գրանցում",
    intro: "Հաստատումից հետո QR անցագիրը կստանաք էլ․ փոստով։",
    firstName: "Անուն",
    lastName: "Ազգանուն",
    email: "Էլեկտրոնային փոստ",
    company: "Ընկերություն",
    title: "Պաշտոն",
    stickerHeading: "Պիտակի նախադիտում",
    sampleStickerHeading: "Պիտակի նմուշի նախադիտում",
    stickerSize: "75 × 47 մմ · QR կոդի նմուշ",
    attendance: "Մասնակցում եմ որպես",
    member: "Անդամ",
    guest: "Հյուր",
    invitedBy: "Հրավիրողի անունը և ազգանունը",
    submit: "Ուղարկել հայտը",
    sending: "Հայտն ուղարկվում է…",
    success: "Հայտն ստացվել է",
    receiptHeading: "Գրանցման նամակի նախադիտում",
    recipient: "Ստացող՝",
    calendarHold: "Նախապես նշել օրացույցում (.ics)",
    required: "Լրացրեք այս դաշտը։",
    latinLetters: "Խնդրում ենք գրել լատինատառ (A–Z)։",
    invalidEmail: "Մուտքագրեք վավեր էլեկտրոնային հասցե։",
    invalid: "Ստուգեք մուտքագրված տվյալները և կրկին փորձեք։",
    rateLimit: "Չափազանց շատ հարցումներ են ուղարկվել։ Մի փոքր սպասեք և կրկին փորձեք։",
    offline: "Չհաջողվեց հաստատել հայտի ստացումը։ Ստուգեք կապը և կրկին փորձեք։",
    service: "Գրանցումը ժամանակավորապես հասանելի չէ։ Մի փոքր անց կրկին փորձեք։"
  }
};

const form = document.querySelector("#request-form");
const errorBox = document.querySelector("#form-error");
const inviteField = document.querySelector("#invite-field");
const submitButton = form.querySelector("button[type=submit]");
const eventTitle = document.querySelector("#event-title");
const sticker = document.querySelector("#sticker");
const stickerQr = new Image();
const latinHint = document.querySelector("#latin-hint");
const previousEntries = new WeakMap();
let latinHintField;
// Use the client's complete artwork, including its typography and event facts.
const invitationArtworks = {
  en: { path: "brand/congress-invitation-en.png", width: 1327, height: 724 },
  hy: { path: "brand/congress-invitation-hy.png", width: 1240, height: 800 },
};
let eventDetails = { title: eventTitle.textContent };
let submitting = false;
let activeError = "";

function initialLanguage() {
  try {
    const saved = localStorage.getItem("aarea-language");
    if (saved === "hy" || saved === "en") return saved;
  } catch { /* Language selection works without browser storage. */ }
  return navigator.language.toLowerCase().startsWith("hy") ? "hy" : "en";
}

let language = initialLanguage();

function localized(field, record = eventDetails) {
  return (language === "hy" && record[field + "Hy"]) || record[field] || "";
}

function updateSticker() {
  const strings = copy[language];
  const value = name => form.elements[name].value.trim().normalize("NFC").replace(/\s+/gu, " ");
  const fields = {
    firstName: value("firstName"),
    lastName: value("lastName"),
    company: value("company"),
    title: value("title")
  };
  const hasDetails = Object.values(fields).some(Boolean);
  const preview = hasDetails ? fields : {
    firstName: "Name", lastName: "Surname", company: "Company", title: "Mock title"
  };
  const heading = hasDetails ? strings.stickerHeading : strings.sampleStickerHeading;
  document.querySelector("#sticker-heading").textContent = heading;
  sticker.setAttribute("aria-label", [heading, strings.stickerSize, ...Object.values(preview).filter(Boolean)].join(" · "));
  drawSticker(sticker, preview, stickerQr);
}

function updateDate() {
  const row = document.querySelector("#event-date");
  let dateLabel = localized("dateLabel");
  let timeLabel = "";
  let compactLabel = dateLabel;
  const date = new Date(eventDetails.startsAt);
  if (Number.isFinite(date.getTime()) && eventDetails.timeZone) {
    const locale = language === "hy" ? "hy-AM" : "en-GB";
    const timeZone = eventDetails.timeZone;
    try {
      if (Intl.DateTimeFormat.supportedLocalesOf(locale).length) {
        dateLabel = new Intl.DateTimeFormat(locale, {
          weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone
        }).format(date);
      } else {
        dateLabel = dateLabel.split("·")[0].trim();
      }
      const time = new Intl.DateTimeFormat(locale, {
        hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone
      }).format(date);
      timeLabel = time + " · " + (timeZone === "Asia/Yerevan" ? copy[language].localTime : timeZone);
      const shortDate = new Intl.DateTimeFormat("en-GB", {
        day: "2-digit", month: "2-digit", year: "numeric", timeZone
      }).format(date).replaceAll("/", ".");
      compactLabel = shortDate + " · " + time;
    } catch { /* Use the configured display date when a time zone is unavailable. */ }
  }
  row.querySelector("[data-event-value]").textContent = dateLabel;
  document.querySelector("#event-time").textContent = timeLabel;
  document.querySelector("#compact-date").textContent = compactLabel;
  document.querySelector("#program-date").textContent = [dateLabel, timeLabel, eventDetails.venueConfirmed ? localized("venue") : ""].filter(Boolean).join(" · ");
  row.hidden = !dateLabel;
}

function agendaInfo(item) {
  const info = document.createElement("div");
  const title = document.createElement("strong");
  title.textContent = localized("title", item);
  info.append(title);
  if (localized("detail", item)) {
    const detail = document.createElement("p");
    detail.textContent = localized("detail", item);
    info.append(detail);
  }
  return info;
}

function updateAgenda() {
  const agenda = document.querySelector("#agenda");
  const items = Array.isArray(eventDetails.agenda) ? eventDetails.agenda : [];
  agenda.replaceChildren();
  for (const item of items) {
    if (!item || !localized("title", item)) continue;
    const row = document.createElement("li");
    const time = document.createElement("span");
    const info = agendaInfo(item);
    time.className = "agenda-time";
    time.textContent = localized("time", item);
    if (item.entries?.length) {
      const list = document.createElement("ul");
      list.className = "session-entries";
      for (const entry of item.entries) {
        const line = document.createElement("li");
        line.append(agendaInfo(entry));
        list.append(line);
      }
      info.append(list);
    }
    row.append(time, info);
    agenda.append(row);
  }
  agenda.hidden = !agenda.childElementCount;
  const description = document.querySelector("#event-description");
  description.textContent = localized("description");
  description.hidden = !agenda.hidden || !description.textContent;
  document.querySelector("#agenda-block").hidden = agenda.hidden && description.hidden;
}

function updateEvent() {
  const title = localized("title");
  eventTitle.textContent = title;
  document.title = title + " · " + copy[language].heading;
  updateDate();
  const venueLabel = eventDetails.venueConfirmed ? localized("venue") : "";
  document.querySelector("#event-venue").hidden = !venueLabel;
  document.querySelector("#venue-label").textContent = venueLabel;
  for (const [id, url] of [["google-map", eventDetails.directionsUrl], ["yandex-map", eventDetails.yandexDirectionsUrl]]) {
    const link = document.getElementById(id);
    link.hidden = !venueLabel || !url?.startsWith("https://");
    if (link.hidden) link.removeAttribute("href");
    else link.href = url;
  }
  document.querySelector("#venue-maps").hidden = !document.querySelector("#venue-maps a:not([hidden])");
  updateAgenda();
}

function showError(key) {
  activeError = key;
  errorBox.textContent = key ? copy[language][key] : "";
  errorBox.hidden = !key;
}

function updateLanguage() {
  const strings = copy[language];
  document.documentElement.lang = language;
  for (const element of document.querySelectorAll("[data-text]")) {
    element.textContent = strings[element.dataset.text];
  }
  for (const element of document.querySelectorAll("[data-aria]")) {
    element.setAttribute("aria-label", strings[element.dataset.aria]);
  }
  for (const button of document.querySelectorAll("[data-lang]")) {
    button.setAttribute("aria-pressed", String(button.dataset.lang === language));
  }
  const logo = document.querySelector("#brand-logo");
  document.querySelector("#pending-calendar").href = appPath("api/calendar") + "?lang=" + language + "&tentative=1";
  logo.src = assetPath("brand/logo-" + language + ".png");
  logo.alt = strings.hostName;
  const artwork = invitationArtworks[language];
  const invitation = document.querySelector("#invitation-artwork");
  invitation.width = artwork.width;
  invitation.height = artwork.height;
  invitation.src = assetPath(artwork.path);
  if (submitting) submitButton.querySelector("span").textContent = strings.sending;
  if (latinHintField) latinHint.textContent = strings.latinLetters;
  for (const input of form.querySelectorAll('input[aria-invalid="true"]')) updateFieldError(input);
  showError(activeError);
  updateEvent();
  updateSticker();
}

function updateAttendance() {
  const guest = form.elements.kind.value === "guest";
  inviteField.hidden = !guest;
  form.elements.invitedBy.disabled = !guest;
  form.elements.invitedBy.required = guest;
  form.elements.invitedBy.setCustomValidity("");
  form.elements.invitedBy.removeAttribute("aria-invalid");
  if (!guest && latinHintField === form.elements.invitedBy) showLatinHint(null);
}

function showLatinHint(input) {
  if (latinHintField && latinHintField !== input) latinHintField.removeAttribute("aria-describedby");
  latinHintField = input;
  latinHint.hidden = !input;
  if (!input) return;
  const row = input.closest(".entry-row");
  if (row.nextElementSibling !== latinHint) row.after(latinHint);
  latinHint.textContent = copy[language].latinLetters;
  input.setAttribute("aria-describedby", latinHint.id);
}

function rememberEntry(input) {
  if (usesLatinScript(input.value)) {
    previousEntries.set(input, { value: input.value, start: input.selectionStart, end: input.selectionEnd });
  }
}

function checkEntry(input, rejectedInsertion = false) {
  if (!rejectedInsertion && usesLatinScript(input.value)) {
    rememberEntry(input);
    if (latinHintField === input) showLatinHint(null);
  } else {
    const previous = previousEntries.get(input);
    input.value = previous?.value ?? "";
    if (previous?.start != null) input.setSelectionRange(previous.start, previous.end);
    showLatinHint(input);
  }
}

function updateFieldError(input) {
  input.setCustomValidity("");
  if (!usesLatinScript(input.value)) {
    input.setCustomValidity(copy[language].latinLetters);
    showLatinHint(input);
  } else if (input.required && !input.value.trim()) input.setCustomValidity(copy[language].required);
  else if (input.validity.typeMismatch) input.setCustomValidity(copy[language].invalidEmail);
  if (input.validity.valid) input.removeAttribute("aria-invalid");
  else input.setAttribute("aria-invalid", "true");
}

for (const button of document.querySelectorAll("[data-lang]")) {
  button.addEventListener("click", () => {
    language = button.dataset.lang;
    try { localStorage.setItem("aarea-language", language); } catch { /* Optional preference. */ }
    updateLanguage();
  });
}

form.addEventListener("change", (event) => {
  if (event.target.name === "kind") updateAttendance();
  else if (!usesLatinScript(event.target.value)) handleInput(event);
});
// Check inserted text before email inputs convert international domains to ASCII.
function nonLatinInsertion(event) {
  const text = event.data ?? event.dataTransfer?.getData("text/plain");
  // A dead key can supply just the combining accent for a Latin letter.
  return Boolean(text) && !usesLatinScript("a" + text);
}

// Keep the text and selection from before an edit, including a paste or IME composition.
for (const type of ["focusin", "beforeinput", "compositionstart"]) {
  form.addEventListener(type, event => {
    if (event.isComposing || !event.target.matches("input:not([type=radio])")) return;
    rememberEntry(event.target);
    if (type === "beforeinput" && event.cancelable && nonLatinInsertion(event)) {
      event.preventDefault();
      showLatinHint(event.target);
    }
  });
}
function handleInput(event) {
  const input = event.target;
  if (event.isComposing || !input.matches("input:not([type=radio])")) return;
  checkEntry(input, nonLatinInsertion(event));
  if (["firstName", "lastName", "company", "title"].includes(input.name)) updateSticker();
  if (input instanceof HTMLInputElement && input.hasAttribute("aria-invalid")) updateFieldError(input);
  if (activeError) showError("");
}
form.addEventListener("input", handleInput);
form.addEventListener("compositionend", handleInput);
form.addEventListener("focusout", (event) => {
  const input = event.target;
  if (input instanceof HTMLInputElement && input.type !== "radio" && input.value) updateFieldError(input);
});
form.addEventListener("invalid", (event) => {
  updateFieldError(event.target);
}, true);

window.addEventListener("pageshow", () => {
  for (const input of form.querySelectorAll("input:not([type=radio]):enabled")) {
    if (!usesLatinScript(input.value)) checkEntry(input);
  }
  updateSticker();
});
new ResizeObserver(updateSticker).observe(sticker);
function watchStickerResolution() {
  const resolution = matchMedia("(resolution: " + window.devicePixelRatio + "dppx)");
  resolution.addEventListener("change", () => {
    updateSticker();
    watchStickerResolution();
  }, { once: true });
}
watchStickerResolution();

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (submitting) return;
  const data = Object.fromEntries(new FormData(form));
  for (const field of Object.keys(data)) {
    data[field] = data[field].trim().normalize("NFC");
    if (!data[field] || !usesLatinScript(data[field])) {
      const input = form.elements[field];
      updateFieldError(input);
      input.reportValidity();
      return;
    }
  }
  if (data.kind === "member") data.invitedBy = "";
  showError("");
  submitting = true;
  submitButton.disabled = true;
  submitButton.querySelector("span").textContent = copy[language].sending;
  form.setAttribute("aria-busy", "true");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(appPath("api/register"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
      signal: controller.signal
    });
    if (!response.ok) {
      showError(response.status === 400 ? "invalid" : response.status === 429 ? "rateLimit" : "service");
      return;
    }
    const result = await response.json();
    if (result.status !== "received") {
      showError("service");
      return;
    }
    document.querySelector("#submitted-email").textContent = data.email;
    document.querySelector("#receipt-card").innerHTML = registrationReceiptCard(assetPath("brand/logo-en.png"));
    document.querySelector("#registration-content").hidden = true;
    document.querySelector("#registration").setAttribute("aria-labelledby", "success-heading");
    document.querySelector("#success").hidden = false;
    document.querySelector("#success-heading").focus();
    form.reset();
    showLatinHint(null);
    updateAttendance();
  } catch {
    showError("offline");
  } finally {
    clearTimeout(timeout);
    submitting = false;
    submitButton.disabled = false;
    submitButton.querySelector("span").textContent = copy[language].submit;
    form.removeAttribute("aria-busy");
  }
});

stickerQr.addEventListener("load", updateSticker);
stickerQr.src = assetPath("brand/sticker-sample-qr.png");
updateAttendance();
updateLanguage();
Promise.allSettled([400, 700].map(weight => document.fonts.load(weight + " 38px StickerRoboto"))).then(updateSticker);
submitButton.disabled = false;
fetch(appPath("event.json"), { cache: "no-cache" })
  .then((response) => response.ok ? response.json() : null)
  .then((details) => {
    if (typeof details?.title !== "string" || !details.title.trim()) return;
    eventDetails = details;
    updateEvent();
  })
  .catch(() => { /* The title and registration form are available in the initial HTML. */ });
