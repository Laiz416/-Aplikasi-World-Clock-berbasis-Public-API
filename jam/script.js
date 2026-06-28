
const GEO_API  = "https://geocoding-api.open-meteo.com/v1/search";
const TIME_API = "https://timeapi.io/api/Time/current/zone?timeZone=UTC";


const PRESETS = [
  { name: "Jakarta",     tz: "Asia/Jakarta",       country: "Indonesia"   },
  { name: "Surabaya",    tz: "Asia/Jakarta",       country: "Indonesia"   },
  { name: "Tokyo",       tz: "Asia/Tokyo",         country: "Japan"       },
  { name: "Singapore",   tz: "Asia/Singapore",     country: "Singapore"   },
  { name: "Dubai",       tz: "Asia/Dubai",         country: "UAE"         },
  { name: "London",      tz: "Europe/London",      country: "UK"          },
  { name: "Paris",       tz: "Europe/Paris",       country: "France"      },
  { name: "New York",    tz: "America/New_York",   country: "USA"         },
  { name: "Los Angeles", tz: "America/Los_Angeles",country: "USA"         },
  { name: "Sydney",      tz: "Australia/Sydney",   country: "Australia"   },
  { name: "Seoul",       tz: "Asia/Seoul",         country: "South Korea" },
  { name: "Mumbai",      tz: "Asia/Kolkata",       country: "India"       },
  { name: "Bangkok",     tz: "Asia/Bangkok",       country: "Thailand"    },
];

let clocks = JSON.parse(localStorage.getItem("worldClocks")) || [];
let searchResults = [];
let searchTimer = null;
const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone;


let clockOffsetMs = 0;
let lastSyncAt    = null;
let syncFailCount = 0;

function saveClocks() {
  localStorage.setItem("worldClocks", JSON.stringify(clocks));
}


function nowOnline() {
  return new Date(Date.now() + clockOffsetMs);
}


async function searchCity(query) {
  const url = `${GEO_API}?name=${encodeURIComponent(query)}&count=8&language=en&format=json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("Geocoding API error");
  const data = await res.json();
  const seen = new Set();
  return (data.results || []).filter(r => {
    if (!r.timezone) return false;
    const key = r.name + "|" + r.timezone;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}


async function syncOnlineTime() {
  setSyncStatus("syncing");
  const t0 = Date.now();
  try {
    const res = await fetch(TIME_API, { cache: "no-store" });
    if (!res.ok) throw new Error("TimeAPI error");
    const data = await res.json();
    const t1 = Date.now();
    const roundTrip   = t1 - t0;
    const serverNowMs = new Date(data.dateTime + "Z").getTime();
    
    clockOffsetMs  = serverNowMs - (t0 + roundTrip / 2);
    lastSyncAt     = new Date();
    syncFailCount  = 0;
    setSyncStatus("synced");
  } catch {
    syncFailCount += 1;
    setSyncStatus(syncFailCount >= 2 ? "offline" : (lastSyncAt ? "synced" : "offline"));
  }
}

function setSyncStatus(status) {
  const dot   = document.getElementById("sync-dot");
  const label = document.getElementById("sync-label");
  if (!dot || !label) return;
  dot.classList.remove("is-synced", "is-offline");
  if (status === "synced") {
    dot.classList.add("is-synced");
    label.textContent = "Synced online";
  } else if (status === "offline") {
    dot.classList.add("is-offline");
    label.textContent = "Offline — using device time";
  } else {
    label.textContent = "Syncing…";
  }
}

function getPartsLocal(tz, date) {
  const d = date || nowOnline();
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour: "numeric", minute: "2-digit", second: "2-digit",
    hour12: true, weekday: "short", month: "short", day: "numeric", year: "numeric",
  }).formatToParts(d);
  const get = t => (parts.find(p => p.type === t) || { value: "" }).value;
  return {
    hour: get("hour"), minute: get("minute"), second: get("second"),
    ampm: get("dayPeriod"), weekday: get("weekday"),
    month: get("month"), day: get("day"), year: get("year"),
  };
}

function getHour(tz, date) {
  const d = date || nowOnline();
  const h = parseInt(
    new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hour12: false }).format(d)
  );
  return h === 24 ? 0 : h;
}

function getUtcOffsetMinutes(tz, date) {
  const d = date || nowOnline();
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hour12: false,
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(d).reduce((acc, p) => { acc[p.type] = p.value; return acc; }, {});
  const asUTC = Date.UTC(
    parseInt(parts.year), parseInt(parts.month) - 1, parseInt(parts.day),
    parts.hour === "24" ? 0 : parseInt(parts.hour), parseInt(parts.minute), parseInt(parts.second)
  );
  return Math.round((asUTC - d.getTime()) / 60000);
}

function dotClass(h) {
  if (h >= 6 && h < 18)                          return "dot-day";
  if ((h >= 5 && h < 6) || (h >= 18 && h < 20)) return "dot-dawn";
  return "dot-night";
}

function offsetLabel(tz, date) {
  const d        = date || nowOnline();
  const diffMins = getUtcOffsetMinutes(tz, d) - getUtcOffsetMinutes(localTz, d);
  if (diffMins === 0) return "same as you";
  const sign  = diffMins > 0 ? "+" : "-";
  const hours = Math.round(Math.abs(diffMins) / 30) / 2; // round to nearest 0.5h
  const hoursLabel = hours % 1 === 0 ? hours.toString() : hours.toFixed(1);
  return sign + hoursLabel + "h from you";
}

function localCityLabel() {
  return localTz.split("/").pop().replace(/_/g, " ");
}

function updateHero() {
  const p = getPartsLocal(localTz);
  document.getElementById("hero-hm").textContent   = p.hour + ":" + p.minute;
  document.getElementById("hero-sec").textContent   = ":" + p.second;
  document.getElementById("hero-ampm").textContent  = " " + p.ampm;
  document.getElementById("hero-city").textContent  = localCityLabel();
  document.getElementById("hero-date").textContent  =
    p.weekday + ", " + p.month + " " + p.day + " " + p.year;
}

function updateUTCDisplay() {
  const p = getPartsLocal("UTC");
  document.getElementById("utc-display").textContent =
    p.hour + ":" + p.minute + ":" + p.second + " " + p.ampm;
}

function renderGrid() {
  const grid  = document.getElementById("clock-grid");
  const empty = document.getElementById("empty-state");
  const badge = document.getElementById("count-badge");

  badge.textContent = clocks.length + (clocks.length === 1 ? " city" : " cities");

  if (!clocks.length) {
    grid.innerHTML = "";
    empty.style.display = "block";
    return;
  }
  empty.style.display = "none";

  const now = nowOnline();
  grid.innerHTML = clocks.map((c, i) => {
    const h  = getHour(c.tz, now);
    const dc = dotClass(h);
    const p  = getPartsLocal(c.tz, now);
    return `
      <div class="col-6 col-sm-4 col-md-3">
        <div class="clock-card" data-index="${i}" data-tz="${c.tz}">
          <button class="btn-remove" onclick="removeClock(${i})" title="Remove">
            <i class="bi bi-x"></i>
          </button>
          <div class="d-flex align-items-center gap-2 mb-1">
            <span class="status-dot ${dc}"></span>
            <span class="card-city text-truncate">${c.city}</span>
          </div>
          <div class="card-country mb-2">${c.country}</div>
          <div class="card-time">
            <span class="card-time-val">${p.hour}:${p.minute}</span><span class="card-sec" style="color:#1e293b">:${p.second}</span><span class="card-ampm"> ${p.ampm}</span>
          </div>
          <div class="card-date mt-1">${p.weekday}, ${p.month} ${p.day}</div>
          <div class="card-diff mt-1">${offsetLabel(c.tz, now)}</div>
        </div>
      </div>`;
  }).join("");
}

function tickLocalClocks() {
  updateHero();
  updateUTCDisplay();
  const now = nowOnline();
  document.querySelectorAll(".clock-card").forEach(card => {
    const tz = card.dataset.tz;
    if (!tz) return;
    const p       = getPartsLocal(tz, now);
    const timeVal = card.querySelector(".card-time-val");
    const secEl   = card.querySelector(".card-sec");
    const ampmEl  = card.querySelector(".card-ampm");
    const dotEl   = card.querySelector(".status-dot");
    if (timeVal) timeVal.textContent = p.hour + ":" + p.minute;
    if (secEl)   secEl.textContent   = ":" + p.second;
    if (ampmEl)  ampmEl.textContent  = " " + p.ampm;
    if (dotEl)   dotEl.className     = "status-dot " + dotClass(getHour(tz, now));
  });

  if (lastSyncAt && syncFailCount === 0) {
    const mins = Math.floor((Date.now() - lastSyncAt.getTime()) / 60000);
    const label = document.getElementById("sync-label");
    if (label) label.textContent = mins < 1 ? "Synced online" : `Synced ${mins}m ago`;
  }
}

function removeClock(index) {
  clocks.splice(index, 1);
  saveClocks();
  renderGrid();
}

function showDropdown(results) {
  searchResults = results;
  let dd = document.getElementById("search-dropdown");
  if (!dd) {
    dd = document.createElement("div");
    dd.id = "search-dropdown";
    dd.className = "search-dropdown";
    document.getElementById("search-wrapper").appendChild(dd);
  }

  if (!results.length) {
    dd.innerHTML = '<div class="dropdown-empty"><i class="bi bi-search me-1"></i>No cities found</div>';
    dd.style.display = "block";
    return;
  }

  dd.innerHTML = results.map((r, i) => {
    const region = [r.admin1, r.country].filter(Boolean).join(", ");
    return `
      <div class="dropdown-item-city" onclick="selectResult(${i})">
        <div class="dropdown-left">
          <span class="dropdown-city-name">${r.name}</span>
          <span class="dropdown-region">${region}</span>
        </div>
        <span class="dropdown-tz-label">${r.timezone}</span>
      </div>`;
  }).join("");
  dd.style.display = "block";
}

function hideDropdown() {
  const dd = document.getElementById("search-dropdown");
  if (dd) dd.style.display = "none";
  searchResults = [];
}

function selectResult(idx) {
  const r = searchResults[idx];
  if (!r) return;
  hideDropdown();
  document.getElementById("city-input").value = "";
  const status = document.getElementById("search-status");

  if (clocks.find(c => c.tz === r.timezone && c.city === r.name)) {
    status.innerHTML = `<span class="search-error"><i class="bi bi-info-circle me-1"></i>${r.name} already in your list.</span>`;
    setTimeout(() => { status.innerHTML = ""; }, 3000);
    return;
  }

  const region = r.admin1 ? `${r.admin1}, ${r.country}` : r.country || r.country_code || "";
  clocks.push({ city: r.name, tz: r.timezone, country: region });
  saveClocks();
  renderGrid();

  status.innerHTML = `<span style="font-size:12px;color:#10B981"><i class="bi bi-check-circle me-1"></i>${r.name} added.</span>`;
  setTimeout(() => { status.innerHTML = ""; }, 3000);
}

async function handleInput() {
  const query = document.getElementById("city-input").value.trim();
  if (query.length < 2) { hideDropdown(); return; }
  clearTimeout(searchTimer);
  searchTimer = setTimeout(async () => {
    try {
      const results = await searchCity(query);
      showDropdown(results);
    } catch { hideDropdown(); }
  }, 350);
}

async function handleAdd() {
  const query = document.getElementById("city-input").value.trim();
  if (!query) return;
  if (searchResults.length > 0) { selectResult(0); return; }
  try {
    const results = await searchCity(query);
    if (!results.length) {
      document.getElementById("search-status").innerHTML =
        `<span class="search-error"><i class="bi bi-exclamation-circle me-1"></i>City not found. Try another name.</span>`;
      setTimeout(() => { document.getElementById("search-status").innerHTML = ""; }, 3000);
      return;
    }
    searchResults = results;
    selectResult(0);
  } catch {
    document.getElementById("search-status").innerHTML =
      `<span class="search-error"><i class="bi bi-wifi-off me-1"></i>Search failed. Check connection.</span>`;
  }
}

document.getElementById("city-input").addEventListener("input",   handleInput);
document.getElementById("city-input").addEventListener("keydown", e => {
  if (e.key === "Enter")  handleAdd();
  if (e.key === "Escape") hideDropdown();
});
document.addEventListener("click", e => {
  if (!e.target.closest("#search-wrapper")) hideDropdown();
});

function buildPresets() {
  document.getElementById("preset-chips").innerHTML = PRESETS.map(p =>
    `<button class="preset-chip" onclick="addPreset('${p.tz}','${p.name}','${p.country}')">${p.name}</button>`
  ).join("");
}

function addPreset(tz, city, country) {
  if (clocks.find(c => c.tz === tz && c.city === city)) return;
  clocks.push({ city, tz, country });
  saveClocks();
  renderGrid();
}

function initDefaultClocks() {
  if (clocks.length) { renderGrid(); return; }
  clocks = [
    { city: "Jakarta",   tz: "Asia/Jakarta",    country: "Indonesia" },
    { city: "Tokyo",     tz: "Asia/Tokyo",       country: "Japan"     },
    { city: "Singapore", tz: "Asia/Singapore",   country: "Singapore" },
    { city: "Dubai",     tz: "Asia/Dubai",       country: "UAE"       },
    { city: "London",    tz: "Europe/London",    country: "UK"        },
    { city: "New York",  tz: "America/New_York", country: "USA"       },
  ];
  saveClocks();
  renderGrid();
}

async function init() {
  buildPresets();
  await syncOnlineTime();  
  updateHero();
  updateUTCDisplay();
  initDefaultClocks();

  setInterval(tickLocalClocks, 1000);        
  setInterval(syncOnlineTime, 60 * 1000);     
  window.addEventListener("online", syncOnlineTime); 
}

init();
