export const socket = window.io();

export function initConnectionIndicator() {
	const connStatusEl = document.getElementById("connection-status");
	const connStatusTextEl = document.getElementById("connection-status-text");

	const setConnectionStatus = (status) => {
		if (!connStatusEl || !connStatusTextEl) return;
		connStatusEl.classList.remove("conn-connected", "conn-connecting", "conn-disconnected");

		if (status === "connected") {
			connStatusEl.classList.add("conn-connected");
			connStatusTextEl.textContent = "Terhubung";
		} else if (status === "connecting") {
			connStatusEl.classList.add("conn-connecting");
			connStatusTextEl.textContent = "Menyambung...";
		} else {
			connStatusEl.classList.add("conn-disconnected");
			connStatusTextEl.textContent = "Terputus";
		}
	};

	setConnectionStatus(socket.connected ? "connected" : "connecting");

	socket.on("connect", () => setConnectionStatus("connected"));
	socket.on("disconnect", () => setConnectionStatus("disconnected"));
	socket.on("connect_error", () => setConnectionStatus("disconnected"));
	if (socket.io) {
		socket.io.on("reconnect_attempt", () => setConnectionStatus("connecting"));
		socket.io.on("reconnect", () => setConnectionStatus("connected"));
	}
}
