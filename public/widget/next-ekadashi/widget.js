// ShubhDate widget "Next Ekadashi" (public/widget/next-ekadashi/). Written by tools/dev/widget-pages.ts: change it there.
// It reads data.json, which holds the Ekadashi rows of the 2027 page (New Delhi), and shows the first one whose day is
// today or later in New Delhi. It stores nothing, sets no cookie and sends nothing anywhere.

/** Today's civil date in New Delhi as 'YYYY-MM-DD'. India has one time zone, UTC+5:30, with no daylight saving time. */
function delhiToday(now) {
  return new Date(now.getTime() + 330 * 60000).toISOString().slice(0, 10);
}
/** The first row that is not over: its fast date, or (for a row with no date) the day its tithi ends, is today or later. */
function nextRow(rows, today) {
  for (var i = 0; i < rows.length; i++) if ((rows[i].fast || rows[i].endsOn) >= today) return rows[i];
  return null;
}
/** Fills the card and shows it. With no row left (after the last Ekadashi of the year) the card stays hidden. */
function show(doc, row) {
  if (!row) return;
  var set = function (id, text) { var el = doc.getElementById(id); el.textContent = text || ''; el.hidden = !text; };
  set('date', row.date);
  set('tithi', row.tithi);
  set('begins', row.begins);
  set('ends', row.ends);
  doc.getElementById('card').hidden = false;
}
fetch('data.json')
  .then(function (res) { return res.ok ? res.json() : null; })
  .then(function (data) { if (data) show(document, nextRow(data.rows, delhiToday(new Date()))); })
  .catch(function () { /* the link back is already on the page */ });
