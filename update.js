'use strict';

if ('serviceWorker' in navigator) {
  const serviceWorker = navigator.serviceWorker;
  let controller = serviceWorker.controller;
  let registration;
  let pending = false;
  let checking = false;
  let reloadTimer;
  let lastCheck = 0;

  function applyUpdate() {
    if (!pending || document.visibilityState !== 'visible') return;
    clearTimeout(reloadTimer);
    if (!prepareAssetUpdate()) {
      reloadTimer = setTimeout(applyUpdate, 1000);
      return;
    }
    pending = false;
    location.reload();
  }

  async function checkForUpdate() {
    applyUpdate();
    if (!registration || checking || !navigator.onLine ||
        document.visibilityState !== 'visible' || Date.now() - lastCheck < 5000) return;
    checking = true;
    lastCheck = Date.now();
    try {
      await registration.update();
    } catch {
      // A transient network failure leaves the installed app usable.
    } finally {
      checking = false;
    }
  }

  serviceWorker.addEventListener('controllerchange', () => {
    const next = serviceWorker.controller;
    if (controller && next && next !== controller) {
      pending = true;
      applyUpdate();
    }
    controller = next;
  });
  serviceWorker.register('./sw.js', {updateViaCache:'none'}).then(result => {
    registration = result;
    checkForUpdate();
  }).catch(error => console.warn('Offline setup:',error.message));
  document.addEventListener('visibilitychange',checkForUpdate);
  for (const event of ['pageshow','focus','online']) {
    window.addEventListener(event,checkForUpdate);
  }
  setInterval(checkForUpdate, 60_000);
}
