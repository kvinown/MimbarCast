const socket = io();

const idleScreen = document.getElementById("idle-screen");
const alkitabScreen = document.getElementById("alkitab-screen");
const canvasScreen = document.getElementById("canvas-screen");
const materialScreen = document.getElementById("material-screen");
const projectorControls = document.getElementById("projector-controls");

if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions) {
	window.pdfjsLib.GlobalWorkerOptions.workerSrc = "/vendor/pdfjs/pdf.worker.min.js";
}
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
const materialsModal = document.getElementById("materials-modal");
let controlsHideTimer = null;

function isAnyDisplayModalOpen() {
	const qrOpen = qrModal && !qrModal.classList.contains("hidden");
	const matOpen = materialsModal && !materialsModal.classList.contains("hidden");
	return Boolean(qrOpen || matOpen);
}

function scheduleHideProjectorControls() {
	if (controlsHideTimer) clearTimeout(controlsHideTimer);
	if (isAnyDisplayModalOpen()) return;
	controlsHideTimer = setTimeout(() => {
		if (projectorControls && !isAnyDisplayModalOpen()) {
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
		bibleStage.style.setProperty("--stage-font-size", `${projectorFontSize}px`);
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

socket.on("material-laser", (data) => {
	if (!laserPointer || !data || !materialScreen || materialScreen.classList.contains("hidden")) return;
	const targetEl = getActiveMaterialLaserElement();
	const rect = targetEl ? targetEl.getBoundingClientRect() : null;
	if (!rect || rect.width <= 0 || rect.height <= 0) return;

	const x = rect.left + Math.max(0, Math.min(1, Number(data.x) || 0)) * rect.width;
	const y = rect.top + Math.max(0, Math.min(1, Number(data.y) || 0)) * rect.height;
	laserPointer.classList.remove("hidden");
	laserPointer.style.left = `${x}px`;
	laserPointer.style.top = `${y}px`;
});

socket.on("material-laser-end", () => {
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
	if (materialScreen && !materialScreen.classList.contains("hidden")) {
		scheduleProjMaterialResize();
	}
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
	if (!state || typeof state !== "object") return;
	idleScreen.classList.add("hidden");
	alkitabScreen.classList.add("hidden");
	canvasScreen.classList.add("hidden");
	if (materialScreen) materialScreen.classList.add("hidden");
	if (laserPointer) laserPointer.classList.add("hidden");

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
	} else if (state.mode === "material") {
		if (materialScreen) materialScreen.classList.remove("hidden");
		if (state.data && state.data.materialId) {
			projMaterialState.materialId = state.data.materialId;
		}
		renderProjectedMaterial();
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

// ==========================================
// 10. PRESENTASI MATERI KHOTBAH (PROYEKTOR)
// ==========================================
const projMaterialFit = document.getElementById("proj-material-fit");
const projMaterialScroll = document.getElementById("proj-material-scroll");
const projMaterialLoading = document.getElementById("proj-material-loading");
const projPdfCanvas = document.getElementById("proj-pdf-canvas");
const projMaterialImg = document.getElementById("proj-material-img");
const projPptxCard = document.getElementById("proj-pptx-card");
const projDocxView = document.getElementById("proj-docx-view");
const projExcelView = document.getElementById("proj-excel-view");
const projExcelSheetBadge = document.getElementById("proj-excel-sheet-badge");

let projMaterialState = {
	materialId: null,
	page: 1,
	sheetIndex: 0,
	scrollPercent: 0,
	scrollLeftPercent: 0,
	fontScale: 100,
};
let projLoadedContentId = null;
let projLoadedContent = null;
let projMaterialReqSeq = 0;

let projPdfDoc = null;
let projPdfUrl = null;
let projPdfRenderTask = null;
let projPdfPageSeq = 0;
let projResizeTimer = null;

function hideAllMaterialSubViews() {
	if (projMaterialFit) projMaterialFit.classList.add("hidden");
	if (projMaterialScroll) projMaterialScroll.classList.add("hidden");
	if (projPdfCanvas) projPdfCanvas.classList.add("hidden");
	if (projMaterialImg) projMaterialImg.classList.add("hidden");
	if (projPptxCard) projPptxCard.classList.add("hidden");
	if (projDocxView) projDocxView.classList.add("hidden");
	if (projExcelView) projExcelView.classList.add("hidden");
	if (projExcelSheetBadge) projExcelSheetBadge.classList.add("hidden");
}

function getActiveMaterialLaserElement() {
	if (!projLoadedContent) return materialScreen;
	if (projLoadedContent.kind === "pdf" || (projLoadedContent.kind === "pptx" && projLoadedContent.renderMode === "pdf")) {
		return projPdfCanvas && !projPdfCanvas.classList.contains("hidden") ? projPdfCanvas : projMaterialFit;
	}
	if (projLoadedContent.kind === "image") {
		return projMaterialImg && !projMaterialImg.classList.contains("hidden") ? projMaterialImg : projMaterialFit;
	}
	if (projLoadedContent.kind === "pptx") {
		return projPptxCard && !projPptxCard.classList.contains("hidden") ? projPptxCard : projMaterialFit;
	}
	if (projLoadedContent.kind === "docx") {
		return projDocxView && !projDocxView.classList.contains("hidden") ? projDocxView : projMaterialScroll;
	}
	if (projLoadedContent.kind === "xlsx") {
		return projMaterialScroll;
	}
	return materialScreen;
}

function scheduleProjMaterialResize() {
	if (projResizeTimer) clearTimeout(projResizeTimer);
	projResizeTimer = setTimeout(() => {
		projResizeTimer = null;
		if (!projLoadedContent) return;
		if (projLoadedContent.kind === "pdf" || (projLoadedContent.kind === "pptx" && projLoadedContent.renderMode === "pdf")) {
			renderProjPdfPage(projMaterialState.page);
		}
	}, 150);
}

async function ensureProjPdfDocument(url) {
	if (!window.pdfjsLib) {
		throw new Error("Library PDF lokal belum termuat.");
	}
	if (projPdfDoc && projPdfUrl === url) return projPdfDoc;

	if (projPdfRenderTask) {
		try {
			projPdfRenderTask.cancel();
		} catch (_) {}
		projPdfRenderTask = null;
	}
	if (projPdfDoc) {
		try {
			await projPdfDoc.destroy();
		} catch (_) {}
		projPdfDoc = null;
		projPdfUrl = null;
	}

	const loadingTask = window.pdfjsLib.getDocument(url);
	const doc = await loadingTask.promise;
	projPdfDoc = doc;
	projPdfUrl = url;
	return doc;
}

async function renderProjPdfPage(requestedPage) {
	if (!projPdfDoc || !projPdfCanvas || !projMaterialFit) return;
	const seq = ++projPdfPageSeq;

	if (projPdfRenderTask) {
		try {
			projPdfRenderTask.cancel();
		} catch (_) {}
		projPdfRenderTask = null;
	}

	const pageNum = Math.max(1, Math.min(projPdfDoc.numPages || 1, Number(requestedPage) || 1));
	const page = await projPdfDoc.getPage(pageNum);
	if (seq !== projPdfPageSeq) return;

	const availW = Math.max(240, (projMaterialFit.clientWidth || window.innerWidth) - 24);
	const availH = Math.max(200, (projMaterialFit.clientHeight || window.innerHeight) - 24);
	const unscaled = page.getViewport({ scale: 1 });
	const fitScale = Math.min(availW / unscaled.width, availH / unscaled.height);
	const viewport = page.getViewport({ scale: fitScale });

	const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
	projPdfCanvas.width = Math.max(1, Math.floor(viewport.width * dpr));
	projPdfCanvas.height = Math.max(1, Math.floor(viewport.height * dpr));
	projPdfCanvas.style.width = `${Math.floor(viewport.width)}px`;
	projPdfCanvas.style.height = `${Math.floor(viewport.height)}px`;

	const ctx = projPdfCanvas.getContext("2d");
	ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

	const task = page.render({ canvasContext: ctx, viewport });
	projPdfRenderTask = task;
	try {
		await task.promise;
	} catch (err) {
		if (err && err.name === "RenderingCancelledException") return;
		throw err;
	} finally {
		if (projPdfRenderTask === task) projPdfRenderTask = null;
	}
}

function renderProjPptxSlide(content, requestedPage) {
	if (!projMaterialFit || !projPptxCard) return;
	const slidesList = Array.isArray(content.slides) ? content.slides : [];
	if (slidesList.length === 0) {
		projPptxCard.textContent = "Slide kosong.";
		projMaterialFit.classList.remove("hidden");
		projPptxCard.classList.remove("hidden");
		return;
	}

	const idx = Math.max(0, Math.min(slidesList.length - 1, (Number(requestedPage) || 1) - 1));
	const slide = slidesList[idx];

	projPptxCard.textContent = "";
	projPptxCard.style.fontSize = `${Math.round((projMaterialState.fontScale || 100) * 0.24)}px`;

	const badge = document.createElement("div");
	badge.className = "proj-pptx-badge";
	badge.textContent = `Slide ${idx + 1} / ${slidesList.length}`;
	projPptxCard.appendChild(badge);

	if (slide.title) {
		const h = document.createElement("h2");
		h.className = "proj-pptx-title";
		h.textContent = slide.title;
		projPptxCard.appendChild(h);
	}

	const bodyWrap = document.createElement("div");
	bodyWrap.className = "proj-pptx-body";

	if (Array.isArray(slide.bullets) && slide.bullets.length > 0) {
		const ul = document.createElement("ul");
		ul.className = "proj-pptx-bullets";
		slide.bullets.forEach((line) => {
			const li = document.createElement("li");
			li.textContent = line;
			ul.appendChild(li);
		});
		bodyWrap.appendChild(ul);
	}

	if (Array.isArray(slide.images) && slide.images.length > 0) {
		const imgGrid = document.createElement("div");
		imgGrid.className = "proj-pptx-images";
		slide.images.forEach((src) => {
			const im = document.createElement("img");
			im.src = src;
			im.alt = slide.title || "Gambar slide";
			imgGrid.appendChild(im);
		});
		bodyWrap.appendChild(imgGrid);
	}

	projPptxCard.appendChild(bodyWrap);
	projMaterialFit.classList.remove("hidden");
	projPptxCard.classList.remove("hidden");
}

function renderProjExcelSheet(content, state) {
	if (!projMaterialScroll || !projExcelView || !projExcelSheetBadge) return;
	const sheets = Array.isArray(content.sheets) ? content.sheets : [];
	if (sheets.length === 0) {
		projExcelSheetBadge.textContent = "Workbook kosong";
		projExcelView.textContent = "";
		projMaterialScroll.classList.remove("hidden");
		projExcelSheetBadge.classList.remove("hidden");
		projExcelView.classList.remove("hidden");
		return;
	}

	const sheetIdx = Math.max(0, Math.min(sheets.length - 1, Number(state.sheetIndex) || 0));
	const sheet = sheets[sheetIdx];

	projExcelSheetBadge.textContent =
		`📊 ${content.name} — Sheet: ${sheet.name} (${sheetIdx + 1}/${sheets.length})` +
		(sheet.truncatedRows || sheet.truncatedCols ? " • Sebagian baris/kolom dipotong demi performa" : "");

	projExcelView.textContent = "";
	projExcelView.style.fontSize = `${Math.round(18 * ((state.fontScale || 100) / 100))}px`;

	const table = document.createElement("table");
	table.className = "proj-excel-table";
	const tbody = document.createElement("tbody");

	(sheet.rows || []).forEach((row, rIdx) => {
		const tr = document.createElement("tr");
		if (rIdx === 0) tr.className = "proj-excel-head-row";
		row.forEach((cellVal) => {
			const cell = document.createElement(rIdx === 0 ? "th" : "td");
			cell.textContent = cellVal;
			tr.appendChild(cell);
		});
		tbody.appendChild(tr);
	});

	table.appendChild(tbody);
	projExcelView.appendChild(table);

	projMaterialScroll.classList.remove("hidden");
	projExcelSheetBadge.classList.remove("hidden");
	projExcelView.classList.remove("hidden");

	requestAnimationFrame(() => {
		const maxTop = projMaterialScroll.scrollHeight - projMaterialScroll.clientHeight;
		const maxLeft = projMaterialScroll.scrollWidth - projMaterialScroll.clientWidth;
		if (maxTop > 0) projMaterialScroll.scrollTop = maxTop * (state.scrollPercent || 0);
		if (maxLeft > 0) projMaterialScroll.scrollLeft = maxLeft * (state.scrollLeftPercent || 0);
	});
}

function renderProjDocx(content, state, skipContentReset = false) {
	if (!projMaterialScroll || !projDocxView) return;
	if (!skipContentReset) {
		projDocxView.innerHTML = content.html || "<p>Dokumen kosong.</p>";
	}
	projDocxView.style.fontSize = `${Math.round(24 * ((state.fontScale || 100) / 100))}px`;
	projMaterialScroll.classList.remove("hidden");
	projDocxView.classList.remove("hidden");

	requestAnimationFrame(() => {
		const maxTop = projMaterialScroll.scrollHeight - projMaterialScroll.clientHeight;
		if (maxTop > 0) projMaterialScroll.scrollTop = maxTop * (state.scrollPercent || 0);
	});
}

async function applyMaterialContentAndState() {
	if (!projLoadedContent) return;
	const c = projLoadedContent;
	hideAllMaterialSubViews();

	if (c.kind === "pdf" || (c.kind === "pptx" && c.renderMode === "pdf")) {
		const pdfUrl = c.kind === "pdf" ? c.rawUrl : c.pdfUrl;
		projMaterialFit.classList.remove("hidden");
		projPdfCanvas.classList.remove("hidden");
		try {
			await ensureProjPdfDocument(pdfUrl);
			await renderProjPdfPage(projMaterialState.page);
		} catch (err) {
			if (projMaterialLoading) {
				projMaterialLoading.textContent = `❌ Gagal merender PDF: ${err.message}`;
				projMaterialLoading.classList.remove("hidden");
			}
		}
		return;
	}

	if (c.kind === "image") {
		projMaterialFit.classList.remove("hidden");
		if (projMaterialImg.getAttribute("data-src-url") !== c.rawUrl) {
			projMaterialImg.setAttribute("data-src-url", c.rawUrl);
			projMaterialImg.src = c.rawUrl;
		}
		projMaterialImg.classList.remove("hidden");
		return;
	}

	if (c.kind === "pptx") {
		renderProjPptxSlide(c, projMaterialState.page);
		return;
	}

	if (c.kind === "docx") {
		renderProjDocx(c, projMaterialState, false);
		return;
	}

	if (c.kind === "xlsx") {
		renderProjExcelSheet(c, projMaterialState);
	}
}

async function renderProjectedMaterial() {
	if (!materialScreen || materialScreen.classList.contains("hidden")) return;
	const targetId = projMaterialState.materialId;
	if (!targetId) {
		hideAllMaterialSubViews();
		return;
	}

	if (projLoadedContentId === targetId && projLoadedContent) {
		await applyMaterialContentAndState();
		return;
	}

	const seq = ++projMaterialReqSeq;
	hideAllMaterialSubViews();
	if (projMaterialLoading) {
		projMaterialLoading.textContent = "Memuat materi...";
		projMaterialLoading.classList.remove("hidden");
	}

	try {
		const res = await fetch(`/api/materials/${encodeURIComponent(targetId)}/content`);
		const data = await res.json();
		if (seq !== projMaterialReqSeq) return;
		if (!res.ok || !data || data.error) {
			throw new Error((data && (data.detail || data.error)) || "Gagal memuat isi materi.");
		}
		projLoadedContentId = targetId;
		projLoadedContent = data;
		if (projMaterialLoading) projMaterialLoading.classList.add("hidden");
		await applyMaterialContentAndState();
	} catch (error) {
		if (seq !== projMaterialReqSeq) return;
		if (projMaterialLoading) {
			projMaterialLoading.textContent = `❌ ${error.message || "Gagal memuat materi."}`;
			projMaterialLoading.classList.remove("hidden");
		}
	}
}

socket.on("material-state-sync", (state) => {
	if (!state || typeof state !== "object") return;
	const prevId = projMaterialState.materialId;
	const prevSheet = projMaterialState.sheetIndex;
	const prevFont = projMaterialState.fontScale;
	const prevPage = projMaterialState.page;

	projMaterialState = {
		materialId: state.materialId || null,
		page: Number(state.page) || 1,
		sheetIndex: Number(state.sheetIndex) || 0,
		scrollPercent: Number(state.scrollPercent) || 0,
		scrollLeftPercent: Number(state.scrollLeftPercent) || 0,
		fontScale: Number(state.fontScale) || 100,
	};

	if (!projMaterialState.materialId) {
		projLoadedContentId = null;
		projLoadedContent = null;
		return;
	}

	if (!materialScreen || materialScreen.classList.contains("hidden")) return;

	if (prevId !== projMaterialState.materialId || projLoadedContentId !== projMaterialState.materialId) {
		renderProjectedMaterial();
		return;
	}

	const c = projLoadedContent;
	if (!c) return;

	if (c.kind === "pdf" || (c.kind === "pptx" && c.renderMode === "pdf")) {
		if (prevPage !== projMaterialState.page) {
			renderProjPdfPage(projMaterialState.page);
		}
	} else if (c.kind === "pptx") {
		if (prevPage !== projMaterialState.page || prevFont !== projMaterialState.fontScale) {
			renderProjPptxSlide(c, projMaterialState.page);
		}
	} else if (c.kind === "docx") {
		renderProjDocx(c, projMaterialState, true);
	} else if (c.kind === "xlsx") {
		if (prevSheet !== projMaterialState.sheetIndex || prevFont !== projMaterialState.fontScale) {
			renderProjExcelSheet(c, projMaterialState);
		} else if (projMaterialScroll) {
			const maxTop = projMaterialScroll.scrollHeight - projMaterialScroll.clientHeight;
			const maxLeft = projMaterialScroll.scrollWidth - projMaterialScroll.clientWidth;
			if (maxTop > 0) projMaterialScroll.scrollTop = maxTop * projMaterialState.scrollPercent;
			if (maxLeft > 0) projMaterialScroll.scrollLeft = maxLeft * projMaterialState.scrollLeftPercent;
		}
	}
});

// ==========================================
// 11. MODAL UPLOAD & KELOLA MATERI DI LAPTOP PROYEKTOR
// ==========================================
const btnShowMaterials = document.getElementById("btn-show-materials");
const btnCloseMaterials = document.getElementById("btn-close-materials");
const btnDisplayMaterialsRefresh = document.getElementById("btn-display-materials-refresh");
const displayUploadDropzone = document.getElementById("display-upload-dropzone");
const displayMaterialFileInput = document.getElementById("display-material-file-input");
const btnDisplayChooseFile = document.getElementById("btn-display-choose-file");
const displayUploadProgress = document.getElementById("display-upload-progress");
const displayUploadProgressFill = document.getElementById("display-upload-progress-fill");
const displayUploadProgressText = document.getElementById("display-upload-progress-text");
const displayUploadFeedback = document.getElementById("display-upload-feedback");
const displayDeleteConfirm = document.getElementById("display-delete-confirm");
const displayDeleteConfirmMsg = document.getElementById("display-delete-confirm-msg");
const btnDisplayDelYes = document.getElementById("btn-display-del-yes");
const btnDisplayDelNo = document.getElementById("btn-display-del-no");
const displayMaterialsList = document.getElementById("display-materials-list");

let displayMaterialsCache = [];
let pendingDeleteDisplayId = null;

function formatFileSize(bytes) {
	const num = Number(bytes) || 0;
	if (num < 1024) return `${num} B`;
	if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
	return `${(num / (1024 * 1024)).toFixed(1)} MB`;
}

function getMaterialKindIcon(kind) {
	if (kind === "pdf") return "📕";
	if (kind === "image") return "🖼️";
	if (kind === "docx") return "📘";
	if (kind === "xlsx") return "📗";
	if (kind === "pptx") return "📙";
	return "📄";
}

function renderDisplayMaterialsList(list) {
	displayMaterialsCache = Array.isArray(list) ? list : [];
	if (!displayMaterialsList) return;
	displayMaterialsList.textContent = "";

	if (displayMaterialsCache.length === 0) {
		const empty = document.createElement("div");
		empty.className = "display-mat-empty";
		empty.textContent = "Belum ada materi di folder data/uploads/. Pilih file di atas atau salin langsung ke folder data/uploads/.";
		displayMaterialsList.appendChild(empty);
		return;
	}

	displayMaterialsCache.forEach((item) => {
		const row = document.createElement("div");
		row.className = "display-mat-row";

		const info = document.createElement("div");
		info.className = "display-mat-info";
		const title = document.createElement("div");
		title.className = "display-mat-name";
		title.textContent = `${getMaterialKindIcon(item.kind)} ${item.name}`;
		const meta = document.createElement("div");
		meta.className = "display-mat-meta";
		meta.textContent = `${item.kind.toUpperCase()} • ${formatFileSize(item.size)}`;
		info.appendChild(title);
		info.appendChild(meta);

		const actions = document.createElement("div");
		actions.className = "display-mat-actions";
		if (projMaterialState.materialId === item.id && materialScreen && !materialScreen.classList.contains("hidden")) {
			const liveTag = document.createElement("span");
			liveTag.className = "display-mat-live-pill";
			liveTag.textContent = "🟢 Tayang";
			actions.appendChild(liveTag);
		}
		const delBtn = document.createElement("button");
		delBtn.className = "display-mat-btn danger";
		delBtn.textContent = "🗑️ Hapus";
		delBtn.addEventListener("click", () => {
			pendingDeleteDisplayId = item.id;
			if (displayDeleteConfirmMsg) {
				displayDeleteConfirmMsg.textContent = `Hapus permanen "${item.name}" dari folder laptop?`;
			}
			if (displayDeleteConfirm) displayDeleteConfirm.classList.remove("hidden");
		});
		actions.appendChild(delBtn);

		row.appendChild(info);
		row.appendChild(actions);
		displayMaterialsList.appendChild(row);
	});
}

async function fetchDisplayMaterialsList() {
	try {
		const res = await fetch("/api/materials");
		const data = await res.json();
		if (res.ok && data && Array.isArray(data.materials)) {
			renderDisplayMaterialsList(data.materials);
		}
	} catch (_) {}
}

function uploadFileFromDisplayModal(file) {
	if (!file) return;
	if (displayUploadFeedback) {
		displayUploadFeedback.textContent = "";
		displayUploadFeedback.className = "display-upload-feedback";
	}
	if (displayUploadProgress) displayUploadProgress.classList.remove("hidden");
	if (displayUploadProgressFill) displayUploadProgressFill.style.width = "0%";
	if (displayUploadProgressText) displayUploadProgressText.textContent = "0%";

	const formData = new FormData();
	formData.append("file", file);

	const xhr = new XMLHttpRequest();
	xhr.open("POST", "/api/materials/upload", true);
	xhr.upload.onprogress = (ev) => {
		if (!ev.lengthComputable) return;
		const pct = Math.min(100, Math.round((ev.loaded / ev.total) * 100));
		if (displayUploadProgressFill) displayUploadProgressFill.style.width = `${pct}%`;
		if (displayUploadProgressText) displayUploadProgressText.textContent = `${pct}%`;
	};
	xhr.onload = () => {
		if (displayUploadProgress) {
			setTimeout(() => displayUploadProgress.classList.add("hidden"), 600);
		}
		let parsed = null;
		try {
			parsed = JSON.parse(xhr.responseText);
		} catch (_) {}
		if (xhr.status >= 200 && xhr.status < 300) {
			if (displayUploadFeedback) {
				displayUploadFeedback.textContent = `✅ Berhasil diupload: ${parsed && parsed.material ? parsed.material.name : file.name}`;
				displayUploadFeedback.classList.add("ok");
			}
			fetchDisplayMaterialsList();
		} else {
			if (displayUploadFeedback) {
				displayUploadFeedback.textContent = `❌ ${(parsed && parsed.error) || "Upload gagal."}`;
				displayUploadFeedback.classList.add("err");
			}
		}
	};
	xhr.onerror = () => {
		if (displayUploadProgress) displayUploadProgress.classList.add("hidden");
		if (displayUploadFeedback) {
			displayUploadFeedback.textContent = "❌ Koneksi terputus saat mengupload file.";
			displayUploadFeedback.classList.add("err");
		}
	};
	xhr.send(formData);
}

if (btnShowMaterials && materialsModal) {
	btnShowMaterials.addEventListener("click", () => {
		materialsModal.classList.remove("hidden");
		if (controlsHideTimer) clearTimeout(controlsHideTimer);
		if (displayDeleteConfirm) displayDeleteConfirm.classList.add("hidden");
		fetchDisplayMaterialsList();
	});
}
if (btnCloseMaterials && materialsModal) {
	btnCloseMaterials.addEventListener("click", () => {
		materialsModal.classList.add("hidden");
		if (displayDeleteConfirm) displayDeleteConfirm.classList.add("hidden");
		showProjectorControls();
	});
}
if (btnDisplayMaterialsRefresh) {
	btnDisplayMaterialsRefresh.addEventListener("click", fetchDisplayMaterialsList);
}
if (btnDisplayChooseFile && displayMaterialFileInput) {
	btnDisplayChooseFile.addEventListener("click", () => {
		displayMaterialFileInput.value = "";
		displayMaterialFileInput.click();
	});
}
if (displayMaterialFileInput) {
	displayMaterialFileInput.addEventListener("change", () => {
		if (displayMaterialFileInput.files && displayMaterialFileInput.files[0]) {
			uploadFileFromDisplayModal(displayMaterialFileInput.files[0]);
		}
	});
}
if (displayUploadDropzone) {
	displayUploadDropzone.addEventListener("dragover", (e) => {
		e.preventDefault();
		displayUploadDropzone.classList.add("drag-over");
	});
	displayUploadDropzone.addEventListener("dragleave", () => {
		displayUploadDropzone.classList.remove("drag-over");
	});
	displayUploadDropzone.addEventListener("drop", (e) => {
		e.preventDefault();
		displayUploadDropzone.classList.remove("drag-over");
		if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
			uploadFileFromDisplayModal(e.dataTransfer.files[0]);
		}
	});
}
if (btnDisplayDelNo && displayDeleteConfirm) {
	btnDisplayDelNo.addEventListener("click", () => {
		pendingDeleteDisplayId = null;
		displayDeleteConfirm.classList.add("hidden");
	});
}
if (btnDisplayDelYes && displayDeleteConfirm) {
	btnDisplayDelYes.addEventListener("click", async () => {
		const targetId = pendingDeleteDisplayId;
		pendingDeleteDisplayId = null;
		displayDeleteConfirm.classList.add("hidden");
		if (!targetId) return;
		try {
			const res = await fetch(`/api/materials/${encodeURIComponent(targetId)}`, { method: "DELETE" });
			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				if (displayUploadFeedback) {
					displayUploadFeedback.textContent = `❌ ${data.error || "Gagal menghapus file."}`;
					displayUploadFeedback.className = "display-upload-feedback err";
				}
			} else {
				if (displayUploadFeedback) {
					displayUploadFeedback.textContent = `🗑️ File dihapus: ${data.name || ""}`;
					displayUploadFeedback.className = "display-upload-feedback ok";
				}
				fetchDisplayMaterialsList();
			}
		} catch (_) {}
	});
}

socket.on("materials-updated", (list) => {
	renderDisplayMaterialsList(list);
});

socket.on("material-deleted", ({ id }) => {
	if (projLoadedContentId === id) {
		projLoadedContentId = null;
		projLoadedContent = null;
	}
});

// Inisialisasi awal
applyProjectorFontSize(projectorFontSize);
updateBibleStageScale(false);
if (document.fonts && document.fonts.ready) {
	document.fonts.ready.then(() => {
		updateBibleStageScale(false);
		redrawBibleOverlay();
	});
}
