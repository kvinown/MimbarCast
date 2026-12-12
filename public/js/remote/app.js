import { initConnectionIndicator } from "./socket.js";
import {
	initRemoteTheme,
	initBlackoutControl,
	registerTabHooks,
	switchTab,
} from "./ui.js";
import { initBibleMirror } from "./bibleMirror.js";
import {
	initAlkitab,
	sendAlkitabToProjector,
	applyScrollLocally,
} from "./alkitab.js";
import { initWhiteboard, resizeCanvas, syncCanvas } from "./whiteboard.js";
import { initNotes, onNotesTabEntered } from "./notes.js";
import { socket } from "./socket.js";

function bindMainTabs() {
	const btnAlkitab = document.getElementById("btn-tab-alkitab");
	const btnCanvas = document.getElementById("btn-tab-canvas");
	const btnNotes = document.getElementById("btn-tab-notes");

	if (btnAlkitab) btnAlkitab.addEventListener("click", () => switchTab("alkitab"));
	if (btnCanvas) btnCanvas.addEventListener("click", () => switchTab("canvas"));
	if (btnNotes) btnNotes.addEventListener("click", () => switchTab("notes"));
}

registerTabHooks({
	onEnterAlkitab: () => {
		sendAlkitabToProjector();
	},
	onEnterCanvas: ({ emit }) => {
		setTimeout(resizeCanvas, 80);
		if (emit) {
			socket.emit("change-screen", { mode: "canvas" });
			syncCanvas();
		}
	},
	onEnterNotes: () => {
		onNotesTabEntered();
	},
});

initConnectionIndicator();
initRemoteTheme();
initBlackoutControl();
bindMainTabs();
initWhiteboard();
initBibleMirror({
	sendAlkitabToProjector,
	applyScrollLocally,
});
initAlkitab();
initNotes();
