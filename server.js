const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const fs = require("fs");
const path = require("path");
const os = require("os");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, "public")));

const alkitabPath = path.join(__dirname, "data", "alkitab-tb.json");
let alkitabData = {};

try {
	const rawData = fs.readFileSync(alkitabPath, "utf-8");
	alkitabData = JSON.parse(rawData);
	console.log("📖 Database Alkitab berhasil dimuat ke memori.");
} catch (error) {
	console.error("❌ Gagal memuat database Alkitab. Pastikan file alkitab-tb.json ada di folder data/.");
}

app.get("/api/alkitab", (req, res) => {
	res.json(alkitabData);
});

let currentScreenState = {
	mode: "idle",
	data: null,
};
let isBlackout = false;
let sermonBookmarks = [];

// Mendapatkan IP Address lokal untuk QR Code
function getLocalIpAddress() {
	const interfaces = os.networkInterfaces();
	for (const devName in interfaces) {
		const iface = interfaces[devName];
		for (let i = 0; i < iface.length; i++) {
			const alias = iface[i];
			if (alias.family === "IPv4" && alias.address !== "127.0.0.1" && !alias.internal) {
				return alias.address;
			}
		}
	}
	return "localhost";
}

const PORT = 3000;
const LOCAL_IP = getLocalIpAddress();
const REMOTE_URL = `http://${LOCAL_IP}:${PORT}/remote.html`;

io.on("connection", (socket) => {
	console.log(`🔌 Perangkat terhubung: ${socket.id}`);

	// Mengirimkan URL server ke proyektor untuk dibuat QR Code
	socket.emit("server-info", REMOTE_URL);
	socket.emit("sync-state", currentScreenState);
	socket.emit("blackout-state", isBlackout);
	socket.emit("bookmarks-sync", sermonBookmarks);

	socket.on("change-screen", (newState) => {
		currentScreenState = newState;
		io.emit("sync-state", currentScreenState);
	});

	socket.on("blackout-toggle", (state) => {
		isBlackout = typeof state === "boolean" ? state : !isBlackout;
		io.emit("blackout-state", isBlackout);
	});

	socket.on("bookmarks-update", (list) => {
		sermonBookmarks = list || [];
		io.emit("bookmarks-sync", sermonBookmarks);
	});

	socket.on("canvas-sync", (canvasJson) => socket.broadcast.emit("canvas-sync", canvasJson));
	socket.on("canvas-clear", () => socket.broadcast.emit("canvas-clear"));
	socket.on("live-draw", (data) => socket.broadcast.emit("live-draw", data));
	socket.on("live-draw-end", () => socket.broadcast.emit("live-draw-end"));
	socket.on("laser-point", (data) => socket.broadcast.emit("laser-point", data));
	socket.on("laser-end", () => socket.broadcast.emit("laser-end"));
	socket.on("bible-overlay-sync", (data) => socket.broadcast.emit("bible-overlay-sync", data));
	socket.on("bible-overlay-clear", () => socket.broadcast.emit("bible-overlay-clear"));
	socket.on("alkitab-scroll", (percent) => socket.broadcast.emit("alkitab-scroll", percent));
	socket.on("alkitab-highlight", (verseNum) => socket.broadcast.emit("alkitab-highlight", verseNum));

	socket.on("disconnect", () => console.log(`🔌 Perangkat terputus: ${socket.id}`));
});

server.listen(PORT, () => {
	console.log("\n======================================");
	console.log("🚀 MimbarCast Server Berjalan!");
	console.log("======================================");
	console.log(`💻 Buka di Laptop (Proyektor) : http://localhost:${PORT}`);
	console.log(`📱 Buka di Tablet (Remote)    : ${REMOTE_URL}`);
	console.log("======================================\n");
});
