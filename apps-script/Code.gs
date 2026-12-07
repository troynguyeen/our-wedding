/**
 * RSVP endpoint — Thành & Trinh wedding invitation
 * ------------------------------------------------
 * Deploy:  Extensions ▸ Apps Script ▸ paste this file ▸ Save
 *          Run the function `setup` once and grant the permissions
 *          Deploy ▸ New deployment ▸ Web app │ Execute as: Me │ Who has access: Anyone
 *          Copy the /exec URL into  js/config.js  →  RSVP_ENDPOINT
 *
 * After editing this file: run `setup` again, then
 * Deploy ▸ Manage deployments ▸ Edit ▸ Version: New version ▸ Deploy.
 * Otherwise the /exec URL keeps running the old code. The URL does not change.
 *
 * Writes one row per reply to the "RSVP" sheet, keeps head counts on the
 * "Summary" sheet and emails a notice for each reply. Uses a document lock so
 * concurrent guests cannot interleave writes onto the same row.
 */

var SHEET_NAME = 'RSVP';
var SUMMARY_NAME = 'Summary';
var SPAM_NAME = 'Spam';
var HEADERS = ['Thời gian', 'Tên', 'Trả lời', 'Số khách', 'Lời chúc', 'Trình duyệt'];

/** What the sheet shows for each answer, and its colours (fill, text). */
var LABELS = { yes: 'Tham dự', no: 'Không tham dự', other: 'Khác' };
var COLORS = {
  yes:   ['#c8ecd2', '#1d5b2f'],
  no:    ['#f8cfc8', '#8a2a1c'],
  other: ['#fbeeb0', '#6b5300']
};
var HEADER_BG = '#5b3f8f';
var BAND_BG = '#f6f3fa';

/** Notices always go to the account that owns this script. To copy others in,
 *  add a script property (Project Settings ▸ Script properties) named
 *  EXTRA_EMAILS, with addresses separated by commas. It is kept there, not
 *  here, so no address ends up in the public repository. */
function recipients_() {
  var extra = PropertiesService.getScriptProperties().getProperty('EXTRA_EMAILS');
  return [Session.getEffectiveUser().getEmail(), String(extra || '').trim()]
    .filter(String)
    .join(',');
}

/** Run from the editor: creates and formats the sheets, asks for permissions.
 *  Safe to run again at any time. */
function setup() {
  formatSheet_(getSheet_(SHEET_NAME));
  var spam = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SPAM_NAME);
  if (spam) formatSheet_(spam);
  writeSummary_(getSummarySheet_());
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
    if (!LABELS.hasOwnProperty(attending)) {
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
      LABELS[reply.attending],
      reply.guests,
      asText_(reply.wishes),
      asText_(String(payload.ua || '').slice(0, 200))
    ]);
    if (!SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SUMMARY_NAME)) {
      writeSummary_(getSummarySheet_());
    }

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
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    formatSheet_(sheet);
  }
  return sheet;
}

/** Header, colours, column widths and the answer dropdown. Rows already in
 *  the sheet are kept; answers stored as yes / no / other are relabelled. */
function formatSheet_(sheet) {
  var cols = HEADERS.length;
  var rows = sheet.getMaxRows();

  sheet.getRange(1, 1, 1, cols).setValues([HEADERS])
    .setBackground(HEADER_BG).setFontColor('#ffffff').setFontWeight('bold')
    .setVerticalAlignment('middle');
  sheet.setRowHeight(1, 36);
  sheet.setFrozenRows(1);

  var last = sheet.getLastRow();
  if (last > 1) {
    var answers = sheet.getRange(2, 3, last - 1, 1);
    answers.setValues(answers.getValues().map(function (r) {
      return [LABELS[r[0]] || r[0]];
    }));
  }

  [150, 200, 130, 90, 360, 220].forEach(function (w, i) { sheet.setColumnWidth(i + 1, w); });
  sheet.getRange(2, 1, rows - 1, 1).setNumberFormat('dd/MM/yyyy HH:mm');
  sheet.getRange(2, 4, rows - 1, 1).setHorizontalAlignment('center');
  sheet.getRange(2, 5, rows - 1, 1).setWrap(true);
  sheet.getRange(2, 1, rows - 1, cols).setVerticalAlignment('top');
  sheet.hideColumns(6);

  sheet.getBandings().forEach(function (b) { b.remove(); });
  sheet.getRange(1, 1, rows, cols)
    .applyRowBanding(SpreadsheetApp.BandingTheme.LIGHT_GREY, true, false)
    .setHeaderRowColor(HEADER_BG)
    .setFirstRowColor('#ffffff')
    .setSecondRowColor(BAND_BG);

  // the couple can correct an answer by hand from the same three choices
  var answerCol = sheet.getRange(2, 3, rows - 1, 1);
  answerCol.setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInList([LABELS.yes, LABELS.no, LABELS.other], true)
    .setAllowInvalid(true)
    .build());
  answerCol.setHorizontalAlignment('center').setFontWeight('bold');

  sheet.setConditionalFormatRules(Object.keys(LABELS).map(function (k) {
    return SpreadsheetApp.newConditionalFormatRule()
      .whenTextEqualTo(LABELS[k])
      .setBackground(COLORS[k][0])
      .setFontColor(COLORS[k][1])
      .setRanges([answerCol])
      .build();
  }));
}

function getSummarySheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheetByName(SUMMARY_NAME) || ss.insertSheet(SUMMARY_NAME);
}

/** Live formulas, so deleting or correcting a row updates the totals. */
function writeSummary_(sheet) {
  var src = "'" + SHEET_NAME + "'!";
  // SUMPRODUCT with a single argument: no "," or ";" to get wrong, whatever
  // the spreadsheet's locale is
  var is = function (k) { return '(' + src + 'C2:C="' + LABELS[k] + '")'; };
  var rows = [
    ['Tổng số khách sẽ đến', '=SUMPRODUCT(' + is('yes') + '*(' + src + 'D2:D))'],
    ['Số phản hồi: tham dự', '=SUMPRODUCT(--' + is('yes') + ')'],
    ['Số phản hồi: không tham dự', '=SUMPRODUCT(--' + is('no') + ')'],
    ['Số phản hồi: khác (xem lời chúc)', '=SUMPRODUCT(--' + is('other') + ')']
  ];
  sheet.clear();
  sheet.getRange(1, 1, rows.length, 2).setValues(rows).setVerticalAlignment('middle');
  sheet.getRange(1, 1, rows.length, 1).setFontWeight('bold');
  sheet.getRange(1, 1, 1, 2).setBackground(HEADER_BG).setFontColor('#ffffff').setFontWeight('bold');
  sheet.getRange(1, 2, 1, 1).setFontSize(14);
  sheet.getRange(2, 2, rows.length - 1, 1).setBackground(BAND_BG);
  sheet.getRange(1, 2, rows.length, 1).setHorizontalAlignment('center');
  sheet.setColumnWidth(1, 260);
  sheet.setColumnWidth(2, 110);
  for (var r = 1; r <= rows.length; r++) sheet.setRowHeight(r, 32);
}

/** A failed email must never fail a reply that is already saved. */
function notify_(reply) {
  try {
    var when = Utilities.formatDate(new Date(), 'Asia/Ho_Chi_Minh', 'HH:mm · dd/MM/yyyy');
    MailApp.sendEmail(
      recipients_(),
      '💌 ' + reply.name + ' — ' + LABELS[reply.attending],
      // plain text, for mail apps that do not show the designed version
      'Tên: ' + reply.name + '\n' +
      'Trả lời: ' + LABELS[reply.attending] + '\n' +
      'Số khách: ' + reply.guests + '\n' +
      'Lời chúc: ' + (reply.wishes || '-'),
      {
        name: 'Thiệp cưới Thành & Trinh',
        htmlBody: emailHtml_(reply, when, SpreadsheetApp.getActiveSpreadsheet().getUrl())
      }
    );
  } catch (err) {
    console.error('RSVP notice not sent: ' + err);
  }
}

/** The notice in the invitation's wine and ivory. Tables and inline styles,
 *  because that is what mail apps reliably render. */
function emailHtml_(reply, when, sheetUrl) {
  var serif = "font-family:'EB Garamond',Georgia,'Times New Roman',serif;";
  var sans = 'font-family:Arial,Helvetica,sans-serif;';
  var color = COLORS[reply.attending];
  var label = 'font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#9a7b72;' + sans;

  var wishes = reply.wishes
    ? '<tr><td style="padding:22px 36px 0">' +
        '<div style="' + label + 'padding-bottom:8px">Lời chúc</div>' +
        '<div style="border-left:3px solid #5d1f1e;background:#f7f3ec;padding:14px 18px;' +
          'font-size:18px;line-height:1.55;font-style:italic;color:#3d1414;' +
          'word-break:break-word;' + serif + '">' +
          escapeHtml_(reply.wishes).replace(/\r?\n/g, '<br>') +
        '</div>' +
      '</td></tr>'
    : '';

  return '' +
  '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#efe9df">' +
  '<tr><td align="center" style="padding:28px 12px">' +
  '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" ' +
    'style="max-width:520px;background:#ffffff;border-radius:14px;overflow:hidden">' +

    '<tr><td align="center" style="background:#4a1b1b;padding:30px 24px 26px">' +
      '<div style="font-size:30px;color:#f6efe4;' + serif + '">Thành &amp; Trinh</div>' +
      '<div style="font-size:11px;letter-spacing:4px;color:#d9bfae;padding-top:8px;' + sans + '">' +
        '28 · 03 · 2027</div>' +
    '</td></tr>' +

    '<tr><td align="center" style="padding:30px 36px 0">' +
      '<div style="' + label + '">Phản hồi mới</div>' +
      '<div style="font-size:30px;line-height:1.25;color:#3d1414;padding:10px 0 14px;' +
        'word-break:break-word;' + serif + '">' + escapeHtml_(reply.name) + '</div>' +
      '<span style="display:inline-block;padding:8px 20px;border-radius:999px;font-size:14px;' +
        'font-weight:bold;background:' + color[0] + ';color:' + color[1] + ';' + sans + '">' +
        LABELS[reply.attending] + '</span>' +
    '</td></tr>' +

    '<tr><td style="padding:26px 36px 0">' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" ' +
        'style="border-top:1px solid #eadfd3;border-bottom:1px solid #eadfd3">' +
        '<tr>' +
          '<td width="50%" align="center" valign="top" style="padding:16px 8px">' +
            '<div style="' + label + '">Số khách</div>' +
            '<div style="font-size:26px;color:#3d1414;padding-top:6px;' + serif + '">' +
              reply.guests + '</div>' +
          '</td>' +
          '<td width="50%" align="center" valign="top" style="padding:16px 8px;border-left:1px solid #eadfd3">' +
            '<div style="' + label + '">Gửi lúc</div>' +
            '<div style="font-size:16px;color:#3d1414;padding-top:10px;' + serif + '">' +
              when + '</div>' +
          '</td>' +
        '</tr>' +
      '</table>' +
    '</td></tr>' +

    wishes +

    '<tr><td align="center" style="padding:28px 36px 34px">' +
      '<a href="' + sheetUrl + '" style="display:inline-block;background:#5d1f1e;color:#ffffff;' +
        'text-decoration:none;font-size:14px;padding:13px 28px;border-radius:999px;' + sans + '">' +
        'Xem danh sách khách mời</a>' +
    '</td></tr>' +

  '</table>' +
  '<div style="font-size:12px;color:#9a7b72;padding-top:16px;' + sans + '">' +
    'Thư tự động từ thiệp cưới online của Thành &amp; Trinh</div>' +
  '</td></tr></table>';
}

/** A guest's text is shown as text, never as markup. */
function escapeHtml_(value) {
  return String(value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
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
