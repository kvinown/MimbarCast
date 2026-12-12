import { socket } from "./socket.js";
import { remoteState } from "./state.js";
import { openConfirmModal, showToast } from "./ui.js";

if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions) {
	window.pdfjsLib.GlobalWorkerOptions.workerSrc = "/vendor/pdfjs/pdf.worker.min.js";
}

let viewedMaterial = null;
let viewedContent = null;
let contentReqSeq = 0;

let viewState = {
	page: 1,
	totalPages: 1,
	sheetIndex: 0,
	scrollPercent: 0,
	scrollLeftPercent: 0,
	fontScale: 100,
};

let isLaserActive = false;
let isDrawingLaser = false;
let lastLaserEmitAt = 0;
let isRestoringScroll = false;
let scrollThrottleTimer = null;
let lastScrollEmitAt = 0;
let resizePdfTimer = null;

let remotePdfDoc = null;
let remotePdfUrl = null;
let remotePdfRenderTask = null;
let remotePdfPageSeq = 0;

function getMatEls() {
	return {
		sidebar: document.getElementById("materials-sidebar"),
		btnToggleSidebar: document.getElementById("btn-toggle-materials-sidebar"),
		btnUpload: document.getElementById("btn-remote-upload-material"),
		btnRefresh: document.getElementById("btn-remote-refresh-materials"),
		fileInput: document.getElementById("remote-material-file-input"),
		progressWrap: document.getElementById("remote-upload-progress"),
		progressFill: document.getElementById("remote-upload-progress-fill"),
		progressText: document.getElementById("remote-upload-progress-text"),
		listEl: document.getElementById("remote-materials-list"),
		liveBadge: document.getElementById("material-live-badge"),
		btnProject: document.getElementById("btn-material-project"),
		pageControls: document.getElementById("material-page-controls"),
		btnPrev: document.getElementById("btn-mat-prev"),
		pageInput: document.getElementById("mat-page-input"),
		pageTotal: document.getElementById("mat-page-total"),
		btnNext: document.getElementById("btn-mat-next"),
		sheetControls: document.getElementById("material-sheet-controls"),
		sheetSelect: document.getElementById("mat-sheet-select"),
		fontControls: document.getElementById("material-font-controls"),
		btnFontDec: document.getElementById("btn-mat-font-dec"),
		fontLabel: document.getElementById("mat-font-label"),
		btnFontInc: document.getElementById("btn-mat-font-inc"),
		btnLaser: document.getElementById("btn-mat-laser"),
		noticeEl: document.getElementById("remote-material-notice"),
		viewportEl: document.getElementById("remote-material-viewport"),
		emptyEl: document.getElementById("remote-material-empty"),
		fitEl: document.getElementById("remote-material-fit"),
		pdfCanvas: document.getElementById("remote-pdf-canvas"),
		imgEl: document.getElementById("remote-material-img"),
		pptxCard: document.getElementById("remote-pptx-card"),
		scrollEl: document.getElementById("remote-material-scroll"),
		docxView: document.getElementById("remote-docx-view"),
		excelView: document.getElementById("remote-excel-view"),
	};
}

function getKindIcon(kind) {
	if (kind === "pdf") return "📕";
	if (kind === "image") return "🖼️";
	if (kind === "docx") return "📘";
	if (kind === "xlsx") return "📗";
	if (kind === "pptx") return "📙";
	return "📄";
}

function formatBytes(bytes) {
	const num = Number(bytes) || 0;
	if (num < 1024) return `${num} B`;
	if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
	return `${(num / (1024 * 1024)).toFixed(1)} MB`;
}

function isProjectorShowingMaterialMode() {
	return Boolean(
		remoteState.pendingServerScreenState &&
			remoteState.pendingServerScreenState.mode === "material" &&
			remoteState.projectedMaterialState.materialId
	);
}

function isViewingProjectedFile() {
	return Boolean(
		viewedMaterial &&
			isProjectorShowingMaterialMode() &&
			remoteState.projectedMaterialState.materialId === viewedMaterial.id
	);
}

function setLaserMode(active) {
	const { btnLaser, viewportEl } = getMatEls();
	isLaserActive = Boolean(active);
	if (!isLaserActive) {
		isDrawingLaser = false;
		socket.emit("material-laser-end");
	}
	if (btnLaser) btnLaser.classList.toggle("active", isLaserActive);
	if (viewportEl) viewportEl.classList.toggle("laser-armed", isLaserActive);
}

function getActiveRemoteLaserElement() {
	const { pdfCanvas, imgEl, pptxCard, docxView, scrollEl } = getMatEls();
	if (!viewedContent) return null;
	if (viewedContent.kind === "pdf" || (viewedContent.kind === "pptx" && viewedContent.renderMode === "pdf")) {
		return pdfCanvas && !pdfCanvas.classList.contains("hidden") ? pdfCanvas : null;
	}
	if (viewedContent.kind === "image") {
		return imgEl && !imgEl.classList.contains("hidden") ? imgEl : null;
	}
	if (viewedContent.kind === "pptx") {
		return pptxCard && !pptxCard.classList.contains("hidden") ? pptxCard : null;
	}
	if (viewedContent.kind === "docx") {
		return docxView && !docxView.classList.contains("hidden") ? docxView : null;
	}
	if (viewedContent.kind === "xlsx") {
		return scrollEl && !scrollEl.classList.contains("hidden") ? scrollEl : null;
	}
	return null;
}

function updateMaterialToolbarUI() {
	const {
		liveBadge,
		btnProject,
		pageControls,
		pageInput,
		pageTotal,
		sheetControls,
		fontControls,
		fontLabel,
		btnLaser,
		noticeEl,
	} = getMatEls();

	const hasDoc = Boolean(viewedMaterial && viewedContent);
	const isLive = isViewingProjectedFile();

	if (liveBadge) {
		liveBadge.classList.toggle("live", isLive);
		liveBadge.classList.toggle("private", !isLive);
		liveBadge.textContent = isLive ? "🟢 Tayang di Proyektor" : "🔒 Pratinjau Pribadi";
	}

	if (btnProject) {
		btnProject.disabled = !viewedMaterial;
		btnProject.classList.toggle("stop-mode", isLive);
		btnProject.textContent = isLive ? "⏹️ Hentikan Tayang" : "📺 Tampilkan ke Proyektor";
	}

	if (btnLaser) {
		btnLaser.classList.toggle("hidden", !hasDoc);
		if (!isLive && isLaserActive) {
			setLaserMode(false);
		}
	}

	const isPdfOrSlides =
		hasDoc &&
		(viewedContent.kind === "pdf" ||
			viewedContent.kind === "pptx");
	if (pageControls) pageControls.classList.toggle("hidden", !isPdfOrSlides);
	if (pageInput) pageInput.value = String(viewState.page);
	if (pageTotal) pageTotal.textContent = `/ ${viewState.totalPages}`;

	const isXlsx = hasDoc && viewedContent.kind === "xlsx" && Array.isArray(viewedContent.sheets);
	if (sheetControls) sheetControls.classList.toggle("hidden", !isXlsx);

	const supportsFont = hasDoc && (viewedContent.kind === "docx" || viewedContent.kind === "xlsx" || (viewedContent.kind === "pptx" && viewedContent.renderMode === "slides"));
	if (fontControls) fontControls.classList.toggle("hidden", !supportsFont);
	if (fontLabel) fontLabel.textContent = `${viewState.fontScale}%`;

	if (noticeEl) {
		let msg = "";
		if (hasDoc && viewedContent.kind === "pptx" && viewedContent.notice) {
			msg = viewedContent.notice;
		} else if (isXlsx) {
			const sheet = viewedContent.sheets[viewState.sheetIndex];
			if (sheet && (sheet.truncatedRows || sheet.truncatedCols)) {
				msg = "⚠️ Sheet sangat besar: pratinjau dibatasi maks 500 baris × 40 kolom agar tetap ringan.";
			}
		}
		noticeEl.textContent = msg;
		noticeEl.classList.toggle("hidden", !msg);
	}
}

function renderMaterialsList() {
	const { listEl } = getMatEls();
	if (!listEl) return;
	listEl.textContent = "";

	const items = Array.isArray(remoteState.materialsList) ? remoteState.materialsList : [];
	if (items.length === 0) {
		const emptyLi = document.createElement("li");
		emptyLi.className = "materials-empty-item";
		emptyLi.textContent = "Belum ada materi. Tekan ⬆️ Upload untuk menambah file.";
		listEl.appendChild(emptyLi);
		return;
	}

	const projectedId = isProjectorShowingMaterialMode() ? remoteState.projectedMaterialState.materialId : null;

	items.forEach((item) => {
		const li = document.createElement("li");
		li.className = "material-list-item";
		if (viewedMaterial && viewedMaterial.id === item.id) li.classList.add("selected");
		if (projectedId && projectedId === item.id) li.classList.add("projected");

		const mainBtn = document.createElement("div");
		mainBtn.className = "material-item-main";

		const titleDiv = document.createElement("div");
		titleDiv.className = "material-item-name";
		titleDiv.textContent = `${getKindIcon(item.kind)} ${item.name}`;

		const metaDiv = document.createElement("div");
		metaDiv.className = "material-item-meta";
		metaDiv.textContent = `${item.kind.toUpperCase()} • ${formatBytes(item.size)}`;
		if (projectedId === item.id) {
			const liveSpan = document.createElement("span");
			liveSpan.className = "material-item-live-tag";
			liveSpan.textContent = "🟢 Tayang";
			metaDiv.appendChild(document.createTextNode(" "));
			metaDiv.appendChild(liveSpan);
		}

		mainBtn.appendChild(titleDiv);
		mainBtn.appendChild(metaDiv);

		const delBtn = document.createElement("button");
		delBtn.className = "material-item-del";
		delBtn.title = `Hapus ${item.name}`;
		delBtn.textContent = "🗑️";
		delBtn.addEventListener("click", async (e) => {
			e.stopPropagation();
			const ok = await openConfirmModal({
				title: "🗑️ Hapus File Materi",
				message: `Hapus "${item.name}" dari folder lokal laptop?`,
				confirmLabel: "Ya, Hapus",
			});
			if (!ok) return;

			try {
				const res = await fetch(`/api/materials/${encodeURIComponent(item.id)}`, { method: "DELETE" });
				const data = await res.json().catch(() => ({}));
				if (!res.ok) {
					showToast(data.error || "Gagal menghapus materi.", "error");
					return;
				}
				showToast(`🗑️ Materi dihapus: ${item.name}`, "info");
				if (viewedMaterial && viewedMaterial.id === item.id) {
					clearPreviewToEmpty();
				}
			} catch (_) {
				showToast("Gagal terhubung ke server saat menghapus.", "error");
			}
		});

		li.addEventListener("click", () => openMaterialPreview(item));
		li.appendChild(mainBtn);
		li.appendChild(delBtn);
		listEl.appendChild(li);
	});
}

function hidePreviewStages() {
	const { emptyEl, fitEl, pdfCanvas, imgEl, pptxCard, scrollEl, docxView, excelView } = getMatEls();
	if (emptyEl) emptyEl.classList.add("hidden");
	if (fitEl) fitEl.classList.add("hidden");
	if (pdfCanvas) pdfCanvas.classList.add("hidden");
	if (imgEl) imgEl.classList.add("hidden");
	if (pptxCard) pptxCard.classList.add("hidden");
	if (scrollEl) scrollEl.classList.add("hidden");
	if (docxView) docxView.classList.add("hidden");
	if (excelView) excelView.classList.add("hidden");
}

function clearPreviewToEmpty() {
	viewedMaterial = null;
	viewedContent = null;
	setLaserMode(false);
	hidePreviewStages();
	const { emptyEl } = getMatEls();
	if (emptyEl) emptyEl.classList.remove("hidden");
	renderMaterialsList();
	updateMaterialToolbarUI();
	if (window.innerWidth <= 767) {
		const { sidebar } = getMatEls();
		if (sidebar) sidebar.classList.add("collapsed");
	}
}

async function ensureRemotePdfDocument(url) {
	if (!window.pdfjsLib) {
		throw new Error("Library PDF lokal belum termuat.");
	}
	if (remotePdfDoc && remotePdfUrl === url) return remotePdfDoc;

	if (remotePdfRenderTask) {
		try {
			remotePdfRenderTask.cancel();
		} catch (_) {}
		remotePdfRenderTask = null;
	}
	if (remotePdfDoc) {
		try {
			await remotePdfDoc.destroy();
		} catch (_) {}
		remotePdfDoc = null;
		remotePdfUrl = null;
	}

	const task = window.pdfjsLib.getDocument(url);
	const doc = await task.promise;
	remotePdfDoc = doc;
	remotePdfUrl = url;
	viewState.totalPages = doc.numPages || 1;
	viewState.page = Math.max(1, Math.min(viewState.totalPages, viewState.page));
	updateMaterialToolbarUI();
	return doc;
}

async function renderRemotePdfPage(requestedPage) {
	const { fitEl, pdfCanvas } = getMatEls();
	if (!remotePdfDoc || !fitEl || !pdfCanvas) return;
	const seq = ++remotePdfPageSeq;

	if (remotePdfRenderTask) {
		try {
			remotePdfRenderTask.cancel();
		} catch (_) {}
		remotePdfRenderTask = null;
	}

	const pageNum = Math.max(1, Math.min(remotePdfDoc.numPages || 1, Number(requestedPage) || 1));
	viewState.page = pageNum;
	const page = await remotePdfDoc.getPage(pageNum);
	if (seq !== remotePdfPageSeq) return;

	const availW = Math.max(200, (fitEl.clientWidth || 640) - 20);
	const availH = Math.max(180, (fitEl.clientHeight || 420) - 20);
	const unscaled = page.getViewport({ scale: 1 });
	const fitScale = Math.min(availW / unscaled.width, availH / unscaled.height);
	const viewport = page.getViewport({ scale: fitScale });

	const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
	pdfCanvas.width = Math.max(1, Math.floor(viewport.width * dpr));
	pdfCanvas.height = Math.max(1, Math.floor(viewport.height * dpr));
	pdfCanvas.style.width = `${Math.floor(viewport.width)}px`;
	pdfCanvas.style.height = `${Math.floor(viewport.height)}px`;

	const ctx = pdfCanvas.getContext("2d");
	ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

	const task = page.render({ canvasContext: ctx, viewport });
	remotePdfRenderTask = task;
	try {
		await task.promise;
	} catch (err) {
		if (err && err.name === "RenderingCancelledException") return;
		throw err;
	} finally {
		if (remotePdfRenderTask === task) remotePdfRenderTask = null;
	}
	updateMaterialToolbarUI();
}

function renderRemotePptxSlide() {
	const { fitEl, pptxCard } = getMatEls();
	if (!fitEl || !pptxCard || !viewedContent) return;
	const slidesList = Array.isArray(viewedContent.slides) ? viewedContent.slides : [];
	viewState.totalPages = Math.max(1, slidesList.length);
	viewState.page = Math.max(1, Math.min(viewState.totalPages, viewState.page));

	pptxCard.textContent = "";
	if (slidesList.length === 0) {
		pptxCard.textContent = "Presentasi tidak memiliki slide.";
		fitEl.classList.remove("hidden");
		pptxCard.classList.remove("hidden");
		updateMaterialToolbarUI();
		return;
	}

	const slide = slidesList[viewState.page - 1];
	pptxCard.style.fontSize = `${Math.round((viewState.fontScale || 100) * 0.16)}px`;

	const badge = document.createElement("div");
	badge.className = "remote-pptx-badge";
	badge.textContent = `Slide ${viewState.page} / ${slidesList.length}`;
	pptxCard.appendChild(badge);

	if (slide.title) {
		const h = document.createElement("h3");
		h.className = "remote-pptx-title";
		h.textContent = slide.title;
		pptxCard.appendChild(h);
	}

	if (Array.isArray(slide.bullets) && slide.bullets.length > 0) {
		const ul = document.createElement("ul");
		ul.className = "remote-pptx-bullets";
		slide.bullets.forEach((b) => {
			const li = document.createElement("li");
			li.textContent = b;
			ul.appendChild(li);
		});
		pptxCard.appendChild(ul);
	}

	if (Array.isArray(slide.images) && slide.images.length > 0) {
		const grid = document.createElement("div");
		grid.className = "remote-pptx-images";
		slide.images.forEach((src) => {
			const im = document.createElement("img");
			im.src = src;
			im.alt = slide.title || "Gambar slide";
			grid.appendChild(im);
		});
		pptxCard.appendChild(grid);
	}

	fitEl.classList.remove("hidden");
	pptxCard.classList.remove("hidden");
	updateMaterialToolbarUI();
}

function renderRemoteExcelSheet() {
	const { scrollEl, excelView, sheetSelect } = getMatEls();
	if (!scrollEl || !excelView || !viewedContent) return;
	const sheets = Array.isArray(viewedContent.sheets) ? viewedContent.sheets : [];

	if (sheetSelect) {
		sheetSelect.textContent = "";
		sheets.forEach((sh, idx) => {
			const opt = document.createElement("option");
			opt.value = String(idx);
			opt.textContent = sh.name;
			sheetSelect.appendChild(opt);
		});
		viewState.sheetIndex = Math.max(0, Math.min(Math.max(0, sheets.length - 1), viewState.sheetIndex));
		sheetSelect.value = String(viewState.sheetIndex);
	}

	excelView.textContent = "";
	if (sheets.length === 0) {
		excelView.textContent = "File Excel kosong.";
		scrollEl.classList.remove("hidden");
		excelView.classList.remove("hidden");
		updateMaterialToolbarUI();
		return;
	}

	const sheet = sheets[viewState.sheetIndex];
	excelView.style.fontSize = `${Math.round(14 * ((viewState.fontScale || 100) / 100))}px`;

	const table = document.createElement("table");
	table.className = "remote-excel-table";
	const tbody = document.createElement("tbody");

	(sheet.rows || []).forEach((row, rIdx) => {
		const tr = document.createElement("tr");
		if (rIdx === 0) tr.className = "remote-excel-head-row";
		row.forEach((val) => {
			const cell = document.createElement(rIdx === 0 ? "th" : "td");
			cell.textContent = val;
			tr.appendChild(cell);
		});
		tbody.appendChild(tr);
	});
	table.appendChild(tbody);
	excelView.appendChild(table);

	scrollEl.classList.remove("hidden");
	excelView.classList.remove("hidden");
	updateMaterialToolbarUI();

	requestAnimationFrame(() => {
		isRestoringScroll = true;
		const maxTop = scrollEl.scrollHeight - scrollEl.clientHeight;
		const maxLeft = scrollEl.scrollWidth - scrollEl.clientWidth;
		scrollEl.scrollTop = maxTop > 0 ? maxTop * (viewState.scrollPercent || 0) : 0;
		scrollEl.scrollLeft = maxLeft > 0 ? maxLeft * (viewState.scrollLeftPercent || 0) : 0;
		setTimeout(() => {
			isRestoringScroll = false;
		}, 40);
	});
}

function renderRemoteDocx(skipHtmlReplace = false) {
	const { scrollEl, docxView } = getMatEls();
	if (!scrollEl || !docxView || !viewedContent) return;
	if (!skipHtmlReplace) {
		docxView.innerHTML = viewedContent.html || "<p>Dokumen kosong.</p>";
	}
	docxView.style.fontSize = `${Math.round(17 * ((viewState.fontScale || 100) / 100))}px`;
	scrollEl.classList.remove("hidden");
	docxView.classList.remove("hidden");
	updateMaterialToolbarUI();

	requestAnimationFrame(() => {
		isRestoringScroll = true;
		const maxTop = scrollEl.scrollHeight - scrollEl.clientHeight;
		scrollEl.scrollTop = maxTop > 0 ? maxTop * (viewState.scrollPercent || 0) : 0;
		setTimeout(() => {
			isRestoringScroll = false;
		}, 40);
	});
}

async function renderViewedContent() {
	if (!viewedContent) return;
	const { fitEl, pdfCanvas, imgEl } = getMatEls();
	hidePreviewStages();

	if (viewedContent.kind === "pdf" || (viewedContent.kind === "pptx" && viewedContent.renderMode === "pdf")) {
		const url = viewedContent.kind === "pdf" ? viewedContent.rawUrl : viewedContent.pdfUrl;
		fitEl.classList.remove("hidden");
		pdfCanvas.classList.remove("hidden");
		try {
			await ensureRemotePdfDocument(url);
			await renderRemotePdfPage(viewState.page);
		} catch (err) {
			showToast(`Gagal merender PDF: ${err.message}`, "error");
		}
		return;
	}

	if (viewedContent.kind === "image") {
		viewState.totalPages = 1;
		viewState.page = 1;
		imgEl.src = viewedContent.rawUrl;
		fitEl.classList.remove("hidden");
		imgEl.classList.remove("hidden");
		updateMaterialToolbarUI();
		return;
	}

	if (viewedContent.kind === "pptx") {
		renderRemotePptxSlide();
		return;
	}

	if (viewedContent.kind === "docx") {
		renderRemoteDocx(false);
		return;
	}

	if (viewedContent.kind === "xlsx") {
		renderRemoteExcelSheet();
	}
}

async function openMaterialPreview(item) {
	if (!item) return;
	const seq = ++contentReqSeq;
	setLaserMode(false);
	viewedMaterial = item;

	// Jika kebetulan membuka file yang memang sedang tayang, ikuti posisinya
	if (isProjectorShowingMaterialMode() && remoteState.projectedMaterialState.materialId === item.id) {
		viewState = {
			page: remoteState.projectedMaterialState.page || 1,
			totalPages: 1,
			sheetIndex: remoteState.projectedMaterialState.sheetIndex || 0,
			scrollPercent: remoteState.projectedMaterialState.scrollPercent || 0,
			scrollLeftPercent: remoteState.projectedMaterialState.scrollLeftPercent || 0,
			fontScale: remoteState.projectedMaterialState.fontScale || 100,
		};
	} else {
		viewState = {
			page: 1,
			totalPages: 1,
			sheetIndex: 0,
			scrollPercent: 0,
			scrollLeftPercent: 0,
			fontScale: 100,
		};
	}

	renderMaterialsList();
	updateMaterialToolbarUI();
	if (window.innerWidth <= 767) {
		const { sidebar } = getMatEls();
		if (sidebar) sidebar.classList.add("collapsed");
	}

	try {
		const res = await fetch(`/api/materials/${encodeURIComponent(item.id)}/content`);
		const data = await res.json();
		if (seq !== contentReqSeq) return;
		if (!res.ok || !data || data.error) {
			throw new Error((data && (data.detail || data.error)) || "Gagal memuat file materi.");
		}
		viewedContent = data;
		await renderViewedContent();
	} catch (error) {
		if (seq !== contentReqSeq) return;
		showToast(`❌ ${error.message || "Gagal membuka materi."}`, "error");
	}
}

function emitLiveControlIfProjected(patch) {
	if (!isViewingProjectedFile() || !viewedMaterial) return;
	socket.emit("material-control", {
		materialId: viewedMaterial.id,
		...patch,
	});
}

function goToMaterialPage(nextPage) {
	if (!viewedContent) return;
	const clamped = Math.max(1, Math.min(viewState.totalPages || 1, Math.round(Number(nextPage) || 1)));
	if (clamped === viewState.page) return;
	viewState.page = clamped;

	if (viewedContent.kind === "pdf" || (viewedContent.kind === "pptx" && viewedContent.renderMode === "pdf")) {
		renderRemotePdfPage(viewState.page);
	} else if (viewedContent.kind === "pptx") {
		renderRemotePptxSlide();
	} else {
		updateMaterialToolbarUI();
	}
	emitLiveControlIfProjected({ page: viewState.page });
}

function uploadMaterialFromRemote(file) {
	if (!file) return;
	const { progressWrap, progressFill, progressText } = getMatEls();
	if (progressWrap) progressWrap.classList.remove("hidden");
	if (progressFill) progressFill.style.width = "0%";
	if (progressText) progressText.textContent = "0%";

	const formData = new FormData();
	formData.append("file", file);

	const xhr = new XMLHttpRequest();
	xhr.open("POST", "/api/materials/upload", true);
	xhr.upload.onprogress = (ev) => {
		if (!ev.lengthComputable) return;
		const pct = Math.min(100, Math.round((ev.loaded / ev.total) * 100));
		if (progressFill) progressFill.style.width = `${pct}%`;
		if (progressText) progressText.textContent = `${pct}%`;
	};
	xhr.onload = async () => {
		if (progressWrap) {
			setTimeout(() => progressWrap.classList.add("hidden"), 600);
		}
		let parsed = null;
		try {
			parsed = JSON.parse(xhr.responseText);
		} catch (_) {}

		if (xhr.status >= 200 && xhr.status < 300 && parsed && parsed.material) {
			showToast(`✅ Berhasil diupload: ${parsed.material.name}`, "success");
			await fetchMaterialsList();
			openMaterialPreview(parsed.material);
		} else {
			showToast(`❌ ${(parsed && parsed.error) || "Gagal mengupload file."}`, "error");
		}
	};
	xhr.onerror = () => {
		if (progressWrap) progressWrap.classList.add("hidden");
		showToast("❌ Koneksi terputus saat mengupload file.", "error");
	};
	xhr.send(formData);
}

async function fetchMaterialsList() {
	try {
		const res = await fetch("/api/materials");
		const data = await res.json();
		if (res.ok && data && Array.isArray(data.materials)) {
			remoteState.materialsList = data.materials;
			renderMaterialsList();
			updateMaterialToolbarUI();
		}
	} catch (_) {}
}

export function onMaterialsTabEntered() {
	if (window.innerWidth <= 767) {
		const { sidebar } = getMatEls();
		if (sidebar) sidebar.classList.add("collapsed");
	}
	fetchMaterialsList();
	if (!viewedMaterial && isProjectorShowingMaterialMode()) {
		const activeItem = remoteState.materialsList.find(
			(m) => m.id === remoteState.projectedMaterialState.materialId
		);
		if (activeItem) {
			openMaterialPreview(activeItem);
		}
	} else if (viewedContent && (viewedContent.kind === "pdf" || (viewedContent.kind === "pptx" && viewedContent.renderMode === "pdf"))) {
		requestAnimationFrame(() => renderRemotePdfPage(viewState.page));
	}
}

export function initMaterials() {
	const {
		sidebar,
		btnToggleSidebar,
		btnUpload,
		btnRefresh,
		fileInput,
		btnProject,
		btnPrev,
		pageInput,
		btnNext,
		sheetSelect,
		btnFontDec,
		btnFontInc,
		btnLaser,
		viewportEl,
		scrollEl,
	} = getMatEls();

	if (btnToggleSidebar && sidebar) {
		btnToggleSidebar.addEventListener("click", () => {
			sidebar.classList.toggle("collapsed");
			if (viewedContent && (viewedContent.kind === "pdf" || (viewedContent.kind === "pptx" && viewedContent.renderMode === "pdf"))) {
				setTimeout(() => renderRemotePdfPage(viewState.page), 180);
			}
		});
	}

	if (btnUpload && fileInput) {
		btnUpload.addEventListener("click", () => {
			fileInput.value = "";
			fileInput.click();
		});
		fileInput.addEventListener("change", () => {
			if (fileInput.files && fileInput.files[0]) {
				uploadMaterialFromRemote(fileInput.files[0]);
			}
		});
	}

	if (btnRefresh) {
		btnRefresh.addEventListener("click", () => {
			fetchMaterialsList();
			showToast("Daftar materi diperbarui.", "info");
		});
	}

	if (btnProject) {
		btnProject.addEventListener("click", () => {
			if (!viewedMaterial) return;
			if (isViewingProjectedFile()) {
				setLaserMode(false);
				socket.emit("material-stop");
				showToast("Tayangan materi dihentikan.", "info");
				return;
			}
			socket.emit("material-project", {
				materialId: viewedMaterial.id,
				page: viewState.page,
				sheetIndex: viewState.sheetIndex,
				scrollPercent: viewState.scrollPercent,
				scrollLeftPercent: viewState.scrollLeftPercent,
				fontScale: viewState.fontScale,
			});
			showToast(`📺 Menampilkan ${viewedMaterial.name} ke proyektor`, "success");
		});
	}

	if (btnPrev) btnPrev.addEventListener("click", () => goToMaterialPage(viewState.page - 1));
	if (btnNext) btnNext.addEventListener("click", () => goToMaterialPage(viewState.page + 1));
	if (pageInput) {
		pageInput.addEventListener("change", () => goToMaterialPage(pageInput.value));
		pageInput.addEventListener("keydown", (e) => {
			if (e.key === "Enter") {
				e.preventDefault();
				goToMaterialPage(pageInput.value);
			}
		});
	}

	if (sheetSelect) {
		sheetSelect.addEventListener("change", () => {
			viewState.sheetIndex = Number(sheetSelect.value) || 0;
			viewState.scrollPercent = 0;
			viewState.scrollLeftPercent = 0;
			renderRemoteExcelSheet();
			emitLiveControlIfProjected({
				sheetIndex: viewState.sheetIndex,
				scrollPercent: 0,
				scrollLeftPercent: 0,
			});
		});
	}

	const changeFontScale = (delta) => {
		const next = Math.max(60, Math.min(200, viewState.fontScale + delta));
		if (next === viewState.fontScale) return;
		viewState.fontScale = next;
		if (viewedContent && viewedContent.kind === "docx") {
			renderRemoteDocx(true);
		} else if (viewedContent && viewedContent.kind === "xlsx") {
			renderRemoteExcelSheet();
		} else if (viewedContent && viewedContent.kind === "pptx") {
			renderRemotePptxSlide();
		} else {
			updateMaterialToolbarUI();
		}
		emitLiveControlIfProjected({ fontScale: viewState.fontScale });
	};
	if (btnFontDec) btnFontDec.addEventListener("click", () => changeFontScale(-10));
	if (btnFontInc) btnFontInc.addEventListener("click", () => changeFontScale(10));

	if (btnLaser) {
		btnLaser.addEventListener("click", () => {
			if (!isViewingProjectedFile()) {
				showToast("Tekan 'Tampilkan ke Proyektor' dulu agar laser muncul di layar jemaat.", "warning");
				return;
			}
			setLaserMode(!isLaserActive);
		});
	}

	if (scrollEl) {
		const emitScrollNow = () => {
			if (isRestoringScroll || !viewedMaterial) return;
			const maxTop = scrollEl.scrollHeight - scrollEl.clientHeight;
			const maxLeft = scrollEl.scrollWidth - scrollEl.clientWidth;
			const pctTop = maxTop > 0 ? Math.max(0, Math.min(1, scrollEl.scrollTop / maxTop)) : 0;
			const pctLeft = maxLeft > 0 ? Math.max(0, Math.min(1, scrollEl.scrollLeft / maxLeft)) : 0;
			viewState.scrollPercent = pctTop;
			viewState.scrollLeftPercent = pctLeft;
			lastScrollEmitAt = Date.now();
			emitLiveControlIfProjected({
				scrollPercent: pctTop,
				scrollLeftPercent: pctLeft,
			});
		};

		scrollEl.addEventListener("scroll", () => {
			if (isRestoringScroll) return;
			const now = Date.now();
			const elapsed = now - lastScrollEmitAt;
			if (elapsed >= 50) {
				if (scrollThrottleTimer) {
					clearTimeout(scrollThrottleTimer);
					scrollThrottleTimer = null;
				}
				emitScrollNow();
			} else if (!scrollThrottleTimer) {
				scrollThrottleTimer = setTimeout(() => {
					scrollThrottleTimer = null;
					emitScrollNow();
				}, 50 - elapsed);
			}
		});
	}

	// Laser Pointer presisi di atas bounding box elemen konten aktual
	if (viewportEl) {
		const emitLaserFromEvent = (ev) => {
			if (!isLaserActive || !isViewingProjectedFile()) return;
			const targetEl = getActiveRemoteLaserElement();
			const rect = targetEl ? targetEl.getBoundingClientRect() : null;
			if (!rect || rect.width <= 0 || rect.height <= 0) return;

			const clientX = ev.touches && ev.touches.length > 0 ? ev.touches[0].clientX : ev.clientX;
			const clientY = ev.touches && ev.touches.length > 0 ? ev.touches[0].clientY : ev.clientY;
			const normX = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
			const normY = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));

			const now = Date.now();
			if (now - lastLaserEmitAt >= 30) {
				lastLaserEmitAt = now;
				socket.emit("material-laser", { x: normX, y: normY });
			}
		};

		const onLaserDown = (ev) => {
			if (!isLaserActive || !isViewingProjectedFile()) return;
			if (ev.cancelable) ev.preventDefault();
			isDrawingLaser = true;
			lastLaserEmitAt = 0;
			emitLaserFromEvent(ev);
		};
		const onLaserMove = (ev) => {
			if (!isDrawingLaser || !isLaserActive) return;
			if (ev.cancelable) ev.preventDefault();
			emitLaserFromEvent(ev);
		};
		const onLaserUp = () => {
			if (!isDrawingLaser) return;
			isDrawingLaser = false;
			socket.emit("material-laser-end");
		};

		viewportEl.addEventListener("mousedown", onLaserDown);
		window.addEventListener("mousemove", onLaserMove);
		window.addEventListener("mouseup", onLaserUp);

		viewportEl.addEventListener("touchstart", onLaserDown, { passive: false });
		viewportEl.addEventListener("touchmove", onLaserMove, { passive: false });
		window.addEventListener("touchend", onLaserUp);
		window.addEventListener("touchcancel", onLaserUp);
	}

	window.addEventListener("resize", () => {
		if (
			remoteState.currentTab === "materials" &&
			viewedContent &&
			(viewedContent.kind === "pdf" || (viewedContent.kind === "pptx" && viewedContent.renderMode === "pdf"))
		) {
			if (resizePdfTimer) clearTimeout(resizePdfTimer);
			resizePdfTimer = setTimeout(() => {
				resizePdfTimer = null;
				renderRemotePdfPage(viewState.page);
			}, 150);
		}
	});

	socket.on("materials-updated", (list) => {
		remoteState.materialsList = Array.isArray(list) ? list : [];
		if (viewedMaterial && !remoteState.materialsList.some((m) => m.id === viewedMaterial.id)) {
			clearPreviewToEmpty();
			return;
		}
		renderMaterialsList();
		updateMaterialToolbarUI();
	});

	socket.on("material-deleted", ({ id }) => {
		if (viewedMaterial && viewedMaterial.id === id) {
			clearPreviewToEmpty();
			showToast("File materi yang sedang dibuka dihapus dari perangkat lain.", "info");
		}
	});

	socket.on("sync-state", (screenState) => {
		remoteState.pendingServerScreenState = screenState;
		if (!screenState || screenState.mode !== "material") {
			if (isLaserActive) setLaserMode(false);
		}
		renderMaterialsList();
		updateMaterialToolbarUI();
	});

	socket.on("material-state-sync", (matState) => {
		if (!matState || typeof matState !== "object") return;
		remoteState.projectedMaterialState = {
			materialId: matState.materialId || null,
			page: Number(matState.page) || 1,
			sheetIndex: Number(matState.sheetIndex) || 0,
			scrollPercent: Number(matState.scrollPercent) || 0,
			scrollLeftPercent: Number(matState.scrollLeftPercent) || 0,
			fontScale: Number(matState.fontScale) || 100,
		};
		renderMaterialsList();
		updateMaterialToolbarUI();
	});

	if (window.innerWidth <= 767 && sidebar) {
		sidebar.classList.add("collapsed");
	}
	fetchMaterialsList();
}
