import { socket } from "./socket.js";
import { remoteState, hexToRgba } from "./state.js";
import { openConfirmModal, showToast } from "./ui.js";

let bibleAnnotTool = "pen";
let bibleAnnotColor = "#f1c40f";
let mirrorInteractionMode = "draw";
let bibleOverlayStrokes = [];
let activeBibleStroke = null;
let isDrawingBible = false;
let isPanningMirror = false;
let lastMirrorPanY = 0;
let lastBibleLiveSent = 0;
let lastMirrorScrollSent = 0;
let mirrorScrollTrailingTimer = null;

let hooks = {
	sendAlkitabToProjector: null,
	applyScrollLocally: null,
};

function getMirrorElements() {
	return {
		bibleMirrorOverlay: document.getElementById("bible-mirror-overlay"),
		mirrorTitleEl: document.getElementById("mirror-title"),
		mirrorStageViewport: document.getElementById("mirror-stage-viewport"),
		mirrorStageWrapper: document.getElementById("mirror-stage-wrapper"),
		mirrorBibleStage: document.getElementById("mirror-bible-stage"),
		mirrorBibleHeader: document.getElementById("mirror-bible-header"),
		mirrorStageBody: document.getElementById("mirror-stage-body"),
		mirrorVersesContainer: document.getElementById("mirror-verses-container"),
		remoteBibleCanvas: document.getElementById("remote-bible-canvas"),
	};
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

export function redrawMirrorCanvas() {
	const { remoteBibleCanvas, mirrorVersesContainer } = getMirrorElements();
	if (!remoteBibleCanvas) return;
	const ctx = remoteBibleCanvas.getContext("2d");
	if (!ctx) return;

	ctx.clearRect(0, 0, remoteBibleCanvas.width, remoteBibleCanvas.height);

	const scrollOffset = mirrorVersesContainer ? mirrorVersesContainer.scrollTop : 0;
	ctx.save();
	ctx.translate(0, -scrollOffset);
	for (const stroke of bibleOverlayStrokes) {
		drawSingleBibleStroke(ctx, stroke);
	}
	if (activeBibleStroke) {
		drawSingleBibleStroke(ctx, activeBibleStroke);
	}
	ctx.restore();
}

export function updateMirrorStageLayout() {
	const {
		mirrorStageViewport,
		mirrorStageWrapper,
		mirrorBibleStage,
		mirrorBibleHeader,
		mirrorStageBody,
		remoteBibleCanvas,
	} = getMirrorElements();

	if (!remoteState.isBibleMirrorOpen || !mirrorStageViewport || !mirrorStageWrapper || !mirrorBibleStage) return;
	const vw = Math.max(200, mirrorStageViewport.clientWidth - 16);
	const vh = Math.max(200, mirrorStageViewport.clientHeight - 16);
	const stageW = 1280;
	const stageH = remoteState.displayMetrics.height || 720;
	const scale = Math.min(vw / stageW, vh / stageH);

	mirrorStageWrapper.style.width = `${Math.round(stageW * scale)}px`;
	mirrorStageWrapper.style.height = `${Math.round(stageH * scale)}px`;

	mirrorBibleStage.style.width = `${stageW}px`;
	mirrorBibleStage.style.height = `${stageH}px`;
	mirrorBibleStage.style.transform = `scale(${scale})`;
	mirrorBibleStage.style.transformOrigin = "top left";
	mirrorBibleStage.style.setProperty("--stage-font-size", `${remoteState.projectorFontSize}px`);
	mirrorBibleStage.style.setProperty("--proj-font-size", `${remoteState.projectorFontSize}px`);
	mirrorBibleStage.classList.toggle("stage-light", remoteState.projectorTheme === "light");

	if (remoteBibleCanvas && mirrorStageBody) {
		const headerH = mirrorBibleHeader ? mirrorBibleHeader.offsetHeight : 90;
		const bodyH =
			mirrorStageBody.clientHeight > 0 ? mirrorStageBody.clientHeight : Math.max(300, stageH - headerH);
		if (remoteBibleCanvas.width !== stageW || remoteBibleCanvas.height !== bodyH) {
			remoteBibleCanvas.width = stageW;
			remoteBibleCanvas.height = bodyH;
		}
	}
	redrawMirrorCanvas();
}

export function renderMirrorAlkitab() {
	const { mirrorVersesContainer, mirrorBibleHeader, mirrorTitleEl, mirrorBibleStage } = getMirrorElements();
	if (!mirrorVersesContainer || !remoteState.currentKitabObj || !remoteState.currentPasalObj) return;

	const title = `${remoteState.currentKitabObj.nama} ${remoteState.currentPasalObj.nomor}`;
	if (mirrorBibleHeader) mirrorBibleHeader.textContent = title;
	if (mirrorTitleEl) mirrorTitleEl.textContent = `Layar Coret 1:1 — ${title}`;

	if (mirrorBibleStage) {
		mirrorBibleStage.style.setProperty("--stage-font-size", `${remoteState.projectorFontSize}px`);
		mirrorBibleStage.style.setProperty("--proj-font-size", `${remoteState.projectorFontSize}px`);
		mirrorBibleStage.classList.toggle("stage-light", remoteState.projectorTheme === "light");
	}

	if (remoteState.isFocusMode && remoteState.currentHighlightedVerse !== null) {
		const targetVerse = remoteState.currentPasalObj.ayat.find(
			(v) => Number(v.nomor) === Number(remoteState.currentHighlightedVerse)
		);
		if (targetVerse) {
			mirrorVersesContainer.classList.add("focus-mode-active");
			mirrorVersesContainer.textContent = "";

			const card = document.createElement("div");
			card.className = "proj-focus-card";
			const ref = document.createElement("div");
			ref.className = "proj-focus-ref";
			ref.textContent = `${title}:${targetVerse.nomor}`;
			const body = document.createElement("div");
			body.className = "proj-focus-text";
			body.textContent = targetVerse.firman || "";

			card.appendChild(ref);
			card.appendChild(body);
			mirrorVersesContainer.appendChild(card);
			mirrorVersesContainer.scrollTop = 0;
			requestAnimationFrame(redrawMirrorCanvas);
			return;
		}
	}

	mirrorVersesContainer.classList.remove("focus-mode-active");
	mirrorVersesContainer.textContent = "";
	const fragment = document.createDocumentFragment();
	remoteState.currentPasalObj.ayat.forEach((ayat) => {
		const row = document.createElement("div");
		row.className = "proj-verse-row";
		if (
			remoteState.currentHighlightedVerse !== null &&
			Number(ayat.nomor) === Number(remoteState.currentHighlightedVerse)
		) {
			row.classList.add("highlighted");
		}
		const textDiv = document.createElement("div");
		textDiv.className = "proj-verse-text";
		const numSpan = document.createElement("span");
		numSpan.className = "proj-verse-num";
		numSpan.textContent = String(ayat.nomor);
		textDiv.appendChild(numSpan);
		textDiv.appendChild(document.createTextNode(` ${ayat.firman || ""}`));
		row.appendChild(textDiv);
		fragment.appendChild(row);
	});
	mirrorVersesContainer.appendChild(fragment);
	requestAnimationFrame(redrawMirrorCanvas);
}

export function clearBibleOverlay(options = {}) {
	const { emit = true } = options;
	const { remoteBibleCanvas } = getMirrorElements();
	bibleOverlayStrokes = [];
	activeBibleStroke = null;
	if (remoteBibleCanvas) {
		const ctx = remoteBibleCanvas.getContext("2d");
		if (ctx) ctx.clearRect(0, 0, remoteBibleCanvas.width, remoteBibleCanvas.height);
	}
	if (emit) {
		socket.emit("bible-overlay-clear");
	}
}

export function initBibleMirror(callbacks = {}) {
	hooks = { ...hooks, ...callbacks };

	const btnToggleBibleAnnot = document.getElementById("btn-toggle-bible-annot");
	const btnMirrorModeDraw = document.getElementById("btn-mirror-mode-draw");
	const btnMirrorModePan = document.getElementById("btn-mirror-mode-pan");
	const btnMirrorScrollUp = document.getElementById("btn-mirror-scroll-up");
	const btnMirrorScrollDown = document.getElementById("btn-mirror-scroll-down");
	const btnMirrorUndo = document.getElementById("btn-mirror-undo");
	const btnMirrorClear = document.getElementById("btn-mirror-clear");
	const btnMirrorClose = document.getElementById("btn-mirror-close");
	const btnAnnotPen = document.getElementById("btn-annot-pen");
	const btnAnnotStabilo = document.getElementById("btn-annot-stabilo");
	const versesDisplay = document.getElementById("verses-display");
	const { bibleMirrorOverlay, mirrorStageWrapper, mirrorVersesContainer, remoteBibleCanvas, mirrorBibleStage } =
		getMirrorElements();

	const setMirrorInteractionMode = (mode) => {
		mirrorInteractionMode = mode === "pan" ? "pan" : "draw";
		if (btnMirrorModeDraw) btnMirrorModeDraw.classList.toggle("active", mirrorInteractionMode === "draw");
		if (btnMirrorModePan) btnMirrorModePan.classList.toggle("active", mirrorInteractionMode === "pan");
		if (remoteBibleCanvas) {
			remoteBibleCanvas.classList.toggle("drawing-active", mirrorInteractionMode === "draw");
		}
	};

	const emitMirrorScrollNow = () => {
		if (!mirrorVersesContainer) return;
		const scrollTop = mirrorVersesContainer.scrollTop;
		const scrollMax = mirrorVersesContainer.scrollHeight - mirrorVersesContainer.clientHeight;
		const percent = scrollMax > 0 ? Math.max(0, Math.min(1, scrollTop / scrollMax)) : 0;
		remoteState.pendingServerScrollTop = scrollTop;
		lastMirrorScrollSent = Date.now();
		if (mirrorScrollTrailingTimer) {
			clearTimeout(mirrorScrollTrailingTimer);
			mirrorScrollTrailingTimer = null;
		}
		socket.emit("alkitab-mirror-scroll", { scrollTop, percent });
	};

	const emitMirrorScrollThrottled = () => {
		const now = Date.now();
		const elapsed = now - lastMirrorScrollSent;
		if (elapsed >= 30) {
			emitMirrorScrollNow();
		} else if (!mirrorScrollTrailingTimer) {
			mirrorScrollTrailingTimer = setTimeout(() => {
				mirrorScrollTrailingTimer = null;
				emitMirrorScrollNow();
			}, 30 - elapsed);
		}
	};

	const scrollMirrorBy = (deltaY) => {
		if (!mirrorVersesContainer || remoteState.isFocusMode) return;
		mirrorVersesContainer.scrollTop = Math.max(0, mirrorVersesContainer.scrollTop + deltaY);
		redrawMirrorCanvas();
		emitMirrorScrollThrottled();
	};

	const openBibleMirror = () => {
		if (!remoteState.currentKitabObj || !remoteState.currentPasalObj) {
			showToast("Pilih pasal Alkitab terlebih dahulu.", "warning");
			return;
		}

		const currentTitle = `${remoteState.currentKitabObj.nama} ${remoteState.currentPasalObj.nomor}`;
		const serverTitle =
			remoteState.pendingServerScreenState && remoteState.pendingServerScreenState.data
				? remoteState.pendingServerScreenState.data.title
				: null;
		if (
			!remoteState.pendingServerScreenState ||
			remoteState.pendingServerScreenState.mode !== "alkitab" ||
			serverTitle !== currentTitle
		) {
			if (hooks.sendAlkitabToProjector) hooks.sendAlkitabToProjector();
		}

		remoteState.isBibleMirrorOpen = true;
		if (bibleMirrorOverlay) bibleMirrorOverlay.classList.remove("hidden");
		setMirrorInteractionMode("draw");
		updateMirrorStageLayout();
		renderMirrorAlkitab();

		requestAnimationFrame(() => {
			updateMirrorStageLayout();
			if (mirrorVersesContainer && !remoteState.isFocusMode) {
				if (remoteState.pendingServerScrollTop > 0) {
					mirrorVersesContainer.scrollTop = remoteState.pendingServerScrollTop;
				} else if (versesDisplay) {
					const srcMax = versesDisplay.scrollHeight - versesDisplay.clientHeight;
					const dstMax = mirrorVersesContainer.scrollHeight - mirrorVersesContainer.clientHeight;
					if (srcMax > 0 && dstMax > 0) {
						mirrorVersesContainer.scrollTop = (versesDisplay.scrollTop / srcMax) * dstMax;
						emitMirrorScrollNow();
					}
				}
				redrawMirrorCanvas();
			}
			if (document.fonts && document.fonts.ready) {
				document.fonts.ready.then(() => {
					if (remoteState.isBibleMirrorOpen) {
						updateMirrorStageLayout();
						redrawMirrorCanvas();
					}
				});
			}
		});
	};

	const closeBibleMirror = () => {
		remoteState.isBibleMirrorOpen = false;
		isDrawingBible = false;
		isPanningMirror = false;
		if (bibleMirrorOverlay) bibleMirrorOverlay.classList.add("hidden");
	};

	window.addEventListener("resize", () => {
		if (remoteState.isBibleMirrorOpen) updateMirrorStageLayout();
	});

	if (btnToggleBibleAnnot) btnToggleBibleAnnot.addEventListener("click", openBibleMirror);
	if (btnMirrorClose) btnMirrorClose.addEventListener("click", closeBibleMirror);
	if (btnMirrorModeDraw) btnMirrorModeDraw.addEventListener("click", () => setMirrorInteractionMode("draw"));
	if (btnMirrorModePan) btnMirrorModePan.addEventListener("click", () => setMirrorInteractionMode("pan"));
	if (btnMirrorScrollUp) {
		btnMirrorScrollUp.addEventListener("click", () =>
			scrollMirrorBy(-Math.round((remoteState.displayMetrics.height || 720) * 0.35))
		);
	}
	if (btnMirrorScrollDown) {
		btnMirrorScrollDown.addEventListener("click", () =>
			scrollMirrorBy(Math.round((remoteState.displayMetrics.height || 720) * 0.35))
		);
	}

	if (btnMirrorUndo) {
		btnMirrorUndo.addEventListener("click", () => {
			if (bibleOverlayStrokes.length === 0) {
				showToast("Tidak ada coretan untuk di-undo.", "info");
				return;
			}
			socket.emit("bible-stroke-undo");
		});
	}

	if (btnMirrorClear) {
		btnMirrorClear.addEventListener("click", async () => {
			if (bibleOverlayStrokes.length > 0) {
				const ok = await openConfirmModal({
					title: "🗑️ Bersihkan Coretan Ayat",
					message: "Hapus semua coretan di atas teks Alkitab pada pasal ini?",
					confirmLabel: "Ya, Bersihkan",
				});
				if (!ok) return;
			}
			clearBibleOverlay({ emit: true });
			showToast("Coretan Alkitab dibersihkan.", "info");
		});
	}

	if (btnAnnotPen) {
		btnAnnotPen.addEventListener("click", () => {
			bibleAnnotTool = "pen";
			btnAnnotPen.classList.add("active");
			if (btnAnnotStabilo) btnAnnotStabilo.classList.remove("active");
		});
	}
	if (btnAnnotStabilo) {
		btnAnnotStabilo.addEventListener("click", () => {
			bibleAnnotTool = "stabilo";
			btnAnnotStabilo.classList.add("active");
			if (btnAnnotPen) btnAnnotPen.classList.remove("active");
		});
	}

	document.querySelectorAll("#bible-annot-toolbar .swatch-btn").forEach((swatch) => {
		swatch.addEventListener("click", () => {
			document.querySelectorAll("#bible-annot-toolbar .swatch-btn").forEach((s) => s.classList.remove("active"));
			swatch.classList.add("active");
			bibleAnnotColor = swatch.getAttribute("data-annot-color") || "#f1c40f";
		});
	});

	const getMirrorLogicalDocPoint = (e) => {
		const rect = remoteBibleCanvas.getBoundingClientRect();
		const clientX = e.touches && e.touches.length > 0 ? e.touches[0].clientX : e.clientX;
		const clientY = e.touches && e.touches.length > 0 ? e.touches[0].clientY : e.clientY;
		const x = Math.max(
			0,
			Math.min(remoteBibleCanvas.width, ((clientX - rect.left) / rect.width) * remoteBibleCanvas.width)
		);
		const vpY = Math.max(
			0,
			Math.min(remoteBibleCanvas.height, ((clientY - rect.top) / rect.height) * remoteBibleCanvas.height)
		);
		const scrollOffset = mirrorVersesContainer ? mirrorVersesContainer.scrollTop : 0;
		return { x: Math.round(x * 10) / 10, y: Math.round((vpY + scrollOffset) * 10) / 10 };
	};

	if (remoteBibleCanvas) {
		const startBibleDraw = (e) => {
			if (!remoteState.isBibleMirrorOpen || mirrorInteractionMode !== "draw") return;
			if (e.cancelable) e.preventDefault();
			isDrawingBible = true;
			const pt = getMirrorLogicalDocPoint(e);
			activeBibleStroke = {
				id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
				tool: bibleAnnotTool,
				color: bibleAnnotColor,
				width: bibleAnnotTool === "stabilo" ? 28 : 6,
				points: [pt],
			};
			redrawMirrorCanvas();
			socket.emit("bible-stroke-live", activeBibleStroke);
		};

		const moveBibleDraw = (e) => {
			if (!isDrawingBible || !activeBibleStroke || mirrorInteractionMode !== "draw") return;
			if (e.cancelable) e.preventDefault();
			const pt = getMirrorLogicalDocPoint(e);
			activeBibleStroke.points.push(pt);
			redrawMirrorCanvas();

			const now = Date.now();
			if (now - lastBibleLiveSent > 25) {
				lastBibleLiveSent = now;
				socket.emit("bible-stroke-live", activeBibleStroke);
			}
		};

		const endBibleDraw = () => {
			if (!isDrawingBible || !activeBibleStroke) return;
			isDrawingBible = false;
			const finalStroke = activeBibleStroke;
			activeBibleStroke = null;
			bibleOverlayStrokes.push(finalStroke);
			redrawMirrorCanvas();
			socket.emit("bible-stroke-add", finalStroke);
		};

		remoteBibleCanvas.addEventListener("mousedown", startBibleDraw);
		window.addEventListener("mousemove", moveBibleDraw);
		window.addEventListener("mouseup", endBibleDraw);

		remoteBibleCanvas.addEventListener("touchstart", startBibleDraw, { passive: false });
		remoteBibleCanvas.addEventListener("touchmove", moveBibleDraw, { passive: false });
		window.addEventListener("touchend", endBibleDraw);
	}

	if (mirrorStageWrapper) {
		mirrorStageWrapper.addEventListener(
			"wheel",
			(e) => {
				if (!remoteState.isBibleMirrorOpen) return;
				e.preventDefault();
				scrollMirrorBy(e.deltaY);
			},
			{ passive: false }
		);

		const startMirrorPan = (e) => {
			if (!remoteState.isBibleMirrorOpen || mirrorInteractionMode !== "pan") return;
			isPanningMirror = true;
			lastMirrorPanY = e.touches && e.touches.length > 0 ? e.touches[0].clientY : e.clientY;
		};
		const moveMirrorPan = (e) => {
			if (!isPanningMirror || mirrorInteractionMode !== "pan") return;
			if (e.cancelable) e.preventDefault();
			const curY = e.touches && e.touches.length > 0 ? e.touches[0].clientY : e.clientY;
			const deltaScreen = lastMirrorPanY - curY;
			lastMirrorPanY = curY;
			const rect = mirrorStageWrapper.getBoundingClientRect();
			const scale = rect.width > 0 ? rect.width / 1280 : 1;
			scrollMirrorBy(deltaScreen / (scale || 1));
		};
		const endMirrorPan = () => {
			isPanningMirror = false;
		};

		mirrorStageWrapper.addEventListener("mousedown", startMirrorPan);
		window.addEventListener("mousemove", moveMirrorPan);
		window.addEventListener("mouseup", endMirrorPan);

		mirrorStageWrapper.addEventListener("touchstart", startMirrorPan, { passive: false });
		mirrorStageWrapper.addEventListener("touchmove", moveMirrorPan, { passive: false });
		window.addEventListener("touchend", endMirrorPan);
	}

	socket.on("bible-strokes-sync", (strokes) => {
		bibleOverlayStrokes = Array.isArray(strokes) ? strokes : [];
		if (remoteState.isBibleMirrorOpen) redrawMirrorCanvas();
	});

	socket.on("bible-stroke-add", (stroke) => {
		if (stroke && !bibleOverlayStrokes.some((s) => s.id === stroke.id)) {
			bibleOverlayStrokes.push(stroke);
			if (remoteState.isBibleMirrorOpen) redrawMirrorCanvas();
		}
	});

	socket.on("bible-overlay-clear", () => {
		bibleOverlayStrokes = [];
		activeBibleStroke = null;
		if (remoteState.isBibleMirrorOpen) redrawMirrorCanvas();
	});

	socket.on("alkitab-mirror-scroll", (data) => {
		if (!data) return;
		if (typeof data.scrollTop === "number" && Number.isFinite(data.scrollTop)) {
			remoteState.pendingServerScrollTop = data.scrollTop;
			if (remoteState.isBibleMirrorOpen && mirrorVersesContainer) {
				mirrorVersesContainer.scrollTop = data.scrollTop;
				redrawMirrorCanvas();
			}
		}
		if (typeof data.percent === "number" && Number.isFinite(data.percent)) {
			remoteState.pendingServerScroll = Math.max(0, Math.min(1, data.percent));
			if (remoteState.bibleLoaded && hooks.applyScrollLocally) {
				hooks.applyScrollLocally(remoteState.pendingServerScroll);
			}
		}
	});

	socket.on("display-metrics", (metrics) => {
		if (!metrics || typeof metrics !== "object") return;
		const h = Math.max(540, Math.min(1200, Math.round(Number(metrics.height) || 720)));
		remoteState.displayMetrics = { width: 1280, height: h };
		if (remoteState.isBibleMirrorOpen) {
			updateMirrorStageLayout();
		}
	});

	socket.on("projector-theme-sync", (theme) => {
		remoteState.projectorTheme = theme === "light" ? "light" : "dark";
		if (mirrorBibleStage) {
			mirrorBibleStage.classList.toggle("stage-light", remoteState.projectorTheme === "light");
		}
	});
}
