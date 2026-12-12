import { socket } from "./socket.js";
import { remoteState } from "./state.js";
import { openConfirmModal, openTextModal, showToast, switchTab } from "./ui.js";
import { jumpToBibleReference } from "./alkitab.js";

const NOTES_FONT_KEY = "mimbarcast_notes_font_size";
const NOTES_STAY_KEY = "mimbarcast_notes_stay";
const NOTES_FONT_MIN = 14;
const NOTES_FONT_MAX = 32;
const NOTES_FONT_STEP = 2;

const BIBLE_REF_REGEX = new RegExp(
	"(?<![A-Za-z0-9])(" +
		"(?:Kisah\\s+Para\\s+Rasul|Kidung\\s+Agung|Hakim-?hakim|" +
		"(?:1|2)\\s*(?:Samuel|Sam|Sa|Raja-?raja|Raj|Ra|Tawarikh|Taw|Ta|Korintus|Kor|Ko|Tesalonika|Tes|Te|Timotius|Tim|Ti|Petrus|Pet|Ptr|Pt|Yohanes|Yoh|Yo)|" +
		"3\\s*(?:Yohanes|Yoh|Yo)|" +
		"Kejadian|Kej|Kj|Keluaran|Kel|Kl|Imamat|Ima|Im|Bilangan|Bil|Bl|Ulangan|Ula|Ul|" +
		"Yosua|Yos|Ys|Hakim|Hak|Rut|Ezra|Ezr|Nehemia|Neh|Ester|Est|Ayub|Ayb|" +
		"Mazmur|Mzm|Maz|Mz|Amsal|Ams|Pengkhotbah|Pkh|Pengk|Kidung|Kid|Yesaya|Yes|" +
		"Yeremia|Yer|Ratapan|Rat|Yehezkiel|Yeh|Daniel|Dan|Hosea|Hos|Yoel|Yoe|" +
		"Amos|Amo|Obaja|Oba|Yunus|Yun|Mikha|Mik|Nahum|Nah|Habakuk|Hab|" +
		"Zefanya|Zef|Hagai|Hag|Zakharia|Zak|Maleakhi|Mal|" +
		"Matius|Mat|Mt|Markus|Mrk|Mark|Mar|Mk|Lukas|Luk|Lk|Yohanes|Yoh|Yh|" +
		"Kisah|Kis|Kpr|Roma|Rom|Rm|Galatia|Gal|Efesus|Efe|Ef|Filipi|Flp|Fil|Kolose|Kol|" +
		"Titus|Tit|Filemon|Flm|Film|Ibrani|Ibr|Yakobus|Yak|Yudas|Yud|Wahyu|Why|Wah)" +
		"\\.?\\s+\\d+(?:\\s*[:.]\\s*\\d+(?:\\s*[-–]\\s*\\d+)?)?)" +
		"(?![A-Za-z0-9])",
	"gi"
);

let notesViewMode = "edit"; // 'edit' | 'read'
let notesFontSize = 18;
let stayInNotesOnJump = true;
let notesEmitTimer = null;

function getNotesEls() {
	return {
		selectEl: document.getElementById("notes-select"),
		btnAdd: document.getElementById("btn-note-add"),
		btnRename: document.getElementById("btn-note-rename"),
		btnDelete: document.getElementById("btn-note-delete"),
		btnModeEdit: document.getElementById("btn-notes-mode-edit"),
		btnModeRead: document.getElementById("btn-notes-mode-read"),
		btnFontDec: document.getElementById("btn-notes-font-dec"),
		btnFontInc: document.getElementById("btn-notes-font-inc"),
		fontLabel: document.getElementById("notes-font-label"),
		chkStay: document.getElementById("chk-notes-stay"),
		syncStatus: document.getElementById("notes-sync-status"),
		activeVerseBar: document.getElementById("notes-active-verse-bar"),
		activeVerseRef: document.getElementById("notes-active-verse-ref"),
		activeVerseText: document.getElementById("notes-active-verse-text"),
		btnOpenAlkitab: document.getElementById("btn-notes-open-alkitab"),
		btnDismissBar: document.getElementById("btn-notes-dismiss-bar"),
		editorView: document.getElementById("notes-editor-view"),
		editorTextarea: document.getElementById("notes-editor-textarea"),
		readerView: document.getElementById("notes-reader-view"),
	};
}

function getActiveNote() {
	const state = remoteState.sermonNotes;
	let note = state.notes.find((n) => n.id === state.activeNoteId);
	if (!note && state.notes.length > 0) {
		note = state.notes[0];
		state.activeNoteId = note.id;
	}
	return note;
}

function setSyncStatus(status) {
	const { syncStatus } = getNotesEls();
	if (!syncStatus) return;
	if (status === "saving") {
		syncStatus.textContent = "⏳ Menyimpan...";
		syncStatus.classList.add("saving");
	} else {
		syncStatus.textContent = "💾 Tersinkron";
		syncStatus.classList.remove("saving");
	}
}

function emitNotesUpdateNow() {
	if (notesEmitTimer) {
		clearTimeout(notesEmitTimer);
		notesEmitTimer = null;
	}
	socket.emit("notes-update", remoteState.sermonNotes);
	setSyncStatus("synced");
}

function scheduleNotesUpdate() {
	setSyncStatus("saving");
	if (notesEmitTimer) clearTimeout(notesEmitTimer);
	notesEmitTimer = setTimeout(() => {
		notesEmitTimer = null;
		emitNotesUpdateNow();
	}, 400);
}

function applyNotesFontSize(nextSize) {
	const num = Math.round(Number(nextSize));
	notesFontSize = Number.isFinite(num) ? Math.max(NOTES_FONT_MIN, Math.min(NOTES_FONT_MAX, num)) : 18;
	const { editorTextarea, readerView, fontLabel } = getNotesEls();
	if (editorTextarea) editorTextarea.style.fontSize = `${notesFontSize}px`;
	if (readerView) readerView.style.fontSize = `${notesFontSize}px`;
	if (fontLabel) fontLabel.textContent = `${notesFontSize}px`;
	try {
		localStorage.setItem(NOTES_FONT_KEY, String(notesFontSize));
	} catch (_) {}
}

function showActiveVerseBanner(refLabel, excerpt) {
	const { activeVerseBar, activeVerseRef, activeVerseText } = getNotesEls();
	if (!activeVerseBar) return;
	if (activeVerseRef) activeVerseRef.textContent = `📺 Proyektor: ${refLabel}`;
	if (activeVerseText) activeVerseText.textContent = excerpt || "";
	activeVerseBar.classList.remove("hidden");
}

async function handleVerseChipTap(refText) {
	try {
		const res = await jumpToBibleReference(refText, {
			switchToAlkitabTab: !stayInNotesOnJump,
			showFeedback: true,
		});
		if (!res.ok) {
			showToast(res.error || `Gagal membuka ${refText}`, "warning");
			return;
		}
		if (stayInNotesOnJump) {
			showActiveVerseBanner(res.refLabel, res.excerpt);
		}
	} catch (error) {
		showToast(`Gagal membuka ${refText}`, "error");
	}
}

function appendLineWithVerseChips(parentEl, lineText) {
	BIBLE_REF_REGEX.lastIndex = 0;
	let lastIndex = 0;
	let match;

	while ((match = BIBLE_REF_REGEX.exec(lineText)) !== null) {
		const matchedRef = match[1];
		const matchStart = match.index;
		if (matchStart > lastIndex) {
			parentEl.appendChild(document.createTextNode(lineText.slice(lastIndex, matchStart)));
		}

		const chip = document.createElement("button");
		chip.type = "button";
		chip.className = "note-verse-chip";
		chip.setAttribute("data-ref", matchedRef);
		chip.title = `Tampilkan ${matchedRef} ke proyektor`;
		chip.textContent = `📖 ${matchedRef}`;
		chip.addEventListener("click", () => handleVerseChipTap(matchedRef));
		parentEl.appendChild(chip);

		lastIndex = BIBLE_REF_REGEX.lastIndex;
		if (matchedRef.length === 0) break;
	}

	if (lastIndex < lineText.length) {
		parentEl.appendChild(document.createTextNode(lineText.slice(lastIndex)));
	}
}

export function renderNotesReader() {
	const { readerView } = getNotesEls();
	if (!readerView) return;
	const note = getActiveNote();
	const content = note ? note.content : "";

	readerView.textContent = "";
	if (!content || !content.trim()) {
		const empty = document.createElement("div");
		empty.className = "notes-reader-empty";
		empty.textContent = "Catatan ini masih kosong. Beralih ke mode Edit untuk mulai menulis poin khotbah.";
		readerView.appendChild(empty);
		return;
	}

	const fragment = document.createDocumentFragment();
	const lines = content.split(/\r?\n/);
	lines.forEach((line) => {
		const lineDiv = document.createElement("div");
		lineDiv.className = "notes-reader-line";
		if (line.length === 0) {
			lineDiv.appendChild(document.createTextNode("\u00A0"));
		} else {
			appendLineWithVerseChips(lineDiv, line);
		}
		fragment.appendChild(lineDiv);
	});
	readerView.appendChild(fragment);
}

function renderNotesSelect() {
	const { selectEl } = getNotesEls();
	if (!selectEl) return;
	selectEl.textContent = "";
	remoteState.sermonNotes.notes.forEach((n) => {
		const opt = document.createElement("option");
		opt.value = n.id;
		opt.textContent = n.title;
		selectEl.appendChild(opt);
	});
	selectEl.value = remoteState.sermonNotes.activeNoteId;
}

function syncNotesUI(forceTextarea = false) {
	const { editorTextarea } = getNotesEls();
	renderNotesSelect();
	const activeNote = getActiveNote();
	if (editorTextarea && (forceTextarea || document.activeElement !== editorTextarea)) {
		editorTextarea.value = activeNote ? activeNote.content : "";
	}
	if (notesViewMode === "read") {
		renderNotesReader();
	}
}

function setNotesViewMode(mode) {
	notesViewMode = mode === "read" ? "read" : "edit";
	const { btnModeEdit, btnModeRead, editorView, readerView } = getNotesEls();
	if (btnModeEdit) btnModeEdit.classList.toggle("active", notesViewMode === "edit");
	if (btnModeRead) btnModeRead.classList.toggle("active", notesViewMode === "read");

	if (notesViewMode === "read") {
		if (editorView) editorView.classList.add("hidden");
		if (readerView) readerView.classList.remove("hidden");
		renderNotesReader();
	} else {
		if (readerView) readerView.classList.add("hidden");
		if (editorView) editorView.classList.remove("hidden");
	}
}

export function onNotesTabEntered() {
	syncNotesUI(false);
	if (notesViewMode === "read") {
		renderNotesReader();
	}
}

export function initNotes() {
	const {
		selectEl,
		btnAdd,
		btnRename,
		btnDelete,
		btnModeEdit,
		btnModeRead,
		btnFontDec,
		btnFontInc,
		chkStay,
		btnOpenAlkitab,
		btnDismissBar,
		activeVerseBar,
		editorTextarea,
	} = getNotesEls();

	try {
		const savedFont = localStorage.getItem(NOTES_FONT_KEY);
		applyNotesFontSize(savedFont ? Number(savedFont) : 18);
		const savedStay = localStorage.getItem(NOTES_STAY_KEY);
		if (savedStay === "false") stayInNotesOnJump = false;
	} catch (_) {
		applyNotesFontSize(18);
	}

	if (chkStay) {
		chkStay.checked = stayInNotesOnJump;
		chkStay.addEventListener("change", () => {
			stayInNotesOnJump = !!chkStay.checked;
			try {
				localStorage.setItem(NOTES_STAY_KEY, String(stayInNotesOnJump));
			} catch (_) {}
		});
	}

	if (btnFontDec) btnFontDec.addEventListener("click", () => applyNotesFontSize(notesFontSize - NOTES_FONT_STEP));
	if (btnFontInc) btnFontInc.addEventListener("click", () => applyNotesFontSize(notesFontSize + NOTES_FONT_STEP));

	if (btnModeEdit) btnModeEdit.addEventListener("click", () => setNotesViewMode("edit"));
	if (btnModeRead) btnModeRead.addEventListener("click", () => setNotesViewMode("read"));

	if (selectEl) {
		selectEl.addEventListener("change", () => {
			remoteState.sermonNotes.activeNoteId = selectEl.value;
			syncNotesUI(true);
			emitNotesUpdateNow();
		});
	}

	if (btnAdd) {
		btnAdd.addEventListener("click", async () => {
			const nextNum = remoteState.sermonNotes.notes.length + 1;
			const title = await openTextModal(
				"📝 Buat Catatan Khotbah Baru",
				"Judul catatan...",
				`Catatan Khotbah ${nextNum}`
			);
			if (!title) return;
			const newNote = {
				id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
				title,
				content: "",
				updatedAt: Date.now(),
			};
			remoteState.sermonNotes.notes.push(newNote);
			remoteState.sermonNotes.activeNoteId = newNote.id;
			syncNotesUI(true);
			emitNotesUpdateNow();
			showToast(`Catatan "${title}" dibuat.`, "success");
		});
	}

	if (btnRename) {
		btnRename.addEventListener("click", async () => {
			const active = getActiveNote();
			if (!active) return;
			const newTitle = await openTextModal("✏️ Ubah Judul Catatan", "Judul baru...", active.title);
			if (!newTitle) return;
			active.title = newTitle;
			active.updatedAt = Date.now();
			syncNotesUI(false);
			emitNotesUpdateNow();
			showToast("Judul catatan diperbarui.", "success");
		});
	}

	if (btnDelete) {
		btnDelete.addEventListener("click", async () => {
			const active = getActiveNote();
			if (!active) return;
			if (remoteState.sermonNotes.notes.length <= 1) {
				const ok = await openConfirmModal({
					title: "🗑️ Kosongkan Catatan",
					message: `Kosongkan seluruh isi "${active.title}"?`,
					confirmLabel: "Ya, Kosongkan",
				});
				if (!ok) return;
				active.content = "";
				active.updatedAt = Date.now();
				syncNotesUI(true);
				emitNotesUpdateNow();
				showToast("Isi catatan dikosongkan.", "info");
				return;
			}

			const ok = await openConfirmModal({
				title: "🗑️ Hapus Catatan Khotbah",
				message: `Hapus catatan "${active.title}"?`,
				confirmLabel: "Ya, Hapus",
			});
			if (!ok) return;
			remoteState.sermonNotes.notes = remoteState.sermonNotes.notes.filter((n) => n.id !== active.id);
			remoteState.sermonNotes.activeNoteId = remoteState.sermonNotes.notes[0].id;
			syncNotesUI(true);
			emitNotesUpdateNow();
			showToast("Catatan dihapus.", "info");
		});
	}

	if (editorTextarea) {
		editorTextarea.addEventListener("input", () => {
			const active = getActiveNote();
			if (!active) return;
			active.content = editorTextarea.value;
			active.updatedAt = Date.now();
			scheduleNotesUpdate();
		});
		editorTextarea.addEventListener("blur", () => {
			if (notesEmitTimer) emitNotesUpdateNow();
		});
	}

	if (btnOpenAlkitab) {
		btnOpenAlkitab.addEventListener("click", () => {
			switchTab("alkitab", { emit: false });
		});
	}
	if (btnDismissBar) {
		btnDismissBar.addEventListener("click", () => {
			if (activeVerseBar) activeVerseBar.classList.add("hidden");
		});
	}

	socket.on("notes-sync", (payload) => {
		if (!payload || !Array.isArray(payload.notes) || payload.notes.length === 0) return;
		const prevActiveId = remoteState.sermonNotes.activeNoteId;
		remoteState.sermonNotes = {
			notes: payload.notes,
			activeNoteId: payload.activeNoteId || payload.notes[0].id,
		};
		const idChanged = prevActiveId !== remoteState.sermonNotes.activeNoteId;
		syncNotesUI(idChanged);
		setSyncStatus("synced");
	});

	syncNotesUI(true);
}
