const fs = require("fs");
const path = require("path");
const { execFile, spawnSync } = require("child_process");
const mammoth = require("mammoth");
const XLSX = require("xlsx");
const AdmZip = require("adm-zip");

const IS_PKG = Boolean(process.pkg);
const ASSET_ROOT = path.resolve(__dirname, "..");
const RUNTIME_DATA_ROOT = IS_PKG ? path.dirname(process.execPath) : ASSET_ROOT;
const UPLOADS_DIR = path.join(RUNTIME_DATA_ROOT, "data", "uploads");
const CACHE_DIR = path.join(UPLOADS_DIR, ".cache");
const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB
const MAX_EXCEL_ROWS = 500;
const MAX_EXCEL_COLS = 40;
const MAX_CACHE_ENTRIES = 15;

const EXT_INFO = {
	".pdf": { kind: "pdf", mime: "application/pdf" },
	".png": { kind: "image", mime: "image/png" },
	".jpg": { kind: "image", mime: "image/jpeg" },
	".jpeg": { kind: "image", mime: "image/jpeg" },
	".webp": { kind: "image", mime: "image/webp" },
	".gif": { kind: "image", mime: "image/gif" },
	".docx": { kind: "docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
	".xlsx": { kind: "xlsx", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
	".xls": { kind: "xlsx", mime: "application/vnd.ms-excel" },
	".csv": { kind: "xlsx", mime: "text/csv; charset=utf-8" },
	".pptx": { kind: "pptx", mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation" },
};

const IMAGE_MIME_BY_EXT = {
	png: "image/png",
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	webp: "image/webp",
	gif: "image/gif",
	bmp: "image/bmp",
	svg: "image/png",
};

const EXT_BY_MIME = {
	"image/png": "png",
	"image/jpeg": "jpg",
	"image/jpg": "jpg",
	"image/webp": "webp",
	"image/gif": "gif",
	"image/bmp": "bmp",
};

// LRU cache berbasis Map: id -> { versionKey, payload, assets, convertedPdfPath }
const parsedCache = new Map();

function setCacheEntry(id, entry) {
	if (parsedCache.has(id)) {
		parsedCache.delete(id);
	}
	parsedCache.set(id, entry);
	while (parsedCache.size > MAX_CACHE_ENTRIES) {
		const oldestKey = parsedCache.keys().next().value;
		parsedCache.delete(oldestKey);
	}
}

function getCacheEntry(id, versionKey) {
	const entry = parsedCache.get(id);
	if (!entry || entry.versionKey !== versionKey) return null;
	// Refresh LRU order
	parsedCache.delete(id);
	parsedCache.set(id, entry);
	return entry;
}

function ensureUploadsDir() {
	fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function isAllowedExtension(filename) {
	const ext = path.extname(String(filename || "")).toLowerCase();
	return Boolean(EXT_INFO[ext]);
}

function encodeMaterialId(filename) {
	return Buffer.from(String(filename), "utf-8").toString("base64url");
}

function decodeMaterialId(id) {
	if (!id || typeof id !== "string" || !/^[A-Za-z0-9_-]+$/.test(id)) return null;
	try {
		const decoded = Buffer.from(id, "base64url").toString("utf-8");
		if (!decoded || decoded.startsWith(".") || decoded.includes("/") || decoded.includes("\\")) {
			return null;
		}
		if (path.basename(decoded) !== decoded) return null;
		return decoded;
	} catch (_) {
		return null;
	}
}

function resolveMaterialById(id) {
	ensureUploadsDir();
	const filename = decodeMaterialId(id);
	if (!filename) return null;

	const ext = path.extname(filename).toLowerCase();
	const info = EXT_INFO[ext];
	if (!info) return null;

	const uploadsRoot = path.resolve(UPLOADS_DIR);
	const resolvedPath = path.resolve(uploadsRoot, filename);
	if (!resolvedPath.startsWith(uploadsRoot + path.sep)) return null;

	try {
		if (!fs.existsSync(resolvedPath)) return null;
		const stat = fs.statSync(resolvedPath);
		if (!stat.isFile()) return null;
		return {
			id: encodeMaterialId(filename),
			name: filename,
			ext,
			kind: info.kind,
			mime: info.mime,
			filePath: resolvedPath,
			size: stat.size,
			mtimeMs: Math.floor(stat.mtimeMs),
		};
	} catch (_) {
		return null;
	}
}

function sanitizeBaseFilename(originalName) {
	const baseRaw = path.basename(String(originalName || "materi"));
	const ext = path.extname(baseRaw).toLowerCase();
	const nameWithoutExt = baseRaw.slice(0, ext ? baseRaw.length - ext.length : undefined);
	let safeBase = nameWithoutExt
		.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
		.replace(/\s+/g, " ")
		.trim()
		.replace(/^\.+/, "");
	if (!safeBase) safeBase = "materi";
	if (safeBase.length > 100) safeBase = safeBase.slice(0, 100).trim();
	return { safeBase, ext };
}

function getUniqueUploadFilename(originalName) {
	ensureUploadsDir();
	const { safeBase, ext } = sanitizeBaseFilename(originalName);
	let candidate = `${safeBase}${ext}`;
	let counter = 2;
	while (fs.existsSync(path.join(UPLOADS_DIR, candidate))) {
		candidate = `${safeBase} (${counter})${ext}`;
		counter++;
	}
	return candidate;
}

function listMaterials() {
	ensureUploadsDir();
	let entries = [];
	try {
		entries = fs.readdirSync(UPLOADS_DIR, { withFileTypes: true });
	} catch (_) {
		return [];
	}

	const items = [];
	const uploadsRoot = path.resolve(UPLOADS_DIR);

	for (const entry of entries) {
		if (!entry || entry.name.startsWith(".")) continue;
		if (!entry.isFile()) continue;
		const ext = path.extname(entry.name).toLowerCase();
		const info = EXT_INFO[ext];
		if (!info) continue;

		const fullPath = path.join(uploadsRoot, entry.name);
		try {
			const stat = fs.statSync(fullPath);
			if (!stat.isFile()) continue;
			items.push({
				id: encodeMaterialId(entry.name),
				name: entry.name,
				ext,
				kind: info.kind,
				size: stat.size,
				mtimeMs: Math.floor(stat.mtimeMs),
			});
		} catch (_) {
			// File mungkin masih dikunci Windows saat copy berlangsung; abaikan sementara
		}
	}

	items.sort((a, b) => {
		if (b.mtimeMs !== a.mtimeMs) return b.mtimeMs - a.mtimeMs;
		return a.name.localeCompare(b.name, "id");
	});
	return items;
}

function startMaterialsWatcher(onChange) {
	ensureUploadsDir();
	let timer = null;
	let watcher = null;

	const triggerRefresh = () => {
		if (timer) clearTimeout(timer);
		timer = setTimeout(() => {
			timer = null;
			if (typeof onChange === "function") {
				onChange(listMaterials());
			}
		}, 600);
	};

	try {
		watcher = fs.watch(UPLOADS_DIR, (eventType, filename) => {
			if (filename && String(filename).startsWith(".")) return;
			triggerRefresh();
		});
		watcher.on("error", (err) => {
			console.warn("⚠️ Watcher folder data/uploads mengalami gangguan:", err.message);
		});
	} catch (err) {
		console.warn("⚠️ Tidak dapat mengaktifkan fs.watch pada data/uploads:", err.message);
	}

	return {
		close: () => {
			if (timer) {
				clearTimeout(timer);
				timer = null;
			}
			if (watcher) {
				try {
					watcher.close();
				} catch (_) {}
				watcher = null;
			}
		},
	};
}

function waitMs(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

async function readWithBusyRetry(fn) {
	const maxAttempts = 3;
	let lastErr = null;
	for (let attempt = 1; attempt <= maxAttempts; attempt++) {
		try {
			return await fn();
		} catch (err) {
			lastErr = err;
			if ((err.code === "EBUSY" || err.code === "EACCES") && attempt < maxAttempts) {
				await waitMs(150);
				continue;
			}
			throw err;
		}
	}
	throw lastErr;
}

// Sanitizer HTML ketat berbasis allowlist untuk DOCX
const ALLOWED_HTML_TAGS = new Set([
	"p",
	"br",
	"strong",
	"b",
	"em",
	"i",
	"u",
	"s",
	"sub",
	"sup",
	"h1",
	"h2",
	"h3",
	"h4",
	"h5",
	"h6",
	"ul",
	"ol",
	"li",
	"blockquote",
	"pre",
	"code",
	"table",
	"thead",
	"tbody",
	"tr",
	"th",
	"td",
	"a",
	"img",
	"span",
	"div",
	"hr",
]);

function escapeHtmlAttr(str) {
	return String(str || "")
		.replace(/&/g, "&amp;")
		.replace(/"/g, "&quot;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;");
}

function sanitizeHtmlStrict(rawHtml, materialId) {
	if (!rawHtml || typeof rawHtml !== "string") return "";

	// Hapus tag berbahaya beserta seluruh isinya
	let cleaned = rawHtml
		.replace(/<!--[\s\S]*?-->/g, "")
		.replace(/<(script|style|iframe|object|embed|form|svg|math|noscript)[^>]*>[\s\S]*?<\/\1>/gi, "")
		.replace(/<(script|style|iframe|object|embed|form|input|button|select|textarea|meta|link|base)\b[^>]*\/?>/gi, "");

	const assetRegex = new RegExp(`^\\/api\\/materials\\/${materialId.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")}\\/asset\\/[A-Za-z0-9._-]+$`);

	cleaned = cleaned.replace(/<(\/?)([a-zA-Z0-9-]+)([^>]*)>/g, (full, slash, rawTag, attrsStr) => {
		const tag = rawTag.toLowerCase();
		if (!ALLOWED_HTML_TAGS.has(tag)) return "";
		if (slash === "/") return `</${tag}>`;

		const selfClosing = tag === "br" || tag === "hr" || tag === "img";
		const keptAttrs = [];

		if (tag === "td" || tag === "th") {
			const cs = attrsStr.match(/\bcolspan\s*=\s*["']?(\d{1,3})["']?/i);
			const rs = attrsStr.match(/\browspan\s*=\s*["']?(\d{1,3})["']?/i);
			if (cs) keptAttrs.push(`colspan="${cs[1]}"`);
			if (rs) keptAttrs.push(`rowspan="${rs[1]}"`);
		} else if (tag === "img") {
			const srcMatch = attrsStr.match(/\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
			const srcVal = srcMatch ? (srcMatch[1] || srcMatch[2] || "").trim() : "";
			if (!assetRegex.test(srcVal)) return "";
			keptAttrs.push(`src="${escapeHtmlAttr(srcVal)}"`);
			const altMatch = attrsStr.match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
			if (altMatch) keptAttrs.push(`alt="${escapeHtmlAttr(altMatch[1] || altMatch[2] || "")}"`);
		} else if (tag === "a") {
			const hrefMatch = attrsStr.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
			const hrefVal = hrefMatch ? (hrefMatch[1] || hrefMatch[2] || "").trim() : "";
			if (/^(https?:|mailto:|#)/i.test(hrefVal)) {
				keptAttrs.push(`href="${escapeHtmlAttr(hrefVal)}"`);
			}
		}

		const attrOut = keptAttrs.length > 0 ? ` ${keptAttrs.join(" ")}` : "";
		return selfClosing ? `<${tag}${attrOut} />` : `<${tag}${attrOut}>`;
	});

	return cleaned;
}

function decodeXmlEntities(text) {
	return String(text || "")
		.replace(/&amp;/g, "&")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&quot;/g, '"')
		.replace(/&apos;/g, "'")
		.replace(/&#(\d+);/g, (_, num) => {
			const code = Number(num);
			return Number.isFinite(code) ? String.fromCodePoint(code) : "";
		})
		.replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
			const code = parseInt(hex, 16);
			return Number.isFinite(code) ? String.fromCodePoint(code) : "";
		});
}

function extractParagraphsFromXmlChunk(xmlChunk) {
	const paragraphs = [];
	const pRegex = /<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g;
	let pMatch;
	while ((pMatch = pRegex.exec(xmlChunk)) !== null) {
		const inner = pMatch[1];
		const tRegex = /<a:t\b[^>]*>([\s\S]*?)<\/a:t>/g;
		let line = "";
		let tMatch;
		while ((tMatch = tRegex.exec(inner)) !== null) {
			line += decodeXmlEntities(tMatch[1]);
		}
		const trimmed = line.replace(/\s+/g, " ").trim();
		if (trimmed) paragraphs.push(trimmed);
	}
	return paragraphs;
}

// Deteksi LibreOffice opsional (1 kali saat startup)
function detectSofficeBinary() {
	const candidates = [
		"C:\\Program Files\\LibreOffice\\program\\soffice.exe",
		"C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe",
	];
	for (const p of candidates) {
		if (fs.existsSync(p)) return p;
	}
	try {
		const res = spawnSync(process.platform === "win32" ? "where" : "which", ["soffice"], {
			encoding: "utf-8",
			timeout: 2000,
			windowsHide: true,
		});
		if (res.status === 0 && res.stdout) {
			const first = res.stdout.split(/\r?\n/)[0].trim();
			if (first && fs.existsSync(first)) return first;
		}
	} catch (_) {}
	return null;
}

const SOFFICE_PATH = detectSofficeBinary();

function convertPptxViaLibreOffice(mat) {
	return new Promise((resolve) => {
		if (!SOFFICE_PATH) return resolve(null);
		fs.mkdirSync(CACHE_DIR, { recursive: true });
		const targetPdfName = `${mat.id}-${mat.size}-${mat.mtimeMs}.pdf`;
		const targetPdfPath = path.join(CACHE_DIR, targetPdfName);
		if (fs.existsSync(targetPdfPath)) {
			return resolve(targetPdfPath);
		}

		const tempOutDir = path.join(CACHE_DIR, `tmp-${mat.id}-${Date.now()}`);
		fs.mkdirSync(tempOutDir, { recursive: true });

		execFile(
			SOFFICE_PATH,
			["--headless", "--norestore", "--convert-to", "pdf", "--outdir", tempOutDir, mat.filePath],
			{ timeout: 25000, windowsHide: true },
			(err) => {
				try {
					if (!err) {
						const expectedName = `${path.basename(mat.name, mat.ext)}.pdf`;
						const generated = path.join(tempOutDir, expectedName);
						if (fs.existsSync(generated)) {
							fs.renameSync(generated, targetPdfPath);
							fs.rmSync(tempOutDir, { recursive: true, force: true });
							return resolve(targetPdfPath);
						}
					}
				} catch (_) {}
				try {
					fs.rmSync(tempOutDir, { recursive: true, force: true });
				} catch (_) {}
				resolve(null);
			}
		);
	});
}

async function parseDocxMaterial(mat) {
	const assets = new Map();
	let imgCounter = 0;

	const result = await readWithBusyRetry(() =>
		mammoth.convertToHtml(
			{ path: mat.filePath },
			{
				convertImage: mammoth.images.imgElement(async (image) => {
					imgCounter++;
					const ext = EXT_BY_MIME[image.contentType] || "png";
					const assetName = `img-${imgCounter}.${ext}`;
					const buffer = await image.read();
					assets.set(assetName, {
						buffer,
						contentType: image.contentType || "image/png",
					});
					return {
						src: `/api/materials/${mat.id}/asset/${assetName}`,
					};
				}),
			}
		)
	);

	const html = sanitizeHtmlStrict(result && result.value ? result.value : "", mat.id);
	return {
		payload: {
			id: mat.id,
			name: mat.name,
			kind: "docx",
			html,
		},
		assets,
		convertedPdfPath: null,
	};
}

async function parseXlsxMaterial(mat) {
	const workbook = await readWithBusyRetry(() =>
		XLSX.readFile(mat.filePath, {
			sheetRows: MAX_EXCEL_ROWS + 2,
			cellDates: true,
		})
	);

	const sheets = [];
	const sheetNames = Array.isArray(workbook.SheetNames) ? workbook.SheetNames : [];
	for (const sheetName of sheetNames) {
		const sheet = workbook.Sheets[sheetName];
		if (!sheet) continue;

		const rawRows = XLSX.utils.sheet_to_json(sheet, {
			header: 1,
			defval: "",
			blankrows: false,
		});

		const truncatedRows = rawRows.length > MAX_EXCEL_ROWS;
		const limitedRows = truncatedRows ? rawRows.slice(0, MAX_EXCEL_ROWS) : rawRows;
		let truncatedCols = false;

		const rows = limitedRows.map((row) => {
			const arr = Array.isArray(row) ? row : [];
			if (arr.length > MAX_EXCEL_COLS) truncatedCols = true;
			const sliced = arr.length > MAX_EXCEL_COLS ? arr.slice(0, MAX_EXCEL_COLS) : arr;
			return sliced.map((cell) => {
				if (cell === null || cell === undefined) return "";
				if (cell instanceof Date) return cell.toLocaleDateString("id-ID");
				return String(cell);
			});
		});

		sheets.push({
			name: sheetName,
			rows,
			truncatedRows,
			truncatedCols,
		});
	}

	return {
		payload: {
			id: mat.id,
			name: mat.name,
			kind: "xlsx",
			sheets,
		},
		assets: new Map(),
		convertedPdfPath: null,
	};
}

async function parsePptxMaterial(mat) {
	const convertedPdfPath = await convertPptxViaLibreOffice(mat);
	if (convertedPdfPath) {
		return {
			payload: {
				id: mat.id,
				name: mat.name,
				kind: "pptx",
				renderMode: "pdf",
				pdfUrl: `/api/materials/${mat.id}/converted.pdf`,
			},
			assets: new Map(),
			convertedPdfPath,
		};
	}

	const zip = await readWithBusyRetry(() => new AdmZip(mat.filePath));
	const entries = zip.getEntries();
	const assets = new Map();

	const slideEntries = entries
		.map((entry) => {
			const m = entry.entryName.match(/^ppt\/slides\/slide(\d+)\.xml$/i);
			return m ? { num: Number(m[1]), entry } : null;
		})
		.filter(Boolean)
		.sort((a, b) => a.num - b.num);

	let mediaCounter = 0;
	const slides = [];

	for (const item of slideEntries) {
		const xml = item.entry.getData().toString("utf-8");
		let title = "";
		const bullets = [];

		// Ekstrak shape-shape teks (<p:sp>) untuk memisahkan judul & isi
		const spRegex = /<p:sp\b[^>]*>([\s\S]*?)<\/p:sp>/g;
		let spMatch;
		let foundShape = false;
		while ((spMatch = spRegex.exec(xml)) !== null) {
			foundShape = true;
			const spXml = spMatch[1];
			const isTitleShape = /<p:ph\b[^>]*type=["'](?:title|ctrTitle|subTitle)["']/i.test(spXml);
			const paras = extractParagraphsFromXmlChunk(spXml);
			if (paras.length === 0) continue;

			if (isTitleShape && !title) {
				title = paras[0];
				for (let i = 1; i < paras.length; i++) {
					bullets.push(paras[i]);
				}
			} else {
				for (const p of paras) bullets.push(p);
			}
		}

		if (!foundShape) {
			const fallbackParas = extractParagraphsFromXmlChunk(xml);
			if (fallbackParas.length > 0) {
				title = fallbackParas[0];
				bullets.push(...fallbackParas.slice(1));
			}
		}

		// Ekstrak gambar slide via rels
		const images = [];
		const relEntryName = `ppt/slides/_rels/slide${item.num}.xml.rels`;
		const relEntry = zip.getEntry(relEntryName);
		if (relEntry) {
			const relXml = relEntry.getData().toString("utf-8");
			const relRegex = /<Relationship\b[^>]*>/gi;
			let relTag;
			while ((relTag = relRegex.exec(relXml)) !== null) {
				const tagStr = relTag[0];
				if (!/relationships\/image/i.test(tagStr)) continue;
				const targetMatch = tagStr.match(/\bTarget\s*=\s*["']([^"']+)["']/i);
				if (!targetMatch) continue;
				const relTarget = targetMatch[1].replace(/\\/g, "/");
				const mediaPath = path.posix.normalize(path.posix.join("ppt/slides", relTarget));
				if (!mediaPath.startsWith("ppt/media/")) continue;
				const mediaEntry = zip.getEntry(mediaPath);
				if (!mediaEntry) continue;

				const mediaExt = path.extname(mediaPath).replace(".", "").toLowerCase();
				if (mediaExt === "emf" || mediaExt === "wmf") continue;
				const mime = IMAGE_MIME_BY_EXT[mediaExt] || "image/png";
				mediaCounter++;
				const assetName = `slide-${item.num}-img-${mediaCounter}.${mediaExt || "png"}`;
				assets.set(assetName, {
					buffer: mediaEntry.getData(),
					contentType: mime,
				});
				images.push(`/api/materials/${mat.id}/asset/${assetName}`);
			}
		}

		slides.push({
			index: slides.length + 1,
			title: title || `Slide ${item.num}`,
			bullets,
			images,
		});
	}

	return {
		payload: {
			id: mat.id,
			name: mat.name,
			kind: "pptx",
			renderMode: "slides",
			slides,
			notice: "Mode slide teks/gambar (tanpa MS Office). Untuk layout grafis/animasi 100% persis, export PPT ke PDF sebelum upload.",
		},
		assets,
		convertedPdfPath: null,
	};
}

async function ensureMaterialParsed(mat) {
	const versionKey = `${mat.size}:${mat.mtimeMs}`;
	const cached = getCacheEntry(mat.id, versionKey);
	if (cached) return cached;

	let entry;
	if (mat.kind === "pdf" || mat.kind === "image") {
		entry = {
			versionKey,
			payload: {
				id: mat.id,
				name: mat.name,
				kind: mat.kind,
				rawUrl: `/api/materials/${mat.id}/raw`,
			},
			assets: new Map(),
			convertedPdfPath: null,
		};
	} else if (mat.kind === "docx") {
		const parsed = await parseDocxMaterial(mat);
		entry = { versionKey, ...parsed };
	} else if (mat.kind === "xlsx") {
		const parsed = await parseXlsxMaterial(mat);
		entry = { versionKey, ...parsed };
	} else if (mat.kind === "pptx") {
		const parsed = await parsePptxMaterial(mat);
		entry = { versionKey, ...parsed };
	} else {
		throw new Error("Tipe file tidak didukung.");
	}

	setCacheEntry(mat.id, entry);
	return entry;
}

async function getMaterialContent(id) {
	const mat = resolveMaterialById(id);
	if (!mat) return null;
	const entry = await ensureMaterialParsed(mat);
	return entry.payload;
}

async function getMaterialAsset(id, assetName) {
	if (!assetName || typeof assetName !== "string" || !/^[A-Za-z0-9._-]+$/.test(assetName)) {
		return null;
	}
	const mat = resolveMaterialById(id);
	if (!mat) return null;
	const entry = await ensureMaterialParsed(mat);
	return entry.assets.get(assetName) || null;
}

async function getConvertedPdfPath(id) {
	const mat = resolveMaterialById(id);
	if (!mat || mat.kind !== "pptx") return null;
	const entry = await ensureMaterialParsed(mat);
	if (entry.convertedPdfPath && fs.existsSync(entry.convertedPdfPath)) {
		return entry.convertedPdfPath;
	}
	return null;
}

function deleteMaterial(id) {
	const mat = resolveMaterialById(id);
	if (!mat) return null;

	try {
		fs.unlinkSync(mat.filePath);
	} catch (err) {
		throw err;
	}

	parsedCache.delete(mat.id);

	// Bersihkan PDF cache LibreOffice bila ada
	try {
		if (fs.existsSync(CACHE_DIR)) {
			for (const f of fs.readdirSync(CACHE_DIR)) {
				if (f.startsWith(`${mat.id}-`) && f.endsWith(".pdf")) {
					fs.unlinkSync(path.join(CACHE_DIR, f));
				}
			}
		}
	} catch (_) {}

	return { deleted: true, id: mat.id, name: mat.name };
}

module.exports = {
	IS_PKG,
	ASSET_ROOT,
	RUNTIME_DATA_ROOT,
	UPLOADS_DIR,
	MAX_FILE_SIZE_BYTES,
	MAX_EXCEL_ROWS,
	MAX_EXCEL_COLS,
	ensureUploadsDir,
	isAllowedExtension,
	encodeMaterialId,
	resolveMaterialById,
	getUniqueUploadFilename,
	listMaterials,
	startMaterialsWatcher,
	getMaterialContent,
	getMaterialAsset,
	getConvertedPdfPath,
	deleteMaterial,
};
