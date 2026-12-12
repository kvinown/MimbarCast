import { socket } from "./socket.js";
import { remoteState, hexToRgba } from "./state.js";
import { openTextModal, openConfirmModal, showToast } from "./ui.js";

const fabric = window.fabric;

let canvas = null;
let currentZoomCanvas = 1;
let currentMode = "pen";
let currentShape = "arrow";
let selectedColor = "#e74c3c";
let selectedStrokeWidth = 7;
let canvasTheme = "blackboard";

let slides = [];
let currentSlideIndex = 0;
let isHistoryAction = false;
let hasErased = false;

let isDrawingShape = false;
let shapeStartPt = null;
let activeShapeObj = null;
let lastLaserSent = 0;
let lastLiveDrawSent = 0;

let isGesturing = false;
let gestureJustEnded = false;
let lastTouchDist = 0;
let lastTouchCenter = null;

const CANVAS_SYNC_THROTTLE_MS = 120;
let lastCanvasSyncTime = 0;
let canvasSyncThrottleTimer = null;

function createSlideState(json = null) {
	const normalizedJson = json ?? null;
	const initialSnapshot = JSON.stringify(normalizedJson || { version: fabric.version || "5.3.0", objects: [] });
	return {
		json: normalizedJson,
		history: [initialSnapshot],
		historyStep: 0,
	};
}

function getCurrentSlide() {
	if (!slides[currentSlideIndex]) {
		slides[currentSlideIndex] = createSlideState(null);
	}
	return slides[currentSlideIndex];
}

function updateSlideIndicator() {
	const slideIndicator = document.getElementById("slide-indicator");
	if (slideIndicator) {
		slideIndicator.textContent =
			window.innerWidth <= 767
				? `${currentSlideIndex + 1}/${slides.length}`
				: `Lembar ${currentSlideIndex + 1} / ${slides.length}`;
	}
}

export function resizeCanvas() {
	const canvasContainer = document.getElementById("canvas-container");
	if (!canvas || !canvasContainer) return;
	const w = canvasContainer.clientWidth;
	const h = canvasContainer.clientHeight;
	if (w > 0 && h > 0) {
		canvas.setWidth(w);
		canvas.setHeight(h);
		canvas.renderAll();
	}
}

export function syncCanvas() {
	if (!canvas || remoteState.isRestoringSlide) return;
	if (canvasSyncThrottleTimer) {
		clearTimeout(canvasSyncThrottleTimer);
		canvasSyncThrottleTimer = null;
	}
	lastCanvasSyncTime = Date.now();
	socket.emit("canvas-sync", {
		json: canvas.toJSON(),
		width: canvas.width,
		height: canvas.height,
		zoom: canvas.getZoom(),
		vpt: canvas.viewportTransform,
		bgTheme: canvasTheme,
	});
}

function syncCanvasThrottled() {
	if (remoteState.isRestoringSlide) return;
	const now = Date.now();
	const elapsed = now - lastCanvasSyncTime;
	if (elapsed >= CANVAS_SYNC_THROTTLE_MS) {
		syncCanvas();
	} else if (!canvasSyncThrottleTimer) {
		canvasSyncThrottleTimer = setTimeout(() => {
			canvasSyncThrottleTimer = null;
			syncCanvas();
		}, CANVAS_SYNC_THROTTLE_MS - elapsed);
	}
}

function emitSlidesUpdate() {
	if (!canvas || remoteState.isRestoringSlide) return;
	const currentSlide = getCurrentSlide();
	currentSlide.json = canvas.toJSON();
	socket.emit("slides-update", {
		slides: slides.map((s) => ({ json: s.json ?? null })),
		currentSlideIndex,
		canvasTheme,
	});
}

function saveHistory() {
	if (!canvas || isHistoryAction || remoteState.isRestoringSlide) return;
	const slide = getCurrentSlide();
	if (slide.historyStep < slide.history.length - 1) {
		slide.history = slide.history.slice(0, slide.historyStep + 1);
	}

	const currentJson = canvas.toJSON();
	slide.json = currentJson;
	slide.history.push(JSON.stringify(currentJson));
	slide.historyStep++;

	if (slide.history.length > 50) {
		slide.history.shift();
		slide.historyStep--;
	}
}

function setObjectsSelectable(isSelectable, isEvented = isSelectable) {
	if (!canvas) return;
	canvas.selection = isSelectable;
	canvas.forEachObject((obj) => {
		obj.set("selectable", isSelectable);
		obj.set("evented", isEvented);
	});
	if (!isSelectable) canvas.discardActiveObject();
	canvas.renderAll();
}

function loadSlide(index, options = {}) {
	const { emit = true } = options;
	updateSlideIndicator();
	const targetSlide = slides[index];
	const targetJson = targetSlide ? targetSlide.json : null;
	if (targetJson) {
		canvas.loadFromJSON(targetJson, () => {
			setObjectsSelectable(currentMode === "select", currentMode === "select" || currentMode === "eraser");
			canvas.renderAll();
			if (emit) {
				syncCanvas();
				emitSlidesUpdate();
			}
		});
	} else {
		canvas.clear();
		if (emit) {
			syncCanvas();
			emitSlidesUpdate();
		}
	}
}

function updateCanvasTheme(theme, options = {}) {
	const { emit = true } = options;
	const canvasContainer = document.getElementById("canvas-container");
	const btnThemeCanvas = document.getElementById("btn-theme-canvas");
	const btnMobileTheme = document.getElementById("btn-wb-m-theme");
	canvasTheme = theme;
	const label = canvasTheme === "whiteboard" ? "🎨 Papan: Putih" : "🎨 Papan: Hitam";
	if (canvasTheme === "whiteboard") {
		if (canvasContainer) canvasContainer.style.backgroundColor = "#ffffff";
	} else {
		if (canvasContainer) canvasContainer.style.backgroundColor = "#121212";
	}
	if (btnThemeCanvas) btnThemeCanvas.textContent = label;
	if (btnMobileTheme) btnMobileTheme.textContent = label;
	if (emit) {
		syncCanvas();
		emitSlidesUpdate();
	}
}

function applyBrushSettings() {
	if (!canvas || !canvas.freeDrawingBrush) return;
	if (currentMode === "stabilo") {
		canvas.freeDrawingBrush.color = hexToRgba(selectedColor, 0.35);
		canvas.freeDrawingBrush.width = 24;
	} else {
		canvas.freeDrawingBrush.color = selectedColor;
		canvas.freeDrawingBrush.width = selectedStrokeWidth;
	}
}

function applyColorToObject(obj, color) {
	if (!obj) return false;
	let changed = false;
	if (obj.type === "group" && typeof obj.forEachObject === "function") {
		obj.forEachObject((child) => {
			if (applyColorToObject(child, color)) changed = true;
		});
		return changed;
	}
	if (obj.type === "i-text" || obj.type === "triangle") {
		obj.set("fill", color);
		return true;
	}
	if (obj.stroke) {
		obj.set("stroke", color);
		return true;
	}
	return false;
}

function emitLaserPoint(ptr) {
	const now = Date.now();
	if (now - lastLaserSent > 30) {
		lastLaserSent = now;
		const vpPt = fabric.util.transformPoint(new fabric.Point(ptr.x, ptr.y), canvas.viewportTransform);
		const normX = canvas.width > 0 ? vpPt.x / canvas.width : 0;
		const normY = canvas.height > 0 ? vpPt.y / canvas.height : 0;
		socket.emit("laser-point", { x: normX, y: normY });
	}
}

function initCanvasPinchZoom() {
	const upperCanvas = canvas.upperCanvasEl;
	if (!upperCanvas) return;

	const getPinchCenter = (e) => {
		const rect = upperCanvas.getBoundingClientRect();
		return {
			x: (e.touches[0].clientX + e.touches[1].clientX) / 2 - rect.left,
			y: (e.touches[0].clientY + e.touches[1].clientY) / 2 - rect.top,
		};
	};

	upperCanvas.addEventListener(
		"touchstart",
		(e) => {
			if (e.touches.length === 2) {
				isGesturing = true;
				canvas.isDrawingMode = false;
				const dx = e.touches[0].clientX - e.touches[1].clientX;
				const dy = e.touches[0].clientY - e.touches[1].clientY;
				lastTouchDist = Math.sqrt(dx * dx + dy * dy);
				lastTouchCenter = getPinchCenter(e);
			}
		},
		{ passive: false }
	);

	upperCanvas.addEventListener(
		"touchmove",
		(e) => {
			if (isGesturing && e.touches.length === 2) {
				e.preventDefault();
				const dx = e.touches[0].clientX - e.touches[1].clientX;
				const dy = e.touches[0].clientY - e.touches[1].clientY;
				const currentDist = Math.sqrt(dx * dx + dy * dy);
				const currentCenter = getPinchCenter(e);

				if (lastTouchDist > 0) {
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
					syncCanvasThrottled();
				}

				lastTouchDist = currentDist;
				lastTouchCenter = currentCenter;
			}
		},
		{ passive: false }
	);

	upperCanvas.addEventListener("touchend", (e) => {
		if (isGesturing && e.touches.length < 2) {
			isGesturing = false;
			lastTouchDist = 0;
			gestureJustEnded = true;
			setTimeout(() => {
				gestureJustEnded = false;
			}, 300);
			if (currentMode === "pen" || currentMode === "stabilo") {
				canvas.isDrawingMode = true;
			}
			syncCanvas();
		}
	});
}

export function initWhiteboard() {
	canvas = new fabric.Canvas("remote-canvas", {
		isDrawingMode: true,
		selection: false,
	});
	slides = [createSlideState(null)];

	const btnAddSlide = document.getElementById("btn-add-slide");
	const btnPrevSlide = document.getElementById("btn-prev-slide");
	const btnNextSlide = document.getElementById("btn-next-slide");
	const btnDelSlide = document.getElementById("btn-del-slide");
	const btnThemeCanvas = document.getElementById("btn-theme-canvas");
	const colorPicker = document.getElementById("color-picker");
	const shapePickerMenu = document.getElementById("shape-picker-menu");

	const tools = {
		select: document.getElementById("tool-select"),
		pen: document.getElementById("tool-pen"),
		stabilo: document.getElementById("tool-stabilo"),
		laser: document.getElementById("tool-laser"),
		shapes: document.getElementById("tool-shapes"),
		text: document.getElementById("tool-text"),
		eraser: document.getElementById("tool-eraser"),
	};

	const syncMobileStyleIndicator = () => {
		const colorDot = document.getElementById("wb-dock-color-dot");
		const sizeLabel = document.getElementById("wb-dock-size-label");
		if (colorDot) colorDot.style.backgroundColor = selectedColor;
		if (sizeLabel) sizeLabel.textContent = `${selectedStrokeWidth}px`;
	};

	const syncMobileDockActive = () => {
		const dockMap = {
			pen: document.getElementById("btn-wb-dock-pen"),
			stabilo: document.getElementById("btn-wb-dock-stabilo"),
			laser: document.getElementById("btn-wb-dock-laser"),
			eraser: document.getElementById("btn-wb-dock-eraser"),
			more: document.getElementById("btn-wb-dock-more"),
		};
		Object.values(dockMap).forEach((el) => {
			if (el) el.classList.remove("active");
		});
		if (dockMap[currentMode]) {
			dockMap[currentMode].classList.add("active");
		} else if (["select", "shapes", "text"].includes(currentMode) && dockMap.more) {
			dockMap.more.classList.add("active");
		}
		const btnMSelect = document.getElementById("btn-wb-m-select");
		if (btnMSelect) btnMSelect.classList.toggle("active", currentMode === "select");
		document.querySelectorAll("[data-mobile-shape]").forEach((b) => {
			const shp = b.getAttribute("data-mobile-shape");
			b.classList.toggle("active", currentMode === "shapes" && currentShape === shp);
		});
	};

	const setActiveTool = (toolName) => {
		Object.values(tools).forEach((btn) => {
			if (btn) btn.classList.remove("active");
		});
		if (tools[toolName]) tools[toolName].classList.add("active");
		currentMode = toolName;

		if (toolName !== "shapes" && shapePickerMenu) {
			shapePickerMenu.classList.add("hidden");
		}
		syncMobileDockActive();
	};

	window.addEventListener("resize", () => {
		updateSlideIndicator();
		resizeCanvas();
	});
	window.addEventListener("orientationchange", () =>
		setTimeout(() => {
			updateSlideIndicator();
			resizeCanvas();
		}, 200)
	);

	if (btnAddSlide) {
		btnAddSlide.addEventListener("click", () => {
			getCurrentSlide().json = canvas.toJSON();
			slides.push(createSlideState(null));
			currentSlideIndex = slides.length - 1;
			canvas.clear();
			updateSlideIndicator();
			syncCanvas();
			emitSlidesUpdate();
			showToast(`Lembar ${currentSlideIndex + 1} ditambahkan.`, "success");
		});
	}

	if (btnPrevSlide) {
		btnPrevSlide.addEventListener("click", () => {
			if (currentSlideIndex > 0) {
				getCurrentSlide().json = canvas.toJSON();
				currentSlideIndex--;
				loadSlide(currentSlideIndex, { emit: true });
			}
		});
	}

	if (btnNextSlide) {
		btnNextSlide.addEventListener("click", () => {
			if (currentSlideIndex < slides.length - 1) {
				getCurrentSlide().json = canvas.toJSON();
				currentSlideIndex++;
				loadSlide(currentSlideIndex, { emit: true });
			}
		});
	}

	if (btnDelSlide) {
		btnDelSlide.addEventListener("click", async () => {
			if (slides.length > 1) {
				const ok = await openConfirmModal({
					title: "🗑️ Hapus Lembar",
					message: `Hapus Lembar ${currentSlideIndex + 1} dari Whiteboard?`,
					confirmLabel: "Ya, Hapus",
				});
				if (!ok) return;
				slides.splice(currentSlideIndex, 1);
				if (currentSlideIndex >= slides.length) {
					currentSlideIndex = slides.length - 1;
				}
				loadSlide(currentSlideIndex, { emit: true });
				showToast("Lembar dihapus.", "info");
			} else {
				const ok = await openConfirmModal({
					title: "🧹 Bersihkan Lembar",
					message: "Lembar tinggal 1. Bersihkan seluruh gambar di lembar ini?",
					confirmLabel: "Ya, Bersihkan",
				});
				if (!ok) return;
				canvas.clear();
				slides[0].json = null;
				saveHistory();
				syncCanvas();
				emitSlidesUpdate();
				showToast("Lembar dibersihkan.", "info");
			}
		});
	}

	if (btnThemeCanvas) {
		btnThemeCanvas.addEventListener("click", () => {
			const newTheme = canvasTheme === "blackboard" ? "whiteboard" : "blackboard";
			updateCanvasTheme(newTheme, { emit: true });
		});
	}

	updateCanvasTheme("blackboard", { emit: false });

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

	document.querySelectorAll(".wb-props-bar .swatch-btn").forEach((swatch) => {
		swatch.addEventListener("click", () => {
			document.querySelectorAll(".wb-props-bar .swatch-btn").forEach((s) => s.classList.remove("active"));
			swatch.classList.add("active");
			selectedColor = swatch.getAttribute("data-color");
			if (colorPicker) colorPicker.value = selectedColor;
			applyBrushSettings();
			syncMobileStyleIndicator();

			const wbPropsBar = document.querySelector(".wb-props-bar");
			if (wbPropsBar) wbPropsBar.classList.remove("mobile-sheet-open");

			let changed = false;
			canvas.getActiveObjects().forEach((obj) => {
				if (applyColorToObject(obj, selectedColor)) changed = true;
			});
			canvas.renderAll();
			if (changed) {
				saveHistory();
				syncCanvas();
				emitSlidesUpdate();
			}
		});
	});

	if (colorPicker) {
		colorPicker.addEventListener("change", (e) => {
			selectedColor = e.target.value;
			document.querySelectorAll(".wb-props-bar .swatch-btn").forEach((s) => s.classList.remove("active"));
			applyBrushSettings();
			syncMobileStyleIndicator();

			let changed = false;
			canvas.getActiveObjects().forEach((obj) => {
				if (applyColorToObject(obj, selectedColor)) changed = true;
			});
			canvas.renderAll();
			if (changed) {
				saveHistory();
				emitSlidesUpdate();
			}
			syncCanvas();
		});
	}

	document.querySelectorAll(".size-presets .size-btn").forEach((btn) => {
		btn.addEventListener("click", () => {
			document.querySelectorAll(".size-presets .size-btn").forEach((b) => b.classList.remove("active"));
			btn.classList.add("active");
			selectedStrokeWidth = parseInt(btn.getAttribute("data-size"), 10);
			applyBrushSettings();
			syncMobileStyleIndicator();
		});
	});

	const btnZoomIn = document.getElementById("btn-zoom-in");
	const btnZoomOut = document.getElementById("btn-zoom-out");
	if (btnZoomIn) {
		btnZoomIn.addEventListener("click", () => {
			currentZoomCanvas += 0.2;
			canvas.setZoom(currentZoomCanvas);
			syncCanvas();
		});
	}
	if (btnZoomOut) {
		btnZoomOut.addEventListener("click", () => {
			currentZoomCanvas = Math.max(0.2, currentZoomCanvas - 0.2);
			canvas.setZoom(currentZoomCanvas);
			syncCanvas();
		});
	}

	canvas.on("mouse:down", async (options) => {
		const ptr = canvas.getPointer(options.e);

		if (currentMode === "laser") {
			emitLaserPoint(ptr);
			return;
		}

		if (currentMode === "text" && !options.target) {
			const userText = await openTextModal("🔤 Tambah Teks Poin Khotbah", "Ketik teks poin khotbah...");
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
				emitSlidesUpdate();
			}
			if (tools.select) tools.select.click();
			return;
		}

		if (currentMode === "eraser") {
			const target = options.target || canvas.findTarget(options.e, false);
			if (target) {
				canvas.remove(target);
				hasErased = true;
				syncCanvas();
			}
			return;
		}

		if (currentMode === "shapes") {
			isDrawingShape = true;
			shapeStartPt = ptr;

			if (currentShape === "line" || currentShape === "arrow") {
				activeShapeObj = new fabric.Line([ptr.x, ptr.y, ptr.x, ptr.y], {
					stroke: selectedColor,
					strokeWidth: selectedStrokeWidth,
					selectable: false,
					evented: false,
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
					evented: false,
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
					evented: false,
				});
			}

			if (activeShapeObj) canvas.add(activeShapeObj);
			return;
		}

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

		if (currentMode === "laser" && (options.e.buttons === 1 || options.e.touches)) {
			emitLaserPoint(ptr);
			return;
		}

		if (currentMode === "eraser" && (options.e.buttons === 1 || options.e.touches)) {
			const target = options.target || canvas.findTarget(options.e, false);
			if (target) {
				canvas.remove(target);
				hasErased = true;
				syncCanvas();
			}
			return;
		}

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

			if (currentShape === "arrow") {
				const dx = ptr.x - shapeStartPt.x;
				const dy = ptr.y - shapeStartPt.y;
				const dist = Math.hypot(dx, dy);

				if (dist < 2) {
					canvas.remove(activeShapeObj);
					isDrawingShape = false;
					shapeStartPt = null;
					activeShapeObj = null;
					return;
				}

				const angle = Math.atan2(dy, dx);
				const headLength = Math.max(15, selectedStrokeWidth * 2.2);

				activeShapeObj.setCoords();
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
					evented: false,
				});

				canvas.remove(activeShapeObj);
				const arrowGroup = new fabric.Group([activeShapeObj, head], {
					selectable: false,
					evented: false,
				});
				canvas.add(arrowGroup);
				canvas.requestRenderAll();
			}

			isDrawingShape = false;
			shapeStartPt = null;
			activeShapeObj = null;
			saveHistory();
			syncCanvas();
			emitSlidesUpdate();
		}

		if (hasErased) {
			saveHistory();
			emitSlidesUpdate();
			hasErased = false;
		}
	});

	initCanvasPinchZoom();

	const btnUndo = document.getElementById("btn-undo");
	const btnRedo = document.getElementById("btn-redo");
	if (btnUndo) {
		btnUndo.addEventListener("click", () => {
			const slide = getCurrentSlide();
			if (slide.historyStep > 0) {
				isHistoryAction = true;
				slide.historyStep--;
				canvas.loadFromJSON(slide.history[slide.historyStep], () => {
					setObjectsSelectable(currentMode === "select", currentMode === "select" || currentMode === "eraser");
					canvas.renderAll();
					slide.json = canvas.toJSON();
					syncCanvas();
					emitSlidesUpdate();
					isHistoryAction = false;
				});
			}
		});
	}
	if (btnRedo) {
		btnRedo.addEventListener("click", () => {
			const slide = getCurrentSlide();
			if (slide.historyStep < slide.history.length - 1) {
				isHistoryAction = true;
				slide.historyStep++;
				canvas.loadFromJSON(slide.history[slide.historyStep], () => {
					setObjectsSelectable(currentMode === "select", currentMode === "select" || currentMode === "eraser");
					canvas.renderAll();
					slide.json = canvas.toJSON();
					syncCanvas();
					emitSlidesUpdate();
					isHistoryAction = false;
				});
			}
		});
	}

	canvas.on("path:created", (e) => {
		if (gestureJustEnded) {
			canvas.remove(e.path);
		} else {
			saveHistory();
			emitSlidesUpdate();
		}
		syncCanvas();
	});

	canvas.on("object:modified", () => {
		saveHistory();
		syncCanvas();
		emitSlidesUpdate();
	});

	canvas.on("object:moving", syncCanvasThrottled);
	canvas.on("object:scaling", syncCanvasThrottled);
	canvas.on("object:rotating", syncCanvasThrottled);

	const btnShowCanvas = document.getElementById("btn-show-canvas");
	const btnClearCanvas = document.getElementById("btn-clear-canvas");
	if (btnShowCanvas) {
		btnShowCanvas.addEventListener("click", () => {
			socket.emit("change-screen", { mode: "canvas" });
			syncCanvas();
			showToast("Whiteboard ditampilkan ke layar proyektor.", "success");
		});
	}
	if (btnClearCanvas) {
		btnClearCanvas.addEventListener("click", async () => {
			const ok = await openConfirmModal({
				title: "🧹 Bersihkan Lembar Whiteboard",
				message: `Apakah Anda yakin ingin menghapus semua coretan di Lembar ${currentSlideIndex + 1}?`,
				confirmLabel: "Ya, Bersihkan",
			});
			if (!ok) return;

			canvas.clear();
			getCurrentSlide().json = null;
			saveHistory();
			socket.emit("canvas-clear");
			emitSlidesUpdate();
			showToast(`Lembar ${currentSlideIndex + 1} dibersihkan.`, "info");
		});
	}

	socket.on("slides-sync", (data) => {
		if (!data || typeof data !== "object") return;
		remoteState.isRestoringSlide = true;

		if (Array.isArray(data.slides) && data.slides.length > 0) {
			slides = data.slides.map((s) => createSlideState(s && typeof s === "object" ? (s.json ?? null) : null));
		}
		if (Number.isInteger(data.currentSlideIndex)) {
			currentSlideIndex = Math.max(0, Math.min(slides.length - 1, data.currentSlideIndex));
		}
		if (data.canvasTheme === "whiteboard" || data.canvasTheme === "blackboard") {
			updateCanvasTheme(data.canvasTheme, { emit: false });
		}

		updateSlideIndicator();
		const activeSlide = getCurrentSlide();
		if (activeSlide && activeSlide.json) {
			canvas.loadFromJSON(activeSlide.json, () => {
				setObjectsSelectable(currentMode === "select", currentMode === "select" || currentMode === "eraser");
				canvas.renderAll();
				const snap = JSON.stringify(canvas.toJSON());
				activeSlide.history = [snap];
				activeSlide.historyStep = 0;
				remoteState.isRestoringSlide = false;
			});
		} else {
			canvas.clear();
			const snap = JSON.stringify(canvas.toJSON());
			activeSlide.history = [snap];
			activeSlide.historyStep = 0;
			remoteState.isRestoringSlide = false;
		}
	});

	applyBrushSettings();
	syncMobileStyleIndicator();
	syncMobileDockActive();

	// ==========================================
	// KONTROL MOBILE DOCK & POPOVER WHITEBOARD
	// ==========================================
	const wbPropsBar = document.querySelector(".wb-props-bar");
	const topPopover = document.getElementById("wb-mobile-top-popover");
	const morePopover = document.getElementById("wb-mobile-more-tools-popover");
	const btnTopMore = document.getElementById("btn-wb-mobile-top-more");
	const btnDockStyle = document.getElementById("btn-wb-dock-style");
	const btnDockMore = document.getElementById("btn-wb-dock-more");

	const closeWbMobilePopovers = () => {
		if (wbPropsBar) wbPropsBar.classList.remove("mobile-sheet-open");
		if (topPopover) topPopover.classList.add("hidden");
		if (morePopover) morePopover.classList.add("hidden");
	};

	const bindClick = (id, handler) => {
		const el = document.getElementById(id);
		if (el) el.addEventListener("click", handler);
	};

	bindClick("btn-wb-dock-pen", () => {
		closeWbMobilePopovers();
		if (tools.pen) tools.pen.click();
	});
	bindClick("btn-wb-dock-stabilo", () => {
		closeWbMobilePopovers();
		if (tools.stabilo) tools.stabilo.click();
	});
	bindClick("btn-wb-dock-laser", () => {
		closeWbMobilePopovers();
		if (tools.laser) tools.laser.click();
	});
	bindClick("btn-wb-dock-eraser", () => {
		closeWbMobilePopovers();
		if (tools.eraser) tools.eraser.click();
	});
	bindClick("btn-wb-dock-undo", () => {
		closeWbMobilePopovers();
		if (btnUndo) btnUndo.click();
	});

	if (btnDockStyle && wbPropsBar) {
		btnDockStyle.addEventListener("click", (e) => {
			e.stopPropagation();
			const willOpen = !wbPropsBar.classList.contains("mobile-sheet-open");
			closeWbMobilePopovers();
			if (willOpen) wbPropsBar.classList.add("mobile-sheet-open");
		});
	}

	if (btnDockMore && morePopover) {
		btnDockMore.addEventListener("click", (e) => {
			e.stopPropagation();
			const willOpen = morePopover.classList.contains("hidden");
			closeWbMobilePopovers();
			if (willOpen) morePopover.classList.remove("hidden");
		});
	}

	if (btnTopMore && topPopover) {
		btnTopMore.addEventListener("click", (e) => {
			e.stopPropagation();
			const willOpen = topPopover.classList.contains("hidden");
			closeWbMobilePopovers();
			if (willOpen) topPopover.classList.remove("hidden");
		});
	}

	// Tombol aksi di dalam popover alat lainnya
	bindClick("btn-wb-m-select", () => {
		closeWbMobilePopovers();
		if (tools.select) tools.select.click();
	});
	document.querySelectorAll("[data-mobile-shape]").forEach((btn) => {
		btn.addEventListener("click", () => {
			const shapeName = btn.getAttribute("data-mobile-shape");
			if (shapeName) {
				currentShape = shapeName;
				if (shapePickerMenu) {
					shapePickerMenu.querySelectorAll(".shape-option-btn").forEach((b) => {
						b.classList.toggle("active", b.getAttribute("data-shape") === shapeName);
					});
				}
			}
			closeWbMobilePopovers();
			setActiveTool("shapes");
			canvas.isDrawingMode = false;
			setObjectsSelectable(false, false);
		});
	});
	bindClick("btn-wb-m-text", () => {
		closeWbMobilePopovers();
		if (tools.text) tools.text.click();
	});
	bindClick("btn-wb-m-redo", () => {
		closeWbMobilePopovers();
		if (btnRedo) btnRedo.click();
	});

	// Tombol aksi di dalam popover atas (Papan, Zoom, Bersihkan, Hapus)
	bindClick("btn-wb-m-theme", () => {
		closeWbMobilePopovers();
		if (btnThemeCanvas) btnThemeCanvas.click();
	});
	bindClick("btn-wb-m-zoom-out", () => {
		if (btnZoomOut) btnZoomOut.click();
	});
	bindClick("btn-wb-m-zoom-in", () => {
		if (btnZoomIn) btnZoomIn.click();
	});
	bindClick("btn-wb-m-clear", () => {
		closeWbMobilePopovers();
		if (btnClearCanvas) btnClearCanvas.click();
	});
	bindClick("btn-wb-m-del", () => {
		closeWbMobilePopovers();
		if (btnDelSlide) btnDelSlide.click();
	});

	document.addEventListener("click", (e) => {
		const t = e.target;
		const inProps = wbPropsBar && wbPropsBar.contains(t);
		const inTop = topPopover && topPopover.contains(t);
		const inMore = morePopover && morePopover.contains(t);
		const isTrigger =
			(btnDockStyle && btnDockStyle.contains(t)) ||
			(btnDockMore && btnDockMore.contains(t)) ||
			(btnTopMore && btnTopMore.contains(t));
		if (!inProps && !inTop && !inMore && !isTrigger) {
			closeWbMobilePopovers();
		}
	});
}
