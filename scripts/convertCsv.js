const fs = require("fs");
const path = require("path");
const csv = require("csv-parser");

const inputFilePath = path.join(__dirname, "../data/tb.csv");
const outputFilePath = path.join(__dirname, "../data/alkitab-tb.json");

// Senarai Kitab untuk Perjanjian Lama dan Perjanjian Baru (sesuai singkatan di tb.csv)
const daftarPL = [
	"Kej", "Kel", "Ima", "Bil", "Ula", "Yos", "Hak", "Rut",
	"1Sa", "2Sa", "1Ra", "2Ra", "1Ta", "2Ta", "Ezr", "Neh",
	"Est", "Ayb", "Mzm", "Ams", "Pkh", "Kid", "Yes", "Yer",
	"Rat", "Yeh", "Dan", "Hos", "Yoe", "Amo", "Oba", "Yun",
	"Mik", "Nah", "Hab", "Zef", "Hag", "Zak", "Mal"
];

const daftarPB = [
	"Mat", "Mrk", "Luk", "Yoh", "Kis", "Rom", "1Ko", "2Ko",
	"Gal", "Efe", "Flp", "Kol", "1Te", "2Te", "1Ti", "2Ti",
	"Tit", "Flm", "Ibr", "Yak", "1Pt", "2Pt", "1Yo", "2Yo",
	"3Yo", "Yud", "Why"
];

const namaKitabMap = {
	Kej: "Kejadian",
	Kel: "Keluaran",
	Ima: "Imamat",
	Bil: "Bilangan",
	Ula: "Ulangan",
	Yos: "Yosua",
	Hak: "Hakim-hakim",
	Rut: "Rut",
	"1Sa": "1 Samuel",
	"2Sa": "2 Samuel",
	"1Ra": "1 Raja-raja",
	"2Ra": "2 Raja-raja",
	"1Ta": "1 Tawarikh",
	"2Ta": "2 Tawarikh",
	Ezr: "Ezra",
	Neh: "Nehemia",
	Est: "Ester",
	Ayb: "Ayub",
	Mzm: "Mazmur",
	Ams: "Amsal",
	Pkh: "Pengkhotbah",
	Kid: "Kidung Agung",
	Yes: "Yesaya",
	Yer: "Yeremia",
	Rat: "Ratapan",
	Yeh: "Yehezkiel",
	Dan: "Daniel",
	Hos: "Hosea",
	Yoe: "Yoel",
	Amo: "Amos",
	Oba: "Obaja",
	Yun: "Yunus",
	Mik: "Mikha",
	Nah: "Nahum",
	Hab: "Habakuk",
	Zef: "Zefanya",
	Hag: "Hagai",
	Zak: "Zakharia",
	Mal: "Maleakhi",
	Mat: "Matius",
	Mrk: "Markus",
	Luk: "Lukas",
	Yoh: "Yohanes",
	Kis: "Kisah Para Rasul",
	Rom: "Roma",
	"1Ko": "1 Korintus",
	"2Ko": "2 Korintus",
	Gal: "Galatia",
	Efe: "Efesus",
	Flp: "Filipi",
	Kol: "Kolose",
	"1Te": "1 Tesalonika",
	"2Te": "2 Tesalonika",
	"1Ti": "1 Timotius",
	"2Ti": "2 Timotius",
	Tit: "Titus",
	Flm: "Filemon",
	Ibr: "Ibrani",
	Yak: "Yakobus",
	"1Pt": "1 Petrus",
	"2Pt": "2 Petrus",
	"1Yo": "1 Yohanes",
	"2Yo": "2 Yohanes",
	"3Yo": "3 Yohanes",
	Yud: "Yudas",
	Why: "Wahyu",
};

const tempDb = {};

console.log("⏳ Sedang membaca dan menyusun data tb.csv...");

fs.createReadStream(inputFilePath)
	.pipe(csv())
	.on("data", (row) => {
		const { kitab, pasal, ayat, firman } = row;
		if (!kitab || !pasal || !ayat || !firman) return;

		const k = kitab.trim();
		const p = parseInt(pasal.trim(), 10);
		const a = parseInt(ayat.trim(), 10);

		if (!tempDb[k]) tempDb[k] = {};
		if (!tempDb[k][p]) tempDb[k][p] = [];

		tempDb[k][p].push({
			nomor: a,
			firman: firman.trim(),
		});
	})
	.on("end", () => {
		console.log("✅ Selesai membaca CSV. Sedang merapikan format JSON...");

		const finalData = {
			versi: "Terjemahan Baru (TB)",
			perjanjian_lama: [],
			perjanjian_baru: [],
		};

		// Susun PL secara berurutan sesuai daftarPL
		daftarPL.forEach((singkatan) => {
			if (tempDb[singkatan]) {
				const pasalObj = tempDb[singkatan];
				const kitabData = {
					nama: namaKitabMap[singkatan] || singkatan,
					singkatan: singkatan,
					pasal: [],
				};
				const sortedPasalKeys = Object.keys(pasalObj).map(Number).sort((a, b) => a - b);
				sortedPasalKeys.forEach((noPasal) => {
					kitabData.pasal.push({
						nomor: noPasal,
						ayat: pasalObj[noPasal].sort((a, b) => a.nomor - b.nomor),
					});
				});
				finalData.perjanjian_lama.push(kitabData);
			}
		});

		// Susun PB secara berurutan sesuai daftarPB
		daftarPB.forEach((singkatan) => {
			if (tempDb[singkatan]) {
				const pasalObj = tempDb[singkatan];
				const kitabData = {
					nama: namaKitabMap[singkatan] || singkatan,
					singkatan: singkatan,
					pasal: [],
				};
				const sortedPasalKeys = Object.keys(pasalObj).map(Number).sort((a, b) => a - b);
				sortedPasalKeys.forEach((noPasal) => {
					kitabData.pasal.push({
						nomor: noPasal,
						ayat: pasalObj[noPasal].sort((a, b) => a.nomor - b.nomor),
					});
				});
				finalData.perjanjian_baru.push(kitabData);
			}
		});

		fs.writeFileSync(outputFilePath, JSON.stringify(finalData, null, 2), "utf-8");

		console.log(`🎉 Berhasil! PL: ${finalData.perjanjian_lama.length} kitab, PB: ${finalData.perjanjian_baru.length} kitab. Total: ${finalData.perjanjian_lama.length + finalData.perjanjian_baru.length} kitab.`);
	})
	.on("error", (err) => {
		console.error("❌ Terdapat ralat semasa membaca CSV:", err);
	});
