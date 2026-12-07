/**
 * RSVP endpoint — Thành & Trinh wedding invitation
 * ------------------------------------------------
 * Deploy:  Extensions ▸ Apps Script ▸ paste this file ▸ Save
 *          Run the function `setup` once and grant the permissions
 *          Deploy ▸ New deployment ▸ Web app │ Execute as: Me │ Who has access: Anyone
 *          Copy the /exec URL into  js/config.js  →  RSVP_ENDPOINT
 *
 * After editing this file: Deploy ▸ Manage deployments ▸ Edit ▸ New version,
 * otherwise the /exec URL keeps running the old code.
 *
 * Writes one row per reply to the "RSVP" sheet, keeps head counts on the
 * "Summary" sheet and emails a notice for each reply. Uses a document lock so
 * concurrent guests cannot interleave writes onto the same row.
 */

var SHEET_NAME = 'RSVP';
var SUMMARY_NAME = 'Summary';
var SPAM_NAME = 'Spam';
var HEADERS = ['Timestamp', 'Name', 'Attending', 'Guests', 'Wishes', 'User Agent'];

/** Where the notices go. Empty = the account that owns this script. */
var NOTIFY_EMAIL = '';

/** Run once from the editor: creates the sheets and asks for permissions. */
function setup() {
  getSheet_(SHEET_NAME);
  getSummary_();
  MailApp.getRemainingDailyQuota();
  Session.getEffectiveUser().getEmail();
}

function doPost(e) {
  var lock = LockService.getDocumentLock();
  var reply;
  try {
    lock.waitLock(20000);

    var payload = {};
    if (e && e.postData && e.postData.contents) {
      try { payload = JSON.parse(e.postData.contents); }
      catch (err) { payload = (e.parameter || {}); }
    } else {
      payload = (e && e.parameter) || {};
    }

    var name = String(payload.name || '').trim().slice(0, 120);
    if (!name) return json({ ok: false, error: 'MISSING_NAME' });

    var attending = String(payload.attending || '');
    if (['yes', 'no', 'other'].indexOf(attending) < 0) {
      return json({ ok: false, error: 'MISSING_ATTENDING' });
    }

    var guests = attending === 'no'
      ? 0
      : Math.min(Math.max(parseInt(payload.guests, 10) || 1, 1), 6);

    reply = {
      name: name,
      attending: attending,
      guests: guests,
      wishes: String(payload.wishes || '').trim().slice(0, 2000)
    };

    // A filled bot trap goes to its own sheet rather than being thrown away,
    // in case a browser's autofill ever catches a real guest.
    var spam = !!payload.hp_note;

    getSheet_(spam ? SPAM_NAME : SHEET_NAME).appendRow([
      new Date(),
      asText_(reply.name),
      reply.attending,
      reply.guests,
      asText_(reply.wishes),
      asText_(String(payload.ua || '').slice(0, 200))
    ]);
    getSummary_();

    if (spam) reply = null;
  } catch (err) {
    return json({ ok: false, error: String(err) });
  } finally {
    try { lock.releaseLock(); } catch (ignored) {}
  }

  if (reply) notify_(reply);
  return json({ ok: true });
}

/** Lets you sanity-check the deployment in a browser. */
function doGet() {
  return json({ ok: true, service: 'rsvp' });
}

function getSheet_(sheetName) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(sheetName) || ss.insertSheet(sheetName);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

/** Live formulas, so deleting or correcting a row updates the totals. */
function getSummary_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SUMMARY_NAME);
  if (sheet) return sheet;

  sheet = ss.insertSheet(SUMMARY_NAME);
  var rows = [
    ['Guests coming', '=SUMIF(RSVP!C2:C, "yes", RSVP!D2:D)'],
    ['Replies: coming', '=COUNTIF(RSVP!C2:C, "yes")'],
    ['Replies: not coming', '=COUNTIF(RSVP!C2:C, "no")'],
    ['Replies: other (read the wishes)', '=COUNTIF(RSVP!C2:C, "other")']
  ];
  sheet.getRange(1, 1, rows.length, 2).setValues(rows);
  sheet.getRange(1, 1, rows.length, 1).setFontWeight('bold');
  sheet.autoResizeColumn(1);
  return sheet;
}

/** A failed email must never fail a reply that is already saved. */
function notify_(reply) {
  try {
    var answer = { yes: 'coming', no: 'not coming', other: 'other' }[reply.attending];
    MailApp.sendEmail(
      NOTIFY_EMAIL || Session.getEffectiveUser().getEmail(),
      'RSVP: ' + reply.name + ' — ' + answer,
      'Name: ' + reply.name + '\n' +
      'Answer: ' + answer + '\n' +
      'Guests: ' + reply.guests + '\n' +
      'Wishes: ' + (reply.wishes || '-')
    );
  } catch (err) {
    console.error('RSVP notice not sent: ' + err);
  }
}

/** Stops a guest's text being run as a spreadsheet formula. */
function asText_(value) {
  return /^[=+\-@\t\r]/.test(value) ? "'" + value : value;
}

function json(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
