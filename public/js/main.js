const socket = io();

const idleScreen = document.getElementById("idle-screen");
const alkitabScreen = document.getElementById("alkitab-screen");
const canvasScreen = document.getElementById("canvas-screen");
const btnTheme = document.getElementById("btn-theme");

// Logika Tema Gelap / Terang
let isDarkTheme = true;
btnTheme.addEventListener("click", () => {
	isDarkTheme = !isDarkTheme;
	
    // Tentukan warna berdasarkan tema
	const bgColor = isDarkTheme ? "#000000" : "#ffffff";
	const textColor = isDarkTheme ? "#ffffff" : "#000000";
    
    // 1. Ubah warna Body
	document.body.style.backgroundColor = bgColor;
	document.body.style.color = textColor;
    
    // 2. Ubah warna Container Utama (#app) yang menutupi body
    document.getElementById("app").style.backgroundColor = bgColor;
    document.getElementById("app").style.color = textColor;

    // 3. Ubah warna Header Alkitab agar serasi dengan tema terang
    const bibleHeader = document.getElementById("projector-bible-header");
    if (bibleHeader) {
        bibleHeader.style.backgroundColor = isDarkTheme ? "#222" : "#ecf0f1";
        bibleHeader.style.color = isDarkTheme ? "#ffd700" : "#2c3e50";
        bibleHeader.style.borderBottom = isDarkTheme ? "2px solid #444" : "2px solid #bdc3c7";
    }
});

// LOGIKA QR CODE
const qrModal = document.getElementById("qr-modal");
document.getElementById("btn-show-qr").addEventListener("click", () => qrModal.classList.remove("hidden"));
document.getElementById("btn-close-qr").addEventListener("click", () => qrModal.classList.add("hidden"));

socket.on("server-info", (url) => {
	document.getElementById("qrcode-box").innerHTML = ""; // Bersihkan jika ada
	new QRCode(document.getElementById("qrcode-box"), {
		text: url,
		width: 300,
		height: 300,
		colorDark: "#000000",
		colorLight: "#ffffff",
	});
	document.getElementById("qr-url-text").innerText = url;
});

const canvas = new fabric.Canvas("projector-canvas", {
	width: window.innerWidth,
	height: window.innerHeight,
	selection: false,
	interactive: false,
});

window.addEventListener("resize", () => {
	canvas.setWidth(window.innerWidth);
	canvas.setHeight(window.innerHeight);
});

// Menerima State Layar
socket.on("sync-state", (state) => {
	idleScreen.classList.add("hidden");
	alkitabScreen.classList.add("hidden");
	canvasScreen.classList.add("hidden");

	if (state.mode === "idle") {
		idleScreen.classList.remove("hidden");
	} else if (state.mode === "alkitab") {
		alkitabScreen.classList.remove("hidden");
		if (state.data) {
			document.getElementById("projector-bible-header").innerText = state.data.title;
			document.getElementById("projector-verses-container").innerHTML = state.data.versesHtml;
		}
	} else if (state.mode === "canvas") {
		canvasScreen.classList.remove("hidden");
	}
});

// Auto-Live Scroll & Highlight
socket.on("alkitab-scroll", (percent) => {
	const container = document.getElementById("projector-verses-container");
	const scrollAmount = (container.scrollHeight - container.clientHeight) * percent;
	container.scrollTo({ top: scrollAmount, behavior: "smooth" });
});

socket.on("alkitab-highlight", (verseNum) => {
	document.querySelectorAll(".proj-verse-row").forEach((el) => el.classList.remove("highlighted"));
	if (verseNum) {
		const target = document.getElementById(`proj-verse-${verseNum}`);
		if (target) {
			target.classList.add("highlighted");
			target.scrollIntoView({ behavior: "smooth", block: "center" });
		}
	}
});

// SINKRONISASI KANVAS
socket.on("canvas-sync", (data) => {
	canvas.loadFromJSON(data.json, () => {
		const scaleX = window.innerWidth / data.width;
		const scaleY = window.innerHeight / data.height;
		const baseScale = Math.min(scaleX, scaleY);
		canvas.setZoom(baseScale * data.zoom);
		const offsetX = (window.innerWidth - data.width * baseScale) / 2;
		const offsetY = (window.innerHeight - data.height * baseScale) / 2;
		const vpt = canvas.viewportTransform;
		vpt[4] = offsetX + data.vpt[4] * baseScale;
		vpt[5] = offsetY + data.vpt[5] * baseScale;
		canvas.renderAll();
	});
});
socket.on("canvas-clear", () => canvas.clear());

let liveCtx = canvas.contextTop;
let isLiveDrawing = false;
socket.on("live-draw", (data) => {
	const scale = canvas.getZoom();
	const vpt = canvas.viewportTransform;
	const x = data.x * scale + vpt[4];
	const y = data.y * scale + vpt[5];

	if (data.isStart) {
		liveCtx.beginPath();
		liveCtx.moveTo(x, y);
		isLiveDrawing = true;
	} else if (isLiveDrawing) {
		liveCtx.lineTo(x, y);
		liveCtx.strokeStyle = data.color;
		liveCtx.lineWidth = data.width * scale;
		liveCtx.lineCap = "round";
		liveCtx.lineJoin = "round";
		liveCtx.stroke();
	}
});
socket.on("live-draw-end", () => {
	isLiveDrawing = false;
	canvas.clearContext(liveCtx);
});
