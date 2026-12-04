// Open-Meteo endpoints
const GEO_URL = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";

// cached weather is reused if it's younger than 30 minutes
const CACHE_PREFIX = "weather_";
const CACHE_MAX_AGE = 30 * 60 * 1000;

const NETWORK_ERROR = "ارتباط با سرویس برقرار نشد. اتصال اینترنت را بررسی کنید و دوباره تلاش کنید.";

const UNIT_KEY = "temp_unit";

const RECENT_KEY = "recent_cities";
const RECENT_LIMIT = 5;

const form = document.getElementById("search-form");
const cityInput = document.getElementById("city-input");
const searchBtn = document.getElementById("search-btn");
const messageBox = document.getElementById("message");
const resultsList = document.getElementById("results");
const currentCard = document.getElementById("current");
const forecastBox = document.getElementById("forecast");
const unitBtn = document.getElementById("unit-btn");
const recentBox = document.getElementById("recent-cities");

// "C" or "F", kept in localStorage so it survives a reload
let unit = localStorage.getItem(UNIT_KEY) === "F" ? "F" : "C";
// last rendered data, so switching unit can redraw without a new request
let lastShown = null;

// WMO weather code groups (table 1 of the project statement)
const WEATHER_CODES = [
  { codes: [0], text: "صاف", icon: "☀️", nightIcon: "🌙" },
  { codes: [1, 2], text: "کمی ابری", icon: "⛅" },
  { codes: [3], text: "ابری", icon: "☁️" },
  { codes: [45, 48], text: "مه", icon: "🌫️" },
  { codes: [51, 53, 55, 56, 57], text: "نم‌نم باران", icon: "🌦️" },
  { codes: [61, 63, 65, 66, 67], text: "باران", icon: "🌧️" },
  { codes: [71, 73, 75, 77], text: "برف", icon: "🌨️" },
  { codes: [80, 81, 82], text: "رگبار باران", icon: "☔" },
  { codes: [85, 86], text: "رگبار برف", icon: "❄️" },
  { codes: [95, 96, 99], text: "رعد و برق", icon: "⛈️" },
];

// returns the persian text and icon of a weather code, used by both card types
// (at night the group's nightIcon is used if it has one)
function describeWeather(code, isNight = false) {
  const group = WEATHER_CODES.find((g) => g.codes.includes(code));
  if (!group) {
    return { text: "نامشخص", icon: "❔" };
  }
  return { text: group.text, icon: isNight && group.nightIcon ? group.nightIcon : group.icon };
}

// shows a message on the page (type is "error" or "info")
function showMessage(text, type = "error") {
  messageBox.textContent = text;
  messageBox.className = "message " + type;
}

// hides the message box
function clearMessage() {
  messageBox.textContent = "";
  messageBox.className = "message hidden";
}

// disables the search button while a request is in progress
function setLoading(isLoading) {
  searchBtn.disabled = isLoading;
  searchBtn.textContent = isLoading ? "در حال جستجو..." : "جستجو";
}

// builds "city، province، country" for showing a place
function placeLabel(place) {
  return [place.name, place.admin1, place.country].filter(Boolean).join("، ");
}

// sends the city name to the geocoding api and decides what to show
async function searchCity(city) {
  hideResults();
  setLoading(true);
  showMessage("در حال جستجو...", "info");
  try {
    const url = `${GEO_URL}?name=${encodeURIComponent(city)}&count=5&language=fa`;
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error("geocoding failed: " + response.status);
    }
    const data = await response.json();

    // the api answers 200 even if nothing is found, only "results" is missing
    if (!data.results || data.results.length === 0) {
      showMessage("شهری با این نام پیدا نشد.");
      return;
    }

    clearMessage();
    if (data.results.length === 1) {
      await showWeather(data.results[0]);
    } else {
      showResults(data.results);
    }
  } catch (err) {
    showMessage(NETWORK_ERROR);
  } finally {
    setLoading(false);
  }
}

// shows the found places as a list so the user can pick one
function showResults(places) {
  resultsList.innerHTML = "";
  places.forEach((place) => {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "result-item";
    btn.textContent = placeLabel(place);
    btn.addEventListener("click", () => selectPlace(place));
    li.appendChild(btn);
    resultsList.appendChild(li);
  });
  resultsList.classList.remove("hidden");
}

// empties and hides the results list
function hideResults() {
  resultsList.innerHTML = "";
  resultsList.classList.add("hidden");
}
// loads the weather of a place picked from the list (no new geocoding request)
async function selectPlace(place) {
  hideResults();
  setLoading(true);
  try {
    await showWeather(place);
  } finally {
    setLoading(false);
  }
}

// requests current weather and the 7 day forecast for a place
async function fetchWeather(place) {
  const url = `${FORECAST_URL}?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=7`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("forecast failed: " + response.status);
  }
  return response.json();
}

// cache key comes from the coordinates, so "تبریز" and "Tabriz" share one entry
function cacheKey(place) {
  return CACHE_PREFIX + place.latitude.toFixed(2) + "_" + place.longitude.toFixed(2);
}

// reads a cached response ({ savedAt, data }) or null
function readCache(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch (err) {
    return null;
  }
}

// saves a forecast response together with the time it was received
function saveCache(key, data) {
  localStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), data }));
}

// turns a saved time into a short "x minutes ago" text
function agoText(savedAt) {
  const minutes = Math.floor((Date.now() - savedAt) / 60000);
  return minutes < 1 ? "کمتر از یک دقیقه پیش" : `${minutes} دقیقه پیش`;
}

// shows the weather of a place, from the cache if it is still fresh
async function showWeather(place) {
  const key = cacheKey(place);
  const cached = readCache(key);
  if (cached && Date.now() - cached.savedAt < CACHE_MAX_AGE) {
    clearMessage();
    render(place, cached.data, { fromCache: true, savedAt: cached.savedAt });
    return;
  }

  showMessage("در حال دریافت وضعیت هوا...", "info");
  try {
    const data = await fetchWeather(place);
    saveCache(key, data);
    clearMessage();
    render(place, data, {});
  } catch (err) {
    // request failed, fall back to older cached data if there is any
    if (cached) {
      showMessage("دریافت اطلاعات جدید ممکن نشد. آخرین داده‌ی ذخیره شده نمایش داده می‌شود.");
      render(place, cached.data, { stale: true, savedAt: cached.savedAt });
    } else {
      showMessage(NETWORK_ERROR);
    }
  }
}

// converts a celsius value from the api to the selected unit
function formatTemp(celsius) {
  const value = unit === "F" ? celsius * 9 / 5 + 32 : celsius;
  return Math.round(value) + "°" + unit;
}

// draws everything for a place: current card and forecast cards
function render(place, data, info) {
  lastShown = { place, data, info };
  renderCurrent(place, data, info);
  renderForecast(data.daily);
  addRecent(place);
}

// fills the big card with the current weather
function renderCurrent(place, data, info) {
  const current = data.current;
  const units = data.current_units;
  const weather = describeWeather(current.weather_code, current.is_day === 0);
  const region = [place.admin1, place.country].filter(Boolean).join("، ");

  let note = "";
  if (info.fromCache) {
    note = `<p class="data-note">این داده از حافظه‌ی موقت آمده و ${agoText(info.savedAt)} گرفته شده است.</p>`;
  }
  if (info.stale) {
    note = `<p class="data-note"><span class="stale-badge">داده‌ی قدیمی</span> ${agoText(info.savedAt)} گرفته شده است.</p>`;
  }

  currentCard.innerHTML = `
    <div class="current-top">
      <div>
        <h2 class="city-name">${place.name}</h2>
        <p class="city-country">${region}</p>
      </div>
      <span class="current-icon">${weather.icon}</span>
    </div>
    <p class="current-temp"><span class="ltr">${formatTemp(current.temperature_2m)}</span></p>
    <p class="current-desc">${weather.text}</p>
    <div class="current-details">
      <div><span>دمای احساسی</span><strong class="ltr">${formatTemp(current.apparent_temperature)}</strong></div>
      <div><span>رطوبت</span><strong class="ltr">${current.relative_humidity_2m}${units.relative_humidity_2m}</strong></div>
      <div><span>سرعت باد</span><strong class="ltr">${current.wind_speed_10m} ${units.wind_speed_10m}</strong></div>
    </div>
    ${note}
  `;

  // day/night look is only a css class, the colors live in style.css
  currentCard.classList.toggle("day", current.is_day === 1);
  currentCard.classList.toggle("night", current.is_day === 0);
  currentCard.classList.remove("hidden");
}

// builds one small card per day; daily is an object of arrays, day i is index i
function renderForecast(daily) {
  forecastBox.innerHTML = "";
  daily.time.forEach((date, i) => {
    const weather = describeWeather(daily.weather_code[i]);
    // "T00:00" makes the date local, otherwise it is parsed as UTC
    const dayName = i === 0
      ? "امروز"
      : new Date(date + "T00:00").toLocaleDateString("fa-IR", { weekday: "long" });
    const rain = daily.precipitation_probability_max[i];

    const card = document.createElement("div");
    card.className = "day-card";
    card.innerHTML = `
      <h3>${dayName}</h3>
      <span class="day-icon" title="${weather.text}">${weather.icon}</span>
      <p class="day-temps">
        <span class="max ltr" title="بیشترین دما">${formatTemp(daily.temperature_2m_max[i])}</span>
        <span class="min ltr" title="کمترین دما">${formatTemp(daily.temperature_2m_min[i])}</span>
      </p>
      <p class="day-rain">بارش: <span class="ltr">${rain === null ? "-" : rain + "%"}</span></p>
    `;
    forecastBox.appendChild(card);
  });
  forecastBox.classList.remove("hidden");
}

// reads the recent cities list from localStorage
function getRecent() {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY)) || [];
  } catch (err) {
    return [];
  }
}

// moves a place to the start of the recent list (no duplicates, max 5)
function addRecent(place) {
  const item = {
    name: place.name,
    admin1: place.admin1,
    country: place.country,
    latitude: place.latitude,
    longitude: place.longitude,
  };
  const list = getRecent().filter((p) => cacheKey(p) !== cacheKey(item));
  list.unshift(item);
  localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, RECENT_LIMIT)));
  renderRecent();
}

// shows recent cities as buttons; clicking one skips the geocoding request
function renderRecent() {
  recentBox.innerHTML = "";
  getRecent().forEach((place) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "recent-btn";
    btn.textContent = place.name;
    btn.title = placeLabel(place);
    btn.addEventListener("click", () => {
      clearMessage();
      selectPlace(place);
    });
    recentBox.appendChild(btn);
  });
}

// sets the unit button text based on the current unit
function updateUnitButton() {
  unitBtn.textContent = unit === "C" ? "نمایش به فارنهایت" : "نمایش به سلسیوس";
}

// switches the unit and redraws from the data we already have
unitBtn.addEventListener("click", () => {
  unit = unit === "C" ? "F" : "C";
  localStorage.setItem(UNIT_KEY, unit);
  updateUnitButton();
  if (lastShown) {
    render(lastShown.place, lastShown.data, lastShown.info);
  }
});

// handles the search form (button click or Enter), page is not reloaded
form.addEventListener("submit", (e) => {
  e.preventDefault();
  const city = cityInput.value.trim();
  if (city === "") {
    showMessage("لطفاً نام یک شهر را وارد کنید.");
    return;
  }
  clearMessage();
  searchCity(city);
});

updateUnitButton();
renderRecent();
