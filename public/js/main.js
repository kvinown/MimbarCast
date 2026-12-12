const socket = io();

const idleScreen = document.getElementById("idle-screen");
const alkitabScreen = document.getElementById("alkitab-screen");
const canvasScreen = document.getElementById("canvas-screen");
const projectorControls = document.getElementById("projector-controls");
const btnProjFontMinus = document.getElementById("btn-proj-font-minus");
const btnProjFontPlus = document.getElementById("btn-proj-font-plus");
const projFontLabel = document.getElementById("proj-font-label");
const btnTheme = document.getElementById("btn-theme");
const blackoutOverlay = document.getElementById("blackout-overlay");
const laserPointer = document.getElementById("laser-pointer");
const displayConnStatus = document.getElementById("display-conn-status");
const displayConnText = document.getElementById("display-conn-text");

// Virtual Stage Alkitab 1:1
const bibleStage = document.getElementById("projector-bible-stage");
const bibleHeader = document.getElementById("projector-bible-header");
const stageBody = document.getElementById("projector-stage-body");
const versesContainer = document.getElementById("projector-verses-container");
const bibleCanvas = document.getElementById("projector-bible-canvas");
const bibleCtx = bibleCanvas ? bibleCanvas.getContext("2d") : null;

const PROJECTOR_FONT_MIN = 28;
const PROJECTOR_FONT_MAX = 76;
const PROJECTOR_FONT_STEP = 4;
const STAGE_LOGICAL_WIDTH = 1280;

let projectorFontSize = 44;
let isDarkTheme = true;
let isFocusMode = false;
let currentAlkitabData = null;
let currentHighlightedVerse = null;
let bibleOverlayStrokes = [];
let liveBibleStroke = null;
let legacyOverlayImg = null;
let currentLogicalHeight = 720;
let metricsEmitTimer = null;

// ==========================================
// 1. INDIKATOR STATUS KONEKSI DISPLAY
// ==========================================
function setDisplayConnectionStatus(status) {
	if (!displayConnStatus || !displayConnText) return;
	displayConnStatus.classList.remove("conn-connecting", "conn-disconnected");

	if (status === "connected") {
		displayConnStatus.classList.add("hidden");
	} else if (status === "reconnecting") {
		displayConnStatus.classList.remove("hidden");
		displayConnStatus.classList.add("conn-connecting");
		displayConnText.textContent = "Menyambung ulang ke server...";
	} else {
		displayConnStatus.classList.remove("hidden");
		displayConnStatus.classList.add("conn-disconnected");
		displayConnText.textContent = "Koneksi ke server terputus";
	}
}

socket.on("connect", () => {
	setDisplayConnectionStatus("connected");
	updateBibleStageScale(true);
});
socket.on("disconnect", () => setDisplayConnectionStatus("disconnected"));
socket.on("connect_error", () => setDisplayConnectionStatus("disconnected"));
if (socket.io) {
	socket.io.on("reconnect_attempt", () => setDisplayConnectionStatus("reconnecting"));
	socket.io.on("reconnect", () => setDisplayConnectionStatus("connected"));
}

// ==========================================
// 2. AUTO-HIDE KONTROL PROYEKTOR (4 DETIK)
// ==========================================
const qrModal = document.getElementById("qr-modal");
let controlsHideTimer = null;

function scheduleHideProjectorControls() {
	if (controlsHideTimer) clearTimeout(controlsHideTimer);
	if (!qrModal.classList.contains("hidden")) return;
	controlsHideTimer = setTimeout(() => {
		if (projectorControls && qrModal.classList.contains("hidden")) {
			projectorControls.classList.add("controls-hidden");
		}
	}, 4000);
}

function showProjectorControls() {
	if (projectorControls) {
		projectorControls.classList.remove("controls-hidden");
	}
	scheduleHideProjectorControls();
}

["mousemove", "mousedown", "touchstart"].forEach((ev) => {
	window.addEventListener(ev, showProjectorControls, { passive: true });
});
showProjectorControls();

// ==========================================
// 3. KONTROL FONT PROYEKTOR & TEMA
// ==========================================
function applyProjectorFontSize(size) {
	const num = Math.round(Number(size));
	projectorFontSize = Number.isFinite(num) ? Math.max(PROJECTOR_FONT_MIN, Math.min(PROJECTOR_FONT_MAX, num)) : 44;
	if (bibleStage) {
		bibleStage.style.setProperty("--proj-font-size", `${projectorFontSize}px`);
	}
	if (projFontLabel) {
		projFontLabel.textContent = `${projectorFontSize}px`;
	}
	if (isFocusMode && currentHighlightedVerse !== null) {
		renderAlkitabDisplay();
	}
	requestAnimationFrame(redrawBibleOverlay);
}

if (btnProjFontMinus) {
	btnProjFontMinus.addEventListener("click", () => {
		showProjectorControls();
		const next = Math.max(PROJECTOR_FONT_MIN, projectorFontSize - PROJECTOR_FONT_STEP);
		applyProjectorFontSize(next);
		socket.emit("projector-font-update", next);
	});
}

if (btnProjFontPlus) {
	btnProjFontPlus.addEventListener("click", () => {
		showProjectorControls();
		const next = Math.min(PROJECTOR_FONT_MAX, projectorFontSize + PROJECTOR_FONT_STEP);
		applyProjectorFontSize(next);
		socket.emit("projector-font-update", next);
	});
}

socket.on("projector-font-sync", (size) => {
	applyProjectorFontSize(size);
});

function applyProjectorTheme(theme) {
	isDarkTheme = theme !== "light";
	const bgColor = isDarkTheme ? "#000000" : "#ffffff";
	const textColor = isDarkTheme ? "#ffffff" : "#000000";

	document.body.style.backgroundColor = bgColor;
	document.body.style.color = textColor;

	const appEl = document.getElementById("app");
	if (appEl) {
		appEl.style.backgroundColor = bgColor;
		appEl.style.color = textColor;
	}
	if (bibleStage) {
		bibleStage.classList.toggle("stage-light", !isDarkTheme);
	}
}

btnTheme.addEventListener("click", () => {
	showProjectorControls();
	const nextTheme = isDarkTheme ? "light" : "dark";
	applyProjectorTheme(nextTheme);
	socket.emit("projector-theme-update", nextTheme);
});

socket.on("projector-theme-sync", (theme) => {
	applyProjectorTheme(theme);
});

// ==========================================
// 4. VIRTUAL STAGE 1:1 & VEKTOR OVERLAY ALKITAB
// ==========================================
function hexToRgba(hex, alpha) {
	let c = String(hex || "#f1c40f").replace("#", "");
	if (c.length === 3) c = c.split("").map((x) => x + x).join("");
	const num = parseInt(c, 16);
	if (Number.isNaN(num)) return `rgba(241, 196, 15, ${alpha})`;
	return `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${alpha})`;
}

function resizeBibleCanvas() {
	if (!bibleCanvas || !stageBody) return;
	const headerH = bibleHeader ? bibleHeader.offsetHeight : 90;
	const bodyH = stageBody.clientHeight > 0 ? stageBody.clientHeight : Math.max(300, currentLogicalHeight - headerH);
	if (bibleCanvas.width !== STAGE_LOGICAL_WIDTH || bibleCanvas.height !== bodyH) {
		bibleCanvas.width = STAGE_LOGICAL_WIDTH;
		bibleCanvas.height = bodyH;
	}
}

function updateBibleStageScale(emitImmediately = false) {
	const vw = window.innerWidth || 1280;
	const vh = window.innerHeight || 720;
	const ratio = vw > 0 ? vh / vw : 720 / 1280;
	currentLogicalHeight = Math.max(540, Math.min(1200, Math.round(STAGE_LOGICAL_WIDTH * ratio)));
	const scale = vw / STAGE_LOGICAL_WIDTH;

	if (bibleStage) {
		bibleStage.style.width = `${STAGE_LOGICAL_WIDTH}px`;
		bibleStage.style.height = `${currentLogicalHeight}px`;
		bibleStage.style.transform = `scale(${scale})`;
		bibleStage.style.transformOrigin = "top left";
	}

	resizeBibleCanvas();
	redrawBibleOverlay();

	const payload = { width: STAGE_LOGICAL_WIDTH, height: currentLogicalHeight };
	if (emitImmediately) {
		if (metricsEmitTimer) {
			clearTimeout(metricsEmitTimer);
			metricsEmitTimer = null;
		}
		socket.emit("display-metrics", payload);
	} else {
		if (metricsEmitTimer) clearTimeout(metricsEmitTimer);
		metricsEmitTimer = setTimeout(() => {
			metricsEmitTimer = null;
			socket.emit("display-metrics", payload);
		}, 200);
	}
}

function drawSingleBibleStroke(ctx, stroke) {
	if (!stroke || !Array.isArray(stroke.points) || stroke.points.length === 0) return;
	ctx.save();
	ctx.beginPath();
	ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
	if (stroke.points.length === 1) {
		ctx.lineTo(stroke.points[0].x + 0.1, stroke.points[0].y + 0.1);
	} else {
		for (let i = 1; i < stroke.points.length; i++) {
			ctx.lineTo(stroke.points[i].x, stroke.points[i].y);
		}
	}

	if (stroke.tool === "stabilo") {
		ctx.strokeStyle = hexToRgba(stroke.color, 0.35);
		ctx.lineWidth = stroke.width || 28;
		ctx.lineCap = "square";
		ctx.lineJoin = "round";
	} else {
		ctx.strokeStyle = stroke.color || "#f1c40f";
		ctx.lineWidth = stroke.width || 6;
		ctx.lineCap = "round";
		ctx.lineJoin = "round";
	}
	ctx.stroke();
	ctx.restore();
}

function redrawBibleOverlay() {
	if (!bibleCanvas || !bibleCtx) return;
	resizeBibleCanvas();
	bibleCtx.clearRect(0, 0, bibleCanvas.width, bibleCanvas.height);

	if (legacyOverlayImg && bibleOverlayStrokes.length === 0 && !liveBibleStroke) {
		bibleCtx.drawImage(legacyOverlayImg, 0, 0, bibleCanvas.width, bibleCanvas.height);
	}

	const scrollOffset = versesContainer ? versesContainer.scrollTop : 0;
	bibleCtx.save();
	bibleCtx.translate(0, -scrollOffset);
	for (const stroke of bibleOverlayStrokes) {
		drawSingleBibleStroke(bibleCtx, stroke);
	}
	if (liveBibleStroke) {
		drawSingleBibleStroke(bibleCtx, liveBibleStroke);
	}
	bibleCtx.restore();
}

if (versesContainer) {
	versesContainer.addEventListener("scroll", redrawBibleOverlay);
}

// ==========================================
// 5. BLACKOUT & LASER POINTER
// ==========================================
socket.on("blackout-state", (isBlackout) => {
	if (blackoutOverlay) {
		blackoutOverlay.classList.toggle("hidden", !isBlackout);
	}
});

socket.on("laser-point", (data) => {
	if (!laserPointer || !data) return;
	laserPointer.classList.remove("hidden");

	const canvasEl = canvas && canvas.lowerCanvasEl ? canvas.lowerCanvasEl : null;
	const rect = canvasEl ? canvasEl.getBoundingClientRect() : null;

	let x;
	let y;
	if (lastCanvasSyncMeta && lastCanvasSyncMeta.width > 0 && lastCanvasSyncMeta.height > 0 && !canvasScreen.classList.contains("hidden")) {
		const containerW = rect && rect.width > 0 ? rect.width : window.innerWidth;
		const containerH = rect && rect.height > 0 ? rect.height : window.innerHeight;
		const originLeft = rect && rect.width > 0 ? rect.left : 0;
		const originTop = rect && rect.height > 0 ? rect.top : 0;

		const baseScale = Math.min(containerW / lastCanvasSyncMeta.width, containerH / lastCanvasSyncMeta.height);
		const renderedW = lastCanvasSyncMeta.width * baseScale;
		const renderedH = lastCanvasSyncMeta.height * baseScale;
		const offsetX = originLeft + (containerW - renderedW) / 2;
		const offsetY = originTop + (containerH - renderedH) / 2;

		x = offsetX + data.x * renderedW;
		y = offsetY + data.y * renderedH;
	} else if (rect && rect.width > 0 && rect.height > 0) {
		x = rect.left + data.x * rect.width;
		y = rect.top + data.y * rect.height;
	} else {
		x = data.x * window.innerWidth;
		y = data.y * window.innerHeight;
	}

	laserPointer.style.left = `${x}px`;
	laserPointer.style.top = `${y}px`;
});

socket.on("laser-end", () => {
	if (laserPointer) {
		laserPointer.classList.add("hidden");
	}
});

// ==========================================
// 6. QR CODE MODAL
// ==========================================
document.getElementById("btn-show-qr").addEventListener("click", () => {
	qrModal.classList.remove("hidden");
	if (controlsHideTimer) clearTimeout(controlsHideTimer);
});
document.getElementById("btn-close-qr").addEventListener("click", () => {
	qrModal.classList.add("hidden");
	showProjectorControls();
});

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

// ==========================================
// 7. WHITEBOARD PROYEKTOR & ALKITAB RENDERING
// ==========================================
const canvas = new fabric.Canvas("projector-canvas", {
	width: window.innerWidth,
	height: window.innerHeight,
	selection: false,
	interactive: false,
	renderOnAddRemove: false,
});

let isLoadingCanvas = false;
let pendingCanvasData = null;
let lastCanvasSyncMeta = null;

function applyProjectorViewport(meta) {
	if (!meta || !meta.width || !meta.height) return;
	const scaleX = window.innerWidth / meta.width;
	const scaleY = window.innerHeight / meta.height;
	const baseScale = Math.min(scaleX, scaleY);
	const remoteZoom = typeof meta.zoom === "number" ? meta.zoom : 1;
	const remoteVpt = Array.isArray(meta.vpt) ? meta.vpt : [1, 0, 0, 1, 0, 0];

	canvas.setZoom(baseScale * remoteZoom);
	const offsetX = (window.innerWidth - meta.width * baseScale) / 2;
	const offsetY = (window.innerHeight - meta.height * baseScale) / 2;
	const vpt = canvas.viewportTransform;
	vpt[4] = offsetX + (remoteVpt[4] || 0) * baseScale;
	vpt[5] = offsetY + (remoteVpt[5] || 0) * baseScale;
}

window.addEventListener("resize", () => {
	canvas.setWidth(window.innerWidth);
	canvas.setHeight(window.innerHeight);
	if (lastCanvasSyncMeta) {
		applyProjectorViewport(lastCanvasSyncMeta);
		canvas.renderAll();
	}
	updateBibleStageScale(false);
});

function extractVersesFromData(data) {
	if (!data) return [];
	if (Array.isArray(data.verses)) return data.verses;

	if (typeof data.versesHtml === "string") {
		const parsedDoc = new DOMParser().parseFromString(data.versesHtml, "text/html");
		const extracted = [];
		parsedDoc.querySelectorAll(".proj-verse-row").forEach((oldRow) => {
			const numEl = oldRow.querySelector(".proj-verse-num");
			const textEl = oldRow.querySelector(".proj-verse-text");
			const verseNumStr = numEl ? numEl.textContent.trim() : (oldRow.id || "").replace("proj-verse-", "");
			const verseNum = Number(verseNumStr) || verseNumStr;
			let verseText = "";
			if (textEl) {
				const clone = textEl.cloneNode(true);
				const cloneNum = clone.querySelector(".proj-verse-num");
				if (cloneNum) cloneNum.remove();
				verseText = clone.textContent.trim();
			} else {
				verseText = oldRow.textContent.trim();
			}
			if (verseNumStr) {
				extracted.push({ nomor: verseNum, firman: verseText });
			}
		});
		return extracted;
	}
	return [];
}

function createVerseRowElement(verseNum, verseText) {
	const row = document.createElement("div");
	row.className = "proj-verse-row";
	row.id = `proj-verse-${verseNum}`;

	const textDiv = document.createElement("div");
	textDiv.className = "proj-verse-text";

	const numSpan = document.createElement("span");
	numSpan.className = "proj-verse-num";
	numSpan.textContent = String(verseNum);

	textDiv.appendChild(numSpan);
	textDiv.appendChild(document.createTextNode(` ${verseText}`));
	row.appendChild(textDiv);
	return row;
}

function renderProjectorVerses(container, data) {
	if (!container) return;
	container.textContent = "";
	const verses = extractVersesFromData(data);
	const fragment = document.createDocumentFragment();
	verses.forEach((ayat) => {
		if (!ayat) return;
		fragment.appendChild(createVerseRowElement(ayat.nomor, ayat.firman || ""));
	});
	container.appendChild(fragment);
}

function renderAlkitabDisplay() {
	if (!versesContainer || !currentAlkitabData) return;

	if (bibleHeader) {
		bibleHeader.textContent = currentAlkitabData.title || "";
	}

	const verses = extractVersesFromData(currentAlkitabData);
	if (isFocusMode && currentHighlightedVerse !== null) {
		const targetVerse = verses.find((v) => Number(v.nomor) === Number(currentHighlightedVerse));
		if (targetVerse) {
			versesContainer.classList.add("focus-mode-active");
			versesContainer.textContent = "";

			const card = document.createElement("div");
			card.className = "proj-focus-card";

			const ref = document.createElement("div");
			ref.className = "proj-focus-ref";
			ref.textContent = `${currentAlkitabData.title}:${targetVerse.nomor}`;

			const body = document.createElement("div");
			body.className = "proj-focus-text";
			body.textContent = targetVerse.firman || "";

			card.appendChild(ref);
			card.appendChild(body);
			versesContainer.appendChild(card);
			versesContainer.scrollTop = 0;
			requestAnimationFrame(redrawBibleOverlay);
			return;
		}
	}

	versesContainer.classList.remove("focus-mode-active");
	renderProjectorVerses(versesContainer, currentAlkitabData);

	if (currentHighlightedVerse !== null) {
		const target = document.getElementById(`proj-verse-${currentHighlightedVerse}`);
		if (target) {
			target.classList.add("highlighted");
			target.scrollIntoView({ behavior: "smooth", block: "center" });
		}
	}
	requestAnimationFrame(redrawBibleOverlay);
}

socket.on("sync-state", (state) => {
	idleScreen.classList.add("hidden");
	alkitabScreen.classList.add("hidden");
	canvasScreen.classList.add("hidden");

	if (state.mode === "idle") {
		idleScreen.classList.remove("hidden");
	} else if (state.mode === "alkitab") {
		alkitabScreen.classList.remove("hidden");
		updateBibleStageScale(false);
		if (state.data) {
			currentAlkitabData = state.data;
			renderAlkitabDisplay();
		}
	} else if (state.mode === "canvas") {
		canvasScreen.classList.remove("hidden");
		canvas.setWidth(window.innerWidth);
		canvas.setHeight(window.innerHeight);
		if (lastCanvasSyncMeta) {
			applyProjectorViewport(lastCanvasSyncMeta);
			canvas.renderAll();
		}
	}
});

socket.on("alkitab-focus-sync", (active) => {
	isFocusMode = !!active;
	renderAlkitabDisplay();
});

socket.on("alkitab-scroll", (percent) => {
	if (!versesContainer || isFocusMode) return;
	const scrollAmount = (versesContainer.scrollHeight - versesContainer.clientHeight) * Number(percent || 0);
	versesContainer.scrollTo({ top: scrollAmount, behavior: "smooth" });
});

socket.on("alkitab-mirror-scroll", (data) => {
	if (!versesContainer || !data || isFocusMode) return;
	if (typeof data.scrollTop === "number" && Number.isFinite(data.scrollTop)) {
		versesContainer.scrollTop = data.scrollTop;
	} else if (typeof data.percent === "number" && Number.isFinite(data.percent)) {
		const scrollMax = versesContainer.scrollHeight - versesContainer.clientHeight;
		if (scrollMax > 0) versesContainer.scrollTop = scrollMax * data.percent;
	}
	redrawBibleOverlay();
});

socket.on("alkitab-highlight", (verseNum) => {
	currentHighlightedVerse = typeof verseNum === "number" ? verseNum : null;
	if (isFocusMode) {
		renderAlkitabDisplay();
		return;
	}

	document.querySelectorAll(".proj-verse-row").forEach((el) => el.classList.remove("highlighted"));
	if (currentHighlightedVerse !== null) {
		const target = document.getElementById(`proj-verse-${currentHighlightedVerse}`);
		if (target) {
			target.classList.add("highlighted");
			target.scrollIntoView({ behavior: "smooth", block: "center" });
		}
	}
	requestAnimationFrame(redrawBibleOverlay);
});

// ==========================================
// 8. VEKTOR OVERLAY ALKITAB (LIVE + PERSIST)
// ==========================================
socket.on("bible-strokes-sync", (strokes) => {
	bibleOverlayStrokes = Array.isArray(strokes) ? strokes : [];
	liveBibleStroke = null;
	redrawBibleOverlay();
});

socket.on("bible-stroke-live", (stroke) => {
	liveBibleStroke = stroke || null;
	redrawBibleOverlay();
});

socket.on("bible-stroke-add", (stroke) => {
	liveBibleStroke = null;
	if (stroke && !bibleOverlayStrokes.some((s) => s.id === stroke.id)) {
		bibleOverlayStrokes.push(stroke);
	}
	redrawBibleOverlay();
});

// Fallback kompatibilitas payload PNG lama
socket.on("bible-overlay-sync", (data) => {
	if (!data || !data.image) return;
	const img = new Image();
	img.onload = () => {
		legacyOverlayImg = img;
		redrawBibleOverlay();
	};
	img.src = data.image;
});

socket.on("bible-overlay-clear", () => {
	bibleOverlayStrokes = [];
	liveBibleStroke = null;
	legacyOverlayImg = null;
	redrawBibleOverlay();
});

// ==========================================
// 9. SINKRONISASI KANVAS WHITEBOARD (LATEST-WINS QUEUE)
// ==========================================
function applyCanvasSync(data) {
	if (!data || typeof data !== "object") return;
	if (isLoadingCanvas) {
		pendingCanvasData = data;
		return;
	}

	isLoadingCanvas = true;
	lastCanvasSyncMeta = {
		width: data.width,
		height: data.height,
		zoom: data.zoom,
		vpt: data.vpt,
		bgTheme: data.bgTheme,
	};

	if (data.bgTheme === "whiteboard") {
		canvasScreen.style.backgroundColor = "#ffffff";
		canvas.backgroundColor = "#ffffff";
	} else {
		canvasScreen.style.backgroundColor = "#121212";
		canvas.backgroundColor = "#121212";
	}

	canvas.loadFromJSON(data.json, () => {
		applyProjectorViewport(lastCanvasSyncMeta);
		canvas.renderAll();
		isLoadingCanvas = false;

		if (pendingCanvasData) {
			const nextData = pendingCanvasData;
			pendingCanvasData = null;
			applyCanvasSync(nextData);
		}
	});
}

socket.on("canvas-sync", applyCanvasSync);

socket.on("canvas-clear", () => {
	pendingCanvasData = null;
	const currentBg = canvas.backgroundColor || "#121212";
	canvas.clear();
	canvas.backgroundColor = currentBg;
	canvas.renderAll();
});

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
applyProjectorFontSize(projectorFontSize);
updateBibleStageScale(false);
