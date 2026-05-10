const socket = io();

// ==========================================
// LOGIKA TAB (SWITCHER)
// ==========================================
function switchTab(tabName) {
	const tabAlkitab = document.getElementById("tab-alkitab");
	const tabCanvas = document.getElementById("tab-canvas");
	const btnAlkitab = document.getElementById("btn-tab-alkitab");
	const btnCanvas = document.getElementById("btn-tab-canvas");

	if (tabName === "alkitab") {
		tabAlkitab.style.display = "flex";
		tabCanvas.style.display = "none";
		btnAlkitab.classList.add("active");
		btnCanvas.classList.remove("active");
		sendAlkitabToProjector();
	} else {
		tabAlkitab.style.display = "none";
		tabCanvas.style.display = "flex";
		btnAlkitab.classList.remove("active");
		btnCanvas.classList.add("active");
		setTimeout(resizeCanvas, 100);
		socket.emit("change-screen", { mode: "canvas" });
		if (typeof syncCanvas === "function") syncCanvas();
	}
}

// ==========================================
// LOGIKA ALKITAB (DESAIN MODERN)
// ==========================================
let dbPL = [];
let dbPB = [];
let currentKitabObj = null;
let currentPasalObj = null;
let currentHighlightedVerse = null;

const btnPL = document.getElementById("btn-tab-pl");
const btnPB = document.getElementById("btn-tab-pb");
const bookList = document.getElementById("book-list");
const chapterList = document.getElementById("chapter-list");
const viewTitle = document.getElementById("view-title");
const versesDisplay = document.getElementById("verses-display");

async function fetchAlkitab() {
	try {
		const response = await fetch("/api/alkitab");
		const data = await response.json();
		dbPL = data.perjanjian_lama;
		dbPB = data.perjanjian_baru;

		// Default buka PL -> Kejadian
		renderBookList(dbPL);
		selectBook(dbPL[0]);
	} catch (error) {
		alert("Gagal memuat data Alkitab.");
	}
}

btnPL.addEventListener("click", () => {
	btnPL.classList.add("active");
	btnPB.classList.remove("active");
	renderBookList(dbPL);
	selectBook(dbPL[0]);
});

btnPB.addEventListener("click", () => {
	btnPB.classList.add("active");
	btnPL.classList.remove("active");
	renderBookList(dbPB);
	selectBook(dbPB[0]);
});

function renderBookList(dbArray) {
	bookList.innerHTML = "";
	dbArray.forEach((kitab) => {
		const li = document.createElement("li");
		li.className = "book-item";
		li.textContent = kitab.nama;
		li.onclick = () => selectBook(kitab);
		bookList.appendChild(li);
	});
}

function selectBook(kitab) {
	currentKitabObj = kitab;

	// Highlight sidebar kitab
	document.querySelectorAll(".book-item").forEach((el) => {
		el.classList.toggle("active", el.textContent === kitab.nama);
	});

	// Render List Pasal
	chapterList.innerHTML = "";
	kitab.pasal.forEach((pasal) => {
		const li = document.createElement("li");
		li.className = "chapter-item";
		li.textContent = `${pasal.nomor}`;
		li.onclick = () => selectChapter(pasal);
		chapterList.appendChild(li);
	});

	// Otomatis buka pasal 1
	selectChapter(kitab.pasal[0]);
}

function selectChapter(pasal) {
	currentPasalObj = pasal;
	currentHighlightedVerse = null;
	viewTitle.textContent = `${currentKitabObj.nama} ${pasal.nomor}`;

	// Highlight sidebar pasal
	document.querySelectorAll(".chapter-item").forEach((el) => {
		el.classList.toggle("active", el.textContent === String(pasal.nomor));
	});

	// Render Ayat
	versesDisplay.innerHTML = "";
	pasal.ayat.forEach((ayat) => {
		const row = document.createElement("div");
		row.className = "verse-row";
		row.id = `verse-${ayat.nomor}`;
		row.innerHTML = `<div class="verse-num">${ayat.nomor}</div><div class="verse-text">${ayat.firman}</div>`;

		row.onclick = () => {
			document.querySelectorAll(".verse-row").forEach((el) => el.classList.remove("highlighted"));
			if (currentHighlightedVerse === ayat.nomor) {
				currentHighlightedVerse = null;
				socket.emit("alkitab-highlight", null);
			} else {
				currentHighlightedVerse = ayat.nomor;
				row.classList.add("highlighted");
				socket.emit("alkitab-highlight", ayat.nomor);
			}
		};
		versesDisplay.appendChild(row);
	});

	versesDisplay.scrollTop = 0;
	if (document.getElementById("tab-alkitab").classList.contains("active")) {
		sendAlkitabToProjector();
	}
}

function sendAlkitabToProjector() {
	if (!currentKitabObj || !currentPasalObj) return;
	let projHtml = "";
	currentPasalObj.ayat.forEach((ayat) => {
		projHtml += `
        <div class="proj-verse-row" id="proj-verse-${ayat.nomor}">
            <div class="proj-verse-text">
                <span class="proj-verse-num">${ayat.nomor}</span> ${ayat.firman}
            </div>
        </div>`;
	});

	socket.emit("change-screen", {
		mode: "alkitab",
		data: { title: `${currentKitabObj.nama} ${currentPasalObj.nomor}`, versesHtml: projHtml },
	});
	socket.emit("alkitab-highlight", currentHighlightedVerse);
}

// Sinkronisasi Scroll
versesDisplay.addEventListener("scroll", () => {
	const scrollMax = versesDisplay.scrollHeight - versesDisplay.clientHeight;
	if (scrollMax > 0) {
		socket.emit("alkitab-scroll", versesDisplay.scrollTop / scrollMax);
	}
});

// ==========================================
// LOGIKA UKURAN FONT & PINCH ZOOM ALKITAB
// ==========================================
let verseFontSize = 18; // Default 18px

document.getElementById("btn-font-plus").addEventListener("click", () => {
	if (verseFontSize < 50) {
		verseFontSize += 2;
		versesDisplay.style.fontSize = verseFontSize + "px";
	}
});
document.getElementById("btn-font-minus").addEventListener("click", () => {
	if (verseFontSize > 12) {
		verseFontSize -= 2;
		versesDisplay.style.fontSize = verseFontSize + "px";
	}
});

let initialPinchDist = null;
let initialFontSize = verseFontSize;

versesDisplay.addEventListener("touchstart", (e) => {
	if (e.touches.length === 2) {
		const dx = e.touches[0].clientX - e.touches[1].clientX;
		const dy = e.touches[0].clientY - e.touches[1].clientY;
		initialPinchDist = Math.sqrt(dx * dx + dy * dy);
		initialFontSize = verseFontSize;
	}
});
versesDisplay.addEventListener(
	"touchmove",
	(e) => {
		if (e.touches.length === 2 && initialPinchDist) {
			e.preventDefault(); // Cegah scroll saat sedang zoom
			const dx = e.touches[0].clientX - e.touches[1].clientX;
			const dy = e.touches[0].clientY - e.touches[1].clientY;
			const scale = Math.sqrt(dx * dx + dy * dy) / initialPinchDist;

			let newSize = initialFontSize * scale;
			if (newSize >= 12 && newSize <= 50) {
				verseFontSize = newSize;
				versesDisplay.style.fontSize = verseFontSize + "px";
			}
		}
	},
	{ passive: false },
);
versesDisplay.addEventListener("touchend", (e) => {
	if (e.touches.length < 2) initialPinchDist = null;
});

// ==========================================
// LOGIKA PENCARIAN (MODAL & SCROLL FIX)
// ==========================================
const searchModal = document.getElementById("search-modal");
const quickInput = document.getElementById("quick-search");
const btnQuickSearch = document.getElementById("btn-quick-search");
const modalInput = document.getElementById("input-search");
const btnModalSearch = document.getElementById("btn-do-search");
const resultsList = document.getElementById("search-results-list");

function executeSearch(keyword) {
	if (!keyword.trim()) return;
	resultsList.innerHTML = "";
	const results = [];

	const findInDB = (db, labelPerjanjian) => {
		db.forEach((kitab) => {
			kitab.pasal.forEach((pasal) => {
				pasal.ayat.forEach((ayat) => {
					if (ayat.firman.toLowerCase().includes(keyword.toLowerCase())) {
						results.push({ label: labelPerjanjian, kitab, pasal, ayat });
					}
				});
			});
		});
	};

	findInDB(dbPL, "lama");
	findInDB(dbPB, "baru");

	if (results.length === 0) {
		resultsList.innerHTML = `<li class="search-result-item"><div class="search-text">Tidak ditemukan hasil untuk "<b>${keyword}</b>".</div></li>`;
		return;
	}

	results.slice(0, 100).forEach((res) => {
		const li = document.createElement("li");
		li.className = "search-result-item";

		const regex = new RegExp(`(${keyword})`, "gi");
		const highlightedText = res.ayat.firman.replace(regex, `<mark class="search-highlight">$1</mark>`);

		li.innerHTML = `
            <div class="search-ref">${res.kitab.nama} ${res.pasal.nomor}:${res.ayat.nomor}</div>
            <div class="search-text">${highlightedText}</div>
        `;

		li.onclick = () => {
			searchModal.style.display = "none";

			if (res.label === "lama") btnPL.click();
			else btnPB.click();

			selectBook(res.kitab);
			selectChapter(res.pasal);

			setTimeout(() => {
				const targetRow = document.getElementById(`verse-${res.ayat.nomor}`);
				if (targetRow) {
					targetRow.click();
					versesDisplay.scrollTop = targetRow.offsetTop - versesDisplay.offsetTop - 20;
				}
			}, 100);
		};
		resultsList.appendChild(li);
	});
}

btnQuickSearch.addEventListener("click", () => {
	modalInput.value = quickInput.value;
	searchModal.style.display = "flex";
	executeSearch(quickInput.value);
});
quickInput.addEventListener("keypress", (e) => {
	if (e.key === "Enter") btnQuickSearch.click();
});

btnModalSearch.addEventListener("click", () => {
	executeSearch(modalInput.value);
});
modalInput.addEventListener("keypress", (e) => {
	if (e.key === "Enter") btnModalSearch.click();
});
document.getElementById("btn-close-search").addEventListener("click", () => {
	searchModal.style.display = "none";
});

// ==========================================
// INISIALISASI KANVAS & TOOLS
// ==========================================
const canvasContainer = document.getElementById("canvas-container");
const canvas = new fabric.Canvas("remote-canvas", { isDrawingMode: true });
let currentZoomCanvas = 1;

function resizeCanvas() {
	canvas.setWidth(canvasContainer.clientWidth);
	canvas.setHeight(canvasContainer.clientHeight);
	canvas.renderAll();
}
window.addEventListener("resize", resizeCanvas);

const tools = {
	select: document.getElementById("tool-select"),
	pen: document.getElementById("tool-pen"),
	text: document.getElementById("tool-text"),
	eraser: document.getElementById("tool-eraser"),
};
const colorPicker = document.getElementById("color-picker");
const brushSize = document.getElementById("brush-size");
let currentMode = "pen";

function setActiveTool(toolName) {
	Object.values(tools).forEach((btn) => btn.classList.remove("active"));
	tools[toolName].classList.add("active");
	currentMode = toolName;
}

function setObjectsSelectable(isSelectable, isEvented = isSelectable) {
	canvas.selection = isSelectable;
	canvas.forEachObject((obj) => {
		obj.set("selectable", isSelectable);
		obj.set("evented", isEvented);
	});
	if (!isSelectable) canvas.discardActiveObject();
	canvas.renderAll();
}

tools.select.addEventListener("click", () => {
	setActiveTool("select");
	canvas.isDrawingMode = false;
	setObjectsSelectable(true, true);
});
tools.pen.addEventListener("click", () => {
	setActiveTool("pen");
	canvas.isDrawingMode = true;
	setObjectsSelectable(false, false);
});
tools.text.addEventListener("click", () => {
	setActiveTool("text");
	canvas.isDrawingMode = false;
	setObjectsSelectable(false, false);
});
tools.eraser.addEventListener("click", () => {
	setActiveTool("eraser");
	canvas.isDrawingMode = false;
	setObjectsSelectable(false, true);
});

canvas.on("object:added", (e) => {
	if (currentMode !== "select") {
		e.target.set("selectable", false);
		e.target.set("evented", currentMode === "eraser");
	}
});

document.getElementById("btn-zoom-in").addEventListener("click", () => {
	currentZoomCanvas += 0.2;
	canvas.setZoom(currentZoomCanvas);
	syncCanvas();
});
document.getElementById("btn-zoom-out").addEventListener("click", () => {
	currentZoomCanvas = Math.max(0.2, currentZoomCanvas - 0.2);
	canvas.setZoom(currentZoomCanvas);
	syncCanvas();
});

brushSize.addEventListener("input", (e) => {
	canvas.freeDrawingBrush.width = parseInt(e.target.value, 10);
});
colorPicker.addEventListener("change", (e) => {
	canvas.freeDrawingBrush.color = e.target.value;
	let isChanged = false;
	canvas.getActiveObjects().forEach((obj) => {
		if (obj.type === "i-text") {
			obj.set("fill", e.target.value);
			isChanged = true;
		}
	});
	canvas.renderAll();
	if (isChanged) saveHistory(); // Simpan riwayat jika warna font berubah
	syncCanvas();
});

// ==========================================
// GESTUR DUA JARI (CUBIT & GESER)
// ==========================================
let isGesturing = false;
let gestureJustEnded = false;
let lastTouchDist = 0;
let lastTouchCenter = null;

setTimeout(() => {
	const upperCanvas = document.querySelector(".upper-canvas");
	if (!upperCanvas) return;

	upperCanvas.addEventListener(
		"touchstart",
		function (e) {
			if (e.touches.length === 2) {
				isGesturing = true;
				canvas.isDrawingMode = false;

				const dx = e.touches[0].clientX - e.touches[1].clientX;
				const dy = e.touches[0].clientY - e.touches[1].clientY;
				lastTouchDist = Math.sqrt(dx * dx + dy * dy);

				lastTouchCenter = {
					x: (e.touches[0].clientX + e.touches[1].clientX) / 2,
					y: (e.touches[0].clientY + e.touches[1].clientY) / 2,
				};
			}
		},
		{ passive: false },
	);

	upperCanvas.addEventListener(
		"touchmove",
		function (e) {
			if (isGesturing && e.touches.length === 2) {
				e.preventDefault();

				const dx = e.touches[0].clientX - e.touches[1].clientX;
				const dy = e.touches[0].clientY - e.touches[1].clientY;
				const currentDist = Math.sqrt(dx * dx + dy * dy);

				const currentCenter = {
					x: (e.touches[0].clientX + e.touches[1].clientX) / 2,
					y: (e.touches[0].clientY + e.touches[1].clientY) / 2,
				};

				const zoomFactor = currentDist / lastTouchDist;
				let newZoom = canvas.getZoom() * zoomFactor;
				newZoom = Math.max(0.2, Math.min(newZoom, 5));

				const panX = currentCenter.x - lastTouchCenter.x;
				const panY = currentCenter.y - lastTouchCenter.y;

				canvas.zoomToPoint(new fabric.Point(currentCenter.x, currentCenter.y), newZoom);
				const vpt = canvas.viewportTransform;
				vpt[4] += panX;
				vpt[5] += panY;
				canvas.requestRenderAll();

				currentZoomCanvas = newZoom;
				lastTouchDist = currentDist;
				lastTouchCenter = currentCenter;
				syncCanvas();
			}
		},
		{ passive: false },
	);

	upperCanvas.addEventListener("touchend", function (e) {
		if (isGesturing && e.touches.length < 2) {
			isGesturing = false;
			gestureJustEnded = true;
			setTimeout(() => (gestureJustEnded = false), 300);
			if (currentMode === "pen") canvas.isDrawingMode = true;
		}
	});
}, 1000);

// ==========================================
// SISTEM UNDO, REDO & SINKRONISASI
// ==========================================
let canvasHistory = [];
let historyStep = -1;
let isHistoryAction = false;
let hasErased = false; // Deteksi jika ada yang terhapus saat mengusap layar

function saveHistory() {
	if (isHistoryAction) return; // Jangan merekam saat sedang melakukan proses undo/redo

	// Jika kita melakukan Undo lalu menggambar baru, hapus 'masa depan' yang lama
	if (historyStep < canvasHistory.length - 1) {
		canvasHistory = canvasHistory.slice(0, historyStep + 1);
	}

	// Simpan wujud kanvas saat ini ke dalam array
	canvasHistory.push(JSON.stringify(canvas.toJSON()));
	historyStep++;

	// Batasi memori maksimal 50 langkah undo agar HP tidak berat
	if (canvasHistory.length > 50) {
		canvasHistory.shift();
		historyStep--;
	}
}

// Tombol Undo
document.getElementById("btn-undo").addEventListener("click", () => {
	if (historyStep > 0) {
		isHistoryAction = true;
		historyStep--;
		canvas.loadFromJSON(canvasHistory[historyStep], function () {
			canvas.renderAll();
			syncCanvas();
			isHistoryAction = false;
		});
	}
});

// Tombol Redo
document.getElementById("btn-redo").addEventListener("click", () => {
	if (historyStep < canvasHistory.length - 1) {
		isHistoryAction = true;
		historyStep++;
		canvas.loadFromJSON(canvasHistory[historyStep], function () {
			canvas.renderAll();
			syncCanvas();
			isHistoryAction = false;
		});
	}
});

function syncCanvas() {
	socket.emit("canvas-sync", {
		json: canvas.toJSON(),
		width: canvas.width,
		height: canvas.height,
		zoom: canvas.getZoom(),
		vpt: canvas.viewportTransform,
	});
}

// Merekam saat garis pensil baru selesai digambar
canvas.on("path:created", (e) => {
	if (gestureJustEnded) {
		canvas.remove(e.path);
	} else {
		saveHistory(); // <-- Simpan riwayat
	}
	syncCanvas();
});

// Merekam saat teks dipindah, diperbesar, atau diputar
canvas.on("object:modified", () => {
	saveHistory(); // <-- Simpan riwayat
	syncCanvas();
});

// Mengabaikan pemindahan saat sedang geser agar tidak menumpuk riwayat
canvas.on("object:moving", syncCanvas);
canvas.on("object:scaling", syncCanvas);

canvas.on("mouse:down", function (options) {
	if (currentMode === "text" && !options.target) {
		const userText = prompt("Masukkan Teks:");
		if (userText && userText.trim() !== "") {
			const pointer = canvas.getPointer(options.e);
			const textObj = new fabric.IText(userText, {
				left: pointer.x,
				top: pointer.y,
				fill: colorPicker.value,
				fontSize: 40 / currentZoomCanvas,
			});
			canvas.add(textObj);
			saveHistory(); // <-- Simpan riwayat tambah teks
			syncCanvas();
		}
		canvas.isDrawingMode = false;
		tools.select.click();
	}

	if (currentMode === "eraser") {
		let targetToErase = options.target || canvas.findTarget(options.e, false);
		if (targetToErase) {
			canvas.remove(targetToErase);
			hasErased = true; // Tandai bahwa sesuatu telah dihapus
			syncCanvas();
		}
	}

	if (canvas.isDrawingMode) {
		const ptr = canvas.getPointer(options.e);
		socket.emit("live-draw", {
			x: ptr.x,
			y: ptr.y,
			color: canvas.freeDrawingBrush.color,
			width: canvas.freeDrawingBrush.width,
			isStart: true,
		});
	}
});

canvas.on("mouse:move", function (options) {
	if (currentMode === "eraser" && (options.e.buttons === 1 || options.e.touches)) {
		let targetToErase = options.target || canvas.findTarget(options.e, false);
		if (targetToErase) {
			canvas.remove(targetToErase);
			hasErased = true; // Tandai bahwa sesuatu telah dihapus
			syncCanvas();
		}
	}

	if (canvas.isDrawingMode && (options.e.buttons === 1 || options.e.touches)) {
		const ptr = canvas.getPointer(options.e);
		socket.emit("live-draw", {
			x: ptr.x,
			y: ptr.y,
			color: canvas.freeDrawingBrush.color,
			width: canvas.freeDrawingBrush.width,
			isStart: false,
		});
	}
});

canvas.on("mouse:up", function () {
	if (canvas.isDrawingMode) socket.emit("live-draw-end");

	// Jika baru saja menggunakan penghapus, simpan riwayat 1x saja setelah jari dilepas
	if (hasErased) {
		saveHistory(); // <-- Simpan riwayat (agar penghapusan massal bisa di-undo sekaligus)
		hasErased = false;
	}
});

document.getElementById("btn-show-canvas").addEventListener("click", () => {
	socket.emit("change-screen", { mode: "canvas" });
	syncCanvas();
});

document.getElementById("btn-clear-canvas").addEventListener("click", () => {
	canvas.clear();
	saveHistory(); // <-- Simpan riwayat (agar jika salah pencet clear, bisa di-undo!)
	socket.emit("canvas-clear");
});

// ==========================================
// MULAI PROGRAM
// ==========================================
fetchAlkitab();
setTimeout(() => saveHistory(), 1000); // Rekam kanvas kosong di awal setelah load
