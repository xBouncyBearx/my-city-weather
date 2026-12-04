// Open-Meteo endpoints
const GEO_URL = "https://geocoding-api.open-meteo.com/v1/search";

const form = document.getElementById("search-form");
const cityInput = document.getElementById("city-input");
const searchBtn = document.getElementById("search-btn");
const messageBox = document.getElementById("message");
const resultsList = document.getElementById("results");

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
    const data = await response.json();

    // the api answers 200 even if nothing is found, only "results" is missing
    if (!data.results || data.results.length === 0) {
      showMessage("شهری با این نام پیدا نشد.");
      return;
    }

    clearMessage();
    if (data.results.length === 1) {
      showMessage("شهر پیدا شد: " + placeLabel(data.results[0]), "info");
    } else {
      showResults(data.results);
    }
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

// called when the user picks a place from the list
function selectPlace(place) {
  hideResults();
  showMessage("شهر انتخاب شد: " + placeLabel(place), "info");
}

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
