// ShubhDate widget "Today's panchang" (public/widget/panchang-today/). Written by tools/dev/widget-pages.ts: change it there.
// It reads data.json, which holds one row per New Delhi day worked out by ShubhDate's engine, and shows today's row.
// It stores nothing, sets no cookie and sends nothing anywhere.

/** Today's civil date in New Delhi as 'YYYY-MM-DD'. India has one time zone, UTC+5:30, with no daylight saving time. */
function delhiToday(now) {
  return new Date(now.getTime() + 330 * 60000).toISOString().slice(0, 10);
}
/** The row of that day, or null when the data file has none (before its first day or after its last). */
function rowOf(rows, today) {
  for (var i = 0; i < rows.length; i++) if (rows[i].d === today) return rows[i];
  return null;
}
/** Fills the card and shows it. With no row for today the card stays hidden. */
function show(doc, row) {
  if (!row) return;
  var set = function (id, text) { doc.getElementById(id).textContent = text; };
  set('day', row.day);
  set('tithi', row.tithi);
  set('nakshatra', row.nakshatra);
  set('sunrise', row.sunrise);
  set('sunset', row.sunset);
  doc.getElementById('card').hidden = false;
}
fetch('data.json')
  .then(function (res) { return res.ok ? res.json() : null; })
  .then(function (data) { if (data) show(document, rowOf(data.rows, delhiToday(new Date()))); })
  .catch(function () { /* the line with the link is already on the page */ });
