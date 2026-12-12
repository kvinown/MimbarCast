import { socket } from "./socket.js";
import {
	remoteState,
	PROJECTOR_FONT_MIN,
	PROJECTOR_FONT_MAX,
	PROJECTOR_FONT_STEP,
} from "./state.js";
import { showToast, switchTab } from "./ui.js";
import { renderMirrorAlkitab, clearBibleOverlay, redrawMirrorCanvas } from "./bibleMirror.js";

const chapterCache = new Map();
let chapterRequestSeq = 0;
let searchRequestSeq = 0;

function getAlkitabEls() {
	return {
		btnPL: document.getElementById("btn-tab-pl"),
		btnPB: document.getElementById("btn-tab-pb"),
		bookList: document.getElementById("book-list"),
		chapterList: document.getElementById("chapter-list"),
		viewTitle: document.getElementById("view-title"),
		versesDisplay: document.getElementById("verses-display"),
		btnToggleFocusMode: document.getElementById("btn-toggle-focus-mode"),
		btnProjFontMinusRemote: document.getElementById("btn-proj-font-minus-remote"),
		btnProjFontPlusRemote: document.getElementById("btn-proj-font-plus-remote"),
		remoteProjFontLabel: document.getElementById("remote-proj-font-label"),
		btnOpenBookmarks: document.getElementById("btn-open-bookmarks"),
		btnCloseBookmarks: document.getElementById("btn-close-bookmarks"),
		bookmarksModal: document.getElementById("bookmarks-modal"),
		bookmarksList: document.getElementById("bookmarks-list"),
		bookmarkBadge: document.getElementById("bookmark-badge"),
		btnBookmarkCurrent: document.getElementById("btn-bookmark-current"),
		searchModal: document.getElementById("search-modal"),
		quickInput: document.getElementById("quick-search"),
		btnQuickSearch: document.getElementById("btn-quick-search"),
		modalInput: document.getElementById("input-search"),
		btnModalSearch: document.getElementById("btn-do-search"),
		btnCloseSearch: document.getElementById("btn-close-search"),
		resultsList: document.getElementById("search-results-list"),
	};
}

export function applyScrollLocally(percent) {
	const { versesDisplay } = getAlkitabEls();
	if (!versesDisplay) return;
	const scrollMax = versesDisplay.scrollHeight - versesDisplay.clientHeight;
	if (scrollMax <= 0) return;
	remoteState.isRestoringScroll = true;
	versesDisplay.scrollTop = scrollMax * percent;
	setTimeout(() => {
		remoteState.isRestoringScroll = false;
	}, 60);
}

export function sendAlkitabToProjector(explicitHighlight = undefined) {
	if (!remoteState.currentKitabObj || !remoteState.currentPasalObj) return;
	const { btnPL } = getAlkitabEls();

	remoteState.pendingServerHighlight = null;
	remoteState.pendingServerScroll = 0;

	const rawHl = explicitHighlight !== undefined ? explicitHighlight : remoteState.currentHighlightedVerse;
	const parsedHl = rawHl !== null && rawHl !== undefined && String(rawHl).trim() !== "" ? Number(rawHl) : null;
	const targetHighlight = Number.isInteger(parsedHl) && parsedHl >= 1 ? parsedHl : null;

	const title = `${remoteState.currentKitabObj.nama} ${remoteState.currentPasalObj.nomor}`;
	const screenState = {
		mode: "alkitab",
		data: {
			title,
			kitab: remoteState.currentKitabObj.nama,
			pasal: remoteState.currentPasalObj.nomor,
			isPL: btnPL ? btnPL.classList.contains("active") : true,
			verses: remoteState.currentPasalObj.ayat.map((ayat) => ({
				nomor: ayat.nomor,
				firman: ayat.firman,
			})),
		},
	};

	remoteState.pendingServerScreenState = screenState;
	socket.emit("change-screen", {
		...screenState,
		highlightVerse: targetHighlight,
	});
}

function applyHighlightLocally(verseNum, verseEndNum = null) {
	remoteState.currentHighlightedVerse = typeof verseNum === "number" ? verseNum : null;
	document.querySelectorAll(".verse-row").forEach((el) => el.classList.remove("highlighted"));
	if (remoteState.currentHighlightedVerse !== null) {
		const row = document.getElementById(`verse-${remoteState.currentHighlightedVerse}`);
		if (row) {
			row.classList.add("highlighted");
			row.scrollIntoView({ behavior: "smooth", block: "center" });
		}
		if (typeof verseEndNum === "number" && verseEndNum > remoteState.currentHighlightedVerse) {
			for (let v = remoteState.currentHighlightedVerse + 1; v <= verseEndNum; v++) {
				const extraRow = document.getElementById(`verse-${v}`);
				if (extraRow) extraRow.classList.add("highlighted");
			}
		}
	}
	if (remoteState.isBibleMirrorOpen) {
		renderMirrorAlkitab();
	}
}

async function fetchChapterData(kitabMeta, pasalNum, isPL) {
	const cacheKey = `${isPL ? "pl" : "pb"}::${kitabMeta.nama}::${pasalNum}`;
	if (chapterCache.has(cacheKey)) {
		return chapterCache.get(cacheKey);
	}

	const params = new URLSearchParams({
		kitab: kitabMeta.nama,
		pasal: String(pasalNum),
		testament: isPL ? "pl" : "pb",
	});
	const response = await fetch(`/api/alkitab/chapter?${params.toString()}`);
	const data = await response.json();

	if (!response.ok || !data || !Array.isArray(data.ayat)) {
		throw new Error((data && (data.detail || data.error)) || "Gagal memuat pasal Alkitab.");
	}

	chapterCache.set(cacheKey, data);
	return data;
}

function renderBookList(dbArray) {
	const { bookList } = getAlkitabEls();
	if (!bookList) return;
	bookList.textContent = "";
	dbArray.forEach((kitab) => {
		const li = document.createElement("li");
		li.className = "book-item";
		li.textContent = kitab.nama;
		li.onclick = () => selectBook(kitab, { emit: true });
		bookList.appendChild(li);
	});
}

async function switchTestament(isPL, options = {}) {
	const { emit = true, autoSelectFirst = true } = options;
	const { btnPL, btnPB } = getAlkitabEls();
	const targetDb = isPL ? remoteState.dbPL : remoteState.dbPB;
	if (btnPL) btnPL.classList.toggle("active", isPL);
	if (btnPB) btnPB.classList.toggle("active", !isPL);
	renderBookList(targetDb);
	if (autoSelectFirst && targetDb.length > 0) {
		return selectBook(targetDb[0], { emit });
	}
}

async function selectBook(kitab, options = {}) {
	if (!kitab) return;
	const { emit = true, autoSelectChapter = true } = options;
	const { chapterList } = getAlkitabEls();
	remoteState.currentKitabObj = kitab;

	document.querySelectorAll(".book-item").forEach((el) => {
		el.classList.toggle("active", el.textContent === kitab.nama);
	});

	if (chapterList) {
		chapterList.textContent = "";
		const pasalNums = Array.isArray(kitab.pasalNumbers) ? kitab.pasalNumbers : [];
		pasalNums.forEach((pasalNum) => {
			const li = document.createElement("li");
			li.className = "chapter-item";
			li.textContent = `${pasalNum}`;
			li.onclick = () => {
				const sidebar = document.getElementById("bible-sidebar");
				if (sidebar) sidebar.classList.remove("mobile-open");
				selectChapter(pasalNum, { emit: true });
			};
			chapterList.appendChild(li);
		});

		if (autoSelectChapter && pasalNums.length > 0) {
			await selectChapter(pasalNums[0], { emit });
		}
	}
}

async function selectChapter(pasalNum, options = {}) {
	if (!pasalNum || !remoteState.currentKitabObj) return;
	const { emit = true, forceEmit = false } = options;
	const { btnPL, viewTitle, versesDisplay } = getAlkitabEls();
	const num = Number(pasalNum);
	const isPL = btnPL ? btnPL.classList.contains("active") : true;
	const reqSeq = ++chapterRequestSeq;
	const targetKitab = remoteState.currentKitabObj;

	remoteState.currentHighlightedVerse = null;
	const nextTitle = `${targetKitab.nama} ${num}`;
	if (viewTitle) viewTitle.textContent = nextTitle;
	const mobileTitleEl = document.getElementById("mobile-bible-title");
	if (mobileTitleEl) mobileTitleEl.textContent = nextTitle;

	document.querySelectorAll(".chapter-item").forEach((el) => {
		el.classList.toggle("active", el.textContent === String(num));
	});

	try {
		const chapterData = await fetchChapterData(targetKitab, num, isPL);
		if (reqSeq !== chapterRequestSeq) return;

		remoteState.currentPasalObj = {
			nomor: chapterData.pasal,
			ayat: chapterData.ayat,
		};

		if (versesDisplay) {
			versesDisplay.textContent = "";
			const fragment = document.createDocumentFragment();
			remoteState.currentPasalObj.ayat.forEach((ayat) => {
				const row = document.createElement("div");
				row.className = "verse-row";
				row.id = `verse-${ayat.nomor}`;

				const numDiv = document.createElement("div");
				numDiv.className = "verse-num";
				numDiv.textContent = String(ayat.nomor);

				const textDiv = document.createElement("div");
				textDiv.className = "verse-text";
				textDiv.textContent = ayat.firman || "";

				row.appendChild(numDiv);
				row.appendChild(textDiv);

				row.onclick = () => {
					remoteState.pendingServerHighlight = null;
					document.querySelectorAll(".verse-row").forEach((el) => el.classList.remove("highlighted"));
					if (remoteState.currentHighlightedVerse === ayat.nomor) {
						remoteState.currentHighlightedVerse = null;
					} else {
						remoteState.currentHighlightedVerse = ayat.nomor;
						row.classList.add("highlighted");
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
						sendAlkitabToProjector();
					} else {
						socket.emit("alkitab-highlight", remoteState.currentHighlightedVerse);
					}

					if (remoteState.isBibleMirrorOpen) {
						renderMirrorAlkitab();
					}
				};
				fragment.appendChild(row);
			});
			versesDisplay.appendChild(fragment);
			versesDisplay.scrollTop = 0;
		}

		if (emit && (forceEmit || remoteState.currentTab === "alkitab")) {
			remoteState.pendingServerHighlight = null;
			remoteState.pendingServerScroll = 0;
			sendAlkitabToProjector();
			clearBibleOverlay({ emit: true });
		} else {
			clearBibleOverlay({ emit: false });
		}
		if (remoteState.isBibleMirrorOpen) {
			renderMirrorAlkitab();
		}
	} catch (error) {
		if (reqSeq !== chapterRequestSeq) return;
		console.error("Gagal memuat pasal:", error);
		if (versesDisplay) {
			versesDisplay.textContent = "";
			const errDiv = document.createElement("div");
			errDiv.style.cssText = "text-align: center; color: #e74c3c; margin-top: 40px;";
			errDiv.textContent = `❌ ${error.message || "Gagal memuat pasal Alkitab."}`;
			versesDisplay.appendChild(errDiv);
		}
	}
}

export async function jumpToBibleReference(rawRef, options = {}) {
	const { switchToAlkitabTab = true, showFeedback = true } = options;
	const trimmed = String(rawRef || "").trim();
	if (!trimmed) return { ok: false, status: 400, error: "Referensi kosong." };

	const params = new URLSearchParams({ ref: trimmed });
	const response = await fetch(`/api/alkitab/jump?${params.toString()}`);
	const data = await response.json().catch(() => null);

	if (!response.ok || !data || !Array.isArray(data.ayat)) {
		return {
			ok: false,
			status: response.status,
			error: (data && data.error) || "Referensi Alkitab tidak dikenali.",
		};
	}

	const cacheKey = `${data.isPL ? "pl" : "pb"}::${data.kitab}::${data.pasal}`;
	chapterCache.set(cacheKey, {
		kitab: data.kitab,
		singkatan: data.singkatan,
		isPL: data.isPL,
		pasal: data.pasal,
		ayat: data.ayat,
	});

	if (switchToAlkitabTab) {
		switchTab("alkitab", { emit: false });
	}

	const targetDb = data.isPL ? remoteState.dbPL : remoteState.dbPB;
	const targetKitab = targetDb.find((k) => k.nama === data.kitab);
	if (!targetKitab) {
		return { ok: false, status: 404, error: `Kitab ${data.kitab} belum dimuat.` };
	}

	await switchTestament(!!data.isPL, { emit: false, autoSelectFirst: false });
	await selectBook(targetKitab, { emit: false, autoSelectChapter: false });
	await selectChapter(data.pasal, { emit: true, forceEmit: true });

	const targetVerse = typeof data.targetVerse === "number" ? data.targetVerse : null;
	const targetVerseEnd = typeof data.targetVerseEnd === "number" ? data.targetVerseEnd : null;

	remoteState.pendingServerHighlight = null;
	remoteState.pendingServerScroll = 0;

	if (targetVerse !== null) {
		applyHighlightLocally(targetVerse, targetVerseEnd);
		socket.emit("alkitab-highlight", targetVerse);
		const { versesDisplay } = getAlkitabEls();
		const targetRow = document.getElementById(`verse-${targetVerse}`);
		if (versesDisplay && targetRow) {
			versesDisplay.scrollTop = Math.max(0, targetRow.offsetTop - versesDisplay.offsetTop - 20);
		}
	}

	let refLabel = `${data.kitab} ${data.pasal}`;
	if (targetVerse !== null) {
		refLabel += `:${targetVerse}`;
		if (targetVerseEnd !== null && targetVerseEnd > targetVerse) {
			refLabel += `-${targetVerseEnd}`;
		}
	}

	let excerpt = "";
	if (targetVerse !== null) {
		const verseObj = data.ayat.find((v) => Number(v.nomor) === Number(targetVerse));
		if (verseObj) excerpt = verseObj.firman || "";
	} else if (data.ayat.length > 0) {
		excerpt = data.ayat[0].firman || "";
	}

	if (showFeedback) {
		showToast(`🚀 Menampilkan ${refLabel}`, "success");
	}

	return { ok: true, data, refLabel, excerpt };
}

function updateRemoteProjectorFontUI(size) {
	const { remoteProjFontLabel } = getAlkitabEls();
	const mirrorBibleStage = document.getElementById("mirror-bible-stage");
	const num = Math.round(Number(size));
	remoteState.projectorFontSize = Number.isFinite(num)
		? Math.max(PROJECTOR_FONT_MIN, Math.min(PROJECTOR_FONT_MAX, num))
		: 44;
	if (remoteProjFontLabel) remoteProjFontLabel.textContent = String(remoteState.projectorFontSize);
	if (mirrorBibleStage) {
		mirrorBibleStage.style.setProperty("--stage-font-size", `${remoteState.projectorFontSize}px`);
		mirrorBibleStage.style.setProperty("--proj-font-size", `${remoteState.projectorFontSize}px`);
	}
	if (remoteState.isBibleMirrorOpen) {
		if (remoteState.isFocusMode && remoteState.currentHighlightedVerse !== null) {
			renderMirrorAlkitab();
		}
		requestAnimationFrame(redrawMirrorCanvas);
	}
}

function getFirstVisibleVerseNumber() {
	const { versesDisplay } = getAlkitabEls();
	if (!remoteState.currentPasalObj || !Array.isArray(remoteState.currentPasalObj.ayat) || remoteState.currentPasalObj.ayat.length === 0) {
		return null;
	}
	const rows = versesDisplay ? versesDisplay.querySelectorAll(".verse-row") : [];
	const containerTop = versesDisplay ? versesDisplay.scrollTop : 0;
	for (const row of rows) {
		if (row.offsetTop + row.offsetHeight >= containerTop + 10) {
			const parsed = Number(row.id.replace("verse-", ""));
			if (Number.isFinite(parsed)) return parsed;
		}
	}
	return remoteState.currentPasalObj.ayat[0].nomor;
}

function updateFocusModeUI(active) {
	const { btnToggleFocusMode } = getAlkitabEls();
	remoteState.isFocusMode = !!active;
	if (btnToggleFocusMode) {
		btnToggleFocusMode.classList.toggle("active", remoteState.isFocusMode);
		btnToggleFocusMode.textContent = remoteState.isFocusMode ? "🎯 Fokus: AKTIF" : "🎯 Fokus 1 Ayat";
	}
	if (remoteState.isBibleMirrorOpen) {
		renderMirrorAlkitab();
	}
}

function findBookAndChapterFromState(data) {
	if (!data) return null;
	let kitabName = data.kitab || null;
	let pasalNum = data.pasal ? Number(data.pasal) : null;

	if ((!kitabName || !Number.isInteger(pasalNum)) && data.title) {
		const match = data.title.match(/^(.*)\s+(\d+)$/);
		if (match) {
			kitabName = match[1].trim();
			pasalNum = Number(match[2]);
		}
	}
	if (!kitabName || !Number.isInteger(pasalNum)) return null;

	let isPL = true;
	let targetKitab = null;
	if (typeof data.isPL === "boolean") {
		isPL = data.isPL;
		targetKitab = (isPL ? remoteState.dbPL : remoteState.dbPB).find((k) => k.nama === kitabName);
	}
	if (!targetKitab) {
		isPL = true;
		targetKitab = remoteState.dbPL.find((k) => k.nama === kitabName);
		if (!targetKitab) {
			isPL = false;
			targetKitab = remoteState.dbPB.find((k) => k.nama === kitabName);
		}
	}
	if (!targetKitab) return null;

	const hasPasal = Array.isArray(targetKitab.pasalNumbers) && targetKitab.pasalNumbers.includes(pasalNum);
	if (!hasPasal) return null;

	return { isPL, targetKitab, targetPasalNum: pasalNum };
}

async function applyServerScreenState(state) {
	if (!state || typeof state !== "object") return;
	remoteState.pendingServerScreenState = state;

	if (state.mode === "idle" || state.mode === "material") return;

	if (state.mode === "canvas") {
		if (
			remoteState.currentTab !== "canvas" &&
			remoteState.currentTab !== "notes" &&
			remoteState.currentTab !== "materials"
		) {
			switchTab("canvas", { emit: false });
		}
		return;
	}

	if (state.mode === "alkitab") {
		if (!remoteState.bibleLoaded) return;

		const resolved = findBookAndChapterFromState(state.data);
		if (!resolved) return;

		const alreadySameChapter =
			remoteState.currentTab === "alkitab" &&
			remoteState.currentKitabObj &&
			remoteState.currentPasalObj &&
			remoteState.currentKitabObj.nama === resolved.targetKitab.nama &&
			remoteState.currentPasalObj.nomor === resolved.targetPasalNum;

		if (!alreadySameChapter) {
			if (remoteState.currentTab !== "notes" && remoteState.currentTab !== "materials") {
				switchTab("alkitab", { emit: false });
			}
			await switchTestament(resolved.isPL, { emit: false, autoSelectFirst: false });
			await selectBook(resolved.targetKitab, { emit: false, autoSelectChapter: false });
			await selectChapter(resolved.targetPasalNum, { emit: false });
		}

		if (remoteState.pendingServerHighlight !== null) {
			const pendingHl = remoteState.pendingServerHighlight;
			remoteState.pendingServerHighlight = null;
			applyHighlightLocally(pendingHl);
		}
		if (remoteState.pendingServerScroll > 0) {
			const pendingSc = remoteState.pendingServerScroll;
			remoteState.pendingServerScroll = 0;
			applyScrollLocally(pendingSc);
		}
	}
}

function updateBookmarkBadge() {
	const { bookmarkBadge } = getAlkitabEls();
	if (bookmarkBadge) bookmarkBadge.textContent = String(remoteState.sermonBookmarks.length);
}

function renderBookmarksList() {
	const { bookmarksList, bookmarksModal } = getAlkitabEls();
	if (!bookmarksList) return;
	if (remoteState.sermonBookmarks.length === 0) {
		bookmarksList.textContent = "";
		const empty = document.createElement("div");
		empty.style.cssText = "text-align: center; color: #7f8c8d; padding: 30px 0;";
		empty.textContent = "Belum ada ayat khotbah yang disimpan. Pilih pasal atau ayat lalu klik tombol ⭐ Simpan.";
		bookmarksList.appendChild(empty);
		return;
	}

	bookmarksList.textContent = "";
	remoteState.sermonBookmarks.forEach((bm, idx) => {
		const card = document.createElement("div");
		card.className = "bookmark-card";

		const infoDiv = document.createElement("div");
		const titleDiv = document.createElement("div");
		titleDiv.className = "bookmark-title";
		titleDiv.textContent = bm.title;
		const previewDiv = document.createElement("div");
		previewDiv.className = "bookmark-preview";
		previewDiv.textContent = bm.preview || "";
		infoDiv.appendChild(titleDiv);
		infoDiv.appendChild(previewDiv);

		const actionsDiv = document.createElement("div");
		actionsDiv.className = "bookmark-actions";

		const showBtn = document.createElement("button");
		showBtn.className = "btn-bookmark-show";
		showBtn.textContent = "🚀 Tampilkan";
		showBtn.onclick = async () => {
			if (bookmarksModal) bookmarksModal.classList.remove("active");
			remoteState.pendingServerHighlight = null;
			remoteState.pendingServerScroll = 0;
			switchTab("alkitab", { emit: false });

			const rawTitle = typeof bm.title === "string" ? bm.title.trim() : "";
			const titleMatch = rawTitle.match(/^(.*?)\s+(\d+)(?::(\d+))?(?:-\d+)?$/);
			const fallbackKitab = titleMatch ? titleMatch[1].trim() : "";
			const fallbackPasal = titleMatch ? Number(titleMatch[2]) : null;
			const fallbackAyat = titleMatch && titleMatch[3] ? Number(titleMatch[3]) : null;

			const targetKitabName =
				typeof bm.kitab === "string" && bm.kitab.trim() ? bm.kitab.trim() : fallbackKitab;
			const rawPasal =
				bm.pasal !== null && bm.pasal !== undefined && String(bm.pasal).trim() !== ""
					? Number(bm.pasal)
					: null;
			const bmPasal = Number.isInteger(rawPasal) && rawPasal >= 1 ? rawPasal : fallbackPasal;

			const rawAyat =
				bm.ayat !== null && bm.ayat !== undefined && String(bm.ayat).trim() !== ""
					? Number(bm.ayat)
					: null;
			const bmAyat =
				Number.isInteger(rawAyat) && rawAyat >= 1
					? rawAyat
					: Number.isInteger(fallbackAyat) && fallbackAyat >= 1
						? fallbackAyat
						: null;

			let resolvedIsPL = !!bm.isPL;
			let targetKitab = (resolvedIsPL ? remoteState.dbPL : remoteState.dbPB).find(
				(k) => k.nama === targetKitabName
			);
			if (!targetKitab && targetKitabName) {
				const plMatch = remoteState.dbPL.find((k) => k.nama === targetKitabName);
				const pbMatch = remoteState.dbPB.find((k) => k.nama === targetKitabName);
				if (plMatch) {
					resolvedIsPL = true;
					targetKitab = plMatch;
				} else if (pbMatch) {
					resolvedIsPL = false;
					targetKitab = pbMatch;
				}
			}

			if (targetKitab && Number.isInteger(bmPasal) && bmPasal >= 1) {
				await switchTestament(resolvedIsPL, { emit: false, autoSelectFirst: false });
				await selectBook(targetKitab, { emit: false, autoSelectChapter: false });
				const hasPasal =
					Array.isArray(targetKitab.pasalNumbers) && targetKitab.pasalNumbers.includes(bmPasal);
				if (hasPasal) {
					await selectChapter(bmPasal, { emit: false });
					applyHighlightLocally(bmAyat);
					if (bmAyat !== null) {
						const { versesDisplay } = getAlkitabEls();
						const targetRow = document.getElementById(`verse-${bmAyat}`);
						if (versesDisplay && targetRow) {
							versesDisplay.scrollTop = Math.max(0, targetRow.offsetTop - versesDisplay.offsetTop - 20);
						}
					}
					sendAlkitabToProjector(bmAyat);
					clearBibleOverlay({ emit: true });
				}
			}
		};

		const delBtn = document.createElement("button");
		delBtn.className = "btn-bookmark-del";
		delBtn.title = "Hapus";
		delBtn.textContent = "✕";
		delBtn.onclick = () => {
			remoteState.sermonBookmarks.splice(idx, 1);
			socket.emit("bookmarks-update", remoteState.sermonBookmarks);
			renderBookmarksList();
			updateBookmarkBadge();
			showToast("Ayat dihapus dari daftar khotbah.", "info");
		};

		actionsDiv.appendChild(showBtn);
		actionsDiv.appendChild(delBtn);
		card.appendChild(infoDiv);
		card.appendChild(actionsDiv);
		bookmarksList.appendChild(card);
	});
}

function escapeRegExp(str) {
	return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function appendHighlightedVerseNodes(parentEl, text, keyword) {
	if (!keyword) {
		parentEl.textContent = text;
		return;
	}
	const regex = new RegExp(`(${escapeRegExp(keyword)})`, "gi");
	let lastIndex = 0;
	let match;
	while ((match = regex.exec(text)) !== null) {
		if (match.index > lastIndex) {
			parentEl.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
		}
		const mark = document.createElement("mark");
		mark.className = "search-highlight";
		mark.textContent = match[0];
		parentEl.appendChild(mark);
		lastIndex = regex.lastIndex;
		if (match[0].length === 0) break;
	}
	if (lastIndex < text.length) {
		parentEl.appendChild(document.createTextNode(text.slice(lastIndex)));
	}
}

async function executeSearch(keyword) {
	const { resultsList, searchModal, versesDisplay } = getAlkitabEls();
	const trimmed = keyword.trim();
	if (!trimmed || !resultsList) return;
	const reqSeq = ++searchRequestSeq;

	resultsList.textContent = "";
	const loadingLi = document.createElement("li");
	loadingLi.className = "search-result-item";
	const loadingDiv = document.createElement("div");
	loadingDiv.className = "search-text";
	loadingDiv.textContent = "Mencari firman...";
	loadingLi.appendChild(loadingDiv);
	resultsList.appendChild(loadingLi);

	try {
		const params = new URLSearchParams({ q: trimmed, limit: "100" });
		const response = await fetch(`/api/alkitab/search?${params.toString()}`);
		const data = await response.json();
		if (reqSeq !== searchRequestSeq) return;

		if (!response.ok || !data || !Array.isArray(data.results)) {
			throw new Error((data && (data.detail || data.error)) || "Gagal mencari ayat Alkitab.");
		}

		resultsList.textContent = "";
		if (data.results.length === 0) {
			const emptyLi = document.createElement("li");
			emptyLi.className = "search-result-item";
			const emptyDiv = document.createElement("div");
			emptyDiv.className = "search-text";
			emptyDiv.appendChild(document.createTextNode('Tidak ditemukan hasil untuk "'));
			const bold = document.createElement("b");
			bold.textContent = trimmed;
			emptyDiv.appendChild(bold);
			emptyDiv.appendChild(document.createTextNode('".'));
			emptyLi.appendChild(emptyDiv);
			resultsList.appendChild(emptyLi);
			return;
		}

		const fragment = document.createDocumentFragment();
		data.results.forEach((res) => {
			const li = document.createElement("li");
			li.className = "search-result-item";

			const refDiv = document.createElement("div");
			refDiv.className = "search-ref";
			refDiv.textContent = `${res.kitab} ${res.pasal}:${res.ayat}`;

			const textDiv = document.createElement("div");
			textDiv.className = "search-text";
			appendHighlightedVerseNodes(textDiv, res.firman || "", trimmed);

			li.appendChild(refDiv);
			li.appendChild(textDiv);

			li.onclick = async () => {
				if (searchModal) searchModal.style.display = "none";
				const targetDb = res.isPL ? remoteState.dbPL : remoteState.dbPB;
				await switchTestament(!!res.isPL, { emit: false, autoSelectFirst: false });
				const targetKitab = targetDb.find((k) => k.nama === res.kitab);
				if (targetKitab) {
					await selectBook(targetKitab, { emit: false, autoSelectChapter: false });
					await selectChapter(res.pasal, { emit: true });
					const targetRow = document.getElementById(`verse-${res.ayat}`);
					if (targetRow) {
						targetRow.click();
						if (versesDisplay) {
							versesDisplay.scrollTop = targetRow.offsetTop - versesDisplay.offsetTop - 20;
						}
					}
				}
			};
			fragment.appendChild(li);
		});
		resultsList.appendChild(fragment);
	} catch (error) {
		if (reqSeq !== searchRequestSeq) return;
		console.error("Gagal melakukan pencarian:", error);
		resultsList.textContent = "";
		const errLi = document.createElement("li");
		errLi.className = "search-result-item";
		const errDiv = document.createElement("div");
		errDiv.className = "search-text";
		errDiv.style.color = "#e74c3c";
		errDiv.textContent = `❌ ${error.message || "Gagal mencari ayat."}`;
		errLi.appendChild(errDiv);
		resultsList.appendChild(errLi);
	}
}

async function handleQuickSearchSubmit() {
	const { quickInput, modalInput, searchModal } = getAlkitabEls();
	if (!quickInput) return;
	const raw = quickInput.value.trim();

	if (!raw) {
		if (modalInput) modalInput.value = "";
		if (searchModal) searchModal.style.display = "flex";
		return;
	}

	try {
		const jumpResult = await jumpToBibleReference(raw, { switchToAlkitabTab: true, showFeedback: true });
		if (jumpResult.ok) return;

		if (
			jumpResult.status === 404 &&
			typeof jumpResult.error === "string" &&
			(jumpResult.error.startsWith("Pasal ") || jumpResult.error.startsWith("Ayat "))
		) {
			showToast(jumpResult.error, "warning");
			return;
		}
	} catch (error) {
		console.warn("Quick Jump fallback ke pencarian kata:", error);
	}

	if (modalInput) modalInput.value = raw;
	if (searchModal) searchModal.style.display = "flex";
	executeSearch(raw);
}

async function fetchAlkitab() {
	const { viewTitle, versesDisplay } = getAlkitabEls();
	try {
		const response = await fetch("/api/alkitab/books");
		const data = await response.json();

		if (!response.ok || !data || !Array.isArray(data.perjanjian_lama) || !Array.isArray(data.perjanjian_baru)) {
			throw new Error((data && (data.detail || data.error)) || "Format metadata Alkitab tidak valid.");
		}

		remoteState.dbPL = data.perjanjian_lama;
		remoteState.dbPB = data.perjanjian_baru;
		remoteState.bibleLoaded = true;

		if (remoteState.pendingServerScreenState && remoteState.pendingServerScreenState.mode === "alkitab") {
			await applyServerScreenState(remoteState.pendingServerScreenState);
		} else {
			renderBookList(remoteState.dbPL);
			if (remoteState.dbPL.length > 0) {
				await selectBook(remoteState.dbPL[0], { emit: false });
			}
			if (remoteState.pendingServerScreenState && remoteState.pendingServerScreenState.mode === "canvas") {
				switchTab("canvas", { emit: false });
			}
		}
	} catch (error) {
		console.error("Gagal memuat data Alkitab:", error);
		if (viewTitle) viewTitle.textContent = "Database Alkitab Gagal Dimuat";
		if (versesDisplay) {
			versesDisplay.textContent = "";
			const errWrap = document.createElement("div");
			errWrap.style.cssText = "text-align: center; color: #e74c3c; margin-top: 40px; padding: 20px;";
			const errTitle = document.createElement("h3");
			errTitle.textContent = "❌ Database Alkitab tidak dapat dimuat";
			const errMsg = document.createElement("p");
			errMsg.style.color = "#555";
			errMsg.textContent = error.message || "Pastikan file data/alkitab-tb.json tersedia di server.";
			errWrap.appendChild(errTitle);
			errWrap.appendChild(errMsg);
			versesDisplay.appendChild(errWrap);
		}
	}
}

export function initAlkitab() {
	const {
		btnPL,
		btnPB,
		versesDisplay,
		btnToggleFocusMode,
		btnProjFontMinusRemote,
		btnProjFontPlusRemote,
		btnOpenBookmarks,
		btnCloseBookmarks,
		bookmarksModal,
		btnBookmarkCurrent,
		btnQuickSearch,
		quickInput,
		btnModalSearch,
		modalInput,
		btnCloseSearch,
		searchModal,
	} = getAlkitabEls();

	if (btnPL) btnPL.addEventListener("click", () => switchTestament(true, { emit: true, autoSelectFirst: true }));
	if (btnPB) btnPB.addEventListener("click", () => switchTestament(false, { emit: true, autoSelectFirst: true }));

	if (btnOpenBookmarks) {
		btnOpenBookmarks.addEventListener("click", () => {
			renderBookmarksList();
			if (bookmarksModal) bookmarksModal.classList.add("active");
		});
	}
	if (btnCloseBookmarks) {
		btnCloseBookmarks.addEventListener("click", () => {
			if (bookmarksModal) bookmarksModal.classList.remove("active");
		});
	}

	if (btnBookmarkCurrent) {
		btnBookmarkCurrent.addEventListener("click", () => {
			if (!remoteState.currentKitabObj || !remoteState.currentPasalObj) return;

			let title = `${remoteState.currentKitabObj.nama} ${remoteState.currentPasalObj.nomor}`;
			let preview = "";
			const ayatNum =
				typeof remoteState.currentHighlightedVerse === "number"
					? remoteState.currentHighlightedVerse
					: null;
			const pasalNum = Number(remoteState.currentPasalObj.nomor);

			if (ayatNum) {
				title += `:${ayatNum}`;
				const ayatObj = remoteState.currentPasalObj.ayat.find((a) => a.nomor === ayatNum);
				if (ayatObj) preview = ayatObj.firman;
			} else if (remoteState.currentPasalObj.ayat.length > 0) {
				preview = remoteState.currentPasalObj.ayat[0].firman;
			}

			const exists = remoteState.sermonBookmarks.some((b) => b.title === title);
			if (!exists) {
				remoteState.sermonBookmarks.push({
					title,
					preview,
					kitab: remoteState.currentKitabObj.nama,
					pasal: pasalNum,
					ayat: ayatNum,
					isPL: btnPL ? btnPL.classList.contains("active") : true,
				});
				socket.emit("bookmarks-update", remoteState.sermonBookmarks);
				updateBookmarkBadge();
				showToast(`⭐ Disimpan ke Khotbah: ${title}`, "success");
			} else {
				showToast(`ℹ️ ${title} sudah ada di daftar khotbah.`, "warning");
			}
		});
	}

	if (btnProjFontMinusRemote) {
		btnProjFontMinusRemote.addEventListener("click", () => {
			const next = Math.max(PROJECTOR_FONT_MIN, remoteState.projectorFontSize - PROJECTOR_FONT_STEP);
			updateRemoteProjectorFontUI(next);
			socket.emit("projector-font-update", next);
		});
	}
	if (btnProjFontPlusRemote) {
		btnProjFontPlusRemote.addEventListener("click", () => {
			const next = Math.min(PROJECTOR_FONT_MAX, remoteState.projectorFontSize + PROJECTOR_FONT_STEP);
			updateRemoteProjectorFontUI(next);
			socket.emit("projector-font-update", next);
		});
	}

	if (btnToggleFocusMode) {
		btnToggleFocusMode.addEventListener("click", () => {
			const nextFocus = !remoteState.isFocusMode;
			if (nextFocus && remoteState.currentHighlightedVerse === null) {
				const firstVis = getFirstVisibleVerseNumber();
				if (firstVis !== null) {
					applyHighlightLocally(firstVis);
					const currentTitle =
						remoteState.currentKitabObj && remoteState.currentPasalObj
							? `${remoteState.currentKitabObj.nama} ${remoteState.currentPasalObj.nomor}`
							: null;
					const serverTitle =
						remoteState.pendingServerScreenState && remoteState.pendingServerScreenState.data
							? remoteState.pendingServerScreenState.data.title
							: null;
					if (
						!remoteState.pendingServerScreenState ||
						remoteState.pendingServerScreenState.mode !== "alkitab" ||
						serverTitle !== currentTitle
					) {
						sendAlkitabToProjector();
					} else {
						socket.emit("alkitab-highlight", firstVis);
					}
				}
			}
			updateFocusModeUI(nextFocus);
			socket.emit("alkitab-focus-mode", nextFocus);
		});
	}

	if (versesDisplay) {
		versesDisplay.addEventListener("scroll", () => {
			if (remoteState.isRestoringScroll) return;
			const scrollMax = versesDisplay.scrollHeight - versesDisplay.clientHeight;
			if (scrollMax > 0) {
				socket.emit("alkitab-scroll", versesDisplay.scrollTop / scrollMax);
			}
		});
	}

	let verseFontSize = 18;
	const btnFontPlus = document.getElementById("btn-font-plus");
	const btnFontMinus = document.getElementById("btn-font-minus");
	if (btnFontPlus && versesDisplay) {
		btnFontPlus.addEventListener("click", () => {
			if (verseFontSize < 50) {
				verseFontSize += 2;
				versesDisplay.style.fontSize = `${verseFontSize}px`;
			}
		});
	}
	if (btnFontMinus && versesDisplay) {
		btnFontMinus.addEventListener("click", () => {
			if (verseFontSize > 12) {
				verseFontSize -= 2;
				versesDisplay.style.fontSize = `${verseFontSize}px`;
			}
		});
	}

	if (btnQuickSearch) btnQuickSearch.addEventListener("click", handleQuickSearchSubmit);
	if (quickInput) {
		quickInput.addEventListener("keypress", (e) => {
			if (e.key === "Enter") {
				e.preventDefault();
				handleQuickSearchSubmit();
			}
		});
	}
	if (btnModalSearch) btnModalSearch.addEventListener("click", () => executeSearch(modalInput ? modalInput.value : ""));
	if (modalInput) {
		modalInput.addEventListener("keypress", (e) => {
			if (e.key === "Enter") executeSearch(modalInput.value);
		});
	}
	if (btnCloseSearch) {
		btnCloseSearch.addEventListener("click", () => {
			if (searchModal) searchModal.style.display = "none";
		});
	}

	socket.on("bookmarks-sync", (list) => {
		remoteState.sermonBookmarks = Array.isArray(list) ? list.map((b) => ({ ...b })) : [];
		updateBookmarkBadge();
		if (bookmarksModal && bookmarksModal.classList.contains("active")) {
			renderBookmarksList();
		}
	});
	socket.on("projector-font-sync", (size) => updateRemoteProjectorFontUI(size));
	socket.on("alkitab-focus-sync", (active) => updateFocusModeUI(active));
	socket.on("sync-state", (state) => applyServerScreenState(state));
	socket.on("alkitab-highlight", (verseNum) => {
		const normalized = typeof verseNum === "number" ? verseNum : null;
		if (remoteState.bibleLoaded) {
			remoteState.pendingServerHighlight = null;
			applyHighlightLocally(normalized);
		} else {
			remoteState.pendingServerHighlight = normalized;
		}
	});
	socket.on("alkitab-scroll", (percent) => {
		const num = Number(percent);
		const normalized = Number.isFinite(num) ? Math.max(0, Math.min(1, num)) : 0;
		if (remoteState.bibleLoaded) {
			remoteState.pendingServerScroll = 0;
			applyScrollLocally(normalized);
		} else {
			remoteState.pendingServerScroll = normalized;
		}
	});

	updateRemoteProjectorFontUI(remoteState.projectorFontSize);
	fetchAlkitab();

	// Kontrol Mobile Alkitab (Drawer Kitab/Pasal, Quick Search, & Popover Pengaturan)
	const bibleSidebar = document.getElementById("bible-sidebar");
	const btnMobilePicker = document.getElementById("btn-mobile-bible-picker");
	const btnCloseBibleDrawer = document.getElementById("btn-close-bible-drawer");
	const btnMobileAnnot = document.getElementById("btn-mobile-bible-annot");
	const btnToggleBibleAnnot = document.getElementById("btn-toggle-bible-annot");
	const btnMobileSearch = document.getElementById("btn-mobile-bible-search");
	const mobileSearchBar = document.getElementById("mobile-bible-search-bar");
	const mobileQuickInput = document.getElementById("mobile-quick-search");
	const btnMobileDoSearch = document.getElementById("btn-mobile-do-search");
	const btnMobileSettings = document.getElementById("btn-mobile-bible-settings");
	const bibleContentHeader = document.querySelector(".bible-content-header");

	if (btnMobilePicker && bibleSidebar) {
		btnMobilePicker.addEventListener("click", () => {
			if (bibleContentHeader) bibleContentHeader.classList.remove("mobile-settings-open");
			bibleSidebar.classList.toggle("mobile-open");
		});
	}
	if (btnCloseBibleDrawer && bibleSidebar) {
		btnCloseBibleDrawer.addEventListener("click", () => {
			bibleSidebar.classList.remove("mobile-open");
		});
	}
	if (btnMobileAnnot && btnToggleBibleAnnot) {
		btnMobileAnnot.addEventListener("click", () => {
			if (bibleContentHeader) bibleContentHeader.classList.remove("mobile-settings-open");
			btnToggleBibleAnnot.click();
		});
	}
	if (btnMobileSearch && mobileSearchBar) {
		btnMobileSearch.addEventListener("click", () => {
			if (bibleContentHeader) bibleContentHeader.classList.remove("mobile-settings-open");
			const willShow = mobileSearchBar.classList.contains("hidden");
			mobileSearchBar.classList.toggle("hidden", !willShow);
			if (willShow && mobileQuickInput) {
				setTimeout(() => mobileQuickInput.focus(), 40);
			}
		});
	}
	const submitMobileSearch = async () => {
		if (!mobileQuickInput) return;
		if (quickInput) quickInput.value = mobileQuickInput.value;
		await handleQuickSearchSubmit();
		if (mobileSearchBar && mobileQuickInput.value.trim() !== "") {
			mobileSearchBar.classList.add("hidden");
		}
	};
	if (btnMobileDoSearch) btnMobileDoSearch.addEventListener("click", submitMobileSearch);
	if (mobileQuickInput) {
		mobileQuickInput.addEventListener("keypress", (e) => {
			if (e.key === "Enter") {
				e.preventDefault();
				submitMobileSearch();
			}
		});
	}
	if (btnMobileSettings && bibleContentHeader) {
		btnMobileSettings.addEventListener("click", (e) => {
			e.stopPropagation();
			bibleContentHeader.classList.toggle("mobile-settings-open");
		});
		document.addEventListener("click", (e) => {
			if (!bibleContentHeader.classList.contains("mobile-settings-open")) return;
			if (!bibleContentHeader.contains(e.target) && e.target !== btnMobileSettings) {
				bibleContentHeader.classList.remove("mobile-settings-open");
			}
		});
	}
}
