import { socket } from "./socket.js";
import { remoteState } from "./state.js";

const REMOTE_THEME_KEY = "mimbarcast_remote_theme";

let isRemoteDark = false;
let isBlackoutActive = false;
const tabHooks = {
	onEnterAlkitab: null,
	onEnterCanvas: null,
	onEnterNotes: null,
	onEnterMaterials: null,
};

export function registerTabHooks(hooks = {}) {
	if (typeof hooks.onEnterAlkitab === "function") tabHooks.onEnterAlkitab = hooks.onEnterAlkitab;
	if (typeof hooks.onEnterCanvas === "function") tabHooks.onEnterCanvas = hooks.onEnterCanvas;
	if (typeof hooks.onEnterNotes === "function") tabHooks.onEnterNotes = hooks.onEnterNotes;
	if (typeof hooks.onEnterMaterials === "function") tabHooks.onEnterMaterials = hooks.onEnterMaterials;
}

export function showToast(message, type = "info") {
	const toastContainer = document.getElementById("toast-container");
	if (!toastContainer) return;
	const item = document.createElement("div");
	item.className = `toast-item toast-${type}`;
	item.textContent = message;
	toastContainer.appendChild(item);

	setTimeout(() => {
		item.style.opacity = "0";
		item.style.transition = "opacity 0.25s";
		setTimeout(() => item.remove(), 260);
	}, 2600);
}

export function openTextModal(
	title = "🔤 Tambah Teks Poin Khotbah",
	placeholder = "Ketik teks di sini...",
	initialValue = ""
) {
	const textInputModal = document.getElementById("text-input-modal");
	const textModalTitle = document.getElementById("text-modal-title");
	const wbTextInput = document.getElementById("wb-text-input");
	const btnTextConfirm = document.getElementById("btn-text-confirm");
	const btnTextCancel = document.getElementById("btn-text-cancel");
	const btnTextCloseX = document.getElementById("btn-text-close-x");

	return new Promise((resolve) => {
		if (!textInputModal || !wbTextInput) {
			resolve(null);
			return;
		}
		if (textModalTitle) textModalTitle.textContent = title;
		wbTextInput.placeholder = placeholder;
		wbTextInput.value = initialValue;
		textInputModal.classList.add("active");
		setTimeout(() => {
			wbTextInput.focus();
			if (initialValue) wbTextInput.select();
		}, 40);

		const cleanup = (val) => {
			textInputModal.classList.remove("active");
			btnTextConfirm.removeEventListener("click", onConfirm);
			btnTextCancel.removeEventListener("click", onCancel);
			btnTextCloseX.removeEventListener("click", onCancel);
			wbTextInput.removeEventListener("keydown", onKeyDown);
			resolve(val);
		};

		const onConfirm = () => {
			const val = wbTextInput.value.trim();
			cleanup(val || null);
		};
		const onCancel = () => cleanup(null);
		const onKeyDown = (e) => {
			if (e.key === "Enter") {
				e.preventDefault();
				onConfirm();
			} else if (e.key === "Escape") {
				e.preventDefault();
				onCancel();
			}
		};

		btnTextConfirm.addEventListener("click", onConfirm);
		btnTextCancel.addEventListener("click", onCancel);
		btnTextCloseX.addEventListener("click", onCancel);
		wbTextInput.addEventListener("keydown", onKeyDown);
	});
}

export function openConfirmModal({
	title = "Konfirmasi",
	message = "Apakah Anda yakin?",
	confirmLabel = "Ya, Lanjutkan",
} = {}) {
	const confirmModal = document.getElementById("confirm-modal");
	const confirmModalTitle = document.getElementById("confirm-modal-title");
	const confirmModalMsg = document.getElementById("confirm-modal-msg");
	const btnConfirmOk = document.getElementById("btn-confirm-ok");
	const btnConfirmCancel = document.getElementById("btn-confirm-cancel");
	const btnConfirmCloseX = document.getElementById("btn-confirm-close-x");

	return new Promise((resolve) => {
		if (!confirmModal) {
			resolve(true);
			return;
		}
		if (confirmModalTitle) confirmModalTitle.textContent = title;
		if (confirmModalMsg) confirmModalMsg.textContent = message;
		if (btnConfirmOk) btnConfirmOk.textContent = confirmLabel;
		confirmModal.classList.add("active");

		const cleanup = (ok) => {
			confirmModal.classList.remove("active");
			btnConfirmOk.removeEventListener("click", onOk);
			btnConfirmCancel.removeEventListener("click", onCancel);
			btnConfirmCloseX.removeEventListener("click", onCancel);
			window.removeEventListener("keydown", onKeyDown);
			resolve(ok);
		};

		const onOk = () => cleanup(true);
		const onCancel = () => cleanup(false);
		const onKeyDown = (e) => {
			if (e.key === "Escape") {
				e.preventDefault();
				onCancel();
			}
		};

		btnConfirmOk.addEventListener("click", onOk);
		btnConfirmCancel.addEventListener("click", onCancel);
		btnConfirmCloseX.addEventListener("click", onCancel);
		window.addEventListener("keydown", onKeyDown);
	});
}

export function applyRemoteTheme(theme) {
	const remoteAppEl = document.getElementById("remote-app");
	const btnRemoteTheme = document.getElementById("btn-remote-theme");
	const themeIcon = document.getElementById("remote-theme-icon");
	const themeLabel = document.getElementById("remote-theme-label");
	isRemoteDark = theme === "dark";
	if (remoteAppEl) {
		remoteAppEl.classList.toggle("remote-dark", isRemoteDark);
	}
	document.body.classList.toggle("remote-dark-body", isRemoteDark);
	if (themeIcon && themeLabel) {
		themeIcon.textContent = isRemoteDark ? "☀️" : "🌙";
		themeLabel.textContent = isRemoteDark ? " Terang" : " Gelap";
	} else if (btnRemoteTheme) {
		btnRemoteTheme.textContent = isRemoteDark ? "☀️ Terang" : "🌙 Gelap";
	}
	try {
		localStorage.setItem(REMOTE_THEME_KEY, isRemoteDark ? "dark" : "light");
	} catch (_) {}
}

export function initRemoteTheme() {
	try {
		const savedTheme = localStorage.getItem(REMOTE_THEME_KEY);
		applyRemoteTheme(savedTheme === "dark" ? "dark" : "light");
	} catch (_) {
		applyRemoteTheme("light");
	}

	const btnRemoteTheme = document.getElementById("btn-remote-theme");
	if (btnRemoteTheme) {
		btnRemoteTheme.addEventListener("click", () => {
			applyRemoteTheme(isRemoteDark ? "light" : "dark");
		});
	}
}

export function initBlackoutControl() {
	const btnBlackout = document.getElementById("btn-toggle-blackout");
	const blackoutIcon = document.getElementById("blackout-icon");
	const labelDesktop = document.getElementById("blackout-label-desktop");
	const labelMobile = document.getElementById("blackout-label-mobile");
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
			if (blackoutIcon && labelDesktop && labelMobile) {
				blackoutIcon.textContent = isBlackoutActive ? "💡" : "⬛";
				labelDesktop.textContent = isBlackoutActive ? " Nyalakan Layar" : " Layar Hitam";
				labelMobile.textContent = isBlackoutActive ? " Nyala" : " Hitam";
			} else {
				btnBlackout.textContent = isBlackoutActive ? "💡 Nyalakan Layar" : "⬛ Layar Hitam";
			}
		}
	});
}

export function switchTab(tabName, options = {}) {
	const { emit = true } = options;
	remoteState.currentTab = tabName;

	// Tutup drawer / popover mobile saat berpindah tab
	const bibleSidebar = document.getElementById("bible-sidebar");
	if (bibleSidebar) bibleSidebar.classList.remove("mobile-open");
	const bibleHeader = document.querySelector(".bible-content-header");
	if (bibleHeader) bibleHeader.classList.remove("mobile-settings-open");
	const wbPropsBar = document.querySelector(".wb-props-bar");
	if (wbPropsBar) wbPropsBar.classList.remove("mobile-sheet-open");
	const wbTopPop = document.getElementById("wb-mobile-top-popover");
	if (wbTopPop) wbTopPop.classList.add("hidden");
	const wbMorePop = document.getElementById("wb-mobile-more-tools-popover");
	if (wbMorePop) wbMorePop.classList.add("hidden");

	const tabAlkitab = document.getElementById("tab-alkitab");
	const tabCanvas = document.getElementById("tab-canvas");
	const tabNotes = document.getElementById("tab-notes");
	const tabMaterials = document.getElementById("tab-materials");
	const btnAlkitab = document.getElementById("btn-tab-alkitab");
	const btnCanvas = document.getElementById("btn-tab-canvas");
	const btnNotes = document.getElementById("btn-tab-notes");
	const btnMaterials = document.getElementById("btn-tab-materials");

	const panels = [
		{ name: "alkitab", el: tabAlkitab, btn: btnAlkitab },
		{ name: "canvas", el: tabCanvas, btn: btnCanvas },
		{ name: "notes", el: tabNotes, btn: btnNotes },
		{ name: "materials", el: tabMaterials, btn: btnMaterials },
	];

	for (const p of panels) {
		const isTarget = p.name === tabName;
		if (p.el) {
			p.el.classList.toggle("active", isTarget);
			p.el.style.display = isTarget ? "flex" : "none";
		}
		if (p.btn) {
			p.btn.classList.toggle("active", isTarget);
		}
	}

	if (tabName === "alkitab") {
		if (emit && tabHooks.onEnterAlkitab) {
			tabHooks.onEnterAlkitab();
		}
	} else if (tabName === "canvas") {
		if (tabHooks.onEnterCanvas) {
			tabHooks.onEnterCanvas({ emit });
		}
	} else if (tabName === "notes") {
		if (tabHooks.onEnterNotes) {
			tabHooks.onEnterNotes();
		}
	} else if (tabName === "materials") {
		if (tabHooks.onEnterMaterials) {
			tabHooks.onEnterMaterials();
		}
	}
}
