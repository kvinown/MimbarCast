export const PROJECTOR_FONT_MIN = 28;
export const PROJECTOR_FONT_MAX = 76;
export const PROJECTOR_FONT_STEP = 4;

export const remoteState = {
	currentTab: "alkitab",
	bibleLoaded: false,
	dbPL: [],
	dbPB: [],
	currentKitabObj: null,
	currentPasalObj: null,
	currentHighlightedVerse: null,
	pendingServerScreenState: null,
	pendingServerHighlight: null,
	pendingServerScroll: 0,
	pendingServerScrollTop: 0,
	isRestoringScroll: false,
	isRestoringSlide: false,
	projectorFontSize: 44,
	isFocusMode: false,
	projectorTheme: "dark",
	displayMetrics: { width: 1280, height: 720 },
	isBibleMirrorOpen: false,
	sermonBookmarks: [],
	sermonNotes: {
		notes: [{ id: "default", title: "Catatan Khotbah 1", content: "", updatedAt: 0 }],
		activeNoteId: "default",
	},
	materialsList: [],
	projectedMaterialState: {
		materialId: null,
		page: 1,
		sheetIndex: 0,
		scrollPercent: 0,
		scrollLeftPercent: 0,
		fontScale: 100,
	},
};

export function hexToRgba(hex, alpha) {
	let c = String(hex || "#f1c40f").replace("#", "");
	if (c.length === 3) {
		c = c
			.split("")
			.map((x) => x + x)
			.join("");
	}
	const num = parseInt(c, 16);
	if (Number.isNaN(num)) return `rgba(241, 196, 15, ${alpha})`;
	return `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${alpha})`;
}
