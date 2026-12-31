/* The share button on the 2027 list pages (tools/dev/page-copy.ts shareButton). Without this file the button is a plain
   WhatsApp link; with it, a phone that has its own share menu opens that menu instead. Nothing is counted or sent to us. */
document.querySelectorAll('a[data-share-url]').forEach(function (a) {
  if (!navigator.share) return;
  a.addEventListener('click', function (e) {
    e.preventDefault();
    navigator.share({ title: document.title, text: a.dataset.shareText, url: a.dataset.shareUrl }).catch(function (err) {
      if (err && err.name === 'AbortError') return; // the person closed the menu
      window.open(a.href, '_blank', 'noopener');
    });
  });
});
