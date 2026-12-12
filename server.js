const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const fs = require("fs");
const path = require("path");
const os = require("os");
const { exec } = require("child_process");
const multer = require("multer");
const materials = require("./lib/materials");

const IS_PKG = Boolean(process.pkg);
const ASSET_ROOT = __dirname;
const RUNTIME_DATA_ROOT = IS_PKG ? path.dirname(process.execPath) : __dirname;
const RUNTIME_DATA_DIR = path.join(RUNTIME_DATA_ROOT, "data");

fs.mkdirSync(RUNTIME_DATA_DIR, { recursive: true });
materials.ensureUploadsDir();

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(
	express.static(path.join(ASSET_ROOT, "public"), {
		setHeaders(res, filePath) {
			const normalizedPath = filePath.replace(/\\/g, "/").toLowerCase();
			const isFont = normalizedPath.endsWith(".woff2") || normalizedPath.includes("/fonts/");
			const isPdfJsVendor = normalizedPath.includes("/vendor/pdfjs/");
			if (isFont || isPdfJsVendor) {
				res.setHeader("Cache-Control", "public, max-age=604800");
				return;
			}
			if (
				normalizedPath.endsWith(".html") ||
				normalizedPath.endsWith(".css") ||
				normalizedPath.endsWith(".js")
			) {
				res.setHeader("Cache-Control", "no-store");
			}
		},
	})
);

// ==========================================
// 1. DATABASE ALKITAB (IN-MEMORY + SAFE ERROR)
// ==========================================
const alkitabPath = path.join(ASSET_ROOT, "data", "alkitab-tb.json");
let alkitabData = {};
let alkitabBooksMeta = { versi: "Terjemahan Baru (TB)", perjanjian_lama: [], perjanjian_baru: [] };
let alkitabLoaded = false;
let alkitabLoadError = null;

function buildBooksMeta(db) {
	const mapBook = (k) => ({
		nama: k.nama,
		singkatan: k.singkatan,
		totalPasal: Array.isArray(k.pasal) ? k.pasal.length : 0,
		pasalNumbers: Array.isArray(k.pasal) ? k.pasal.map((p) => p.nomor) : [],
	});
	return {
		versi: db.versi || "Terjemahan Baru (TB)",
		perjanjian_lama: db.perjanjian_lama.map(mapBook),
		perjanjian_baru: db.perjanjian_baru.map(mapBook),
	};
}

function findChapterInMemory(kitabQuery, pasalNum, testament) {
	if (!alkitabLoaded || !kitabQuery || !Number.isInteger(pasalNum)) return null;
	const needle = String(kitabQuery).trim().toLowerCase();
	if (!needle) return null;

	const pools = [];
	const t = testament ? String(testament).trim().toLowerCase() : "";
	if (t === "pl") {
		pools.push({ list: alkitabData.perjanjian_lama, isPL: true });
	} else if (t === "pb") {
		pools.push({ list: alkitabData.perjanjian_baru, isPL: false });
	} else {
		pools.push({ list: alkitabData.perjanjian_lama, isPL: true });
		pools.push({ list: alkitabData.perjanjian_baru, isPL: false });
	}

	for (const pool of pools) {
		for (const book of pool.list) {
			const matchName = book.nama && book.nama.toLowerCase() === needle;
			const matchAbbr = book.singkatan && book.singkatan.toLowerCase() === needle;
			if (!matchName && !matchAbbr) continue;

			const chapter = book.pasal.find((p) => p.nomor === pasalNum);
			if (!chapter) return null;

			return {
				kitab: book.nama,
				singkatan: book.singkatan,
				isPL: pool.isPL,
				pasal: chapter.nomor,
				ayat: chapter.ayat,
			};
		}
	}
	return null;
}

const BOOK_ALIAS_MAP = new Map();

function normalizeBookKey(str) {
	return String(str || "")
		.toLowerCase()
		.replace(/\./g, "")
		.replace(/-/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

function registerBookAlias(alias, bookInfo) {
	const norm = normalizeBookKey(alias);
	if (!norm) return;
	BOOK_ALIAS_MAP.set(norm, bookInfo);
	const compact = norm.replace(/\s+/g, "");
	if (compact) BOOK_ALIAS_MAP.set(compact, bookInfo);
}

const EXTRA_BOOK_ALIASES = {
	kejadian: ["kej", "kj", "kejadian"],
	keluaran: ["kel", "kl", "keluaran"],
	imamat: ["im", "ima", "imamat"],
	bilangan: ["bil", "bl", "bilangan"],
	ulangan: ["ul", "ula", "ulangan"],
	yosua: ["yos", "ys", "yosua"],
	"hakim-hakim": ["hak", "hakim", "hakim hakim"],
	rut: ["rut"],
	"1 samuel": ["1sa", "1sam", "1 sam", "1 samuel"],
	"2 samuel": ["2sa", "2sam", "2 sam", "2 samuel"],
	"1 raja-raja": ["1ra", "1raj", "1 raj", "1 raja", "1 rajaraja", "1 raja raja"],
	"2 raja-raja": ["2ra", "2raj", "2 raj", "2 raja", "2 rajaraja", "2 raja raja"],
	"1 tawarikh": ["1ta", "1taw", "1 taw", "1 tawarikh"],
	"2 tawarikh": ["2ta", "2taw", "2 taw", "2 tawarikh"],
	ezra: ["ezr", "ezra"],
	nehemia: ["neh", "nehemia"],
	ester: ["est", "ester"],
	ayub: ["ayb", "ayub"],
	mazmur: ["mzm", "maz", "mz", "mazmur"],
	amsal: ["ams", "amsal"],
	pengkhotbah: ["pkh", "pengk", "pengkhotbah"],
	"kidung agung": ["kid", "kidung", "kidung agung"],
	yesaya: ["yes", "yesaya"],
	yeremia: ["yer", "yeremia"],
	ratapan: ["rat", "ratapan"],
	yehezkiel: ["yeh", "yehezkiel"],
	daniel: ["dan", "daniel"],
	hosea: ["hos", "hosea"],
	yoel: ["yoe", "yoel"],
	amos: ["amo", "amos"],
	obaja: ["oba", "obaja"],
	yunus: ["yun", "yunus"],
	mikha: ["mik", "mikha"],
	nahum: ["nah", "nahum"],
	habakuk: ["hab", "habakuk"],
	zefanya: ["zef", "zefanya"],
	hagai: ["hag", "hagai"],
	zakharia: ["zak", "zakharia"],
	maleakhi: ["mal", "maleakhi"],
	matius: ["mat", "mt", "matius"],
	markus: ["mrk", "mar", "mark", "mk", "markus"],
	lukas: ["luk", "lk", "lukas"],
	yohanes: ["yoh", "yh", "yohanes"],
	"kisah para rasul": ["kis", "kisah", "kpr", "kisah para rasul"],
	roma: ["rom", "rm", "roma"],
	"1 korintus": ["1ko", "1kor", "1 kor", "1 korintus"],
	"2 korintus": ["2ko", "2kor", "2 kor", "2 korintus"],
	galatia: ["gal", "galatia"],
	efesus: ["ef", "efe", "efesus"],
	filipi: ["flp", "fil", "filipi"],
	kolose: ["kol", "kolose"],
	"1 tesalonika": ["1te", "1tes", "1 tes", "1 tesalonika"],
	"2 tesalonika": ["2te", "2tes", "2 tes", "2 tesalonika"],
	"1 timotius": ["1ti", "1tim", "1 tim", "1 timotius"],
	"2 timotius": ["2ti", "2tim", "2 tim", "2 timotius"],
	titus: ["tit", "titus"],
	filemon: ["flm", "film", "filemon"],
	ibrani: ["ibr", "ibrani"],
	yakobus: ["yak", "yakobus"],
	"1 petrus": ["1pt", "1pet", "1ptr", "1 pet", "1 petrus"],
	"2 petrus": ["2pt", "2pet", "2ptr", "2 pet", "2 petrus"],
	"1 yohanes": ["1yo", "1yoh", "1 yoh", "1 yohanes"],
	"2 yohanes": ["2yo", "2yoh", "2 yoh", "2 yohanes"],
	"3 yohanes": ["3yo", "3yoh", "3 yoh", "3 yohanes"],
	yudas: ["yud", "yudas"],
	wahyu: ["why", "wah", "wahyu"],
};

function rebuildBookAliasMap(meta) {
	BOOK_ALIAS_MAP.clear();
	const registerPool = (books, isPL) => {
		for (const book of books) {
			const info = { nama: book.nama, singkatan: book.singkatan, isPL };
			registerBookAlias(book.nama, info);
			registerBookAlias(book.singkatan, info);
			const key = String(book.nama || "").toLowerCase();
			const extras = EXTRA_BOOK_ALIASES[key];
			if (extras) {
				for (const alias of extras) {
					registerBookAlias(alias, info);
				}
			}
		}
	};
	registerPool(meta.perjanjian_lama || [], true);
	registerPool(meta.perjanjian_baru || [], false);
}

function parseBibleReference(rawRef) {
	const trimmed = String(rawRef || "").trim();
	if (!trimmed || trimmed.length > 80) return null;

	// Pattern 1: ada spasi jelas antara kitab & pasal (mis. "Yoh 3:16", "1 Kor 13:4-7", "1Kor 13:4", "Kej 1")
	// Pattern 2: tanpa spasi sebelum pasal (mis. "Yoh3:16")
	let match = trimmed.match(/^(.+?)\s+(\d+)(?:\s*[:.]\s*(\d+)(?:\s*[-–]\s*(\d+))?)?$/);
	if (!match) {
		match = trimmed.match(/^([1-3]?\s*[a-zA-Z.-]+?)\s*(\d+)(?:\s*[:.]\s*(\d+)(?:\s*[-–]\s*(\d+))?)?$/);
	}
	if (!match) return null;

	const rawBook = match[1];
	const pasal = Number(match[2]);
	const ayatStart = match[3] !== undefined ? Number(match[3]) : null;
	const ayatEndRaw = match[4] !== undefined ? Number(match[4]) : null;

	if (!Number.isInteger(pasal) || pasal < 1) return null;
	if (ayatStart !== null && (!Number.isInteger(ayatStart) || ayatStart < 1)) return null;
	if (ayatEndRaw !== null && (!Number.isInteger(ayatEndRaw) || ayatEndRaw < 1)) return null;

	const normBook = normalizeBookKey(rawBook);
	const bookInfo = BOOK_ALIAS_MAP.get(normBook) || BOOK_ALIAS_MAP.get(normBook.replace(/\s+/g, ""));
	if (!bookInfo) return null;

	let targetVerse = ayatStart;
	let targetVerseEnd = ayatEndRaw;
	if (targetVerse !== null && targetVerseEnd !== null && targetVerseEnd < targetVerse) {
		targetVerseEnd = targetVerse;
	}

	return {
		bookInfo,
		pasal,
		targetVerse,
		targetVerseEnd,
	};
}

try {
	const rawData = fs.readFileSync(alkitabPath, "utf-8");
	const parsed = JSON.parse(rawData);
	if (!parsed || !Array.isArray(parsed.perjanjian_lama) || !Array.isArray(parsed.perjanjian_baru)) {
		throw new Error("Format JSON Alkitab tidak valid (perjanjian_lama/perjanjian_baru tidak ditemukan).");
	}
	alkitabData = parsed;
	alkitabLoaded = true;
	alkitabBooksMeta = buildBooksMeta(parsed);
	rebuildBookAliasMap(alkitabBooksMeta);
	console.log("📖 Database Alkitab berhasil dimuat ke memori.");
} catch (error) {
	alkitabLoadError = error.message;
	console.error("❌ Gagal memuat database Alkitab:", error.message);
	console.error("   Pastikan file data/alkitab-tb.json ada dan berformat JSON valid.");
}

function sendBibleUnavailable(res) {
	return res.status(500).json({
		error: "Database Alkitab gagal dimuat di server.",
		detail: alkitabLoadError || "Pastikan file data/alkitab-tb.json ada dan berformat valid.",
	});
}

app.get("/api/alkitab", (req, res) => {
	if (!alkitabLoaded) return sendBibleUnavailable(res);
	res.json(alkitabData);
});

app.get("/api/alkitab/books", (req, res) => {
	if (!alkitabLoaded) return sendBibleUnavailable(res);
	res.json(alkitabBooksMeta);
});

app.get("/api/alkitab/chapter", (req, res) => {
	if (!alkitabLoaded) return sendBibleUnavailable(res);
	const kitabQuery = req.query.kitab;
	const pasalNum = Number(req.query.pasal);
	const testament = req.query.testament;

	if (!kitabQuery || !Number.isInteger(pasalNum) || pasalNum < 1) {
		return res.status(404).json({ error: "Kitab atau pasal tidak ditemukan." });
	}

	const found = findChapterInMemory(kitabQuery, pasalNum, testament);
	if (!found) {
		return res.status(404).json({ error: "Kitab atau pasal tidak ditemukan." });
	}
	res.json(found);
});

app.get("/api/alkitab/search", (req, res) => {
	if (!alkitabLoaded) return sendBibleUnavailable(res);
	const query = String(req.query.q || "").trim();
	const rawLimit = Number(req.query.limit);
	const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 200) : 100;

	if (!query) {
		return res.json({ query: "", totalMatches: 0, results: [] });
	}

	const needle = query.toLowerCase();
	const results = [];
	let totalMatches = 0;

	const scanPool = (list, isPL) => {
		for (const book of list) {
			for (const chapter of book.pasal) {
				for (const verse of chapter.ayat) {
					if (verse.firman && verse.firman.toLowerCase().includes(needle)) {
						totalMatches++;
						if (results.length < limit) {
							results.push({
								kitab: book.nama,
								isPL,
								pasal: chapter.nomor,
								ayat: verse.nomor,
								firman: verse.firman,
							});
						}
					}
				}
			}
		}
	};

	scanPool(alkitabData.perjanjian_lama, true);
	scanPool(alkitabData.perjanjian_baru, false);

	res.json({ query, totalMatches, results });
});

app.get("/api/alkitab/jump", (req, res) => {
	if (!alkitabLoaded) return sendBibleUnavailable(res);
	const rawRef = String(req.query.ref || "").trim();
	if (!rawRef) {
		return res.status(400).json({ error: "Parameter referensi (ref) wajib diisi." });
	}

	const parsed = parseBibleReference(rawRef);
	if (!parsed) {
		return res.status(404).json({ error: "Format referensi Alkitab tidak dikenali.", ref: rawRef });
	}

	const chapter = findChapterInMemory(
		parsed.bookInfo.nama,
		parsed.pasal,
		parsed.bookInfo.isPL ? "pl" : "pb"
	);
	if (!chapter) {
		return res.status(404).json({
			error: `Pasal ${parsed.pasal} di kitab ${parsed.bookInfo.nama} tidak ditemukan.`,
			ref: rawRef,
		});
	}

	let targetVerse = parsed.targetVerse;
	let targetVerseEnd = parsed.targetVerseEnd;

	if (targetVerse !== null) {
		const verseExists = chapter.ayat.some((v) => v.nomor === targetVerse);
		if (!verseExists) {
			return res.status(404).json({
				error: `Ayat ${targetVerse} tidak ditemukan di ${chapter.kitab} ${chapter.pasal}.`,
				ref: rawRef,
			});
		}
		if (targetVerseEnd !== null) {
			const maxVerse = chapter.ayat.length > 0 ? chapter.ayat[chapter.ayat.length - 1].nomor : targetVerse;
			targetVerseEnd = Math.min(targetVerseEnd, maxVerse);
		}
	}

	res.json({
		...chapter,
		targetVerse,
		targetVerseEnd,
	});
});

// ==========================================
// 1B. API MATERI KHOTBAH (UPLOAD LOKAL, PARSER LAZY, HTTP STREAM)
// ==========================================
const materialStorage = multer.diskStorage({
	destination: (req, file, cb) => {
		materials.ensureUploadsDir();
		cb(null, materials.UPLOADS_DIR);
	},
	filename: (req, file, cb) => {
		cb(null, materials.getUniqueUploadFilename(file.originalname));
	},
});

const uploadMaterial = multer({
	storage: materialStorage,
	limits: { fileSize: materials.MAX_FILE_SIZE_BYTES },
	fileFilter: (req, file, cb) => {
		if (!materials.isAllowedExtension(file.originalname)) {
			const err = new Error(
				"Format file tidak didukung. Gunakan PDF, Gambar (PNG/JPG/WEBP/GIF), Word (.docx), Excel (.xlsx/.xls/.csv), atau PowerPoint (.pptx)."
			);
			err.code = "INVALID_EXTENSION";
			return cb(err);
		}
		cb(null, true);
	},
}).single("file");

app.get("/api/materials", (req, res) => {
	res.json({ materials: materials.listMaterials() });
});

app.post("/api/materials/upload", (req, res) => {
	uploadMaterial(req, res, (err) => {
		if (err) {
			if (err.code === "LIMIT_FILE_SIZE") {
				return res.status(413).json({
					error: "Ukuran file melebihi batas maksimal 50 MB.",
				});
			}
			return res.status(400).json({
				error: err.message || "Gagal mengupload file materi.",
			});
		}
		if (!req.file) {
			return res.status(400).json({ error: "Tidak ada file yang dikirim." });
		}
		const id = materials.encodeMaterialId(req.file.filename);
		const material = materials.resolveMaterialById(id) || {
			id,
			name: req.file.filename,
			size: req.file.size,
		};
		io.emit("materials-updated", materials.listMaterials());
		res.status(201).json({
			material: {
				id: material.id,
				name: material.name,
				ext: material.ext,
				kind: material.kind,
				size: material.size,
				mtimeMs: material.mtimeMs || Date.now(),
			},
		});
	});
});

app.get("/api/materials/:id/raw", (req, res) => {
	const mat = materials.resolveMaterialById(req.params.id);
	if (!mat) return res.status(404).json({ error: "File materi tidak ditemukan." });
	res.setHeader("Content-Type", mat.mime);
	res.setHeader("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(mat.name)}`);
	res.sendFile(mat.filePath);
});

app.get("/api/materials/:id/converted.pdf", async (req, res) => {
	try {
		const pdfPath = await materials.getConvertedPdfPath(req.params.id);
		if (!pdfPath) return res.status(404).json({ error: "PDF hasil konversi tidak tersedia." });
		res.setHeader("Content-Type", "application/pdf");
		res.setHeader("Content-Disposition", "inline");
		res.sendFile(pdfPath);
	} catch (error) {
		res.status(500).json({ error: error.message || "Gagal membaca PDF hasil konversi." });
	}
});

app.get("/api/materials/:id/content", async (req, res) => {
	try {
		const content = await materials.getMaterialContent(req.params.id);
		if (!content) return res.status(404).json({ error: "File materi tidak ditemukan." });
		res.json(content);
	} catch (error) {
		console.error("❌ Gagal mem-parse file materi:", error.message);
		res.status(500).json({
			error: "Gagal membaca isi file materi.",
			detail: error.message,
		});
	}
});

app.get("/api/materials/:id/asset/:assetName", async (req, res) => {
	try {
		const asset = await materials.getMaterialAsset(req.params.id, req.params.assetName);
		if (!asset) return res.status(404).json({ error: "Aset gambar materi tidak ditemukan." });
		res.setHeader("Content-Type", asset.contentType || "image/png");
		res.send(asset.buffer);
	} catch (error) {
		res.status(500).json({ error: error.message || "Gagal memuat aset materi." });
	}
});

app.delete("/api/materials/:id", (req, res) => {
	try {
		const removed = materials.deleteMaterial(req.params.id);
		if (!removed) return res.status(404).json({ error: "File materi tidak ditemukan." });

		if (
			sessionState.currentScreenState.mode === "material" &&
			sessionState.materialState &&
			sessionState.materialState.materialId === removed.id
		) {
			sessionState.currentScreenState = { mode: "idle", data: null };
			sessionState.materialState = createDefaultMaterialState();
			io.emit("sync-state", sessionState.currentScreenState);
			io.emit("material-state-sync", sessionState.materialState);
			scheduleSaveSessionState();
		}

		io.emit("material-deleted", { id: removed.id, name: removed.name });
		io.emit("materials-updated", materials.listMaterials());
		res.json({ ok: true, id: removed.id, name: removed.name });
	} catch (error) {
		res.status(500).json({ error: error.message || "Gagal menghapus file materi." });
	}
});

// ==========================================
// 2. PERSISTENSI STATE SESI IBADAH (ATOMIC WRITE)
// ==========================================
const sessionStatePath = path.join(RUNTIME_DATA_DIR, "session-state.json");
const sessionStateTmpPath = path.join(RUNTIME_DATA_DIR, "session-state.json.tmp");
const SAVE_DEBOUNCE_MS = 500;
let saveTimer = null;

function clampProjectorFontSize(size) {
	const num = Math.round(Number(size));
	if (!Number.isFinite(num)) return 44;
	return Math.max(28, Math.min(76, num));
}

function sanitizeDisplayMetrics(raw) {
	if (!raw || typeof raw !== "object") return { width: 1280, height: 720 };
	const h = Math.round(Number(raw.height) || 720);
	return {
		width: 1280,
		height: Math.max(540, Math.min(1200, Number.isFinite(h) ? h : 720)),
	};
}

function sanitizeStroke(raw) {
	if (!raw || typeof raw !== "object" || !Array.isArray(raw.points) || raw.points.length === 0) return null;
	const points = [];
	for (const pt of raw.points) {
		if (!pt || typeof pt !== "object") continue;
		const x = Number(pt.x);
		const y = Number(pt.y);
		if (Number.isFinite(x) && Number.isFinite(y)) {
			points.push({ x, y });
		}
	}
	if (points.length === 0) return null;
	const widthNum = Number(raw.width);
	return {
		id: typeof raw.id === "string" && raw.id ? raw.id : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
		tool: raw.tool === "stabilo" ? "stabilo" : "pen",
		color: typeof raw.color === "string" && raw.color ? raw.color : "#f1c40f",
		width: Number.isFinite(widthNum) ? Math.max(1, Math.min(80, widthNum)) : 4,
		points,
	};
}

function createDefaultNote() {
	return {
		id: "default",
		title: "Catatan Khotbah 1",
		content: "",
		updatedAt: Date.now(),
	};
}

function sanitizeSermonNotes(raw) {
	if (!raw || typeof raw !== "object") {
		const initial = createDefaultNote();
		return { notes: [initial], activeNoteId: initial.id };
	}
	const notes = [];
	const seenIds = new Set();
	if (Array.isArray(raw.notes)) {
		for (const item of raw.notes) {
			if (!item || typeof item !== "object") continue;
			const id =
				typeof item.id === "string" && item.id.trim()
					? item.id.trim().slice(0, 64)
					: `note-${notes.length + 1}`;
			if (seenIds.has(id)) continue;
			seenIds.add(id);
			const title =
				typeof item.title === "string" && item.title.trim()
					? item.title.trim().slice(0, 120)
					: `Catatan Khotbah ${notes.length + 1}`;
			const content = typeof item.content === "string" ? item.content.slice(0, 100000) : "";
			const updatedAt = Number.isFinite(Number(item.updatedAt)) ? Number(item.updatedAt) : Date.now();
			notes.push({ id, title, content, updatedAt });
			if (notes.length >= 50) break;
		}
	}
	if (notes.length === 0) {
		const initial = createDefaultNote();
		return { notes: [initial], activeNoteId: initial.id };
	}
	const activeNoteId =
		typeof raw.activeNoteId === "string" && seenIds.has(raw.activeNoteId)
			? raw.activeNoteId
			: notes[0].id;
	return { notes, activeNoteId };
}

function sanitizeBookmarks(rawList) {
	if (!Array.isArray(rawList)) return [];
	const cleaned = [];
	for (const item of rawList) {
		if (!item || typeof item !== "object") continue;

		const rawTitle = typeof item.title === "string" ? item.title.trim() : "";
		const titleMatch = rawTitle.match(/^(.*?)\s+(\d+)(?::(\d+))?(?:-\d+)?$/);
		const titleKitab = titleMatch ? titleMatch[1].trim() : "";
		const titlePasal = titleMatch ? Number(titleMatch[2]) : null;
		const titleAyat = titleMatch && titleMatch[3] ? Number(titleMatch[3]) : null;

		const rawKitab = typeof item.kitab === "string" ? item.kitab.trim() : "";
		const kitab = rawKitab || titleKitab;

		const rawPasal =
			item.pasal !== null && item.pasal !== undefined && String(item.pasal).trim() !== ""
				? Number(item.pasal)
				: null;
		const pasalNum = Number.isInteger(rawPasal) && rawPasal >= 1 ? rawPasal : titlePasal;
		if (!kitab || !Number.isInteger(pasalNum) || pasalNum < 1) continue;

		let ayat = null;
		if (item.ayat !== null && item.ayat !== undefined && String(item.ayat).trim() !== "") {
			const parsedAyat = Number(item.ayat);
			if (Number.isInteger(parsedAyat) && parsedAyat >= 1) {
				ayat = parsedAyat;
			}
		}
		if (ayat === null && Number.isInteger(titleAyat) && titleAyat >= 1) {
			ayat = titleAyat;
		}

		const fallbackTitle = `${kitab} ${pasalNum}${ayat !== null ? `:${ayat}` : ""}`;
		const title = rawTitle || fallbackTitle;
		const preview = typeof item.preview === "string" ? item.preview : "";

		let isPL = Boolean(item.isPL);
		if (typeof item.isPL !== "boolean" && alkitabLoaded && Array.isArray(alkitabData.perjanjian_lama)) {
			isPL = alkitabData.perjanjian_lama.some(
				(k) => k && typeof k.nama === "string" && k.nama.toLowerCase() === kitab.toLowerCase()
			);
		}

		cleaned.push({
			title,
			preview,
			kitab,
			pasal: pasalNum,
			ayat,
			isPL,
		});
	}
	return cleaned;
}

function createDefaultMaterialState() {
	return {
		materialId: null,
		page: 1,
		sheetIndex: 0,
		scrollPercent: 0,
		scrollLeftPercent: 0,
		fontScale: 100,
	};
}

function sanitizeMaterialState(raw) {
	const def = createDefaultMaterialState();
	if (!raw || typeof raw !== "object") return def;
	const materialId = typeof raw.materialId === "string" && raw.materialId.trim() ? raw.materialId.trim() : null;
	const rawPage = Math.round(Number(raw.page));
	const rawSheet = Math.round(Number(raw.sheetIndex));
	const rawScroll = Number(raw.scrollPercent);
	const rawScrollLeft = Number(raw.scrollLeftPercent);
	const rawFontScale = Math.round(Number(raw.fontScale));
	return {
		materialId,
		page: Number.isFinite(rawPage) && rawPage >= 1 ? rawPage : 1,
		sheetIndex: Number.isFinite(rawSheet) && rawSheet >= 0 ? rawSheet : 0,
		scrollPercent: Number.isFinite(rawScroll) ? Math.max(0, Math.min(1, rawScroll)) : 0,
		scrollLeftPercent: Number.isFinite(rawScrollLeft) ? Math.max(0, Math.min(1, rawScrollLeft)) : 0,
		fontScale: Number.isFinite(rawFontScale) ? Math.max(60, Math.min(200, rawFontScale)) : 100,
	};
}

function createDefaultSessionState() {
	return {
		currentScreenState: { mode: "idle", data: null },
		isBlackout: false,
		sermonBookmarks: [],
		sermonNotes: sanitizeSermonNotes(null),
		displayMetrics: { width: 1280, height: 720 },
		projectorTheme: "dark",
		materialState: createDefaultMaterialState(),
		alkitabState: {
			highlightVerse: null,
			scrollPercent: 0,
			scrollTop: 0,
			overlayImage: null,
			overlayStrokes: [],
			projectorFontSize: 44,
			focusMode: false,
		},
		whiteboardState: {
			slides: [{ json: null }],
			currentSlideIndex: 0,
			canvasTheme: "blackboard",
			lastCanvasSync: null,
		},
	};
}

function sanitizeSessionState(raw) {
	const def = createDefaultSessionState();
	if (!raw || typeof raw !== "object") return def;

	const screen = raw.currentScreenState;
	const validMode = screen && ["idle", "alkitab", "canvas", "material"].includes(screen.mode);
	let currentScreenState = validMode ? { mode: screen.mode, data: screen.data ?? null } : def.currentScreenState;

	// Fallback kompatibilitas format V1 (versesHtml) -> lengkapi data.verses dari memori bila tersedia
	if (currentScreenState.mode === "alkitab" && currentScreenState.data && !Array.isArray(currentScreenState.data.verses)) {
		const d = currentScreenState.data;
		let kitabName = d.kitab || null;
		let pasalNum = d.pasal ? Number(d.pasal) : null;
		if ((!kitabName || !Number.isInteger(pasalNum)) && typeof d.title === "string") {
			const m = d.title.match(/^(.*)\s+(\d+)$/);
			if (m) {
				kitabName = m[1].trim();
				pasalNum = Number(m[2]);
			}
		}
		const found = findChapterInMemory(kitabName, pasalNum, d.isPL === true ? "pl" : d.isPL === false ? "pb" : undefined);
		if (found) {
			currentScreenState = {
				mode: "alkitab",
				data: {
					title: d.title || `${found.kitab} ${found.pasal}`,
					kitab: found.kitab,
					pasal: found.pasal,
					isPL: found.isPL,
					verses: found.ayat,
				},
			};
		}
	}

	const isBlackout = typeof raw.isBlackout === "boolean" ? raw.isBlackout : def.isBlackout;
	const sermonBookmarks = sanitizeBookmarks(raw.sermonBookmarks);
	const sermonNotes = sanitizeSermonNotes(raw.sermonNotes);

	const rawAlkitab = raw.alkitabState && typeof raw.alkitabState === "object" ? raw.alkitabState : {};
	const scrollNum = Number(rawAlkitab.scrollPercent);
	const scrollTopNum = Number(rawAlkitab.scrollTop);
	const rawStrokes = Array.isArray(rawAlkitab.overlayStrokes) ? rawAlkitab.overlayStrokes : [];
	const overlayStrokes = rawStrokes.map(sanitizeStroke).filter(Boolean).slice(-500);
	const alkitabState = {
		highlightVerse: typeof rawAlkitab.highlightVerse === "number" ? rawAlkitab.highlightVerse : null,
		scrollPercent: Number.isFinite(scrollNum) ? Math.max(0, Math.min(1, scrollNum)) : 0,
		scrollTop: Number.isFinite(scrollTopNum) && scrollTopNum >= 0 ? scrollTopNum : 0,
		overlayImage: typeof rawAlkitab.overlayImage === "string" ? rawAlkitab.overlayImage : null,
		overlayStrokes,
		projectorFontSize: clampProjectorFontSize(rawAlkitab.projectorFontSize),
		focusMode: typeof rawAlkitab.focusMode === "boolean" ? rawAlkitab.focusMode : false,
	};

	const displayMetrics = sanitizeDisplayMetrics(raw.displayMetrics);
	const projectorTheme = raw.projectorTheme === "light" ? "light" : "dark";
	let materialState = sanitizeMaterialState(raw.materialState);

	// Validasi jika sebelumnya sedang menayangkan materi namun filenya sudah tidak ada di disk
	if (currentScreenState.mode === "material") {
		const targetId =
			materialState.materialId ||
			(currentScreenState.data && currentScreenState.data.materialId) ||
			null;
		const resolvedMat = targetId ? materials.resolveMaterialById(targetId) : null;
		if (!resolvedMat) {
			currentScreenState = { mode: "idle", data: null };
			materialState = createDefaultMaterialState();
		} else {
			materialState.materialId = resolvedMat.id;
			currentScreenState = {
				mode: "material",
				data: {
					materialId: resolvedMat.id,
					name: resolvedMat.name,
					kind: resolvedMat.kind,
				},
			};
		}
	}

	const rawWb = raw.whiteboardState && typeof raw.whiteboardState === "object" ? raw.whiteboardState : {};
	const slides =
		Array.isArray(rawWb.slides) && rawWb.slides.length > 0
			? rawWb.slides.map((s) => (s && typeof s === "object" ? { json: s.json ?? null } : { json: null }))
			: def.whiteboardState.slides;
	const rawIdx = Number.isInteger(rawWb.currentSlideIndex) ? rawWb.currentSlideIndex : 0;
	const currentSlideIndex = Math.max(0, Math.min(slides.length - 1, rawIdx));
	const canvasTheme = rawWb.canvasTheme === "whiteboard" ? "whiteboard" : "blackboard";
	const lastCanvasSync = rawWb.lastCanvasSync && typeof rawWb.lastCanvasSync === "object" ? rawWb.lastCanvasSync : null;

	return {
		currentScreenState,
		isBlackout,
		sermonBookmarks,
		sermonNotes,
		displayMetrics,
		projectorTheme,
		materialState,
		alkitabState,
		whiteboardState: {
			slides,
			currentSlideIndex,
			canvasTheme,
			lastCanvasSync,
		},
	};
}

function loadSessionState() {
	if (!fs.existsSync(sessionStatePath)) {
		return createDefaultSessionState();
	}
	try {
		const rawText = fs.readFileSync(sessionStatePath, "utf-8").trim();
		if (!rawText) {
			console.warn("⚠️ File data/session-state.json kosong, menggunakan state default.");
			return createDefaultSessionState();
		}
		const parsed = JSON.parse(rawText);
		const sanitized = sanitizeSessionState(parsed);
		console.log("💾 State sesi ibadah sebelumnya berhasil dipulihkan dari data/session-state.json.");
		return sanitized;
	} catch (error) {
		console.warn("⚠️ Gagal membaca data/session-state.json (korup/tidak valid), fallback ke state default:", error.message);
		return createDefaultSessionState();
	}
}

let sessionState = loadSessionState();
let lastAlkitabTitle =
	sessionState.currentScreenState.mode === "alkitab" && sessionState.currentScreenState.data
		? sessionState.currentScreenState.data.title || null
		: null;

function writeSessionStateNow() {
	try {
		fs.mkdirSync(path.dirname(sessionStatePath), { recursive: true });
		fs.writeFileSync(sessionStateTmpPath, JSON.stringify(sessionState), "utf-8");
		fs.renameSync(sessionStateTmpPath, sessionStatePath);
	} catch (error) {
		console.error("❌ Gagal menyimpan data/session-state.json:", error.message);
	}
}

function scheduleSaveSessionState() {
	if (saveTimer) clearTimeout(saveTimer);
	saveTimer = setTimeout(() => {
		saveTimer = null;
		writeSessionStateNow();
	}, SAVE_DEBOUNCE_MS);
}

function flushSessionStateSync() {
	if (saveTimer) {
		clearTimeout(saveTimer);
		saveTimer = null;
		writeSessionStateNow();
	}
}

// ==========================================
// 3. DETEKSI IP LAN / HOTSPOT CERDAS
// ==========================================
const VIRTUAL_ADAPTER_KEYWORDS = [
	"virtual",
	"vmware",
	"vbox",
	"wsl",
	"hyper-v",
	"vethernet",
	"docker",
	"tailscale",
	"zerotier",
	"hamachi",
	"vpn",
	"loopback",
	"bluetooth",
	"isatap",
	"teredo",
];

function isPrivateIPv4(ip) {
	if (ip.startsWith("192.168.") || ip.startsWith("10.")) return true;
	if (ip.startsWith("172.")) {
		const secondOctet = Number(ip.split(".")[1]);
		return secondOctet >= 16 && secondOctet <= 31;
	}
	return false;
}

function detectNetworkAddresses() {
	const interfaces = os.networkInterfaces();
	const candidates = [];

	for (const devName of Object.keys(interfaces)) {
		const lowerName = devName.toLowerCase();
		const isVirtual = VIRTUAL_ADAPTER_KEYWORDS.some((kw) => lowerName.includes(kw));
		if (isVirtual) continue;

		const ifaceList = interfaces[devName] || [];
		for (const alias of ifaceList) {
			if (!alias || alias.family !== "IPv4" || alias.internal) continue;
			const ip = alias.address;
			if (!ip || ip === "127.0.0.1" || ip.startsWith("169.254.")) continue;

			let priority = 5;
			let category = "LAN Lainnya";

			if (ip.startsWith("192.168.137.") || /local area connection\*/i.test(devName)) {
				priority = 1;
				category = "Hotspot Windows";
			} else if (/(wi-?fi|wlan|wireless)/i.test(devName) && isPrivateIPv4(ip)) {
				priority = 2;
				category = "Wi-Fi";
			} else if (/ethernet/i.test(devName) && isPrivateIPv4(ip)) {
				priority = 3;
				category = "Ethernet";
			} else if (isPrivateIPv4(ip)) {
				priority = 4;
				category = "LAN Privat";
			}

			candidates.push({ devName, ip, priority, category });
		}
	}

	candidates.sort((a, b) => a.priority - b.priority);
	const selectedIp = candidates.length > 0 ? candidates[0].ip : "localhost";

	return { selectedIp, candidates };
}

const PORT = Number(process.env.PORT) || 3000;
const networkInfo = detectNetworkAddresses();
const LOCAL_IP = networkInfo.selectedIp;
const REMOTE_URL = `http://${LOCAL_IP}:${PORT}/remote.html`;

// ==========================================
// 4. SINKRONISASI SOCKET.IO REAL-TIME
// ==========================================
io.on("connection", (socket) => {
	console.log(`🔌 Perangkat terhubung: ${socket.id}`);

	// Full state re-sync untuk Display maupun Remote yang baru terhubung / reconnect
	socket.emit("server-info", REMOTE_URL);
	socket.emit("sync-state", sessionState.currentScreenState);
	socket.emit("blackout-state", sessionState.isBlackout);
	socket.emit("bookmarks-sync", sessionState.sermonBookmarks);
	socket.emit("notes-sync", sessionState.sermonNotes);
	socket.emit("projector-font-sync", sessionState.alkitabState.projectorFontSize);
	socket.emit("alkitab-focus-sync", sessionState.alkitabState.focusMode);
	socket.emit("display-metrics", sessionState.displayMetrics);
	socket.emit("projector-theme-sync", sessionState.projectorTheme);
	socket.emit("material-state-sync", sessionState.materialState);
	socket.emit("materials-updated", materials.listMaterials());
	socket.emit("bible-strokes-sync", sessionState.alkitabState.overlayStrokes);
	socket.emit("slides-sync", {
		slides: sessionState.whiteboardState.slides,
		currentSlideIndex: sessionState.whiteboardState.currentSlideIndex,
		canvasTheme: sessionState.whiteboardState.canvasTheme,
	});

	if (sessionState.whiteboardState.lastCanvasSync) {
		socket.emit("canvas-sync", sessionState.whiteboardState.lastCanvasSync);
	}
	if (sessionState.alkitabState.highlightVerse !== null) {
		socket.emit("alkitab-highlight", sessionState.alkitabState.highlightVerse);
	}
	if (sessionState.alkitabState.scrollTop > 0) {
		socket.emit("alkitab-mirror-scroll", {
			scrollTop: sessionState.alkitabState.scrollTop,
			percent: sessionState.alkitabState.scrollPercent,
		});
	} else if (sessionState.alkitabState.scrollPercent > 0) {
		socket.emit("alkitab-scroll", sessionState.alkitabState.scrollPercent);
	}
	if (sessionState.alkitabState.overlayImage) {
		socket.emit("bible-overlay-sync", { image: sessionState.alkitabState.overlayImage });
	}

	socket.on("change-screen", (newState) => {
		if (!newState || typeof newState !== "object") return;

		const hasTopHighlight = Object.prototype.hasOwnProperty.call(newState, "highlightVerse");
		const hasDataHighlight = Boolean(
			newState.data &&
				typeof newState.data === "object" &&
				Object.prototype.hasOwnProperty.call(newState.data, "highlightVerse")
		);
		const hasExplicitHighlight = hasTopHighlight || hasDataHighlight;
		const rawHighlight = hasTopHighlight
			? newState.highlightVerse
			: hasDataHighlight
				? newState.data.highlightVerse
				: undefined;
		const parsedHighlight =
			rawHighlight !== null && rawHighlight !== undefined && String(rawHighlight).trim() !== ""
				? Number(rawHighlight)
				: null;
		const normalizedHighlight =
			Number.isInteger(parsedHighlight) && parsedHighlight >= 1 ? parsedHighlight : null;

		if (newState.mode === "alkitab") {
			const newTitle = newState.data && newState.data.title ? newState.data.title : null;
			if (newTitle !== lastAlkitabTitle) {
				sessionState.alkitabState = {
					...sessionState.alkitabState,
					highlightVerse: hasExplicitHighlight ? normalizedHighlight : null,
					scrollPercent: 0,
					scrollTop: 0,
					overlayImage: null,
					overlayStrokes: [],
				};
				lastAlkitabTitle = newTitle;
				io.emit("bible-overlay-clear");
				io.emit("bible-strokes-sync", []);
			} else if (hasExplicitHighlight) {
				sessionState.alkitabState = {
					...sessionState.alkitabState,
					highlightVerse: normalizedHighlight,
				};
			}
		}

		if (newState.mode !== "material" && sessionState.materialState.materialId !== null) {
			sessionState.materialState = createDefaultMaterialState();
			io.emit("material-state-sync", sessionState.materialState);
		}

		let cleanData = newState.data !== undefined ? newState.data : null;
		if (hasDataHighlight && cleanData && typeof cleanData === "object") {
			cleanData = { ...cleanData };
			delete cleanData.highlightVerse;
		}
		sessionState.currentScreenState = {
			mode: newState.mode,
			data: cleanData,
		};
		io.emit("sync-state", sessionState.currentScreenState);
		if (newState.mode === "alkitab" && hasExplicitHighlight) {
			io.emit("alkitab-highlight", normalizedHighlight);
		}
		scheduleSaveSessionState();
	});

	// Sinkronisasi Presentasi Materi Khotbah (Hanya metadata ringan, tanpa biner)
	socket.on("material-project", (payload) => {
		if (!payload || typeof payload !== "object" || !payload.materialId) return;
		const mat = materials.resolveMaterialById(payload.materialId);
		if (!mat) return;

		sessionState.materialState = sanitizeMaterialState({
			materialId: mat.id,
			page: payload.page,
			sheetIndex: payload.sheetIndex,
			scrollPercent: payload.scrollPercent,
			scrollLeftPercent: payload.scrollLeftPercent,
			fontScale: payload.fontScale,
		});
		sessionState.currentScreenState = {
			mode: "material",
			data: {
				materialId: mat.id,
				name: mat.name,
				kind: mat.kind,
			},
		};
		io.emit("sync-state", sessionState.currentScreenState);
		io.emit("material-state-sync", sessionState.materialState);
		scheduleSaveSessionState();
	});

	socket.on("material-control", (payload) => {
		// Pengaman Anti-Bocor: hanya izinkan kontrol pada file yang benar-benar sedang tayang
		if (sessionState.currentScreenState.mode !== "material") return;
		if (!payload || typeof payload !== "object") return;
		if (!sessionState.materialState.materialId || payload.materialId !== sessionState.materialState.materialId) {
			return;
		}

		const next = { ...sessionState.materialState };
		if (payload.page !== undefined) next.page = payload.page;
		if (payload.sheetIndex !== undefined) next.sheetIndex = payload.sheetIndex;
		if (payload.scrollPercent !== undefined) next.scrollPercent = payload.scrollPercent;
		if (payload.scrollLeftPercent !== undefined) next.scrollLeftPercent = payload.scrollLeftPercent;
		if (payload.fontScale !== undefined) next.fontScale = payload.fontScale;

		sessionState.materialState = sanitizeMaterialState(next);
		io.emit("material-state-sync", sessionState.materialState);
		scheduleSaveSessionState();
	});

	socket.on("material-stop", () => {
		if (sessionState.currentScreenState.mode !== "material") return;
		sessionState.currentScreenState = { mode: "idle", data: null };
		sessionState.materialState = createDefaultMaterialState();
		io.emit("sync-state", sessionState.currentScreenState);
		io.emit("material-state-sync", sessionState.materialState);
		scheduleSaveSessionState();
	});

	socket.on("material-laser", (pt) => {
		if (sessionState.currentScreenState.mode !== "material") return;
		if (!pt || typeof pt !== "object") return;
		const x = Number(pt.x);
		const y = Number(pt.y);
		if (!Number.isFinite(x) || !Number.isFinite(y)) return;
		socket.broadcast.emit("material-laser", {
			x: Math.max(0, Math.min(1, x)),
			y: Math.max(0, Math.min(1, y)),
		});
	});

	socket.on("material-laser-end", () => {
		socket.broadcast.emit("material-laser-end");
	});

	socket.on("projector-font-update", (size) => {
		const clamped = clampProjectorFontSize(size);
		sessionState.alkitabState.projectorFontSize = clamped;
		io.emit("projector-font-sync", clamped);
		scheduleSaveSessionState();
	});

	socket.on("alkitab-focus-mode", (mode) => {
		sessionState.alkitabState.focusMode = typeof mode === "boolean" ? mode : !sessionState.alkitabState.focusMode;
		io.emit("alkitab-focus-sync", sessionState.alkitabState.focusMode);
		scheduleSaveSessionState();
	});

	socket.on("display-metrics", (metrics) => {
		sessionState.displayMetrics = sanitizeDisplayMetrics(metrics);
		socket.broadcast.emit("display-metrics", sessionState.displayMetrics);
		scheduleSaveSessionState();
	});

	socket.on("projector-theme-update", (theme) => {
		sessionState.projectorTheme = theme === "light" ? "light" : "dark";
		io.emit("projector-theme-sync", sessionState.projectorTheme);
		scheduleSaveSessionState();
	});

	socket.on("blackout-toggle", (state) => {
		sessionState.isBlackout = typeof state === "boolean" ? state : !sessionState.isBlackout;
		io.emit("blackout-state", sessionState.isBlackout);
		scheduleSaveSessionState();
	});

	socket.on("bookmarks-update", (list) => {
		sessionState.sermonBookmarks = sanitizeBookmarks(list);
		io.emit("bookmarks-sync", sessionState.sermonBookmarks);
		scheduleSaveSessionState();
	});

	// Catatan Khotbah pribadi tablet (tidak pernah dikirim ke layer tampilan Display)
	socket.on("notes-update", (payload) => {
		sessionState.sermonNotes = sanitizeSermonNotes(payload);
		io.emit("notes-sync", sessionState.sermonNotes);
		scheduleSaveSessionState();
	});

	socket.on("slides-update", (payload) => {
		if (!payload || typeof payload !== "object") return;
		const wb = sessionState.whiteboardState;
		if (Array.isArray(payload.slides) && payload.slides.length > 0) {
			wb.slides = payload.slides.map((s) => (s && typeof s === "object" ? { json: s.json ?? null } : { json: null }));
		}
		if (Number.isInteger(payload.currentSlideIndex)) {
			wb.currentSlideIndex = Math.max(0, Math.min(wb.slides.length - 1, payload.currentSlideIndex));
		}
		if (payload.canvasTheme === "whiteboard" || payload.canvasTheme === "blackboard") {
			wb.canvasTheme = payload.canvasTheme;
		}
		socket.broadcast.emit("slides-sync", {
			slides: wb.slides,
			currentSlideIndex: wb.currentSlideIndex,
			canvasTheme: wb.canvasTheme,
		});
		scheduleSaveSessionState();
	});

	socket.on("canvas-sync", (canvasData) => {
		if (canvasData && typeof canvasData === "object") {
			sessionState.whiteboardState.lastCanvasSync = canvasData;
			if (canvasData.bgTheme === "whiteboard" || canvasData.bgTheme === "blackboard") {
				sessionState.whiteboardState.canvasTheme = canvasData.bgTheme;
			}
			const idx = sessionState.whiteboardState.currentSlideIndex;
			if (sessionState.whiteboardState.slides[idx] && canvasData.json !== undefined) {
				sessionState.whiteboardState.slides[idx].json = canvasData.json;
			}
			scheduleSaveSessionState();
		}
		socket.broadcast.emit("canvas-sync", canvasData);
	});

	socket.on("canvas-clear", () => {
		const wb = sessionState.whiteboardState;
		if (wb.slides[wb.currentSlideIndex]) {
			wb.slides[wb.currentSlideIndex].json = null;
		}
		const prev = wb.lastCanvasSync;
		wb.lastCanvasSync = {
			json: { objects: [] },
			width: prev && prev.width ? prev.width : 800,
			height: prev && prev.height ? prev.height : 600,
			zoom: 1,
			vpt: [1, 0, 0, 1, 0, 0],
			bgTheme: wb.canvasTheme,
		};
		socket.broadcast.emit("canvas-clear");
		scheduleSaveSessionState();
	});

	socket.on("live-draw", (data) => socket.broadcast.emit("live-draw", data));
	socket.on("live-draw-end", () => socket.broadcast.emit("live-draw-end"));
	socket.on("laser-point", (data) => socket.broadcast.emit("laser-point", data));
	socket.on("laser-end", () => socket.broadcast.emit("laser-end"));

	socket.on("bible-overlay-sync", (data) => {
		sessionState.alkitabState.overlayImage = data && typeof data.image === "string" ? data.image : null;
		socket.broadcast.emit("bible-overlay-sync", data);
		scheduleSaveSessionState();
	});

	socket.on("bible-overlay-clear", () => {
		sessionState.alkitabState.overlayImage = null;
		sessionState.alkitabState.overlayStrokes = [];
		socket.broadcast.emit("bible-overlay-clear");
		io.emit("bible-strokes-sync", []);
		scheduleSaveSessionState();
	});

	socket.on("bible-stroke-live", (data) => {
		socket.broadcast.emit("bible-stroke-live", data);
	});

	socket.on("bible-stroke-add", (rawStroke) => {
		const stroke = sanitizeStroke(rawStroke);
		if (!stroke) return;
		const list = sessionState.alkitabState.overlayStrokes;
		if (!list.some((s) => s.id === stroke.id)) {
			list.push(stroke);
			if (list.length > 500) list.shift();
		}
		socket.broadcast.emit("bible-stroke-add", stroke);
		scheduleSaveSessionState();
	});

	socket.on("bible-stroke-undo", () => {
		const list = sessionState.alkitabState.overlayStrokes;
		if (list.length > 0) {
			list.pop();
			scheduleSaveSessionState();
		}
		io.emit("bible-strokes-sync", list);
	});

	socket.on("alkitab-mirror-scroll", (payload) => {
		if (!payload || typeof payload !== "object") return;
		const st = Number(payload.scrollTop);
		const pct = Number(payload.percent);
		if (Number.isFinite(st) && st >= 0) {
			sessionState.alkitabState.scrollTop = st;
		}
		if (Number.isFinite(pct)) {
			sessionState.alkitabState.scrollPercent = Math.max(0, Math.min(1, pct));
		}
		socket.broadcast.emit("alkitab-mirror-scroll", {
			scrollTop: sessionState.alkitabState.scrollTop,
			percent: sessionState.alkitabState.scrollPercent,
		});
		scheduleSaveSessionState();
	});

	socket.on("alkitab-scroll", (percent) => {
		const num = Number(percent);
		if (Number.isFinite(num)) {
			sessionState.alkitabState.scrollPercent = Math.max(0, Math.min(1, num));
			sessionState.alkitabState.scrollTop = 0;
			scheduleSaveSessionState();
		}
		socket.broadcast.emit("alkitab-scroll", percent);
	});

	socket.on("alkitab-highlight", (verseNum) => {
		sessionState.alkitabState.highlightVerse = typeof verseNum === "number" ? verseNum : null;
		socket.broadcast.emit("alkitab-highlight", verseNum);
		scheduleSaveSessionState();
	});

	socket.on("disconnect", () => console.log(`🔌 Perangkat terputus: ${socket.id}`));
});

// ==========================================
// 5. STARTUP & ERROR HANDLING SERVER
// ==========================================
let isExiting = false;
function exitWithPause(code = 1) {
	if (isExiting) return;
	isExiting = true;
	if (!IS_PKG || process.env.NO_AUTO_OPEN === "1" || !process.stdin || !process.stdin.isTTY) {
		process.exit(code);
		return;
	}
	console.error("Tekan Enter untuk menutup jendela (atau otomatis tertutup dalam 15 detik)...");
	try {
		process.stdin.resume();
		process.stdin.once("data", () => process.exit(code));
	} catch (_) {}
	setTimeout(() => process.exit(code), 15000).unref();
}

if (IS_PKG) {
	process.on("uncaughtException", (err) => {
		console.error(`\n❌ Terjadi kesalahan fatal pada MimbarCast: ${err.message}\n`);
		exitWithPause(1);
	});
}

server.on("error", (err) => {
	if (err.code === "EADDRINUSE") {
		console.error(`\n❌ Port ${PORT} sedang digunakan oleh aplikasi atau instance MimbarCast lain.`);
		console.error("   Tutup jendela MimbarCast sebelumnya atau jalankan dengan port lain (misal: PORT=3001).\n");
	} else {
		console.error(`\n❌ Gagal menjalankan server MimbarCast: ${err.message}\n`);
	}
	exitWithPause(1);
});

const materialsWatcher = materials.startMaterialsWatcher((list) => {
	io.emit("materials-updated", list);
});

function handleShutdown(signal) {
	console.log(`\n🛑 Menerima sinyal ${signal}, menyimpan state sesi ibadah...`);
	materialsWatcher.close();
	flushSessionStateSync();
	server.close(() => {
		process.exit(0);
	});
	setTimeout(() => process.exit(0), 500).unref();
}

process.on("SIGINT", () => handleShutdown("SIGINT"));
process.on("SIGTERM", () => handleShutdown("SIGTERM"));

server.listen(PORT, () => {
	if (IS_PKG && !fs.existsSync(sessionStatePath)) {
		writeSessionStateNow();
	}

	console.log("\n======================================");
	console.log("🚀 MimbarCast Server Berjalan!");
	console.log("======================================");
	console.log(`💻 Buka di Laptop (Proyektor) : http://localhost:${PORT}`);
	console.log(`📱 Buka di Tablet (Remote)    : ${REMOTE_URL}`);
	if (IS_PKG) {
		console.log(`📂 Folder Data Lokal         : ${RUNTIME_DATA_DIR}`);
	}
	console.log("--------------------------------------");
	if (networkInfo.candidates.length > 0) {
		console.log("🌐 Kandidat IP LAN / Hotspot terdeteksi:");
		networkInfo.candidates.forEach((c) => {
			const marker = c.ip === LOCAL_IP ? " [DIPILIH UNTUK QR]" : "";
			console.log(`   • ${c.ip} (${c.category} - ${c.devName})${marker}`);
		});
	} else {
		console.log("⚠️ Tidak ada adapter LAN/Wi-Fi aktif terdeteksi, fallback ke localhost.");
	}
	console.log("======================================\n");

	if (IS_PKG && process.env.NO_AUTO_OPEN !== "1") {
		setTimeout(() => {
			exec(`start "" "http://localhost:${PORT}"`, { windowsHide: true }, () => {});
		}, 1200).unref();
	}
});
