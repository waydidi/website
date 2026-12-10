// Settings page. Wrapped in a function so its names cannot clash with browser globals such as window.status.
(function () {
  "use strict";
  var ENDPOINT = "https://waydidi.com/api/integrations/fb-leads";
  var input = document.getElementById("token"), message = document.getElementById("status");

  var namesBox = document.getElementById("names");
  var remoteBox = document.getElementById("remoteControl");
  var UUID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

  chrome.storage.local.get({ token: "", names: ["Waydidi Travel"], remoteControlEnabled: false }, function (s) {
    input.value = s.token;
    namesBox.value = s.names.join("\n");
    if (remoteBox) remoteBox.checked = Boolean(s.remoteControlEnabled);
  });

  function say(text) { message.textContent = text; }

  // The QR picture for sales comments, kept in this browser's extension storage (an extension cannot read a folder on
  // the computer by itself, so it is picked here once).
  var qrInput = document.getElementById("qr"), qrPreview = document.getElementById("qrPreview"), qrRemove = document.getElementById("qrRemove");
  function showQr(qr) {
    qrPreview.style.display = qr && qr.data ? "block" : "none";
    qrPreview.src = qr && qr.data ? qr.data : "";
    qrRemove.hidden = !(qr && qr.data);
  }
  chrome.storage.local.get({ qr: null }, function (s) { showQr(s.qr); });
  qrInput.addEventListener("change", function () {
    var file = qrInput.files && qrInput.files[0];
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 5 * 1024 * 1024) { say("Choose a PNG, JPEG or WebP picture under 5 MB."); return; }
    var reader = new FileReader();
    reader.onload = function () {
      var qr = { name: file.name, data: String(reader.result) };
      chrome.storage.local.set({ qr: qr }, function () { showQr(qr); say("QR picture saved."); });
    };
    reader.readAsDataURL(file);
  });
  qrRemove.addEventListener("click", function () {
    chrome.storage.local.remove("qr", function () { showQr(null); qrInput.value = ""; say("QR picture removed. Sales comments will wait for you to add it."); });
  });

  document.getElementById("save").addEventListener("click", function () {
    var names = namesBox.value.split("\n").map(function (n) { return n.trim(); }).filter(Boolean).slice(0, 10);
    var remoteEnabled = Boolean(remoteBox && remoteBox.checked);
    chrome.storage.local.get({ remoteClientId: "" }, function (cur) {
      var patch = { token: input.value.trim(), names: names, problem: "", remoteControlEnabled: remoteEnabled };
      if (remoteEnabled && !UUID_RE.test(String(cur.remoteClientId || ""))) {
        patch.remoteClientId = crypto.randomUUID();
      }
      chrome.storage.local.set(patch, function () {
        chrome.action.setBadgeText({ text: "" });
        say("Saved.");
      });
    });
  });

  // An empty list of posts is refused with 400 only after the token is accepted, so 400 means "connected".
  document.getElementById("test").addEventListener("click", async function () {
    say("Testing…");
    try {
      var res = await fetch(ENDPOINT, {
        method: "POST",
        headers: { Authorization: "Bearer " + input.value.trim(), "Content-Type": "application/json" },
        body: JSON.stringify({ posts: [] }),
      });
      say(res.status === 400 ? "Connected. The token works."
        : res.status === 401 ? "Waydidi did not accept this token."
        : res.status === 404 ? "Facebook leads is switched off on the website (FB_LEADS_ENABLED)."
        : "Unexpected answer (" + res.status + ").");
    } catch {
      say("Could not reach waydidi.com.");
    }
  });
})();
