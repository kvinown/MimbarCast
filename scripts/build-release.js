const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const AdmZip = require("adm-zip");

const ROOT_DIR = path.join(__dirname, "..");
const DIST_DIR = path.join(ROOT_DIR, "dist");
const STAGING_DIR = path.join(DIST_DIR, ".staging-MimbarCast-v2");
const OUTPUT_ZIP = path.join(DIST_DIR, "MimbarCast-v2-offline.zip");
const ZIP_ROOT_FOLDER = "MimbarCast-v2";

const REQUIRED_ROOT_FILES = [
	"server.js",
	"start-mimbarcast.bat",
	"package.json",
	"package-lock.json",
	"README.md",
];

function formatSize(bytes) {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function buildRelease() {
	console.log("==================================================");
	console.log("📦 MEMBUAT PAKET RILIS OFFLINE MIMBARCAST V2");
	console.log("==================================================");

	fs.mkdirSync(DIST_DIR, { recursive: true });
	fs.rmSync(STAGING_DIR, { recursive: true, force: true });
	fs.mkdirSync(STAGING_DIR, { recursive: true });

	try {
		// 1. Salin file root runtime wajib
		console.log("1. Menyalin file aplikasi inti...");
		for (const relFile of REQUIRED_ROOT_FILES) {
			const src = path.join(ROOT_DIR, relFile);
			if (!fs.existsSync(src)) {
				throw new Error(`File wajib tidak ditemukan: ${relFile}`);
			}
			fs.copyFileSync(src, path.join(STAGING_DIR, relFile));
		}

		// 2. Salin direktori lib/ dan public/
		for (const dirName of ["lib", "public"]) {
			const srcDir = path.join(ROOT_DIR, dirName);
			if (!fs.existsSync(srcDir)) {
				throw new Error(`Direktori wajib tidak ditemukan: ${dirName}/`);
			}
			fs.cpSync(srcDir, path.join(STAGING_DIR, dirName), { recursive: true });
		}

		// 3. Siapkan data/ (hanya alkitab-tb.json + folder kosong data/uploads/)
		const stagingDataDir = path.join(STAGING_DIR, "data");
		fs.mkdirSync(stagingDataDir, { recursive: true });
		const bibleSrc = path.join(ROOT_DIR, "data", "alkitab-tb.json");
		if (!fs.existsSync(bibleSrc)) {
			throw new Error("Database Alkitab data/alkitab-tb.json tidak ditemukan!");
		}
		fs.copyFileSync(bibleSrc, path.join(stagingDataDir, "alkitab-tb.json"));
		fs.mkdirSync(path.join(stagingDataDir, "uploads"), { recursive: true });

		// 4. Opsional: sertakan runtime/node.exe jika ada di root project
		const portableNodeSrc = path.join(ROOT_DIR, "runtime", "node.exe");
		if (fs.existsSync(portableNodeSrc)) {
			const stagingRuntimeDir = path.join(STAGING_DIR, "runtime");
			fs.mkdirSync(stagingRuntimeDir, { recursive: true });
			fs.copyFileSync(portableNodeSrc, path.join(stagingRuntimeDir, "node.exe"));
			console.log("   ✅ runtime/node.exe ditemukan dan ikut dikemas.");
		} else {
			console.log("   ℹ️ runtime/node.exe tidak ditemukan, paket mengandalkan Node.js v18+ sistem.");
		}

		// 5. Install hanya production dependencies di folder staging (tanpa menyentuh root node_modules)
		console.log("2. Memasang dependencies production (npm ci --omit=dev) di staging...");
		const npmResult = spawnSync(
			"npm",
			["ci", "--omit=dev", "--prefer-offline", "--no-audit", "--no-fund"],
			{
				cwd: STAGING_DIR,
				stdio: "inherit",
				shell: true,
			}
		);
		if (npmResult.status !== 0) {
			throw new Error(`npm ci --omit=dev gagal dengan kode keluar ${npmResult.status}`);
		}

		// Hapus salinan node_modules/pdfjs-dist karena aset PDF.js browser sudah divendorkan di public/vendor/pdfjs/
		const redundantPdfjs = path.join(STAGING_DIR, "node_modules", "pdfjs-dist");
		if (fs.existsSync(redundantPdfjs)) {
			fs.rmSync(redundantPdfjs, { recursive: true, force: true });
			console.log("   🧹 Menghapus duplikat node_modules/pdfjs-dist (sudah lokal di public/vendor/pdfjs/).");
		}

		// 6. Kompres ke dist/MimbarCast-v2-offline.zip
		console.log("3. Mengompres paket menjadi dist/MimbarCast-v2-offline.zip...");
		if (fs.existsSync(OUTPUT_ZIP)) {
			fs.unlinkSync(OUTPUT_ZIP);
		}

		const zip = new AdmZip();
		zip.addLocalFolder(STAGING_DIR, ZIP_ROOT_FOLDER);

		// Pastikan entri direktori kosong data/uploads/ selalu tercatat di arsip ZIP
		const uploadsZipEntry = `${ZIP_ROOT_FOLDER}/data/uploads/`;
		if (!zip.getEntry(uploadsZipEntry)) {
			zip.addFile(uploadsZipEntry, Buffer.alloc(0));
		}

		zip.writeZip(OUTPUT_ZIP);
	} finally {
		console.log("4. Membersihkan folder staging sementara...");
		fs.rmSync(STAGING_DIR, { recursive: true, force: true });
	}

	const stat = fs.statSync(OUTPUT_ZIP);
	console.log("==================================================");
	console.log("✅ PAKET RILIS OFFLINE BERHASIL DIBUAT!");
	console.log(`📁 Lokasi : ${OUTPUT_ZIP}`);
	console.log(`📏 Ukuran : ${formatSize(stat.size)} (${stat.size} bytes)`);
	console.log("==================================================");
}

try {
	buildRelease();
} catch (err) {
	console.error("\n❌ Gagal membuat paket rilis offline:", err.message || err);
	process.exit(1);
}
