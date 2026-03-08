const apiKey = "d1a289fcb1320926f0eae50e456d1890";
const canvas = document.getElementById("weatherCanvas");
const ctx = canvas.getContext("2d");
let particles = [];
let animationId;

function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();

async function searchCity() {
    const input = document.getElementById("cityInput");
    const city = input.value;
    if (!city) return;

    try {
        const res = await fetch(`https://api.openweathermap.org/data/2.5/weather?q=${city}&appid=${apiKey}&units=metric`);
        const data = await res.json();
        if (data.cod === 200) updateUI(data);
        else triggerError();
    } catch (err) { triggerError(); }
}

function triggerError() {
    const card = document.querySelector('.container');
    card.style.animation = "shake 0.4s ease";
    setTimeout(() => card.style.animation = "", 400);
}

function updateUI(data) {
    document.getElementById("city").innerText = data.name;
    document.getElementById("condition").innerText = data.weather[0].main;
    document.getElementById("humidity").innerText = data.main.humidity + "%";
    document.getElementById("wind").innerText = Math.round(data.wind.speed * 3.6) + " km/h";

    animateTemp(Math.round(data.main.temp));
    handleAtmosphere(data);
}

function animateTemp(target) {
    let current = 0;
    const el = document.getElementById("temp");
    const interval = setInterval(() => {
        if (current === target) clearInterval(interval);
        else {
            current < target ? current++ : current--;
            el.innerText = current + "°C";
        }
    }, 30);
}

function handleAtmosphere(data) {
    const cond = data.weather[0].main;
    const isNight = data.weather[0].icon.includes('n');
    
    cancelAnimationFrame(animationId);
    particles = [];
    
    // UI Reset
    document.getElementById("sun").style.opacity = "0";
    document.getElementById("moon").style.opacity = "0";
    document.querySelectorAll('.cloud').forEach(c => c.style.opacity = "0");

    // Weather Logic Switch
    if (cond.includes("Rain") || cond.includes("Drizzle") || cond === "Thunderstorm") {
        document.body.style.background = "var(--storm)";
        createParticles('rain');
        if(cond === "Thunderstorm") startLightning();
    } 
    else if (cond.includes("Snow")) {
        // Cold blue background for snow
        document.body.style.background = "linear-gradient(180deg, #83a4d4 0%, #b6fbff 100%)";
        createParticles('snow');
    }
    else if (isNight) {
        document.body.style.background = "var(--night)";
        document.getElementById("moon").style.opacity = "1";
        createStars();
    } 
    else {
        document.body.style.background = "var(--day)";
        document.getElementById("sun").style.opacity = "1";
    }

    // High Visibility Clouds
    if(cond.includes("Cloud") || cond.includes("Snow") || cond.includes("Rain")) {
        document.querySelectorAll('.cloud').forEach(c => {
            c.style.opacity = "0.9";
            // Make clouds whiter during snow
            if(cond.includes("Snow")) c.style.background = "rgba(255,255,255,1)";
        });
    }

    animate();
}

function createStars() {
    for(let i=0; i<150; i++) {
        particles.push({ 
            x: Math.random()*canvas.width, 
            y: Math.random()*canvas.height, 
            size: Math.random()*1.5, 
            type: 'star' 
        });
    }
}

function createParticles(type) {
    const count = type === 'snow' ? 150 : 300;
    for(let i=0; i<count; i++) {
        particles.push({
            x: Math.random() * canvas.width,
            y: Math.random() * canvas.height,
            speed: type === 'snow' ? (1 + Math.random() * 2) : (10 + Math.random() * 10),
            len: type === 'snow' ? (2 + Math.random() * 3) : 20, // Size for snow, length for rain
            drift: Math.random() * 2 - 1, // Horizontal sway for snow
            type: type
        });
    }
}

function animate() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    particles.forEach(p => {
        ctx.beginPath();
        
        if (p.type === 'star') {
            ctx.fillStyle = `rgba(255,255,255,${Math.abs(Math.sin(Date.now()*0.001 + p.x))})`;
            ctx.arc(p.x, p.y, p.size, 0, Math.PI*2);
            ctx.fill();
        } 
        else if (p.type === 'snow') {
            ctx.fillStyle = "rgba(255, 255, 255, 0.8)";
            // Add swaying movement
            p.x += Math.sin(Date.now() * 0.001 + p.x) * 0.5; 
            ctx.arc(p.x, p.y, p.len, 0, Math.PI * 2);
            ctx.fill();
            p.y += p.speed;
        } 
        else if (p.type === 'rain') {
            ctx.strokeStyle = "rgba(255,255,255,0.4)";
            ctx.lineWidth = 1;
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x, p.y + p.len);
            ctx.stroke();
            p.y += p.speed;
        }

        // Recycle particles
        if (p.y > canvas.height) {
            p.y = -20;
            p.x = Math.random() * canvas.width;
        }
    });
    animationId = requestAnimationFrame(animate);
}

function startLightning() {
    if(Math.random() > 0.96) {
        const f = document.getElementById("flash");
        f.style.opacity = "0.7";
        setTimeout(() => f.style.opacity = "0", 100);
    }
    setTimeout(startLightning, 2000);
}

document.getElementById("cityInput").addEventListener("keydown", (e) => { if(e.key === "Enter") searchCity(); });

// Try searching a cold city to see the effect!
searchCity("Reykjavik");