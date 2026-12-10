const apiKey = "d1a289fcb1320926f0eae50e456d1890";

const canvas = document.getElementById("weatherCanvas");
const ctx = canvas.getContext("2d");

let particles = [];
let splashes = [];
let shootingStars = [];
let lightningBolts = [];
let animationId = null;
let lightningTimer = null;
let tempAnimId = null;

let currentUnit = "C";
let lastWeatherData = null;
let lastForecastData = null;
let activeSimMode = "live";
let currentMode = "sun";

function resizeCanvas() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
}
window.addEventListener("resize", resizeCanvas);
resizeCanvas();

// --- UNIT CONVERSION ---
function formatTemp(tempC) {
    const val = currentUnit === "C" ? tempC : (tempC * 9) / 5 + 32;
    return Math.round(val);
}

function animateTemp(targetC) {
    if (tempAnimId) cancelAnimationFrame(tempAnimId);
    const el = document.getElementById("temp");
    const startVal = parseInt(el.innerText, 10);
    const from = Number.isNaN(startVal) ? targetC : startVal;
    const to = formatTemp(targetC);
    const duration = 550;
    const startTime = performance.now();

    function step(now) {
        const progress = Math.min((now - startTime) / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        const current = Math.round(from + (to - from) * eased);
        el.innerText = `${current}°`;
        if (progress < 1) {
            tempAnimId = requestAnimationFrame(step);
        }
    }
    tempAnimId = requestAnimationFrame(step);
}

// --- API FETCHING ---
async function searchCity(cityOverride) {
    const input = document.getElementById("cityInput");
    const city = (cityOverride ?? input.value).trim();
    if (!city) return;
    if (cityOverride) input.value = cityOverride;

    try {
        const res = await fetch(
            `https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(city)}&appid=${apiKey}&units=metric`
        );
        const data = await res.json();
        if (data.cod === 200) {
            await loadAllCityData(data);
        } else {
            triggerError();
        }
    } catch (err) {
        triggerError();
    }
}

async function fetchByCoords(lat, lon) {
    try {
        const res = await fetch(
            `https://api.openweathermap.org/data/2.5/weather?lat=${lat}&lon=${lon}&appid=${apiKey}&units=metric`
        );
        const data = await res.json();
        if (data.cod === 200) {
            document.getElementById("cityInput").value = data.name;
            await loadAllCityData(data);
        } else {
            triggerError();
        }
    } catch (err) {
        triggerError();
    }
}

async function loadAllCityData(weatherData) {
    lastWeatherData = weatherData;
    const { lat, lon } = weatherData.coord;

    const [aqiResult, forecastResult] = await Promise.allSettled([
        fetch(`https://api.openweathermap.org/data/2.5/air_pollution?lat=${lat}&lon=${lon}&appid=${apiKey}`).then((r) => r.json()),
        fetch(`https://api.openweathermap.org/data/2.5/forecast?lat=${lat}&lon=${lon}&appid=${apiKey}&units=metric`).then((r) => r.json())
    ]);

    updateWeatherUI(weatherData);

    if (aqiResult.status === "fulfilled" && aqiResult.value?.list?.length) {
        updateAQIUI(aqiResult.value.list[0]);
    }
    if (forecastResult.status === "fulfilled" && forecastResult.value?.list?.length) {
        lastForecastData = forecastResult.value;
        updateForecastUI(forecastResult.value);
    }
}

function triggerError() {
    const box = document.getElementById("searchBox");
    box.style.animation = "shake 0.4s ease";
    setTimeout(() => {
        box.style.animation = "";
    }, 420);
}

// --- UI UPDATES ---
function formatCityTime(unixSeconds, timezoneOffset) {
    const date = new Date((unixSeconds + timezoneOffset) * 1000);
    const hours = date.getUTCHours();
    const mins = String(date.getUTCMinutes()).padStart(2, "0");
    const period = hours >= 12 ? "PM" : "AM";
    const h12 = hours % 12 || 12;
    return `${h12}:${mins} ${period}`;
}

function updateWeatherUI(data) {
    document.getElementById("city").innerText = data.name;
    document.getElementById("countryBadge").innerText = data.sys?.country || "--";
    document.getElementById("localTime").innerText = `Local time: ${formatCityTime(data.dt, data.timezone)}`;
    document.getElementById("condition").innerText = data.weather[0].main;
    document.getElementById("conditionDesc").innerText = data.weather[0].description;
    document.getElementById("feelsLike").innerText = `Feels like ${formatTemp(data.main.feels_like)}°${currentUnit}`;

    document.getElementById("humidity").innerText = `${data.main.humidity}%`;
    document.getElementById("wind").innerText = `${Math.round(data.wind.speed * 3.6)} km/h`;
    document.getElementById("pressure").innerText = `${data.main.pressure} hPa`;
    const visKm = data.visibility ? (data.visibility / 1000).toFixed(1) : "--";
    document.getElementById("visibility").innerText = `${visKm} km`;

    animateTemp(data.main.temp);
    updateAstronomyUI(data);

    if (activeSimMode === "live") {
        const detectedMode = detectWeatherMode(data);
        setAtmosphereMode(detectedMode, "Live");
    }
}

function updateForecastUI(forecastData) {
    const listEl = document.getElementById("hourlyList");
    const tz = forecastData.city?.timezone || 0;
    const slots = forecastData.list.slice(0, 5);

    listEl.innerHTML = slots
        .map((item) => {
            const timeStr = formatCityTime(item.dt, tz);
            const icon = getWeatherEmoji(item.weather[0].main, item.weather[0].icon);
            const t = formatTemp(item.main.temp);
            return `
                <div class="hourly-item">
                    <span class="hourly-time">${timeStr}</span>
                    <span class="hourly-icon">${icon}</span>
                    <span class="hourly-temp">${t}°</span>
                </div>
            `;
        })
        .join("");

    renderHourlySparkline(slots);
}

function renderHourlySparkline(slots) {
    const svg = document.getElementById("hourlySparkline");
    if (!svg || slots.length < 2) return;

    const temps = slots.map((s) => formatTemp(s.main.temp));
    const minT = Math.min(...temps);
    const maxT = Math.max(...temps);
    const range = maxT - minT || 1;

    const points = temps.map((t, idx) => {
        const x = 50 + idx * 100;
        const y = 36 - ((t - minT) / range) * 26;
        return { x, y };
    });

    let pathD = `M ${points[0].x} ${points[0].y}`;
    for (let i = 0; i < points.length - 1; i++) {
        const p0 = points[i];
        const p1 = points[i + 1];
        const cx = (p0.x + p1.x) / 2;
        pathD += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
    }

    const areaD = `${pathD} L ${points[points.length - 1].x} 46 L ${points[0].x} 46 Z`;
    const dots = points
        .map((p) => `<circle cx="${p.x}" cy="${p.y.toFixed(1)}" r="3.2" fill="#ffffff" filter="drop-shadow(0 0 4px rgba(255,255,255,0.9))" />`)
        .join("");

    svg.innerHTML = `
        <defs>
            <linearGradient id="sparkLineGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stop-color="rgba(255,255,255,0.55)" />
                <stop offset="50%" stop-color="#ffffff" />
                <stop offset="100%" stop-color="rgba(186,230,253,0.8)" />
            </linearGradient>
            <linearGradient id="sparkAreaGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stop-color="rgba(255,255,255,0.22)" />
                <stop offset="100%" stop-color="rgba(255,255,255,0)" />
            </linearGradient>
        </defs>
        <path d="${areaD}" fill="url(#sparkAreaGrad)" />
        <path d="${pathD}" fill="none" stroke="url(#sparkLineGrad)" stroke-width="2.2" stroke-linecap="round" />
        ${dots}
    `;
}

function getWeatherEmoji(main, iconCode = "") {
    const isNight = iconCode.includes("n");
    if (main === "Thunderstorm") return "⛈️";
    if (main === "Drizzle" || main === "Rain") return "🌧️";
    if (main === "Snow") return "❄️";
    if (main === "Clouds") return isNight ? "☁️" : "⛅";
    if (main === "Clear") return isNight ? "🌙" : "☀️";
    return "🌫️";
}

// --- AIR QUALITY INDEX (AQI) ---
function calculatePM25AQI(pm) {
    const breakpoints = [
        [0, 12.0, 0, 50],
        [12.1, 35.4, 51, 100],
        [35.5, 55.4, 101, 150],
        [55.5, 150.4, 151, 200],
        [150.5, 250.4, 201, 300],
        [250.5, 500.4, 301, 500]
    ];
    for (const [cLow, cHigh, iLow, iHigh] of breakpoints) {
        if (pm <= cHigh) {
            return Math.round(((iHigh - iLow) / (cHigh - cLow)) * (pm - cLow) + iLow);
        }
    }
    return 500;
}

function updateAQIUI(aqiData) {
    const scale = aqiData.main.aqi; // 1 to 5
    const c = aqiData.components;
    const epaAqi = calculatePM25AQI(c.pm2_5 || 0);

    const statusMap = {
        1: { label: "Good", advice: "Clean & fresh air", color: "#bbf7d0", bg: "rgba(34, 197, 94, 0.25)", border: "rgba(74, 222, 128, 0.45)" },
        2: { label: "Fair", advice: "Acceptable air quality", color: "#fef08a", bg: "rgba(234, 179, 8, 0.25)", border: "rgba(250, 204, 21, 0.45)" },
        3: { label: "Moderate", advice: "Sensitive groups take care", color: "#fed7aa", bg: "rgba(249, 115, 22, 0.25)", border: "rgba(251, 146, 60, 0.45)" },
        4: { label: "Poor", advice: "Limit prolonged outdoor exertion", color: "#fecaca", bg: "rgba(239, 68, 68, 0.28)", border: "rgba(248, 113, 113, 0.5)" },
        5: { label: "Very Poor", advice: "Avoid outdoor physical activity", color: "#e9d5ff", bg: "rgba(147, 51, 234, 0.3)", border: "rgba(192, 132, 252, 0.5)" }
    };

    const info = statusMap[scale] || statusMap[1];
    const badge = document.getElementById("aqiBadge");
    badge.innerText = info.label;
    badge.style.color = info.color;
    badge.style.background = info.bg;
    badge.style.borderColor = info.border;

    document.getElementById("aqiValue").innerText = epaAqi;
    document.getElementById("aqiAdvice").innerText = info.advice;

    const pct = Math.min(Math.max((epaAqi / 300) * 100, 4), 97);
    document.getElementById("aqiMarker").style.left = `${pct}%`;

    document.getElementById("pm25").innerText = `${(c.pm2_5 || 0).toFixed(1)}`;
    document.getElementById("pm10").innerText = `${(c.pm10 || 0).toFixed(1)}`;
    document.getElementById("o3").innerText = `${(c.o3 || 0).toFixed(0)}`;
    document.getElementById("no2").innerText = `${(c.no2 || 0).toFixed(0)}`;
}

// --- SUN & MOON ASTRONOMY ---
function updateAstronomyUI(data) {
    const sunrise = data.sys.sunrise;
    const sunset = data.sys.sunset;
    const tz = data.timezone;

    document.getElementById("sunrise").innerText = formatCityTime(sunrise, tz);
    document.getElementById("sunset").innerText = formatCityTime(sunset, tz);

    // Sun Arc progress (0 at sunrise, 1 at sunset)
    const now = data.dt;
    let t = 0.5;
    if (now <= sunrise) t = 0;
    else if (now >= sunset) t = 1;
    else t = (now - sunrise) / (sunset - sunrise);

    // Semi-ellipse path: center (100, 90), rx=80, ry=75, angle PI -> 0
    const angle = Math.PI * (1 - t);
    const sunX = 100 + 80 * Math.cos(angle);
    const sunY = 90 - 75 * Math.sin(angle);

    const dot = document.getElementById("sunArcDot");
    dot.setAttribute("cx", sunX.toFixed(1));
    dot.setAttribute("cy", sunY.toFixed(1));
    dot.style.opacity = now >= sunrise && now <= sunset ? "1" : "0.35";

    updateMoonPhaseUI();
}

function updateMoonPhaseUI() {
    const synodicMonth = 29.53058867;
    const knownNewMoon = Date.UTC(2000, 0, 6, 18, 14, 0);
    const daysSince = (Date.now() - knownNewMoon) / 86400000;
    const phase = ((daysSince % synodicMonth) + synodicMonth) % synodicMonth;
    const ratio = phase / synodicMonth; // 0 = new, 0.5 = full
    const illumination = Math.round((1 - Math.cos(ratio * 2 * Math.PI)) * 50);

    let name = "Full Moon";
    if (ratio < 0.06 || ratio >= 0.94) name = "New Moon";
    else if (ratio < 0.22) name = "Waxing Crescent";
    else if (ratio < 0.28) name = "First Quarter";
    else if (ratio < 0.44) name = "Waxing Gibbous";
    else if (ratio < 0.56) name = "Full Moon";
    else if (ratio < 0.72) name = "Waning Gibbous";
    else if (ratio < 0.78) name = "Last Quarter";
    else name = "Waning Crescent";

    document.getElementById("moonPhaseName").innerText = name;
    document.getElementById("moonIllum").innerText = `${illumination}% illuminated`;

    // Position shadow overlay to visually reflect phase
    const shadow = document.getElementById("miniMoonShadow");
    const shift = ratio <= 0.5 ? -ratio * 200 : (1 - ratio) * 200;
    shadow.style.transform = `translateX(${shift.toFixed(0)}%)`;
}

// --- WEATHER MODE DETECTION ---
function detectWeatherMode(data) {
    const id = data.weather[0].id;
    const desc = (data.weather[0].description || "").toLowerCase();
    const isNight = data.weather[0].icon.includes("n");

    if (id >= 200 && id < 300) return "storm";

    if ((id >= 300 && id < 400) || (id >= 500 && id < 600)) {
        const rainVol = data.rain?.["1h"] || 0;
        const isHeavy = id >= 502 || desc.includes("heavy") || desc.includes("extreme") || rainVol >= 4;
        return isHeavy ? "rain-high" : "rain-low";
    }

    if (id >= 600 && id < 700) {
        const snowVol = data.snow?.["1h"] || 0;
        const isHeavy = id >= 602 || desc.includes("heavy") || desc.includes("blizzard") || snowVol >= 2;
        return isHeavy ? "snow-high" : "snow-low";
    }

    const nearSunrise = Math.abs(data.dt - data.sys.sunrise) <= 2700;
    const nearSunset = Math.abs(data.dt - data.sys.sunset) <= 2700;
    if (nearSunrise || nearSunset) return "golden";

    return isNight ? "moon" : "sun";
}

// --- ATMOSPHERE ENGINE ---
function setAtmosphereMode(mode, badgeLabel) {
    currentMode = mode;
    if (animationId) cancelAnimationFrame(animationId);
    if (lightningTimer) {
        clearTimeout(lightningTimer);
        lightningTimer = null;
    }

    particles = [];
    splashes = [];
    shootingStars = [];
    lightningBolts = [];

    const sunGroup = document.getElementById("sun-group");
    const moonGroup = document.getElementById("moon-group");
    const frost = document.getElementById("frostOverlay");
    const flash = document.getElementById("flash");
    const clouds = document.querySelectorAll(".cloud");

    sunGroup.classList.remove("visible");
    moonGroup.classList.remove("visible");
    frost.style.opacity = "0";
    flash.style.opacity = "0";
    clouds.forEach((c) => {
        c.style.opacity = "0";
        c.classList.remove("dark", "night-cloud");
    });

    document.body.className = "";

    const badge = document.getElementById("weatherBadge");
    if (badgeLabel) badge.innerText = badgeLabel;

    switch (mode) {
        case "sun":
            document.body.classList.add("theme-day");
            sunGroup.classList.add("visible");
            clouds.forEach((c, idx) => {
                if (idx < 2) c.style.opacity = "0.45";
            });
            createSunMotes("sun");
            break;

        case "golden":
            document.body.classList.add("theme-golden");
            sunGroup.classList.add("visible");
            clouds.forEach((c, idx) => {
                if (idx < 2) c.style.opacity = "0.52";
            });
            createSunMotes("golden");
            break;

        case "moon":
            document.body.classList.add("theme-night");
            moonGroup.classList.add("visible");
            clouds.forEach((c, idx) => {
                if (idx < 2) {
                    c.classList.add("night-cloud");
                    c.style.opacity = "0.4";
                }
            });
            createStars();
            break;

        case "rain-low":
            document.body.classList.add("theme-rain-low");
            clouds.forEach((c) => {
                c.classList.add("dark");
                c.style.opacity = "0.65";
            });
            createRain("low");
            break;

        case "rain-high":
            document.body.classList.add("theme-rain-high");
            clouds.forEach((c) => {
                c.classList.add("dark");
                c.style.opacity = "0.9";
            });
            createRain("high");
            break;

        case "snow-low":
            document.body.classList.add("theme-snow-low");
            clouds.forEach((c) => {
                c.style.opacity = "0.65";
            });
            createSnow("low");
            break;

        case "snow-high":
            document.body.classList.add("theme-snow-high");
            frost.style.opacity = "1";
            clouds.forEach((c) => {
                c.style.opacity = "0.88";
            });
            createSnow("high");
            break;

        case "storm":
            document.body.classList.add("theme-storm");
            clouds.forEach((c) => {
                c.classList.add("dark");
                c.style.opacity = "0.95";
            });
            createRain("high");
            scheduleLightning();
            break;
    }

    animateCanvas();
}

// --- PARTICLE GENERATORS ---
function createSunMotes(variant = "sun") {
    for (let i = 0; i < 45; i++) {
        particles.push({
            type: "mote",
            variant,
            x: Math.random() * canvas.width,
            y: Math.random() * canvas.height,
            r: 1 + Math.random() * 2.5,
            vx: (Math.random() - 0.5) * 0.35,
            vy: -0.15 - Math.random() * 0.35,
            alpha: 0.15 + Math.random() * 0.35
        });
    }
}

function createStars() {
    for (let i = 0; i < 180; i++) {
        particles.push({
            type: "star",
            x: Math.random() * canvas.width,
            y: Math.random() * canvas.height * 0.85,
            r: 0.5 + Math.random() * 1.6,
            twinkleSpeed: 0.001 + Math.random() * 0.003,
            phase: Math.random() * Math.PI * 2
        });
    }
}

function createRain(intensity) {
    const isHigh = intensity === "high";
    const count = isHigh ? 380 : 140;
    const windAngle = isHigh ? 3.2 : 1.1;

    for (let i = 0; i < count; i++) {
        const depth = Math.random(); // 0 = far, 1 = near
        const bucket = depth < 0.34 ? 0 : depth < 0.72 ? 1 : 2;
        particles.push({
            type: "rain",
            intensity,
            bucket,
            x: Math.random() * (canvas.width + 200) - 100,
            y: Math.random() * canvas.height,
            len: (isHigh ? 18 : 12) + depth * (isHigh ? 24 : 12),
            speed: (isHigh ? 15 : 9) + depth * (isHigh ? 14 : 6),
            vx: windAngle * (0.7 + depth * 0.6)
        });
    }
}

// Pre-rendered offscreen snow sprites (avoids expensive per-frame ctx.filter / multi-path draws)
const snowSprites = (() => {
    const bokeh = document.createElement("canvas");
    bokeh.width = 48;
    bokeh.height = 48;
    const bctx = bokeh.getContext("2d");
    const bg = bctx.createRadialGradient(24, 24, 2, 24, 24, 22);
    bg.addColorStop(0, "rgba(255, 255, 255, 0.9)");
    bg.addColorStop(0.45, "rgba(255, 255, 255, 0.45)");
    bg.addColorStop(1, "rgba(255, 255, 255, 0)");
    bctx.fillStyle = bg;
    bctx.fillRect(0, 0, 48, 48);

    const crystal = document.createElement("canvas");
    crystal.width = 48;
    crystal.height = 48;
    const cctx = crystal.getContext("2d");
    cctx.translate(24, 24);
    cctx.strokeStyle = "#ffffff";
    cctx.lineWidth = 2;
    cctx.lineCap = "round";
    for (let arm = 0; arm < 6; arm++) {
        cctx.rotate(Math.PI / 3);
        cctx.beginPath();
        cctx.moveTo(0, 0);
        cctx.lineTo(0, -18);
        cctx.moveTo(0, -10);
        cctx.lineTo(5, -14);
        cctx.moveTo(0, -10);
        cctx.lineTo(-5, -14);
        cctx.stroke();
    }

    return { bokeh, crystal };
})();

function createSnow(intensity) {
    const isHigh = intensity === "high";
    const count = isHigh ? 240 : 95;

    for (let i = 0; i < count; i++) {
        const depth = Math.random();
        const isForegroundBokeh = isHigh && depth > 0.85;
        const isCrystal = !isForegroundBokeh && depth > 0.48 && i % 2 === 0;
        particles.push({
            type: "snow",
            x: Math.random() * canvas.width,
            y: Math.random() * canvas.height,
            r: isForegroundBokeh ? 7 + Math.random() * 5 : (isHigh ? 1.8 : 1.5) + depth * 3.2,
            speed: (isHigh ? 1.8 : 0.7) + depth * (isHigh ? 3.2 : 1.3),
            wind: isHigh ? 1.2 + depth * 1.6 : 0.25,
            swayAmp: isHigh ? 1.1 : 0.65,
            swayFreq: 0.001 + Math.random() * 0.0015,
            phase: Math.random() * Math.PI * 2,
            rot: Math.random() * Math.PI,
            rotSpeed: (Math.random() - 0.5) * 0.025,
            crystal: isCrystal,
            alpha: isForegroundBokeh ? 0.45 : 0.45 + depth * 0.5,
            blur: isForegroundBokeh
        });
    }
}

function drawAurora(now) {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    const ribbons = [
        { yBase: canvas.height * 0.22, amp: 38, freq: 0.0032, speed: 0.00035, h: 170, c1: "rgba(52, 211, 153, 0.22)", c2: "rgba(34, 211, 238, 0.08)" },
        { yBase: canvas.height * 0.29, amp: 46, freq: 0.0024, speed: -0.00028, h: 190, c1: "rgba(34, 211, 238, 0.16)", c2: "rgba(167, 139, 250, 0.11)" }
    ];

    ribbons.forEach((rb, idx) => {
        const grad = ctx.createLinearGradient(0, rb.yBase - rb.h, 0, rb.yBase + 60);
        grad.addColorStop(0, "rgba(0, 0, 0, 0)");
        grad.addColorStop(0.55, rb.c1);
        grad.addColorStop(0.85, rb.c2);
        grad.addColorStop(1, "rgba(0, 0, 0, 0)");

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(0, rb.yBase + 60);

        for (let x = 0; x <= canvas.width + 40; x += 40) {
            const wave = Math.sin(x * rb.freq + now * rb.speed + idx * 2) * rb.amp
                + Math.cos(x * rb.freq * 0.5 - now * rb.speed * 1.4) * (rb.amp * 0.45);
            ctx.lineTo(x, rb.yBase - rb.h * 0.45 + wave);
        }

        ctx.lineTo(canvas.width + 40, rb.yBase + 70);
        ctx.closePath();
        ctx.fill();
    });
    ctx.restore();
}

// --- FORKED LIGHTNING ---
function scheduleLightning() {
    const delay = 2200 + Math.random() * 4500;
    lightningTimer = setTimeout(() => {
        if (currentMode !== "storm") return;
        spawnLightningBolt();
        scheduleLightning();
    }, delay);
}

function spawnLightningBolt() {
    const startX = canvas.width * (0.15 + Math.random() * 0.7);
    const segments = [];
    let x = startX;
    let y = 0;
    const steps = 14 + Math.floor(Math.random() * 8);
    const stepY = (canvas.height * 0.65) / steps;

    for (let i = 0; i < steps; i++) {
        const nextX = x + (Math.random() - 0.5) * 70;
        const nextY = y + stepY;
        segments.push({ x1: x, y1: y, x2: nextX, y2: nextY, width: 2.8 });

        if (Math.random() > 0.65 && i > 2) {
            let bx = nextX;
            let by = nextY;
            for (let b = 0; b < 4; b++) {
                const bnx = bx + (Math.random() - 0.4) * 55;
                const bny = by + stepY * 0.8;
                segments.push({ x1: bx, y1: by, x2: bnx, y2: bny, width: 1.2 });
                bx = bnx;
                by = bny;
            }
        }
        x = nextX;
        y = nextY;
    }

    lightningBolts.push({ segments, life: 1.0 });

    const flash = document.getElementById("flash");
    flash.style.opacity = "0.65";
    setTimeout(() => {
        flash.style.opacity = "0";
    }, 90);
}

// --- CANVAS ANIMATION LOOP ---
function animateCanvas() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const now = performance.now();

    if (currentMode === "moon") {
        drawAurora(now);
    }

    // Occasional shooting star in moon mode
    if (currentMode === "moon" && Math.random() > 0.994 && shootingStars.length < 2) {
        shootingStars.push({
            x: Math.random() * canvas.width * 0.7,
            y: Math.random() * canvas.height * 0.35,
            vx: 11 + Math.random() * 6,
            vy: 4 + Math.random() * 3,
            len: 90 + Math.random() * 60,
            life: 1.0
        });
    }

    const rainBuckets = [[], [], []];

    for (let i = 0; i < particles.length; i++) {
        const p = particles[i];

        if (p.type === "star") {
            const alpha = 0.25 + 0.75 * Math.abs(Math.sin(now * p.twinkleSpeed + p.phase));
            ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(2)})`;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
            ctx.fill();
        } else if (p.type === "mote") {
            ctx.fillStyle = p.variant === "golden"
                ? `rgba(255, 200, 140, ${p.alpha})`
                : `rgba(255, 240, 190, ${p.alpha})`;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
            ctx.fill();
            p.x += p.vx;
            p.y += p.vy;
            if (p.y < -10) {
                p.y = canvas.height + 10;
                p.x = Math.random() * canvas.width;
            }
        } else if (p.type === "rain") {
            rainBuckets[p.bucket].push(p);
            p.x += p.vx;
            p.y += p.speed;

            if (p.y > canvas.height - 6) {
                if (splashes.length < 45 && Math.random() > (p.intensity === "high" ? 0.62 : 0.86)) {
                    splashes.push({
                        x: p.x,
                        y: canvas.height - 4 - Math.random() * 6,
                        r: 1,
                        maxR: p.intensity === "high" ? 9 : 5,
                        alpha: p.intensity === "high" ? 0.5 : 0.3
                    });
                }
                p.y = -30;
                p.x = Math.random() * (canvas.width + 200) - 100;
            }
        } else if (p.type === "snow") {
            if (p.blur) {
                const size = p.r * 3.2;
                ctx.globalAlpha = p.alpha;
                ctx.drawImage(snowSprites.bokeh, p.x - size / 2, p.y - size / 2, size, size);
                ctx.globalAlpha = 1;
            } else if (p.crystal) {
                const size = p.r * 3.6;
                const cos = Math.cos(p.rot);
                const sin = Math.sin(p.rot);
                ctx.globalAlpha = p.alpha;
                ctx.setTransform(cos, sin, -sin, cos, p.x, p.y);
                ctx.drawImage(snowSprites.crystal, -size / 2, -size / 2, size, size);
                ctx.setTransform(1, 0, 0, 1, 0, 0);
                ctx.globalAlpha = 1;
                p.rot += p.rotSpeed;
            } else {
                ctx.fillStyle = `rgba(255, 255, 255, ${p.alpha})`;
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
                ctx.fill();
            }

            p.x += p.wind + Math.sin(now * p.swayFreq + p.phase) * p.swayAmp;
            p.y += p.speed;

            if (p.y > canvas.height + 12) {
                p.y = -12;
                p.x = Math.random() * canvas.width;
            }
            if (p.x > canvas.width + 15) p.x = -15;
            if (p.x < -15) p.x = canvas.width + 15;
        }
    }

    // Batched Rain Rendering (3 draw calls total instead of ~400)
    const rainStyles = [
        { alpha: 0.24, width: 0.8 },
        { alpha: 0.42, width: 1.2 },
        { alpha: 0.65, width: 1.7 }
    ];
    for (let b = 0; b < 3; b++) {
        const list = rainBuckets[b];
        if (!list.length) continue;
        ctx.strokeStyle = `rgba(205, 225, 255, ${rainStyles[b].alpha})`;
        ctx.lineWidth = rainStyles[b].width;
        ctx.beginPath();
        for (let j = 0; j < list.length; j++) {
            const p = list[j];
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x + p.vx * 1.4, p.y + p.len);
        }
        ctx.stroke();
    }

    // Rain Splashes
    for (let i = splashes.length - 1; i >= 0; i--) {
        const s = splashes[i];
        ctx.strokeStyle = `rgba(210, 230, 255, ${s.alpha})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(s.x, s.y, s.r, s.r * 0.35, 0, 0, Math.PI * 2);
        ctx.stroke();
        s.r += 0.55;
        s.alpha -= 0.03;
        if (s.alpha <= 0 || s.r >= s.maxR) splashes.splice(i, 1);
    }

    // Shooting Stars
    for (let i = shootingStars.length - 1; i >= 0; i--) {
        const st = shootingStars[i];
        const grad = ctx.createLinearGradient(st.x, st.y, st.x - st.len, st.y - st.len * 0.35);
        grad.addColorStop(0, `rgba(255, 255, 255, ${st.life})`);
        grad.addColorStop(1, "rgba(255, 255, 255, 0)");
        ctx.strokeStyle = grad;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(st.x, st.y);
        ctx.lineTo(st.x - st.len, st.y - st.len * 0.35);
        ctx.stroke();
        st.x += st.vx;
        st.y += st.vy;
        st.life -= 0.02;
        if (st.life <= 0) shootingStars.splice(i, 1);
    }

    // Forked Lightning Bolts (two-pass glow without expensive shadowBlur)
    for (let i = lightningBolts.length - 1; i >= 0; i--) {
        const bolt = lightningBolts[i];
        ctx.lineCap = "round";

        // Outer glow pass
        ctx.strokeStyle = `rgba(140, 200, 255, ${bolt.life * 0.28})`;
        for (let s = 0; s < bolt.segments.length; s++) {
            const seg = bolt.segments[s];
            ctx.lineWidth = seg.width * 4.2;
            ctx.beginPath();
            ctx.moveTo(seg.x1, seg.y1);
            ctx.lineTo(seg.x2, seg.y2);
            ctx.stroke();
        }

        // Crisp core pass
        ctx.strokeStyle = `rgba(235, 245, 255, ${bolt.life})`;
        for (let s = 0; s < bolt.segments.length; s++) {
            const seg = bolt.segments[s];
            ctx.lineWidth = seg.width;
            ctx.beginPath();
            ctx.moveTo(seg.x1, seg.y1);
            ctx.lineTo(seg.x2, seg.y2);
            ctx.stroke();
        }

        bolt.life -= 0.07;
        if (bolt.life <= 0) lightningBolts.splice(i, 1);
    }

    animationId = requestAnimationFrame(animateCanvas);
}

// --- EVENT LISTENERS ---
document.getElementById("searchBtn").addEventListener("click", () => searchCity());
document.getElementById("cityInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") searchCity();
});

document.getElementById("geoBtn").addEventListener("click", () => {
    if (!navigator.geolocation) return triggerError();
    navigator.geolocation.getCurrentPosition(
        (pos) => fetchByCoords(pos.coords.latitude, pos.coords.longitude),
        () => triggerError()
    );
});

document.getElementById("unitToggle").addEventListener("click", (e) => {
    currentUnit = currentUnit === "C" ? "F" : "C";
    e.currentTarget.innerText = `°${currentUnit}`;
    if (lastWeatherData) updateWeatherUI(lastWeatherData);
    if (lastForecastData) updateForecastUI(lastForecastData);
});

document.querySelectorAll(".sim-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
        document.querySelectorAll(".sim-pill").forEach((p) => p.classList.remove("active"));
        pill.classList.add("active");

        const mode = pill.dataset.mode;
        activeSimMode = mode;

        if (mode === "live") {
            if (lastWeatherData) {
                setAtmosphereMode(detectWeatherMode(lastWeatherData), "Live");
            }
        } else {
            setAtmosphereMode(mode, `Preview: ${pill.innerText}`);
        }
    });
});

// --- PROCEDURAL ASTROPHOTOGRAPHY-GRADE MOON ---
function renderRealisticMoon() {
    const moonCanvas = document.getElementById("moonCanvas");
    if (!moonCanvas) return;
    const mctx = moonCanvas.getContext("2d");
    const size = moonCanvas.width;
    const cx = size / 2;
    const cy = size / 2;
    const r = size * 0.485;

    // Fast deterministic 2D hash & value noise for fBM terrain
    const hash2 = (ix, iy) => {
        const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
        return n - Math.floor(n);
    };

    const noise2 = (x, y) => {
        const ix = Math.floor(x);
        const iy = Math.floor(y);
        const fx = x - ix;
        const fy = y - iy;
        const ux = fx * fx * (3 - 2 * fx);
        const uy = fy * fy * (3 - 2 * fy);
        const a = hash2(ix, iy);
        const b = hash2(ix + 1, iy);
        const c = hash2(ix, iy + 1);
        const d = hash2(ix + 1, iy + 1);
        return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
    };

    const fbm = (x, y, octaves = 5) => {
        let val = 0;
        let amp = 0.5;
        let freq = 1;
        for (let o = 0; o < octaves; o++) {
            val += amp * noise2(x * freq, y * freq);
            freq *= 2.05;
            amp *= 0.5;
        }
        return val;
    };

    // Real lunar Maria layout (normalized -1..1 sphere coords) matching reference photo
    const maria = [
        { x: -0.26, y: -0.24, rx: 0.34, ry: 0.28, w: 0.85 }, // Mare Imbrium
        { x: 0.14,  y: -0.22, rx: 0.22, ry: 0.20, w: 0.82 }, // Mare Serenitatis
        { x: 0.36,  y: -0.02, rx: 0.24, ry: 0.20, w: 0.88 }, // Mare Tranquillitatis
        { x: 0.44,  y: 0.22,  rx: 0.18, ry: 0.20, w: 0.78 }, // Mare Foecunditatis
        { x: 0.22,  y: 0.22,  rx: 0.14, ry: 0.14, w: 0.72 }, // Mare Nectaris
        { x: 0.62,  y: -0.24, rx: 0.12, ry: 0.14, w: 0.90 }, // Mare Crisium (isolated oval)
        { x: -0.50, y: 0.02,  rx: 0.28, ry: 0.44, w: 0.78 }, // Oceanus Procellarum
        { x: -0.18, y: 0.24,  rx: 0.20, ry: 0.16, w: 0.68 }, // Mare Nubium
        { x: -0.34, y: 0.32,  rx: 0.15, ry: 0.13, w: 0.65 }, // Mare Humorum
        { x: 0.04,  y: -0.62, rx: 0.34, ry: 0.10, w: 0.58 }  // Mare Frigoris
    ];

    const img = mctx.createImageData(size, size);
    const data = img.data;

    // Light direction from right / slightly front-bottom-right (matches photo's crisp right limb & cool left shadow)
    const lx = 0.42;
    const ly = 0.16;
    const lz = 0.89;

    for (let py = 0; py < size; py++) {
        for (let px = 0; px < size; px++) {
            const nx = (px - cx) / r;
            const ny = (py - cy) / r;
            const d2 = nx * nx + ny * ny;
            const idx = (py * size + px) * 4;

            if (d2 > 1) {
                data[idx + 3] = 0;
                continue;
            }

            const nz = Math.sqrt(1 - d2);

            // Domain-warped coordinates for organic geological coastlines
            const warpX = fbm(nx * 3.5 + 4.1, ny * 3.5 + 1.7, 3) - 0.5;
            const warpY = fbm(nx * 3.5 + 9.2, ny * 3.5 + 6.3, 3) - 0.5;
            const wx = nx + warpX * 0.22;
            const wy = ny + warpY * 0.22;

            // Compute Maria darkness mask
            let mariaMask = 0;
            for (let m = 0; m < maria.length; m++) {
                const mr = maria[m];
                const dx = (wx - mr.x) / mr.rx;
                const dy = (wy - mr.y) / mr.ry;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist < 1.25) {
                    const falloff = Math.max(0, 1 - dist / 1.15);
                    mariaMask = Math.max(mariaMask, Math.pow(falloff, 1.55) * mr.w);
                }
            }

            // Multi-scale regolith & highland mottling
            const macroNoise = fbm(nx * 4.2 + 12.0, ny * 4.2 + 7.0, 4);
            const microNoise = fbm(nx * 18.0 + 3.0, ny * 18.0 + 19.0, 4);
            const fineGrain = hash2(px, py) * 0.045;

            // Base albedo: bright highlands (~0.84) vs dark basaltic maria (~0.38)
            let albedo = 0.82 - mariaMask * 0.43;
            albedo += (macroNoise - 0.5) * 0.18 + (microNoise - 0.5) * 0.14 + fineGrain;

            // 3D spherical Lambertian + subtle Lommel-Seeliger lunar scattering
            const ndotl = Math.max(0.08, nx * lx + ny * ly + nz * lz);
            const limb = Math.pow(nz, 0.28);
            const shade = (0.34 + 0.66 * ndotl) * (0.62 + 0.38 * limb);

            let lum = Math.min(1, Math.max(0, albedo * shade));

            // Subtle cool slate-blue tint on the shadowed left limb, pearlescent silver-white on sunlit right
            const shadowTint = Math.max(0, 1 - ndotl * 1.15);
            const cr = Math.round(Math.min(255, lum * (244 - shadowTint * 24)));
            const cg = Math.round(Math.min(255, lum * (246 - shadowTint * 16)));
            const cb = Math.round(Math.min(255, lum * (252 + shadowTint * 6)));

            // Anti-aliased outer edge
            const edgeAlpha = d2 > 0.985 ? Math.max(0, (1 - d2) / 0.015) : 1;

            data[idx] = cr;
            data[idx + 1] = cg;
            data[idx + 2] = cb;
            data[idx + 3] = Math.round(edgeAlpha * 255);
        }
    }

    mctx.putImageData(img, 0, 0);

    // Clip vector overlays (craters + ejecta rays) cleanly inside the lunar sphere
    mctx.save();
    mctx.beginPath();
    mctx.arc(cx, cy, r - 0.5, 0, Math.PI * 2);
    mctx.clip();

    // Deterministic PRNG for craters & rays
    let seed = 7331;
    const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
    };

    // Helper for dramatic ray crater systems (Tycho & Copernicus)
    const drawRayCrater = (nx, ny, hubR, rayCount, maxLen, intensity) => {
        const rx = cx + nx * r;
        const ry = cy + ny * r;

        for (let i = 0; i < rayCount; i++) {
            const ang = (i / rayCount) * Math.PI * 2 + (rand() - 0.5) * 0.22;
            const len = r * (0.22 + rand() * maxLen);
            const spread = (rand() - 0.5) * 0.06;
            const ex = rx + Math.cos(ang + spread) * len;
            const ey = ry + Math.sin(ang + spread) * len;

            const rg = mctx.createLinearGradient(rx, ry, ex, ey);
            rg.addColorStop(0, `rgba(255, 255, 255, ${intensity * 0.55})`);
            rg.addColorStop(0.35, `rgba(245, 248, 255, ${intensity * 0.25})`);
            rg.addColorStop(1, "rgba(245, 248, 255, 0)");

            mctx.strokeStyle = rg;
            mctx.lineWidth = 0.8 + rand() * 2.4;
            mctx.beginPath();
            mctx.moveTo(rx, ry);
            mctx.lineTo(ex, ey);
            mctx.stroke();
        }

        // Bright ejecta blanket halo
        const halo = mctx.createRadialGradient(rx, ry, hubR * 0.4, rx, ry, hubR * 3.8);
        halo.addColorStop(0, `rgba(255, 255, 255, ${intensity * 0.72})`);
        halo.addColorStop(0.5, `rgba(240, 244, 252, ${intensity * 0.28})`);
        halo.addColorStop(1, "rgba(240, 244, 252, 0)");
        mctx.fillStyle = halo;
        mctx.beginPath();
        mctx.arc(rx, ry, hubR * 3.8, 0, Math.PI * 2);
        mctx.fill();

        // Crisp crater rim
        mctx.fillStyle = "rgba(180, 188, 200, 0.5)";
        mctx.beginPath();
        mctx.arc(rx, ry, hubR, 0, Math.PI * 2);
        mctx.fill();
        mctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
        mctx.lineWidth = 1.4;
        mctx.stroke();
    };

    // Tycho (lower-left-center, long sweeping rays)
    drawRayCrater(-0.14, 0.58, 5.2, 34, 1.15, 0.85);
    // Copernicus (upper-left-center, dense starburst rays)
    drawRayCrater(-0.24, -0.14, 4.6, 26, 0.52, 0.75);
    // Kepler & Aristarchus (western bright spots)
    drawRayCrater(-0.56, -0.08, 3.2, 16, 0.34, 0.65);
    drawRayCrater(-0.62, -0.32, 2.8, 12, 0.25, 0.60);

    // Dark-floored Plato crater near top
    const platoX = cx - 0.12 * r;
    const platoY = cy - 0.66 * r;
    mctx.fillStyle = "rgba(55, 62, 76, 0.75)";
    mctx.beginPath();
    mctx.arc(platoX, platoY, 5.5, 0, Math.PI * 2);
    mctx.fill();
    mctx.strokeStyle = "rgba(235, 240, 248, 0.45)";
    mctx.lineWidth = 1;
    mctx.stroke();

    // 140 crisp micro-craters concentrated in the highlands
    for (let i = 0; i < 140; i++) {
        const ang = rand() * Math.PI * 2;
        const dist = Math.sqrt(rand()) * r * 0.94;
        const px = cx + Math.cos(ang) * dist;
        const py = cy + Math.sin(ang) * dist;
        const cr = 1.4 + Math.pow(rand(), 2.8) * 9.5;

        mctx.fillStyle = "rgba(35, 42, 56, 0.22)";
        mctx.beginPath();
        mctx.arc(px + cr * 0.12, py + cr * 0.08, cr, 0, Math.PI * 2);
        mctx.fill();

        mctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
        mctx.lineWidth = Math.max(0.6, cr * 0.15);
        mctx.beginPath();
        mctx.arc(px, py, cr * 0.92, -0.8, Math.PI * 0.55);
        mctx.stroke();
    }

    mctx.restore();
}

// Initialize with Reykjavik (or user can search / click location)
renderRealisticMoon();
searchCity("Reykjavik");
