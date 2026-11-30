// PWA: service worker'ni ro'yxatdan o'tkazadi. Sayt mantiqiga tegmaydi.
(function () {
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(function (err) {
      console.warn('Service worker ro\u2018yxatdan o\u2018tmadi:', err);
    });
  });
})();
