const socket = io();

const idleScreen = document.getElementById("idle-screen");
const alkitabScreen = document.getElementById("alkitab-screen");
const canvasScreen = document.getElementById("canvas-screen");
const btnTheme = document.getElementById("btn-theme");
const blackoutOverlay = document.getElementById("blackout-overlay");
const laserPointer = document.getElementById("laser-pointer");

// Bible Overlay Canvas
const bibleCanvas = document.getElementById("projector-bible-canvas");
const bibleCtx = bibleCanvas ? bibleCanvas.getContext("2d") : null;

function resizeBibleCanvas() {
	if (!bibleCanvas) return;
	const container = bibleCanvas.parentElement;
	if (container) {
		bibleCanvas.width = container.clientWidth;
		bibleCanvas.height = container.clientHeight;
	}
}

// Logika Tema Gelap / Terang Proyektor
let isDarkTheme = true;
btnTheme.addEventListener("click", () => {
	isDarkTheme = !isDarkTheme;

	const bgColor = isDarkTheme ? "#000000" : "#ffffff";
	const textColor = isDarkTheme ? "#ffffff" : "#000000";

	document.body.style.backgroundColor = bgColor;
	document.body.style.color = textColor;

	document.getElementById("app").style.backgroundColor = bgColor;
	document.getElementById("app").style.color = textColor;

	const bibleHeader = document.getElementById("projector-bible-header");
	if (bibleHeader) {
		bibleHeader.style.backgroundColor = isDarkTheme ? "#222" : "#ecf0f1";
		bibleHeader.style.color = isDarkTheme ? "#ffd700" : "#2c3e50";
		bibleHeader.style.borderBottom = isDarkTheme ? "2px solid #444" : "2px solid #bdc3c7";
	}
});

// LOGIKA BLACKOUT LAYAR (KHUSUS KHOTBAH)
socket.on("blackout-state", (isBlackout) => {
	if (blackoutOverlay) {
		if (isBlackout) {
			blackoutOverlay.classList.remove("hidden");
		} else {
			blackoutOverlay.classList.add("hidden");
		}
	}
});

// LOGIKA LASER POINTER
socket.on("laser-point", (data) => {
	if (!laserPointer) return;
	laserPointer.classList.remove("hidden");
	const x = data.x * window.innerWidth;
	const y = data.y * window.innerHeight;
	laserPointer.style.left = `${x}px`;
	laserPointer.style.top = `${y}px`;
});
socket.on("laser-end", () => {
	if (laserPointer) {
		laserPointer.classList.add("hidden");
	}
});

// LOGIKA QR CODE
const qrModal = document.getElementById("qr-modal");
document.getElementById("btn-show-qr").addEventListener("click", () => qrModal.classList.remove("hidden"));
document.getElementById("btn-close-qr").addEventListener("click", () => qrModal.classList.add("hidden"));

socket.on("server-info", (url) => {
	const box = document.getElementById("qrcode-box");
	box.innerHTML = "";
	new QRCode(box, {
		text: url,
		width: 300,
		height: 300,
		colorDark: "#000000",
		colorLight: "#ffffff",
	});
	document.getElementById("qr-url-text").innerText = url;
});

// Fabric.js Whiteboard Proyektor
const canvas = new fabric.Canvas("projector-canvas", {
	width: window.innerWidth,
	height: window.innerHeight,
	selection: false,
	interactive: false,
	renderOnAddRemove: false,
});

window.addEventListener("resize", () => {
	canvas.setWidth(window.innerWidth);
	canvas.setHeight(window.innerHeight);
	resizeBibleCanvas();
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
		resizeBibleCanvas();
		if (state.data) {
			document.getElementById("projector-bible-header").innerText = state.data.title;
			document.getElementById("projector-verses-container").innerHTML = state.data.versesHtml;
		}
	} else if (state.mode === "canvas") {
		canvasScreen.classList.remove("hidden");
		canvas.setWidth(window.innerWidth);
		canvas.setHeight(window.innerHeight);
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

// BIBLE OVERLAY ANNOTATION
socket.on("bible-overlay-sync", (data) => {
	if (!bibleCanvas || !bibleCtx) return;
	resizeBibleCanvas();
	const img = new Image();
	img.onload = () => {
		bibleCtx.clearRect(0, 0, bibleCanvas.width, bibleCanvas.height);
		bibleCtx.drawImage(img, 0, 0, bibleCanvas.width, bibleCanvas.height);
	};
	img.src = data.image;
});

socket.on("bible-overlay-clear", () => {
	if (bibleCtx && bibleCanvas) {
		bibleCtx.clearRect(0, 0, bibleCanvas.width, bibleCanvas.height);
	}
});

// SINKRONISASI KANVAS WHITEBOARD
socket.on("canvas-sync", (data) => {
	// Dukungan Tema Papan Tulis (Hitam vs Putih)
	if (data.bgTheme === "whiteboard") {
		canvasScreen.style.backgroundColor = "#ffffff";
		canvas.backgroundColor = "#ffffff";
	} else {
		canvasScreen.style.backgroundColor = "#121212";
		canvas.backgroundColor = "#121212";
	}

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

// Inisialisasi awal
resizeBibleCanvas();
