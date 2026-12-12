const http = require("http");
const fs = require("fs");
const path = require("path");
const { spawn, spawnSync } = require("child_process");
const { io } = require("socket.io-client");
const assert = require("assert");
const AdmZip = require("adm-zip");
const XLSX = require("xlsx");

const TEST_PORT = 3099;
const BASE_URL = `http://localhost:${TEST_PORT}`;
const ROOT_DIR = path.join(__dirname, "..");
const SESSION_PATH = path.join(ROOT_DIR, "data", "session-state.json");
const SESSION_TMP_PATH = path.join(ROOT_DIR, "data", "session-state.json.tmp");
const UPLOADS_DIR = path.join(ROOT_DIR, "data", "uploads");

function uploadMultipartFile(urlPath, fieldName, filename, buffer, contentType = "application/octet-stream") {
	return new Promise((resolve, reject) => {
		const boundary = `----MimbarCastTest${Date.now()}${Math.random().toString(36).slice(2)}`;
		const header = Buffer.from(
			`--${boundary}\r\n` +
				`Content-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\n` +
				`Content-Type: ${contentType}\r\n\r\n`,
			"utf-8"
		);
		const footer = Buffer.from(`\r\n--${boundary}--\r\n`, "utf-8");
		const body = Buffer.concat([header, buffer, footer]);

		const req = http.request(
			`${BASE_URL}${urlPath}`,
			{
				method: "POST",
				headers: {
					"Content-Type": `multipart/form-data; boundary=${boundary}`,
					"Content-Length": body.length,
				},
			},
			(res) => {
				let data = "";
				res.on("data", (c) => (data += c));
				res.on("end", () => resolve({ status: res.statusCode, data }));
			}
		);
		req.on("error", reject);
		req.write(body);
		req.end();
	});
}

function deleteHttp(urlPath) {
	return new Promise((resolve, reject) => {
		const req = http.request(`${BASE_URL}${urlPath}`, { method: "DELETE" }, (res) => {
			let data = "";
			res.on("data", (c) => (data += c));
			res.on("end", () => resolve({ status: res.statusCode, data }));
		});
		req.on("error", reject);
		req.end();
	});
}

function createSamplePngBuffer() {
	return Buffer.from(
		"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
		"base64"
	);
}

function createSamplePdfBuffer() {
	return Buffer.from(
		"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n",
		"utf-8"
	);
}

function createSampleDocxBuffer() {
	const zip = new AdmZip();
	zip.addFile(
		"[Content_Types].xml",
		Buffer.from(
			'<?xml version="1.0" encoding="UTF-8"?>' +
				'<Types xmlns="http://schemas.openxmlformats.org/package/2006/contenttypes">' +
				'<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
				'<Default Extension="xml" ContentType="application/xml"/>' +
				'<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
				"</Types>",
			"utf-8"
		)
	);
	zip.addFile(
		"_rels/.rels",
		Buffer.from(
			'<?xml version="1.0" encoding="UTF-8"?>' +
				'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
				'<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
				"</Relationships>",
			"utf-8"
		)
	);
	zip.addFile(
		"word/document.xml",
		Buffer.from(
			'<?xml version="1.0" encoding="UTF-8"?>' +
				'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
				"<w:p><w:r><w:t>Khotbah Minggu: Kasih Kristus</w:t></w:r></w:p>" +
				"<w:p><w:r><w:t>Baca Yohanes 3:16 &lt;script&gt;alert(1)&lt;/script&gt;</w:t></w:r></w:p>" +
				"</w:body></w:document>",
			"utf-8"
		)
	);
	return zip.toBuffer();
}

function createSampleXlsxBuffer(rowCount = 600) {
	const aoa = [["No", "Pelayanan", "Petugas"]];
	for (let i = 1; i <= rowCount; i++) {
		aoa.push([i, `Tugas ${i}`, `Nama ${i}`]);
	}
	const wb = XLSX.utils.book_new();
	const ws = XLSX.utils.aoa_to_sheet(aoa);
	XLSX.utils.book_append_sheet(wb, ws, "Jadwal");
	return XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
}

function createSamplePptxBuffer() {
	const zip = new AdmZip();
	zip.addFile(
		"[Content_Types].xml",
		Buffer.from(
			'<?xml version="1.0" encoding="UTF-8"?>' +
				'<Types xmlns="http://schemas.openxmlformats.org/package/2006/contenttypes">' +
				'<Default Extension="xml" ContentType="application/xml"/>' +
				'<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
				"</Types>",
			"utf-8"
		)
	);
	zip.addFile(
		"ppt/slides/slide1.xml",
		Buffer.from(
			'<?xml version="1.0" encoding="UTF-8"?>' +
				'<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">' +
				"<p:cSld><p:spTree>" +
				'<p:sp><p:nvSpPr><p:nvPr><p:ph type="ctrTitle"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>Judul Khotbah Slide 1</a:t></a:r></a:p></p:txBody></p:sp>' +
				"<p:sp><p:nvSpPr><p:nvPr/></p:nvSpPr><p:txBody><a:p><a:r><a:t>Poin utama kasih Allah</a:t></a:r></a:p></p:txBody></p:sp>" +
				"</p:spTree></p:cSld></p:sld>",
			"utf-8"
		)
	);
	zip.addFile(
		"ppt/slides/slide2.xml",
		Buffer.from(
			'<?xml version="1.0" encoding="UTF-8"?>' +
				'<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">' +
				"<p:cSld><p:spTree>" +
				'<p:sp><p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>Penutup Slide 2</a:t></a:r></a:p></p:txBody></p:sp>' +
				"</p:spTree></p:cSld></p:sld>",
			"utf-8"
		)
	);
	return zip.toBuffer();
}

function fetchHttp(urlPath) {
	return new Promise((resolve, reject) => {
		http
			.get(`${BASE_URL}${urlPath}`, (res) => {
				let data = "";
				res.on("data", (chunk) => (data += chunk));
				res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, data }));
			})
			.on("error", reject);
	});
}

function wait(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function startServer(port = TEST_PORT) {
	return new Promise((resolve, reject) => {
		const proc = spawn(process.execPath, ["server.js"], {
			cwd: ROOT_DIR,
			env: { ...process.env, PORT: String(port) },
			stdio: ["ignore", "pipe", "pipe"],
		});

		let stdout = "";
		let stderr = "";
		let settled = false;

		const timer = setTimeout(() => {
			if (!settled) {
				settled = true;
				reject(new Error(`Server startup timeout.\nSTDOUT: ${stdout}\nSTDERR: ${stderr}`));
			}
		}, 10000);

		proc.stdout.on("data", (chunk) => {
			stdout += chunk.toString();
			if (!settled && stdout.includes("MimbarCast Server Berjalan")) {
				settled = true;
				clearTimeout(timer);
				resolve({ proc, getLogs: () => ({ stdout, stderr }) });
			}
		});

		proc.stderr.on("data", (chunk) => {
			stderr += chunk.toString();
		});

		proc.on("exit", (code) => {
			if (!settled) {
				settled = true;
				clearTimeout(timer);
				reject(new Error(`Server exited early with code ${code}.\nSTDOUT: ${stdout}\nSTDERR: ${stderr}`));
			}
		});
	});
}

function stopServer(proc) {
	return new Promise((resolve) => {
		if (!proc || proc.killed || proc.exitCode !== null) return resolve();
		const fallback = setTimeout(() => {
			try {
				proc.kill("SIGKILL");
			} catch (_) {}
			resolve();
		}, 3000);
		proc.once("exit", () => {
			clearTimeout(fallback);
			resolve();
		});
		proc.kill("SIGTERM");
	});
}

function connectAndCollectInit(expectedEvents) {
	return new Promise((resolve, reject) => {
		const sock = io(BASE_URL, { forceNew: true, reconnection: false });
		const received = {};
		const timer = setTimeout(() => {
			sock.disconnect();
			reject(new Error(`Timeout waiting for init events: ${expectedEvents.filter((e) => !(e in received)).join(", ")}`));
		}, 5000);

		expectedEvents.forEach((ev) => {
			sock.once(ev, (payload) => {
				received[ev] = payload;
				if (expectedEvents.every((name) => name in received)) {
					clearTimeout(timer);
					resolve({ sock, received });
				}
			});
		});

		sock.on("connect_error", (err) => {
			clearTimeout(timer);
			reject(err);
		});
	});
}

async function runTests() {
	console.log("==================================================");
	console.log("🧪 MEMULAI PENGUJIAN END-TO-END MIMBARCAST V2 (FASE 1 - 4)");
	console.log("==================================================");

	const hadSessionFile = fs.existsSync(SESSION_PATH);
	const sessionBackup = hadSessionFile ? fs.readFileSync(SESSION_PATH, "utf-8") : null;
	if (hadSessionFile) fs.unlinkSync(SESSION_PATH);
	if (fs.existsSync(SESSION_TMP_PATH)) fs.unlinkSync(SESSION_TMP_PATH);
	const existingUploads = new Set(fs.existsSync(UPLOADS_DIR) ? fs.readdirSync(UPLOADS_DIR) : []);

	let server1 = null;
	let server2 = null;
	let server3 = null;
	let server4 = null;
	const socketsToClose = [];

	try {
		// --------------------------------------------------
		// 1. Start Server #1 & Uji HTTP Endpoints Dasar
		// --------------------------------------------------
		console.log("\n[1/15] Menyalakan Server & Menguji HTTP Endpoints Dasar...");
		server1 = await startServer(TEST_PORT);
		const logs1 = server1.getLogs().stdout;
		assert.ok(logs1.includes("MimbarCast Server Berjalan"), "Startup banner must print");
		console.log(`  ✅ Server berjalan di port uji ${TEST_PORT}`);

		const indexRes = await fetchHttp("/");
		assert.strictEqual(indexRes.status, 200);
		assert.ok(String(indexRes.headers["cache-control"] || "").includes("no-store"), "index.html harus memakai Cache-Control: no-store");
		assert.ok(indexRes.data.includes("display-conn-status"), "index.html harus punya #display-conn-status");
		assert.ok(indexRes.data.includes("blackout-overlay"), "index.html harus punya #blackout-overlay");
		assert.ok(indexRes.data.includes("btn-proj-font-minus"), "index.html harus punya #btn-proj-font-minus");
		assert.ok(indexRes.data.includes("btn-proj-font-plus"), "index.html harus punya #btn-proj-font-plus");
		assert.ok(indexRes.data.includes("projector-controls"), "index.html harus punya #projector-controls");
		assert.ok(indexRes.data.includes("projector-bible-stage"), "index.html harus punya #projector-bible-stage");
		assert.ok(indexRes.data.includes("btn-show-materials") && indexRes.data.includes("material-screen"), "index.html harus punya tombol & layar Materi");
		assert.ok(indexRes.data.includes("materials-modal") && indexRes.data.includes("vendor/pdfjs/pdf.min.js"), "index.html harus punya modal Materi & pdf.js lokal");
		assert.ok(!/(?:src|href)\s*=\s*["']https?:\/\//i.test(indexRes.data), "index.html harus 100% offline tanpa link CDN eksternal");
		console.log("  ✅ GET / (Display + font + virtual stage + Materi & pdf.js lokal) OK");

		const pdfJsRes = await fetchHttp("/vendor/pdfjs/pdf.min.js");
		assert.strictEqual(pdfJsRes.status, 200);
		assert.ok(!String(pdfJsRes.headers["cache-control"] || "").includes("no-store"), "/vendor/pdfjs/pdf.min.js harus boleh di-cache");
		const pdfWorkerRes = await fetchHttp("/vendor/pdfjs/pdf.worker.min.js");
		assert.strictEqual(pdfWorkerRes.status, 200);
		console.log("  ✅ PDF.js & worker tersedia 100% lokal di /vendor/pdfjs/");

		const font400Res = await fetchHttp("/fonts/mimbarcast-sans-400.woff2");
		assert.strictEqual(font400Res.status, 200);
		assert.ok(!String(font400Res.headers["cache-control"] || "").includes("no-store"), "Font .woff2 harus boleh di-cache");
		assert.ok(font400Res.data.length > 5000, "Font 400 .woff2 tidak boleh kosong");
		const font700Res = await fetchHttp("/fonts/mimbarcast-sans-700.woff2");
		assert.strictEqual(font700Res.status, 200);
		assert.ok(font700Res.data.length > 5000, "Font 700 .woff2 tidak boleh kosong");
		console.log("  ✅ Font lokal MimbarCastSans (400 & 700 .woff2) tersedia 100% offline");

		const remoteRes = await fetchHttp("/remote.html");
		assert.strictEqual(remoteRes.status, 200);
		assert.ok(String(remoteRes.headers["cache-control"] || "").includes("no-store"), "remote.html harus memakai Cache-Control: no-store");
		const cssHeaderRes = await fetchHttp("/css/style.css");
		assert.strictEqual(cssHeaderRes.status, 200);
		assert.ok(String(cssHeaderRes.headers["cache-control"] || "").includes("no-store"), "/css/style.css harus memakai Cache-Control: no-store");
		const mainJsHeaderRes = await fetchHttp("/js/main.js");
		assert.strictEqual(mainJsHeaderRes.status, 200);
		assert.ok(String(mainJsHeaderRes.headers["cache-control"] || "").includes("no-store"), "/js/main.js harus memakai Cache-Control: no-store");
		const appJsHeaderRes = await fetchHttp("/js/remote/app.js");
		assert.strictEqual(appJsHeaderRes.status, 200);
		assert.ok(String(appJsHeaderRes.headers["cache-control"] || "").includes("no-store"), "/js/remote/app.js harus memakai Cache-Control: no-store");
		assert.ok(remoteRes.data.includes("connection-status"), "remote.html harus punya #connection-status");
		assert.ok(remoteRes.data.includes("slide-indicator"), "remote.html harus punya #slide-indicator");
		assert.ok(remoteRes.data.includes("btn-toggle-focus-mode"), "remote.html harus punya #btn-toggle-focus-mode");
		assert.ok(remoteRes.data.includes("btn-remote-theme"), "remote.html harus punya #btn-remote-theme");
		assert.ok(remoteRes.data.includes("bible-mirror-overlay"), "remote.html harus punya #bible-mirror-overlay");
		assert.ok(remoteRes.data.includes("text-input-modal") && remoteRes.data.includes("confirm-modal"), "remote.html harus punya modal in-app");
		assert.ok(remoteRes.data.includes("btn-tab-notes") && remoteRes.data.includes("tab-notes"), "remote.html harus punya tab Catatan Khotbah");
		assert.ok(remoteRes.data.includes("btn-tab-materials") && remoteRes.data.includes("tab-materials"), "remote.html harus punya tab Materi");
		assert.ok(!/(?:src|href)\s*=\s*["']https?:\/\//i.test(remoteRes.data), "remote.html harus 100% offline tanpa link CDN eksternal");
		assert.ok(remoteRes.data.includes('type="module"') && remoteRes.data.includes("js/remote/app.js"), "remote.html harus memuat ES module js/remote/app.js");
		assert.ok(!remoteRes.data.includes("js/remote.js"), "remote.html tidak boleh lagi memuat js/remote.js");
		assert.ok(!remoteRes.data.includes('id="brush-size"'), "remote.html tidak boleh punya elemen mati brush-size");
		console.log("  ✅ GET /remote.html (Remote + Mirror 1:1 + Dark Mode + Modal + Catatan + ES Module) OK");

		const bibleRes = await fetchHttp("/api/alkitab");
		assert.strictEqual(bibleRes.status, 200);
		const bibleJson = JSON.parse(bibleRes.data);
		assert.strictEqual(bibleJson.perjanjian_lama.length, 39, "PL harus 39 kitab");
		assert.strictEqual(bibleJson.perjanjian_baru.length, 27, "PB harus 27 kitab");
		console.log("  ✅ GET /api/alkitab (backward compatibility 66 Kitab) OK");

		// --------------------------------------------------
		// 2. Uji Endpoint API Alkitab Ringan Fase 2
		// --------------------------------------------------
		console.log("\n[2/15] Menguji Endpoint API Alkitab Ringan (/books, /chapter, /search)...");
		const booksRes = await fetchHttp("/api/alkitab/books");
		assert.strictEqual(booksRes.status, 200);
		assert.ok(Buffer.byteLength(booksRes.data, "utf-8") < 20480, "Payload /api/alkitab/books harus < 20 KB");
		assert.ok(!booksRes.data.includes("Pada mulanya Allah"), "/api/alkitab/books tidak boleh menyertakan teks firman");
		const booksJson = JSON.parse(booksRes.data);
		assert.strictEqual(booksJson.perjanjian_lama.length, 39);
		assert.strictEqual(booksJson.perjanjian_baru.length, 27);
		assert.ok(Array.isArray(booksJson.perjanjian_lama[0].pasalNumbers), "Kitab harus memiliki pasalNumbers");
		console.log(`  ✅ GET /api/alkitab/books (${Buffer.byteLength(booksRes.data, "utf-8")} bytes, 66 kitab) OK`);

		const chapRes = await fetchHttp("/api/alkitab/chapter?kitab=Kejadian&pasal=1");
		assert.strictEqual(chapRes.status, 200);
		const chapJson = JSON.parse(chapRes.data);
		assert.strictEqual(chapJson.kitab, "Kejadian");
		assert.strictEqual(chapJson.pasal, 1);
		assert.strictEqual(chapJson.ayat.length, 31, "Kejadian 1 harus berisi 31 ayat");

		const chap404Book = await fetchHttp("/api/alkitab/chapter?kitab=KitabTidakAda&pasal=1");
		assert.strictEqual(chap404Book.status, 404);
		const chap404Num = await fetchHttp("/api/alkitab/chapter?kitab=Kejadian&pasal=999");
		assert.strictEqual(chap404Num.status, 404);

		const searchRes = await fetchHttp("/api/alkitab/search?q=kasih");
		assert.strictEqual(searchRes.status, 200);
		const searchJson = JSON.parse(searchRes.data);
		assert.ok(searchJson.totalMatches > 0, "Pencarian 'kasih' harus menemukan hasil");
		assert.ok(searchJson.results.length > 0 && searchJson.results.length <= 100);

		const specialParenRes = await fetchHttp(`/api/alkitab/search?q=${encodeURIComponent("(")}`);
		assert.strictEqual(specialParenRes.status, 200);
		JSON.parse(specialParenRes.data);

		const specialQMarkRes = await fetchHttp(`/api/alkitab/search?q=${encodeURIComponent("?")}`);
		assert.strictEqual(specialQMarkRes.status, 200);
		JSON.parse(specialQMarkRes.data);
		console.log("  ✅ API /books, /chapter (200 & 404), dan /search (kasih + '(' & '?') OK");

		// --------------------------------------------------
		// 2B. Uji Smart Quick Jump Endpoint (Fase 4)
		// --------------------------------------------------
		console.log("\n[2B/15] Menguji Endpoint Smart Quick Jump (/api/alkitab/jump)...");
		const jumpCases = [
			{ ref: "Yoh 3:16", kitab: "Yohanes", isPL: false, pasal: 3, targetVerse: 16, targetVerseEnd: null },
			{ ref: "Yohanes 3:16", kitab: "Yohanes", isPL: false, pasal: 3, targetVerse: 16, targetVerseEnd: null },
			{ ref: "Mzm 23:1", kitab: "Mazmur", isPL: true, pasal: 23, targetVerse: 1, targetVerseEnd: null },
			{ ref: "Mazmur 23:1-3", kitab: "Mazmur", isPL: true, pasal: 23, targetVerse: 1, targetVerseEnd: 3 },
			{ ref: "1 Kor 13:4", kitab: "1 Korintus", isPL: false, pasal: 13, targetVerse: 4, targetVerseEnd: null },
			{ ref: "1Kor 13:4-7", kitab: "1 Korintus", isPL: false, pasal: 13, targetVerse: 4, targetVerseEnd: 7 },
			{ ref: "Kej 1", kitab: "Kejadian", isPL: true, pasal: 1, targetVerse: null, targetVerseEnd: null },
			{ ref: "2 Tim 3:16", kitab: "2 Timotius", isPL: false, pasal: 3, targetVerse: 16, targetVerseEnd: null },
			{ ref: "Wahyu 21:4", kitab: "Wahyu", isPL: false, pasal: 21, targetVerse: 4, targetVerseEnd: null },
			{ ref: "Kis 1:8", kitab: "Kisah Para Rasul", isPL: false, pasal: 1, targetVerse: 8, targetVerseEnd: null },
			{ ref: "Mat 5:3", kitab: "Matius", isPL: false, pasal: 5, targetVerse: 3, targetVerseEnd: null },
			{ ref: "Fil 4:13", kitab: "Filipi", isPL: false, pasal: 4, targetVerse: 13, targetVerseEnd: null },
		];
		for (const tc of jumpCases) {
			const res = await fetchHttp(`/api/alkitab/jump?ref=${encodeURIComponent(tc.ref)}`);
			assert.strictEqual(res.status, 200, `Jump '${tc.ref}' harus HTTP 200`);
			const j = JSON.parse(res.data);
			assert.strictEqual(j.kitab, tc.kitab, `Kitab mismatch for '${tc.ref}'`);
			assert.strictEqual(j.isPL, tc.isPL, `isPL mismatch for '${tc.ref}'`);
			assert.strictEqual(j.pasal, tc.pasal, `Pasal mismatch for '${tc.ref}'`);
			assert.strictEqual(j.targetVerse, tc.targetVerse, `targetVerse mismatch for '${tc.ref}'`);
			assert.strictEqual(j.targetVerseEnd, tc.targetVerseEnd, `targetVerseEnd mismatch for '${tc.ref}'`);
			assert.ok(Array.isArray(j.ayat) && j.ayat.length > 0);
		}
		const nonRefJump = await fetchHttp(`/api/alkitab/jump?ref=${encodeURIComponent("kasih")}`);
		assert.strictEqual(nonRefJump.status, 404, "Kata biasa 'kasih' bukan referensi dan harus 404");
		const invalidVerseJump = await fetchHttp(`/api/alkitab/jump?ref=${encodeURIComponent("Yoh 3:999")}`);
		assert.strictEqual(invalidVerseJump.status, 404, "Ayat tidak valid Yoh 3:999 harus 404");
		console.log(`  ✅ /api/alkitab/jump (${jumpCases.length} format referensi valid + kasus 404) OK`);

		// --------------------------------------------------
		// 3. Uji EADDRINUSE Error Handling
		// --------------------------------------------------
		console.log("\n[3/15] Menguji Error Handling Port Bentrok (EADDRINUSE)...");
		const dupOutcome = await new Promise((resolve) => {
			const dup = spawn(process.execPath, ["server.js"], {
				cwd: ROOT_DIR,
				env: { ...process.env, PORT: String(TEST_PORT) },
				stdio: ["ignore", "pipe", "pipe"],
			});
			let errText = "";
			dup.stderr.on("data", (d) => (errText += d.toString()));
			dup.on("exit", (code) => resolve({ code, errText }));
		});
		assert.notStrictEqual(dupOutcome.code, 0, "Instance kedua harus exit dengan kode error");
		assert.ok(dupOutcome.errText.includes("sedang digunakan"), "Pesan EADDRINUSE Bahasa Indonesia harus tampil");
		console.log("  ✅ EADDRINUSE tertangani dengan pesan error jelas");

		// --------------------------------------------------
		// 4. Koneksi Awal Display & Remote
		// --------------------------------------------------
		console.log("\n[4/15] Menguji Koneksi Awal Display & Remote...");
		const disp1Conn = await connectAndCollectInit([
			"server-info",
			"sync-state",
			"blackout-state",
			"bookmarks-sync",
			"projector-font-sync",
			"alkitab-focus-sync",
			"display-metrics",
			"projector-theme-sync",
			"bible-strokes-sync",
			"slides-sync",
		]);
		const projectorSocket = disp1Conn.sock;
		socketsToClose.push(projectorSocket);

		const rem1Conn = await connectAndCollectInit([
			"server-info",
			"sync-state",
			"blackout-state",
			"bookmarks-sync",
			"projector-font-sync",
			"alkitab-focus-sync",
			"display-metrics",
			"projector-theme-sync",
			"bible-strokes-sync",
			"slides-sync",
		]);
		const remoteSocket = rem1Conn.sock;
		socketsToClose.push(remoteSocket);

		assert.strictEqual(rem1Conn.received["sync-state"].mode, "idle");
		assert.strictEqual(rem1Conn.received["blackout-state"], false);
		assert.strictEqual(rem1Conn.received["projector-font-sync"], 44);
		assert.strictEqual(rem1Conn.received["alkitab-focus-sync"], false);
		assert.strictEqual(rem1Conn.received["display-metrics"].width, 1280);
		console.log("  ✅ Handshake & state default Fase 1-3 OK");

		// --------------------------------------------------
		// 5. Blackout & Bookmarks
		// --------------------------------------------------
		console.log("\n[5/15] Menguji Blackout & Bookmark Khotbah...");
		const blackoutP = new Promise((res) => projectorSocket.once("blackout-state", res));
		remoteSocket.emit("blackout-toggle", true);
		assert.strictEqual(await blackoutP, true);

		const sampleBookmarks = [
			{ title: "Mazmur 23:1", preview: "TUHAN adalah gembalaku...", kitab: "Mazmur", pasal: 23, ayat: 1, isPL: true },
			{ title: "Yohanes 3:16", preview: "Karena begitu besar...", kitab: "Yohanes", pasal: 3, ayat: 16, isPL: false },
		];
		const bmP = new Promise((res) => projectorSocket.once("bookmarks-sync", res));
		remoteSocket.emit("bookmarks-update", sampleBookmarks);
		assert.strictEqual((await bmP).length, 2);

		// Uji Notes pribadi (Fase 4)
		const notesPayload = {
			notes: [
				{ id: "khotbah-1", title: "Khotbah Minggu", content: "Poin 1: Baca Yoh 3:16 dan Mazmur 23:1-3.", updatedAt: 1700000000000 },
				{ id: "khotbah-2", title: "Doa Malam", content: "Fil 4:13 memberi kekuatan.", updatedAt: 1700000001000 },
			],
			activeNoteId: "khotbah-2",
		};
		const notesP = new Promise((res) => remoteSocket.once("notes-sync", res));
		remoteSocket.emit("notes-update", notesPayload);
		const syncedNotes = await notesP;
		assert.strictEqual(syncedNotes.notes.length, 2);
		assert.strictEqual(syncedNotes.activeNoteId, "khotbah-2");
		assert.ok(syncedNotes.notes[0].content.includes("Yoh 3:16"));
		console.log("  ✅ Blackout, Bookmarks, & Catatan Khotbah pribadi tersinkronisasi OK");

		// --------------------------------------------------
		// 6. Uji Kontrol Font Proyektor (Clamping) & Fokus 1 Ayat + Tema
		// --------------------------------------------------
		console.log("\n[6/15] Menguji Font Proyektor (Clamping), Fokus 1 Ayat, Display Metrics & Tema...");
		const fontMinP = new Promise((res) => remoteSocket.once("projector-font-sync", res));
		projectorSocket.emit("projector-font-update", 10);
		assert.strictEqual(await fontMinP, 28, "Font proyektor harus di-clamp min 28");

		const fontMaxP = new Promise((res) => remoteSocket.once("projector-font-sync", res));
		projectorSocket.emit("projector-font-update", 120);
		assert.strictEqual(await fontMaxP, 76, "Font proyektor harus di-clamp max 76");

		const fontNormP = new Promise((res) => remoteSocket.once("projector-font-sync", res));
		remoteSocket.emit("projector-font-update", 52);
		assert.strictEqual(await fontNormP, 52, "Font proyektor normal 52 harus tersinkron");

		const focusP = new Promise((res) => projectorSocket.once("alkitab-focus-sync", res));
		remoteSocket.emit("alkitab-focus-mode", true);
		assert.strictEqual(await focusP, true);

		const metricsP = new Promise((res) => remoteSocket.once("display-metrics", res));
		projectorSocket.emit("display-metrics", { width: 1280, height: 800 });
		const syncedMetrics = await metricsP;
		assert.strictEqual(syncedMetrics.width, 1280);
		assert.strictEqual(syncedMetrics.height, 800);

		const themeP = new Promise((res) => remoteSocket.once("projector-theme-sync", res));
		projectorSocket.emit("projector-theme-update", "light");
		assert.strictEqual(await themeP, "light");
		console.log("  ✅ Font clamping (28..76), Fokus 1 Ayat, Display Metrics, & Tema Proyektor OK");

		// --------------------------------------------------
		// 7. Alkitab Terstruktur (verses[]) & Reset Ganti Pasal (Font & Focus Tetap)
		// --------------------------------------------------
		console.log("\n[7/15] Menguji Payload Alkitab Terstruktur, Reset Ganti Pasal, & Ketahanan Font/Focus...");
		const mazmurScreen = {
			mode: "alkitab",
			data: {
				title: "Mazmur 23",
				kitab: "Mazmur",
				pasal: 23,
				isPL: true,
				verses: [{ nomor: 1, firman: "Mazmur Daud. TUHAN adalah gembalaku, takkan kekurangan aku." }],
			},
		};
		const scr1P = new Promise((res) => projectorSocket.once("sync-state", res));
		remoteSocket.emit("change-screen", mazmurScreen);
		const syncedScr1 = await scr1P;
		assert.strictEqual(syncedScr1.data.title, "Mazmur 23");
		assert.ok(Array.isArray(syncedScr1.data.verses));
		assert.strictEqual(syncedScr1.data.versesHtml, undefined);

		const strokeTmp = {
			id: "stroke-mazmur-1",
			tool: "pen",
			color: "#f1c40f",
			width: 6,
			points: [
				{ x: 100, y: 120 },
				{ x: 300, y: 120 },
			],
		};
		const addMazmurP = new Promise((res) => projectorSocket.once("bible-stroke-add", res));
		remoteSocket.emit("bible-stroke-add", strokeTmp);
		assert.strictEqual((await addMazmurP).id, "stroke-mazmur-1");

		// Ganti pasal ke Yohanes 3 -> harus reset overlayStrokes & emit bible-overlay-clear, TAPI font=52 & focusMode=true TETAP!
		const yoh3Data = JSON.parse((await fetchHttp("/api/alkitab/chapter?kitab=Yohanes&pasal=3")).data);
		const ovClearP = new Promise((res) => projectorSocket.once("bible-overlay-clear", res));
		const strokesResetP = new Promise((res) => projectorSocket.once("bible-strokes-sync", res));
		const scr2P = new Promise((res) => projectorSocket.once("sync-state", res));
		remoteSocket.emit("change-screen", {
			mode: "alkitab",
			data: {
				title: "Yohanes 3",
				kitab: "Yohanes",
				pasal: 3,
				isPL: false,
				verses: yoh3Data.ayat,
			},
		});
		const [, resetStrokes, syncedScr2] = await Promise.all([ovClearP, strokesResetP, scr2P]);
		assert.strictEqual(resetStrokes.length, 0, "Strokes harus di-reset saat pindah pasal");
		assert.strictEqual(syncedScr2.data.title, "Yohanes 3");
		assert.strictEqual(syncedScr2.data.verses.length, 36);

		const hl2P = new Promise((res) => projectorSocket.once("alkitab-highlight", res));
		remoteSocket.emit("alkitab-highlight", 16);
		await hl2P;

		const mirrorScrollP = new Promise((res) => projectorSocket.once("alkitab-mirror-scroll", res));
		remoteSocket.emit("alkitab-mirror-scroll", { scrollTop: 320, percent: 0.55 });
		const syncedMirrorScroll = await mirrorScrollP;
		assert.strictEqual(syncedMirrorScroll.scrollTop, 320);
		assert.strictEqual(syncedMirrorScroll.percent, 0.55);
		console.log("  ✅ Payload verses[], reset ganti pasal, highlight, & mirror scroll OK");

		// --------------------------------------------------
		// 8. Vektor Overlay Live, Add, Undo, & Clear
		// --------------------------------------------------
		console.log("\n[8/15] Menguji Vektor Overlay Alkitab (Live, Add, Undo, Clear)...");
		const stroke1 = {
			id: "stroke-yoh-1",
			tool: "pen",
			color: "#e74c3c",
			width: 6,
			points: [
				{ x: 180, y: 420 },
				{ x: 460, y: 425 },
			],
		};
		const stroke2 = {
			id: "stroke-yoh-2",
			tool: "stabilo",
			color: "#f1c40f",
			width: 28,
			points: [
				{ x: 200, y: 500 },
				{ x: 640, y: 500 },
			],
		};

		const liveP = new Promise((res) => projectorSocket.once("bible-stroke-live", res));
		remoteSocket.emit("bible-stroke-live", stroke1);
		assert.strictEqual((await liveP).id, "stroke-yoh-1");

		const add1P = new Promise((res) => projectorSocket.once("bible-stroke-add", res));
		remoteSocket.emit("bible-stroke-add", stroke1);
		assert.strictEqual((await add1P).id, "stroke-yoh-1");

		const add2P = new Promise((res) => projectorSocket.once("bible-stroke-add", res));
		remoteSocket.emit("bible-stroke-add", stroke2);
		assert.strictEqual((await add2P).id, "stroke-yoh-2");

		// Undo 1x -> sisa stroke1
		const undoP = new Promise((res) => projectorSocket.once("bible-strokes-sync", res));
		remoteSocket.emit("bible-stroke-undo");
		const afterUndo = await undoP;
		assert.strictEqual(afterUndo.length, 1);
		assert.strictEqual(afterUndo[0].id, "stroke-yoh-1");

		// Clear -> kosong, lalu tambah lagi stroke2 agar diuji persistensi setelah restart
		const clearOvP = new Promise((res) => projectorSocket.once("bible-overlay-clear", res));
		const clearSyncP = new Promise((res) => projectorSocket.once("bible-strokes-sync", res));
		remoteSocket.emit("bible-overlay-clear");
		const [, clearedList] = await Promise.all([clearOvP, clearSyncP]);
		assert.strictEqual(clearedList.length, 0);

		const addPersistP = new Promise((res) => projectorSocket.once("bible-stroke-add", res));
		remoteSocket.emit("bible-stroke-add", stroke2);
		assert.strictEqual((await addPersistP).id, "stroke-yoh-2");
		console.log("  ✅ Vektor overlay live, add, undo, clear, & re-add OK");

		// --------------------------------------------------
		// 9. Whiteboard Multi-Slide, Canvas Sync, Laser, & Canvas Clear
		// --------------------------------------------------
		console.log("\n[9/15] Menguji Whiteboard Multi-Slide (Ringan), Canvas Sync, & Laser...");
		const slidePayload = {
			slides: [{ json: { objects: [{ type: "path" }] } }, { json: { objects: [{ type: "i-text", text: "Poin 1" }] } }],
			currentSlideIndex: 1,
			canvasTheme: "whiteboard",
		};
		const slidesP = new Promise((res) => projectorSocket.once("slides-sync", res));
		remoteSocket.emit("slides-update", slidePayload);
		const syncedSlides = await slidesP;
		assert.strictEqual(syncedSlides.slides.length, 2);
		assert.strictEqual(syncedSlides.currentSlideIndex, 1);
		assert.strictEqual(syncedSlides.canvasTheme, "whiteboard");
		assert.strictEqual(syncedSlides.slides[0].history, undefined);

		const canvasPayload = {
			json: { objects: [{ type: "i-text", text: "Poin 1" }] },
			width: 1024,
			height: 768,
			zoom: 1.2,
			vpt: [1.2, 0, 0, 1.2, 0, 0],
			bgTheme: "whiteboard",
		};
		const cSyncP = new Promise((res) => projectorSocket.once("canvas-sync", res));
		remoteSocket.emit("canvas-sync", canvasPayload);
		assert.strictEqual((await cSyncP).bgTheme, "whiteboard");

		const cClearP = new Promise((res) => projectorSocket.once("canvas-clear", res));
		remoteSocket.emit("canvas-clear");
		await cClearP;

		const cSync2P = new Promise((res) => projectorSocket.once("canvas-sync", res));
		remoteSocket.emit("canvas-sync", canvasPayload);
		await cSync2P;

		const laserP = new Promise((res) => projectorSocket.once("laser-point", res));
		remoteSocket.emit("laser-point", { x: 0.5, y: 0.5 });
		assert.strictEqual((await laserP).x, 0.5);
		console.log("  ✅ Multi-slide ringan, canvas-sync, canvas-clear, dan laser OK");

		// --------------------------------------------------
		// 10. Full State Re-Sync Saat Display Baru Connect Belakangan
		// --------------------------------------------------
		console.log("\n[10/15] Menguji Full State Re-Sync pada Display Baru (Fase 1-3)...");
		const lateDisp = await connectAndCollectInit([
			"server-info",
			"sync-state",
			"blackout-state",
			"bookmarks-sync",
			"projector-font-sync",
			"alkitab-focus-sync",
			"display-metrics",
			"projector-theme-sync",
			"bible-strokes-sync",
			"slides-sync",
			"canvas-sync",
			"alkitab-highlight",
			"alkitab-mirror-scroll",
		]);
		socketsToClose.push(lateDisp.sock);

		assert.strictEqual(lateDisp.received["sync-state"].data.title, "Yohanes 3");
		assert.strictEqual(lateDisp.received["blackout-state"], true);
		assert.strictEqual(lateDisp.received["bookmarks-sync"].length, 2);
		assert.strictEqual(lateDisp.received["projector-font-sync"], 52);
		assert.strictEqual(lateDisp.received["alkitab-focus-sync"], true);
		assert.strictEqual(lateDisp.received["display-metrics"].height, 800);
		assert.strictEqual(lateDisp.received["projector-theme-sync"], "light");
		assert.strictEqual(lateDisp.received["bible-strokes-sync"].length, 1);
		assert.strictEqual(lateDisp.received["bible-strokes-sync"][0].id, "stroke-yoh-2");
		assert.strictEqual(lateDisp.received["alkitab-highlight"], 16);
		assert.strictEqual(lateDisp.received["alkitab-mirror-scroll"].scrollTop, 320);
		assert.strictEqual(lateDisp.received["slides-sync"].slides.length, 2);
		assert.strictEqual(lateDisp.received["canvas-sync"].bgTheme, "whiteboard");
		console.log("  ✅ Display baru menerima seluruh state Fase 1-3 100%");

		// --------------------------------------------------
		// 11. Persistensi Disk & Pemulihan Setelah Server Restart
		// --------------------------------------------------
		console.log("\n[11/15] Menguji Persistensi data/session-state.json & Restart Server...");
		await wait(800);
		assert.ok(fs.existsSync(SESSION_PATH), "data/session-state.json harus terbentuk di disk");
		const savedDisk = JSON.parse(fs.readFileSync(SESSION_PATH, "utf-8"));
		assert.strictEqual(savedDisk.currentScreenState.data.title, "Yohanes 3");
		assert.strictEqual(savedDisk.alkitabState.projectorFontSize, 52);
		assert.strictEqual(savedDisk.alkitabState.focusMode, true);
		assert.strictEqual(savedDisk.alkitabState.overlayStrokes.length, 1);
		assert.strictEqual(savedDisk.alkitabState.overlayStrokes[0].id, "stroke-yoh-2");
		assert.strictEqual(savedDisk.displayMetrics.height, 800);
		assert.strictEqual(savedDisk.projectorTheme, "light");
		assert.ok(savedDisk.sermonNotes && Array.isArray(savedDisk.sermonNotes.notes), "sermonNotes harus tersimpan di disk");
		assert.strictEqual(savedDisk.sermonNotes.notes.length, 2);
		assert.strictEqual(savedDisk.sermonNotes.activeNoteId, "khotbah-2");
		assert.ok(!JSON.stringify(savedDisk.whiteboardState.slides).includes("historyStep"));

		socketsToClose.forEach((s) => s.disconnect());
		socketsToClose.length = 0;
		await stopServer(server1.proc);
		server1 = null;

		server2 = await startServer(TEST_PORT);
		const afterRestartDisp = await connectAndCollectInit([
			"sync-state",
			"blackout-state",
			"bookmarks-sync",
			"notes-sync",
			"projector-font-sync",
			"alkitab-focus-sync",
			"display-metrics",
			"projector-theme-sync",
			"bible-strokes-sync",
			"slides-sync",
			"canvas-sync",
			"alkitab-highlight",
			"alkitab-mirror-scroll",
		]);
		socketsToClose.push(afterRestartDisp.sock);

		assert.strictEqual(afterRestartDisp.received["sync-state"].data.title, "Yohanes 3");
		assert.strictEqual(afterRestartDisp.received["notes-sync"].notes.length, 2);
		assert.strictEqual(afterRestartDisp.received["notes-sync"].activeNoteId, "khotbah-2");
		assert.strictEqual(afterRestartDisp.received["projector-font-sync"], 52);
		assert.strictEqual(afterRestartDisp.received["alkitab-focus-sync"], true);
		assert.strictEqual(afterRestartDisp.received["display-metrics"].height, 800);
		assert.strictEqual(afterRestartDisp.received["projector-theme-sync"], "light");
		assert.strictEqual(afterRestartDisp.received["bible-strokes-sync"].length, 1);
		assert.strictEqual(afterRestartDisp.received["bible-strokes-sync"][0].id, "stroke-yoh-2");
		assert.strictEqual(afterRestartDisp.received["alkitab-mirror-scroll"].scrollTop, 320);
		console.log("  ✅ Seluruh state Fase 1-3 pulih 100% dari disk setelah restart server");

		// --------------------------------------------------
		// 12. Anti-Timpa Layar Proyektor Saat Remote Baru Connect
		// --------------------------------------------------
		console.log("\n[12/15] Menguji Anti-Timpa Saat Remote Baru Connect / Refresh...");
		let displayOverwritten = false;
		afterRestartDisp.sock.on("sync-state", (st) => {
			if (st && st.data && st.data.title === "Kejadian 1") {
				displayOverwritten = true;
			}
		});

		const newRemote = await connectAndCollectInit(["sync-state", "blackout-state", "bookmarks-sync", "slides-sync"]);
		socketsToClose.push(newRemote.sock);
		await fetchHttp("/api/alkitab/books");
		await wait(300);

		assert.strictEqual(displayOverwritten, false);
		assert.strictEqual(newRemote.received["sync-state"].data.title, "Yohanes 3");
		console.log("  ✅ Anti-Timpa terverifikasi");

		// --------------------------------------------------
		// 13. Uji Fallback Kompatibilitas Session State Lama (versesHtml + overlayImage)
		// --------------------------------------------------
		console.log("\n[13/15] Menguji Fallback Kompatibilitas Session State V1 (versesHtml)...");
		socketsToClose.forEach((s) => s.disconnect());
		socketsToClose.length = 0;
		await stopServer(server2.proc);
		server2 = null;

		const legacyOverlayData =
			"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
		fs.writeFileSync(
			SESSION_PATH,
			JSON.stringify({
				currentScreenState: {
					mode: "alkitab",
					data: {
						title: "Mazmur 23",
						versesHtml: '<div class="proj-verse-row" id="proj-verse-1"><div class="proj-verse-text"><span class="proj-verse-num">1</span> Mazmur Daud...</div></div>',
					},
				},
				alkitabState: {
					overlayImage: legacyOverlayData,
				},
			}),
			"utf-8",
		);

		server3 = await startServer(TEST_PORT);
		const legacyDisp = await connectAndCollectInit(["sync-state", "bible-overlay-sync", "projector-font-sync"]);
		socketsToClose.push(legacyDisp.sock);
		assert.strictEqual(legacyDisp.received["sync-state"].data.title, "Mazmur 23");
		assert.ok(Array.isArray(legacyDisp.received["sync-state"].data.verses));
		assert.strictEqual(legacyDisp.received["sync-state"].data.verses.length, 6);
		assert.strictEqual(legacyDisp.received["bible-overlay-sync"].image, legacyOverlayData);
		assert.strictEqual(legacyDisp.received["projector-font-sync"], 44);
		console.log("  ✅ Fallback kompatibilitas session-state V1 (versesHtml + overlayImage) OK");

		// --------------------------------------------------
		// 13B. Uji Upload & Presentasi Materi Khotbah (HTTP + Lazy Parser + Anti-Bocor + Persist)
		// --------------------------------------------------
		console.log("\n[13B/15] Menguji Upload, Parser Office/PDF, Aman Anti-Bocor, Laser, Persistensi, & Hapus Materi...");
		const upImg1 = await uploadMultipartFile("/api/materials/upload", "file", "sample-img.png", createSamplePngBuffer(), "image/png");
		assert.strictEqual(upImg1.status, 201);
		const img1Mat = JSON.parse(upImg1.data).material;
		assert.strictEqual(img1Mat.name, "sample-img.png");

		const upImg2 = await uploadMultipartFile("/api/materials/upload", "file", "sample-img.png", createSamplePngBuffer(), "image/png");
		assert.strictEqual(upImg2.status, 201);
		const img2Mat = JSON.parse(upImg2.data).material;
		assert.strictEqual(img2Mat.name, "sample-img (2).png", "Nama file duplikat harus diberi akhiran angka");

		const upBad = await uploadMultipartFile("/api/materials/upload", "file", "virus.exe", Buffer.from("MZ"), "application/octet-stream");
		assert.strictEqual(upBad.status, 400, "Ekstensi terlarang harus ditolak 400");

		const upPdf = await uploadMultipartFile("/api/materials/upload", "file", "slide-test.pdf", createSamplePdfBuffer(), "application/pdf");
		assert.strictEqual(upPdf.status, 201);
		const pdfMat = JSON.parse(upPdf.data).material;
		const rawPdfRes = await fetchHttp(`/api/materials/${encodeURIComponent(pdfMat.id)}/raw`);
		assert.strictEqual(rawPdfRes.status, 200);
		assert.ok(rawPdfRes.data.includes("%PDF-1.4"));

		const upDocx = await uploadMultipartFile(
			"/api/materials/upload",
			"file",
			"naskah.docx",
			createSampleDocxBuffer(),
			"application/vnd.openxmlformats-officedocument.wordprocessingml.document"
		);
		assert.strictEqual(upDocx.status, 201);
		const docxMat = JSON.parse(upDocx.data).material;
		const docxContentRes = await fetchHttp(`/api/materials/${encodeURIComponent(docxMat.id)}/content`);
		assert.strictEqual(docxContentRes.status, 200);
		const docxContent = JSON.parse(docxContentRes.data);
		assert.strictEqual(docxContent.kind, "docx");
		assert.ok(docxContent.html.includes("Khotbah Minggu"));
		assert.ok(!docxContent.html.includes("<script"), "HTML DOCX hasil sanitasi tidak boleh punya tag script");

		const upXlsx = await uploadMultipartFile(
			"/api/materials/upload",
			"file",
			"jadwal.xlsx",
			createSampleXlsxBuffer(600),
			"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
		);
		assert.strictEqual(upXlsx.status, 201);
		const xlsxMat = JSON.parse(upXlsx.data).material;
		const xlsxContentRes = await fetchHttp(`/api/materials/${encodeURIComponent(xlsxMat.id)}/content`);
		assert.strictEqual(xlsxContentRes.status, 200);
		const xlsxContent = JSON.parse(xlsxContentRes.data);
		assert.strictEqual(xlsxContent.kind, "xlsx");
		assert.strictEqual(xlsxContent.sheets[0].rows.length, 500, "Baris Excel harus dibatasi maks 500 baris");
		assert.strictEqual(xlsxContent.sheets[0].truncatedRows, true);

		const upPptx = await uploadMultipartFile(
			"/api/materials/upload",
			"file",
			"presentasi.pptx",
			createSamplePptxBuffer(),
			"application/vnd.openxmlformats-officedocument.presentationml.presentation"
		);
		assert.strictEqual(upPptx.status, 201);
		const pptxMat = JSON.parse(upPptx.data).material;
		const pptxContentRes = await fetchHttp(`/api/materials/${encodeURIComponent(pptxMat.id)}/content`);
		assert.strictEqual(pptxContentRes.status, 200);
		const pptxContent = JSON.parse(pptxContentRes.data);
		assert.strictEqual(pptxContent.kind, "pptx");
		if (pptxContent.renderMode === "slides") {
			assert.strictEqual(pptxContent.slides.length, 2);
			assert.strictEqual(pptxContent.slides[0].title, "Judul Khotbah Slide 1");
		}

		// Uji Socket.IO Materi + Aman Anti-Bocor + Laser + Restart Persistence + Delete Active
		const matDispConn = await connectAndCollectInit(["sync-state", "material-state-sync", "materials-updated"]);
		socketsToClose.push(matDispConn.sock);
		const matRemConn = await connectAndCollectInit(["sync-state", "material-state-sync"]);
		socketsToClose.push(matRemConn.sock);

		const projSyncP = new Promise((res) => matDispConn.sock.once("sync-state", res));
		const matStateP = new Promise((res) => matDispConn.sock.once("material-state-sync", res));
		matRemConn.sock.emit("material-project", { materialId: pptxMat.id, page: 1, fontScale: 110 });
		const [projScr, projMatSt] = await Promise.all([projSyncP, matStateP]);
		assert.strictEqual(projScr.mode, "material");
		assert.strictEqual(projScr.data.materialId, pptxMat.id);
		assert.strictEqual(projMatSt.page, 1);

		const page2P = new Promise((res) => matDispConn.sock.once("material-state-sync", res));
		matRemConn.sock.emit("material-control", { materialId: pptxMat.id, page: 2 });
		assert.strictEqual((await page2P).page, 2);

		// Pengaman Anti-Bocor: kirim material-control untuk file lain (docxMat.id) -> TIDAK boleh mengubah state proyektor
		let antiBocorViolated = false;
		const leakListener = () => {
			antiBocorViolated = true;
		};
		matDispConn.sock.on("material-state-sync", leakListener);
		matRemConn.sock.emit("material-control", { materialId: docxMat.id, page: 99, scrollPercent: 0.9 });
		await wait(200);
		matDispConn.sock.off("material-state-sync", leakListener);
		assert.strictEqual(antiBocorViolated, false, "Kontrol dari file lain tidak boleh membocori layar proyektor");

		const matLaserP = new Promise((res) => matDispConn.sock.once("material-laser", res));
		matRemConn.sock.emit("material-laser", { x: 0.25, y: 0.75 });
		const receivedLaser = await matLaserP;
		assert.strictEqual(receivedLaser.x, 0.25);
		assert.strictEqual(receivedLaser.y, 0.75);

		// Tunggu atomic save, restart server, dan pastikan mode=material + page=2 pulih dari disk
		await wait(750);
		socketsToClose.forEach((s) => s.disconnect());
		socketsToClose.length = 0;
		await stopServer(server3.proc);
		server3 = null;

		server4 = await startServer(TEST_PORT);
		const afterMatRestart = await connectAndCollectInit(["sync-state", "material-state-sync"]);
		socketsToClose.push(afterMatRestart.sock);
		assert.strictEqual(afterMatRestart.received["sync-state"].mode, "material");
		assert.strictEqual(afterMatRestart.received["sync-state"].data.materialId, pptxMat.id);
		assert.strictEqual(afterMatRestart.received["material-state-sync"].page, 2);

		// Hapus file yang sedang tayang -> layar harus kembali ke idle + emit material-deleted
		const delSyncP = new Promise((res) => afterMatRestart.sock.once("sync-state", res));
		const delEvP = new Promise((res) => afterMatRestart.sock.once("material-deleted", res));
		const delRes = await deleteHttp(`/api/materials/${encodeURIComponent(pptxMat.id)}`);
		assert.strictEqual(delRes.status, 200);
		const [afterDelSync, afterDelEv] = await Promise.all([delSyncP, delEvP]);
		assert.strictEqual(afterDelSync.mode, "idle", "Menghapus materi yang sedang tayang harus mereset layar ke idle");
		assert.strictEqual(afterDelEv.id, pptxMat.id);
		console.log("  ✅ Upload (Img/Duplicate/PDF/DOCX/XLSX cap 500/PPTX), Anti-Bocor, Laser, Restart, & Hapus Aktif OK");

		// --------------------------------------------------
		// 13C. Regression Test Bug 2: 3 Bookmark Berbeda Tetap Unik Setelah Restart + Aktif Highlight
		// --------------------------------------------------
		console.log("\n[13C/15] Regression Test Bug 2: 3 Bookmark (Matius 19:30, Yohanes 15:5, 1 Yohanes 2:6) Setelah Restart...");
		const regBookmarks = [
			{ title: "Matius 19:30", preview: "Tetapi banyak orang yang terdahulu...", kitab: "Matius", pasal: 19, ayat: 30, isPL: false },
			{ title: "Yohanes 15:5", preview: "Akulah pokok anggur...", kitab: "Yohanes", pasal: 15, ayat: 5, isPL: false },
			{ title: "1 Yohanes 2:6", preview: "Barangsiapa mengatakan...", kitab: "1 Yohanes", pasal: 2, ayat: 6, isPL: false },
		];
		const regRem = (await connectAndCollectInit(["sync-state", "bookmarks-sync"])).sock;
		socketsToClose.push(regRem);

		const regBmAckP = new Promise((res) => regRem.once("bookmarks-sync", res));
		regRem.emit("bookmarks-update", regBookmarks);
		await regBmAckP;

		const yoh2 = JSON.parse((await fetchHttp("/api/alkitab/chapter?kitab=1+Yohanes&pasal=2")).data);
		const regScrP = new Promise((res) => afterMatRestart.sock.once("sync-state", res));
		regRem.emit("change-screen", {
			mode: "alkitab",
			data: { title: "1 Yohanes 2", kitab: "1 Yohanes", pasal: 2, isPL: false, verses: yoh2.ayat },
		});
		await regScrP;

		const regHl6P = new Promise((res) => afterMatRestart.sock.once("alkitab-highlight", res));
		regRem.emit("alkitab-highlight", 6);
		assert.strictEqual(await regHl6P, 6);

		await wait(750);
		socketsToClose.forEach((s) => s.disconnect());
		socketsToClose.length = 0;
		await stopServer(server4.proc);
		server4 = null;

		const diskAfterBm = JSON.parse(fs.readFileSync(SESSION_PATH, "utf-8"));
		assert.strictEqual(diskAfterBm.alkitabState.highlightVerse, 6);
		assert.deepStrictEqual(
			diskAfterBm.sermonBookmarks.map((b) => [b.kitab, b.pasal, b.ayat]),
			[
				["Matius", 19, 30],
				["Yohanes", 15, 5],
				["1 Yohanes", 2, 6],
			],
			"Disk session-state harus tetap menjaga ayat 30, 5, dan 6 setelah restart"
		);

		// Simulasikan data bookmark format lama di disk (ayat string "30" dan ayat omitted hanya di title)
		diskAfterBm.sermonBookmarks = [
			{ title: "Matius 19:30", preview: "Tetapi banyak orang yang terdahulu...", kitab: "Matius", pasal: "19", ayat: "30", isPL: false },
			{ title: "Yohanes 15:5", preview: "Akulah pokok anggur...", kitab: "Yohanes", pasal: 15, isPL: false },
			{ title: "1 Yohanes 2:6", preview: "Barangsiapa mengatakan...", kitab: "1 Yohanes", pasal: 2, ayat: 6, isPL: false },
		];
		fs.writeFileSync(SESSION_PATH, JSON.stringify(diskAfterBm, null, 2), "utf-8");

		server4 = await startServer(TEST_PORT);
		const regDisp2 = await connectAndCollectInit(["sync-state", "bookmarks-sync", "alkitab-highlight"]);
		socketsToClose.push(regDisp2.sock);
		const regRem2 = await connectAndCollectInit(["sync-state", "bookmarks-sync", "alkitab-highlight"]);
		socketsToClose.push(regRem2.sock);

		assert.deepStrictEqual(
			regRem2.received["bookmarks-sync"].map((b) => [b.kitab, b.pasal, b.ayat]),
			[
				["Matius", 19, 30],
				["Yohanes", 15, 5],
				["1 Yohanes", 2, 6],
			],
			"bookmarks-sync setelah restart harus mempertahankan & menormalisasi ayat [30, 5, 6]"
		);
		assert.strictEqual(regRem2.received["alkitab-highlight"], 6);

		// Simulasikan menayangkan bookmark pertama (Matius 19:30) secara atomik lewat change-screen
		const mat19 = JSON.parse((await fetchHttp("/api/alkitab/chapter?kitab=Matius&pasal=19")).data);
		const matScrP = new Promise((res) => regDisp2.sock.once("sync-state", res));
		const matHlP = new Promise((res) => regDisp2.sock.once("alkitab-highlight", res));
		regRem2.sock.emit("change-screen", {
			mode: "alkitab",
			data: { title: "Matius 19", kitab: "Matius", pasal: 19, isPL: false, verses: mat19.ayat },
			highlightVerse: 30,
		});
		const [matScr, matHl] = await Promise.all([matScrP, matHlP]);
		assert.strictEqual(matScr.data.title, "Matius 19");
		assert.strictEqual(matHl, 30, "change-screen atomik dengan highlightVerse: 30 harus langsung mengirim alkitab-highlight = 30");
		await wait(700);
		const diskAfterMat = JSON.parse(fs.readFileSync(SESSION_PATH, "utf-8"));
		assert.strictEqual(diskAfterMat.alkitabState.highlightVerse, 30);
		assert.strictEqual(diskAfterMat.currentScreenState.highlightVerse, undefined, "Format currentScreenState di session-state.json tidak boleh berubah");
		assert.deepStrictEqual(
			diskAfterMat.sermonBookmarks.map((b) => b.ayat),
			[30, 5, 6]
		);
		console.log("  ✅ Regression Bug 2: bookmark lama/unik [30, 5, 6] & atomik change-screen Matius 19:30 OK");

		// --------------------------------------------------
		// 14. Verifikasi Statis Implementasi Kode Fase 2, 3, & 4 (ES Modules)
		// --------------------------------------------------
		console.log("\n[14/15] Verifikasi Statis Kode Fase 2, 3, & 4 (ES Modules + Isolasi Display)...");
		const legacyRemotePath = path.join(ROOT_DIR, "public", "js", "remote.js");
		assert.ok(!fs.existsSync(legacyRemotePath), "public/js/remote.js monolitik harus sudah dihapus");

		const remoteDir = path.join(ROOT_DIR, "public", "js", "remote");
		const expectedModules = [
			"state.js",
			"socket.js",
			"ui.js",
			"bibleMirror.js",
			"alkitab.js",
			"whiteboard.js",
			"notes.js",
			"materials.js",
			"app.js",
		];
		let combinedRemoteModules = "";
		for (const modName of expectedModules) {
			const modPath = path.join(remoteDir, modName);
			assert.ok(fs.existsSync(modPath), `Modul ES ${modName} harus ada di public/js/remote/`);
			const modSource = fs.readFileSync(modPath, "utf-8");
			const syntaxRes = spawnSync(process.execPath, ["--input-type=module", "--check"], {
				input: modSource,
				encoding: "utf-8",
			});
			assert.strictEqual(syntaxRes.status, 0, `Syntax check gagal untuk ${modName}: ${syntaxRes.stderr}`);
			combinedRemoteModules += `\n/* ${modName} */\n${modSource}`;
		}

		assert.ok(combinedRemoteModules.includes("selectBook(remoteState.dbPL[0], { emit: false })"));
		assert.ok(combinedRemoteModules.includes('updateCanvasTheme("blackboard", { emit: false })'));
		assert.ok(combinedRemoteModules.includes("/api/alkitab/books"));
		assert.ok(combinedRemoteModules.includes("/api/alkitab/chapter"));
		assert.ok(combinedRemoteModules.includes("/api/alkitab/search"));
		assert.ok(combinedRemoteModules.includes("/api/alkitab/jump"));
		assert.ok(combinedRemoteModules.includes("escapeRegExp"));
		assert.ok(combinedRemoteModules.includes("syncCanvasThrottled"));
		assert.ok(combinedRemoteModules.includes("fabric.Group"));
		assert.ok(combinedRemoteModules.includes("canvas.upperCanvasEl"));
		assert.ok(combinedRemoteModules.includes("fabric.util.transformPoint"));
		assert.ok(combinedRemoteModules.includes("note-verse-chip"));
		assert.ok(combinedRemoteModules.includes("notes-update") && combinedRemoteModules.includes("notes-sync"));
		assert.ok(!combinedRemoteModules.includes("versesHtml"));

		// Kontrak Fase 3-4: nol alert/prompt/confirm di seluruh modul
		assert.ok(!/\b(?:window\.)?alert\s*\(/.test(combinedRemoteModules), "Modul remote tidak boleh memanggil alert()");
		assert.ok(!/\b(?:window\.)?prompt\s*\(/.test(combinedRemoteModules), "Modul remote tidak boleh memanggil prompt()");
		assert.ok(!/\b(?:window\.)?confirm\s*\(/.test(combinedRemoteModules), "Modul remote tidak boleh memanggil confirm()");
		assert.ok(combinedRemoteModules.includes("mimbarcast_remote_theme"), "Remote harus menyimpan preferensi Dark Mode ke localStorage");
		assert.ok(combinedRemoteModules.includes("openBibleMirror") && combinedRemoteModules.includes("bible-stroke-add"), "Remote harus punya Mirror 1:1 vektor");
		assert.ok(combinedRemoteModules.includes("showToast") && combinedRemoteModules.includes("openTextModal") && combinedRemoteModules.includes("openConfirmModal"), "Remote harus memakai UI in-app");

		const mainJsSource = fs.readFileSync(path.join(ROOT_DIR, "public", "js", "main.js"), "utf-8");
		assert.ok(mainJsSource.includes("renderProjectorVerses"));
		assert.ok(mainJsSource.includes("isLoadingCanvas") && mainJsSource.includes("pendingCanvasData"));
		assert.ok(!mainJsSource.includes(".innerHTML = state.data.versesHtml"));
		assert.ok(mainJsSource.includes("scheduleHideProjectorControls"), "main.js harus punya auto-hide kontrol proyektor");
		assert.ok(mainJsSource.includes("updateBibleStageScale"), "main.js harus punya Virtual Stage 1:1");
		assert.ok(mainJsSource.includes("proj-focus-card"), "main.js harus mendukung Mode Fokus 1 Ayat");
		assert.ok(mainJsSource.includes("renderProjPdfPage") && mainJsSource.includes("material-laser"), "main.js harus punya renderer PDF & Laser Materi");
		assert.ok(!/\b(?:window\.)?alert\s*\(/.test(mainJsSource) && !/\b(?:window\.)?confirm\s*\(/.test(mainJsSource) && !/\b(?:window\.)?prompt\s*\(/.test(mainJsSource), "main.js tidak boleh memanggil alert/confirm/prompt");
		assert.ok(!mainJsSource.includes("sermonNotes") && !mainJsSource.includes("notes-sync"), "Display (main.js) tidak boleh pernah merender sermonNotes");
		assert.ok(!indexRes.data.includes("notes-sync") && !indexRes.data.includes("sermonNotes"), "Display (index.html) tidak boleh menyertakan catatan pribadi");

		const pkgJson = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, "package.json"), "utf-8"));
		assert.strictEqual(pkgJson.version, "2.0.0", "package.json version harus 2.0.0");

		const styleCssSource = fs.readFileSync(path.join(ROOT_DIR, "public", "css", "style.css"), "utf-8");
		assert.ok(!styleCssSource.includes("calc(100vh - 55px)"));
		assert.ok(styleCssSource.includes("calc(100vh - 60px)"));
		assert.ok(!styleCssSource.includes(".blackboard-bg") && !styleCssSource.includes(".whiteboard-bg"));
		assert.ok(styleCssSource.includes(".remote-dark") && styleCssSource.includes(".wb-props-bar"), "style.css harus punya Dark Mode & Whiteboard props bar");
		assert.ok(styleCssSource.includes(".note-verse-chip") && styleCssSource.includes("#tab-notes"), "style.css harus punya styling panel Catatan Khotbah");
		assert.ok(styleCssSource.includes("100dvh"), "style.css harus memakai 100dvh untuk layar mobile");
		assert.ok(styleCssSource.includes("@media (max-width: 767px)"), "style.css harus punya media query khusus HP max-width: 767px");
		assert.ok(styleCssSource.includes("@font-face") && styleCssSource.includes("MimbarCastSans"), "style.css harus mendeklarasikan font lokal MimbarCastSans");
		assert.ok(styleCssSource.includes("text-size-adjust: 100%") && styleCssSource.includes("--stage-font-size"), "style.css harus menonaktifkan Android font boosting & memakai --stage-font-size");
		assert.ok(styleCssSource.includes("scrollbar-width: none"), "style.css harus menyembunyikan scrollbar di stage ayat proyektor & mirror");
		assert.ok(combinedRemoteModules.includes("remoteState.pendingServerHighlight = null"), "alkitab.js harus mengonsumsi/menghapus pendingServerHighlight setelah diterapkan");
		assert.ok(remoteRes.data.includes("wb-mobile-dock") && remoteRes.data.includes("btn-mobile-bible-picker"), "remote.html harus punya bottom dock Whiteboard & pemilih Alkitab mobile");
		console.log("  ✅ Seluruh kontrak statis Fase 2-4 + Materi + Mobile HP + Virtual Stage Font, ES Modules (9 file), & isolasi Display terverifikasi");

		// --------------------------------------------------
		// 15. Ringkasan Akhir
		// --------------------------------------------------
		console.log("\n[15/15] Membersihkan file uji...");
		console.log("\n==================================================");
		console.log("🎉 SEMUA PENGUJIAN END-TO-END MIMBARCAST V2 + MATERI BERHASIL 100%!");
		console.log("==================================================\n");
	} finally {
		socketsToClose.forEach((s) => {
			try {
				s.disconnect();
			} catch (_) {}
		});
		if (server1 && server1.proc) await stopServer(server1.proc);
		if (server2 && server2.proc) await stopServer(server2.proc);
		if (server3 && server3.proc) await stopServer(server3.proc);
		if (server4 && server4.proc) await stopServer(server4.proc);

		if (fs.existsSync(SESSION_PATH)) fs.unlinkSync(SESSION_PATH);
		if (fs.existsSync(SESSION_TMP_PATH)) fs.unlinkSync(SESSION_TMP_PATH);
		if (hadSessionFile && sessionBackup !== null) {
			fs.writeFileSync(SESSION_PATH, sessionBackup, "utf-8");
		}
		if (fs.existsSync(UPLOADS_DIR)) {
			for (const entryName of fs.readdirSync(UPLOADS_DIR)) {
				if (!existingUploads.has(entryName)) {
					fs.rmSync(path.join(UPLOADS_DIR, entryName), { recursive: true, force: true });
				}
			}
		}
	}
}

runTests()
	.then(() => process.exit(0))
	.catch((err) => {
		console.error("\n❌ PENGUJIAN GAGAL:", err);
		process.exit(1);
	});
