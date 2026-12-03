/* The Brewery Bay, 2026 rebuild.
 *
 * Data sources, merged in the browser (no build step):
 *   breweries-claude.json   the current list (open / possibly closed, addresses, websites, notes)
 *   data/archive-2017.json  the 2017 list transcribed from the archived screenshots
 *
 * Rules:
 *   - Every brewery in the JSON is listed.
 *   - A 2017 brewery with no JSON match is listed with the status
 *     "listed in 2017, not verified".
 *   - Map pins only for JSON locations that carry coordinates.
 *   - Amenity icons and filters only use tags present in the JSON.
 */
(function () {
  "use strict";

  var JSON_URL = "breweries-claude.json";
  var ARCHIVE_URL = "data/archive-2017.json";
  var PLACEHOLDER = "assets/img/anchor.svg";

  // Map center and zoom from the 2017 homepage's map settings.
  var MAP_CENTER = [27.90220390930443, -82.59109497070312];
  var MAP_ZOOM = 10;

  // The seven filter buttons from the 2017 homepage, in their original order.
  var AMENITIES = [
    { tag: "pet-friendly", label: "Pet Friendly", icon: '<path d="M7 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm10 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM9.5 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm5 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM12 11c-3 0-6 4.5-6 7a2.5 2.5 0 0 0 3.5 2.2c1.6-.7 3.4-.7 5 0A2.5 2.5 0 0 0 18 18c0-2.5-3-7-6-7z" fill="currentColor"/>' },
    { tag: "growlers", label: "Growlers", icon: '<path d="M9 2h6v3l1.5 2.5V20a2 2 0 0 1-2 2h-5a2 2 0 0 1-2-2V7.5L9 5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M16.5 10h1.5a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-1.5" fill="none" stroke="currentColor" stroke-width="2"/>' },
    { tag: "live-music", label: "Live Music", icon: '<path d="M9 18V5l11-2v13" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="6.5" cy="18" r="2.5" fill="currentColor"/><circle cx="17.5" cy="16" r="2.5" fill="currentColor"/>' },
    { tag: "kid-friendly", label: "Kid Friendly", icon: '<circle cx="12" cy="5" r="2.5" fill="currentColor"/><path d="M6 9.5l6 1.5 6-1.5M12 11v4m0 0l-3 6m3-6l3 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' },
    { tag: "food", label: "Food", icon: '<path d="M7 2v8m-3-8v5a3 3 0 0 0 6 0V2M7 10v12m10-20c-2 1.5-3 4-3 7v4h3v9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' },
    { tag: "tours", label: "Tours", icon: '<path d="M4 5h16v11H4zM8 20h8M12 16v4" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M10 8.5v4l3.5-2z" fill="currentColor"/>' },
    { tag: "guest-taps", label: "Guest Taps", icon: '<path d="M6 3h8v4h4a2 2 0 0 1 2 2v1h-6v2H6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M10 12v3M8 18h4v4H8z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>' }
  ];

  var ICON_WEBSITE = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2" fill="currentColor"/><path d="M9 15l6-6m-5 0h5v5" fill="none" stroke="#8cbeb2" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var ICON_DIRECTIONS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a7 7 0 0 0-7 7c0 5.3 7 13 7 13s7-7.7 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z" fill="currentColor"/></svg>';

  var state = { breweries: [], active: new Set(), query: "" };

  // ---------- helpers ----------

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function slug(s) {
    return String(s).toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  }

  function sortKey(name) {
    return name.replace(/^the\s+/i, "").toLowerCase();
  }

  function formatAddress(loc) {
    var parts = [loc.address, loc.neighborhood ? loc.neighborhood + ", " + loc.city : loc.city];
    return parts.filter(Boolean).join(", ");
  }

  // Coordinates only if the JSON provides them. Accepts lat/lng, lat/lon or latitude/longitude.
  function coordsOf(loc) {
    var lat = loc.lat != null ? loc.lat : loc.latitude;
    var lng = loc.lng != null ? loc.lng : (loc.lon != null ? loc.lon : loc.longitude);
    lat = typeof lat === "string" ? parseFloat(lat) : lat;
    lng = typeof lng === "string" ? parseFloat(lng) : lng;
    if (typeof lat === "number" && typeof lng === "number" && isFinite(lat) && isFinite(lng)) {
      return [lat, lng];
    }
    return null;
  }

  function directionsUrl(text) {
    return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(text + ", FL");
  }

  // ---------- merge ----------

  function merge(current, archive) {
    var byId = {};
    var list = current.breweries.map(function (b) {
      var item = {
        id: b.id,
        name: b.name,
        status: b.status,               // "open", "possibly_closed", "coming_soon", ...
        locations: b.locations || [],
        website: b.website,
        description: b.description,
        notes: b.notes,
        tags: b.tags || [],
        from2017: null,
        comingSoon2017: false
      };
      byId[b.id] = item;
      return item;
    });

    archive.breweries.forEach(function (a) {
      if (a.json_id && byId[a.json_id]) {
        var match = byId[a.json_id];
        // Keep the first 2017 blurb for breweries that had more than one 2017 entry.
        if (!match.from2017 && a.description) match.from2017 = a.description;
        return;
      }
      if (a.json_id) return; // matched id not found: leave it out rather than guess
      list.push({
        id: "2017-" + slug(a.name),
        name: a.name,
        status: "unverified_2017",
        locations: [],
        address2017: a.address,
        website: null,
        description: null,
        notes: null,
        tags: [],
        from2017: a.description,
        comingSoon2017: !!a.coming_soon
      });
    });

    list.sort(function (x, y) {
      return sortKey(x.name).localeCompare(sortKey(y.name), "en");
    });
    return list;
  }

  // ---------- render list ----------

  function badgesHtml(b) {
    var out = [];
    if (b.status === "coming_soon") out.push('<span class="badge">Coming Soon!</span>');
    if (b.status === "possibly_closed") out.push('<span class="badge possibly-closed">Possibly closed</span>');
    if (b.status === "unverified_2017") {
      if (b.comingSoon2017) out.push('<span class="badge">Coming Soon! (2017)</span>');
      out.push('<span class="badge unverified">Listed in 2017, not verified</span>');
    }
    return out.length ? '<div class="badges">' + out.join("") + "</div>" : "";
  }

  function addressesHtml(b) {
    var lines = b.status === "unverified_2017"
      ? (b.address2017 ? [b.address2017 + " (2017)"] : [])
      : b.locations.map(formatAddress);
    if (!lines.length) return "";
    return '<ul class="addresses">' + lines.map(function (l) { return "<li>" + esc(l) + "</li>"; }).join("") + "</ul>";
  }

  function actionsHtml(b) {
    var items = [];
    if (b.website) {
      items.push('<li><a href="' + esc(b.website) + '" target="_blank" rel="noopener" title="Visit website">' +
        ICON_WEBSITE + '<span class="visually-hidden">' + esc(b.name) + " website</span></a></li>");
    }
    if (b.status !== "unverified_2017") {
      b.locations.forEach(function (loc) {
        var where = formatAddress(loc);
        items.push('<li><a href="' + esc(directionsUrl(b.name + ", " + loc.address + ", " + loc.city)) +
          '" target="_blank" rel="noopener" title="Get directions to ' + esc(where) + '">' + ICON_DIRECTIONS +
          '<span class="visually-hidden">Directions to ' + esc(b.name) + ", " + esc(where) + "</span></a></li>");
      });
    }
    AMENITIES.forEach(function (a) {
      if (b.tags.indexOf(a.tag) !== -1) {
        items.push('<li><span class="amenity" title="' + esc(a.label) + '"><svg viewBox="0 0 24 24" aria-hidden="true">' +
          a.icon + '</svg><span class="visually-hidden">' + esc(a.label) + "</span></span></li>");
      }
    });
    return items.length ? '<ul class="actions">' + items.join("") + "</ul>" : "";
  }

  function breweryHtml(b) {
    var classes = ["brewery"];
    if (b.status === "coming_soon" || b.comingSoon2017) classes.push("is-coming-soon");
    if (b.status === "unverified_2017") classes.push("is-unverified");
    if (b.status === "possibly_closed") classes.push("is-possibly-closed");

    var body = "";
    if (b.description) body += '<p class="desc">' + esc(b.description) + "</p>";
    if (b.from2017) body += '<p class="from-2017"><span class="src">2017 guide</span>' + esc(b.from2017) + "</p>";
    if (b.notes) body += '<p class="note">' + esc(b.notes) + "</p>";

    return '<article class="' + classes.join(" ") + '" id="' + esc(b.id) + '">' +
      '<div class="thumb"><img src="' + PLACEHOLDER + '" alt="" width="120" height="120" loading="lazy"></div>' +
      '<div class="content">' +
        '<div class="brewery-head"><h3>' + esc(b.name) + "</h3>" + badgesHtml(b) + "</div>" +
        addressesHtml(b) + body + actionsHtml(b) +
      "</div></article>";
  }

  function matches(b) {
    var ok = true;
    state.active.forEach(function (tag) { if (b.tags.indexOf(tag) === -1) ok = false; });
    if (!ok) return false;
    if (!state.query) return true;
    var hay = [b.name, b.address2017].concat(b.locations.map(formatAddress)).join(" ").toLowerCase();
    return hay.indexOf(state.query) !== -1;
  }

  function renderList() {
    var shown = state.breweries.filter(matches);
    var el = document.getElementById("breweries");
    var status = document.getElementById("list-status");

    if (shown.length) {
      el.innerHTML = shown.map(breweryHtml).join("");
    } else if (state.active.size) {
      var labels = AMENITIES.filter(function (a) { return state.active.has(a.tag); }).map(function (a) { return a.label; });
      el.innerHTML = '<p class="empty">No breweries are tagged ' + esc(labels.join(" + ")) +
        " yet. The brewery data doesn't include amenity tags.</p>";
    } else {
      el.innerHTML = '<p class="empty">No breweries match that search.</p>';
    }

    var filtering = state.active.size || state.query;
    status.textContent = filtering
      ? "Showing " + shown.length + " of " + state.breweries.length + " breweries"
      : state.breweries.length + " breweries, A to Z";
  }

  // ---------- filters & search ----------

  function renderFilters() {
    var wrap = document.getElementById("filters");
    wrap.innerHTML = AMENITIES.map(function (a) {
      var count = state.breweries.filter(function (b) { return b.tags.indexOf(a.tag) !== -1; }).length;
      return '<button type="button" aria-pressed="false" data-tag="' + a.tag + '" title="Breweries: ' + count + '">' +
        '<span class="plus" aria-hidden="true">+</span>' + esc(a.label) + "</button>";
    }).join("");
    wrap.addEventListener("click", function (e) {
      var btn = e.target.closest("button[data-tag]");
      if (!btn) return;
      var tag = btn.getAttribute("data-tag");
      if (state.active.has(tag)) state.active.delete(tag); else state.active.add(tag);
      btn.setAttribute("aria-pressed", state.active.has(tag) ? "true" : "false");
      renderList();
    });
  }

  function setupSearch() {
    var toggle = document.querySelector(".search-toggle");
    var bar = document.getElementById("search-bar");
    var input = document.getElementById("search");
    toggle.addEventListener("click", function () {
      var open = bar.hidden;
      bar.hidden = !open;
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      if (open) {
        input.focus();
      } else {
        input.value = "";
        state.query = "";
        renderList();
      }
    });
    input.addEventListener("input", function () {
      state.query = input.value.trim().toLowerCase();
      renderList();
    });
  }

  // ---------- footer ----------

  function renderFooter(source) {
    var count = function (s) { return state.breweries.filter(function (b) { return b.status === s; }).length; };
    var open = count("open");
    var soon = count("coming_soon");
    var closed = count("possibly_closed");
    var unverified = count("unverified_2017");

    document.getElementById("footer-count").innerHTML =
      "Breweries: <strong>" + open + "</strong> Open, <strong>" + soon + "</strong> Coming Soon";

    var extra = [];
    if (closed) extra.push(closed + " possibly closed");
    if (unverified) extra.push(unverified + " listed in 2017, not verified");
    document.getElementById("footer-extra").textContent = extra.length ? "Also listed: " + extra.join(", ") + "." : "";

    if (source && source.publisher) {
      var updated = source.source_last_updated ? " (updated " + source.source_last_updated + ")" : "";
      document.getElementById("footer-source").innerHTML = "Current list based on " +
        (source.url ? '<a href="' + esc(source.url) + '" target="_blank" rel="noopener">' : "") +
        esc(source.publisher) + (source.title ? ", " + esc(source.title) : "") +
        (source.url ? "</a>" : "") + esc(updated) + ".";
    }
  }

  // ---------- map ----------

  function setupMap() {
    var statusEl = document.getElementById("map-status");
    var overlay = document.getElementById("map-overlay");
    overlay.querySelector(".close").addEventListener("click", function () { overlay.hidden = true; });

    var pins = [];
    state.breweries.forEach(function (b) {
      b.locations.forEach(function (loc) {
        var c = coordsOf(loc);
        if (c) pins.push({ brewery: b, loc: loc, coords: c });
      });
    });

    var total = state.breweries.reduce(function (n, b) { return n + Math.max(b.locations.length, 1); }, 0);
    statusEl.textContent = pins.length
      ? pins.length + " of " + total + " locations are on the map."
      : "No pins yet: the brewery data doesn't include map coordinates, and we don't guess locations.";

    if (typeof L === "undefined") {
      document.getElementById("map").innerHTML = '<p class="empty">The map could not load.</p>';
      return;
    }

    var map = L.map("map", { scrollWheelZoom: false, minZoom: 7, maxZoom: 17 }).setView(MAP_CENTER, MAP_ZOOM);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map);

    if (!pins.length) return;

    var icon = L.divIcon({
      className: "brewery-pin",
      html: '<svg viewBox="0 0 32 44" width="26" height="36" aria-hidden="true"><path d="M16 1C7.7 1 1 7.6 1 15.8 1 27 16 43 16 43s15-16 15-27.2C31 7.6 24.3 1 16 1z" fill="#ee5a4b" stroke="#fff" stroke-width="1.5"/><path d="M11 10h10l-1.4 12.5a1.3 1.3 0 0 1-1.3 1.1h-4.6a1.3 1.3 0 0 1-1.3-1.1z" fill="#fff"/></svg>',
      iconSize: [26, 36],
      iconAnchor: [13, 36],
      popupAnchor: [0, -32]
    });
    var bounds = [];
    pins.forEach(function (p) {
      bounds.push(p.coords);
      L.marker(p.coords, { icon: icon, title: p.brewery.name, alt: p.brewery.name })
        .addTo(map)
        .bindPopup("<strong>" + esc(p.brewery.name) + "</strong><br>" + esc(formatAddress(p.loc)) +
          '<br><a href="#' + esc(p.brewery.id) + '">See listing</a>');
    });
    if (bounds.length > 1) map.fitBounds(bounds, { padding: [30, 30], maxZoom: 13 });
  }

  // ---------- boot ----------

  function load(url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error(url + " returned " + r.status);
      return r.json();
    });
  }

  Promise.all([load(JSON_URL), load(ARCHIVE_URL)])
    .then(function (res) {
      state.breweries = merge(res[0], res[1]);
      renderFilters();
      renderList();
      renderFooter(res[0].source);
      setupSearch();
      setupMap();
    })
    .catch(function (err) {
      console.error(err);
      document.getElementById("breweries").innerHTML =
        '<p class="empty">The brewery list couldn\'t load. If you opened this file directly, serve the folder over HTTP instead (for example: python3 -m http.server).</p>';
    });
})();
