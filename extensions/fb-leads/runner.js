// Scrolls a group feed the way a person reads it, so more posts appear for extractor.js to read. It only scrolls: it
// never clicks, types or opens anything. It starts only when you press "Collect" in the popup, and it always stops:
// at your target number of lead posts, at the end of the feed, if you leave the group or touch the page, or if no post
// on the page can be read. Switching to another tab is tolerated briefly (hiddenGraceMs, a quick check elsewhere); it
// stops once the tab has stayed hidden longer than that. There is no time limit unless one is given.
(function (root) {
  "use strict";

  var DEFAULTS = {
    targetMode: "leads",      // "leads" (stop at maxLeads, safety stop at maxPosts) | "posts" (stop at maxPosts with reason "enough")
    maxLeads: 50,             // lead posts to collect in one run (the popup's "Lead posts to collect"); ignored posts do not count
    maxPosts: 1000,           // safety stop in "leads" mode, or target posts count in "posts" mode
    maxMs: Infinity,          // no time limit by default: a run goes until it has its leads
    maxSteps: 1500,           // safety stop: screens scrolled in one run
    stuckSteps: 6,            // this many scrolls in a row with no new posts and no movement/growth = end of the feed
    blankSteps: 4,            // this many screens in a row with no readable post at all = we cannot read this page
    readMs: [2000, 6000],     // normal pause on a screen, like reading quickly (owner chose about a third faster)
    longReadMs: [8000, 15000], // now and then a post is read for longer
    longReadChance: 0.12,
    backChance: 0.1,          // now and then scroll back up a little, as people do
    hiddenGraceMs: 2 * 60 * 1000, // the tab may be hidden this long at a stretch (a quick check elsewhere) before it stops
    catchUpMs: [3500, 6500],  // one extra wait, only when a screen looks stuck, before it counts against the end-of-feed tally
  };

  function between(rng, range) { return range[0] + rng() * (range[1] - range[0]); }

  /**
   * options: scan() → Promise<{posts, leads, visible} | null> (posts = new posts sent, visible = posts readable on screen
   * including ones sent before; null = could not send), win (window), sleep(ms), rng(), now(), signal, onStep(progress),
   * plus any DEFAULTS above. Resolves { reason, posts, leads, steps, read } (read = at least one post on the page could
   * be read during the run, new or sent before).
   * reason: enough (lead target) | looked (safety stop on posts) | end | time | steps | unreadable | hidden | left |
   * touched | problem | stopped
   */
  async function collect(options) {
    // Options left undefined keep their default (so a missing value never switches a limit off).
    var o = Object.assign({}, DEFAULTS);
    Object.keys(options || {}).forEach(function (k) { if (options[k] !== undefined) o[k] = options[k]; });
    var targetMode = o.targetMode === "posts" ? "posts" : "leads";
    var win = o.win || window, doc = win.document;
    var sleep = o.sleep || function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    var rng = o.rng || Math.random, now = o.now || Date.now;
    var stop = "", posts = 0, leads = 0, steps = 0, started = now(), stuck = 0, blank = 0, everRead = false, hiddenSince = null;
    var lastY = win.scrollY || 0, lastH = doc.documentElement.scrollHeight;
    function halt(reason) { if (!stop) stop = reason; }

    // Anything you do on the page hands control back to you. Our own scrolling fires none of these events.
    var touch = function () { halt("touched"); };
    var events = ["wheel", "keydown", "mousedown", "touchstart"];
    events.forEach(function (e) { doc.addEventListener(e, touch, true); });
    if (o.signal) o.signal.addEventListener("abort", function () { halt("stopped"); });

    try {
      while (!stop) {
        if (now() - started > o.maxMs) { halt("time"); break; }
        if (steps >= o.maxSteps) { halt("steps"); break; }
        // A brief check elsewhere does not stop the run; staying away longer than hiddenGraceMs does.
        if (doc.hidden) {
          if (hiddenSince === null) hiddenSince = now();
          if (now() - hiddenSince > o.hiddenGraceMs) { halt("hidden"); break; }
        } else {
          hiddenSince = null;
        }
        if (win.location.pathname.indexOf("/groups/") !== 0) { halt("left"); break; }

        var seen = await o.scan();
        if (stop) break;
        if (!seen) { halt("problem"); break; }
        posts += seen.posts; leads += seen.leads;
        if (o.onStep) o.onStep({ posts: posts, leads: leads, steps: steps });
        if (targetMode === "posts") {
          if (posts >= o.maxPosts) { halt("enough"); break; }
        } else {
          if (leads >= o.maxLeads) { halt("enough"); break; }
          if (posts >= o.maxPosts) { halt("looked"); break; }
        }

        // Posts already sent earlier still count as "readable": scrolling past them to reach new ones is the job.
        if (seen.visible > 0) { everRead = true; blank = 0; } else if (!everRead) blank++;
        if (blank >= o.blankSteps) { halt("unreadable"); break; }

        // Read for a while, then move on: a different distance and pause every time, sometimes back up a little.
        var height = win.innerHeight || 800;
        var back = steps > 0 && rng() < o.backChance;
        var distance = back ? -Math.round(height * (0.1 + rng() * 0.2)) : Math.round(height * (0.4 + rng() * 0.45));
        var prevY = win.scrollY || 0;
        win.scrollBy({ top: distance, behavior: "smooth" });
        steps++;
        await sleep(rng() < o.longReadChance ? between(rng, o.longReadMs) : between(rng, o.readMs));
        if (stop) break;

        // If smooth scrolling did not move the viewport while more page remains below (throttled / reduced-motion browser),
        // fall back to a non-smooth step of the same distance so we do not stall or skip past posts.
        var y = win.scrollY || 0, h = doc.documentElement.scrollHeight;
        if (!back && y <= prevY + 5 && prevY + height < h - 5) {
          win.scrollBy({ top: distance, behavior: "instant" });
          await sleep(350);
          if (stop) break;
          y = win.scrollY || 0; h = doc.documentElement.scrollHeight;
        }

        // Virtualized Facebook feeds can keep scrollHeight flat as new posts stream in: new posts discovered on this
        // step count as real progress alongside viewport movement or document growth.
        var grew = seen.posts > 0 || y > lastY + 5 || h > lastH + 5;
        if (!back && !grew) {
          // Re-trigger Facebook's infinite-scroll IntersectionObserver sentinel by nudging up slightly, then scrolling
          // cleanly to the real bottom (with a non-smooth fallback if smooth scroll does not move scrollY).
          var nudgeDelta = Math.max(300, Math.round(height * 0.4));
          var maxScroll = Math.max(0, h - height);
          var nudgeY = y > 0 ? Math.max(0, Math.min(y, maxScroll) - nudgeDelta) : Math.max(0, h - nudgeDelta);
          win.scrollTo({ top: nudgeY, behavior: "instant" });
          await sleep(350);
          if (stop) break;
          var beforeBottomY = win.scrollY || 0;
          win.scrollTo({ top: doc.documentElement.scrollHeight, behavior: "smooth" });
          await sleep(between(rng, o.catchUpMs));
          if (stop) break;
          y = win.scrollY || 0; h = doc.documentElement.scrollHeight;
          if (y <= beforeBottomY + 5 && y <= lastY + 5) {
            win.scrollTo({ top: doc.documentElement.scrollHeight, behavior: "instant" });
            await sleep(between(rng, o.catchUpMs));
            if (stop) break;
            y = win.scrollY || 0; h = doc.documentElement.scrollHeight;
          }
          grew = y > lastY + 5 || h > lastH + 5;
        }
        if (!back) stuck = grew ? 0 : stuck + 1;
        lastY = y; lastH = h;
        if (stuck >= o.stuckSteps) { halt(everRead ? "end" : "unreadable"); break; }
      }
    } finally {
      events.forEach(function (e) { doc.removeEventListener(e, touch, true); });
    }
    return { reason: stop || "stopped", posts: posts, leads: leads, steps: steps, read: everRead };
  }

  root.WaydidiLeads = Object.assign(root.WaydidiLeads || {}, { collect: collect, collectDefaults: DEFAULTS });
})(typeof window !== "undefined" ? window : globalThis);
