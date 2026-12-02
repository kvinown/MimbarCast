const socket = io();

// ==========================================
// 1. STATE & NAVIGASI TAB UTAMA
// ==========================================
let currentTab = "alkitab";

function switchTab(tabName) {
	currentTab = tabName;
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
		setTimeout(resizeCanvas, 80);
		socket.emit("change-screen", { mode: "canvas" });
		if (typeof syncCanvas === "function") syncCanvas();
	}
}

// ==========================================
// 2. KONTROL KHOTBAH: BLACKOUT (LAYAR HITAM)
// ==========================================
const btnBlackout = document.getElementById("btn-toggle-blackout");
let isBlackoutActive = false;

if (btnBlackout) {
	btnBlackout.addEventListener("click", () => {
		isBlackoutActive = !isBlackoutActive;
		socket.emit("blackout-toggle", isBlackoutActive);
	});
}

socket.on("blackout-state", (active) => {
	isBlackoutActive = !!active;
	if (btnBlackout) {
		btnBlackout.classList.toggle("active", isBlackoutActive);
		btnBlackout.innerHTML = isBlackoutActive ? "💡 Nyalakan Layar" : "⬛ Layar Hitam";
	}
});

// ==========================================
// 3. FITUR KHOTBAH: BOOKMARK AYAT KHOTBAH
// ==========================================
let sermonBookmarks = [];
const btnOpenBookmarks = document.getElementById("btn-open-bookmarks");
const btnCloseBookmarks = document.getElementById("btn-close-bookmarks");
const bookmarksModal = document.getElementById("bookmarks-modal");
const bookmarksList = document.getElementById("bookmarks-list");
const bookmarkBadge = document.getElementById("bookmark-badge");
const btnBookmarkCurrent = document.getElementById("btn-bookmark-current");

function updateBookmarkBadge() {
	if (bookmarkBadge) bookmarkBadge.textContent = sermonBookmarks.length;
}

function renderBookmarksList() {
	if (!bookmarksList) return;
	if (sermonBookmarks.length === 0) {
		bookmarksList.innerHTML = `
			<div style="text-align: center; color: #7f8c8d; padding: 30px 0;">
				Belum ada ayat khotbah yang disimpan.<br>
				Pilih pasal atau ayat di tab Alkitab lalu klik tombol <b>⭐ Simpan</b>.
			</div>`;
		return;
	}

	bookmarksList.innerHTML = "";
	sermonBookmarks.forEach((bm, idx) => {
		const card = document.createElement("div");
		card.className = "bookmark-card";
		card.innerHTML = `
			<div>
				<div class="bookmark-title">${bm.title}</div>
				<div class="bookmark-preview">${bm.preview || ""}</div>
			</div>
			<div class="bookmark-actions">
				<button class="btn-bookmark-show" data-idx="${idx}">🚀 Tampilkan</button>
				<button class="btn-bookmark-del" data-idx="${idx}" title="Hapus">✕</button>
			</div>
		`;
		bookmarksList.appendChild(card);
	});

	// Handler tampilkan bookmark
	bookmarksList.querySelectorAll(".btn-bookmark-show").forEach((btn) => {
		btn.onclick = () => {
			const idx = parseInt(btn.getAttribute("data-idx"), 10);
			const bm = sermonBookmarks[idx];
			if (!bm) return;

			bookmarksModal.classList.remove("active");
			switchTab("alkitab");

			// Cari kitab dan pasal
			const dbTarget = bm.isPL ? dbPL : dbPB;
			if (bm.isPL) btnPL.click();
			else btnPB.click();

			const targetKitab = dbTarget.find((k) => k.nama === bm.kitab);
			if (targetKitab) {
				selectBook(targetKitab);
				const targetPasal = targetKitab.pasal.find((p) => p.nomor === bm.pasal);
				if (targetPasal) {
					selectChapter(targetPasal);
					if (bm.ayat) {
						setTimeout(() => {
							const row = document.getElementById(`verse-${bm.ayat}`);
							if (row) row.click();
						}, 120);
					}
				}
			}
		};
	});

	// Handler hapus bookmark
	bookmarksList.querySelectorAll(".btn-bookmark-del").forEach((btn) => {
		btn.onclick = () => {
			const idx = parseInt(btn.getAttribute("data-idx"), 10);
			sermonBookmarks.splice(idx, 1);
			socket.emit("bookmarks-update", sermonBookmarks);
			renderBookmarksList();
			updateBookmarkBadge();
		};
	});
}

if (btnOpenBookmarks) {
	btnOpenBookmarks.addEventListener("click", () => {
		renderBookmarksList();
		bookmarksModal.classList.add("active");
	});
}
if (btnCloseBookmarks) {
	btnCloseBookmarks.addEventListener("click", () => {
		bookmarksModal.classList.remove("active");
	});
}

socket.on("bookmarks-sync", (list) => {
	sermonBookmarks = list || [];
	updateBookmarkBadge();
	if (bookmarksModal && bookmarksModal.classList.contains("active")) {
		renderBookmarksList();
	}
});

// Simpan Ayat / Pasal yang Sedang Dibuka
if (btnBookmarkCurrent) {
	btnBookmarkCurrent.addEventListener("click", () => {
		if (!currentKitabObj || !currentPasalObj) return;

		let title = `${currentKitabObj.nama} ${currentPasalObj.nomor}`;
		let preview = "";
		let ayatNum = currentHighlightedVerse;

		if (ayatNum) {
			title += `:${ayatNum}`;
			const ayatObj = currentPasalObj.ayat.find((a) => a.nomor === ayatNum);
			if (ayatObj) preview = ayatObj.firman;
		} else if (currentPasalObj.ayat.length > 0) {
			preview = currentPasalObj.ayat[0].firman;
		}

		// Hindari duplikat yang persis sama
		const exists = sermonBookmarks.some((b) => b.title === title);
		if (!exists) {
			sermonBookmarks.push({
				title,
				preview,
				kitab: currentKitabObj.nama,
				pasal: currentPasalObj.nomor,
				ayat: ayatNum,
				isPL: btnPL.classList.contains("active"),
			});
			socket.emit("bookmarks-update", sermonBookmarks);
			updateBookmarkBadge();
			alert(`✅ Berhasil disimpan ke Khotbah: ${title}`);
		} else {
			alert(`ℹ️ Ayat ini sudah ada di daftar khotbah.`);
		}
	});
}

// ==========================================
// 4. LOGIKA ALKITAB (BIBLE VIEWER)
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

		renderBookList(dbPL);
		selectBook(dbPL[0]);
	} catch (error) {
		console.error("Gagal memuat data Alkitab", error);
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

	document.querySelectorAll(".book-item").forEach((el) => {
		el.classList.toggle("active", el.textContent === kitab.nama);
	});

	chapterList.innerHTML = "";
	kitab.pasal.forEach((pasal) => {
		const li = document.createElement("li");
		li.className = "chapter-item";
		li.textContent = `${pasal.nomor}`;
		li.onclick = () => selectChapter(pasal);
		chapterList.appendChild(li);
	});

	selectChapter(kitab.pasal[0]);
}

function selectChapter(pasal) {
	currentPasalObj = pasal;
	currentHighlightedVerse = null;
	viewTitle.textContent = `${currentKitabObj.nama} ${pasal.nomor}`;

	document.querySelectorAll(".chapter-item").forEach((el) => {
		el.classList.toggle("active", el.textContent === String(pasal.nomor));
	});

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
	clearBibleOverlay();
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

// Sinkronisasi Scroll Alkitab
versesDisplay.addEventListener("scroll", () => {
	const scrollMax = versesDisplay.scrollHeight - versesDisplay.clientHeight;
	if (scrollMax > 0) {
		socket.emit("alkitab-scroll", versesDisplay.scrollTop / scrollMax);
	}
});

// Ukuran Font Alkitab
let verseFontSize = 18;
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

// ==========================================
// 5. ANOTASI LANGSUNG DI ATAS ALKITAB (OVERLAY)
// ==========================================
const remoteBibleCanvas = document.getElementById("remote-bible-canvas");
const bibleAnnotToolbar = document.getElementById("bible-annot-toolbar");
const btnToggleBibleAnnot = document.getElementById("btn-toggle-bible-annot");
const btnAnnotPen = document.getElementById("btn-annot-pen");
const btnAnnotStabilo = document.getElementById("btn-annot-stabilo");
const btnAnnotClear = document.getElementById("btn-annot-clear");
const btnAnnotClose = document.getElementById("btn-annot-close");

let isBibleAnnotMode = false;
let bibleAnnotTool = "pen"; // 'pen' | 'stabilo'
let bibleAnnotColor = "#f1c40f";
let bibleCtx = null;
let isDrawingBible = false;
let lastBiblePt = null;

if (remoteBibleCanvas) {
	bibleCtx = remoteBibleCanvas.getContext("2d");
}

function resizeBibleCanvas() {
	if (!remoteBibleCanvas || !remoteBibleCanvas.parentElement) return;
	const rect = remoteBibleCanvas.parentElement.getBoundingClientRect();
	remoteBibleCanvas.width = rect.width;
	remoteBibleCanvas.height = rect.height;
}
window.addEventListener("resize", resizeBibleCanvas);

function setBibleAnnotMode(active) {
	isBibleAnnotMode = active;
	if (isBibleAnnotMode) {
		resizeBibleCanvas();
		remoteBibleCanvas.classList.add("drawing-active");
		bibleAnnotToolbar.classList.remove("hidden");
		btnToggleBibleAnnot.style.background = "#27ae60";
		btnToggleBibleAnnot.textContent = "✏️ Mode Coret: AKTIF";
	} else {
		remoteBibleCanvas.classList.remove("drawing-active");
		bibleAnnotToolbar.classList.add("hidden");
		btnToggleBibleAnnot.style.background = "#8e44ad";
		btnToggleBibleAnnot.textContent = "✏️ Coret Teks";
	}
}

if (btnToggleBibleAnnot) {
	btnToggleBibleAnnot.addEventListener("click", () => setBibleAnnotMode(!isBibleAnnotMode));
}
if (btnAnnotClose) {
	btnAnnotClose.addEventListener("click", () => setBibleAnnotMode(false));
}

if (btnAnnotPen) {
	btnAnnotPen.addEventListener("click", () => {
		bibleAnnotTool = "pen";
		btnAnnotPen.classList.add("active");
		btnAnnotStabilo.classList.remove("active");
	});
}
if (btnAnnotStabilo) {
	btnAnnotStabilo.addEventListener("click", () => {
		bibleAnnotTool = "stabilo";
		btnAnnotStabilo.classList.add("active");
		btnAnnotPen.classList.remove("active");
	});
}

// Pilihan Warna Anotasi Alkitab
["yellow", "red", "green"].forEach((colName) => {
	const el = document.getElementById(`btn-annot-color-${colName}`);
	if (el) {
		el.addEventListener("click", () => {
			document.querySelectorAll("#bible-annot-toolbar .swatch-btn").forEach((s) => s.classList.remove("active"));
			el.classList.add("active");
			if (colName === "yellow") bibleAnnotColor = "#f1c40f";
			else if (colName === "red") bibleAnnotColor = "#e74c3c";
			else if (colName === "green") bibleAnnotColor = "#2ecc71";
		});
	}
});

function clearBibleOverlay() {
	if (bibleCtx && remoteBibleCanvas) {
		bibleCtx.clearRect(0, 0, remoteBibleCanvas.width, remoteBibleCanvas.height);
	}
	socket.emit("bible-overlay-clear");
}

if (btnAnnotClear) {
	btnAnnotClear.addEventListener("click", clearBibleOverlay);
}

function syncBibleOverlay() {
	if (!remoteBibleCanvas) return;
	const dataUrl = remoteBibleCanvas.toDataURL("image/png");
	socket.emit("bible-overlay-sync", { image: dataUrl });
}

// Touch / Mouse Drawing untuk Anotasi Alkitab
function getCanvasPoint(canvasEl, e) {
	const rect = canvasEl.getBoundingClientRect();
	const clientX = e.touches ? e.touches[0].clientX : e.clientX;
	const clientY = e.touches ? e.touches[0].clientY : e.clientY;
	return {
		x: clientX - rect.left,
		y: clientY - rect.top,
	};
}

if (remoteBibleCanvas) {
	const startBibleDraw = (e) => {
		if (!isBibleAnnotMode) return;
		isDrawingBible = true;
		lastBiblePt = getCanvasPoint(remoteBibleCanvas, e);
	};

	const moveBibleDraw = (e) => {
		if (!isDrawingBible || !isBibleAnnotMode) return;
		if (e.cancelable) e.preventDefault();
		const curPt = getCanvasPoint(remoteBibleCanvas, e);

		bibleCtx.beginPath();
		bibleCtx.moveTo(lastBiblePt.x, lastBiblePt.y);
		bibleCtx.lineTo(curPt.x, curPt.y);

		if (bibleAnnotTool === "stabilo") {
			bibleCtx.strokeStyle = hexToRgba(bibleAnnotColor, 0.35);
			bibleCtx.lineWidth = 22;
			bibleCtx.lineCap = "square";
			bibleCtx.lineJoin = "bevel";
		} else {
			bibleCtx.strokeStyle = bibleAnnotColor;
			bibleCtx.lineWidth = 4;
			bibleCtx.lineCap = "round";
			bibleCtx.lineJoin = "round";
		}
		bibleCtx.stroke();
		lastBiblePt = curPt;
	};

	const endBibleDraw = () => {
		if (isDrawingBible) {
			isDrawingBible = false;
			syncBibleOverlay();
		}
	};

	remoteBibleCanvas.addEventListener("mousedown", startBibleDraw);
	remoteBibleCanvas.addEventListener("mousemove", moveBibleDraw);
	window.addEventListener("mouseup", endBibleDraw);

	remoteBibleCanvas.addEventListener("touchstart", startBibleDraw, { passive: false });
	remoteBibleCanvas.addEventListener("touchmove", moveBibleDraw, { passive: false });
	window.addEventListener("touchend", endBibleDraw);
}

function hexToRgba(hex, alpha) {
	let c = hex.replace("#", "");
	if (c.length === 3) c = c.split("").map((x) => x + x).join("");
	const num = parseInt(c, 16);
	return `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${alpha})`;
}

// ==========================================
// 6. PENCARIAN ALKITAB (MODAL)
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

if (btnQuickSearch) {
	btnQuickSearch.addEventListener("click", () => {
		modalInput.value = quickInput.value;
		searchModal.style.display = "flex";
		executeSearch(quickInput.value);
	});
}
if (quickInput) {
	quickInput.addEventListener("keypress", (e) => {
		if (e.key === "Enter") btnQuickSearch.click();
	});
}
if (btnModalSearch) {
	btnModalSearch.addEventListener("click", () => executeSearch(modalInput.value));
}
if (modalInput) {
	modalInput.addEventListener("keypress", (e) => {
		if (e.key === "Enter") btnModalSearch.click();
	});
}
document.getElementById("btn-close-search").addEventListener("click", () => {
	searchModal.style.display = "none";
});

// ==========================================
// 7. WHITEBOARD MULTI-SLIDE & TOOLS
// ==========================================
const canvasContainer = document.getElementById("canvas-container");
const canvas = new fabric.Canvas("remote-canvas", {
	isDrawingMode: true,
	selection: false,
});
let currentZoomCanvas = 1;
let currentMode = "pen"; // 'select' | 'pen' | 'stabilo' | 'laser' | 'shapes' | 'text' | 'eraser'
let currentShape = "arrow"; // 'arrow' | 'line' | 'rectangle' | 'circle'
let selectedColor = "#e74c3c";
let selectedStrokeWidth = 7;
let canvasTheme = "blackboard"; // 'blackboard' | 'whiteboard'

// Multi-Slide System
let slides = [{ json: null }];
let currentSlideIndex = 0;
const slideIndicator = document.getElementById("slide-indicator");
const btnAddSlide = document.getElementById("btn-add-slide");
const btnPrevSlide = document.getElementById("btn-prev-slide");
const btnNextSlide = document.getElementById("btn-next-slide");
const btnDelSlide = document.getElementById("btn-del-slide");
const btnThemeCanvas = document.getElementById("btn-theme-canvas");

function updateSlideIndicator() {
	if (slideIndicator) {
		slideIndicator.textContent = `Lembar ${currentSlideIndex + 1} / ${slides.length}`;
	}
}

function resizeCanvas() {
	if (!canvasContainer) return;
	canvas.setWidth(canvasContainer.clientWidth);
	canvas.setHeight(canvasContainer.clientHeight);
	canvas.renderAll();
}
window.addEventListener("resize", resizeCanvas);

// Tambah Slide Baru
if (btnAddSlide) {
	btnAddSlide.addEventListener("click", () => {
		// Simpan slide saat ini
		slides[currentSlideIndex].json = canvas.toJSON();
		// Buat slide baru
		slides.push({ json: null });
		currentSlideIndex = slides.length - 1;
		canvas.clear();
		updateSlideIndicator();
		saveHistory();
		syncCanvas();
	});
}

// Slide Sebelumnya
if (btnPrevSlide) {
	btnPrevSlide.addEventListener("click", () => {
		if (currentSlideIndex > 0) {
			slides[currentSlideIndex].json = canvas.toJSON();
			currentSlideIndex--;
			loadSlide(currentSlideIndex);
		}
	});
}

// Slide Berikutnya
if (btnNextSlide) {
	btnNextSlide.addEventListener("click", () => {
		if (currentSlideIndex < slides.length - 1) {
			slides[currentSlideIndex].json = canvas.toJSON();
			currentSlideIndex++;
			loadSlide(currentSlideIndex);
		}
	});
}

// Hapus Slide
if (btnDelSlide) {
	btnDelSlide.addEventListener("click", () => {
		if (slides.length > 1) {
			if (confirm(`Hapus Lembar ${currentSlideIndex + 1}?`)) {
				slides.splice(currentSlideIndex, 1);
				if (currentSlideIndex >= slides.length) {
					currentSlideIndex = slides.length - 1;
				}
				loadSlide(currentSlideIndex);
			}
		} else {
			// Jika tinggal 1 slide, cukup bersihkan
			canvas.clear();
			slides[0].json = null;
			saveHistory();
			syncCanvas();
		}
	});
}

function loadSlide(index) {
	updateSlideIndicator();
	const targetJson = slides[index].json;
	if (targetJson) {
		canvas.loadFromJSON(targetJson, () => {
			canvas.renderAll();
			syncCanvas();
		});
	} else {
		canvas.clear();
		syncCanvas();
	}
}

// Tema Kanvas (Blackboard vs Whiteboard)
function updateCanvasTheme(theme) {
	canvasTheme = theme;
	if (canvasTheme === "whiteboard") {
		canvasContainer.style.backgroundColor = "#ffffff";
		if (btnThemeCanvas) btnThemeCanvas.textContent = "🎨 Papan: Putih";
	} else {
		canvasContainer.style.backgroundColor = "#121212";
		if (btnThemeCanvas) btnThemeCanvas.textContent = "🎨 Papan: Hitam";
	}
	syncCanvas();
}

if (btnThemeCanvas) {
	btnThemeCanvas.addEventListener("click", () => {
		const newTheme = canvasTheme === "blackboard" ? "whiteboard" : "blackboard";
		updateCanvasTheme(newTheme);
	});
}

// Inisialisasi tema default blackboard
updateCanvasTheme("blackboard");

// ==========================================
// 8. TOOLBAR & ALAT GAMBAR LENGKAP
// ==========================================
const tools = {
	select: document.getElementById("tool-select"),
	pen: document.getElementById("tool-pen"),
	stabilo: document.getElementById("tool-stabilo"),
	laser: document.getElementById("tool-laser"),
	shapes: document.getElementById("tool-shapes"),
	text: document.getElementById("tool-text"),
	eraser: document.getElementById("tool-eraser"),
};
const colorPicker = document.getElementById("color-picker");
const brushSize = document.getElementById("brush-size");
const shapePickerMenu = document.getElementById("shape-picker-menu");

function setActiveTool(toolName) {
	Object.values(tools).forEach((btn) => {
		if (btn) btn.classList.remove("active");
	});
	if (tools[toolName]) tools[toolName].classList.add("active");
	currentMode = toolName;

	// Sembunyikan popup shapes jika bukan mode shapes
	if (toolName !== "shapes" && shapePickerMenu) {
		shapePickerMenu.classList.add("hidden");
	}
}

function applyBrushSettings() {
	if (!canvas.freeDrawingBrush) return;

	if (currentMode === "stabilo") {
		canvas.freeDrawingBrush.color = hexToRgba(selectedColor, 0.35);
		canvas.freeDrawingBrush.width = 24;
	} else {
		canvas.freeDrawingBrush.color = selectedColor;
		canvas.freeDrawingBrush.width = selectedStrokeWidth;
	}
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

// Event Listeners Tools
if (tools.select) {
	tools.select.addEventListener("click", () => {
		setActiveTool("select");
		canvas.isDrawingMode = false;
		setObjectsSelectable(true, true);
	});
}

if (tools.pen) {
	tools.pen.addEventListener("click", () => {
		setActiveTool("pen");
		canvas.isDrawingMode = true;
		applyBrushSettings();
		setObjectsSelectable(false, false);
	});
}

if (tools.stabilo) {
	tools.stabilo.addEventListener("click", () => {
		setActiveTool("stabilo");
		canvas.isDrawingMode = true;
		applyBrushSettings();
		setObjectsSelectable(false, false);
	});
}

if (tools.laser) {
	tools.laser.addEventListener("click", () => {
		setActiveTool("laser");
		canvas.isDrawingMode = false;
		setObjectsSelectable(false, false);
	});
}

if (tools.shapes) {
	tools.shapes.addEventListener("click", () => {
		setActiveTool("shapes");
		canvas.isDrawingMode = false;
		setObjectsSelectable(false, false);
		if (shapePickerMenu) {
			shapePickerMenu.classList.toggle("hidden");
		}
	});
}

if (tools.text) {
	tools.text.addEventListener("click", () => {
		setActiveTool("text");
		canvas.isDrawingMode = false;
		setObjectsSelectable(false, false);
	});
}

if (tools.eraser) {
	tools.eraser.addEventListener("click", () => {
		setActiveTool("eraser");
		canvas.isDrawingMode = false;
		setObjectsSelectable(false, true);
	});
}

// Menu Pemilih Bentuk (Shapes)
if (shapePickerMenu) {
	shapePickerMenu.querySelectorAll(".shape-option-btn").forEach((btn) => {
		btn.addEventListener("click", () => {
			shapePickerMenu.querySelectorAll(".shape-option-btn").forEach((b) => b.classList.remove("active"));
			btn.classList.add("active");
			currentShape = btn.getAttribute("data-shape");
			shapePickerMenu.classList.add("hidden");
		});
	});
}

// Palet Warna Cepat (Quick Swatches)
document.querySelectorAll(".color-swatches .swatch-btn").forEach((swatch) => {
	swatch.addEventListener("click", () => {
		document.querySelectorAll(".color-swatches .swatch-btn").forEach((s) => s.classList.remove("active"));
		swatch.classList.add("active");
		selectedColor = swatch.getAttribute("data-color");
		if (colorPicker) colorPicker.value = selectedColor;
		applyBrushSettings();

		// Ubah warna objek terpilih jika ada
		canvas.getActiveObjects().forEach((obj) => {
			if (obj.type === "i-text") obj.set("fill", selectedColor);
			else if (obj.stroke) obj.set("stroke", selectedColor);
		});
		canvas.renderAll();
		syncCanvas();
	});
});

if (colorPicker) {
	colorPicker.addEventListener("change", (e) => {
		selectedColor = e.target.value;
		document.querySelectorAll(".color-swatches .swatch-btn").forEach((s) => s.classList.remove("active"));
		applyBrushSettings();
		syncCanvas();
	});
}

// Preset Ketebalan Garis
document.querySelectorAll(".size-presets .size-btn").forEach((btn) => {
	btn.addEventListener("click", () => {
		document.querySelectorAll(".size-presets .size-btn").forEach((b) => b.classList.remove("active"));
		btn.classList.add("active");
		selectedStrokeWidth = parseInt(btn.getAttribute("data-size"), 10);
		if (brushSize) brushSize.value = selectedStrokeWidth;
		applyBrushSettings();
	});
});

// Zoom In & Out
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

// ==========================================
// 9. LOGIKA MENGGAMBAR BENTUK & LASER INSTAN
// ==========================================
let isDrawingShape = false;
let shapeStartPt = null;
let activeShapeObj = null;

// Throttling untuk event laser dan live-draw (Hemat CPU i3)
let lastLaserSent = 0;
let lastLiveDrawSent = 0;

function emitLaserPoint(ptr) {
	const now = Date.now();
	if (now - lastLaserSent > 30) {
		lastLaserSent = now;
		const normX = ptr.x / canvas.width;
		const normY = ptr.y / canvas.height;
		socket.emit("laser-point", { x: normX, y: normY });
	}
}

canvas.on("mouse:down", (options) => {
	const ptr = canvas.getPointer(options.e);

	// Mode Laser Pointer
	if (currentMode === "laser") {
		emitLaserPoint(ptr);
		return;
	}

	// Mode Text
	if (currentMode === "text" && !options.target) {
		const userText = prompt("Ketik teks poin khotbah:");
		if (userText && userText.trim() !== "") {
			const textObj = new fabric.IText(userText, {
				left: ptr.x,
				top: ptr.y,
				fill: selectedColor,
				fontSize: 36 / currentZoomCanvas,
				fontWeight: "bold",
			});
			canvas.add(textObj);
			saveHistory();
			syncCanvas();
		}
		tools.select.click();
		return;
	}

	// Mode Penghapus
	if (currentMode === "eraser") {
		const target = options.target || canvas.findTarget(options.e, false);
		if (target) {
			canvas.remove(target);
			hasErased = true;
			syncCanvas();
		}
		return;
	}

	// Mode Bentuk Cepat (Shapes)
	if (currentMode === "shapes") {
		isDrawingShape = true;
		shapeStartPt = ptr;

		if (currentShape === "line" || currentShape === "arrow") {
			activeShapeObj = new fabric.Line([ptr.x, ptr.y, ptr.x, ptr.y], {
				stroke: selectedColor,
				strokeWidth: selectedStrokeWidth,
				selectable: false,
			});
		} else if (currentShape === "rectangle") {
			activeShapeObj = new fabric.Rect({
				left: ptr.x,
				top: ptr.y,
				width: 0,
				height: 0,
				fill: "transparent",
				stroke: selectedColor,
				strokeWidth: selectedStrokeWidth,
				selectable: false,
			});
		} else if (currentShape === "circle") {
			activeShapeObj = new fabric.Ellipse({
				left: ptr.x,
				top: ptr.y,
				rx: 0,
				ry: 0,
				fill: "transparent",
				stroke: selectedColor,
				strokeWidth: selectedStrokeWidth,
				selectable: false,
			});
		}

		if (activeShapeObj) canvas.add(activeShapeObj);
		return;
	}

	// Live Drawing Sync ke Proyektor
	if (canvas.isDrawingMode) {
		socket.emit("live-draw", {
			x: ptr.x,
			y: ptr.y,
			color: canvas.freeDrawingBrush.color,
			width: canvas.freeDrawingBrush.width,
			isStart: true,
		});
	}
});

canvas.on("mouse:move", (options) => {
	const ptr = canvas.getPointer(options.e);

	// Laser move
	if (currentMode === "laser" && (options.e.buttons === 1 || options.e.touches)) {
		emitLaserPoint(ptr);
		return;
	}

	// Eraser move
	if (currentMode === "eraser" && (options.e.buttons === 1 || options.e.touches)) {
		const target = options.target || canvas.findTarget(options.e, false);
		if (target) {
			canvas.remove(target);
			hasErased = true;
			syncCanvas();
		}
		return;
	}

	// Menggambar Bentuk (Drag to size)
	if (isDrawingShape && activeShapeObj) {
		if (currentShape === "line" || currentShape === "arrow") {
			activeShapeObj.set({ x2: ptr.x, y2: ptr.y });
		} else if (currentShape === "rectangle") {
			activeShapeObj.set({
				left: Math.min(shapeStartPt.x, ptr.x),
				top: Math.min(shapeStartPt.y, ptr.y),
				width: Math.abs(ptr.x - shapeStartPt.x),
				height: Math.abs(ptr.y - shapeStartPt.y),
			});
		} else if (currentShape === "circle") {
			activeShapeObj.set({
				left: Math.min(shapeStartPt.x, ptr.x),
				top: Math.min(shapeStartPt.y, ptr.y),
				rx: Math.abs(ptr.x - shapeStartPt.x) / 2,
				ry: Math.abs(ptr.y - shapeStartPt.y) / 2,
			});
		}
		canvas.requestRenderAll();
		return;
	}

	// Live draw stream
	if (canvas.isDrawingMode && (options.e.buttons === 1 || options.e.touches)) {
		const now = Date.now();
		if (now - lastLiveDrawSent > 25) {
			lastLiveDrawSent = now;
			socket.emit("live-draw", {
				x: ptr.x,
				y: ptr.y,
				color: canvas.freeDrawingBrush.color,
				width: canvas.freeDrawingBrush.width,
				isStart: false,
			});
		}
	}
});

canvas.on("mouse:up", (options) => {
	if (currentMode === "laser") {
		socket.emit("laser-end");
		return;
	}

	if (canvas.isDrawingMode) {
		socket.emit("live-draw-end");
	}

	if (isDrawingShape && activeShapeObj) {
		const ptr = canvas.getPointer(options.e);

		// Jika Panah, tambahkan kepala panah
		if (currentShape === "arrow") {
			const dx = ptr.x - shapeStartPt.x;
			const dy = ptr.y - shapeStartPt.y;
			const angle = Math.atan2(dy, dx);
			const headLength = 15;

			const head = new fabric.Triangle({
				left: ptr.x,
				top: ptr.y,
				originX: "center",
				originY: "center",
				angle: (angle * 180) / Math.PI + 90,
				width: headLength,
				height: headLength,
				fill: selectedColor,
				selectable: false,
			});
			canvas.add(head);
		}

		isDrawingShape = false;
		shapeStartPt = null;
		activeShapeObj = null;
		saveHistory();
		syncCanvas();
	}

	if (hasErased) {
		saveHistory();
		hasErased = false;
	}
});

// ==========================================
// 10. GESTUR DUA JARI (ZOOM & PAN KANVAS)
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
		(e) => {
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
		(e) => {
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

	upperCanvas.addEventListener("touchend", (e) => {
		if (isGesturing && e.touches.length < 2) {
			isGesturing = false;
			gestureJustEnded = true;
			setTimeout(() => (gestureJustEnded = false), 300);
			if (currentMode === "pen" || currentMode === "stabilo") {
				canvas.isDrawingMode = true;
			}
		}
	});
}, 1000);

// ==========================================
// 11. SISTEM RIWAYAT (UNDO/REDO) & SYNC KANVAS
// ==========================================
let canvasHistory = [];
let historyStep = -1;
let isHistoryAction = false;
let hasErased = false;

function saveHistory() {
	if (isHistoryAction) return;

	if (historyStep < canvasHistory.length - 1) {
		canvasHistory = canvasHistory.slice(0, historyStep + 1);
	}

	canvasHistory.push(JSON.stringify(canvas.toJSON()));
	historyStep++;

	if (canvasHistory.length > 50) {
		canvasHistory.shift();
		historyStep--;
	}
}

document.getElementById("btn-undo").addEventListener("click", () => {
	if (historyStep > 0) {
		isHistoryAction = true;
		historyStep--;
		canvas.loadFromJSON(canvasHistory[historyStep], () => {
			canvas.renderAll();
			syncCanvas();
			isHistoryAction = false;
		});
	}
});

document.getElementById("btn-redo").addEventListener("click", () => {
	if (historyStep < canvasHistory.length - 1) {
		isHistoryAction = true;
		historyStep++;
		canvas.loadFromJSON(canvasHistory[historyStep], () => {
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
		bgTheme: canvasTheme,
	});
}

canvas.on("path:created", (e) => {
	if (gestureJustEnded) {
		canvas.remove(e.path);
	} else {
		saveHistory();
	}
	syncCanvas();
});

canvas.on("object:modified", () => {
	saveHistory();
	syncCanvas();
});

canvas.on("object:moving", syncCanvas);
canvas.on("object:scaling", syncCanvas);

document.getElementById("btn-show-canvas").addEventListener("click", () => {
	socket.emit("change-screen", { mode: "canvas" });
	syncCanvas();
});

document.getElementById("btn-clear-canvas").addEventListener("click", () => {
	canvas.clear();
	saveHistory();
	socket.emit("canvas-clear");
});

// ==========================================
// 12. INITIAL RUN
// ==========================================
fetchAlkitab();
applyBrushSettings();
setTimeout(() => saveHistory(), 1000);
