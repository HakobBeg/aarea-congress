// The visual design pass used Unslop by Damir Sokolovsky (CC BY 4.0).
// https://github.com/heydamir/unslop
import { appPath } from './app-path.js';
const copy = {
  en: {
    events: "Events",
    skip: "Skip to registration",
    directions: "Get directions",
    language: "Language",
    programme: "The evening",
    showProgram: "Program",
    close: "Close",
    localTime: "Yerevan time",
    host: "Organizer",
    hostName: "Armenian Association of Real Estate Agencies",
    heading: "Event registration",
    intro: "After approval, we’ll email your QR entry pass.",
    firstName: "First name",
    lastName: "Surname",
    email: "Email address",
    company: "Company",
    title: "Job title",
    attendance: "I’m attending as",
    member: "Member",
    guest: "Guest",
    invitedBy: "Inviter’s full name",
    submit: "Request to attend",
    sending: "Sending request…",
    success: "Request received",
    pending: "The organizer will review your request. We’ll email your registration updates to",
    calendarHold: "Save a tentative calendar hold (.ics)",
    arrival: "Bring your QR pass to check in at the event.",
    required: "Please complete this field.",
    invalidEmail: "Enter a valid email address.",
    invalid: "Please check your registration details and try again.",
    rateLimit: "Too many requests. Please wait a moment and try again.",
    offline: "We couldn’t confirm your request. Check your connection and try again.",
    service: "Registration is temporarily unavailable. Please try again in a moment."
  },
  hy: {
    events: "Միջոցառումներ",
    skip: "Անցնել գրանցմանը",
    directions: "Բացել երթուղին",
    language: "Լեզու",
    programme: "Երեկոյի ծրագիր",
    showProgram: "Ծրագիր",
    close: "Փակել",
    localTime: "Երևանի ժամանակով",
    host: "Կազմակերպիչ",
    hostName: "Հայաստանի անշարժ գույքի գործակալությունների ասոցիացիա",
    heading: "Միջոցառման գրանցում",
    intro: "Հաստատումից հետո QR անցագիրը կստանաք էլ․ փոստով։",
    firstName: "Անուն",
    lastName: "Ազգանուն",
    email: "Էլեկտրոնային փոստ",
    company: "Ընկերություն",
    title: "Պաշտոն",
    attendance: "Մասնակցում եմ որպես",
    member: "Անդամ",
    guest: "Հյուր",
    invitedBy: "Հրավիրողի անունը և ազգանունը",
    submit: "Ուղարկել հայտը",
    sending: "Հայտն ուղարկվում է…",
    success: "Հայտն ստացվել է",
    pending: "Կազմակերպիչը կդիտարկի ձեր հայտը։ Գրանցման վերաբերյալ նամակները կուղարկենք հետևյալ հասցեին՝",
    calendarHold: "Նախապես նշել օրացույցում (.ics)",
    arrival: "Միջոցառման մուտքի մոտ ներկայացրեք QR անցագիրը։",
    required: "Լրացրեք այս դաշտը։",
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

const compactLayout = window.matchMedia("(max-width: 760px)");
const programDialog = document.querySelector("#program-dialog");
const programToggle = document.querySelector("#show-program");
function placeProgram() {
  if (programDialog.open) programDialog.close();
  const slot = compactLayout.matches ? "#program-content" : "#programme-home";
  document.querySelector(slot).append(document.querySelector("#programme"));
}
placeProgram();
compactLayout.addEventListener("change", placeProgram);
programToggle.addEventListener("click", () => programDialog.showModal());

function localized(field, record = eventDetails) {
  return (language === "hy" && record[field + "Hy"]) || record[field] || "";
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
  document.querySelector("#program-date").textContent = [dateLabel, timeLabel].filter(Boolean).join(" · ");
  row.hidden = !dateLabel;
}

function updateAgenda() {
  const agenda = document.querySelector("#agenda");
  const items = Array.isArray(eventDetails.agenda) ? eventDetails.agenda : [];
  agenda.replaceChildren();
  for (const item of items) {
    if (!item || !localized("title", item)) continue;
    const row = document.createElement("li");
    const time = document.createElement("span");
    const info = document.createElement("div");
    const title = document.createElement("strong");
    time.className = "agenda-time";
    time.textContent = localized("time", item);
    title.textContent = localized("title", item);
    info.append(title);
    if (localized("detail", item)) {
      const detail = document.createElement("p");
      detail.textContent = localized("detail", item);
      info.append(detail);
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
  eventTitle.replaceChildren(...title.split(/(\S+-\S+)/).map((part, index) => {
    if (index % 2 === 0) return part;
    const word = document.createElement("span");
    word.className = "title-word";
    word.textContent = part;
    return word;
  }));
  document.title = title + " · " + copy[language].heading;
  updateDate();
  const venue = localized("venueName") || localized("venue");
  document.querySelector("#program-address").textContent = localized("venue") || [venue, localized("address")].filter(Boolean).join(", ");
  document.querySelector("#event-venue").hidden = !venue;
  document.querySelector("#event-address").textContent = localized("address");
  const plainVenue = document.querySelector("#venue-plain");
  plainVenue.textContent = venue;
  const directions = document.querySelector("#directions");
  if (typeof eventDetails.directionsUrl === "string" && eventDetails.directionsUrl.startsWith("https://")) {
    directions.href = eventDetails.directionsUrl;
    directions.querySelector("span").textContent = venue;
    directions.setAttribute("aria-label", venue + " · " + copy[language].directions);
    directions.title = copy[language].directions;
    directions.hidden = false;
    plainVenue.hidden = true;
  } else {
    directions.removeAttribute("href");
    directions.hidden = true;
    plainVenue.hidden = false;
  }
  const facts = document.querySelector("#event-facts");
  facts.hidden = !facts.querySelector(".event-fact:not([hidden])");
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
  logo.src = appPath("brand/logo-" + language + ".png");
  logo.alt = strings.hostName;
  if (submitting) submitButton.querySelector("span").textContent = strings.sending;
  for (const input of form.querySelectorAll('input[aria-invalid="true"]')) updateFieldError(input);
  showError(activeError);
  updateEvent();
}

function updateAttendance() {
  const guest = form.elements.kind.value === "guest";
  inviteField.hidden = !guest;
  form.elements.invitedBy.disabled = !guest;
  form.elements.invitedBy.required = guest;
  form.elements.invitedBy.setCustomValidity("");
  form.elements.invitedBy.removeAttribute("aria-invalid");
}

function updateFieldError(input) {
  input.setCustomValidity("");
  if (input.required && !input.value.trim()) input.setCustomValidity(copy[language].required);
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
});
form.addEventListener("input", (event) => {
  const input = event.target;
  if (input instanceof HTMLInputElement && input.hasAttribute("aria-invalid")) updateFieldError(input);
  if (activeError) showError("");
});
form.addEventListener("focusout", (event) => {
  const input = event.target;
  if (input instanceof HTMLInputElement && input.type !== "radio" && input.value) updateFieldError(input);
});
form.addEventListener("invalid", (event) => {
  updateFieldError(event.target);
}, true);

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (submitting) return;
  const data = Object.fromEntries(new FormData(form));
  for (const field of Object.keys(data)) {
    data[field] = data[field].trim().normalize("NFC");
    if (!data[field]) {
      form.elements[field].setCustomValidity(copy[language].required);
      form.elements[field].reportValidity();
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
    document.querySelector("#registration-content").hidden = true;
    document.querySelector("#registration").setAttribute("aria-labelledby", "success-heading");
    document.querySelector("#success").hidden = false;
    document.querySelector("#success-heading").focus();
    form.reset();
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

updateAttendance();
updateLanguage();
submitButton.disabled = false;
fetch(appPath("event.json"), { cache: "no-cache" })
  .then((response) => response.ok ? response.json() : null)
  .then((details) => {
    if (typeof details?.title !== "string" || !details.title.trim()) return;
    eventDetails = details;
    updateEvent();
  })
  .catch(() => { /* The title and registration form are available in the initial HTML. */ });
