const http = require("http");
const { io } = require("socket.io-client");
const assert = require("assert");

const BASE_URL = "http://localhost:3000";

function fetchHttp(path) {
	return new Promise((resolve, reject) => {
		http
			.get(`${BASE_URL}${path}`, (res) => {
				let data = "";
				res.on("data", (chunk) => (data += chunk));
				res.on("end", () => resolve({ status: res.statusCode, data }));
			})
			.on("error", reject);
	});
}

async function runTests() {
	console.log("==========================================");
	console.log("🧪 MEMULAI PENGUJIAN END-TO-END MIMBARCAST");
	console.log("==========================================");

	// TEST 1: HTTP Endpoints & Content Checks
	console.log("\n[1/5] Menguji HTTP Endpoints...");
	const indexRes = await fetchHttp("/");
	assert.strictEqual(indexRes.status, 200, "Index page should return 200");
	assert.ok(indexRes.data.includes("projector-bible-canvas"), "index.html must include projector-bible-canvas");
	assert.ok(indexRes.data.includes("laser-pointer"), "index.html must include laser-pointer");
	assert.ok(indexRes.data.includes("blackout-overlay"), "index.html must include blackout-overlay");
	console.log("  ✅ GET / (index.html proyektor) OK");

	const remoteRes = await fetchHttp("/remote.html");
	assert.strictEqual(remoteRes.status, 200, "Remote page should return 200");
	assert.ok(remoteRes.data.includes("btn-toggle-blackout"), "remote.html must include btn-toggle-blackout");
	assert.ok(remoteRes.data.includes("btn-open-bookmarks"), "remote.html must include btn-open-bookmarks");
	assert.ok(remoteRes.data.includes("bookmarks-modal"), "remote.html must include bookmarks-modal");
	assert.ok(remoteRes.data.includes("remote-bible-canvas"), "remote.html must include remote-bible-canvas");
	assert.ok(remoteRes.data.includes("shape-picker-menu"), "remote.html must include shape-picker-menu");
	assert.ok(remoteRes.data.includes("slide-indicator"), "remote.html must include slide-indicator");
	console.log("  ✅ GET /remote.html (remote tablet) OK");

	const bibleRes = await fetchHttp("/api/alkitab");
	assert.strictEqual(bibleRes.status, 200, "Bible API should return 200");
	const bibleJson = JSON.parse(bibleRes.data);
	assert.ok(Array.isArray(bibleJson.perjanjian_lama), "perjanjian_lama must be array");
	assert.ok(Array.isArray(bibleJson.perjanjian_baru), "perjanjian_baru must be array");
	assert.strictEqual(bibleJson.perjanjian_lama.length, 39, "PL must have 39 books");
	assert.strictEqual(bibleJson.perjanjian_baru.length, 27, "PB must have 27 books");
	console.log("  ✅ GET /api/alkitab (Database 66 Kitab) OK");

	// TEST 2: WebSocket Connection & Init Handshake
	console.log("\n[2/5] Menguji Koneksi WebSocket & State Awal...");
	const projectorSocket = io(BASE_URL, { autoConnect: false });
	const remoteSocket = io(BASE_URL, { autoConnect: false });

	let remoteInitState = {};
	const remoteInitPromise = new Promise((resolve) => {
		let count = 0;
		const check = () => {
			count++;
			if (count === 3) resolve(remoteInitState);
		};
		remoteSocket.on("sync-state", (s) => { remoteInitState.screen = s; check(); });
		remoteSocket.on("blackout-state", (b) => { remoteInitState.blackout = b; check(); });
		remoteSocket.on("bookmarks-sync", (bm) => { remoteInitState.bookmarks = bm; check(); });
	});

	projectorSocket.connect();
	remoteSocket.connect();

	await new Promise((resolve) => {
		let readyCount = 0;
		const check = () => {
			readyCount++;
			if (readyCount === 2) resolve();
		};
		projectorSocket.on("connect", check);
		remoteSocket.on("connect", check);
	});
	console.log("  ✅ Proyektor dan Remote terhubung ke server Socket.IO");

	const remoteInit = await remoteInitPromise;
	assert.ok(remoteInit.screen !== undefined, "Initial screen state must exist");
	assert.strictEqual(typeof remoteInit.blackout, "boolean", "Initial blackout state must be boolean");
	assert.ok(Array.isArray(remoteInit.bookmarks), "Initial bookmarks must be array");
	console.log("  ✅ Inisialisasi awal server ke Remote OK");

	// TEST 3: Fitur Blackout (Layar Hitam Khotbah)
	console.log("\n[3/5] Menguji Fitur Blackout Layar Khotbah...");
	const blackoutPromise = new Promise((resolve) => {
		projectorSocket.once("blackout-state", (active) => {
			assert.strictEqual(active, true, "Blackout should be active on projector");
			resolve();
		});
	});
	remoteSocket.emit("blackout-toggle", true);
	await blackoutPromise;
	console.log("  ✅ Tombol Blackout: Layar proyektor padam");

	const unblackoutPromise = new Promise((resolve) => {
		projectorSocket.once("blackout-state", (active) => {
			assert.strictEqual(active, false, "Blackout should be inactive on projector");
			resolve();
		});
	});
	remoteSocket.emit("blackout-toggle", false);
	await unblackoutPromise;
	console.log("  ✅ Tombol Blackout: Layar proyektor kembali normal");

	// TEST 4: Fitur Bookmark Ayat Khotbah
	console.log("\n[4/5] Menguji Fitur Bookmark Ayat Khotbah (Playlist)...");
	const sampleBookmarks = [
		{ title: "Yohanes 3:16", preview: "Karena begitu besar kasih Allah...", kitab: "Yohanes", pasal: 3, ayat: 16 },
		{ title: "Mazmur 23:1", preview: "TUHAN adalah gembalaku...", kitab: "Mazmur", pasal: 23, ayat: 1 },
	];

	const bookmarkSyncPromise = new Promise((resolve) => {
		projectorSocket.once("bookmarks-sync", (list) => {
			assert.strictEqual(list.length, 2, "Should receive 2 bookmarks");
			assert.strictEqual(list[0].title, "Yohanes 3:16");
			resolve();
		});
	});
	remoteSocket.emit("bookmarks-update", sampleBookmarks);
	await bookmarkSyncPromise;
	console.log("  ✅ Bookmark ayat tersimpan dan tersinkronisasi antar perangkat");

	// TEST 5: Fitur Whiteboard, Laser Pointer, & Anotasi Alkitab
	console.log("\n[5/5] Menguji Laser Pointer, Multi-Slide Whiteboard, & Anotasi Alkitab...");

	// 5a. Laser Pointer
	const laserPromise = new Promise((resolve) => {
		projectorSocket.once("laser-point", (data) => {
			assert.strictEqual(data.x, 0.42);
			assert.strictEqual(data.y, 0.85);
			resolve();
		});
	});
	remoteSocket.emit("laser-point", { x: 0.42, y: 0.85 });
	await laserPromise;

	const laserEndPromise = new Promise((resolve) => {
		projectorSocket.once("laser-end", resolve);
	});
	remoteSocket.emit("laser-end");
	await laserEndPromise;
	console.log("  ✅ Laser Pointer: Koordinat dan event laser-end tersinkronisasi mulus");

	// 5b. Anotasi Alkitab (Overlay)
	const bibleOverlayPromise = new Promise((resolve) => {
		projectorSocket.once("bible-overlay-sync", (data) => {
			assert.ok(data.image.startsWith("data:image/png;base64,"), "Bible overlay image dataURL received");
			resolve();
		});
	});
	remoteSocket.emit("bible-overlay-sync", { image: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=" });
	await bibleOverlayPromise;

	const bibleClearPromise = new Promise((resolve) => {
		projectorSocket.once("bible-overlay-clear", resolve);
	});
	remoteSocket.emit("bible-overlay-clear");
	await bibleClearPromise;
	console.log("  ✅ Anotasi Alkitab: Gambar coretan overlay dan bersihkan coretan OK");

	// 5c. Multi-slide Canvas Sync & Theme
	const canvasSyncPromise = new Promise((resolve) => {
		projectorSocket.once("canvas-sync", (data) => {
			assert.strictEqual(data.bgTheme, "blackboard", "Canvas theme must be blackboard");
			assert.strictEqual(data.width, 1024);
			resolve();
		});
	});
	remoteSocket.emit("canvas-sync", {
		json: { objects: [] },
		width: 1024,
		height: 768,
		zoom: 1,
		vpt: [1, 0, 0, 1, 0, 0],
		bgTheme: "blackboard",
	});
	await canvasSyncPromise;
	console.log("  ✅ Whiteboard Multi-Slide: Sync state dan tema papan hitam OK");

	// Cleanup
	projectorSocket.disconnect();
	remoteSocket.disconnect();

	console.log("\n==========================================");
	console.log("🎉 SEMUA PENGUJIAN END-TO-END BERHASIL 100%!");
	console.log("==========================================\n");
	process.exit(0);
}

runTests().catch((err) => {
	console.error("\n❌ PENGUJIAN GAGAL:", err);
	process.exit(1);
});
