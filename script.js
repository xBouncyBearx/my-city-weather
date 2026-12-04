// Open-Meteo endpoints
const GEO_URL = "https://geocoding-api.open-meteo.com/v1/search";

const form = document.getElementById("search-form");
const cityInput = document.getElementById("city-input");
const searchBtn = document.getElementById("search-btn");
const messageBox = document.getElementById("message");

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

// handles the search form (button click or Enter), page is not reloaded
form.addEventListener("submit", (e) => {
  e.preventDefault();
  const city = cityInput.value.trim();
  if (city === "") {
    showMessage("لطفاً نام یک شهر را وارد کنید.");
    return;
  }
  clearMessage();
});
